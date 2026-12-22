import "server-only";
import { Zip, ZipPassThrough } from "fflate";
import { asc, eq, inArray } from "drizzle-orm";
import { expenseFiles, expenses, files, tradeNames } from "@/db/schema";
import { listTransactions } from "@/lib/bank/service";
import { csvMoney, type CsvValue, toCsv } from "@/lib/csv";
import { db } from "@/lib/db";
import { readFileContent } from "@/lib/files/service";
import { safeFileName } from "@/lib/files/types";
import { localText } from "@/lib/i18n/local-text";
import type { AnyTranslator } from "@/lib/i18n/translator";
import type { UiLocale } from "@/lib/format";
import { formatDateLong, formatMoney } from "@/lib/format";
import { getCompany } from "@/lib/company";
import { renderTableReport } from "@/lib/pdf/table-report";
import { FILLED_BOXES, VAT_BOXES } from "@/lib/vat/return";
import { type ExpenseRow, listExpenses } from "./expenses";
import { listIncome } from "./income";
import { listMileage } from "./mileage";
import { invoiceIncome, issuedIn, profitAndLoss, type Range, vatReport } from "./reports";

export type Entry = { path: string; data: () => Promise<Uint8Array | null> };

/**
 * One ZIP, built while it downloads: the next file is read when the browser has
 * taken the last one. Files that can't be read are listed in `missing`.
 */
export function zipStream(entries: Entry[], missing: string): ReadableStream<Uint8Array> {
  const used = new Set<string>();
  const lost: string[] = [];
  let next = 0;
  let zip: Zip;
  const put = (e: Entry, data: Uint8Array) => {
    let path = e.path;
    for (let i = 2; used.has(path.toLowerCase()); i++)
      path = e.path.replace(/(\.[^./]*)?$/, `-${i}$1`);
    used.add(path.toLowerCase());
    // Receipts and PDFs are compressed already.
    const f = new ZipPassThrough(path);
    zip.add(f);
    f.push(data, true);
  };
  return new ReadableStream<Uint8Array>(
    {
      start(controller) {
        zip = new Zip((err, chunk, final) => {
          if (err) return controller.error(err);
          if (chunk.length) controller.enqueue(chunk);
          if (final) controller.close();
        });
      },
      async pull() {
        // Until something was added: the browser only asks again after it gets a piece.
        for (let e; (e = entries[next++]);) {
          const data = await e.data().catch((err) => {
            console.error("export: file not read", err instanceof Error ? err.message : err);
            return null;
          });
          if (data) return put(e, data);
          lost.push(e.path);
        }
        if (lost.length) put(textEntry(missing, ""), new TextEncoder().encode(lost.join("\n")));
        zip.end();
      },
    },
    { highWaterMark: 1 },
  );
}
export const textEntry = (path: string, text: string): Entry => ({
  path,
  data: async () => new TextEncoder().encode(text),
});
export const fileEntry = (path: string, fileId: string, version?: number): Entry => ({
  path,
  data: async () => (await readFileContent(fileId, version))?.data ?? null,
});

const isFilled = (b: string) => (FILLED_BOXES as readonly string[]).includes(b);
const extension = (name: string) => /\.[a-z0-9]{2,5}$/i.exec(name)?.[0] ?? "";

