import "server-only";
import { Document, Page, renderToBuffer, Text, View } from "@react-pdf/renderer";
import type { PartySnapshot, VatBreakdownRow } from "@/db/schema";
import { formatMoney, formatNumber } from "@/lib/format";
import { type DocLanguage, docTranslator, formatDocDate } from "@/lib/i18n/documents";
import { PdfLogo, type PdfBrand, pdfTheme } from "./theme";

export interface DocumentModel {
  kind: "invoice" | "credit_note" | "quote";
  brand: PdfBrand;
  lang: DocLanguage;
  /** Null while it is a draft: printed as such. */
  number: string | null;
  issueDate: string;
  dueDate?: string | null;
  validUntil?: string | null;
  serviceFrom?: string | null;
  serviceTo?: string | null;
  paymentTermsDays?: number;
  seller: PartySnapshot;
  customer: PartySnapshot;
  /** Invoice corrected by a credit note. */
  corrects?: { number: string; date: string } | null;
  /** "Primer pago, 50 %" */
  subtitle?: string | null;
  intro?: string | null;
  lines: {
    description: string;
    quantity: number;
    unitPriceCents: number;
    vatCode: string;
    vatRateBp: number;
    lineExclCents: number;
  }[];
  vatBreakdown: VatBreakdownRow[];
  subtotalExclCents: number;
  totalInclCents: number;
  legalNotes: string[];
  notes?: string | null;
  footer?: string | null;
}

const money = (cents: number) => formatMoney(cents, { decimals: "always" });
const quantity = (n: number) =>
  formatNumber(n, Number.isInteger(n) ? 0 : (String(n).split(".")[1]?.length ?? 0));
export const rateText = (bp: number) => formatNumber(bp / 100, bp % 100 ? 1 : 0);

