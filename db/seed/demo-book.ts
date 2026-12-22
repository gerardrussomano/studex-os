import { importStatement, matchSure, saveAccount } from "@/lib/bank/service";
import { listCategories, saveExpense } from "@/lib/book/expenses";
import { saveIncome } from "@/lib/book/income";
import { saveMileage } from "@/lib/book/mileage";
import { expenseSchema, incomeSchema, mileageSchema } from "@/lib/book/schemas";
import { saveFile } from "@/lib/files/service";
import { renderTableReport } from "@/lib/pdf/table-report";
import { setSetting } from "@/lib/settings";
import { day, type DemoCrm, type DemoCtx } from "./demo-crm";

// category, supplier, every n days, amount, VAT code, brand
const REGULAR = [
  ["software", "Google Workspace", 30, "27,60", "reverse_charge_eu", null],
  ["hosting", "TransIP", 30, "18,14", "standard_21", "faro"],
  ["phone_internet", "KPN", 30, "42,50", "standard_21", null],
  ["marketing", "Instagram Ads", 30, "120,00", "reverse_charge_eu", "studex"],
  ["office", "HEMA", 45, "23,45", "standard_21", null],
  ["travel", "NS", 14, "34,80", "reduced_9", "studex"],
  ["bank", "ING", 30, "13,90", "exempt", null],
  ["representation", "Café de Jaren", 40, "38,20", "reduced_9", "faro"],
] as const;

/** Six months of costs, some paid privately, trips and a bank statement to settle. */
export async function seedBook(ctx: DemoCtx, { projectsOf }: DemoCrm) {
  const { ana, marc } = ctx;
  const categories = new Map((await listCategories()).map((c) => [c.code, c.id]));
  const lines: string[] = [];
  const bank = (date: string, name: string, amount: string, sign: "Af" | "Bij", text: string) =>
    lines.push(
      [
        date.replaceAll("-", ""),
        name,
        "NL20INGB0001234567",
        "",
        "OV",
        sign,
        amount,
        "Overschrijving",
        text,
      ]
        .map((v) => `"${v}"`)
        .join(","),
    );
  const receipt = async (supplier: string, date: string, total: string) =>
    saveFile({
      name: `${supplier.toLowerCase().replace(/[^a-z]+/g, "-")}-${date}.pdf`,
      data: new Uint8Array(
        await renderTableReport({
          brand: "studex",
          lang: "nl",
          eyebrow: "Voorbeeld",
          title: supplier,
          subtitle: date,
          tables: [
            {
              columns: [
                { label: "Omschrijving", width: 3 },
                { label: "Bedrag", width: 1, numeric: true },
              ],
              rows: [["Fictieve bon voor de demo", total]],
              total: ["Totaal", total],
            },
          ],
          footer: "Demo",
          pageLabel: (p, n) => `${p} / ${n}`,
        }),
      ),
      contentType: "application/pdf",
      entityType: "expense",
      userId: ana,
    });
  let i = 0;
  for (const [code, supplier, every, amount, vatCode, brand] of REGULAR)
    for (let n = -170 + i++; n <= -2; n += every) {
      const date = day(n);
      const own = supplier === "NS" ? ana : supplier === "HEMA" ? marc : null;
      const file =
        supplier === "NS" && n > -20 ? null : await receipt(supplier, date, `€ ${amount}`);
      await saveExpense(
        expenseSchema.parse({
          supplier,
          date,
          categoryId: categories.get(code),
          tradeNameId: brand ? ctx[brand] : "",
          amountInclCents: amount,
          vatCode,
          paidBy: own ?? "company",
          paymentMethod: own ? "card" : "bank_transfer",
          projectId: supplier === "NS" ? Object.values(projectsOf)[0] : "",
          fileIds: file ? [file.id] : [],
        }),
        own ?? marc,
      );
      if (!own && n > -62) bank(date, supplier, amount, "Af", `Factuur ${date.slice(0, 7)}`);
    }
  await receipt("Bol", day(-3), "€ 54,95");
  await saveIncome(
    incomeSchema.parse({
      date: day(-40),
      description: "Charla en una feria de estudios",
      tradeNameId: ctx.studex,
      amountExclCents: "150",
      vatCode: "standard_21",
    }),
    ana,
  );
  // Demo value only: the real rate is a setting the partners confirm.
  await setSetting("mileage.rate", { centsPerKm: 23 }, marc);
  for (const [n, to, km, purpose] of [
    [-75, "Delft", "68", "Visita al campus"],
    [-33, "Haarlem", "21,5", "Reunión con cliente"],
    [-6, "Utrecht", "44", "Reunión con cliente"],
  ] as const)
    await saveMileage(
      mileageSchema.parse({
        userId: marc,
        date: day(n),
        fromLocation: "Ámsterdam",
        toLocation: to,
        km,
        roundTrip: true,
        purpose,
      }),
      marc,
    );
  bank(day(-9), "Bol", "54,95", "Af", "Bestelling 1234");
  bank(day(-12), "Belastingdienst", "312,00", "Af", "Omzetbelasting");
  const account = await saveAccount(
    {
      id: null,
      name: "Cuenta principal",
      iban: "NL20INGB0001234567",
      bank: "ing",
      active: true,
      mapping: null,
    },
    ana,
  );
  await importStatement(
    {
      accountId: account,
      name: "ing.csv",
      dryRun: false,
      csv: [
        '"Datum","Naam / Omschrijving","Rekening","Tegenrekening","Code","Af Bij","Bedrag (EUR)","Mutatiesoort","Mededelingen"',
        ...lines,
      ].join("\n"),
    },
    ana,
  );
  await matchSure(ana);
}
