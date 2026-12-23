import { describe, expect, it } from "vitest";
import {
  destinationOf,
  isKnownOrigin,
  isRedirectUri,
  redirectAllowed,
} from "@/lib/assistants/constants";

const CLAUDE = "https://claude.ai/api/mcp/auth_callback";

describe("where an assistant's access may be sent", () => {
  it.each([CLAUDE, "http://localhost:33418/callback", "http://127.0.0.1/cb", "http://[::1]:8/cb"])(
    "accepts %s",
    (u) => expect(isRedirectUri(u)).toBe(true),
  );
  it.each([
    "http://claude.ai/cb",
    "javascript:alert(1)",
    "data:text/html,x",
    "cursor://cb",
    "https://claude.ai/cb#x",
    "https://claude.ai/cb#",
    "https://claude.ai@evil.example/cb",
    "http://localhost.evil.example/cb",
    "/cb",
    "",
  ])("refuses %s", (u) => expect(isRedirectUri(u)).toBe(false));

  it("matches exactly, except the port on this computer", () => {
    expect(redirectAllowed([CLAUDE], CLAUDE)).toBe(true);
    expect(redirectAllowed([CLAUDE], `${CLAUDE}/x`)).toBe(false);
    expect(redirectAllowed([CLAUDE], `${CLAUDE}?a=1`)).toBe(false);
    expect(redirectAllowed(["https://a.example:1/cb"], "https://a.example:2/cb")).toBe(false);
    const local = ["http://localhost:1/callback"];
    expect(redirectAllowed(local, "http://localhost:999/callback")).toBe(true);
    expect(redirectAllowed(local, "http://127.0.0.1:1/callback")).toBe(false);
    expect(redirectAllowed(local, "http://localhost:1/other")).toBe(false);
  });
  it("only calls an address known when it is", () => {
    expect(destinationOf(CLAUDE)).toEqual({ host: "claude.ai", local: false, known: "claude" });
    expect(destinationOf("https://claude.ai.evil.example/x").known).toBeNull();
    expect(destinationOf("https://claude.ai:8443/x").known).toBeNull();
    expect(destinationOf("http://localhost:5/x")).toMatchObject({ local: true, known: null });
    expect(isKnownOrigin("https://claude.ai")).toBe(true);
    expect(isKnownOrigin("http://claude.ai")).toBe(false);
    expect(isKnownOrigin("null")).toBe(false);
  });
});
