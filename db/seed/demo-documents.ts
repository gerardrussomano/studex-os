import { eq } from "drizzle-orm";
import { createContract, fillContract, saveContractTemplate } from "@/lib/contracts/service";
import { saveFolder, updateFile } from "@/lib/documents/service";
import { addVersion, saveFile } from "@/lib/files/service";
import { renderContract } from "@/lib/pdf/contract";
import type { DemoCrm, DemoCtx } from "./demo-crm";

const BODY = `# 1. Partes
{{company.legalName}}, que trabaja como {{company.tradeName}}, y {{customer.name}}.

# 2. Servicio
Acompañamos a {{student.name}} en el proyecto «{{project.name}}»:

- Elección de programas y calendario de plazos.
- Revisión de la carta de motivación.
- Preparación de la entrevista.

# 3. Precio
El precio es de {{project.price}}, sin IVA.

# 4. Firma
Fecha: {{today}}

Texto de ejemplo para la demostración. No es un contrato revisado.`;

/** Folders, tags, versions and a contract, so the documents module has something to show. */
export async function seedDocuments(ctx: DemoCtx, crm: DemoCrm) {
  const { s, db, ana, marc, studex } = ctx;
  const project = crm.projectsOf["Lucía"];
  const pdf = async (title: string, text: string) =>
    new Uint8Array(
      await renderContract({
        brand: "studex",
        lang: "es",
        title,
        blocks: [{ kind: "paragraph", text }],
        footer: "Studex",
        pageLabel: (page, pages) => `${page} / ${pages}`,
      }),
    );
  const place = { kind: "project" as const, id: project };
  const letters = await saveFolder({ id: null, place, parentId: null, name: "Cartas" }, ana);
  await saveFolder({ id: null, place, parentId: letters, name: "Versiones finales" }, ana);
  const put = async (name: string, text: string, folderId: string | null, tags: string[]) => {
    const f = await saveFile({
      name,
      data: await pdf(name.replace(/\.pdf$/, ""), text),
      contentType: "application/pdf",
      entityType: "project",
      entityId: project,
      folderId,
      userId: ana,
    });
    await updateFile({ id: f.id, name: null, folderId, tags });
    return f;
  };
  const letter = await put(
    "Carta de motivación.pdf",
    "Primer borrador de la carta para la solicitud.",
    letters,
    ["carta", "borrador"],
  );
  await addVersion(letter.id, {
    name: "Carta de motivación.pdf",
    data: await pdf("Carta de motivación", "Segundo borrador, con el cierre más concreto."),
    declaredType: "application/pdf",
    userId: marc,
  });
  await put("Plan de solicitudes.pdf", "Orden de las solicitudes y plazos de cada una.", null, [
    "plan",
  ]);

  const [{ name: brandName }] = await db
    .select({ name: s.tradeNames.name })
    .from(s.tradeNames)
    .where(eq(s.tradeNames.id, studex));
  const template = await saveContractTemplate(
    {
      id: null,
      name: `Acuerdo de servicio ${brandName}`,
      tradeNameId: studex,
      language: "es",
      body: BODY,
      active: true,
    },
    ana,
  );
  const { text, missing } = await fillContract(template, project);
  await createContract(
    {
      projectId: project,
      templateId: template,
      title: "Acuerdo de servicio Lucía Ferrer",
      // Company data isn't filled in for the demo: those fields become a line to fill in.
      text: missing.length ? text.replace(/\{\{[^}]+\}\}/g, "________") : text,
    },
    ana,
  );
}
