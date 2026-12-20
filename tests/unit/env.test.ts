import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseEnv } from "@/lib/env";

function exampleEnv(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of readFileSync(".env.example", "utf8").split("\n")) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (m) out[m[1]] = m[2].replace(/^"(.*)"$/, "$1");
  }
  return out;
}

const secret = "x".repeat(40);

describe("environment", () => {
  it("a filled-in copy of .env.example boots (empty optional keys count as unset)", () => {
    const e = parseEnv({ ...exampleEnv(), AUTH_SECRET: secret });
    expect(e.E2E_AUTH_SECRET).toBeUndefined();
    expect(e.ALLOWED_EMAILS).toHaveLength(2);
  });

  it("refuses more than two allowed addresses", () => {
    expect(() =>
      parseEnv({ ...exampleEnv(), AUTH_SECRET: secret, ALLOWED_EMAILS: "a@x.nl,b@x.nl,c@x.nl" }),
    ).toThrow(/ALLOWED_EMAILS/);
  });

  it("refuses the e2e sign-in and a missing Resend key on Vercel", () => {
    const base = { ...exampleEnv(), AUTH_SECRET: secret, VERCEL: "1", RESEND_API_KEY: "re_x" };
    expect(() => parseEnv({ ...base, E2E_AUTH_SECRET: secret })).toThrow(/E2E_AUTH_SECRET/);
    expect(() => parseEnv({ ...base, RESEND_API_KEY: "" })).toThrow(/RESEND_API_KEY/);
    expect(parseEnv(base).RESEND_API_KEY).toBe("re_x");
  });

  it("requires a long e2e secret when set", () => {
    expect(() =>
      parseEnv({ ...exampleEnv(), AUTH_SECRET: secret, E2E_AUTH_SECRET: "short" }),
    ).toThrow(/E2E_AUTH_SECRET/);
  });
});
