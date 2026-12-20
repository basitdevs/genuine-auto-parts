import "server-only";
import { cookies } from "next/headers";
import { INCLUDED_WARRANTY_ID, isWarrantyId } from "@/lib/warranty/pricing";
import { MAX_LINES, MAX_QTY } from "./limits";

/**
 * Guest cart in a first-party cookie: "productId:qty[:warranty],…" (UUIDs, digits and
 * warranty tier ids only). Only IDs, quantities and the chosen warranty tier are stored.
 * Prices, titles, stock and warranty prices are always recomputed on the server, so editing
 * the cookie can't change what anything costs.
 * Phase 3 merges it into public.carts on sign-in and checks out via Stripe.
 */
export { MAX_LINES, MAX_QTY };
export const CART_COOKIE = "gatp_cart";

export type CartLine = {
  productId: string;
  quantity: number;
  /** Warranty tier id; "included" (the free warranty) when absent. */
  warranty: string;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function parseCart(raw: string | undefined): CartLine[] {
  if (!raw) return [];
  const lines = new Map<string, CartLine>();
  for (const part of raw.split(",")) {
    const [id, qty, tier] = part.split(":");
    const quantity = Math.min(MAX_QTY, Math.max(1, Number.parseInt(qty ?? "1", 10) || 1));
    const warranty = isWarrantyId(tier) ? tier : INCLUDED_WARRANTY_ID;
    if (id && UUID.test(id) && lines.size < MAX_LINES) lines.set(id, { productId: id, quantity, warranty });
  }
  return [...lines.values()];
}

export async function readCart(): Promise<CartLine[]> {
  const store = await cookies();
  return parseCart(store.get(CART_COOKIE)?.value);
}

const serialize = (l: CartLine) => `${l.productId}:${l.quantity}${l.warranty && l.warranty !== INCLUDED_WARRANTY_ID ? `:${l.warranty}` : ""}`;

/** Server Actions / Route Handlers only (cookies are read-only during render). */
export async function writeCart(lines: CartLine[]): Promise<void> {
  const store = await cookies();
  if (lines.length === 0) {
    store.delete(CART_COOKIE);
    return;
  }
  store.set(CART_COOKIE, lines.slice(0, MAX_LINES).map(serialize).join(","), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}

export const cartCount = (lines: CartLine[]) => lines.reduce((n, l) => n + l.quantity, 0);
