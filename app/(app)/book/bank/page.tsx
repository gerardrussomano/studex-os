import Link from "next/link";
import { EmptyState } from "@/components/brand/empty-state";
import { PageHeader } from "@/components/brand/page-header";
import { ImportStatement } from "@/components/book/import-statement";
import { ActionButton } from "@/components/forms/action-button";
import type { FieldDef } from "@/components/forms/entity-form";
import { FormDialog } from "@/components/forms/form-dialog";
import { Card, CardTitle } from "@/components/ui/card";
import { Pagination, ParamChips, ParamSearch, ParamSelect } from "@/components/ui/param-controls";
import { StatusBadge } from "@/components/ui/status";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import type { bankAccounts } from "@/db/schema";
import { requireUser } from "@/lib/auth/session";
import { BANK_FORMATS, type GenericMapping, MAPPING_FIELDS } from "@/lib/bank/constants";
import {
  countTransactions,
  linkedTo,
  listAccounts,
  listBatches,
  listTransactions,
  suggestionsFor,
} from "@/lib/bank/service";
import { surePairs } from "@/lib/bank/pairs";
import { formatDateShort, formatMoney } from "@/lib/format";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { enumOptions, pageParam, type Params, readParams } from "@/lib/ui/options";
import { isUuid } from "@/lib/utils";
import { matchAction, matchSureAction, saveAccountAction, undoImportAction } from "../actions";
import { BookTabs } from "../book-tabs";

export const generateMetadata = pageTitle("book.tabs.bank");
const PAGE = 50;
const STATES = ["open", "matched", "ignored", "all"] as const;

