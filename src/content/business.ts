/**
 * Business details in the shape the storefront uses, derived from the central config.
 *
 * ⚠️  Don't edit values here: change src/config/site-config.ts (look for
 *     "TODO: confirm with client"). Placeholder values are never shown on the site.
 */
import { env } from "@/lib/env";
import { groupWeeklyHours, mapLinks, type OpeningHours } from "@/lib/business/links";
import { PLACEHOLDER, isPlaceholder, siteConfig } from "@/config/site-config";

export { PLACEHOLDER, isPlaceholder };
export type { OpeningHours };

const { contact, google } = siteConfig;
const maps = mapLinks({ name: siteConfig.business.name, address: contact.address, geo: contact.geo }, google.placeId);

export const business = {
  name: siteConfig.business.name,
  shortName: siteConfig.business.shortName,
  legalName: siteConfig.business.legalName,
  tagline: siteConfig.business.tagline,
  description: siteConfig.business.description,
  url: env.siteUrl,

  phone: contact.phone,
  email: contact.email,
  address: { ...contact.address },
  geo: contact.geo,
  /** Built from the address (falls back to the map pin until the street is set). */
  googleMapsUrl: maps.viewUrl,
  googleMapsEmbedUrl: maps.embedUrl,
  directionsUrl: maps.directionsUrl,

  /** Grouped from the per-day hours in the config. Empty = "hours coming soon". */
  hours: groupWeeklyHours(contact.hours),

  google: { placeId: google.placeId, reviewShortUrl: google.reviewShortUrl },
  rating: google.ratingValue ? { value: google.ratingValue, count: google.reviewCount } : null,
  googleReviewCount: google.reviewCount,

  social: { ...siteConfig.social },

  /** warrantyDays = the free warranty included with every part. */
  policies: {
    warrantyDays: siteConfig.warranty.includedDays,
    returnDays: siteConfig.policies.returnDays,
  },
};

export type Business = typeof business;
