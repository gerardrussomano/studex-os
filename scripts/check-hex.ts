/**
 * Fails (exit 1) when a raw colour value appears outside the token files.
 * Allowed: brand/** /tokens.json, styles/tokens.css, lib/brand/tokens.generated.ts.
 * Checks hex (#abc, #aabbcc, #aabbccdd) and rgb()/rgba()/hsl()/hsla() literals.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { findRawColors } from "../lib/brand/hex-lint";

const root = process.cwd();
const DIRS = [
  "app",
  "components",
  "lib",
  "db/schema",
  "emails",
  "i18n",
  "messages",
  "styles",
  "scripts",
  "proxy.ts",
];
const ALLOW = new Set([
  "styles/tokens.css",
  "lib/brand/tokens.generated.ts",
  "lib/brand/token-build.ts",
  "lib/brand/hex-lint.ts",
  "scripts/check-hex.ts",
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
    for (const f of readdirSync(p))
      if (f !== "node_modules" && !f.startsWith(".")) walk(join(p, f), out);
  } else if (EXT.test(p)) out.push(p);
}

const files: string[] = [];
for (const d of DIRS) walk(join(root, d), files);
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
