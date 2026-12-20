import { describe, expect, it } from "vitest";
import { execSync } from "node:child_process";
import { findRawColors } from "@/lib/brand/hex-lint";

describe("hex lint", () => {
  it("finds hex and rgb literals", () => {
    const hits = findRawColors(`a { color: #172e50; }\nconst x = "#fff";\nbg: rgba(0, 0, 0, .1)`);
    expect(hits.map((h) => h.match)).toEqual(["#172e50", "#fff", "rgba(0"]);
    expect(hits.map((h) => h.line)).toEqual([1, 2, 3]);
  });
  it("ignores tokens and non-colour hashes", () => {
    expect(findRawColors(`color: var(--navy); href="#main"; #section-1`)).toEqual([]);
  });
  it("the repository passes", () => {
    expect(() => execSync("pnpm -s lint:hex", { stdio: "pipe" })).not.toThrow();
  });
});
