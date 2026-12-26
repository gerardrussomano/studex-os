import "server-only";
import { Document, Page, Path, renderToBuffer, Svg, Text, View } from "@react-pdf/renderer";
import type { ContractPerson, ContractSnapshot, SignedStatement } from "@/db/schema";
import {
  accepted,
  type ClientRole,
  clientsOf,
  signedMoment,
  statementTexts,
} from "@/lib/agreements/labels";
import { SIGNATURE_HEIGHT, SIGNATURE_WIDTH } from "@/lib/agreements/signature";
import { boldParts, listItems, parseTerms } from "@/lib/agreements/text";
import { type DocLanguage, docTranslator, formatDocDate } from "@/lib/i18n/documents";
import { docMoney as money, docQuantity as quantity, rateText } from "@/lib/invoices/show";
import { PdfLogo, type PdfBrand, pdfTheme, type PdfTheme } from "./theme";

export interface PdfSignature {
  role: ClientRole | "studex";
  name: string;
  typedName: string;
  email: string;
  signedAt: Date;
  method: "online" | "paper";
  statements: SignedStatement[] | null;
  /** The drawing. A signature on paper has the scan's SHA-256 instead. */
  path: string | null;
  scanSha256?: string | null;
}
export interface AgreementModel {
  brand: PdfBrand;
  lang: DocLanguage;
  /** Null while it is a draft: printed as such. */
  number: string | null;
  contract: ContractSnapshot;
  /** Only in the final version. */
  signed?: { signatures: PdfSignature[]; documentSha256: string };
}

function Rich({ text, theme }: { text: string; theme: PdfTheme }) {
  return boldParts(text).map((p, i) =>
    p.bold ? (
      <Text key={i} style={theme.s.strong}>
        {p.text}
      </Text>
    ) : (
      p.text
    ),
  );
}
function Terms({ text, theme }: { text: string; theme: PdfTheme }) {
  const { s } = theme;
  return parseTerms(text).map((b, i) => {
    if (b.kind === "table")
      return (
        <View key={i} style={{ marginTop: 2, marginBottom: 10 }}>
          {b.rows.map((row, r) => (
            <View key={r} style={r ? s.tr : s.row} wrap={false}>
              {row.map((cell, c) => (
                <Text
                  key={c}
                  style={{
                    ...(r ? {} : s.th),
                    flexGrow: c ? 1.6 : 1,
                    flexShrink: 1,
                    flexBasis: 0,
                    paddingRight: 10,
                  }}
                >
                  <Rich text={cell} theme={theme} />
                </Text>
              ))}
            </View>
          ))}
        </View>
      );
    if (b.kind === "title")
      return (
        <Text key={i} style={{ ...s.subtitle, fontSize: 16, marginBottom: 8 }}>
          {b.text}
        </Text>
      );
    if (b.kind === "heading")
      return (
        <Text
          key={i}
          style={{ ...s.subtitle, fontSize: 12.5, marginTop: 9, marginBottom: 4 }}
          minPresenceAhead={36}
        >
          {b.text}
        </Text>
      );
    if (b.kind === "item") return <Item key={i} text={b.text} theme={theme} />;
    return (
      <Text key={i} style={{ marginBottom: 7 }}>
        <Rich text={b.text} theme={theme} />
      </Text>
    );
  });
}
function Item({ text, theme }: { text: string; theme: PdfTheme }) {
  return (
    <View style={{ ...theme.s.row, marginBottom: 3 }} wrap={false}>
      <Text style={{ width: 12 }}>•</Text>
      <Text style={{ flexGrow: 1, flexShrink: 1, flexBasis: 0 }}>
        <Rich text={text} theme={theme} />
      </Text>
    </View>
  );
}
function Box({ ticked, theme }: { ticked: boolean; theme: PdfTheme }) {
  return (
    <View
      style={{
        width: 10,
        height: 10,
        marginTop: 1.5,
        marginRight: 8,
        borderWidth: 0.9,
        borderColor: theme.ink,
      }}
    >
      {ticked ? (
        <Svg viewBox="0 0 10 10" style={{ width: 8.2, height: 8.2 }}>
          <Path d="M1.6 5.2L4.2 7.9L8.6 2" stroke={theme.ink} strokeWidth={1.5} fill="none" />
        </Svg>
      ) : null}
    </View>
  );
}

