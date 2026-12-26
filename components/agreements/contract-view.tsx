import type { ContractPerson, ContractSnapshot } from "@/db/schema";
import { Details } from "@/components/ui/details";
import { listItems } from "@/lib/agreements/text";
import { type DocLanguage, docTranslator, formatDocDate } from "@/lib/i18n/documents";
import { docMoney, docQuantity, rateText } from "@/lib/invoices/show";
import { TermsText } from "./terms-text";

const H = ({ children }: { children: React.ReactNode }) => (
  <h2 className="mb-4 type-subtitle text-navy-ink">{children}</h2>
);
const List = ({ text }: { text: string }) => (
  <ul className="grid list-disc gap-1.5 pl-5">
    {listItems(text).map((x, i) => (
      <li key={i}>{x}</li>
    ))}
  </ul>
);

/** The whole contract on screen, in the order of the PDF. */
export function ContractView({
  contract: c,
  lang,
}: {
  contract: ContractSnapshot;
  lang: DocLanguage;
}) {
  const t = docTranslator(lang);
  const k = (key: string, v?: Record<string, string>) => t(`contract.${key}`, v);
  const lines = (rows: (string | undefined)[]) => rows.filter(Boolean).join(", ");
  const person = (p: ContractPerson) => (
    <Details
      items={[
        [k("name"), p.name],
        [k("birth"), p.dateOfBirth && formatDocDate(p.dateOfBirth, lang)],
        [k("address"), lines([...p.addressLines, p.country])],
        [k("email"), p.email],
        [k("phone"), p.phone],
      ]}
    />
  );
  const h3 = "mb-3 font-semibold text-navy-ink";
  return (
    <div className="grid gap-12">
      <section>
        <H>{k("sections.parties")}</H>
        <div className="grid gap-8">
          <div>
            <h3 className={h3}>{c.seller.tradeName ?? c.seller.name}</h3>
            <Details
              items={[
                [k("legalName"), c.seller.legalName],
                [k("legalForm"), c.seller.legalForm],
                [k("address"), lines([...c.seller.addressLines, c.seller.country])],
                [t("kvk"), c.seller.kvkNumber],
                [t("vatNumber"), c.seller.vatNumber || k("vatPending")],
                [k("email"), c.seller.email],
                [k("phone"), c.seller.phone],
              ]}
            />
          </div>
          <div>
            <h3 className={h3}>{k("roles.student")}</h3>
            {person(c.student)}
          </div>
          {c.guardian ? (
            <div>
              <h3 className={h3}>{k("roles.guardian")}</h3>
              {person(c.guardian)}
            </div>
          ) : null}
        </div>
      </section>
      <section>
        <H>{k("sections.service")}</H>
        {c.intro ? <p className="mb-5 whitespace-pre-line">{c.intro}</p> : null}
        <div className="grid gap-6 sm:grid-cols-2">
          <div>
            <h3 className={h3}>{k("includes")}</h3>
            <List text={c.includes} />
          </div>
          {c.excludes ? (
            <div>
              <h3 className={h3}>{k("excludes")}</h3>
              <List text={c.excludes} />
            </div>
          ) : null}
        </div>
        {c.notes ? <p className="mt-5 whitespace-pre-line">{c.notes}</p> : null}
      </section>
      <section>
        <H>{k("sections.price")}</H>
        <dl className="border-t border-line-strong">
          {c.lines.map((l, i) => (
            <div key={i} className="flex justify-between gap-6 border-b border-line py-3">
              <dt className="whitespace-pre-line">
                {l.quantity === 1 ? "" : `${docQuantity(l.quantity)} × `}
                {l.description}
              </dt>
              <dd className="num text-navy-ink">{docMoney(l.totalInclCents)}</dd>
            </div>
          ))}
          <div className="flex items-baseline justify-between gap-6 border-b border-line-strong py-3">
            <dt className="font-semibold text-navy-ink">{k("totalFinal")}</dt>
            <dd className="num text-lg font-semibold text-navy-ink">
              {docMoney(c.totalInclCents)}
            </dd>
          </div>
        </dl>
        <div className="mt-2 text-sm">
          {c.vatBreakdown
            .filter((b) => b.rateBp > 0)
            .map((b) => (
              <p key={`${b.vatCode}${b.rateBp}`}>
                {k("vatInside", {
                  amount: docMoney(b.vatCents),
                  rate: rateText(b.rateBp),
                })}
              </p>
            ))}
          {c.legalNotes.map((n) => (
            <p key={n}>{n}</p>
          ))}
        </div>
        <h3 className={`${h3} mt-8`}>{k("schedule")}</h3>
        <dl className="border-t border-line">
          {c.payments.map((p, i) => (
            <div key={i} className="flex justify-between gap-6 border-b border-line py-3">
              <dt>
                <span className="font-medium text-navy-ink">{p.label}</span>
                <span className="block text-sm">{p.when}</span>
              </dt>
              <dd className="num text-navy-ink">{docMoney(p.amountCents)}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section>
        <H>{k("sections.terms")}</H>
        <p className="mb-4 text-sm">
          {k("termsVersion", {
            version: String(c.terms.version),
            date: formatDocDate(c.terms.date, lang),
          })}
        </p>
        <TermsText text={c.terms.body} />
      </section>
      <section>
        <H>{k("sections.withdrawal")}</H>
        <TermsText text={c.terms.withdrawalForm} />
      </section>
    </div>
  );
}
