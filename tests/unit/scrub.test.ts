import { describe, expect, it } from "vitest";
import { scrubber } from "@/lib/privacy/scrub";

const person = { firstName: "Mar", lastName: "del Río Puig", email: "mar@x.test", phone: null };
describe("scrubber", () => {
  const s = scrubber(person, "X");
  it("replaces the name in any form, with or without accents", () => {
    expect(s.text("Carta de Mar del Río Puig")).toBe("Carta de X");
    expect(s.text("MAR: revisar")).toBe("X: revisar");
    expect(s.text("la sra. Rio")).toBe("la sra. X");
    expect(s.text("Escribir a mar@x.test")).toBe("Escribir a X");
  });
  it("leaves other words alone", () => {
    expect(s.text("Marca del campus, Marta")).toBe("Marca del campus, Marta");
    expect(s.hits("Marca")).toBe(false);
  });
});