function expenseTable(
  t: AnyTranslator,
  rows: ExpenseRow[],
  locale: UiLocale,
  fileNames = new Map<string, string>(),
): CsvValue[][] {
  const f = (k: string) => t(`book.fields.${k}`);
  return [
    [
      t("common.date"),
      f("supplier"),
      f("category"),
      f("tradeName"),
      f("description"),
      f("amountIncl"),
      f("vatCode"),
      f("vatAmount"),
      f("amountExcl"),
      f("paidBy"),
      f("reimbursed"),
      f("paymentMethod"),
      f("project"),
      f("notes"),
      f("receipts"),
    ],
    ...[...rows]
      .reverse()
      .map((e) => [
        e.date,
        e.supplier,
        localText(e.category, locale),
        e.tradeName ?? t("book.shared"),
        e.description,
        csvMoney(e.amountInclCents),
        t(`vatCodes.${e.vatCode}`),
        csvMoney(e.vatAmountCents),
        csvMoney(e.amountInclCents - e.vatAmountCents),
        e.paidBy === "company" ? t("book.company") : (e.payer ?? e.payerEmail),
        e.paidBy === "company" ? "" : t(e.reimbursedAt ? "common.yes" : "common.no"),
        e.paymentMethod ? t(`paymentMethods.${e.paymentMethod}`) : "",
        e.projectName,
        e.notes,
        fileNames.get(e.id) ?? "",
      ]),
  ];
}
export const expenseCsv = (t: AnyTranslator, rows: ExpenseRow[], locale: UiLocale) =>
  toCsv(expenseTable(t, rows, locale));

/** The lists an accountant asks for, each a table with its header. */
export async function bookTables(
  t: AnyTranslator,
  r: Range,
  locale: UiLocale,
  fileNames = new Map<string, string>(),
) {
  const f = (k: string) => t(`book.fields.${k}`);
  const [cost, received, other, docs, trips, bank, names, vat, pnl] = await Promise.all([
    listExpenses(r),
    invoiceIncome(r),
    listIncome(r),
    issuedIn(r),
    listMileage(r),
    listTransactions({ state: "all", ...r }),
    db.select().from(tradeNames),
    vatReport(r),
    profitAndLoss(r),
  ]);
  const brand = (id: string | null) => names.find((n) => n.id === id)?.name ?? t("book.shared");
  const vatName = (code: string) => t(`vatCodes.${code}`);
  const oldestFirst = <T>(x: T[]) => [...x].reverse();
  const tables: Record<string, CsvValue[][]> = {
    expenses: expenseTable(t, cost, locale, fileNames),
    invoices: [
      [
        f("number"),
        t("common.date"),
        f("customer"),
        f("vatNumber"),
        f("tradeName"),
        f("vatCode"),
        f("amountExcl"),
        f("vatAmount"),
        f("dueDate"),
        f("status"),
        f("paid"),
      ],
      ...docs.flatMap((d) =>
        d.vatBreakdown.map((b, i) => [
          d.number,
          d.issueDate,
          d.customerSnapshot?.name,
          d.customerSnapshot?.vatNumber,
          brand(d.tradeNameId),
          vatName(b.vatCode),
          csvMoney(b.baseCents),
          csvMoney(b.vatCents),
          d.dueDate,
          t(`invoiceStatus.${d.status}`),
          i === 0 ? csvMoney(d.amountPaidCents) : "",
        ]),
      ),
    ],
    income: [
      [
        t("common.date"),
        f("description"),
        f("tradeName"),
        f("amountExcl"),
        f("vatAmount"),
        f("amountIncl"),
      ],
      ...[
        ...received.map((p) => ({
          date: p.date,
          text: [p.number, p.customer].filter(Boolean).join(" · "),
          tn: p.tradeNameId,
          net: p.netCents,
          vat: p.vatCents,
        })),
        ...other.map((m) => ({
          date: m.date,
          text: m.description,
          tn: m.tradeNameId,
          net: m.amountExclCents,
          vat: m.vatAmountCents,
        })),
      ]
        .sort((a, b) => a.date.localeCompare(b.date))
        .map((x) => [
          x.date,
          x.text,
          brand(x.tn),
          csvMoney(x.net),
          csvMoney(x.vat),
          csvMoney(x.net + x.vat),
        ]),
    ],
    mileage: [
      [
        t("common.date"),
        f("person"),
        f("from"),
        f("to"),
        f("km"),
        f("purpose"),
        f("project"),
        f("rate"),
        f("amount"),
      ],
      ...oldestFirst(trips).map((m) => [
        m.date,
        m.userName,
        m.fromLocation,
        m.toLocation,
        m.km.replace(".", ","),
        m.purpose,
        m.projectName,
        csvMoney(m.rateCentsPerKm),
        csvMoney(m.amountCents),
      ]),
    ],
    vat: [
      [t("book.vat.box"), f("description"), t("book.vat.base"), t("book.vat.vat")],
      ...VAT_BOXES.map((b) => [
        b,
        t(`book.vat.boxes.${b}`),
        isFilled(b) ? csvMoney(vat.report.boxes[b].base) : "",
        csvMoney(vat.report.boxes[b].vat),
      ]),
      ["5a", t("book.vat.due"), "", csvMoney(vat.report.due)],
      ["5b", t("book.vat.input"), "", csvMoney(vat.report.input)],
      ["", t("book.vat.balance"), "", csvMoney(vat.report.balance)],
      ...(vat.report.exemptBase
        ? [["", t("vatCodes.exempt"), csvMoney(vat.report.exemptBase), ""]]
        : []),
      ...vat.euCustomers.map((c) => [
        "ICP",
        `${c.name} ${c.vatNumber || t("book.vat.noVatNumber")}`,
        csvMoney(c.baseCents),
        "",
      ]),
    ],
    pnl: [
      ["", ...pnl.columns.map((c) => c.name ?? t("book.shared")), t("book.total")],
      ...(["invoiced", "other", "income"] as const).map((k) => [
        t(`book.pnl.${k}`),
        ...pnl.columns.map((c) => csvMoney(c[k])),
        csvMoney(pnl.total[k]),
      ]),
      ...pnl.categories.map((c) => [
        localText(c.name, locale),
        ...c.cells.map(csvMoney),
        csvMoney(c.cents),
      ]),
      ...(["mileage", "costs", "result"] as const).map((k) => [
        t(`book.pnl.${k}`),
        ...pnl.columns.map((c) => csvMoney(c[k])),
        csvMoney(pnl.total[k]),
      ]),
    ],
    bank: [
      [
        t("common.date"),
        f("amount"),
        f("counterparty"),
        "IBAN",
        f("description"),
        f("reference"),
        f("status"),
      ],
      ...oldestFirst(bank).map((b) => [
        b.bookingDate,
        csvMoney(b.amountCents),
        b.counterpartyName,
        b.counterpartyIban,
        b.description,
        b.reference,
        t(`bank.states.${b.matchStatus === "suggested" ? "unmatched" : b.matchStatus}`),
      ]),
    ],
  };
  return { tables, documents: docs, costs: cost };
}

