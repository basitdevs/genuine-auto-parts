import { Suspense } from "react";
import type { Metadata } from "next";
import { Clock, ExternalLink, Mail, MapPin, Phone } from "lucide-react";
import { ContactForm } from "@/components/forms/contact-form";
import { PageHero } from "@/components/layout/page-hero";
import { Skeleton } from "@/components/ui/skeleton";
import { business as businessFile, isPlaceholder } from "@/content/business";
import { getBusiness } from "@/lib/settings/server";
import { getProductTitleBySku } from "@/lib/catalog/queries";
import { dailySchedule, telHref } from "@/lib/business/links";
import { CONTACT_TOPICS, type ContactTopic } from "@/lib/forms/schemas";

export const metadata: Metadata = {
  title: "Contact Us",
  description: `Contact ${businessFile.name}: part requests, fitment checks, offers and order questions.`,
  alternates: { canonical: "/contact" },
};

async function ContactFormFromParams({ searchParams }: { searchParams: PageProps<"/contact">["searchParams"] }) {
  const params = await searchParams;
  const rawTopic = typeof params.topic === "string" ? params.topic : "";
  const topic = (CONTACT_TOPICS.some((t) => t.value === rawTopic) ? rawTopic : "general") as ContactTopic;
  const sku = typeof params.sku === "string" && /^[A-Za-z0-9-]{1,80}$/.test(params.sku) ? params.sku : "";
  const productTitle = sku ? await getProductTitleBySku(sku) : null;
  return <ContactForm key={`${topic}:${sku}`} topic={topic} sku={sku} productTitle={productTitle ?? undefined} />;
}

export default async function ContactPage(props: PageProps<"/contact">) {
  const business = await getBusiness();
  const { address } = business;
  const hasPhone = !isPlaceholder(business.phone);
  const street = isPlaceholder(address.street) ? null : address.street;
  const schedule = dailySchedule(business.hours);
  return (
    <>
      <PageHero
        title="Contact us"
        description="Need a part we haven't listed, want to confirm fitment, or have a question about an order? We're here to help."
        crumbs={[{ label: "Contact" }]}
      />
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 lg:grid-cols-[1fr_380px]">
        <section aria-labelledby="contact-form-title" className="rounded-xl border bg-card p-5 shadow-sm sm:p-8">
          <h2 id="contact-form-title" className="mb-6 font-display text-2xl font-bold tracking-wide uppercase">Send us a message</h2>
          <Suspense fallback={<div className="space-y-4"><Skeleton className="h-11" /><Skeleton className="h-11" /><Skeleton className="h-32" /></div>}>
            <ContactFormFromParams searchParams={props.searchParams} />
          </Suspense>
        </section>

        <aside className="space-y-6">
          <section aria-labelledby="visit-title" className="rounded-xl bg-inverse p-6 text-inverse-foreground">
            <h2 id="visit-title" className="font-display text-xl font-bold tracking-wide uppercase">{hasPhone ? "Visit or call" : "Visit us"}</h2>
            <ul className="mt-4 space-y-4 text-sm">
              <li className="flex items-start gap-3">
                <MapPin className="mt-0.5 size-4 shrink-0 text-inverse-accent" aria-hidden />
                <address className="not-italic">
                  <span className="sr-only">Address: </span>
                  <span className="block font-semibold">{business.name}</span>
                  {street ? <span className="block">{street}</span> : null}
                  <span className="block">
                    {address.city}, {address.region}
                    {!isPlaceholder(address.postalCode) ? ` ${address.postalCode}` : ""}
                  </span>
                </address>
              </li>
              {hasPhone ? (
                <li className="flex items-center gap-3">
                  <Phone className="size-4 shrink-0 text-inverse-accent" aria-hidden />
                  <a href={telHref(business.phone)} className="font-semibold hover:text-inverse-accent">
                    <span className="sr-only">Call </span>
                    {business.phone}
                  </a>
                </li>
              ) : null}
              {!isPlaceholder(business.email) ? (
                <li className="flex items-center gap-3">
                  <Mail className="size-4 shrink-0 text-inverse-accent" aria-hidden />
                  <a href={`mailto:${business.email}`} className="break-all hover:text-inverse-accent">{business.email}</a>
                </li>
              ) : null}
              {schedule.length ? (
                <li className="flex items-start gap-3">
                  <Clock className="mt-0.5 size-4 shrink-0 text-inverse-accent" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <h3 className="font-semibold">Business hours</h3>
                    <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
                      {schedule.map((d) => (
                        <div key={d.day} className="contents">
                          <dt className={d.closed ? "text-inverse-muted" : undefined}>
                            <abbr title={d.day} className="no-underline">{d.short}</abbr>
                          </dt>
                          <dd className={d.closed ? "text-right text-inverse-muted" : "text-right tabular-nums"}>{d.text}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                </li>
              ) : null}
            </ul>
            <a
              href={business.directionsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-5 inline-flex items-center gap-2 text-sm font-bold tracking-wide text-inverse-accent uppercase hover:text-inverse-foreground"
            >
              Get directions <ExternalLink className="size-4" aria-hidden />
              <span className="sr-only">(opens in a new tab)</span>
            </a>
          </section>
          <div className="overflow-hidden rounded-xl border">
            <iframe
              title={`Map showing ${business.name}`}
              src={business.googleMapsEmbedUrl}
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              className="aspect-[4/3] w-full border-0"
            />
          </div>
        </aside>
      </div>
    </>
  );
}
