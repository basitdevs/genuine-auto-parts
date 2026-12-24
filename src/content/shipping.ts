import { siteConfig } from "@/config/site-config";

/**
 * Shipping rules. The numbers live in src/config/site-config.ts.
 *
 * ⚠️ PENDING CLIENT DECISION: `confirmed: false` means the storefront shows
 *    "confirmed by email" instead of quoting a price. Set the values, then flip
 *    `confirmed` to true in the site config.
 *
 * Freight: products with `is_freight = true`, plus complete engines and transmissions
 * (isFreightPart), are never quoted automatically; they get a manual freight quote.
 */
export type WeightTier = { maxLb: number; rate: number };

export type ShippingStrategy =
  | { kind: "flat"; rate: number }
  | { kind: "weight"; tiers: WeightTier[]; overMaxRate: number; defaultWeightLb: number }
  | { kind: "free_over_threshold"; threshold: number; below: Exclude<ShippingStrategy, { kind: "free_over_threshold" }> };

export type ShippingConfig = {
  confirmed: boolean;
  strategy: ShippingStrategy;
  /** Shown for freight items and whenever a quote isn't possible. */
  freightMessage: string;
  handlingTime: string;
};

/** Values live in src/config/site-config.ts (shipping). */
const s = siteConfig.shipping;
const byWeight: Exclude<ShippingStrategy, { kind: "free_over_threshold" }> = {
  kind: "weight",
  defaultWeightLb: s.defaultWeightLb,
  overMaxRate: s.overMaxRate,
  tiers: s.weightTiers.map((t) => ({ ...t })),
};

export const shippingConfig: ShippingConfig = {
  confirmed: s.confirmed,
  strategy: s.freeOverThreshold !== null ? { kind: "free_over_threshold", threshold: s.freeOverThreshold, below: byWeight } : byWeight,
  freightMessage: s.freightMessage,
  handlingTime: s.handlingTime,
};

/** Marked as freight in the admin, or a complete engine/transmission (site config `autoFreight`). */
export function isFreightPart(part: { isFreight: boolean; categorySlug: string | null | undefined; price: number }): boolean {
  const { categories, minPrice } = s.autoFreight;
  return part.isFreight || (Boolean(part.categorySlug) && categories.includes(part.categorySlug!) && part.price >= minPrice);
}

export type ShippingItem = { weightLb: number | null; isFreight: boolean; quantity: number; price: number };

export type ShippingQuote =
  | { kind: "quote"; amount: number }
  | { kind: "freight"; message: string }
  | { kind: "unconfirmed" };

function quoteWith(strategy: ShippingStrategy, items: ShippingItem[]): number {
  switch (strategy.kind) {
    case "flat":
      return strategy.rate;
    case "weight": {
      const weight = items.reduce((sum, i) => sum + (i.weightLb ?? strategy.defaultWeightLb) * i.quantity, 0);
      const tier = [...strategy.tiers].sort((a, b) => a.maxLb - b.maxLb).find((t) => weight <= t.maxLb);
      return tier ? tier.rate : strategy.overMaxRate;
    }
    case "free_over_threshold": {
      const subtotal = items.reduce((sum, i) => sum + i.price * i.quantity, 0);
      return subtotal >= strategy.threshold ? 0 : quoteWith(strategy.below, items);
    }
  }
}

/** Pure function, shared by the product page, cart and (Phase 3) Stripe checkout. */
export function quoteShipping(items: ShippingItem[], config: ShippingConfig = shippingConfig): ShippingQuote {
  if (items.some((i) => i.isFreight)) return { kind: "freight", message: config.freightMessage };
  if (!config.confirmed) return { kind: "unconfirmed" };
  return { kind: "quote", amount: Math.round(quoteWith(config.strategy, items) * 100) / 100 };
}

/** One-line shipping summary for a single product. */
export function shippingSummary(item: ShippingItem, config: ShippingConfig = shippingConfig): string {
  const quote = quoteShipping([item], config);
  if (quote.kind === "freight") return quote.message;
  if (quote.kind === "unconfirmed") return `Ships in ${config.handlingTime} with tracking. Shipping confirmed before you pay.`;
  return quote.amount === 0
    ? `Free shipping. Ships in ${config.handlingTime}.`
    : `Shipping $${quote.amount.toFixed(2)}. Ships in ${config.handlingTime}.`;
}