/** Lists, receipts and invoice PDFs of a period. */
export async function accountantZip(t: AnyTranslator, r: Range, locale: UiLocale) {
  const receipts = await db
    .select({ expense: expenses, file: files })
    .from(expenseFiles)
    .innerJoin(expenses, eq(expenses.id, expenseFiles.expenseId))
    .innerJoin(files, eq(files.id, expenseFiles.fileId))
    .where(
      inArray(
        expenses.id,
        (await listExpenses(r)).map((e) => e.id).concat("00000000-0000-0000-0000-000000000000"),
      ),
    )
    .orderBy(asc(expenses.date), asc(files.createdAt));
  const fileNames = new Map<string, string>();
  const entries: Entry[] = receipts.map(({ expense: e, file }) => {
    // Unique through the file's id, readable through the rest.
    const name = safeFileName(
      `${e.date} ${e.supplier.replace(/[\\/]/g, "-").slice(0, 60)} ${file.id.slice(0, 8)}${extension(file.originalName)}`,
    );
    fileNames.set(e.id, [fileNames.get(e.id), name].filter(Boolean).join(", "));
    return fileEntry(`${t("book.export.receipts")}/${name}`, file.id);
  });
  const { tables, documents } = await bookTables(t, r, locale, fileNames);
  return zipStream(
    [
      ...Object.entries(tables).map(([k, rows]) =>
        textEntry(`${t(`book.export.files.${k}`)}.csv`, toCsv(rows)),
      ),
      ...documents.flatMap((d) =>
        d.pdfFileId
          ? [fileEntry(`${t("book.export.invoices")}/${safeFileName(d.number!)}.pdf`, d.pdfFileId)]
          : [],
      ),
      ...entries,
    ],
    `${t("book.export.missing")}.txt`,
  );
}

