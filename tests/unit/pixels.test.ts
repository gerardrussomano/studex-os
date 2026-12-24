import { describe, expect, it } from "vitest";
import { Pixels } from "@/lib/office/pixels";

/** Every pixel a set of paths paints, as "x,y". */
const covered = (d: string) =>
  [...d.matchAll(/M(\d+) (\d+)h(\d+)v(\d+)h-\d+z/g)].flatMap(([, x, y, w, h]) =>
    Array.from({ length: +w * +h }, (_, i) => `${+x + (i % +w)},${+y + Math.floor(i / +w)}`),
  );

describe("drawing with pixels", () => {
  it("paints each pixel once, in the colour painted last", () => {
    const p = new Pixels(6, 4);
    p.rect("navy", 0, 0, 6, 4).rect("sky", 2, 1, 2, 2);
    const paths = Object.fromEntries(p.paths().map(({ color, d }) => [color, covered(d)]));
    expect(paths.sky.sort()).toEqual(["2,1", "2,2", "3,1", "3,2"]);
    expect(paths.navy).toHaveLength(24 - 4);
    expect(new Set([...paths.navy, ...paths.sky]).size).toBe(24);
  });
  it("joins pixels of a colour into as few shapes as it can", () => {
    const [{ d }] = new Pixels(8, 8).rect("navy", 1, 1, 5, 3).paths();
    expect(d).toBe("M1 1h5v3h-5z");
  });
  it("stays inside the picture, or inside a window of it", () => {
    const p = new Pixels(4, 4);
    p.rect("navy", -2, -2, 20, 3);
    p.within(1, 2, 2, 1, () => p.rect("sky", 0, 0, 4, 4));
    const paths = Object.fromEntries(p.paths().map(({ color, d }) => [color, d]));
    expect(paths).toEqual({ navy: "M0 0h4v1h-4z", sky: "M1 2h2v1h-2z" });
  });
  it("reads a drawing typed as text, and leaves its dots alone", () => {
    const p = new Pixels(3, 2).sprite(0, 0, ["a.b", ".a."], { a: "navy", b: "sky" });
    expect(p.paths()).toEqual([
      { color: "navy", d: "M0 0h1v1h-1zM1 1h1v1h-1z" },
      { color: "sky", d: "M2 0h1v1h-1z" },
    ]);
  });
});