/** Quote, general conditions, withdrawal form and signatures in one document. */
export async function renderAgreement(m: AgreementModel): Promise<Buffer> {
  const theme = pdfTheme(m.brand);
  const { s } = theme;
  const t = docTranslator(m.lang);
  const c = m.contract;
  const p = (k: string, v?: Record<string, string | number>) => t(`contract.${k}`, v);
  const date = (d: string) => formatDocDate(d, m.lang);
  const number = m.number ?? t("draft");
  const Section = ({ n, title, first }: { n: number; title: string; first?: boolean }) => (
    <View style={{ marginTop: first ? 0 : 22, marginBottom: 8 }} minPresenceAhead={110}>
      <Text style={{ ...s.subtitle, fontSize: 16 }}>{`${n}. ${title}`}</Text>
    </View>
  );
  const facts = (rows: [string, string | null | undefined][]) =>
    rows
      .filter((r): r is [string, string] => Boolean(r[1]))
      .map(([k, v]) => (
        <View key={k} style={{ ...s.tr, paddingVertical: 4 }} wrap={false}>
          <Text style={{ ...s.muted, width: 150 }}>{k}</Text>
          <Text style={{ color: theme.ink, flexGrow: 1, flexShrink: 1, flexBasis: 0 }}>{v}</Text>
        </View>
      ));
  const person = (x: ContractPerson) =>
    facts([
      [p("name"), x.name],
      [p("birth"), x.dateOfBirth ? date(x.dateOfBirth) : null],
      [p("address"), [...x.addressLines, x.country].filter(Boolean).join(", ")],
      [p("email"), x.email],
      [p("phone"), x.phone],
    ]);
  const heading = (text: string) => (
    <Text style={{ ...s.eyebrow, marginTop: 12, marginBottom: 3 }} minPresenceAhead={40}>
      {text}
    </Text>
  );
  const charged = c.vatBreakdown.filter((b) => b.rateBp > 0);
  const signatureOf = (role: PdfSignature["role"]) =>
    m.signed?.signatures.find((x) => x.role === role);
  const row = (cells: string[], widths: number[], head = false) => (
    <View style={head ? s.row : s.tr} wrap={false}>
      {cells.map((x, i) => (
        <Text
          key={i}
          style={{
            ...(head ? s.th : i === 0 ? { color: theme.ink } : {}),
            flexGrow: widths[i],
            flexShrink: 1,
            flexBasis: 0,
            paddingRight: i === cells.length - 1 ? 0 : 8,
            textAlign: i === cells.length - 1 ? "right" : "left",
          }}
        >
          {x}
        </Text>
      ))}
    </View>
  );
  const signer = (role: PdfSignature["role"], name: string) => {
    const g = signatureOf(role);
    return (
      <View
        key={role}
        style={{
          marginTop: 10,
          padding: 12,
          backgroundColor: theme.raised,
          borderWidth: 0.5,
          borderColor: theme.line,
          borderRadius: theme.radius,
        }}
        wrap={false}
      >
        <Text style={{ ...s.eyebrow, marginBottom: 3 }}>{p(`roles.${role}`)}</Text>
        {name ? <Text style={s.strong}>{name}</Text> : null}
        {g ? (
          <View style={{ ...s.between, marginTop: 4 }}>
            <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: 0, paddingRight: 12 }}>
              {[
                p("proof.typed", { name: g.typedName }),
                g.email,
                signedMoment(g.signedAt, m.lang),
                p(`proof.${role === "studex" ? "confirmed" : g.method}`),
                g.scanSha256 ? `SHA-256: ${g.scanSha256.replace(/(.{8})(?=.)/g, "$1 ")}` : null,
              ]
                .filter(Boolean)
                .map((x, i) => (
                  <Text key={i} style={s.small}>
                    {x}
                  </Text>
                ))}
            </View>
            {g.path ? (
              <Svg
                viewBox={`0 0 ${SIGNATURE_WIDTH} ${SIGNATURE_HEIGHT}`}
                style={{ width: 180, height: 60 }}
              >
                <Path
                  d={g.path}
                  stroke={theme.ink}
                  strokeWidth={3.5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  fill="none"
                />
              </Svg>
            ) : null}
          </View>
        ) : (
          <View style={{ ...s.row, marginTop: 30 }}>
            {[p("signature"), t("date")].map((x, i) => (
              <Text
                key={x}
                style={{
                  ...s.small,
                  flexGrow: i ? 1 : 2,
                  flexBasis: 0,
                  marginRight: i ? 0 : 20,
                  paddingTop: 3,
                  borderTopWidth: 0.75,
                  borderTopColor: theme.lineStrong,
                }}
              >
                {x}
              </Text>
            ))}
          </View>
        )}
      </View>
    );
  };
  return renderToBuffer(
    <Document
      title={`${p("title")} ${number}`}
      author={c.seller.tradeName ?? c.seller.name}
      language={m.lang}
    >
      <Page size="A4" style={s.page} wrap>
        <View style={s.body}>
          <PdfLogo theme={theme} />
          <View style={{ marginTop: 26, marginBottom: 18 }}>
            <Text style={s.eyebrow}>{p("title")}</Text>
            <Text style={{ ...s.title, marginTop: 4 }}>{number}</Text>
            <Text style={{ marginTop: 4 }}>
              {`${t("date")}: ${date(c.issueDate)} · ${t("validUntil")}: ${date(c.validUntil)}`}
            </Text>
          </View>
          {c.intro ? <Text style={{ marginBottom: 16 }}>{c.intro}</Text> : null}

          <Section n={1} title={p("sections.parties")} first />
          {heading(c.seller.tradeName ?? c.seller.name)}
          {facts([
            [p("legalName"), c.seller.legalName],
            [p("legalForm"), c.seller.legalForm],
            [p("address"), [...c.seller.addressLines, c.seller.country].filter(Boolean).join(", ")],
            [t("kvk"), c.seller.kvkNumber],
            [t("vatNumber"), c.seller.vatNumber ?? p("vatPending")],
            [p("email"), c.seller.email],
            [p("phone"), c.seller.phone],
          ])}
          {heading(p("roles.student"))}
          {person(c.student)}
          {c.guardian ? heading(p("roles.guardian")) : null}
          {c.guardian ? person(c.guardian) : null}

          <Section n={2} title={p("sections.service")} />
          {c.lines.map((l, i) => (
            <Text key={i} style={{ ...s.strong, marginBottom: 2 }}>
              {l.description}
            </Text>
          ))}
          {heading(p("includes"))}
          {listItems(c.includes).map((x, i) => (
            <Item key={i} text={x} theme={theme} />
          ))}
          {c.excludes ? heading(p("excludes")) : null}
          {listItems(c.excludes).map((x, i) => (
            <Item key={i} text={x} theme={theme} />
          ))}

          <Section n={3} title={p("sections.price")} />
          {row(
            [t("columns.description"), t("columns.quantity"), p("finalPrice")],
            [5, 1.2, 1.8],
            true,
          )}
          {c.lines.map((l, i) => (
            <View key={i}>
              {row([l.description, quantity(l.quantity), money(l.totalInclCents)], [5, 1.2, 1.8])}
            </View>
          ))}
          <View style={{ ...s.between, alignItems: "flex-end", marginTop: 10 }} wrap={false}>
            <View>
              <Text style={s.strong}>{p("totalFinal")}</Text>
              {charged.length ? (
                <Text style={{ ...s.small, ...s.muted }}>
                  {charged
                    .map((b) =>
                      p("vatInside", { amount: money(b.vatCents), rate: rateText(b.rateBp) }),
                    )
                    .join(" · ")}
                </Text>
              ) : null}
            </View>
            <Text style={{ ...theme.title, color: theme.ink, fontSize: 20, lineHeight: 1.1 }}>
              {money(c.totalInclCents)}
            </Text>
          </View>
          {c.legalNotes.map((n, i) => (
            <Text key={i} style={{ marginTop: 6 }}>
              {n}
            </Text>
          ))}
          <View wrap={c.payments.length > 12}>
            {heading(p("schedule"))}
            {row([p("payment"), p("moment"), t("columns.amount")], [2.6, 3.6, 1.8], true)}
            {c.payments.map((x, i) => (
              <View key={i}>{row([x.label, x.when, money(x.amountCents)], [2.6, 3.6, 1.8])}</View>
            ))}
          </View>
          {c.notes ? <Text style={{ marginTop: 12 }}>{c.notes}</Text> : null}

          <View break>
            <Section n={4} title={p("sections.terms")} first />
            <Text style={{ ...s.muted, marginBottom: 12 }}>
              {p("termsVersion", { version: c.terms.version, date: date(c.terms.date) })}
            </Text>
          </View>
          <Terms text={c.terms.body} theme={theme} />

          <View break>
            <Section n={5} title={p("sections.withdrawal")} first />
          </View>
          <Terms text={c.terms.withdrawalForm} theme={theme} />

          <View break>
            <Section n={6} title={p("sections.signatures")} first />
          </View>
          {clientsOf(c).map((x) => {
            const g = signatureOf(x.role);
            return (
              <View key={x.role} style={{ marginBottom: 8 }} wrap={false}>
                {heading(`${p(`roles.${x.role}`)}: ${x.name}`)}
                {(g?.statements ?? statementTexts(x.role, m.lang)).map((b) => (
                  <View key={b.key} style={{ ...s.row, marginTop: 5 }}>
                    <Box ticked={accepted(g?.statements, b.key)} theme={theme} />
                    <Text style={{ flexGrow: 1, flexShrink: 1, flexBasis: 0 }}>{b.text}</Text>
                  </View>
                ))}
              </View>
            );
          })}
          {clientsOf(c).map((x) => signer(x.role, x.name))}
          {signer("studex", signatureOf("studex")?.name ?? "")}
          {m.signed ? (
            <Text style={{ ...s.small, marginTop: 12 }}>
              {p("proof.document", {
                hash: m.signed.documentSha256.replace(/(.{8})(?=.)/g, "$1 "),
              })}
            </Text>
          ) : null}
        </View>
        <View style={{ ...s.footer, ...s.between }} fixed>
          <Text>{`${c.seller.tradeName ?? c.seller.name} · ${t("types.quote")} ${number}`}</Text>
          <Text
            render={({ pageNumber, totalPages }) =>
              t("page", { page: pageNumber, pages: totalPages })
            }
          />
        </View>
      </Page>
    </Document>,
  );
}
