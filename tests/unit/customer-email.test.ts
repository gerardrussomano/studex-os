import { describe, expect, it } from "vitest";
import { renderEmailShell } from "@/lib/email/layout";
import { seal, unseal } from "@/lib/secrets";
import { customerEmailHtml } from "@/lib/email/customer-html";
import { openGaps } from "@/lib/email/gaps";
import { formatDocDay } from "@/lib/i18n/doc-format";

describe("the email a customer sees", () => {
  const mail = {
    brand: "studex" as const,
    tradeName: "Studex",
    language: "es" as const,
    subject: "Hola",
    body: "Primer párrafo\nsigue aquí\n\n\nSegundo <b>párrafo</b>",
  };
  it("keeps paragraphs and line breaks, and shows typed code as text", () => {
    const html = customerEmailHtml(mail);
    expect(html).toContain("Primer párrafo<br>sigue aquí</p>");
    expect(html).toContain("Segundo &lt;b&gt;párrafo&lt;/b&gt;</p>");
    expect(html.match(/<p /g)).toHaveLength(3); // the brand line and two paragraphs
  });
  it("shows the button when there is one", () => {
    const html = customerEmailHtml({ ...mail, cta: { label: "Entrar", url: "https://x.test/a" } });
    expect(html).toContain('href="https://x.test/a"');
    expect(html).toContain(">Entrar</a>");
  });
});

describe("gaps still open", () => {
  it("names each one once, also with accents and spaces", () => {
    expect(openGaps("Hola {name}", "{documentos que faltan} y {name}, {teléfono}")).toEqual([
      "{name}",
      "{documentos que faltan}",
      "{teléfono}",
    ]);
  });
  it("finds none in a finished text", () => {
    expect(openGaps("Hola, Ana", "Hasta el martes :-}")).toEqual([]);
  });
});

describe("stored secrets", () => {
  it("can be read back, and are different every time", () => {
    const a = seal("1//refresh", "a");
    expect(a).not.toContain("refresh");
    expect(a).not.toBe(seal("1//refresh", "a"));
    expect(unseal(a, "a")).toBe("1//refresh");
    // Tied to what it was stored for.
    expect(unseal(a, "b")).toBeNull();
  });
  it("give nothing when they were changed", () => {
    const a = seal("1//refresh", "a");
    const i = a.length - 3;
    expect(unseal(a.slice(0, i) + (a[i] === "A" ? "B" : "A") + a.slice(i + 1), "a")).toBeNull();
    expect(unseal("nonsense", "a")).toBeNull();
    expect(unseal("", "a")).toBeNull();
  });
});

it("writes the day of a call with its weekday, in each language", () => {
  const at = new Date("2027-03-28T08:00:00Z");
  expect(formatDocDay(at, "es")).toBe("domingo, 28 de marzo de 2027");
  expect(formatDocDay(at, "ca")).toBe("diumenge, 28 de març del 2027");
  expect(formatDocDay(at, "en")).toBe("Sunday, 28 March 2027");
  expect(formatDocDay(at, "nl")).toBe("zondag 28 maart 2027");
});

describe("the design of every email", () => {
  it.each(["studex", "faro"] as const)("%s: no style is cut short by a font's quotes", (brand) => {
    const html = renderEmailShell({
      brand,
      lang: "es",
      eyebrow: "Studex",
      heading: "Hola",
      paragraphs: ["Uno"],
      cta: { label: "Abrir", url: "https://x.test/?a=1&b=2" },
      sections: [
        { title: "Tareas", rows: [{ text: "Una", detail: "hoy", url: "https://x.test" }] },
      ],
      footnote: "Pie",
    });
    const tags = html.match(/<[a-z][^>]*>/g)!;
    expect(tags.filter((t) => !/^<[a-z][a-z0-9]*(\s+[a-z-]+="[^"]*")*\s*>$/.test(t))).toEqual([]);
    for (const tag of ["h1", "h2", "p", "a"])
      expect(html).toMatch(new RegExp(`<${tag} [^>]*style="[^"]*font:[^"]*serif;`));
  });
});
