import { expect, test } from "@playwright/test";
import { signIn, uid } from "./helpers";

test.beforeEach(async ({ page }) => {
  await signIn(page);
});

test("lead to customer: create, lose it with a reason, win it, get a project", async ({ page }) => {
  const last = `Prueba ${uid()}`;
  await page.goto("/contacts/new");
  await page.getByLabel("Nombre", { exact: true }).fill("Berta");
  await page.getByLabel("Apellidos").fill(last);
  await page.getByLabel("Es un cliente potencial").check();
  await page.getByRole("button", { name: "Crear contacto" }).click();
  await expect(page.getByRole("heading", { level: 1, name: `Berta ${last}` })).toBeVisible();

  const stage = page.getByLabel("Etapa").first();
  await stage.selectOption({ label: "Perdido" });
  await page.getByRole("dialog").getByRole("button", { name: "Marcar como perdido" }).click();
  await expect(page.getByText("Escribe el motivo.")).toBeVisible();
  await page.getByRole("dialog").getByLabel("Motivo").fill("Se queda en España");
  await page.getByRole("dialog").getByRole("button", { name: "Marcar como perdido" }).click();
  await expect(page.getByText("Se queda en España").first()).toBeVisible();

  await page.getByLabel("Etapa").first().selectOption({ label: "Ganado" });
  await expect(page.getByText("Ganado. Hemos creado el proyecto.")).toBeVisible();
  await page
    .getByRole("link", { name: new RegExp(`Berta ${last}`) })
    .first()
    .click();
  await expect(page).toHaveURL(/\/projects\//);
});

test("project: an application's deadline reaches the calendar", async ({ page }) => {
  const uni = `Universiteit ${uid()}`;
  await page.goto("/projects?q=");
  await page
    .getByRole("link", { name: /Plan completo/ })
    .first()
    .click();
  await page.getByRole("link", { name: "Solicitudes" }).click();
  await page.getByRole("button", { name: "Añadir solicitud" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Universidad").fill(uni);
  await dialog.getByLabel("Programa").fill("Law");
  const due = new Date(Date.now() + 20 * 86_400_000).toISOString().slice(0, 10);
  await dialog.locator('input[type="date"]').last().fill(due);
  await dialog.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.getByRole("heading", { name: uni })).toBeVisible();
  await page.goto("/calendar?view=agenda");
  await expect(page.getByText(new RegExp(uni)).first()).toBeVisible();
});

test("tasks: delegate, comment as the other person, finish", async ({ page, browser }) => {
  const title = `Tarea ${uid()}`;
  await page.goto("/tasks/new");
  await page.getByLabel("Título").fill(title);
  await page.getByLabel("Asignada a").selectOption({ label: "Marc Puig" });
  await page.getByRole("button", { name: "Crear tarea" }).click();
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  const url = page.url();

  const other = await browser.newContext();
  const marc = await other.newPage();
  await signIn(marc, "marc@studex.test");
  await marc.goto("/notifications");
  await expect(marc.getByText(`Ana Martín te ha asignado «${title}»`)).toBeVisible();
  await marc.goto(url);
  await marc.getByLabel("Nuevo comentario").fill("Hecho en un rato");
  await marc.getByRole("button", { name: "Comentar" }).click();
  await expect(marc.getByText("Hecho en un rato")).toBeVisible();
  await marc.getByLabel("Estado").selectOption({ label: "Hecha" });
  await expect(marc.getByLabel("Estado")).toHaveValue("done");
  await marc.waitForLoadState("networkidle");
  await other.close();

  await page.goto("/notifications");
  await expect(page.getByText(`Marc Puig ha comentado en «${title}»`)).toBeVisible();
  await expect(page.getByText(`Marc Puig ha terminado «${title}»`)).toBeVisible();
});

test("tasks: a repeating task needs a date", async ({ page }) => {
  await page.goto("/tasks/new");
  await page.getByLabel("Título").fill("Sin fecha");
  await page.getByLabel("Se repite").selectOption({ label: "Cada semana" });
  await page.getByRole("button", { name: "Crear tarea" }).click();
  await expect(page.getByText("Una tarea que se repite necesita una fecha.")).toBeVisible();
});

test("quick add creates a task from the keyboard", async ({ page, isMobile }) => {
  test.skip(isMobile, "keyboard shortcut");
  const title = `Rápida ${uid()}`;
  await page.goto("/contacts");
  const dialog = page.getByRole("dialog");
  // The shortcut works once the page's scripts have run.
  await expect(async () => {
    await page.keyboard.press("n");
    await expect(dialog).toBeVisible({ timeout: 500 });
  }).toPass();
  await dialog.getByRole("button", { name: "Tarea" }).click();
  await dialog.getByLabel("Título").fill(title);
  await dialog.getByRole("button", { name: "Crear tarea" }).click();
  await expect(dialog).toBeHidden();
  await page.goto("/tasks");
  await expect(page.getByRole("link", { name: title })).toBeVisible();
});

test("calendar feed: the secret address works, and stops when turned off", async ({
  page,
  request,
}) => {
  await page.goto("/settings/profile");
  await page.getByRole("button", { name: /Crear (una )?dirección/ }).click();
  const confirm = page.getByRole("dialog").or(page.getByRole("alertdialog"));
  if (await confirm.isVisible().catch(() => false))
    await confirm.getByRole("button", { name: /Crear/ }).click();
  const address = await page.getByLabel("Dirección del calendario").inputValue();
  const path = new URL(address).pathname;
  const ok = await request.get(path);
  expect(ok.status()).toBe(200);
  expect(await ok.text()).toContain("BEGIN:VCALENDAR");
  await page.getByRole("button", { name: "Desactivar" }).click();
  await confirm.getByRole("button", { name: "Desactivar" }).click();
  await expect(page.getByText("Dirección desactivada.")).toBeVisible();
  expect((await request.get(path)).status()).toBe(404);
});

test("private endpoints refuse visitors", async ({ playwright, baseURL }) => {
  const anon = await playwright.request.newContext({ baseURL });
  expect((await anon.get("/api/export/contacts", { maxRedirects: 0 })).status()).not.toBe(200);
  expect((await anon.get("/api/cron/daily")).status()).toBe(401);
  expect((await anon.get("/api/ical/wrong-token")).status()).toBe(404);
  await anon.dispose();
});

test("CSV import checks first, then saves", async ({ page }) => {
  const name = `Importada${uid()}`;
  await page.goto("/contacts/import");
  await page.getByLabel("Archivo CSV").setInputFiles({
    name: "contactos.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      `Nombre;Apellidos;Correo\n${name};López;${name}@example.com\n;Sin nombre;x@example.com\n`,
    ),
  });
  await expect(page.getByText(/Listos para importar: 1\./)).toBeVisible();
  await page.getByRole("button", { name: "Importar 1 contacto" }).click();
  await expect(page.getByText("1 contacto importado.")).toBeVisible();
});
