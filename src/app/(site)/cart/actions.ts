"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { MAX_LINES, MAX_QTY, readCart, writeCart } from "@/lib/cart/cookie";
import { parseQuantity } from "@/lib/cart/limits";
import { saveLastOrder } from "@/lib/cart/last-order";
import { priceCart } from "@/lib/cart/pricing";
import { buildCartSnapshot, isSellable as sellable } from "@/lib/cart/snapshot";
import type { CartMutationResult, CartSnapshot } from "@/lib/cart/types";
import { getCartProducts } from "@/lib/catalog/queries";
import { formatPrice } from "@/lib/format";
import { GENERIC_ERROR, handleLead } from "@/lib/forms/lead-pipeline";
import { cartRequestSchema, toTextOrNull, type LeadActionState } from "@/lib/forms/schemas";
import { createServiceClient } from "@/lib/supabase/admin";
import { createPublicClient } from "@/lib/supabase/public";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { INCLUDED_WARRANTY_ID, isWarrantyId, warrantyName } from "@/lib/warranty/pricing";

/**
 * Cart Server Actions. The cookie only holds product IDs, quantities and warranty tier ids;
 * every action re-reads stock and prices from the database and clamps quantities to what's
 * actually available.
 *
 * Two flavours:
 * - Drawer actions (getCart, addCartItem, setCartItemQuantity, removeCartItem) are called
 *   from the cart drawer and return a fresh CartSnapshot.
 * - Form actions (addToCartForm, updateCartQuantity, removeFromCart, removeUnavailable)
 *   keep the cart usable without JavaScript.
 * Setting the cookie re-renders the current page, so the header badge stays in sync.
 */
const idSchema = z.uuid();
const qtySchema = z.coerce.number().int().min(0).max(MAX_QTY);

type AddOutcome = { ok: boolean; message: string; changed: boolean };

async function addLine(productId: string, quantity = 1): Promise<AddOutcome & { snapshot: () => Promise<CartSnapshot> }> {
  const lines = await readCart();
  const products = await getCartProducts([...new Set([productId, ...lines.map((l) => l.productId)])]);
  const snapshot = () => buildCartSnapshot(lines, products);
  const fail = (message: string) => ({ ok: false, message, changed: false, snapshot });

  if (!products) return fail("We couldn't reach our inventory. Please try again.");
  const product = products.get(productId);
  if (!product || !sellable(product)) return fail("Sorry, this part just sold.");

  const stock = Math.min(product.quantity, MAX_QTY);
  const existing = lines.find((l) => l.productId === productId);
  let added: number;
  if (existing) {
    if (existing.quantity >= stock) {
      return {
        ok: true,
        message:
          stock === 1
            ? "Already in your cart (only one available)."
            : product.quantity > MAX_QTY
              ? `You have the maximum of ${MAX_QTY} in your cart.`
              : "You have all available units in your cart.",
        changed: false,
        snapshot,
      };
    }
    const next = Math.min(stock, existing.quantity + quantity);
    added = next - existing.quantity;
    existing.quantity = next;
  } else {
    if (lines.length >= MAX_LINES) return fail(`Your cart is full (${MAX_LINES} parts). Send this cart first, then add more.`);
    added = Math.min(stock, quantity);
    lines.push({ productId, quantity: added, warranty: INCLUDED_WARRANTY_ID });
  }
  await writeCart(lines);
  return { ok: true, message: added > 1 ? `Added ${added} to your cart.` : "Added to your cart.", changed: true, snapshot };
}

/** Current cart for the drawer (always fresh). */
export async function getCart(): Promise<CartSnapshot> {
  return buildCartSnapshot(await readCart());
}

export async function addCartItem(productId: string, quantity = 1): Promise<CartMutationResult> {
  const id = idSchema.safeParse(productId);
  const qty = qtySchema.safeParse(quantity);
  if (!id.success || !qty.success || qty.data < 1) {
    return { ok: false, message: "That part couldn't be added.", cart: await getCart() };
  }
  const result = await addLine(id.data, qty.data);
  return { ok: result.ok, message: result.message, cart: await result.snapshot() };
}

export async function setCartItemQuantity(productId: string, quantity: number): Promise<CartMutationResult> {
  const id = idSchema.safeParse(productId);
  const qty = qtySchema.safeParse(quantity);
  if (!id.success || !qty.success) return { ok: false, message: "Couldn't update that quantity.", cart: await getCart() };
  if (qty.data === 0) return removeCartItem(id.data);

  const lines = await readCart();
  const line = lines.find((l) => l.productId === id.data);
  const products = await getCartProducts(lines.map((l) => l.productId));
  if (!line) return { ok: false, message: "That part is no longer in your cart.", cart: await buildCartSnapshot(lines, products) };
  const product = products?.get(id.data);
  if (product && !sellable(product)) {
    return { ok: false, message: "Sorry, this part just sold.", cart: await buildCartSnapshot(lines, products) };
  }
  const stock = product ? Math.min(product.quantity, MAX_QTY) : line.quantity;
  const next = Math.max(1, Math.min(qty.data, stock));
  if (next !== line.quantity) {
    line.quantity = next;
    await writeCart(lines);
  }
  const message = qty.data > stock ? `Only ${stock} available.` : "Cart updated.";
  return { ok: qty.data <= stock, message, cart: await buildCartSnapshot(lines, products) };
}

