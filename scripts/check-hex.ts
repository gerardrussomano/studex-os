/**
 * Fails (exit 1) when a raw colour value appears outside the token files.
 * Scans the whole repository except dependencies, build output, the brand
 * source files, generated migrations and the allow-list below.
 * Checks hex (#abc, #aabbcc, #aabbccdd) and rgb()/rgba()/hsl()/hsla() literals.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { findRawColors } from "../lib/brand/hex-lint";

const root = process.cwd();
/** Top-level entries that are not app code (or are the colour source itself). */
const SKIP = new Set([
  "node_modules",
  "brand", // source of truth: tokens.json, brand README, bundle.css
  "db/migrations",
  "public/brand", // logo files copied from brand/
  "test-results",
  "playwright-report",
  "PROMPT.md", // the spec quotes the palette
  "pnpm-lock.yaml",
]);
const ALLOW = new Set([
  "styles/tokens.css",
  "lib/brand/tokens.generated.ts",
  "lib/brand/token-build.ts",
  "lib/brand/hex-lint.ts",
  "scripts/check-hex.ts",
  // tests assert on concrete token values and contrast
  "tests/unit/tokens.test.ts",
  "tests/unit/hex-lint.test.ts",
]);
const EXT = /\.(tsx?|jsx?|mjs|css|json|md|svg)$/;

function walk(p: string, out: string[]) {
  let st;
  try {
    st = statSync(p);
  } catch {
    return;
  }
  if (st.isDirectory()) {
    for (const f of readdirSync(p)) {
      const child = join(p, f);
      if (f.startsWith(".") || SKIP.has(relative(root, child))) continue;
      walk(child, out);
    }
  } else if (EXT.test(p)) out.push(p);
}

const files: string[] = [];
walk(root, files);
let failures = 0;
for (const f of files) {
  const rel = relative(root, f);
  if (ALLOW.has(rel)) continue;
  for (const hit of findRawColors(readFileSync(f, "utf8"))) {
    failures++;
    console.error(
      `${rel}:${hit.line}  raw colour "${hit.match}" — use a token (var(--name) or a Tailwind token class).`,
    );
  }
}
if (failures) {
  console.error(`\ncheck-hex: ${failures} raw colour value(s) found outside the token files.`);
  process.exit(1);
}
console.log(`check-hex: OK (${files.length} files scanned).`);
