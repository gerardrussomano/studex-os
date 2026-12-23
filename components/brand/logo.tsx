import { brandAssets } from "@/lib/brand/assets.generated";
import { cn } from "@/lib/utils";

/**
 * Studex logo. Uses the real SVGs from brand/studex/logos when present, else the PNG
 * (copied to /public/brand/studex by `pnpm tokens`). Until then a clearly
 * marked PLACEHOLDER is drawn: the mark (sky arrow on a navy rounded square)
 * plus the word "studex". Replace by dropping the SVGs into brand/studex/logos.
 */
export function StudexLogo({
  variant,
  className,
  label = "Studex Academic Consulting",
  placeholderLabel = "Logo provisional",
}: {
  variant: "navy" | "white";
  className?: string;
  label?: string;
  placeholderLabel?: string;
}) {
  const file = variant === "navy" ? "studex-logo-navy.svg" : "studex-logo-white.svg";
  if (brandAssets.studex[file]) {
    // The SVG viewBox has empty space above/below: size ~1.4× the visible height.
    return (
      // eslint-disable-next-line @next/next/no-img-element -- static SVG logo, no optimisation needed
      <img src={`/brand/studex/${file}`} alt={label} className={cn("h-14 w-auto", className)} />
    );
  }
  if (brandAssets.studex["studex-logo.png"]) {
    // The brand notes allow turning the PNG white this way until the white SVG is here.
    return (
      // eslint-disable-next-line @next/next/no-img-element -- small static logo
      <img
        src="/brand/studex/studex-logo.png"
        alt={label}
        width={480}
        height={145}
        className={cn(
          "h-10 w-auto self-start",
          variant === "white" && "brightness-0 invert",
          className,
        )}
      />
    );
  }
  return (
    <span
      role="img"
      aria-label={`${label} (${placeholderLabel})`}
      title={placeholderLabel}
      data-placeholder={file}
      className={cn("inline-flex items-center gap-2.5", className)}
    >
      <StudexMark className="size-8" />
      <span className="flex flex-col leading-none">
        <span
          className={cn(
            "text-[1.35rem] font-semibold tracking-[-0.02em]",
            variant === "navy" ? "text-navy" : "text-white",
          )}
        >
          studex
        </span>
        <span
          className={cn(
            "mt-1 text-[0.62rem] tracking-[0.12em] uppercase",
            variant === "navy" ? "text-sky-ink" : "text-sky",
          )}
        >
          academic consulting
        </span>
      </span>
    </span>
  );
}

/** studex-mark: the sky arrow on a navy rounded square (14/64 radius). Placeholder drawing until the SVG arrives. */
export function StudexMark({ className }: { className?: string }) {
  if (brandAssets.studex["studex-mark.svg"]) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- static SVG logo, no optimisation needed
      <img src="/brand/studex/studex-mark.svg" alt="" aria-hidden="true" className={className} />
    );
  }
  return (
    <svg
      viewBox="0 0 64 64"
      aria-hidden="true"
      data-placeholder="studex-mark.svg"
      className={className}
    >
      <rect width="64" height="64" rx="14" fill="var(--navy)" />
      <path d="M24 16h24v24h-6V26.2L20.2 48 16 43.8 37.8 22H24z" fill="var(--sky)" />
    </svg>
  );
}