export async function removeCartItem(productId: string): Promise<CartMutationResult> {
  const id = idSchema.safeParse(productId);
  const lines = await readCart();
  if (!id.success) return { ok: false, message: "Couldn't remove that part.", cart: await buildCartSnapshot(lines) };
  const next = lines.filter((l) => l.productId !== id.data);
  if (next.length !== lines.length) await writeCart(next);
  return { ok: true, message: "Removed from your cart.", cart: await buildCartSnapshot(next) };
}

/** No-JS add to cart: adds the part, then shows the cart page. */
export async function addToCartForm(formData: FormData): Promise<void> {
  const id = idSchema.safeParse(formData.get("productId"));
  const qty = qtySchema.safeParse(formData.get("quantity") ?? 1);
  if (id.success) await addLine(id.data, qty.success && qty.data > 0 ? qty.data : 1);
  redirect("/cart");
}

/**
 * Cart page quantity form. `quantity` is the (possibly typed) value; the − / + buttons add
 * `step` (-1 or 1). The result is kept within 1…MAX_QTY, then clamped to stock.
 */
export async function updateCartQuantity(formData: FormData): Promise<void> {
  const id = idSchema.safeParse(formData.get("productId"));
  const typed = parseQuantity(formData.get("quantity"));
  if (!id.success || typed === null) return;
  const step = formData.get("step");
  const delta = step === "1" ? 1 : step === "-1" ? -1 : 0;
  await setCartItemQuantity(id.data, Math.min(MAX_QTY, Math.max(1, typed + delta)));
}

export async function removeFromCart(formData: FormData): Promise<void> {
  const id = idSchema.safeParse(formData.get("productId"));
  if (!id.success) return;
  const lines = await readCart();
  await writeCart(lines.filter((l) => l.productId !== id.data));
}

/** Removes every line that's no longer available (sold, archived or deleted). */
export async function removeUnavailable(): Promise<void> {
  const lines = await readCart();
  const products = await getCartProducts(lines.map((l) => l.productId));
  if (!products) return;
  await writeCart(lines.filter((l) => {
    const p = products.get(l.productId);
    return p && sellable(p);
  }));
}

/**
 * Checkout warranty choice for one cart line (cart page form; works without JS).
 * Only the tier id is stored: the price is always recomputed on the server.
 */
export async function updateCartWarranty(formData: FormData): Promise<void> {
  const id = idSchema.safeParse(formData.get("productId"));
  const tier = formData.get("warranty");
  if (!id.success || typeof tier !== "string" || !isWarrantyId(tier)) return;
  const lines = await readCart();
  const line = lines.find((l) => l.productId === id.data);
  if (!line || line.warranty === tier) return;
  line.warranty = tier;
  await writeCart(lines);
}

const missingFunction = (error: { code?: string; message: string } | null) =>
  Boolean(error && /could not find the function|does not exist|PGRST202/i.test(`${error.code ?? ""} ${error.message}`));

/**
 * Until Stripe checkout launches: send the cart as an order request. Staff confirm it in
 * /admin/orders and email a payment link.
 *
 * Money is computed here on the server (priceCart: database prices + warranty config) and
 * saved through create_order_request_v2(), which only the service role can call; the
 * database re-reads part prices and stock. Fallbacks so no request is ever lost:
 *   no 0700 / no service key → create_order_request() (warranty choices go in the notes),
 *   no 0600                  → a part_requests lead.
 */
