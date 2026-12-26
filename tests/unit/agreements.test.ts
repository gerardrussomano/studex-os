import { describe, expect, it } from "vitest";
import { statementTexts } from "@/lib/agreements/labels";
import { ageOn, holdUntil, withdrawUntil } from "@/lib/agreements/period";
import { defaultSchedule, splitPayment } from "@/lib/agreements/schedule";
import { strokePath, strokesSchema } from "@/lib/agreements/signature";
import { mergeTerms, openGaps, unknownGaps } from "@/lib/agreements/text";

describe("the 14 days", () => {
  it.each([
    // concluded, last day, why
    ["2027-03-01", "2027-03-15", "a Monday"],
    ["2027-02-26", "2027-03-12", "a Friday"],
    ["2027-02-27", "2027-03-15", "ends on a Saturday"],
    ["2027-02-28", "2027-03-15", "ends on a Sunday"],
    ["2027-03-15", "2027-03-30", "ends on Easter Monday"],
    ["2026-12-11", "2026-12-28", "ends on Christmas Day, then a weekend"],
    ["2027-12-18", "2028-01-03", "ends on New Year's Day, a Saturday"],
  ])("%s ends on %s: %s", (from, to) => expect(withdrawUntil(from)).toBe(to));

  it("work waits until the day after, unless they asked for an early start", () => {
    const q = { status: "accepted", earlyStart: false, withdrawUntil: "2027-03-15" };
    expect(holdUntil(q, "2027-03-15")).toBe("2027-03-16");
    expect(holdUntil(q, "2027-03-16")).toBeNull();
    expect(holdUntil({ ...q, earlyStart: true }, "2027-03-02")).toBeNull();
  });
});

it("somebody is 18 on their birthday, also when born on 29 February", () => {
  expect(ageOn("2009-03-10", "2027-03-09")).toBe(17);
  expect(ageOn("2009-03-10", "2027-03-10")).toBe(18);
  expect(ageOn("2008-02-29", "2026-02-28")).toBe(17);
  expect(ageOn("2008-02-29", "2026-03-01")).toBe(18);
});

describe("payments", () => {
  it.each([39000, 69000, 14900, 7900, 4900, 1, 33333])("two halves of %i add up", (total) => {
    const parts = defaultSchedule(total, (n) => `Pago ${n}`);
    expect(parts.reduce((n, p) => n + p.amountCents, 0)).toBe(total);
  });
  it("splitting lines over payments never loses a cent", () => {
    const groups = [
      { vatCode: "standard_21" as const, inclCents: 33333 },
      { vatCode: "reduced_9" as const, inclCents: 6667 },
    ];
    const amounts = [13333, 13333, 13334];
    const split = amounts.map((_, i) => splitPayment(groups, amounts, i));
    split.forEach((parts, i) =>
      expect(parts.reduce((n, x) => n + x.inclCents, 0)).toBe(amounts[i]),
    );
    for (const g of groups)
      expect(
        split.flat().reduce((n, x) => n + (x.vatCode === g.vatCode ? x.inclCents : 0), 0),
      ).toBe(g.inclCents);
  });
});

describe("the conditions", () => {
  it("fills in what Settings knows and finds what is left between brackets", () => {
    const text = mergeTerms("KVK {{company.kvkNumber}}, {{company.phone}} [nombre]", {
      "company.kvkNumber": "12345678",
    });
    expect(text).toContain("KVK 12345678");
    expect(openGaps(text).length).toBeGreaterThanOrEqual(2);
    expect(openGaps("Todo escrito.")).toEqual([]);
    expect(unknownGaps("{{company.kvkNumber}} {{otra.cosa}}")).toHaveLength(1);
  });
});

describe("the boxes", () => {
  it("are the agreed sentences, and only the guardian has the third", () => {
    const student = statementTexts("student", "es");
    const guardian = statementTexts("guardian", "es");
    expect(student.map((b) => b.required)).toEqual([true, false]);
    expect(student[0].text).toBe(
      "He recibido el presupuesto, las condiciones generales y el formulario de desistimiento, y los acepto.",
    );
    expect(student[1].text).toBe(
      "Pido que Studex empiece a trabajar antes de que acaben los 14 días. Entiendo que, si desisto cuando ya ha empezado, pagaré la parte proporcional del trabajo hecho. También entiendo que pierdo el derecho a desistir cuando el servicio esté completado del todo.",
    );
    expect(guardian).toHaveLength(3);
    expect(guardian.find((b) => /tutor legal/.test(b.text))).toMatchObject({
      required: true,
      text: "Como madre, padre o tutor legal, autorizo la contratación y me hago cargo de los pagos.",
    });
  });
});

it("a signature is numbers inside the pad, nothing else", () => {
  const ok = [Array.from({ length: 10 }, (_, i) => [i * 10, 50])];
  expect(strokesSchema.safeParse(ok).success).toBe(true);
  expect(strokePath(ok as [number, number][][])).toMatch(/^[ML\d. ,-]+$/);
  expect(strokesSchema.safeParse([]).success).toBe(false);
  expect(strokesSchema.safeParse([[["<script>", 1]]]).success).toBe(false);
  expect(strokesSchema.safeParse([[[1e9, 1]]]).success).toBe(false);
});
