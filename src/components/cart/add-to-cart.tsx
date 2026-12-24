"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Loader2, ShoppingCart, Zap } from "lucide-react";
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
 * Product page buy box: a quantity row (stepper + stock hint), "Add to cart" and "Buy now".
 * The form uses `display: contents` so they slot into the buy-box grid. Quantity is capped at
 * the stock (max MAX_QTY per order) minus what's already in the cart.
 *
 * "Buy now" goes straight to /cart (checkout) instead of opening the drawer. It tops the cart
 * up to the chosen quantity, so pressing it again never adds extra units.
 */
export function AddToCartButton({
  productId,
  title,
  sku,
  stock = 1,
  inCartQty: initialInCartQty,
}: {
  productId: string;
  title?: string;
  sku?: string;
  /** Units in stock (uncapped). */
  stock?: number;
  /** Units already in the cart when the page rendered. */
  inCartQty: number;
}) {
  const { inCart, inCartQty, pending, add, openCart } = useAddToCart(productId, initialInCartQty > 0);
  const router = useRouter();
  const [buying, setBuying] = useState(false);
  const [navigating, startNavigation] = useTransition();
  const [quantity, setQuantity] = useState(1);
  const maxQuantity = Math.max(1, maxOrderQuantity(stock));
  // Until the drawer has loaded, use the quantity the page was rendered with.
  const held = inCart ? inCartQty || Math.max(1, initialInCartQty) : 0;
  const remaining = Math.max(0, maxQuantity - held);
  const qty = Math.min(quantity, Math.max(1, remaining));

  const busy = pending || buying || navigating;

  const buyNow = async () => {
    if (busy) return;
    if (qty > held) {
      setBuying(true);
      const ok = await add(productId, title, qty - held, { openOnSuccess: false });
      setBuying(false);
      if (!ok) return;
    }
    startNavigation(() => router.push("/cart"));
  };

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
        <Button asChild size="lg">
          <Link href="/cart">
            <Zap aria-hidden /> Buy now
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
        if (!busy) void add(productId, title, qty);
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
      <Button type="submit" size="lg" disabled={busy} className="w-full">
        {pending && !buying ? <Loader2 className="animate-spin" aria-hidden /> : <ShoppingCart aria-hidden />}
        {pending && !buying ? "Adding…" : qty > 1 ? `Add ${qty} to cart` : "Add to cart"}
      </Button>
      {/* Without JS this submits the form too: the part is added and /cart opens. */}
      <Button
        type="submit"
        size="lg"
        variant="dark"
        disabled={busy}
        className="w-full"
        onClick={(e) => {
          e.preventDefault();
          void buyNow();
        }}
      >
        {buying || navigating ? <Loader2 className="animate-spin" aria-hidden /> : <Zap aria-hidden />}
        Buy now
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
