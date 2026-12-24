import { headers } from "next/headers";
import { PublicFrame } from "@/components/public/frame";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { listAssistants } from "@/lib/assistants/service";
import { getCurrentUser } from "@/lib/auth/session";
import { getCompany } from "@/lib/company";
import type { UiLocale } from "@/lib/format";
import { connection } from "@/lib/google/connection";
import { translatorFor } from "@/lib/i18n/translator";
import { officeProcessors } from "@/lib/office/service";

/** The companies that process personal data for us (GDPR art. 28). */
const PROCESSORS = [
  ["vercel", "Vercel"],
  ["neon", "Neon"],
  ["resend", "Resend"],
  ["anthropic", "Anthropic"],
  ["mollie", "Mollie"],
] as const;
/** Only listed while such an assistant has access. */
const ASSISTANTS = [
  ["claude", "Anthropic (Claude)"],
  ["muse", "Meta (Muse)"],
] as const;
const LANGUAGES: UiLocale[] = ["es", "ca", "en"];

async function language(): Promise<UiLocale> {
  const user = await getCurrentUser();
  if (user) return user.locale;
  const wanted = ((await headers()).get("accept-language") ?? "")
    .split(",")
    .map((x) => x.trim().slice(0, 2).toLowerCase());
  return wanted.flatMap((w) => LANGUAGES.filter((l) => l === w))[0] ?? "es";
}
export const generateMetadata = async () => ({
  title: translatorFor(await language())("subprocessors.title"),
});

export default async function SubprocessorsPage() {
  const [lang, company, helpers, office, calendar] = await Promise.all([
    language(),
    getCompany(),
    listAssistants(),
    officeProcessors(),
    connection(),
  ]);
  const t = translatorFor(lang);
  const rows = [
    // While Neon passes on what we write to Claude, its line says so.
    ...PROCESSORS.map(([key, name]) =>
      key === "neon" && office.viaNeon ? (["neonClaude", name] as const) : ([key, name] as const),
    ),
    // Only while the shared calendar is connected.
    ...(calendar ? ([["google", "Google"]] as const) : []),
    ...ASSISTANTS.filter(
      ([kind]) =>
        (kind === "claude" && office.claude) ||
        helpers.some((a) => a.kind === kind && (a.connected || a.keyExpiresAt)),
    ),
  ];
  return (
    <PublicFrame brand="studex" lang={lang}>
      <h1 className="type-title text-navy-ink">{t("subprocessors.title")}</h1>
      <p className="mt-3 mb-8 max-w-[40em]">{t("subprocessors.intro")}</p>
      <Table>
        <THead>
          <Tr>
            <Th>{t("subprocessors.company")}</Th>
            <Th>{t("subprocessors.purpose")}</Th>
            <Th>{t("subprocessors.data")}</Th>
          </Tr>
        </THead>
        <TBody>
          {rows.map(([key, name]) => (
            <Tr key={key}>
              <Td className="font-medium text-navy-ink">{name}</Td>
              <Td>{t(`subprocessors.list.${key}.purpose`)}</Td>
              <Td>{t(`subprocessors.list.${key}.data`)}</Td>
            </Tr>
          ))}
        </TBody>
      </Table>
      {company?.email ? (
        <p className="mt-8">
          {t("subprocessors.contact")}{" "}
          <a
            href={`mailto:${company.email}`}
            className="text-navy-ink underline underline-offset-4"
          >
            {company.email}
          </a>
        </p>
      ) : null}
    </PublicFrame>
  );
}
