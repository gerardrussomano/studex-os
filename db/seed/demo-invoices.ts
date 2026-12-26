import { asc, eq } from "drizzle-orm";
import { activateTerms } from "@/lib/terms/service";
import { createCreditNote, issueInvoice } from "@/lib/invoices/issue";
import { recordPayment } from "@/lib/invoices/payments";
import { saveRecurring } from "@/lib/invoices/recurring";
import { invoiceSchema, quoteSchema, recurringSchema } from "@/lib/invoices/schemas";
import { markSent, syncOverdue } from "@/lib/invoices/send";
import { saveInvoice } from "@/lib/invoices/service";
import { draftFromInstalment } from "@/lib/invoices/sources";
import { acceptQuote, markQuoteSent, rejectQuote, saveQuote } from "@/lib/quotes/service";
import { saveService, serviceSchema } from "@/lib/services/service";
import { day, type DemoCrm, type DemoCtx } from "./demo-crm";

/** A catalogue, and quotes, invoices, a credit note and a recurring invoice in every status. */
export async function seedInvoices(ctx: DemoCtx, crm: DemoCrm) {
  const { db, s, ana, marc, studex, faro } = ctx;
  const service = (
    tradeNameId: string,
    kind: string,
    unit: string,
    price: string,
    names: string[],
  ) =>
    saveService(
      serviceSchema.parse({
        id: "",
        tradeNameId,
        kind,
        unit,
        priceCents: price,
        vatCode: "standard_21",
        active: true,
        name_es: names[0],
        name_ca: names[1],
        name_en: names[2],
        name_nl: names[3],
        description_es: "",
        description_ca: "",
        description_en: "",
        description_nl: "",
      }),
      ana,
    );
  // Demo prices only.
  await service(studex, "plan", "fixed", "990", [
    "Plan completo",
    "Pla complet",
    "Full plan",
    "Volledig plan",
  ]);
  await service(studex, "service", "hour", "45", [
    "Hora de orientación",
    "Hora d'orientació",
    "Hour of guidance",
    "Uur begeleiding",
  ]);
  await service(faro, "service", "fixed", "1450", [
    "Página web",
    "Pàgina web",
    "Website",
    "Website",
  ]);
  await service(faro, "service", "month", "75", [
    "Mantenimiento web",
    "Manteniment web",
    "Website maintenance",
    "Websiteonderhoud",
  ]);

  const line = (description: string, unitPriceCents: string, quantity = "1") => ({
    id: "",
    serviceId: "",
    description,
    quantity,
    unitPriceCents,
    vatCode: "standard_21",
  });
  const contact = (name: string) => `contact:${crm.students[name]}`;
  const bakery = `organisation:${crm.bakery}`;
  const draft = (o: Record<string, unknown>, by = ana) =>
    saveInvoice(
      invoiceSchema.parse({
        id: "",
        tradeNameId: studex,
        language: "es",
        paymentTermsDays: "14",
        ...o,
      }),
      by,
    );
  /** Issued n days ago (in date order, so that the numbers follow the dates). */
  const issue = async (id: string, n: number, sent = true) => {
    await issueInvoice(id, ana, { today: day(-n) });
    if (sent) await markSent(id, ana);
    return id;
  };
  const pay = (invoiceId: string, amountCents: number, n: number) =>
    db.transaction((tx) =>
      recordPayment(tx, { invoiceId, amountCents, date: day(-n), method: "bank_transfer" }, ana),
    );

  const paid = await issue(
    await draft({
      customer: contact("Marta"),
      projectId: crm.projectsOf["Marta"],
      serviceDateFrom: day(-75),
      lines: [line("Plan completo, primer pago", "495")],
    }),
    70,
  );
  await pay(paid, 59_895, 61);
  const undone = await issue(
    await draft({
      customer: contact("Júlia"),
      language: "ca",
      serviceDateFrom: day(-50),
      lines: [line("Sessió d'orientació", "45", "3")],
    }),
    48,
  );
  await issue(await createCreditNote(undone, ana), 46);
  await issue(
    await draft(
      {
        tradeNameId: faro,
        customer: bakery,
        language: "nl",
        projectId: crm.website,
        serviceDateFrom: day(-45),
        serviceDateTo: day(-35),
        lines: [line("Ontwerp van de website", "1450"), line("Fotografie op locatie", "120", "2")],
      },
      marc,
    ),
    34,
  );
  const partly = await issue(
    await draft({
      customer: contact("Pau"),
      language: "ca",
      projectId: crm.projectsOf["Pau"],
      serviceDateFrom: day(-10),
      lines: [line("Pla complet, primer pagament", "495")],
    }),
    8,
  );
  await pay(partly, 30_000, 4);
  // The first part of Lucía's plan: her mother pays.
  const [part] = await db
    .select({ id: s.projectInstalments.id })
    .from(s.projectInstalments)
    .where(eq(s.projectInstalments.projectId, crm.projectsOf["Lucía"]))
    .orderBy(asc(s.projectInstalments.sortOrder));
  if (part) await issue(await draftFromInstalment(part.id, ana), 5);
  await issue(
    await draft({
      customer: contact("Marta"),
      serviceDateFrom: day(-1),
      lines: [line("Hora de orientación", "45", "1,5")],
    }),
    0,
    false,
  );
  await draft({
    customer: contact("Marta"),
    projectId: crm.projectsOf["Marta"],
    lines: [line("Plan completo, segundo pago", "495")],
  });
  await syncOverdue();

  // These are from before Studex signed contracts, and stay as they were.
  const contracts = (contractSigning: boolean) =>
    db.update(s.tradeNames).set({ contractSigning }).where(eq(s.tradeNames.id, studex));
  await contracts(false);
  const quote = (o: Record<string, unknown>, by = ana) =>
    saveQuote(
      quoteSchema.parse({
        id: "",
        tradeNameId: studex,
        language: "es",
        validUntil: day(20),
        introText: "Esto es lo que hablamos en la llamada.",
        lines: [line("Plan completo", "990")],
        ...o,
      }),
      by,
    );
  await quote({ customer: contact("Aina"), language: "ca", introText: "" });
  await markQuoteSent(await quote({ customer: contact("Diego") }), ana);
  const no = await quote({ customer: contact("Hugo") });
  await markQuoteSent(no, ana);
  await rejectQuote(no, ana);
  const yes = await quote(
    {
      tradeNameId: faro,
      customer: bakery,
      language: "nl",
      introText: "",
      lines: [line("Webshop bij de bestaande website", "890")],
    },
    marc,
  );
  await markQuoteSent(yes, marc);
  await acceptQuote(yes, { name: "Sanne de Boer", ip: null, userId: marc });

  await contracts(true);
  const [terms] = await db.select().from(s.termsVersions).where(eq(s.termsVersions.language, "es"));
  if (terms?.status === "draft") await activateTerms(terms.id, ana);
  await db.update(s.company).set({ phone: "+31 6 00000000" });

  await saveRecurring(
    recurringSchema.parse({
      id: "",
      name: "Mantenimiento de la web",
      tradeNameId: faro,
      customer: bakery,
      projectId: crm.website,
      language: "nl",
      interval: "monthly",
      nextRunDate: day(9),
      autoSend: "draft",
      lines: [line("Websiteonderhoud", "75")],
    }),
    marc,
  );
}
