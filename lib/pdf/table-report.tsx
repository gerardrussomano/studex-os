import "server-only";
import { Document, Page, renderToBuffer, Text, View } from "@react-pdf/renderer";
import { PdfLogo, type PdfBrand, pdfTheme } from "./theme";

export interface ReportTable {
  title?: string;
  /** Relative widths and alignment. */
  columns: { label: string; width: number; numeric?: boolean }[];
  rows: string[][];
  /** Printed in bold under the rows. */
  total?: string[];
}

/** A plain table report in the brand's print style (hours, VAT, P&L). */
export async function renderTableReport(o: {
  brand: PdfBrand;
  lang: string;
  eyebrow: string;
  title: string;
  subtitle?: string;
  tables: ReportTable[];
  note?: string;
  footer: string;
  pageLabel: (page: number, pages: number) => string;
}): Promise<Buffer> {
  const theme = pdfTheme(o.brand);
  const { s } = theme;
  const cell = (c: ReportTable["columns"][number], last: boolean) => ({
    flexGrow: c.width,
    flexShrink: 1,
    flexBasis: 0,
    paddingRight: last ? 0 : 10,
    textAlign: c.numeric ? ("right" as const) : ("left" as const),
  });
  return renderToBuffer(
    <Document title={o.title} author={o.footer} language={o.lang}>
      <Page size="A4" style={s.page} wrap>
        <View style={s.body}>
          <PdfLogo theme={theme} />
          <View style={{ marginTop: 32, marginBottom: 20 }}>
            <Text style={s.eyebrow}>{o.eyebrow}</Text>
            <Text style={{ ...s.title, marginTop: 4 }}>{o.title}</Text>
            {o.subtitle ? <Text style={{ marginTop: 4 }}>{o.subtitle}</Text> : null}
          </View>
          {o.tables.map((t, ti) => (
            <View key={ti} style={{ marginBottom: 22 }}>
              {t.title ? <Text style={{ ...s.subtitle, marginBottom: 8 }}>{t.title}</Text> : null}
              <View style={s.row} fixed>
                {t.columns.map((c, i) => (
                  <Text key={i} style={{ ...s.th, ...cell(c, i === t.columns.length - 1) }}>
                    {c.label}
                  </Text>
                ))}
              </View>
              {t.rows.map((r, ri) => (
                <View key={ri} style={s.tr} wrap={false}>
                  {t.columns.map((c, i) => (
                    <Text key={i} style={cell(c, i === t.columns.length - 1)}>
                      {r[i] ?? ""}
                    </Text>
                  ))}
                </View>
              ))}
              {t.total ? (
                <View style={{ ...s.tr, borderBottomWidth: 0 }} wrap={false}>
                  {t.columns.map((c, i) => (
                    <Text key={i} style={{ ...s.strong, ...cell(c, i === t.columns.length - 1) }}>
                      {t.total![i] ?? ""}
                    </Text>
                  ))}
                </View>
              ) : null}
            </View>
          ))}
          {o.note ? <Text style={s.small}>{o.note}</Text> : null}
        </View>
        <View style={{ ...s.footer, ...s.between }} fixed>
          <Text>{o.footer}</Text>
          <Text render={({ pageNumber, totalPages }) => o.pageLabel(pageNumber, totalPages)} />
        </View>
      </Page>
    </Document>,
  );
}
