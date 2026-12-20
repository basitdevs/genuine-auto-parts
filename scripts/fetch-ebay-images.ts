/**
 * Pulls every listing photo from eBay into product_images, using eBay's free Browse API.
 *
 *   npm run images:ebay -- --dry-run --limit 5     # test: fetch 5 listings, print what would be saved
 *   npm run images:ebay                             # all products that have no photos yet (resumable)
 *   npm run images:ebay -- --limit 200              # only the next 200 products
 *   npm run images:ebay -- --retry-missing          # also retry listings eBay said were ended/not found
 *   npm run images:ebay -- --max-calls 2000         # stop after 2000 eBay calls (default 4900/day)
 *
 * Needs a free eBay developer keyset (developer.ebay.com → Application Keys → Production):
 *   EBAY_CLIENT_ID=...       (App ID)
 *   EBAY_CLIENT_SECRET=...   (Cert ID)
 *
 * Photos are saved as external_url rows pointing at i.ebayimg.com (full size, s-l1600), which the
 * site already renders through next/image. Nothing is downloaded, so this costs no storage. To copy
 * them into Supabase Storage later, use Admin → Imports → "Copy photos into storage".
 *
 * The Browse API allows 5,000 calls a day by default and needs one call per listing, so 6.5k products
 * take two runs on two days. Each run skips products that already have photos and listings eBay
 * reported as ended (kept in data/reports/ebay-images-state.json), and stops cleanly at the quota.
 */
import { config } from "dotenv";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

config({ path: [".env.local", ".env"], quiet: true });

const EBAY_API = "https://api.ebay.com";
const MARKETPLACE = "EBAY_US";
const CONCURRENCY = 4;
const FLUSH_EVERY = 25; // products per database insert
const STATE_FILE = "data/reports/ebay-images-state.json";

type Args = { dryRun: boolean; limit: number | null; maxCalls: number; retryMissing: boolean; verbose: boolean };
type Product = { id: string; title: string; itemId: string };
type ImageRow = { product_id: string; external_url: string; alt: string; position: number };
type State = { missing: Record<string, { reason: string; at: string }> };

function parseArgs(argv: string[]): Args {
  const num = (flag: string) => {
    const i = argv.indexOf(flag);
    if (i < 0) return null;
    const n = Number(argv[i + 1]);
    if (!Number.isInteger(n) || n <= 0) {
      console.error(`${flag} needs a positive whole number`);
      process.exit(1);
    }
    return n;
  };
  return {
    dryRun: argv.includes("--dry-run"),
    limit: num("--limit"),
    maxCalls: num("--max-calls") ?? 4900,
    retryMissing: argv.includes("--retry-missing"),
    verbose: argv.includes("--verbose"),
  };
}

// ---------------------------------------------------------------- Supabase

function adminClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set (.env.local)");
  return createClient(url, key, { auth: { persistSession: false }, global: { fetch: resilientFetch } });
}

/** fetch with a timeout and retries: supabase-js has no default timeout, so a dropped connection would hang forever. */
async function resilientFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const attempts = 4;
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(input, { ...init, signal: AbortSignal.timeout(60_000) });
      if (res.status >= 500 && attempt < attempts) throw new Error(`HTTP ${res.status}`);
      return res;
    } catch (error) {
      if (attempt >= attempts) throw error;
      await sleep(1000 * 2 ** (attempt - 1));
    }
  }
}

/** Products from eBay that have no photos yet. One embedded count per product, paged 1000 at a time. */
async function productsWithoutImages(db: SupabaseClient): Promise<Product[]> {
  const out: Product[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db
      .from("products")
      .select("id, title, external_ids, product_images(count)")
      .eq("source", "ebay")
      .in("status", ["active", "sold"])
      .order("listed_at", { ascending: false, nullsFirst: false })
      .order("id")
      .range(from, from + 999);
    if (error) throw new Error(`load products: ${error.message}`);
    for (const row of data ?? []) {
      const count = (row.product_images as { count: number }[] | null)?.[0]?.count ?? 0;
      const itemId = String((row.external_ids as Record<string, unknown> | null)?.ebay_item_id ?? "");
      if (count === 0 && /^\d{9,15}$/.test(itemId)) out.push({ id: row.id, title: row.title, itemId });
    }
    if (!data || data.length < 1000) return out;
  }
}

// ---------------------------------------------------------------- eBay

class QuotaExceeded extends Error {}

let token: { value: string; expiresAt: number } | null = null;

