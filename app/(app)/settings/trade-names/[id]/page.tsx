import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { tradeNames } from "@/db/schema";
import { highestUsedNumber, peekNextNumber } from "@/lib/invoices/numbering";
import { todayInAmsterdam } from "@/lib/format";
import { TradeNameForm } from "./trade-name-form";

export default async function TradeNamePage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const [row] = await db.select().from(tradeNames).where(eq(tradeNames.id, id));
  if (!row) notFound();
  const t = await getTranslations("settings.tradeNames");
  const year = Number(todayInAmsterdam().slice(0, 4));
  const [next, used] = await Promise.all([
    peekNextNumber(db, id, "invoice", year),
    highestUsedNumber(db, id, "invoice", year),
  ]);
  return (
    <div className="grid gap-6">
      <h2 className="type-subtitle text-navy-ink">{t("editTitle", { name: row.name })}</h2>
      <TradeNameForm
        id={row.id}
        year={year}
        numberLocked={used > 0}
        defaults={{
          name: row.name,
          brand: row.brand,
          invoicePrefix: row.invoicePrefix,
          creditNotePrefix: row.creditNotePrefix,
          quotePrefix: row.quotePrefix,
          nextInvoiceNumber: next,
          senderName: row.senderName ?? "",
          senderEmail: row.senderEmail ?? "",
          replyToEmail: row.replyToEmail ?? "",
          defaultLanguage: row.defaultLanguage,
          paymentTermsDays: row.paymentTermsDays,
          website: row.website ?? "",
          footer: {
            es: row.footer.es ?? "",
            ca: row.footer.ca ?? "",
            en: row.footer.en ?? "",
            nl: row.footer.nl ?? "",
          },
          active: row.active,
        }}
      />
    </div>
  );
}
