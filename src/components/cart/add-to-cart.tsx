"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, Loader2, ShoppingCart } from "lucide-react";
import { addToCartForm } from "@/app/(site)/cart/actions";
import { Button } from "@/components/ui/button";
import { maxOrderQuantity, needMoreHref, stockHint } from "@/lib/cart/limits";
import { cn } from "@/lib/utils";
import { useCart } from "./cart-provider";
import { QuantityStepper } from "./quantity-stepper";

/**
 * Both buttons are forms posting a Server Action, so they work without JS (add, then
 * land on /cart). With JS the submit is intercepted: the part is added in place and the
 * cart drawer slides open.
 */
function useAddToCart(productId: string, initialInCart: boolean) {
  const { add, cart, pendingId, openCart } = useCart();
  const line = cart?.lines.find((l) => l.productId === productId && l.available);
  const inCart = cart ? Boolean(line) : initialInCart;
  return { inCart, inCartQty: line?.quantity ?? 0, pending: pendingId === productId, add, openCart };
}

/**
 * Product page buy box: a quantity row (stepper + stock hint) and the add button. The
 * form uses `display: contents` so both slot into the buy-box grid. Quantity is capped at
 * the stock (max MAX_QTY per order) minus what's already in the cart.
 */
export function AddToCartButton({
  productId,
  title,
  sku,
  stock = 1,
  inCart: initialInCart,
}: {
  productId: string;
  title?: string;
  sku?: string;
  /** Units in stock (uncapped). */
  stock?: number;
  inCart: boolean;
}) {
  const { inCart, inCartQty, pending, add, openCart } = useAddToCart(productId, initialInCart);
  const [quantity, setQuantity] = useState(1);
  const maxQuantity = Math.max(1, maxOrderQuantity(stock));
  // Before the drawer has loaded, an in-cart part counts as at least one unit.
  const held = inCart ? Math.max(1, inCartQty) : 0;
  const remaining = Math.max(0, maxQuantity - held);
  const qty = Math.min(quantity, Math.max(1, remaining));

  const hint = (
    <span className="text-sm text-muted-foreground">
      {held > 0 ? (
        remaining > 0 ? (
          <>
            <span className="font-semibold text-foreground">{held} in your cart</span> · you can add {remaining} more
          </>
        ) : (
          <>
            <span className="font-semibold text-foreground">{held} in your cart</span> ·{" "}
            {stock > held ? `${maxQuantity} per order max` : "that's all we have"}
          </>
        )
      ) : (
        stockHint(stock)
      )}
      {remaining <= 1 && sku ? (
        <>
          {" · "}
          <Link href={needMoreHref(sku)} className="font-semibold text-primary hover:underline">
            Need more? Ask us
          </Link>
        </>
      ) : null}
    </span>
  );

  // Every unit we can sell is already in the cart: offer to view (and edit) the cart.
  if (inCart && remaining === 0) {
    return (
      <>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 sm:col-span-2">
          <span className="text-sm font-semibold">Quantity</span>
          <QuantityStepper value={held} max={held} onChange={() => {}} label="Quantity in your cart" size="lg" />
          {hint}
        </div>
        <Button asChild size="lg" variant="dark">
          <Link
            href="/cart"
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey) return;
              e.preventDefault();
              openCart();
            }}
          >
            <Check aria-hidden /> In cart · View
          </Link>
        </Button>
      </>
    );
  }

  return (
    <form
      action={addToCartForm}
      onSubmit={(e) => {
        e.preventDefault();
        if (!pending) void add(productId, title, qty);
      }}
      className="contents"
    >
      <input type="hidden" name="productId" value={productId} />
      <input type="hidden" name="quantity" value={qty} />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 sm:col-span-2">
        <span className="text-sm font-semibold">Quantity</span>
        <QuantityStepper value={qty} max={Math.max(1, remaining)} onChange={setQuantity} label="Quantity" size="lg" />
        {hint}
      </div>
      <Button type="submit" size="lg" disabled={pending} className="w-full">
        {pending ? <Loader2 className="animate-spin" aria-hidden /> : <ShoppingCart aria-hidden />}
        {pending ? "Adding…" : qty > 1 ? `Add ${qty} to cart` : "Add to cart"}
      </Button>
    </form>
  );
}

/** Product card: compact button that sits above the card's stretched link. */
export function QuickAddButton({
  productId,
  title,
  soldOut,
  href,
}: {
  productId: string;
  title: string;
  soldOut: boolean;
  href: string;
}) {
  const { inCart, pending, add, openCart } = useAddToCart(productId, false);
  const base =
    "relative z-10 inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-xs font-bold tracking-wide uppercase transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

  if (soldOut) {
    return (
      <Link href={href} aria-label={`View ${title}`} className={cn(base, "bg-muted text-muted-foreground hover:bg-secondary")}>
        View
      </Link>
    );
  }

  if (inCart) {
    return (
      <button type="button" onClick={openCart} aria-label={`${title} is in your cart. Open cart`} className={cn(base, "bg-success text-white hover:bg-success/90")}>
        <Check className="size-3.5" aria-hidden /> In cart
      </button>
    );
  }

  return (
    <form
      action={addToCartForm}
      onSubmit={(e) => {
        e.preventDefault();
        if (!pending) void add(productId, title);
      }}
      className="relative z-10"
    >
      <input type="hidden" name="productId" value={productId} />
      <button
        type="submit"
        disabled={pending}
        aria-label={`Add ${title} to cart`}
        className={cn(base, "bg-inverse text-inverse-foreground hover:bg-primary disabled:opacity-80")}
      >
        {pending ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <ShoppingCart className="size-3.5" aria-hidden />}
        {pending ? "Adding" : "Add"}
      </button>
    </form>
  );
}
