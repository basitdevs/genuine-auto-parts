"use client";

import { useId, useState, useSyncExternalStore } from "react";
import { useFormStatus } from "react-dom";
import { Loader2, ShieldCheck } from "lucide-react";
import { updateCartWarranty } from "@/app/(site)/cart/actions";
import { formatPrice } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { WarrantyOption } from "@/lib/warranty/pricing";

const subscribeNoop = () => () => {};

/**
 * Checkout warranty picker for one cart line: the free included warranty (default) plus the
 * paid extended tiers with their price. A real form, so it works without JS (pick, then
 * "Update warranty"); with JS a change saves right away. Prices shown here come from the
 * server and are recomputed there on save and on checkout.
 */
export function WarrantySelect({
  productId,
  title,
  options,
  selected,
  quantity,
}: {
  productId: string;
  title: string;
  options: WarrantyOption[];
  selected: string;
  quantity: number;
}) {
  // false on the server and before hydration (shows the no-JS "Update warranty" button).
  const hydrated = useSyncExternalStore(subscribeNoop, () => true, () => false);
  const current = options.find((o) => o.id === selected) ?? options[0];

  return (
    <form action={updateCartWarranty} className="mt-4 rounded-lg border bg-muted/30 p-3 sm:p-4">
      <input type="hidden" name="productId" value={productId} />
      {/* key: start from the server's value again after each save */}
      <Fieldset key={current.id} title={title} options={options} selected={current.id} quantity={quantity} />
      {!hydrated ? (
        <button type="submit" className="mt-3 inline-flex h-8 items-center rounded-md border bg-background px-3 text-xs font-semibold hover:bg-muted">
          Update warranty
        </button>
      ) : null}
    </form>
  );
}

function Fieldset({ title, options, selected, quantity }: { title: string; options: WarrantyOption[]; selected: string; quantity: number }) {
  const { pending, data } = useFormStatus();
  const name = useId();
  const [value, setValue] = useState(selected);
  const shown = pending ? String(data?.get("warranty") ?? value) : value;
  const chosen = options.find((o) => o.id === shown) ?? options[0];

  return (
    <fieldset disabled={pending} aria-busy={pending}>
      <legend className="flex w-full items-center justify-between gap-2 text-sm font-semibold">
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck className="size-4 text-primary" aria-hidden /> Warranty
          <span className="sr-only"> for {title}</span>
        </span>
        {pending ? <Loader2 className="size-4 animate-spin text-muted-foreground" aria-hidden /> : null}
      </legend>
      <div className="mt-2 grid grid-cols-2 gap-2 lg:grid-cols-4">
        {options.map((o) => {
          const id = `${name}-${o.id}`;
          const active = shown === o.id;
          return (
            <label
              key={o.id}
              htmlFor={id}
              className={cn(
                "relative flex cursor-pointer flex-col rounded-md border bg-background px-3 py-2 text-xs transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring",
                active ? "border-foreground ring-1 ring-foreground" : "hover:border-foreground/40",
              )}
            >
              <input
                id={id}
                type="radio"
                name="warranty"
                value={o.id}
                checked={active}
                onChange={(e) => {
                  setValue(o.id);
                  e.currentTarget.form?.requestSubmit();
                }}
                className="sr-only"
              />
              <span className="font-semibold text-foreground">{o.included ? `${o.label}` : `${o.label} extended`}</span>
              <span className={cn("mt-0.5 tabular-nums", o.included ? "text-success" : "text-muted-foreground")}>
                {o.included ? "Free · included" : `+${formatPrice(o.unitPrice)}${quantity > 1 ? " each" : ""}`}
              </span>
            </label>
          );
        })}
      </div>
      {!chosen.included && quantity > 1 ? (
        <p className="mt-2 text-xs text-muted-foreground tabular-nums">
          {quantity} × {formatPrice(chosen.unitPrice)} = <span className="font-semibold text-foreground">{formatPrice(chosen.unitPrice * quantity)}</span>
        </p>
      ) : null}
    </fieldset>
  );
}
