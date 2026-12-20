/**
 * Warranty options and prices, from src/config/site-config.ts (warranty).
 *
 * Pure and client-safe so the cart UI can show the same numbers, but the server is the
 * authority: cart totals and order requests always recompute prices here from the
 * database price of each part. A client-sent price is never used.
 */
import { siteConfig, type WarrantyTier } from "@/config/site-config";

export const INCLUDED_WARRANTY_ID = "included";
const TIER_ID = /^[a-z0-9]{1,12}$/;

export type WarrantyOption = {
  /** "included" or a tier id from the config. */
  id: string;
  label: string;
  days: number;
  /** Price per part (0 for the included warranty). */
  unitPrice: number;
  included: boolean;
};

const config = siteConfig.warranty;

export const includedWarrantyDays = config.includedDays;

export function includedWarranty(): WarrantyOption {
  return { id: INCLUDED_WARRANTY_ID, label: `Included ${config.includedDays}-day`, days: config.includedDays, unitPrice: 0, included: true };
}

/** Valid tier ids for cookie parsing (unknown ids fall back to the included warranty). */
export const isWarrantyId = (value: string | undefined | null): value is string =>
  Boolean(value) && TIER_ID.test(value!) && (value === INCLUDED_WARRANTY_ID || config.extended.tiers.some((t) => t.id === value));

const roundCents = (n: number) => Math.round(n * 100) / 100;

/** Price per part for a tier, rounded to cents. */
export function tierUnitPrice(tier: WarrantyTier, partPrice: number): number {
  if (tier.price.type === "flat") return roundCents(Math.max(0, tier.price.amount));
  const pct = roundCents((Math.max(0, partPrice) * tier.price.percent) / 100);
  return roundCents(Math.max(pct, tier.price.min ?? 0));
}

/**
 * Whether a part can get an extended warranty. `categorySlugs` = the part's category and
 * its parent category (a parent slug in the config covers its subcategories).
 */
export function isExtendedWarrantyEligible(categorySlugs: (string | null | undefined)[]): boolean {
  if (!config.extended.enabled || config.extended.tiers.length === 0) return false;
  const eligible = config.extended.eligibleCategories;
  if (eligible === "all") return true;
  return categorySlugs.some((slug) => Boolean(slug) && eligible.includes(slug!));
}

/** Every option for a part: the included warranty first, then the paid tiers (if eligible). */
export function warrantyOptions(partPrice: number, eligible: boolean): WarrantyOption[] {
  const paid = eligible
    ? config.extended.tiers.map((t) => ({ id: t.id, label: t.label, days: t.days, unitPrice: tierUnitPrice(t, partPrice), included: false }))
    : [];
  return [includedWarranty(), ...paid];
}

/** The selected option, recomputed from the config; anything unknown or ineligible → included. */
export function resolveWarranty(tierId: string | null | undefined, partPrice: number, eligible: boolean): WarrantyOption {
  return warrantyOptions(partPrice, eligible).find((o) => o.id === tierId) ?? includedWarranty();
}

/** "1-year extended warranty" / "Included 30-day warranty". */
export const warrantyName = (o: Pick<WarrantyOption, "label" | "included">) => (o.included ? `${o.label} warranty` : `${o.label} extended warranty`);
