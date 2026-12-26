import { z } from "zod";

/** The box a signature is drawn in. The browser sends points, never a picture. */
export const SIGNATURE_WIDTH = 600;
export const SIGNATURE_HEIGHT = 200;

const point = z.tuple([
  z.number().min(0).max(SIGNATURE_WIDTH),
  z.number().min(0).max(SIGNATURE_HEIGHT),
]);
export const strokesSchema = z
  .array(z.array(point).min(1).max(1500))
  .min(1)
  .max(80)
  // A dot isn't a signature.
  .refine((s) => s.reduce((n, x) => n + x.length, 0) >= 8);
export type Strokes = z.infer<typeof strokesSchema>;

const r = (n: number) => Math.round(n * 10) / 10;
export const strokePath = (strokes: Strokes | number[][][]) =>
  strokes
    .map((s) => {
      const [first, ...rest] = s;
      const tail = rest.length ? rest : [[first[0] + 0.1, first[1]]];
      return `M${r(first[0])} ${r(first[1])}${tail.map((p) => `L${r(p[0])} ${r(p[1])}`).join("")}`;
    })
    .join("");

export const signatureSvg = (strokes: Strokes) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIGNATURE_WIDTH} ${SIGNATURE_HEIGHT}"><path d="${strokePath(strokes)}" fill="none" stroke="black" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
/** The path of a stored signature, or null for anything else (a scan). */
export const readSignature = (file: Buffer | null | undefined): string | null =>
  /^<svg [^>]*><path d="([ML0-9. ]+)"/.exec(
    file?.subarray(0, 2_000_000).toString("utf8") ?? "",
  )?.[1] ?? null;
