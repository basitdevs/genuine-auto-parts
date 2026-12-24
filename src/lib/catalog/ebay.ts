/** Public eBay listing URL from products.external_ids, or null when the part has no eBay item number. */
export function ebayListingUrl(externalIds: unknown): string | null {
  if (!externalIds || typeof externalIds !== "object" || Array.isArray(externalIds)) return null;
  const id = String((externalIds as Record<string, unknown>).ebay_item_id ?? "").trim();
  return /^\d{6,20}$/.test(id) ? `https://www.ebay.com/itm/${id}` : null;
}
