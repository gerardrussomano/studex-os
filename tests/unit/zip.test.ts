import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it, vi } from "vitest";
import { type Entry, textEntry, zipStream } from "@/lib/book/export";

const lost = (path: string): Entry => ({ path, data: async () => null });

describe("ZIP exports", () => {
  it.each([0, 1, 2, 3, 6])(
    "finish with %i unreadable files in a row",
    async (n) => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const missing = Array.from({ length: n }, (_, i) => lost(`perdido-${i}.pdf`));
      const zip = zipStream(
        [textEntry("a.txt", "a"), ...missing, textEntry("b.txt", "b")],
        "no.txt",
      );
      const files = unzipSync(new Uint8Array(await new Response(zip).arrayBuffer()));
      expect(strFromU8(files["b.txt"])).toBe("b");
      expect(files["no.txt"] ? strFromU8(files["no.txt"]).split("\n") : []).toHaveLength(n);
    },
    5000,
  );
});
