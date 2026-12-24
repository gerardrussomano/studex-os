import { UserError } from "@/lib/errors";

/** What is still between braces in a text, such as "{documents}": each one once. */
export const openGaps = (...texts: string[]) => [
  ...new Set(texts.flatMap((t) => t.match(/\{[^{}\n]{1,60}\}/g) ?? [])),
];

/** Nobody should get an email that still says "{documents}". */
export function assertNoGaps(...texts: string[]) {
  const gaps = openGaps(...texts);
  if (gaps.length) throw new UserError("send.errors.gaps", "body", { gaps: gaps.join(", ") });
}