/** Invoice, credit note or quote in the trade name's design. */
export async function renderDocument(m: DocumentModel): Promise<Buffer> {
  const theme = pdfTheme(m.brand);
  const { s } = theme;
  const t = docTranslator(m.lang);
  const date = (d: string) => formatDocDate(d, m.lang);
  const service =
    m.serviceFrom && m.serviceTo && m.serviceTo !== m.serviceFrom
      ? `${date(m.serviceFrom)} – ${date(m.serviceTo)}`
      : m.serviceFrom
        ? date(m.serviceFrom)
        : null;
  const facts = [
    [t("date"), date(m.issueDate)],
    [t("due"), m.dueDate ? date(m.dueDate) : null],
    [t("validUntil"), m.validUntil ? date(m.validUntil) : null],
    [t("service"), service],
  ].filter((f): f is [string, string] => Boolean(f[1]));
  const vatText = (l: { vatCode: string; vatRateBp: number }) =>
    l.vatCode === "exempt"
      ? t("exemptShort")
      : l.vatCode === "reverse_charge_eu"
        ? t("reverseShort")
        : `${rateText(l.vatRateBp)} %`;
  const charged = m.vatBreakdown.filter((b) => b.rateBp > 0 || b.vatCode === "zero");
  const cols = [
    { key: "description", width: 5.2, right: false },
    { key: "quantity", width: 1.3, right: true },
    { key: "price", width: 1.8, right: true },
    { key: "vat", width: 1.7, right: true },
    { key: "amount", width: 1.9, right: true },
  ] as const;
  const cell = (i: number) => ({
    flexGrow: cols[i].width,
    flexShrink: 1,
    flexBasis: 0,
    paddingRight: i === cols.length - 1 ? 0 : 8,
    textAlign: cols[i].right ? ("right" as const) : ("left" as const),
  });
  const party = (p: PartySnapshot) => [
    ...(p.legalName && p.legalName !== p.name ? [p.legalName] : []),
    ...p.addressLines,
    ...(p.country ? [p.country] : []),
    ...(p.vatNumber ? [`${t("vatNumber")} ${p.vatNumber}`] : []),
  ];
  const title = m.number ?? t("draft");
  const seller = m.seller;
  return renderToBuffer(
    <Document
      title={`${t(`types.${m.kind}`)} ${title}`}
      author={seller.tradeName ?? seller.name}
      language={m.lang}
    >
      <Page size="A4" style={s.page} wrap>
        <View style={s.body}>
          <View style={{ ...s.between, alignItems: "flex-start" }}>
            <PdfLogo theme={theme} />
            <View style={{ width: 190, textAlign: "right" }}>
              <Text style={s.strong}>{seller.tradeName ?? seller.name}</Text>
              {[seller.legalName, ...seller.addressLines, seller.email]
                .filter((x) => x && x !== seller.tradeName)
                .map((x, i) => (
                  <Text key={i} style={{ ...s.small, ...s.muted }}>
                    {x}
                  </Text>
                ))}
            </View>
          </View>
          <View style={{ marginTop: 30 }}>
            <Text style={s.eyebrow}>{t(`types.${m.kind}`)}</Text>
            <Text style={{ ...s.title, marginTop: 4 }}>{title}</Text>
            {m.subtitle ? <Text style={{ marginTop: 4 }}>{m.subtitle}</Text> : null}
            {m.corrects ? (
              <Text style={{ marginTop: 4 }}>
                {t("creditOf", { number: m.corrects.number, date: date(m.corrects.date) })}
              </Text>
            ) : null}
          </View>
          <View style={{ ...s.row, marginTop: 22, marginBottom: 24 }}>
            <View style={{ flexGrow: 1, flexBasis: 0, paddingRight: 24 }}>
              <Text style={{ ...s.eyebrow, marginBottom: 4 }}>{t("customer")}</Text>
              <Text style={s.strong}>{m.customer.name}</Text>
              {party(m.customer).map((x, i) => (
                <Text key={i}>{x}</Text>
              ))}
            </View>
            <View style={{ flexGrow: 1, flexBasis: 0 }}>
              {facts.map(([k, v]) => (
                <View key={k} style={{ ...s.between, marginBottom: 3 }}>
                  <Text style={s.muted}>{k}</Text>
                  <Text style={{ color: theme.ink, textAlign: "right" }}>{v}</Text>
                </View>
              ))}
            </View>
          </View>
          {m.intro ? <Text style={{ marginBottom: 20 }}>{m.intro}</Text> : null}
          <View style={s.row} fixed>
            {cols.map((c, i) => (
              <Text key={c.key} style={{ ...s.th, ...cell(i) }}>
                {t(`columns.${c.key}`)}
              </Text>
            ))}
          </View>
          {m.lines.map((l, i) => (
            <View key={i} style={s.tr} wrap={l.description.length > 600}>
              {[
                l.description,
                quantity(l.quantity),
                money(l.unitPriceCents),
                vatText(l),
                money(l.lineExclCents),
              ].map((x, c) => (
                <Text key={c} style={{ ...cell(c), ...(c === 0 ? { color: theme.ink } : {}) }}>
                  {x}
                </Text>
              ))}
            </View>
          ))}
          <View style={{ marginTop: 14, marginLeft: "auto", width: 250 }} wrap={false}>
            {[
              [t("subtotal"), money(m.subtotalExclCents)],
              ...charged.map((b) => [
                t("vatLine", { rate: rateText(b.rateBp), base: money(b.baseCents) }),
                money(b.vatCents),
              ]),
            ].map(([k, v], i) => (
              <View key={i} style={{ ...s.between, paddingVertical: 2.5 }}>
                <Text style={s.muted}>{k}</Text>
                <Text>{v}</Text>
              </View>
            ))}
            <View
              style={{
                ...s.between,
                alignItems: "flex-end",
                marginTop: 6,
                paddingTop: 8,
                borderTopWidth: 0.75,
                borderTopColor: theme.lineStrong,
              }}
            >
              <Text style={s.strong}>{t(charged.length ? "total" : "totalNoVat")}</Text>
              <Text style={{ ...theme.title, color: theme.ink, fontSize: 19, lineHeight: 1.1 }}>
                {money(m.totalInclCents)}
              </Text>
            </View>
          </View>
          <View style={{ marginTop: 26 }}>
            {m.legalNotes.map((n, i) => (
              <Text key={i} style={{ marginBottom: 6, color: theme.ink }}>
                {n}
              </Text>
            ))}
            {m.notes ? <Text style={{ marginBottom: 6 }}>{m.notes}</Text> : null}
          </View>
          {m.kind === "invoice" && seller.iban && m.dueDate ? (
            <View
              style={{
                marginTop: 10,
                padding: 14,
                backgroundColor: theme.raised,
                borderWidth: 0.5,
                borderColor: theme.line,
                borderRadius: theme.radius,
              }}
              wrap={false}
            >
              <Text style={{ ...s.eyebrow, marginBottom: 4 }}>{t("payTitle")}</Text>
              <Text>
                {t("pay", {
                  amount: money(m.totalInclCents),
                  date: date(m.dueDate),
                  iban: seller.iban,
                  name: seller.legalName ?? seller.name,
                  number: m.number ?? "…",
                })}
                {m.paymentTermsDays ? ` ${t("terms", { days: m.paymentTermsDays })}` : ""}
              </Text>
            </View>
          ) : null}
          {m.kind === "credit_note" ? (
            <Text>{t("refund", { amount: money(-m.totalInclCents) })}</Text>
          ) : null}
        </View>
        <View style={s.footer} fixed>
          {m.footer ? <Text style={{ marginBottom: 3 }}>{m.footer}</Text> : null}
          <View style={s.between}>
            <Text>
              {[
                seller.legalName ?? seller.name,
                seller.kvkNumber ? `${t("kvk")} ${seller.kvkNumber}` : null,
                seller.vatNumber ? `${t("vatNumber")} ${seller.vatNumber}` : null,
                seller.iban ? `${t("iban")} ${seller.iban}` : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </Text>
            <Text
              render={({ pageNumber, totalPages }) =>
                t("page", { page: pageNumber, pages: totalPages })
              }
            />
          </View>
        </View>
      </Page>
    </Document>,
  );
}
