/**
 * Builds opening-hour rows, Google Maps links and Google review links from the business
 * details (src/config/site-config.ts, or the admin settings once saved). Client-safe.
 */
import { isPlaceholder, type DayHours, type WeekDay } from "@/config/site-config";

// ---------------------------------------------------------------------------- hours

/** Grouped hours as stored in settings and used for JSON-LD ("Mon–Fri 08:00–17:00"). */
export type OpeningHours = { days: string; opens: string; closes: string; schemaDays: string[] };

export const WEEK: { key: WeekDay; name: string; short: string }[] = [
  { key: "monday", name: "Monday", short: "Mon" },
  { key: "tuesday", name: "Tuesday", short: "Tue" },
  { key: "wednesday", name: "Wednesday", short: "Wed" },
  { key: "thursday", name: "Thursday", short: "Thu" },
  { key: "friday", name: "Friday", short: "Fri" },
  { key: "saturday", name: "Saturday", short: "Sat" },
  { key: "sunday", name: "Sunday", short: "Sun" },
];

/**
 * Per-day config → grouped hours (consecutive days with the same times are merged).
 * All days null = hours not confirmed yet → []. Once any day is set, unset days count as closed.
 */
export function groupWeeklyHours(week: Record<WeekDay, DayHours>): OpeningHours[] {
  const groups: { start: number; end: number; opens: string; closes: string }[] = [];
  WEEK.forEach(({ key }, i) => {
    const day = week[key];
    if (!day || day === "closed") return;
    const last = groups.at(-1);
    if (last && last.end === i - 1 && last.opens === day.opens && last.closes === day.closes) last.end = i;
    else groups.push({ start: i, end: i, opens: day.opens, closes: day.closes });
  });
  return groups.map((g) => ({
    days: g.start === g.end ? WEEK[g.start].short : `${WEEK[g.start].short}–${WEEK[g.end].short}`,
    opens: g.opens,
    closes: g.closes,
    schemaDays: WEEK.slice(g.start, g.end + 1).map((d) => d.name),
  }));
}

/** "08:00" → "8:00 AM", "17:30" → "5:30 PM". */
export function formatTime(value: string): string {
  const [h, m] = value.split(":").map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return value;
  const suffix = h >= 12 ? "PM" : "AM";
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}:${String(m).padStart(2, "0")} ${suffix}`;
}

/** Seven rows (Monday first) for display. Empty when the hours aren't confirmed yet. */
export function dailySchedule(hours: OpeningHours[]): { day: string; short: string; text: string; closed: boolean }[] {
  if (hours.length === 0) return [];
  return WEEK.map(({ name, short }) => {
    const group = hours.find((h) => h.schemaDays.includes(name));
    return group
      ? { day: name, short, text: `${formatTime(group.opens)} – ${formatTime(group.closes)}`, closed: false }
      : { day: name, short, text: "Closed", closed: true };
  });
}

// ---------------------------------------------------------------------------- maps

type Place = {
  name: string;
  address: { street: string; city: string; region: string; postalCode: string };
  geo: { latitude: number; longitude: number };
};

/** One-line address, or null until the street address is known. */
export function fullAddress(place: Place): string | null {
  const { street, city, region, postalCode } = place.address;
  if (isPlaceholder(street)) return null;
  return `${street}, ${city}, ${region}${isPlaceholder(postalCode) ? "" : ` ${postalCode}`}`;
}

/**
 * Directions, "view on map" and embed URLs, built from the address so updating the address
 * updates all of them. Falls back to the map pin until the street address is set.
 */
export function mapLinks(place: Place, placeId?: string | null) {
  const address = fullAddress(place);
  const query = address ? `${place.name}, ${address}` : `${place.geo.latitude},${place.geo.longitude}`;
  const pid = placeId && !isPlaceholder(placeId) ? placeId : null;
  const q = encodeURIComponent(query);
  return {
    directionsUrl: `https://www.google.com/maps/dir/?api=1&destination=${q}${pid ? `&destination_place_id=${encodeURIComponent(pid)}` : ""}`,
    viewUrl: `https://www.google.com/maps/search/?api=1&query=${q}${pid ? `&query_place_id=${encodeURIComponent(pid)}` : ""}`,
    embedUrl: `https://www.google.com/maps?q=${q}&z=16&output=embed`,
  };
}

// ---------------------------------------------------------------------------- reviews

/**
 * Google review links. null = hide the link (no Place ID yet). "Leave a review" prefers the
 * g.page short link when one is configured.
 */
export function googleReviewLinks(placeId: string | null | undefined, reviewShortUrl?: string | null) {
  const pid = placeId && !isPlaceholder(placeId) ? encodeURIComponent(placeId.trim()) : null;
  const shortUrl = reviewShortUrl && /^https:\/\//.test(reviewShortUrl) ? reviewShortUrl : null;
  return {
    readUrl: pid ? `https://search.google.com/local/reviews?placeid=${pid}` : null,
    writeUrl: shortUrl ?? (pid ? `https://search.google.com/local/writereview?placeid=${pid}` : null),
  };
}

/** "tel:" href from a display phone number. */
export const telHref = (phone: string) => `tel:${phone.replace(/[^+\d]/g, "")}`;
