import "server-only";
import path from "node:path";
import { Font, Image, Path, Rect, StyleSheet, Svg, Text, View } from "@react-pdf/renderer";
import { brandAssets } from "@/lib/brand/assets.generated";
import { brandThemes } from "@/lib/brand/tokens.generated";

export type PdfBrand = keyof typeof brandThemes;

/** The fonts of both brands, from the @fontsource packages (traced into the deployment in next.config.ts). */
const FONTS: [family: string, pkg: string, weights: number[]][] = [
  ["Newsreader", "newsreader", [400, 500]],
  ["Hanken Grotesk", "hanken-grotesk", [400, 600]],
  ["Familjen Grotesk", "familjen-grotesk", [400, 600]],
  ["IBM Plex Mono", "ibm-plex-mono", [400]],
];
let registered = false;
export function registerFonts() {
  if (registered) return;
  registered = true;
  for (const [family, pkg, weights] of FONTS)
    // Names like "Łukasz" need the extended subset, which is a separate file and so a fallback family.
    for (const subset of ["latin", "latin-ext"])
      Font.register({
        family: subset === "latin" ? family : `${family} Ext`,
        fonts: weights.map((fontWeight) => ({
          src: path.join(
            process.cwd(),
            `node_modules/@fontsource/${pkg}/files/${pkg}-${subset}-${fontWeight}-normal.woff`,
          ),
          fontWeight,
        })),
      });
  Font.registerHyphenationCallback((word) =>
    // Words stay whole, except what is too long for any line (web addresses).
    word.length > 28 ? (word.match(/.{1,14}/gu) ?? [word]) : [word],
  );
}
const stack = (family: string) => [family, `${family} Ext`];

