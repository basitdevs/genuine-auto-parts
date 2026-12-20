import type { CardImage } from "@/lib/catalog/types";

/**
 * Serializable cart view shared by the server (Server Actions) and the cart drawer.
 * Built fresh from the database on every call, so prices and stock are always current.
 */
export type CartSnapshotLine = {
  productId: string;
  slug: string;
  title: string;
  sku: string;
  price: number;
  quantity: number;
  /** Highest quantity the shopper can pick (stock, capped at MAX_QTY). */
  maxQuantity: number;
  /** Units in stock (0 when sold). */
  stock: number;
  conditionLabel: string;
  image: CardImage | null;
  categoryIcon: string | null;
  available: boolean;
  isFreight: boolean;
  /** Selected warranty (server-computed). */
  warranty: { id: string; label: string; days: number; unitPrice: number; included: boolean };
  /** warranty.unitPrice × quantity. */
  warrantyTotal: number;
};

export type CartShippingLine =
  | { kind: "quote"; amount: number }
  | { kind: "freight" }
  | { kind: "unconfirmed" };

export type CartSnapshot = {
  lines: CartSnapshotLine[];
  /** Units in the cookie (matches the header badge). */
  count: number;
  /** Units that can actually be ordered. */
  units: number;
  subtotal: number;
  /** Extended warranties on available parts. */
  warrantyTotal: number;
  shipping: CartShippingLine;
  unavailable: number;
  /** Set when the inventory couldn't be read; the cookie is untouched. */
  error: string | null;
};

export type CartMutationResult = {
  ok: boolean;
  message: string;
  cart: CartSnapshot;
};
