import { eq } from "drizzle-orm";
import { contactSchema, organisationSchema } from "@/lib/crm/schemas";
import { addActivity, moveLead, saveContact, saveOrganisation } from "@/lib/crm/service";
import type { LeadStage } from "@/lib/crm/constants";
import { addDays } from "@/lib/dates";
import type { db as Db } from "@/lib/db";
import type * as Schema from "@/db/schema";
import { todayInAmsterdam } from "@/lib/format";
import {
  listStudentDocuments,
  saveApplication,
  saveInstalments,
  saveProject,
  saveTemplate,
  setDocumentStatus,
} from "@/lib/projects/service";
import { applicationSchema, projectSchema } from "@/lib/projects/schemas";
import { saveReminder, syncReminders } from "@/lib/reminders/service";
import { taskSchema } from "@/lib/tasks/schemas";
import { addChecklistItem, addComment, saveTask, setTaskStatus } from "@/lib/tasks/service";

export interface DemoCtx {
  db: typeof Db;
  s: typeof Schema;
  ana: string;
  marc: string;
  studex: string;
  faro: string;
}
export const day = (n: number) => addDays(todayInAmsterdam(), n);
const quiet = <T>(fn: () => Promise<T>) => {
  const info = console.info;
  console.info = () => {};
  return fn().finally(() => (console.info = info));
};

const STUDENTS: [string, string, string, string, string, string, LeadStage, string, string][] = [
  // first, last, city, field, school, source, stage, certificate, score
  [
    "Lucía",
    "Ferrer Gil",
    "Valencia",
    "Psicología",
    "IES Benlliure",
    "instagram",
    "won",
    "ielts",
    "7.0",
  ],
  [
    "Pau",
    "Soler Vidal",
    "Girona",
    "Ingeniería aeroespacial",
    "Institut Vicens Vives",
    "referral",
    "won",
    "cambridge",
    "C1",
  ],
  [
    "Marta",
    "Ruiz Peña",
    "Sevilla",
    "Negocios internacionales",
    "IES Triana",
    "tiktok",
    "won",
    "toefl",
    "98",
  ],
  [
    "Júlia",
    "Camps Roca",
    "Barcelona",
    "Inteligencia artificial",
    "Escola Pia",
    "website",
    "won",
    "ielts",
    "7.5",
  ],
  [
    "Diego",
    "Navarro Sanz",
    "Zaragoza",
    "Economía",
    "IES Goya",
    "whatsapp",
    "proposal_sent",
    "ielts",
    "6.5",
  ],
  [
    "Aina",
    "Mas Serra",
    "Palma",
    "Biología",
    "IES Ramon Llull",
    "event",
    "call_done",
    "cambridge",
    "B2",
  ],
  [
    "Hugo",
    "Lara Torres",
    "Madrid",
    "Diseño",
    "IES Ramiro de Maeztu",
    "instagram",
    "call_booked",
    "",
    "",
  ],
  [
    "Noa",
    "Iglesias Rey",
    "A Coruña",
    "Derecho europeo",
    "IES Eusebio da Guarda",
    "school",
    "new",
    "",
    "",
  ],
  [
    "Èric",
    "Pons Bosch",
    "Tarragona",
    "Informática",
    "Institut Martí i Franquès",
    "referral",
    "new",
    "",
    "",
  ],
  [
    "Carla",
    "Medina Ortiz",
    "Málaga",
    "Medicina",
    "IES Vicente Espinel",
    "instagram",
    "lost",
    "",
    "",
  ],
];

