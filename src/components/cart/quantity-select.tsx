"use client";

import { useRef } from "react";
import Link from "next/link";
import { useFormStatus } from "react-dom";
import { Loader2, Minus, Plus } from "lucide-react";
import { updateCartQuantity } from "@/app/(site)/cart/actions";
import { needMoreHref, stockHint } from "@/lib/cart/limits";
import { cn } from "@/lib/utils";

/**
 * Cart page − [qty] + control. It's a real form, so it works without JS:
 * − / + submit `step`, and typing a number then pressing Enter submits it. With JS the
 * typed value is also applied on blur. The Server Action clamps to stock and the page
 * re-renders with the new quantity.
 */
export function QuantitySelect({
  productId,
  quantity,
  max,
  stock,
  sku,
  label,
}: {
  productId: string;
  quantity: number;
  /** Highest quantity allowed (stock, capped per order). */
  max: number;
  stock: number;
  sku: string;
  label: string;
}) {
  const atMax = quantity >= max;
  return (
    <form action={updateCartQuantity} className="grid gap-1">
      <input type="hidden" name="productId" value={productId} />
      {/* First submit button = the one Enter uses, so typing + Enter sets the typed value. */}
      <button type="submit" tabIndex={-1} aria-hidden className="sr-only">
        Update quantity
      </button>
      <Stepper quantity={quantity} max={max} label={label} />
      <span className="text-xs text-muted-foreground">
        {atMax && stock > max ? `Max ${max} per order` : stockHint(stock)}
        {atMax ? (
          <>
            {" · "}
            <Link href={needMoreHref(sku)} className="font-semibold text-primary hover:underline">
              Need more? Ask us
            </Link>
          </>
        ) : null}
      </span>
    </form>
  );
}

/** Clamps the typed value to 1…max in place. Returns true when it differs from `current`. */
function normalize(input: HTMLInputElement, current: number, max: number): boolean {
  const typed = Number.parseInt(input.value, 10);
  const next = Number.isFinite(typed) ? Math.min(Math.max(1, max), Math.max(1, typed)) : current;
  input.value = String(next);
  return next !== current;
}

function Stepper({ quantity, max, label }: { quantity: number; max: number; label: string }) {
  const { pending } = useFormStatus();
  const inputRef = useRef<HTMLInputElement>(null);
  const locked = max <= 1;
  const btn =
    "inline-flex size-10 items-center justify-center text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-35";

  return (
    <div role="group" aria-label={`Quantity for ${label}`} className="inline-flex h-10 w-fit items-center rounded-md border bg-background">
      <button type="submit" name="step" value="-1" disabled={pending || quantity <= 1} className={cn(btn, "rounded-l-md")} aria-label="Decrease quantity">
        <Minus className="size-4" aria-hidden />
      </button>
      <span className="relative flex h-full w-12 items-center justify-center border-x">
        <input
          ref={inputRef}
          key={quantity}
          type="text"
          name="quantity"
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={4}
          aria-label="Quantity"
          defaultValue={quantity}
          readOnly={locked || pending}
          onFocus={(e) => e.currentTarget.select()}
          onInput={(e) => {
            e.currentTarget.value = e.currentTarget.value.replace(/\D/g, "");
          }}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            // Clamp first; if nothing changes there's nothing to submit.
            if (!normalize(e.currentTarget, quantity, max)) e.preventDefault();
          }}
          onBlur={(e) => {
            const input = e.currentTarget;
            // Clicking − / + submits on its own (with the typed value); don't submit twice.
            const next = e.relatedTarget as HTMLElement | null;
            if (next?.closest("form") === input.form && next?.getAttribute("name") === "step") return;
            if (normalize(input, quantity, max)) input.form?.requestSubmit();
          }}
          className={cn(
            "h-full w-full bg-transparent text-center text-sm font-semibold tabular-nums outline-none focus-visible:bg-muted/60",
            pending && "text-transparent",
            locked && "cursor-default",
          )}
        />
        {pending ? <Loader2 className="absolute size-4 animate-spin text-muted-foreground" aria-hidden /> : null}
      </span>
      <button type="submit" name="step" value="1" disabled={pending || quantity >= max} className={cn(btn, "rounded-r-md")} aria-label="Increase quantity">
        <Plus className="size-4" aria-hidden />
      </button>
    </div>
  );
}
