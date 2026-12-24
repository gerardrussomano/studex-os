import { describe, expect, it } from "vitest";
import { openGaps } from "@/lib/email/gaps";
import { HAND_FILLED, isOwnKey, TEMPLATE_KEYS, TEMPLATE_VALUES } from "@/lib/email/template-keys";
import { documentLanguages, docTranslator } from "@/lib/i18n/documents";

describe.each(documentLanguages)("the original email texts in %s", (lang) => {
  const t = docTranslator(lang);
  it.each(TEMPLATE_KEYS)("%s is there and only has gaps we know", (key) => {
    const text = [t.raw(`emails.${key}.subject`), t.raw(`emails.${key}.body`)];
    expect(text[0].length).toBeGreaterThan(5);
    const known = [...TEMPLATE_VALUES[key], ...(HAND_FILLED[key] ?? [])].map((v) => `{${v}}`);
    for (const gap of openGaps(...text)) expect(known).toContain(gap);
    // The ones to fill in by hand are really there.
    for (const v of HAND_FILLED[key] ?? []) expect(text.join(" ")).toContain(`{${v}}`);
  });
  it("names no other brand and has no dashes used as pauses", () => {
    for (const key of TEMPLATE_KEYS)
      expect(t.raw(`emails.${key}.body`)).not.toMatch(/—|Studex|Faro/);
  });
});

it("tells the founders' own templates from ours", () => {
  expect(isOwnKey("own:3f0e6f5e-6b1e-4a6a-9f3b-0c6d0a1b2c3d")).toBe(true);
  expect(isOwnKey("own:nope")).toBe(false);
  expect(isOwnKey("welcome")).toBe(false);
});
