import "server-only";
import { Document, Page, renderToBuffer, Text, View } from "@react-pdf/renderer";
import type { Block } from "@/lib/contracts/text";
import { PdfLogo, type PdfBrand, pdfTheme } from "./theme";

/** A contract in the trade name's print style. The text decides everything else. */
export async function renderContract(o: {
  brand: PdfBrand;
  lang: string;
  title: string;
  blocks: Block[];
  footer: string;
  pageLabel: (page: number, pages: number) => string;
}): Promise<Buffer> {
  const theme = pdfTheme(o.brand);
  const { s } = theme;
  return renderToBuffer(
    <Document title={o.title} author={o.footer} language={o.lang}>
      <Page size="A4" style={{ ...s.page, paddingHorizontal: 64 }} wrap>
        <View style={{ ...s.body, fontSize: 10 }}>
          <PdfLogo theme={theme} />
          <Text style={{ ...s.title, marginTop: 32, marginBottom: 20 }}>{o.title}</Text>
          {o.blocks.map((b, i) =>
            b.kind === "heading" ? (
              <Text
                key={i}
                style={{ ...s.subtitle, marginTop: 14, marginBottom: 6 }}
                minPresenceAhead={40}
              >
                {b.text}
              </Text>
            ) : b.kind === "item" ? (
              <View key={i} style={{ ...s.row, marginBottom: 4 }}>
                <Text style={{ width: 14 }}>•</Text>
                <Text style={{ flexGrow: 1, flexShrink: 1, flexBasis: 0 }}>{b.text}</Text>
              </View>
            ) : (
              <Text key={i} style={{ marginBottom: 9 }}>
                {b.text}
              </Text>
            ),
          )}
        </View>
        <View style={{ ...s.footer, ...s.between, left: 64, right: 64 }} fixed>
          <Text>{o.footer}</Text>
          <Text render={({ pageNumber, totalPages }) => o.pageLabel(pageNumber, totalPages)} />
        </View>
      </Page>
    </Document>,
  );
}