export default async function BankPage({ searchParams }: { searchParams: Promise<Params> }) {
  await requireUser();
  const p = await readParams(searchParams);
  const [{ t, locale }, accounts] = await Promise.all([i18n(), listAccounts()]);
  const state = STATES.find((s) => s === p.state) ?? "open";
  const filters = {
    state,
    q: p.q,
    accountId: isUuid(p.account ?? "") ? p.account : undefined,
  };
  const total = await countTransactions(filters);
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const page = Math.min(pageParam(p.page), pages);
  const rows = await listTransactions(filters, { page, size: PAGE });
  const [batches, suggestions, links] = await Promise.all([
    listBatches(),
    suggestionsFor(rows.filter((r) => r.matchStatus === "unmatched")),
    linkedTo(rows.map((r) => r.id)),
  ]);
  const anySure = surePairs(suggestions).length > 0;
  const f = (k: string) => t(`bank.fields.${k}`);
  const account = (a?: typeof bankAccounts.$inferSelect) => {
    const m = (a?.genericMapping ?? {}) as GenericMapping;
    return (
      <FormDialog
        trigger={a ? t("common.edit") : t("bank.newAccount")}
        triggerVariant={a ? "quiet" : "ghost"}
        title={t(a ? "bank.editAccount" : "bank.newAccount")}
        action={saveAccountAction}
        hidden={{ id: a?.id }}
        resetOnSuccess={!a}
        defaults={{
          name: a?.name ?? "",
          iban: a?.iban ?? "",
          bank: a?.bank ?? "ing",
          active: a?.active ?? true,
          ...Object.fromEntries(MAPPING_FIELDS.map((k) => [`map_${k}`, m[k] ?? ""])),
        }}
        sections={[
          {
            fields: [
              { name: "name", label: f("name") },
              { name: "iban", label: "IBAN" },
              {
                name: "bank",
                label: f("bank"),
                type: "select",
                options: enumOptions(t, "bank.formats", BANK_FORMATS),
                help: f("bankHelp"),
              },
              { name: "active", label: f("active"), type: "checkbox" },
              ...MAPPING_FIELDS.map((k): FieldDef => ({
                name: `map_${k}`,
                label: t(`bank.mapping.${k}`),
                optional: k !== "date",
                showIf: { name: "bank", in: ["generic"] },
              })),
            ],
          },
        ]}
      />
    );
  };
  const active = accounts.filter((a) => a.active);
  return (
    <>
      <PageHeader title={t("nav.book")} />
      <BookTabs current="/book/bank" />
      <div className="mb-10 grid items-start gap-6 lg:grid-cols-2">
        {active.length ? (
          <ImportStatement
            accounts={active.map((a) => ({
              value: a.id,
              label: `${a.name} · ${a.iban.slice(-4)}`,
            }))}
          />
        ) : null}
        <Card>
          <CardTitle>{t("bank.accounts")}</CardTitle>
          {accounts.length ? (
            <ul className="mt-3 mb-4 border-t border-line">
              {accounts.map((a) => (
                <li key={a.id} className="flex items-center gap-3 border-b border-line py-2">
                  <span className="min-w-0 flex-1">
                    <span className="font-medium text-navy-ink">{a.name}</span>
                    <span className="num block text-sm break-all">
                      {a.iban} · {t(`bank.formats.${a.bank}`)}
                      {a.active ? "" : ` · ${t("common.inactive")}`}
                    </span>
                  </span>
                  {account(a)}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 mb-4 text-[0.95rem] text-text">{t("bank.noAccounts")}</p>
          )}
          {account()}
        </Card>
        {batches.length ? (
          <Card className="lg:col-span-2">
            <CardTitle>{t("bank.imports")}</CardTitle>
            <ul className="mt-3 border-t border-line">
              {batches.map((b) => (
                <li
                  key={b.id}
                  className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-2"
                >
                  <span className="text-[0.95rem]">
                    <span className="font-medium text-navy-ink">
                      {b.account} · {formatDateShort(b.importedAt, locale)}
                    </span>
                    <span className="block text-sm">
                      {t("bank.batch", { count: b.rowCount, linked: b.linked })}{" "}
                      {b.from
                        ? t("bank.previewDates", {
                            from: formatDateShort(b.from, locale),
                            to: formatDateShort(b.to, locale),
                          })
                        : ""}
                    </span>
                  </span>
                  {b.linked ? null : (
                    <ActionButton
                      action={undoImportAction}
                      input={{ id: b.id }}
                      variant="quiet"
                      confirm={t("bank.undoImportConfirm", { count: b.rowCount })}
                    >
                      {t("bank.undoImport")}
                    </ActionButton>
                  )}
                </li>
              ))}
            </ul>
          </Card>
        ) : null}
      </div>
      <div className="mb-6 grid gap-4">
        <ParamChips
          name="state"
          label={t("bank.show")}
          value={state}
          options={STATES.map((s) => ({ value: s, label: t(`bank.filters.${s}`) }))}
        />
        <div className="flex flex-wrap items-center gap-3">
          <ParamSearch value={p.q ?? ""} label={t("bank.search")} />
          {accounts.length > 1 ? (
            <ParamSelect
              name="account"
              label={t("bank.account")}
              value={filters.accountId ?? ""}
              emptyLabel={t("bank.allAccounts")}
              options={accounts.map((a) => ({ value: a.id, label: a.name }))}
            />
          ) : null}
          {anySure ? (
            <ActionButton
              action={matchSureAction}
              input={{}}
              confirm={t("bank.linkSureConfirm")}
              confirmTitle={t("bank.linkSure")}
            >
              {t("bank.linkSure")}
            </ActionButton>
          ) : null}
        </div>
      </div>
      {rows.length ? (
        <>
          <Table>
            <THead>
              <Tr>
                <Th>{t("common.date")}</Th>
                <Th>{t("bank.transaction")}</Th>
                <Th numeric>{t("common.amount")}</Th>
                <Th className="hidden md:table-cell">{t("bank.link")}</Th>
              </Tr>
            </THead>
            <TBody>
              {rows.map((r) => {
                const best = suggestions.get(r.id)?.[0];
                const link = links.get(r.id);
                const name = r.counterpartyName ?? r.description ?? t("bank.noName");
                const settle = link ? (
                  <Link href={link.href} className="text-navy-ink underline underline-offset-4">
                    {link.label}
                  </Link>
                ) : r.matchStatus === "ignored" ? (
                  <StatusBadge tone="neutral" label={t("bank.states.ignored")} />
                ) : best ? (
                  <span className="flex flex-wrap items-center gap-2">
                    <span>{best.label}</span>
                    <ActionButton
                      action={matchAction}
                      input={{ id: r.id, target: `${best.kind}:${best.id}` }}
                      aria-label={t("bank.linkTo", { name, target: best.label })}
                    >
                      {t("bank.linkButton")}
                    </ActionButton>
                  </span>
                ) : (
                  <Link
                    href={`/book/bank/${r.id}`}
                    className="text-navy-ink underline underline-offset-4"
                  >
                    {t("bank.resolve")}
                  </Link>
                );
                return (
                  <Tr key={r.id}>
                    <Td className="num whitespace-nowrap">
                      {formatDateShort(r.bookingDate, locale)}
                    </Td>
                    <Td>
                      <Link
                        href={`/book/bank/${r.id}`}
                        className="font-medium text-navy-ink underline-offset-4 hover:underline"
                      >
                        {name}
                      </Link>
                      {r.counterpartyName && r.description ? (
                        <span className="block text-sm break-words">
                          {r.description.slice(0, 140)}
                        </span>
                      ) : null}
                      <span className="mt-1 block md:hidden">{settle}</span>
                    </Td>
                    <Td numeric className="font-medium text-navy-ink">
                      {r.amountCents > 0 ? "+" : ""}
                      {formatMoney(r.amountCents)}
                    </Td>
                    <Td className="hidden md:table-cell">{settle}</Td>
                  </Tr>
                );
              })}
            </TBody>
          </Table>
          <Pagination page={page} pages={pages} />
        </>
      ) : (
        <EmptyState
          title={t(state === "open" && !p.q ? "bank.allDone" : "common.noResults")}
          body={t(accounts.length ? "bank.allDoneBody" : "bank.noAccounts")}
        />
      )}
    </>
  );
}
