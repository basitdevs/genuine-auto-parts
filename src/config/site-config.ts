/**
 * ============================================================================
 *  SITE CONFIG: the one place for business details and store rules.
 * ============================================================================
 *
 * Everything the client still has to confirm is marked `TODO: confirm with client`.
 * Fill the values in here; components read them through src/content/business.ts,
 * src/content/shipping.ts and src/lib/warranty, never directly.
 *
 * Conventions
 *  - Text not yet known uses `todo("…")`. Placeholder text is never shown on the site:
 *    the field is hidden until a real value replaces it.
 *  - Opening hours: `null` = not confirmed yet (all null hides the hours everywhere),
 *    "closed" = closed that day, or { opens: "08:00", closes: "17:00" } (24-hour time).
 *  - Prices are in USD.
 *
 * After migration 0600, staff can also edit the business details, hours, policies and
 * shipping in /admin/settings. Saved admin values take priority over these defaults.
 *
 * Client-safe: no server-only imports.
 */

export const PLACEHOLDER = "__PLACEHOLDER__";
/** Marks a value that still has to come from the client. */
const todo = (what: string) => `${PLACEHOLDER} ${what}`;

export type DayHours = { opens: string; closes: string } | "closed" | null;
export type WeekDay = "monday" | "tuesday" | "wednesday" | "thursday" | "friday" | "saturday" | "sunday";

export type WarrantyPrice =
  /** Fixed price per part. */
  | { type: "flat"; amount: number }
  /** Percentage of the part's price, with an optional minimum per part. */
  | { type: "percent"; percent: number; min?: number };

export type WarrantyTier = {
  /** Stable id saved on orders and in the cart cookie (lowercase letters/digits, max 12). Don't rename once live. */
  id: string;
  label: string;
  days: number;
  price: WarrantyPrice;
};

/**
 * Paid extended warranty options, priced per part.
 * TODO: confirm prices with client. These are placeholders.
 */
const EXTENDED_WARRANTY_TIERS: WarrantyTier[] = [
  { id: "90d", label: "90-day", days: 90, price: { type: "percent", percent: 10, min: 9 } }, // TODO: confirm with client
  { id: "180d", label: "180-day", days: 180, price: { type: "percent", percent: 15, min: 14 } }, // TODO: confirm with client
  { id: "1y", label: "1-year", days: 365, price: { type: "percent", percent: 20, min: 19 } }, // TODO: confirm with client
];

export const siteConfig = {
  // --------------------------------------------------------------------------
  // Business identity
  // --------------------------------------------------------------------------
  business: {
    name: "Genuine Auto & Truck Parts",
    shortName: "Genuine Auto",
    legalName: todo("legal entity name"), // TODO: confirm with client
    tagline: "Genuine OEM parts. Recycler prices.",
    description: "Phoenix-based auto and truck dismantler selling tested, genuine OEM used parts, shipped nationwide.",
  },

  // --------------------------------------------------------------------------
  // Contact & location (contact page, header, footer, packing slips, JSON-LD)
  // --------------------------------------------------------------------------
  contact: {
    phone: todo("phone"), // TODO: confirm with client, e.g. "(602) 555-0100"
    email: todo("email"), // TODO: confirm with client
    address: {
      street: todo("street address"), // TODO: confirm with client, e.g. "1234 W Example Rd"
      city: "Phoenix",
      region: "AZ",
      postalCode: todo("ZIP"), // TODO: confirm with client
      country: "US",
    },
    /**
     * Map pin, used until the street address is set (from the shared Google Maps link).
     * Once the address is filled in, directions and the map embed use the address instead.
     */
    geo: { latitude: 33.5033879, longitude: -112.1005094 },
    /** TODO: confirm with client. */
    hours: {
      monday: null,
      tuesday: null,
      wednesday: null,
      thursday: null,
      friday: null,
      saturday: null,
      sunday: null,
    } satisfies Record<WeekDay, DayHours>,
  },

  // --------------------------------------------------------------------------
  // Google Business Profile
  // --------------------------------------------------------------------------
  google: {
    /**
     * TODO: confirm with client. Find it at
     * https://developers.google.com/maps/documentation/places/web-service/place-id
     * (search the business name). Until it's set, the review links are hidden.
     */
    placeId: todo("Google Place ID"),
    /** Optional "g.page/r/…/review" short link; used for "Leave a review" when set. */
    reviewShortUrl: null as string | null,
    /** Total reviews on the listing (shown next to the reviews section). */
    reviewCount: 49,
    /** Star rating (e.g. 4.8). Leave null until confirmed: no rating is shown or marked up. */
    ratingValue: null as number | null,
  },

  social: {
    facebook: null as string | null,
    instagram: null as string | null,
    ebayStore: null as string | null,
  },

  // --------------------------------------------------------------------------
  // Policies & warranty
  // --------------------------------------------------------------------------
  policies: {
    /** Return window (days from delivery). TODO: confirm with client. */
    returnDays: 30,
    /** Fee when the buyer changes their mind, or the part doesn't fit and we didn't verify the VIN. */
    restockingFeePercent: 20,
  },

  warranty: {
    /** Free warranty included with every part (days from delivery). */
    includedDays: 30,
    /** Paid extended warranty, chosen per item at checkout. */
    extended: {
      enabled: true,
      tiers: EXTENDED_WARRANTY_TIERS,
      /**
       * Which categories can get an extended warranty: "all", or a list of category slugs
       * (a parent slug covers its subcategories), e.g. ["engines-drivetrain", "ecus-modules-electrical"].
       * TODO: confirm with client.
       */
      eligibleCategories: "all" as "all" | string[],
    },
  },

  // --------------------------------------------------------------------------
  // Shipping (shown as "confirmed by email" until `confirmed` is true)
  // --------------------------------------------------------------------------
  shipping: {
    /** TODO: confirm with client, then set to true to quote shipping on the site. */
    confirmed: false,
    /** Free shipping at or above this order subtotal (null = never free). TODO: confirm with client. */
    freeOverThreshold: 150 as number | null,
    /** Rates by total weight. TODO: confirm with client. */
    weightTiers: [
      { maxLb: 2, rate: 9.95 },
      { maxLb: 10, rate: 14.95 },
      { maxLb: 30, rate: 24.95 },
      { maxLb: 70, rate: 49.95 },
    ],
    overMaxRate: 89,
    /** Assumed weight for parts without one. */
    defaultWeightLb: 5,
    handlingTime: "1–2 business days", // TODO: confirm with client
    freightMessage: "Ships by freight to a business address. We'll contact you with a quote before charging.",
    /**
     * Parts treated as freight without ticking "Ships by freight" in the admin: complete engines
     * and transmissions. The price floor leaves out the small parts (seals, gears, caps) that
     * eBay sellers list in the same categories.
     */
    autoFreight: {
      categories: ["engines-33615", "automatic-transmission-171115"] as string[],
      minPrice: 300,
    },
  },

  // --------------------------------------------------------------------------
  // Storefront links
  // --------------------------------------------------------------------------
  shop: {
    /** Category behind the hero's "Shop airbags" button (/parts?category=…). */
    airbagsCategorySlug: "airbags-safety",
  },
} as const;

export type SiteConfig = typeof siteConfig;

export const isPlaceholder = (value: string | null | undefined): boolean => !value || value.startsWith(PLACEHOLDER);