export async function submitCartRequest(_prev: LeadActionState, formData: FormData): Promise<LeadActionState> {
  const db = createPublicClient();
  if (!db) return { status: "error", message: GENERIC_ERROR };

  const cart = await readCart();
  const products = await getCartProducts(cart.map((l) => l.productId));
  if (!products) return { status: "error", message: GENERIC_ERROR };
  const priced = priceCart(cart, products);
  const items = priced.live;
  if (items.length === 0) return { status: "error", message: "Your cart has no available parts. Add a part and try again." };

  const { subtotal, warrantyTotal } = priced;
  const total = Math.round((subtotal + warrantyTotal) * 100) / 100;
  const extended = items.filter((i) => !i.warranty.included);
  const lineText = items.map((i) => {
    const part = `${i.product.sku} · ${i.product.title} · ${formatPrice(i.product.price)} × ${i.quantity}`;
    return i.warranty.included
      ? `${part} · ${i.warranty.label} warranty included`
      : `${part}\n   + ${warrantyName(i.warranty)} (${i.warranty.days} days) · ${formatPrice(i.warranty.unitPrice)} × ${i.quantity} = ${formatPrice(i.warrantyTotal)}`;
  });
  const warrantyNote = extended.length
    ? `Extended warranty requested:\n${extended.map((i) => `- ${i.product.sku}: ${warrantyName(i.warranty)}, ${formatPrice(i.warranty.unitPrice)} × ${i.quantity}`).join("\n")}`
    : "";
  const single = items.length === 1 ? items[0].product : null;

  const result = await handleLead(
    "cart-request",
    cartRequestSchema,
    formData,
    async (d) => {
      const session = await createSupabaseServerClient();
      let error: { code?: string; message: string } | null = null;
      let orderNumber: string | null = null;
      let warrantySaved = false;

      // 1. Orders with warranty (0700). The customer id comes from the verified session JWT.
      const service = createServiceClient();
      let useFallback = !service;
      if (service) {
        const { data: claims } = await session.auth.getClaims();
        const order = await service.rpc("create_order_request_v2", {
          p_customer_id: typeof claims?.claims?.sub === "string" ? claims.claims.sub : null,
          p_email: d.email,
          p_name: d.name,
          p_phone: toTextOrNull(d.phone),
          p_postal_code: toTextOrNull(d.postalCode),
          p_notes: toTextOrNull(d.notes),
          p_items: items.map((i) => ({
            product_id: i.product.id,
            quantity: i.quantity,
            warranty_tier: i.warranty.id,
            warranty_label: i.warranty.label,
            warranty_days: i.warranty.days,
            warranty_unit_price: i.warranty.unitPrice,
          })),
        });
        error = order.error;
        orderNumber = order.data?.[0]?.o_number ?? null;
        warrantySaved = !order.error;
        useFallback = missingFunction(order.error);
      }

      // 2. Before 0700 (or without the service key): the visitor's own session, so auth.uid() links the customer.
      if (useFallback) {
        const notes = [toTextOrNull(d.notes), warrantyNote].filter(Boolean).join("\n\n") || null;
        const order = await session.rpc("create_order_request", {
          p_email: d.email,
          p_name: d.name,
          p_phone: toTextOrNull(d.phone),
          p_postal_code: toTextOrNull(d.postalCode),
          p_notes: notes,
          p_items: items.map((i) => ({ product_id: i.product.id, quantity: i.quantity })),
        });
        error = order.error;
        orderNumber = order.data?.[0]?.o_number ?? null;

        // 3. Before 0600: save it as a part request lead.
        if (missingFunction(order.error)) {
          orderNumber = null;
          const message = [
            `Cart order request (${items.length} ${items.length === 1 ? "part" : "parts"}), subtotal ${formatPrice(subtotal)}:`,
            ...lineText.map((t) => `- ${t}`),
            warrantyTotal > 0 ? `Extended warranty: ${formatPrice(warrantyTotal)} · Total: ${formatPrice(total)}` : "",
            d.postalCode ? `Ship to ZIP: ${d.postalCode}` : "",
            d.notes ? `\nCustomer notes: ${d.notes}` : "",
          ]
            .filter(Boolean)
            .join("\n");
          ({ error } = await db.from("part_requests").insert({
            product_id: single?.id ?? null,
            name: d.name,
            email: d.email,
            phone: toTextOrNull(d.phone),
            part_name: `Cart order request (${items.length} ${items.length === 1 ? "part" : "parts"})`,
            part_number: items.map((i) => i.product.sku).join(", ").slice(0, 500),
            message,
          }));
        }
      }

      if (!error) {
        await writeCart([]);
        await saveLastOrder({
          n: orderNumber,
          items: items.map((i) => ({
            t: i.product.title,
            q: i.quantity,
            p: i.product.price,
            w: i.warranty.included ? null : { l: i.warranty.label, d: i.warranty.days, p: i.warranty.unitPrice },
          })),
          more: 0,
          sub: subtotal,
          war: warrantyTotal,
        });
      }
      return {
        error,
        email: {
          kind: "order_request",
          name: d.name,
          email: d.email,
          phone: d.phone,
          product: single ? { title: single.title, slug: single.slug, sku: single.sku } : null,
          fields: [
            ["Order", orderNumber ?? "Saved as a lead (run migration 0600 for orders)"],
            ["Parts", lineText.join("\n")],
            ["Subtotal", formatPrice(subtotal)],
            ...(warrantyTotal > 0
              ? ([
                  ["Extended warranty", `${formatPrice(warrantyTotal)}${warrantySaved || !orderNumber ? "" : " (in order notes: run migration 0700 to save it on the order)"}`],
                  ["Total before shipping & tax", formatPrice(total)],
                ] as [string, string][])
              : []),
            ["Ship to ZIP", d.postalCode],
          ],
          message: d.notes,
        },
      };
    },
    "Order request sent.",
  );
  if (result.status === "success") redirect("/cart?sent=1");
  return result;
}
