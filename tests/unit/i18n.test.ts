import { describe, expect, it } from "vitest";
import es from "@/messages/es.json";
import ca from "@/messages/ca.json";
import en from "@/messages/en.json";

function keys(o: object, p = ""): string[] {
  return Object.entries(o).flatMap(([k, v]) =>
    typeof v === "object" && v ? keys(v, `${p}${k}.`) : [`${p}${k}`],
  );
}
function values(o: object): string[] {
  return Object.values(o).flatMap((v) => (typeof v === "object" && v ? values(v) : [String(v)]));
}

describe("messages", () => {
  it("ca and en have exactly the same keys as es", () => {
    expect(keys(ca).sort()).toEqual(keys(es).sort());
    expect(keys(en).sort()).toEqual(keys(es).sort());
  });
  it.each([
    ["es", es],
    ["ca", ca],
    ["en", en],
  ])("%s never says Holanda/Holland in visible text", (_l, m) => {
    for (const v of values(m)) expect(v).not.toMatch(/holanda|holland/i);
  });
  it("no emoji in any message", () => {
    for (const v of [...values(es), ...values(ca), ...values(en)])
      expect(v).not.toMatch(/\p{Extended_Pictographic}/u);
  });
});
