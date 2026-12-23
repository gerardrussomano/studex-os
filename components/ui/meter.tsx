/** Progress towards a target: one navy fill on a pale track, always with its numbers in text. */
export function Meter({
  value,
  max,
  label,
  text,
}: {
  value: number;
  max: number;
  /** Accessible name. */
  label: string;
  /** Read instead of the raw number. */
  text: string;
}) {
  const width = max > 0 ? Math.min(100, (value / max) * 100) : 100;
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.min(value, max)}
      aria-valuetext={text}
      className="h-2.5 overflow-hidden rounded-pill border border-line bg-sky-50"
    >
      <div className="h-full rounded-r-[4px] bg-navy" style={{ width: `${width}%` }} />
    </div>
  );
}
