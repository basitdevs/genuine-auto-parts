import "server-only";
import { cookies } from "next/headers";
import { z } from "zod";

/**
 * Short-lived summary of the order request the visitor just sent, shown on the
 * confirmation screen (/cart?sent=1). It lives in an httpOnly cookie of this browser only,
 * so no order details are exposed through the URL. Expires after 30 minutes.
 */
const COOKIE = "gatp_last_order";
const MAX_ITEMS = 12;

const summarySchema = z.object({
  /** Order number, or null when it was saved as a lead (before migration 0600). */
  n: z.string().max(40).nullable(),
  items: z
    .array(
      z.object({
        t: z.string().max(80),
        q: z.number().int().min(1).max(99),
        p: z.number().min(0),
        /** Extended warranty: label, days, price per part. */
        w: z.object({ l: z.string().max(40), d: z.number().int(), p: z.number().min(0) }).nullable(),
      }),
    )
    .max(MAX_ITEMS),
  more: z.number().int().min(0),
  sub: z.number().min(0),
  war: z.number().min(0),
});
export type LastOrder = z.infer<typeof summarySchema>;

export async function saveLastOrder(summary: LastOrder): Promise<void> {
  const store = await cookies();
  const trimmed: LastOrder = {
    ...summary,
    items: summary.items.slice(0, MAX_ITEMS).map((i) => ({ ...i, t: i.t.slice(0, 80) })),
    more: summary.more + Math.max(0, summary.items.length - MAX_ITEMS),
  };
  store.set(COOKIE, Buffer.from(JSON.stringify(trimmed)).toString("base64url"), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/cart",
    maxAge: 30 * 60,
  });
}

export async function readLastOrder(): Promise<LastOrder | null> {
  const raw = (await cookies()).get(COOKIE)?.value;
  if (!raw) return null;
  try {
    const parsed = summarySchema.safeParse(JSON.parse(Buffer.from(raw, "base64url").toString("utf8")));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
