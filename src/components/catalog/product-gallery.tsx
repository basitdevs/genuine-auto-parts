"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { CardImage } from "@/lib/catalog/types";
import { cn } from "@/lib/utils";
import { PartImage } from "./part-image";

/** Main photo with prev/next + every thumbnail (first photo loads eagerly; it's the LCP image). */
export function ProductGallery({ images, icon }: { images: CardImage[]; icon: string | null }) {
  const [active, setActive] = useState(0);
  const count = images.length;
  const current = images[active] ?? images[0] ?? null;
  const go = (delta: number) => setActive((i) => (i + delta + count) % count);

  return (
    <div>
      <div
        className="relative"
        role={count > 1 ? "region" : undefined}
        aria-roledescription={count > 1 ? "carousel" : undefined}
        aria-label={count > 1 ? "Product photos" : undefined}
        tabIndex={count > 1 ? 0 : undefined}
        onKeyDown={(e) => {
          if (count < 2) return;
          if (e.key === "ArrowLeft") go(-1);
          else if (e.key === "ArrowRight") go(1);
          else return;
          e.preventDefault();
        }}
      >
        <PartImage image={current} icon={icon} sizes="(min-width: 1024px) 600px, 100vw" eager fit="contain" className="rounded-lg border bg-white" />
        {count > 1 ? (
          <>
            <GalleryButton side="left" label="Previous photo" onClick={() => go(-1)} />
            <GalleryButton side="right" label="Next photo" onClick={() => go(1)} />
            <span aria-live="polite" className="absolute right-2 bottom-2 rounded-sm bg-foreground/75 px-2 py-0.5 text-xs font-medium text-background tabular-nums">
              {active + 1} / {count}
            </span>
          </>
        ) : null}
      </div>
      {count > 1 ? (
        <ul className="mt-3 grid grid-cols-5 gap-2 sm:grid-cols-6" aria-label="All product photos">
          {images.map((img, i) => (
            <li key={img.src}>
              <button
                type="button"
                onClick={() => setActive(i)}
                aria-label={`Show photo ${i + 1} of ${count}`}
                aria-current={i === active || undefined}
                className={cn(
                  "block w-full overflow-hidden rounded-md border-2 transition-colors",
                  i === active ? "border-primary" : "border-transparent hover:border-foreground/30",
                )}
              >
                <PartImage image={img} sizes="120px" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function GalleryButton({ side, label, onClick }: { side: "left" | "right"; label: string; onClick: () => void }) {
  const Icon = side === "left" ? ChevronLeft : ChevronRight;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className={cn(
        "absolute top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-full border bg-background/85 text-foreground shadow-sm backdrop-blur transition-colors hover:bg-background focus-visible:outline-2 focus-visible:outline-primary",
        side === "left" ? "left-2" : "right-2",
      )}
    >
      <Icon className="size-5" aria-hidden />
    </button>
  );
}
