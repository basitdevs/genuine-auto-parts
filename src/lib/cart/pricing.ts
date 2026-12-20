import "server-only";
import type { CartProduct } from "@/lib/catalog/queries";
import { isExtendedWarrantyEligible, resolveWarranty, warrantyOptions, type WarrantyOption } from "@/lib/warranty/pricing";
import type { CartLine } from "./cookie";
import { maxOrderQuantity } from "./limits";

export const isSellable = (p: { status: string; quantity: number }) => p.status === "active" && p.quantity > 0;

export type PricedLine = {
  product: CartProduct;
  /** Clamped to stock for available parts. */
  quantity: number;
  available: boolean;
  maxQuantity: number;
  warrantyEligible: boolean;
  /** Selected warranty, recomputed from the config and the database price. */
  warranty: WarrantyOption;
  /** Everything the shopper can pick for this part (included first). */
  warrantyOptions: WarrantyOption[];
  /** price × quantity (0 when unavailable). */
  lineTotal: number;
  /** warranty unit price × quantity (0 when unavailable or included). */
  warrantyTotal: number;
};

export type PricedCart = {
  lines: PricedLine[];
  live: PricedLine[];
  /** Cookie lines whose product no longer exists. */
  missing: number;
  units: number;
  subtotal: number;
  warrantyTotal: number;
};

const cents = (n: number) => Math.round(n * 100) / 100;

/**
 * The single place cart money is computed (drawer, cart page and order request). Prices
 * come from `products` (read fresh from the database) and the warranty config, never from
 * the client.
 */
export function priceCart(cart: CartLine[], products: Map<string, CartProduct>): PricedCart {
  const lines: PricedLine[] = [];
  for (const line of cart) {
    const product = products.get(line.productId);
    if (!product) continue;
    const available = isSellable(product);
    const maxQuantity = available ? maxOrderQuantity(product.quantity) : 0;
    const quantity = available ? Math.min(line.quantity, maxQuantity) : line.quantity;
    const eligible = isExtendedWarrantyEligible(product.categorySlugs);
    const warranty = resolveWarranty(line.warranty, product.price, eligible);
    lines.push({
      product,
      quantity,
      available,
      maxQuantity,
      warrantyEligible: eligible,
      warranty,
      warrantyOptions: warrantyOptions(product.price, eligible),
      lineTotal: available ? cents(product.price * quantity) : 0,
      warrantyTotal: available ? cents(warranty.unitPrice * quantity) : 0,
    });
  }
  const live = lines.filter((l) => l.available);
  return {
    lines,
    live,
    missing: cart.length - lines.length,
    units: live.reduce((n, l) => n + l.quantity, 0),
    subtotal: cents(live.reduce((sum, l) => sum + l.lineTotal, 0)),
    warrantyTotal: cents(live.reduce((sum, l) => sum + l.warrantyTotal, 0)),
  };
}
