import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import tokens from "@/brand/studex/tokens.json";
import { requireUser } from "@/lib/auth/session";
import { formatDateLong, formatDateShort, formatMoney } from "@/lib/format";
import { PageHeader } from "@/components/brand/page-header";
import { Eyebrow } from "@/components/brand/eyebrow";
import { ArrowLink } from "@/components/brand/arrow-link";
import { ArrowIcon } from "@/components/brand/arrow-icon";
import { StatNumber } from "@/components/brand/stat-number";
import { DeadlineCard } from "@/components/brand/deadline-card";
import { EmptyState } from "@/components/brand/empty-state";
import { StudexLogo, StudexMark } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Notice, StatusBadge } from "@/components/ui/status";
import { Table, TBody, THead, Td, Th, Tr } from "@/components/ui/table";
import { DesignInteractive } from "./design-interactive";

export const metadata: Metadata = { title: "Design", robots: { index: false } };

function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="border-t border-line-strong pt-6 pb-12">
      <h2 id={id} className="mb-6 type-subtitle text-navy-ink">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** Hidden page (not in the nav): every token, type style and core component. */
export default async function DesignPage() {
  await requireUser();
  const t = await getTranslations("design");
  const ts = await getTranslations("status");
  const td = await getTranslations("dashboard");
  const colors = tokens.color.tokens;
  const aliases = tokens.color.aliases.tokens;
  const darkGround = new Set(["on-dark", "on-dark-muted", "line-dark"]);

  return (
    <div className="pb-16">
      <PageHeader eyebrow={t("eyebrow")} title={t("title")} lead={t("intro")} />

      <Section id="colour" title="Colour">
        <ul className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3 lg:grid-cols-4">
          {colors.map((c) => (
            <li key={c.name} className="min-w-0">
              <div
                className={`h-16 rounded-md border border-line ${darkGround.has(c.name) ? "bg-navy-900 p-2" : ""}`}
              >
                <div className="h-full rounded-sm" style={{ background: `var(--${c.name})` }} />
              </div>
              <p className="mt-2 text-sm font-semibold text-navy-ink">--{c.name}</p>
              <p className="num text-xs break-all text-text">{c.value}</p>
            </li>
          ))}
        </ul>
        <h3 className="mt-10 mb-3 type-subtitle text-[1.25rem] text-navy-ink">Calendar layers</h3>
        <ul className="flex flex-wrap gap-x-6 gap-y-2">
          {aliases.map((a) => (
            <li key={a.name} className="flex items-center gap-2 text-sm text-text">
              <span
                aria-hidden="true"
                className="size-2.5 rounded-full"
                style={{ background: `var(--${a.name})` }}
              />
              {a.name} → {a.ref}
            </li>
          ))}
        </ul>
      </Section>

      <Section id="type" title="Type">
        <div className="border-t border-line">
          {tokens.type.groups.flatMap((g) =>
            g.styles.map((s) => (
              <div
                key={s.name}
                className="grid gap-2 border-b border-line py-5 md:grid-cols-[12rem_minmax(0,1fr)]"
              >
                <div>
                  <p className="text-sm font-semibold text-navy-ink">{s.name}</p>
                  <p className="num text-xs text-text">
                    {g.family} · {s.fontSize} / {s.lineHeight} / {s.fontWeight}
                  </p>
                </div>
                <p className={`type-${s.name} min-w-0 text-navy-ink`}>
                  {/* wording rule: visible text says "Países Bajos", never "Holanda" */}
                  {s.sample.replace(/en Holanda/g, "en los Países Bajos")}
                </p>
              </div>
            )),
          )}
        </div>
      </Section>

      <Section id="radius" title="Radius, shadows, motion">
        <div className="flex flex-wrap gap-6">
          {tokens.radius.tokens.map((r) => (
            <div key={r.name} className="text-center">
              <div
                className="size-20 border border-line-strong bg-white"
                style={{ borderRadius: `var(--${r.name})` }}
              />
              <p className="mt-2 text-sm text-navy-ink">--{r.name}</p>
              <p className="num text-xs text-text">{r.value}</p>
            </div>
          ))}
          {tokens.shadow.tokens.map((s) => (
            <div key={s.name} className="text-center">
              <div
                className="size-20 rounded-lg bg-white"
                style={{ boxShadow: `var(--${s.name})` }}
              />
              <p className="mt-2 text-sm text-navy-ink">--{s.name}</p>
            </div>
          ))}
        </div>
        <p className="mt-6 text-sm text-text">
          Easing: cubic-bezier(.2, .7, .2, 1) · 200–500ms · off under prefers-reduced-motion.
        </p>
      </Section>

      <Section id="logo" title="Logo and icons">
        <div className="flex flex-wrap items-center gap-8">
          <StudexLogo variant="navy" />
          <div className="rounded-lg bg-navy-900 p-5">
            <StudexLogo variant="white" />
          </div>
          <StudexMark className="size-12" />
          <span className="flex items-center gap-2 text-sky-ink">
            <ArrowIcon className="size-5" /> arrow
          </span>
        </div>
      </Section>

      <Section id="buttons" title="Buttons">
        <div className="flex flex-wrap items-center gap-3">
          <Button>
            Crear factura <ArrowIcon />
          </Button>
          <Button variant="ghost">Ver universidades</Button>
          <Button size="sm">Registrar horas</Button>
          <Button variant="ghost" size="sm">
            Subir ticket
          </Button>
          <Button variant="quiet">Editar</Button>
          <Button variant="danger" size="sm">
            Archivar
          </Button>
          <Button disabled>Guardando…</Button>
        </div>
        <div className="mt-5 flex flex-wrap gap-3 rounded-lg bg-navy p-6">
          <Button variant="light">
            Reservar llamada <ArrowIcon />
          </Button>
          <Button variant="outline-light">Ver planes</Button>
        </div>
      </Section>

      <Section id="forms" title="Inputs, chips, toast">
        <DesignInteractive />
      </Section>

      <Section id="status" title="Status">
        <div className="flex flex-wrap gap-6">
          <StatusBadge tone="ok" label={ts("ok")} />
          <StatusBadge tone="info" label={ts("info")} />
          <StatusBadge tone="warning" label={ts("warning")} />
          <StatusBadge tone="overdue" label={ts("overdue")} />
          <StatusBadge tone="error" label={ts("error")} />
        </div>
        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          <Notice tone="ok">Factura STX-2027-0001 pagada el 15 de enero de 2027.</Notice>
          <Notice tone="info">El resumen diario sale a las 08:00.</Notice>
          <Notice tone="warning">
            Faltan 7 días para la declaración del IVA del primer trimestre.
          </Notice>
          <Notice tone="overdue">La factura STX-2027-0004 venció hace 3 días.</Notice>
          <Notice tone="error">
            No hemos podido enviar el correo. Revisa la dirección y vuelve a intentarlo.
          </Notice>
        </div>
      </Section>

      <Section id="table" title="Table">
        <Card>
          <Table>
            <THead>
              <Tr className="border-0">
                <Th>Número</Th>
                <Th>Cliente</Th>
                <Th className="hidden sm:table-cell">Fecha</Th>
                <Th>Estado</Th>
                <Th numeric>Total</Th>
              </Tr>
            </THead>
            <TBody>
              {[
                {
                  n: "STX-2027-0001",
                  c: "Lucía Fernández",
                  d: "2027-01-15",
                  s: "ok" as const,
                  l: "Pagada",
                  a: 269400,
                },
                {
                  n: "STX-2027-0002",
                  c: "Pau Serra",
                  d: "2027-01-22",
                  s: "info" as const,
                  l: "Enviada",
                  a: 89500,
                },
                {
                  n: "FARO-2027-0001",
                  c: "Bakkerij Prins",
                  d: "2027-02-01",
                  s: "overdue" as const,
                  l: "Vencida",
                  a: 120050,
                },
              ].map((r) => (
                <Tr key={r.n} className="last:border-0">
                  <Td className="num font-medium text-navy-ink">{r.n}</Td>
                  <Td>{r.c}</Td>
                  <Td className="num hidden sm:table-cell">{formatDateShort(r.d)}</Td>
                  <Td>
                    <StatusBadge tone={r.s} label={r.l} />
                  </Td>
                  <Td numeric>{formatMoney(r.a)}</Td>
                </Tr>
              ))}
            </TBody>
          </Table>
          <div className="mt-4 flex justify-end">
            <ArrowLink href="/design">Ver todo</ArrowLink>
          </div>
        </Card>
      </Section>

      <Section id="cards" title="Card, deadline card, stat, empty state">
        <div className="grid gap-8 lg:grid-cols-2">
          <div className="rounded-lg bg-paper-2 p-8">
            <DeadlineCard
              label={td("nextDeadline")}
              date={formatDateLong("2027-04-30")}
              text="Declaración y pago del IVA del primer trimestre (btw-aangifte)"
              count={td.rich("daysLeft", { count: 79, strong: (c) => <strong>{c}</strong> })}
            />
          </div>
          <Card>
            <Eyebrow className="mb-4">Dinero · 2027</Eyebrow>
            <div className="grid grid-cols-2 gap-6">
              <StatNumber label="Ingresos del trimestre" value={formatMoney(1269400)} />
              <StatNumber
                label="IVA estimado"
                value={formatMoney(208350)}
                hint="Vence el 30 abr 2027"
              />
            </div>
          </Card>
        </div>
        <EmptyState
          className="mt-8"
          title="Aún no hay facturas."
          body="Crea la primera desde un presupuesto, desde horas o desde cero."
          action={
            <Button>
              Crear factura <ArrowIcon />
            </Button>
          }
        />
      </Section>
    </div>
  );
}
