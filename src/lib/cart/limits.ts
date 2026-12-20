/**
 * Cart limits and stock wording, shared by server and client code (no server-only imports).
 * MAX_QTY must match the cap in public.create_order_request() (migration 0600).
 */
export const MAX_LINES = 30;
export const MAX_QTY = 10;

/** Highest quantity a shopper can pick for a part with this much stock. */
export const maxOrderQuantity = (stock: number) => Math.max(0, Math.min(stock, MAX_QTY));

/** Short stock line shown next to quantity controls. */
export function stockHint(stock: number): string {
  if (stock <= 0) return "Out of stock";
  if (stock === 1) return "Only 1 in stock";
  if (stock > MAX_QTY) return `In stock · up to ${MAX_QTY} per order`;
  return `${stock} available`;
}

/** Badge on the product page. */
export function stockBadge(stock: number): string {
  if (stock <= 0) return "Sold out";
  if (stock === 1) return "Only 1 left";
  if (stock > MAX_QTY) return "In stock";
  return `${stock} in stock`;
}

/** "Need more?" link: a part request prefilled with the SKU. */
export const needMoreHref = (sku: string) => `/contact?topic=part-request&sku=${encodeURIComponent(sku)}`;

/** Parses a typed quantity; returns null when it isn't a whole number. */
export function parseQuantity(raw: unknown): number | null {
  const text = typeof raw === "string" ? raw.trim() : typeof raw === "number" ? String(raw) : "";
  if (!/^\d{1,4}$/.test(text)) return null;
  return Number.parseInt(text, 10);
}
