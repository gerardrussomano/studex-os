import { brandAssets } from "@/lib/brand/assets.generated";
import { cn } from "@/lib/utils";

/**
 * The brand's up-right arrow (from the logo mark), used at 0.7em after
 * forward-action buttons and "ver todo" links, in currentColor.
 * PLACEHOLDER: until brand/studex/logos/arrow.svg is added, a geometric
 * up-right arrow drawn with the interface stroke stands in.
 */
export function ArrowIcon({ className }: { className?: string }) {
  if (brandAssets.studex["arrow.svg"]) {
    return (
      <span
        aria-hidden="true"
        className={cn("arrow-icon inline-block size-[0.7em] shrink-0 bg-current", className)}
        style={{
          maskImage: "url(/brand/studex/arrow.svg)",
          WebkitMaskImage: "url(/brand/studex/arrow.svg)",
          maskSize: "contain",
          maskRepeat: "no-repeat",
        }}
      />
    );
  }
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 170 171"
      data-placeholder="arrow.svg"
      className={cn("arrow-icon inline-block size-[0.7em] shrink-0", className)}
      fill="currentColor"
    >
      <path d="M38 0h132v132h-26V44.4L18.4 170 0 151.6 125.6 26H38z" />
    </svg>
  );
}
