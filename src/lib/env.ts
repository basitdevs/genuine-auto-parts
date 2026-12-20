/**
 * Public env access. Values are inlined at build time by Next.js, so they must be
 * referenced as literal `process.env.NEXT_PUBLIC_*` expressions.
 */

/**
 * Canonical site origin, from NEXT_PUBLIC_SITE_URL only (e.g. https://www.example.com).
 * Used for metadata, canonical URLs, the sitemap, robots.txt, OG images, JSON-LD, emails
 * and Supabase auth redirects. Trailing slashes are removed; a missing protocol gets https.
 */
function normalizeSiteUrl(raw: string | undefined): string {
  const value = raw?.trim().replace(/\/+$/, "");
  if (!value) return "http://localhost:3000";
  return /^https?:\/\//i.test(value) ? value : `https://${value}`;
}

export const env = {
  siteUrl: normalizeSiteUrl(process.env.NEXT_PUBLIC_SITE_URL),
  /** True when NEXT_PUBLIC_SITE_URL is set (otherwise siteUrl is the localhost fallback). */
  siteUrlConfigured: Boolean(process.env.NEXT_PUBLIC_SITE_URL?.trim()),
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  supabaseKey:
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
};

/** False until .env.local is filled in. Lists then render their empty state instead of failing the build. */
export const isSupabaseConfigured = Boolean(env.supabaseUrl && env.supabaseKey);
