import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import studex from "@/brand/studex/tokens.json";
import faro from "@/brand/faro/tokens.json";
import {
  REQUIRED_STUDEX_VARS,
  buildBrandTheme,
  buildStudexCss,
  contrastRatio,
  resolveColors,
  type BrandTokens,
} from "@/lib/brand/token-build";

const css = buildStudexCss(studex as BrandTokens);
const c = resolveColors(studex as BrandTokens);

describe("studex tokens → CSS", () => {
  it.each(REQUIRED_STUDEX_VARS)("defines --%s", (name) => {
    expect(css).toMatch(new RegExp(`--${name}:`));
  });
  it("maps shadcn variables to brand tokens", () => {
    expect(css).toContain("--background: var(--paper);");
    expect(css).toContain("--card: var(--white);");
    expect(css).toContain("--primary: var(--navy);");
    expect(css).toContain("--ring: var(--sky-ink);");
    expect(css).toContain("--border: var(--line);");
  });
  it("resets Tailwind's default palette so only tokens exist", () => {
    expect(css).toContain("--color-*: initial;");
  });
  it("uppercases eyebrows via CSS, not text", () => {
    expect(css).toMatch(/@utility type-eyebrow \{[^}]*text-transform: uppercase;/);
  });
  it("checked-in styles/tokens.css is up to date", () => {
    expect(readFileSync("styles/tokens.css", "utf8")).toBe(css);
  });
});

describe("WCAG AA contrast of the status extension", () => {
  const grounds = ["white", "paper"];
  it.each(["status-ok", "status-error", "status-warning", "status-overdue", "status-info"])(
    "%s passes 4.5:1 on white and paper",
    (name) => {
      for (const g of grounds) expect(contrastRatio(c[name], c[g])).toBeGreaterThanOrEqual(4.5);
    },
  );
  it.each(["ok", "error", "warning", "overdue"])("status-%s passes 4.5:1 on its -50 tint", (n) => {
    expect(contrastRatio(c[`status-${n}`], c[`status-${n}-50`])).toBeGreaterThanOrEqual(4.5);
  });
  it("status-info passes on sky-50 (its notice ground)", () => {
    expect(contrastRatio(c["status-info"], c["sky-50"])).toBeGreaterThanOrEqual(4.5);
  });
  it("brand README notes hold: muted is AA on white only", () => {
    expect(contrastRatio(c.muted, c.white)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(c.muted, c.paper)).toBeLessThan(4.5);
    expect(contrastRatio(c["sky-ink"], c.white)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(c["on-dark-muted"], c["navy-900"])).toBeGreaterThanOrEqual(4.5);
  });
});

describe("faro theme for documents", () => {
  it("resolves semantic roles to ramp values (day chart)", () => {
    const t = buildBrandTheme(faro as BrandTokens, "day");
    expect(t.colors.action).toBe(t.colors["red-600"]);
    expect(t.colors.surface).toBe(t.colors["chart-50"]);
    expect(t.colors.text).toMatch(/^#[0-9a-f]{6}$/);
  });
});
