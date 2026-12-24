/** "eBay" in the marketplace's four brand colors. Read by screen readers as one word. */
export function EbayWordmark() {
  return (
    <span className="text-xl leading-none font-bold tracking-tight">
      <span className="sr-only">eBay</span>
      <span aria-hidden>
        <span className="text-[#e53238]">e</span>
        <span className="text-[#0064d2]">B</span>
        <span className="text-[#f5af02]">a</span>
        <span className="text-[#86b817]">y</span>
      </span>
    </span>
  );
}