/** Application access token (client credentials grant), cached until 5 minutes before expiry. */
async function appToken(): Promise<string> {
  if (token && Date.now() < token.expiresAt) return token.value;
  const id = process.env.EBAY_CLIENT_ID?.trim();
  const secret = process.env.EBAY_CLIENT_SECRET?.trim();
  if (!id || !secret) {
    console.error(
      "EBAY_CLIENT_ID and EBAY_CLIENT_SECRET must be set in .env.local.\n" +
        "Get them free at https://developer.ebay.com → Hi <name> → Application Keys → Production keyset (App ID + Cert ID).",
    );
    process.exit(1);
  }
  const res = await fetch(`${EBAY_API}/identity/v1/oauth2/token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`,
    },
    body: new URLSearchParams({ grant_type: "client_credentials", scope: "https://api.ebay.com/oauth/api_scope" }),
    signal: AbortSignal.timeout(30_000),
  });
  const body = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error_description?: string };
  if (!res.ok || !body.access_token) {
    console.error(
      `eBay rejected the keys (HTTP ${res.status}): ${body.error_description ?? "no details"}.\n` +
        "Check on developer.ebay.com → Application Keys:\n" +
        "  1. Use the Production keyset (App ID has -PRD-), not Sandbox (-SBX-).\n" +
        "  2. App ID and Cert ID must come from the same keyset.\n" +
        "  3. A new Production keyset stays disabled until you handle 'Marketplace Account Deletion'\n" +
        "     (Alerts & Notifications): pick 'Not persisting eBay data' / apply for exemption, or add an endpoint.",
    );
    process.exit(1);
  }
  token = { value: body.access_token, expiresAt: Date.now() + ((body.expires_in ?? 7200) - 300) * 1000 };
  return token.value;
}

let calls = 0;

type EbayItem = { image?: { imageUrl?: string }; additionalImages?: { imageUrl?: string }[] };
type EbayError = { errors?: { errorId?: number; message?: string }[] };
type Fetched = { ok: true; urls: string[] } | { ok: false; missing: boolean; reason: string };

/** GET a Browse API path. Retries 5xx/network errors; a 429 that persists means the daily quota is used up. */
async function browse(path: string): Promise<{ status: number; body: unknown }> {
  for (let attempt = 1; ; attempt++) {
    calls++;
    try {
      const res = await fetch(`${EBAY_API}/buy/browse/v1${path}`, {
        headers: { Authorization: `Bearer ${await appToken()}`, "X-EBAY-C-MARKETPLACE-ID": MARKETPLACE },
        signal: AbortSignal.timeout(30_000),
      });
      if (res.status === 401 && attempt < 3) {
        token = null; // expired early: get a new one
        continue;
      }
      if (res.status === 429) {
        if (attempt >= 3) throw new QuotaExceeded("eBay returned 429 (daily call limit reached)");
        await sleep(15_000 * attempt);
        continue;
      }
      if (res.status >= 500 && attempt < 4) {
        await sleep(2000 * 2 ** attempt);
        continue;
      }
      return { status: res.status, body: await res.json().catch(() => ({})) };
    } catch (error) {
      if (error instanceof QuotaExceeded || attempt >= 4) throw error;
      await sleep(2000 * 2 ** attempt);
    }
  }
}

/** Every photo of one listing, largest size, in listing order. Handles multi-variation listings too. */
async function fetchListingPhotos(itemId: string): Promise<Fetched> {
  const { status, body } = await browse(`/item/get_item_by_legacy_id?legacy_item_id=${itemId}`);
  if (status === 200) return { ok: true, urls: photoUrls([body as EbayItem]) };

  const errors = (body as EbayError).errors ?? [];
  // 11006: the listing has variations; fetch the group instead.
  if (errors.some((e) => e.errorId === 11006)) {
    const group = await browse(`/item/get_items_by_item_group?item_group_id=${itemId}`);
    if (group.status === 200) {
      const items = (group.body as { items?: EbayItem[]; commonDescriptions?: unknown }).items ?? [];
      return { ok: true, urls: photoUrls(items) };
    }
  }
  const reason = errors[0]?.message ?? `HTTP ${status}`;
  // 404 / 11001: ended, sold or removed. Remember it so the next run doesn't spend a call on it.
  const missing = status === 404 || errors.some((e) => e.errorId === 11001);
  return { ok: false, missing, reason };
}