export async function seedCrm({ db, s, ana, marc, studex, faro }: DemoCtx) {
  const templateId = await saveTemplate(
    {
      id: null,
      name: "Plan completo",
      tradeNameId: studex,
      serviceId: null,
      description: "De la primera sesión a la matrícula.",
      active: true,
      items: [
        {
          id: null,
          type: "task",
          title: "Sesión de orientación",
          anchor: "project_start",
          offsetDays: 3,
          assignTo: "owner",
          priority: "high",
          description: "Definir estudios, ciudades y presupuesto.",
        },
        {
          id: null,
          type: "task",
          title: "Lista corta de universidades",
          anchor: "project_start",
          offsetDays: 10,
          assignTo: "owner",
          priority: "normal",
          description: null,
        },
        {
          id: null,
          type: "task",
          title: "Primera revisión de la carta de motivación",
          anchor: "first_deadline",
          offsetDays: -30,
          assignTo: "other",
          priority: "normal",
          description: null,
        },
        {
          id: null,
          type: "task",
          title: "Comprobar documentos en Studielink",
          anchor: "first_deadline",
          offsetDays: -10,
          assignTo: "owner",
          priority: "high",
          description: null,
        },
        {
          id: null,
          type: "reminder",
          title: "Buscar alojamiento",
          anchor: "target_intake",
          offsetDays: -120,
          assignTo: "both",
          priority: "normal",
          description: null,
        },
      ],
    },
    ana,
  );
  const students: Record<string, string> = {};
  const projectsOf: Record<string, string> = {};
  for (const [
    i,
    [firstName, lastName, city, targetField, school, source, stage, cert, score],
  ] of STUDENTS.entries()) {
    const owner = i % 2 ? marc : ana;
    const id = await saveContact(
      contactSchema.parse({
        kind: "student",
        firstName,
        lastName,
        city,
        country: "ES",
        school,
        targetField,
        source,
        email: `${firstName}.${lastName.split(" ")[0]}@example.com`
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .toLowerCase(),
        phone: `+34 600 000 0${String(i).padStart(2, "0")}`,
        phoneIsWhatsapp: true,
        dateOfBirth: `2009-0${(i % 9) + 1}-15`,
        nationality: "Española",
        educationLevel: "2.º de Bachillerato",
        targetStartYear: "2027",
        budgetCents: String(9000 + i * 500),
        preferredLanguage: ["Pau", "Júlia", "Aina", "Èric"].includes(firstName) ? "ca" : "es",
        addressLine1: `Calle Mayor ${i + 1}`,
        postalCode: `4600${i}`,
        gdprConsentAt: i < 7 ? day(-60 + i) : "",
        isLead: true,
        ownerUserId: owner,
        tradeNameId: studex,
        tags: i < 4 ? "septiembre 2027" : "",
        certificates: cert ? [{ type: cert, score, takenOn: day(-90) }] : [],
      }),
      owner,
    );
    students[firstName] = id;
    await addActivity(
      {
        contactId: id,
        organisationId: null,
        projectId: null,
        type: "note",
        title: `Llegó por ${source}`,
        body: null,
        occurredOn: day(-40 + i),
      },
      owner,
    );
    if (stage !== "new")
      projectsOf[firstName] =
        (
          await moveLead(
            { id, stage, reason: stage === "lost" ? "Prefiere estudiar en España" : null },
            owner,
          )
        ).projectId ?? "";
  }
  // Lucía's mother pays: invoices go to her.
  const mother = await saveContact(
    contactSchema.parse({
      kind: "parent",
      firstName: "Carmen",
      lastName: "Gil Moreno",
      email: "carmen.gil@example.com",
      phone: "+34 600 000 100",
      phoneIsWhatsapp: true,
      preferredLanguage: "es",
      addressLine1: "Calle Colón 12",
      postalCode: "46004",
      city: "Valencia",
      country: "ES",
      isLead: false,
      certificates: [],
      tags: "",
    }),
    ana,
  );
  await db
    .update(s.contacts)
    .set({ payerContactId: mother })
    .where(eq(s.contacts.id, students["Lucía"]));

  const apps: [string, string, string, boolean, string, number, string][] = [
    ["Lucía", "Universiteit Utrecht", "Psychology", true, "preparing", 24, "studielink"],
    ["Lucía", "Tilburg University", "Psychology", false, "researching", 99, "studielink"],
    ["Pau", "TU Delft", "Aerospace Engineering", true, "submitted", 24, "studielink"],
    [
      "Marta",
      "Hogeschool van Amsterdam",
      "International Business",
      false,
      "offer",
      45,
      "university_portal",
    ],
    [
      "Júlia",
      "Vrije Universiteit Amsterdam",
      "Artificial Intelligence",
      false,
      "accepted",
      60,
      "studielink",
    ],
    [
      "Júlia",
      "Rijksuniversiteit Groningen",
      "Artificial Intelligence",
      true,
      "waitlist",
      24,
      "studielink",
    ],
  ];
  for (const [who, university, programme, numerusFixus, status, inDays, portal] of apps) {
    const projectId = projectsOf[who];
    await saveApplication(
      applicationSchema.parse({
        projectId,
        university,
        programme,
        country: "NL",
        intake: "2027-09",
        numerusFixus,
        status,
        portal,
        selectionDate: numerusFixus ? day(inDays + 40) : "",
        deadlines: [
          { kind: "application", dueDate: day(inDays), label: "" },
          { kind: "documents", dueDate: day(inDays + 21), label: "" },
        ],
      }),
      ana,
    );
  }
  for (const [i, who] of ["Lucía", "Pau", "Marta", "Júlia"].entries()) {
    const [p] = await db.select().from(s.projects).where(eq(s.projects.id, projectsOf[who]));
    await saveProject(
      projectSchema.parse({
        id: p.id,
        name: `${p.name} · Plan completo`,
        customer: `contact:${students[who]}`,
        tradeNameId: studex,
        templateId,
        status: "active",
        startDate: day(-20 + i * 3),
        ownerUserId: p.ownerUserId,
        pricingType: "fixed",
        fixedPriceCents: "1200",
      }),
      ana,
    );
    await saveInstalments(
      p.id,
      [
        {
          id: null,
          label: "Al empezar",
          percent: 50,
          amountCents: null,
          trigger: "start",
          dueDate: day(-20 + i * 3),
        },
        {
          id: null,
          label: "Con la admisión",
          percent: 50,
          amountCents: null,
          trigger: "admission",
          dueDate: null,
        },
      ],
      ana,
    );
    const docs = await listStudentDocuments(students[who]);
    for (const [n, d] of docs.entries())
      if (n < 2 + i) await setDocumentStatus(d.id, n % 2 ? "received" : "approved");
    const passport = docs.find((d) => d.type === "passport")!;
    await db
      .update(s.studentDocuments)
      .set({ expiresOn: day(200 + i * 100) })
      .where(eq(s.studentDocuments.id, passport.id));
  }

  const bakery = await saveOrganisation(
    organisationSchema.parse({
      name: "Bakkerij De Vuurtoren",
      legalName: "Bakkerij De Vuurtoren B.V.",
      kvkNumber: "87654321",
      vatNumber: "NL000099998B57",
      email: "info@vuurtoren.example",
      phone: "+31 20 000 0000",
      website: "https://vuurtoren.example",
      addressLine1: "Prinsengracht 100",
      postalCode: "1015 EA",
      city: "Amsterdam",
      country: "NL",
      preferredLanguage: "nl",
      tradeNameId: faro,
      ownerUserId: marc,
      tags: "retainer",
    }),
    marc,
  );
  await saveContact(
    contactSchema.parse({
      kind: "business",
      firstName: "Sanne",
      lastName: "de Wit",
      email: "sanne@vuurtoren.example",
      phoneIsWhatsapp: false,
      preferredLanguage: "nl",
      organisationId: bakery,
      tradeNameId: faro,
      isLead: false,
      certificates: [],
      tags: "",
    }),
    marc,
  );
  const website = await saveProject(
    projectSchema.parse({
      name: "Web y mantenimiento",
      customer: `organisation:${bakery}`,
      tradeNameId: faro,
      status: "active",
      startDate: day(-30),
      ownerUserId: marc,
      pricingType: "hourly",
      hourlyRateCents: "65",
    }),
    marc,
  );

  const t = (o: Record<string, unknown>) => taskSchema.parse({ assigneeId: ana, ...o });
  await quiet(async () => {
    const letter = await saveTask(
      t({
        title: "Revisar la carta de motivación de Lucía",
        projectId: projectsOf["Lucía"],
        assigneeId: marc,
        dueDate: day(2),
        priority: "high",
        labels: "cartas",
        description: "<p>Fíjate en el <strong>segundo párrafo</strong>.</p>",
      }),
      ana,
    );
    await addChecklistItem(letter, "Ortografía");
    await addChecklistItem(letter, "Encaje con el programa");
    await addComment(letter, "Lo miro mañana por la mañana.", marc);
    await saveTask(
      t({ title: "Preparar copys de Instagram", dueDate: day(-1), labels: "marketing" }),
      ana,
    );
    await saveTask(
      t({
        title: "Pedir el expediente de Pau traducido",
        projectId: projectsOf["Pau"],
        dueDate: day(0),
        dueTime: "16:30",
        priority: "urgent",
      }),
      marc,
    );
    await saveTask(
      t({
        title: "Actualizar plugins de la web",
        projectId: website,
        assigneeId: marc,
        dueDate: day(5),
        recurrence: "monthly",
      }),
      marc,
    );
    await saveTask(
      t({ title: "Llamar al banco por la cuenta de empresa", status: "waiting", assigneeId: marc }),
      ana,
    );
    await saveTask(
      t({
        title: "Grabar vídeo sobre numerus fixus",
        status: "in_progress",
        dueDate: day(6),
        labels: "marketing",
      }),
      ana,
    );
    const done = await saveTask(t({ title: "Dar de alta el dominio", assigneeId: marc }), ana);
    await setTaskStatus(done, "done", marc);
  });
  await saveReminder(
    {
      id: null,
      title: "Renovar el seguro de responsabilidad",
      notes: null,
      date: day(0),
      time: "09:00",
      userId: null,
    },
    ana,
  );
  await saveReminder(
    {
      id: null,
      title: "Felicitar a Júlia por la admisión",
      notes: null,
      date: day(1),
      time: "10:00",
      userId: ana,
      entityType: "contact",
      entityId: students["Júlia"],
      href: `/contacts/${students["Júlia"]}`,
    },
    ana,
  );
  await syncReminders();
  return { students, projectsOf, mother, bakery, website };
}
export type DemoCrm = Awaited<ReturnType<typeof seedCrm>>;