/** Profit and loss or the VAT return as a PDF. */
export async function reportPdf(
  t: AnyTranslator,
  kind: "pnl" | "vat",
  r: Range,
  o: { locale: UiLocale; today: string; period: string },
) {
  const c = await getCompany();
  const money = (cents: number | null) => (cents === null ? "" : formatMoney(cents));
  type Table = Parameters<typeof renderTableReport>[0]["tables"][number];
  const extra: Table[] = [];
  const notes: string[] = [];
  let table: Table;
  if (kind === "vat") {
    const { report, kor, euCustomers } = await vatReport(r);
    if (kor) notes.push(t("book.vat.kor"));
    if (report.exemptBase) notes.push(t("book.vat.exempt", { amount: money(report.exemptBase) }));
    notes.push(t("book.vat.basis"), t("book.vat.adviser"));
    if (euCustomers.length)
      extra.push({
        title: t("book.vat.icp"),
        columns: [
          { label: t("book.fields.customer"), width: 4 },
          { label: t("book.fields.vatNumber"), width: 3 },
          { label: t("book.vat.base"), width: 2, numeric: true },
        ],
        rows: euCustomers.map((c) => [
          c.name,
          c.vatNumber || t("book.vat.noVatNumber"),
          money(c.baseCents),
        ]),
      });
    table = {
      columns: [
        { label: t("book.vat.box"), width: 0.8 },
        { label: t("book.fields.description"), width: 5 },
        { label: t("book.vat.base"), width: 1.6, numeric: true },
        { label: t("book.vat.vat"), width: 1.6, numeric: true },
      ],
      rows: [
        ...VAT_BOXES.map((b) => [
          b,
          t(`book.vat.boxes.${b}`),
          isFilled(b) ? money(report.boxes[b].base) : "–",
          report.boxes[b].vat === null ? "–" : money(report.boxes[b].vat),
        ]),
        ["5a", t("book.vat.due"), "", money(report.due)],
        ["5b", t("book.vat.input"), "", money(report.input)],
      ],
      total: [
        "",
        t(report.balance < 0 ? "book.vat.refund" : "book.vat.balance"),
        "",
        money(Math.abs(report.balance)),
      ],
    };
  } else {
    const p = await profitAndLoss(r);
    notes.push(t(p.kor ? "book.pnl.basisKor" : "book.pnl.basis"));
    const row = (k: "invoiced" | "other" | "income" | "mileage" | "costs" | "result") => [
      t(`book.pnl.${k}`),
      ...p.columns.map((x) => money(x[k])),
      money(p.total[k]),
    ];
    table = {
      columns: [
        { label: "", width: 3 },
        ...p.columns.map((x) => ({
          label: x.name ?? t("book.shared"),
          width: 1.5,
          numeric: true,
        })),
        { label: t("book.total"), width: 1.5, numeric: true },
      ],
      rows: [
        row("invoiced"),
        row("other"),
        row("income"),
        ...p.categories.map((x) => [
          localText(x.name, o.locale),
          ...x.cells.map(money),
          money(x.cents),
        ]),
        row("mileage"),
        row("costs"),
      ],
      total: row("result"),
    };
  }
  return renderTableReport({
    brand: "studex",
    lang: o.locale,
    eyebrow: t("nav.book"),
    title: t(kind === "vat" ? "book.vat.title" : "book.pnl.title"),
    subtitle: [o.period, t("time.report.made", { date: formatDateLong(o.today, o.locale) })].join(
      " · ",
    ),
    tables: [table, ...extra],
    note: notes.join(" "),
    footer: [c?.legalName, c?.kvkNumber ? `KvK ${c.kvkNumber}` : null].filter(Boolean).join(" · "),
    pageLabel: (page, pages) => t("common.pageOf", { page, pages }),
  });
}