/** Main photo first, then the rest; deduplicated; rewritten to the 1600px size eBay serves for every photo. */
function photoUrls(items: EbayItem[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    for (const raw of [item.image?.imageUrl, ...(item.additionalImages ?? []).map((i) => i.imageUrl)]) {
      if (!raw) continue;
      let url: URL;
      try {
        url = new URL(raw);
      } catch {
        continue;
      }
      if (url.hostname !== "i.ebayimg.com") continue; // the site only allows this host in next.config
      url.protocol = "https:";
      url.search = "";
      url.pathname = url.pathname.replace(/\/s-l\d+\.(jpe?g|png|webp|gif)$/i, "/s-l1600.jpg");
      const key = url.pathname.match(/\/images\/g\/([^/]+)\//)?.[1] ?? url.pathname; // same photo, other size
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(url.toString());
    }
  }
  return out;
}

// ---------------------------------------------------------------- state

function loadState(): State {
  if (!existsSync(STATE_FILE)) return { missing: {} };
  try {
    return { missing: {}, ...(JSON.parse(readFileSync(STATE_FILE, "utf8")) as Partial<State>) };
  } catch {
    return { missing: {} };
  }
}

function saveState(state: State) {
  mkdirSync("data/reports", { recursive: true });
  writeFileSync(STATE_FILE, JSON.stringify(state, null, 1));
}

/** Tells the running site to refresh catalog caches (skipped unless REVALIDATE_SECRET is set). */
async function revalidateSite() {
  const site = process.env.NEXT_PUBLIC_SITE_URL;
  const secret = process.env.REVALIDATE_SECRET;
  if (!site || !secret) return;
  try {
    const res = await fetch(`${site}/api/revalidate`, { method: "POST", headers: { Authorization: `Bearer ${secret}` }, signal: AbortSignal.timeout(30_000) });
    console.log(res.ok ? `Revalidated catalog cache on ${site}` : `Revalidate request failed (${res.status})`);
  } catch {
    console.log(`Could not reach ${site} to revalidate; pages refresh within the hour anyway.`);
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- main

async function main() {
  const args = parseArgs(process.argv.slice(2));
  await appToken(); // fail fast on missing/wrong keys
  const db = adminClient();
  const state = loadState();

  console.log("Finding products without photos…");
  const all = await productsWithoutImages(db);
  const skippedMissing = args.retryMissing ? 0 : all.filter((p) => state.missing[p.itemId]).length;
  let queue = args.retryMissing ? all : all.filter((p) => !state.missing[p.itemId]);
  if (args.limit) queue = queue.slice(0, args.limit);
  console.log(
    `${all.length} products have no photos` +
      (skippedMissing ? ` (${skippedMissing} skipped: listing ended on eBay; use --retry-missing to try again)` : "") +
      `. Fetching ${queue.length}${args.dryRun ? " (dry run, nothing is saved)" : ""}, at most ${args.maxCalls} eBay calls.`,
  );
  if (!queue.length) return;

  let done = 0;
  let withPhotos = 0;
  let photos = 0;
  let noPhotos = 0;
  let missing = 0;
  let failed = 0;
  let stopReason: string | null = null;
  let pending: ImageRow[] = [];
  let pendingProducts = 0;

  const flush = async () => {
    if (!pending.length || args.dryRun) {
      pending = [];
      pendingProducts = 0;
      return;
    }
    const batch = pending;
    pending = [];
    pendingProducts = 0;
    const { error } = await db.from("product_images").insert(batch);
    if (error) throw new Error(`insert photos: ${error.message}`);
  };

  let next = 0;
  const worker = async () => {
    while (!stopReason) {
      const product = queue[next++];
      if (!product) return;
      if (calls >= args.maxCalls) {
        stopReason = `reached --max-calls ${args.maxCalls}`;
        return;
      }
      let result: Fetched;
      try {
        result = await fetchListingPhotos(product.itemId);
      } catch (error) {
        if (error instanceof QuotaExceeded) stopReason = error.message;
        else {
          failed++;
          console.warn(`\n  ${product.itemId}: ${error instanceof Error ? error.message : String(error)}`);
        }
        continue;
      }
      done++;
      if (result.ok && result.urls.length) {
        withPhotos++;
        photos += result.urls.length;
        delete state.missing[product.itemId];
        result.urls.forEach((url, i) =>
          pending.push({
            product_id: product.id,
            external_url: url,
            alt: i === 0 ? product.title : `${product.title} – photo ${i + 1} of ${result.urls.length}`,
            position: i,
          }),
        );
        pendingProducts++;
        if (args.verbose || args.dryRun) console.log(`\n  ${product.itemId} ${product.title}\n    ${result.urls.length} photos: ${result.urls.join("\n             ")}`);
      } else if (result.ok) {
        noPhotos++;
      } else if (result.missing) {
        missing++;
        state.missing[product.itemId] = { reason: result.reason, at: new Date().toISOString() };
        if (args.verbose) console.log(`\n  ${product.itemId}: not on eBay (${result.reason})`);
      } else {
        failed++;
        console.warn(`\n  ${product.itemId}: ${result.reason}`);
      }
      if (pendingProducts >= FLUSH_EVERY) {
        await flush();
        if (!args.dryRun) saveState(state);
      }
      if (!args.dryRun && !args.verbose) {
        process.stdout.write(`\r  ${done}/${queue.length} listings · ${photos} photos · ${missing} ended · ${failed} errors · ${calls} calls   `);
      }
    }
  };

  try {
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  } finally {
    await flush();
    if (!args.dryRun) saveState(state);
  }

  console.log(
    `\n\nDone: ${withPhotos} products got ${photos} photos (${withPhotos ? (photos / withPhotos).toFixed(1) : 0} each). ` +
      `${missing} listings have ended on eBay, ${noPhotos} had no photos, ${failed} errors. ${calls} eBay calls used.`,
  );
  const left = queue.length - done - failed;
  if (stopReason) console.log(`Stopped early: ${stopReason}. ${left} products left: run the same command again tomorrow to continue.`);
  if (!args.dryRun && photos) await revalidateSite();
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
