import { describe, expect, it } from "vitest";
import { contractSchema, contractTemplateSchema } from "@/lib/contracts/schemas";
import { mergeText, parseBlocks, unknownFields } from "@/lib/contracts/text";

describe("contract texts", () => {
  it("fills in the fields once and says which have no value", () => {
    const r = mergeText("De {{customer.name}} y {{ student.name }}.", {
      "customer.name": "Rosa {{student.name}}",
    });
    expect(r.text).toBe("De Rosa {{student.name}} y {{ student.name }}.");
    expect(r.missing).toEqual(["student.name"]);
  });
  it("splits headings, lists and paragraphs", () => {
    expect(parseBlocks("# Partes\r\nUna\ndos\n\nTres\n- a\n- b\n  sigue")).toEqual([
      { kind: "heading", text: "Partes" },
      { kind: "paragraph", text: "Una\ndos" },
      { kind: "paragraph", text: "Tres" },
      { kind: "item", text: "a" },
      { kind: "item", text: "b\nsigue" },
    ]);
  });
  it("refuses fields that don't exist, and unfilled ones in a contract", () => {
    expect(unknownFields("{{customer.nane}} {{today}}")).toEqual(["customer.nane"]);
    const base = { id: "", name: "x", tradeNameId: "", language: "es", active: true };
    expect(contractTemplateSchema.safeParse({ ...base, body: "{{nada}}" }).success).toBe(false);
    expect(contractTemplateSchema.safeParse({ ...base, body: "{{today}}" }).success).toBe(true);
    const id = "7d3f4c1e-0b1c-4b6e-9a51-0d5c1a2b3c4d";
    const c = { projectId: id, templateId: id, title: "x" };
    expect(contractSchema.safeParse({ ...c, text: "Hola {{today}}" }).success).toBe(false);
    expect(contractSchema.safeParse({ ...c, text: "Hola" }).success).toBe(true);
  });
});
