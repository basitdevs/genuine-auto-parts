import "server-only";
import { quoteShipping } from "@/content/shipping";
import { getShippingConfig } from "@/lib/settings/server";
import { getCartProducts, type CartProduct } from "@/lib/catalog/queries";
import { conditionLabel } from "@/lib/format";
import { cartCount, type CartLine } from "./cookie";
import { isSellable, priceCart } from "./pricing";
import type { CartSnapshot } from "./types";

export { isSellable };

const EMPTY: Omit<CartSnapshot, "count" | "error"> = {
  lines: [],
  units: 0,
  subtotal: 0,
  warrantyTotal: 0,
  shipping: { kind: "unconfirmed" },
  unavailable: 0,
};

/**
 * Builds the drawer/cart view from cookie lines. Pass `products` when the caller already
 * loaded them (saves a round trip); otherwise they're read fresh from the database.
 */
export async function buildCartSnapshot(lines: CartLine[], products?: Map<string, CartProduct> | null): Promise<CartSnapshot> {
  const count = cartCount(lines);
  if (lines.length === 0) return { ...EMPTY, count, error: null };

  const map = products ?? (await getCartProducts(lines.map((l) => l.productId)));
  if (!map) return { ...EMPTY, count, error: "We couldn't reach our inventory. Your cart is saved, so please try again." };

  const priced = priceCart(lines, map);
  const shippingConfig = await getShippingConfig();
  // Shipping is quoted on the parts only (the warranty doesn't ship).
  const quote = quoteShipping(
    priced.live.map((l) => ({ weightLb: l.product.weightLb, isFreight: l.product.isFreight, quantity: l.quantity, price: l.product.price })),
    shippingConfig,
  );

  return {
    lines: priced.lines.map((l) => ({
      productId: l.product.id,
      slug: l.product.slug,
      title: l.product.title,
      sku: l.product.sku,
      price: l.product.price,
      quantity: l.quantity,
      maxQuantity: l.maxQuantity,
      stock: l.available ? l.product.quantity : 0,
      conditionLabel: conditionLabel[l.product.condition],
      image: l.product.image,
      categoryIcon: l.product.categoryIcon,
      available: l.available,
      isFreight: l.product.isFreight,
      warranty: { id: l.warranty.id, label: l.warranty.label, days: l.warranty.days, unitPrice: l.warranty.unitPrice, included: l.warranty.included },
      warrantyTotal: l.warrantyTotal,
    })),
    count,
    units: priced.units,
    subtotal: priced.subtotal,
    warrantyTotal: priced.warrantyTotal,
    shipping: quote.kind === "quote" ? { kind: "quote", amount: quote.amount } : { kind: quote.kind },
    unavailable: lines.length - priced.live.length,
    error: null,
  };
}
