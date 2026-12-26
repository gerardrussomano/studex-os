import type { ContractSnapshot, SignedStatement } from "@/db/schema";
import { docTranslator, type DocLanguage, formatDocDate } from "@/lib/i18n/documents";
import { amsterdamParts } from "@/lib/dates";
import type { SchedulePart } from "./schedule";

export type ClientRole = "student" | "guardian";
/** The boxes each person gets. They are never ticked beforehand. */
export const STATEMENTS: Record<ClientRole, { key: string; required: boolean }[]> = {
  student: [
    { key: "terms", required: true },
    { key: "early", required: false },
  ],
  guardian: [
    { key: "terms", required: true },
    { key: "guardian", required: true },
    { key: "early", required: false },
  ],
};
export const statementTexts = (role: ClientRole, lang: DocLanguage) => {
  const t = docTranslator(lang);
  return STATEMENTS[role].map((s) => ({ ...s, text: t(`contract.statements.${s.key}`) }));
};
export const accepted = (list: SignedStatement[] | null | undefined, key: string) =>
  Boolean(list?.some((s) => s.key === key && s.accepted));

/** When a payment falls due, in words. */
export function paymentMoment(
  p: Pick<SchedulePart, "trigger" | "dueDate" | "milestone">,
  lang: DocLanguage,
): string {
  if (p.trigger === "date") return formatDocDate(p.dueDate!, lang);
  if (p.trigger === "other") return p.milestone!;
  return docTranslator(lang)(`contract.when.${p.trigger}`);
}
/** "5 de marzo de 2027, 14:32 (Europe/Amsterdam)" */
export const signedMoment = (at: Date, lang: DocLanguage) =>
  `${formatDocDate(at, lang)}, ${amsterdamParts(at).time} (Europe/Amsterdam)`;

/** "NL" as customers read it: "Países Bajos". */
export function countryName(code: string | null | undefined, lang: DocLanguage) {
  if (!code || !/^[a-z]{2}$/i.test(code)) return code ?? undefined;
  try {
    return new Intl.DisplayNames([lang], { type: "region" }).of(code.toUpperCase());
  } catch {
    return code;
  }
}
/** The people of a contract who aren't Studex. */
export const clientsOf = (
  c: ContractSnapshot,
): { role: ClientRole; name: string; email: string }[] => [
  { role: "student", name: c.student.name, email: c.student.email },
  ...(c.guardian
    ? [{ role: "guardian" as const, name: c.guardian.name, email: c.guardian.email }]
    : []),
];
