/** What is still between braces in a text, such as "{documents}": each one once. */
export const openGaps = (...texts: string[]) => [
  ...new Set(texts.flatMap((t) => t.match(/\{[^{}\n]{1,60}\}/g) ?? [])),
];
