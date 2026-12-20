"use client";

import { useState } from "react";
import { Loader2, Minus, Plus } from "lucide-react";
import { parseQuantity } from "@/lib/cart/limits";
import { cn } from "@/lib/utils";

type Props = {
  value: number;
  max: number;
  min?: number;
  onChange: (next: number) => void;
  label: string;
  busy?: boolean;
  size?: "sm" | "md" | "lg";
  className?: string;
};

const SIZES = {
  sm: { box: "h-8", btn: "size-8", input: "w-10 text-sm", icon: "size-3.5" },
  md: { box: "h-10", btn: "size-10", input: "w-12 text-sm", icon: "size-4" },
  lg: { box: "h-12", btn: "size-12", input: "w-14 text-base", icon: "size-4" },
} as const;

/**
 * − [value] + control. The number can also be typed: it's applied on Enter or blur and
 * clamped to min…max (an empty or invalid entry snaps back). Buttons disable at the limits.
 */
export function QuantityStepper({ value, max, min = 1, onChange, label, busy = false, size = "sm", className }: Props) {
  const s = SIZES[size];
  const [draft, setDraft] = useState<string | null>(null);
  const locked = max <= min;

  const commit = () => {
    if (draft === null) return;
    const typed = parseQuantity(draft);
    setDraft(null);
    if (typed === null) return;
    const next = Math.min(max, Math.max(min, typed));
    if (next !== value) onChange(next);
  };

  const btn = cn(
    s.btn,
    "inline-flex shrink-0 items-center justify-center text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-35",
  );

  return (
    <div role="group" aria-label={label} className={cn("inline-flex items-center rounded-md border bg-background", s.box, className)}>
      <button type="button" onClick={() => onChange(value - 1)} disabled={busy || value <= min} className={cn(btn, "rounded-l-md")} aria-label="Decrease quantity">
        <Minus className={s.icon} aria-hidden />
      </button>
      <span className={cn("relative flex h-full items-center justify-center border-x", s.input)}>
        <input
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          aria-label="Quantity"
          value={draft ?? String(value)}
          readOnly={locked || busy}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => setDraft(e.currentTarget.value.replace(/\D/g, "").slice(0, 4))}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              commit();
            } else if (e.key === "Escape" && draft !== null) {
              // Undo the typed value without closing the cart drawer.
              e.preventDefault();
              e.stopPropagation();
              setDraft(null);
            } else if (e.key === "ArrowUp" && value < max) {
              e.preventDefault();
              onChange(value + 1);
            } else if (e.key === "ArrowDown" && value > min) {
              e.preventDefault();
              onChange(value - 1);
            }
          }}
          className={cn(
            "h-full w-full bg-transparent text-center font-semibold tabular-nums outline-none focus-visible:bg-muted/60",
            busy && "text-transparent",
            locked && "cursor-default",
          )}
        />
        {busy ? <Loader2 className={cn(s.icon, "absolute animate-spin text-muted-foreground")} aria-hidden /> : null}
      </span>
      <button type="button" onClick={() => onChange(value + 1)} disabled={busy || value >= max} className={cn(btn, "rounded-r-md")} aria-label="Increase quantity">
        <Plus className={s.icon} aria-hidden />
      </button>
    </div>
  );
}
