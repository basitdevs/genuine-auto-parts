import { business as businessFile, isPlaceholder } from "@/content/business";
import { getBusiness } from "@/lib/settings/server";
import { env } from "@/lib/env";

type JsonLdValue = string | number | boolean | null | JsonLdValue[] | { [key: string]: JsonLdValue | undefined };

/** Renders schema.org JSON-LD. `<` is escaped so content can't break out of the script tag. */
export function JsonLd({ data }: { data: { [key: string]: JsonLdValue | undefined } }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }}
    />
  );
}

const known = (value: string) => (isPlaceholder(value) ? undefined : value);

const abs = (path: string) => (path.startsWith("http") ? path : `${env.siteUrl}${path.startsWith("/") ? "" : "/"}${path}`);

export const STORE_ID = `${env.siteUrl}/#store`;

/** Return policy shared by the store and every product offer (Google merchant listings). */
export function returnPolicyJsonLd(returnDays: number) {
  return {
    "@type": "MerchantReturnPolicy",
    applicableCountry: "US",
    returnPolicyCategory: "https://schema.org/MerchantReturnFiniteReturnWindow",
    merchantReturnDays: returnDays,
    returnMethod: "https://schema.org/ReturnByMail",
    merchantReturnLink: abs("/policies/returns"),
  };
}

export async function storeJsonLd() {
  const business = await getBusiness();
  const { address } = business;
  return {
    "@context": "https://schema.org",
    "@type": "AutoPartsStore",
    "@id": STORE_ID,
    name: business.name,
    description: business.description,
    url: env.siteUrl,
    logo: `${env.siteUrl}/brand/logo.png`,
    image: `${env.siteUrl}/opengraph-image`,
    telephone: known(business.phone),
    email: known(business.email),
    priceRange: "$$",
    currenciesAccepted: "USD",
    areaServed: { "@type": "Country", name: "United States" },
    hasMerchantReturnPolicy: returnPolicyJsonLd(business.policies.returnDays),
    address: {
      "@type": "PostalAddress",
      streetAddress: known(address.street),
      addressLocality: address.city,
      addressRegion: address.region,
      postalCode: known(address.postalCode),
      addressCountry: address.country,
    },
    geo: { "@type": "GeoCoordinates", latitude: business.geo.latitude, longitude: business.geo.longitude },
    hasMap: business.googleMapsUrl,
    openingHoursSpecification: business.hours.length
      ? business.hours.map((h) => ({ "@type": "OpeningHoursSpecification", dayOfWeek: h.schemaDays, opens: h.opens, closes: h.closes }))
      : undefined,
    aggregateRating: business.rating
      ? { "@type": "AggregateRating", ratingValue: business.rating.value, reviewCount: business.rating.count }
      : undefined,
    sameAs: [business.social.facebook, business.social.instagram, business.social.ebayStore].filter(
      (s): s is string => Boolean(s),
    ),
  };
}

export function websiteJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${env.siteUrl}/#website`,
    name: businessFile.name,
    url: env.siteUrl,
    publisher: { "@id": STORE_ID },
    inLanguage: "en-US",
    potentialAction: {
      "@type": "SearchAction",
      target: { "@type": "EntryPoint", urlTemplate: `${env.siteUrl}/parts?q={search_term_string}` },
      "query-input": "required name=search_term_string",
    },
  };
}

export type BreadcrumbItem = { name: string; href?: string };

/**
 * BreadcrumbList matching the visible breadcrumb. "Home" is added first; the last item
 * (the current page) may omit `href`, as Google allows.
 */
export function breadcrumbJsonLd(items: BreadcrumbItem[]) {
  // Google needs a URL on every item but the last, so link-less middle crumbs (e.g. "Policies") are skipped.
  const all = [{ name: "Home", href: "/" }, ...items].filter((item, i, list) => item.href || i === list.length - 1);
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: all.map((item, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: item.name,
      item: item.href ? abs(item.href) : undefined,
    })),
  };
}

/** ItemList of product URLs for listing pages (summary-page carousel markup). */
export function productListJsonLd(name: string, products: { slug: string; title: string }[], startPosition = 1) {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name,
    numberOfItems: products.length,
    itemListElement: products.map((p, i) => ({
      "@type": "ListItem",
      position: startPosition + i,
      url: abs(`/parts/${p.slug}`),
      name: p.title,
    })),
  };
}

const CONDITION_URL: Record<string, string> = {
  new: "https://schema.org/NewCondition",
  remanufactured: "https://schema.org/RefurbishedCondition",
};

