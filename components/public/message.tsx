import { headers } from "next/headers";
import { docTranslator, type DocLanguage } from "@/lib/i18n/documents";
import { PublicFrame } from "./frame";

const LANGUAGES: DocLanguage[] = ["es", "ca", "en", "nl"];

/** One sentence for a visitor whose document we can't show, in the browser's language. */
export async function PublicMessage({ message }: { message: "quotePage.gone" | "errors.busy" }) {
  const wanted = ((await headers()).get("accept-language") ?? "")
    .split(",")
    .map((x) => x.trim().slice(0, 2).toLowerCase());
  const lang = wanted.flatMap((w) => LANGUAGES.filter((l) => l === w))[0] ?? "es";
  return (
    <PublicFrame lang={lang}>
      <h1 className="type-title text-navy-ink">{docTranslator(lang)(message)}</h1>
    </PublicFrame>
  );
}
