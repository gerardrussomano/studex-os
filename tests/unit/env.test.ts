import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { authMethods, parseEnv } from "@/lib/env";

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

  it("refuses the e2e sign-in on Vercel", () => {
    const base = { ...exampleEnv(), AUTH_SECRET: secret, VERCEL: "1" };
    expect(() => parseEnv({ ...base, E2E_AUTH_SECRET: secret })).toThrow(/E2E_AUTH_SECRET/);
    expect(parseEnv(base).E2E_AUTH_SECRET).toBeUndefined();
  });

  it("refuses a stand-in for Google on Vercel", () => {
    const base = { ...exampleEnv(), AUTH_SECRET: secret, E2E_GOOGLE_URL: "http://localhost:4000" };
    expect(parseEnv(base).E2E_GOOGLE_URL).toBe("http://localhost:4000");
    expect(() => parseEnv({ ...base, VERCEL: "1" })).toThrow(/E2E_GOOGLE_URL/);
  });

  it("switches the magic link off on Vercel without a Resend key", () => {
    const e = parseEnv({ ...exampleEnv(), AUTH_SECRET: secret });
    expect(authMethods(e, true)).toEqual({ magicLink: false, google: false });
    expect(authMethods(e, false).magicLink).toBe(true);
    const withKeys = parseEnv({
      ...exampleEnv(),
      AUTH_SECRET: secret,
      RESEND_API_KEY: "re_x",
      AUTH_GOOGLE_ID: "id",
      AUTH_GOOGLE_SECRET: "s",
    });
    expect(authMethods(withKeys, true)).toEqual({ magicLink: true, google: true });
  });

  it("requires a long e2e secret when set", () => {
    expect(() =>
      parseEnv({ ...exampleEnv(), AUTH_SECRET: secret, E2E_AUTH_SECRET: "short" }),
    ).toThrow(/E2E_AUTH_SECRET/);
  });
});