type ProductLdInput = {
  slug: string;
  title: string;
  sku: string;
  description: string | null;
  oemPartNumber: string | null;
  interchangeNumbers: string[];
  brand: string | null;
  condition: string;
  conditionLabel: string;
  placement: string | null;
  price: number;
  images: { src: string }[];
  category: { name: string; parent: { name: string } | null } | null;
  warrantyDays: number;
  soldOut: boolean;
  /** Grouped fitment lines, e.g. { make: "BMW", model: "3 Series", trim: "328i", years: [2012, …] }. */
  fitments: { make: string; model: string | null; trim: string | null; engine: string | null; years: number[] }[];
};

/**
 * Product + Offer for Google product snippets and merchant listings. Only facts the page
 * shows are included: no invented ratings, GTINs or delivery times. Shipping is added
 * only once a real rate is configured (`shippingRate`); `showPrice: false` ("Call for
 * price") leaves the offer out so the markup never shows a price the page hides.
 */
export function productJsonLd(
  p: ProductLdInput,
  opts: { returnDays: number; showPrice: boolean; shippingRate: number | null },
) {
  const url = abs(`/parts/${p.slug}`);
  const condition = CONDITION_URL[p.condition] ?? "https://schema.org/UsedCondition";
  const makes = [...new Set(p.fitments.map((f) => f.make))];
  const brand = p.brand ?? (makes.length === 1 ? makes[0] : null);
  const description = (p.description ?? "").replace(/\s+/g, " ").trim();
  const yearSpan = (years: number[]) => {
    const sorted = [...years].sort((a, b) => a - b);
    return sorted.length ? (sorted[0] === sorted.at(-1) ? `${sorted[0]}` : `${sorted[0]}–${sorted.at(-1)}`) : "";
  };

  const properties = [
    p.oemPartNumber ? { "@type": "PropertyValue", name: "OEM part number", value: p.oemPartNumber } : null,
    p.interchangeNumbers.length ? { "@type": "PropertyValue", name: "Interchange number", value: p.interchangeNumbers.join(", ") } : null,
    p.placement ? { "@type": "PropertyValue", name: "Placement", value: p.placement } : null,
    { "@type": "PropertyValue", name: "Condition", value: p.conditionLabel },
  ].filter((x): x is { "@type": string; name: string; value: string } => x !== null);

  return {
    "@context": "https://schema.org",
    "@type": "Product",
    "@id": `${url}#product`,
    url,
    name: p.title,
    sku: p.sku,
    mpn: p.oemPartNumber ?? undefined,
    image: p.images.length ? p.images.map((i) => abs(i.src)) : undefined,
    description: (description || `${p.conditionLabel} ${p.title}`).slice(0, 5000),
    brand: brand ? { "@type": "Brand", name: brand } : undefined,
    category: p.category ? (p.category.parent ? `${p.category.parent.name} > ${p.category.name}` : p.category.name) : undefined,
    itemCondition: condition,
    additionalProperty: properties,
    isAccessoryOrSparePartFor: p.fitments.length
      ? p.fitments.slice(0, 30).map((f) => ({
          "@type": "Car",
          name: [yearSpan(f.years), f.make, f.model, f.trim, f.engine].filter(Boolean).join(" "),
          brand: { "@type": "Brand", name: f.make },
          model: f.model ?? undefined,
        }))
      : undefined,
    offers: opts.showPrice
      ? {
          "@type": "Offer",
          url,
          priceCurrency: "USD",
          price: p.price.toFixed(2),
          availability: p.soldOut ? "https://schema.org/SoldOut" : "https://schema.org/InStock",
          itemCondition: condition,
          seller: { "@id": STORE_ID },
          hasMerchantReturnPolicy: returnPolicyJsonLd(opts.returnDays),
          shippingDetails:
            opts.shippingRate !== null
              ? {
                  "@type": "OfferShippingDetails",
                  shippingRate: { "@type": "MonetaryAmount", value: opts.shippingRate.toFixed(2), currency: "USD" },
                  shippingDestination: { "@type": "DefinedRegion", addressCountry: "US" },
                }
              : undefined,
          warranty: p.warrantyDays
            ? {
                "@type": "WarrantyPromise",
                durationOfWarranty: { "@type": "QuantitativeValue", value: p.warrantyDays, unitCode: "DAY" },
              }
            : undefined,
        }
      : undefined,
  };
}
