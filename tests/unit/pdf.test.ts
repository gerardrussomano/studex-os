import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { renderTableReport } from "@/lib/pdf/table-report";

const pages = (pdf: Buffer) => (pdf.toString("latin1").match(/\/Type \/Page\b/g) ?? []).length;
/** Number of text-showing operators in the page streams. */
function textRuns(pdf: Buffer) {
  let n = 0;
  const raw = pdf.toString("latin1");
  for (const m of raw.matchAll(/stream\n([\s\S]*?)\nendstream/g))
    try {
      n += (inflateSync(Buffer.from(m[1], "latin1")).toString("latin1").match(/TJ/g) ?? []).length;
    } catch {}
  return n;
}
const make = (rows: number, footer = "Studex", pageLabel = (a: number, b: number) => `${a}/${b}`) =>
  renderTableReport({
    brand: "studex",
    lang: "es",
    eyebrow: "Horas",
    title: "Informe",
    footer,
    pageLabel,
    tables: [
      {
        columns: [
          { label: "Proyecto", width: 3 },
          { label: "Horas", width: 1, numeric: true },
        ],
        rows: Array.from({ length: rows }, (_, i) => [`Łukasz ${i}`, "1:30"]),
      },
    ],
  });

describe("table report PDF", () => {
  it("renders a PDF and breaks long tables over pages", async () => {
    const short = await make(3);
    expect(short.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pages(short)).toBe(1);
    expect(pages(await make(60))).toBeGreaterThan(1);
  });
  it("prints the footer and page number (dynamic text is easily dropped)", async () => {
    const labels: string[] = [];
    const withFooter = await make(3, "Studex", (a, b) => {
      labels.push(`${a}/${b}`);
      return `${a}/${b}`;
    });
    expect(labels).toContain("1/1");
    expect(textRuns(withFooter)).toBeGreaterThanOrEqual(textRuns(await make(3, "", () => "")) + 2);
  });
});
