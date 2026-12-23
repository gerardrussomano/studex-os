/** Finds raw colour literals in source text. Pure, so it can be unit-tested. */
export interface RawColorHit {
  line: number;
  match: string;
}

const PATTERNS: RegExp[] = [
  // #rgb, #rgba, #rrggbb, #rrggbbaa not followed by more word chars; not a URL fragment like href="#main"
  /(?<![\w&/])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])/g,
  /\b(?:rgba?|hsla?)\(\s*\d/g,
];

export function findRawColors(source: string): RawColorHit[] {
  const hits: RawColorHit[] = [];
  const lines = source.split("\n");
  lines.forEach((text, i) => {
    for (const re of PATTERNS) {
      re.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = re.exec(text))) {
        hits.push({ line: i + 1, match: m[0] });
      }
    }
  });
  return hits;
}