/** Blends an rgba() token over the page colour: PDF hairlines are drawn opaque. */
function solid(color: string, ground: string): string {
  const m = /^rgba\((\d+), (\d+), (\d+), ([\d.]+)\)$/.exec(color);
  if (!m) return color;
  const g = [1, 3, 5].map((i) => parseInt(ground.slice(i, i + 2), 16));
  const a = Number(m[4]);
  return `#${g
    .map((c, i) =>
      Math.round(Number(m[i + 1]) * a + c * (1 - a))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

function build(brand: PdfBrand) {
  if (brand === "studex") {
    const c = brandThemes.studex.colors;
    return {
      ground: c.paper,
      ink: c["navy-ink"],
      text: c.text,
      // Small `muted` on paper is below AA, so secondary text uses `text`.
      muted: c.text,
      accent: c["sky-ink"],
      line: solid(c.line, c.paper),
      lineStrong: solid(c["line-strong"], c.paper),
      raised: c.white,
      title: { fontFamily: stack("Newsreader"), fontWeight: 400 as const },
      sans: stack("Hanken Grotesk"),
      eyebrow: {
        fontFamily: stack("Hanken Grotesk"),
        fontWeight: 600 as const,
        fontSize: 7,
        letterSpacing: 1,
        textTransform: "uppercase" as const,
      },
      radius: 5,
    };
  }
  const c = brandThemes.faro.colors;
  return {
    ground: c.surface,
    ink: c.text,
    text: c.text,
    muted: c["text-muted"],
    accent: c["text-muted"],
    line: c.line,
    lineStrong: c["line-strong"],
    raised: c["surface-raised"],
    title: { fontFamily: stack("Familjen Grotesk"), fontWeight: 600 as const },
    sans: stack("Familjen Grotesk"),
    eyebrow: {
      fontFamily: stack("IBM Plex Mono"),
      fontWeight: 400 as const,
      fontSize: 7.5,
      letterSpacing: 0,
      textTransform: "none" as const,
    },
    radius: 0,
  };
}
export type PdfTheme = ReturnType<typeof pdfTheme>;

export function pdfTheme(brand: PdfBrand) {
  registerFonts();
  const t = build(brand);
  return {
    ...t,
    brand,
    s: StyleSheet.create({
      page: {
        backgroundColor: t.ground,
        color: t.text,
        fontFamily: t.sans,
        fontSize: 9,
        paddingTop: 44,
        paddingBottom: 72,
        paddingHorizontal: 48,
      },
      /**
       * Wraps everything but the footer. Not on the page itself: the renderer drops
       * page numbers (dynamic text) that inherit a relative line height.
       */
      body: { fontSize: 9, lineHeight: 1.45 },
      row: { flexDirection: "row" },
      between: { flexDirection: "row", justifyContent: "space-between" },
      eyebrow: { ...t.eyebrow, color: t.accent },
      title: { ...t.title, color: t.ink, fontSize: 26, lineHeight: 1.15 },
      subtitle: { ...t.title, color: t.ink, fontSize: 14, lineHeight: 1.2 },
      strong: { color: t.ink, fontWeight: 600 },
      muted: { color: t.muted },
      small: { fontSize: 8, lineHeight: 1.45 },
      th: {
        ...t.eyebrow,
        color: t.muted,
        paddingBottom: 6,
        borderBottomWidth: 0.75,
        borderBottomColor: t.lineStrong,
      },
      tr: {
        flexDirection: "row",
        paddingVertical: 6,
        borderBottomWidth: 0.5,
        borderBottomColor: t.line,
      },
      footer: {
        position: "absolute",
        left: 48,
        right: 48,
        bottom: 28,
        paddingTop: 8,
        borderTopWidth: 0.5,
        borderTopColor: t.line,
        fontSize: 7.5,
        color: t.muted,
      },
    }),
  };
}

/** The logo file, or a drawing while brand/<name>/logos has none (see README). */
export function PdfLogo({ theme }: { theme: PdfTheme }) {
  if (theme.brand === "faro") {
    const c = brandThemes.faro.colors;
    return (
      <View style={{ flexDirection: "row", alignItems: "flex-end" }}>
        <Text
          style={{
            ...theme.title,
            fontSize: 20,
            color: theme.ink,
            letterSpacing: -0.6,
            lineHeight: 1,
          }}
        >
          faro
        </Text>
        <Svg viewBox="0 0 10 10" style={{ width: 8, height: 8, marginBottom: 14, marginLeft: -4 }}>
          <Path d="M1 9C2 4 5 1 9 1C9 5 6 8 1 9Z" fill={c.beam} />
        </Svg>
      </View>
    );
  }
  if (brandAssets.studex["studex-logo.png"])
    return (
      // eslint-disable-next-line jsx-a11y/alt-text -- a PDF image has no alt
      <Image
        src={path.join(process.cwd(), "public/brand/studex/studex-logo.png")}
        style={{ width: 112, height: 33.8 }}
      />
    );
  const c = brandThemes.studex.colors;
  return (
    <View style={{ flexDirection: "row", alignItems: "center" }}>
      <Svg viewBox="0 0 64 64" style={{ width: 26, height: 26, marginRight: 8 }}>
        <Rect width="64" height="64" rx="14" ry="14" fill={c.navy} />
        <Path d="M24 16h24v24h-6V26.2L20.2 48 16 43.8 37.8 22H24z" fill={c.sky} />
      </Svg>
      <View>
        <Text style={{ fontWeight: 600, fontSize: 15, color: c.navy, lineHeight: 1 }}>studex</Text>
        <Text
          style={{
            fontSize: 5.5,
            letterSpacing: 0.7,
            color: c["sky-ink"],
            textTransform: "uppercase",
            lineHeight: 1,
            marginTop: 3,
          }}
        >
          academic consulting
        </Text>
      </View>
    </View>
  );
}

/** Pasted text without the invisible signs of a word processor, and with plain hyphens. */
export const printable = (text: string) =>
  text
    .normalize("NFC")
    .replace(/[\u2010\u2011]/g, "-")
    .replace(/[\u00ad\u200b-\u200f\u2060\ufeff]/g, "");
/** Characters of a text that none of the brand's fonts can print. */
export async function unprintable(brand: PdfBrand, text: string): Promise<string[]> {
  registerFonts();
  const { sans, title } = build(brand);
  const has = await Promise.all(
    [sans, title.fontFamily].map(async (families) => {
      const fonts = await Promise.all(
        families.map(async (fontFamily) => {
          const wanted = { fontFamily, fontWeight: 400 };
          await Font.load(wanted);
          return Font.getFont(wanted)?.data as
            { hasGlyphForCodePoint(code: number): boolean } | undefined;
        }),
      );
      return (code: number) => fonts.some((f) => f?.hasGlyphForCodePoint(code));
    }),
  );
  return [...new Set(text)].filter((c) => !/\s/.test(c) && !has.every((h) => h(c.codePointAt(0)!)));
}
