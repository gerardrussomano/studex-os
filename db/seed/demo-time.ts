import { isoWeekday } from "@/lib/dates";
import { entrySchema } from "@/lib/time/schemas";
import { saveEntry } from "@/lib/time/service";
import { day, type DemoCrm, type DemoCtx } from "./demo-crm";

/** About twelve weeks of hours for both people, on projects and on the company itself. */
export async function seedTime({ ana, marc }: DemoCtx, { projectsOf, website }: DemoCrm) {
  const students = Object.values(projectsOf);
  const add = (v: Record<string, unknown>, by: string) =>
    saveEntry(entrySchema.parse({ billable: false, ...v }), by);
  for (let n = -84; n <= 0; n++) {
    const date = day(n);
    const weekday = isoWeekday(date);
    if (weekday > 5) continue;
    const student = students[Math.abs(n) % students.length];
    // Ana does most of the student work, Marc the web project and the marketing.
    await add(
      {
        userId: ana,
        date,
        startTime: "10:00",
        endTime: weekday % 2 ? "12:30" : "13:15",
        projectId: student,
        activity: "client_work",
        notes: ["Revisar carta de motivación", "Llamada con la familia", "Solicitud en Studielink"][
          Math.abs(n) % 3
        ],
      },
      ana,
    );
    if (weekday <= 3) await add({ userId: ana, date, duration: "1,5", activity: "sales" }, ana);
    if (weekday !== 4)
      await add(
        {
          userId: marc,
          date,
          duration: weekday % 2 ? "3" : "2:30",
          projectId: website,
          activity: "client_work",
          billable: true,
          rateCents: "65",
          notes: ["Diseño de la portada", "Maquetación", "Textos y fotos"][Math.abs(n) % 3],
        },
        marc,
      );
    if (weekday === 2 || weekday === 4)
      await add({ userId: marc, date, duration: "2", activity: "marketing" }, marc);
    if (weekday === 5)
      await add(
        { userId: marc, date, duration: "0:45", activity: "admin", notes: "Tickets y banco" },
        marc,
      );
  }
}
