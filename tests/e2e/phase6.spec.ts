import { expect, test, type Page } from "@playwright/test";
import { strFromU8, unzipSync } from "fflate";
import { signIn, uid } from "./helpers";

const pdf = (name: string, text: string) => ({
  name,
  mimeType: "application/pdf",
  buffer: Buffer.from(`%PDF-1.4\n${text}\n%%EOF`),
});
async function confirm(page: Page, button: string) {
  await page.getByRole("button", { name: button, exact: true }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: button }).click();
}
async function newContact(page: Page, name: string) {
  await page.goto("/contacts/new");
  await page.getByLabel("Nombre", { exact: true }).fill(name);
  await page.getByLabel("Correo electrónico").first().fill(`${name.toLowerCase()}@example.test`);
  await page.getByRole("button", { name: "Crear contacto" }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  return page.url().split("/").at(-1)!;
}

test("dashboard: money, VAT with its deadline, and hours", async ({ page }) => {
  await signIn(page);
  await page.goto("/");
  await expect(page.getByText("Ingresos cobrados, sin IVA")).toBeVisible();
  await expect(page.getByText(/IVA estimado a (pagar|devolver)/)).toBeVisible();
  await expect(page.getByText(/^Venc(e|ió) el |^Sin plazo en el calendario fiscal/)).toBeVisible();
  await expect(page.getByText("Mis horas esta semana")).toBeVisible();
  await expect(page.getByRole("meter")).toHaveCount(2);
});

test("documents: folder, upload, new version, tag, move and search", async ({ page }) => {
  await signIn(page);
  const name = `Doc${uid()}`;
  const id = await newContact(page, name);
  await page.goto(`/documents?in=contact:${id}`);
  await page.getByRole("button", { name: "Crear carpeta" }).click();
  await page.getByLabel("Nombre de la carpeta").fill("Expediente");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await page.getByRole("link", { name: "Expediente" }).click();
  await expect(page.getByText("Esta carpeta está vacía.")).toBeVisible();
  const file = `notas-${uid()}.pdf`;
  await page.locator('input[type="file"]').setInputFiles(pdf(file, "uno"));
  await page.getByRole("link", { name: file }).click();
  await expect(page.getByRole("heading", { level: 1, name: file })).toBeVisible();
  await page.locator('input[type="file"]').setInputFiles(pdf(file, "dos"));
  await expect(page.getByRole("link", { name: "Versión 2" })).toBeVisible();
  const first = await page.getByRole("link", { name: "Versión 1" }).getAttribute("href");
  expect(await (await page.request.get(first!)).text()).toContain("uno");
  const tag = `t${uid()}`;
  await page.getByLabel(/^Etiquetas/).fill(tag);
  await page.getByLabel("Carpeta", { exact: true }).selectOption("");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  // The link back no longer names the folder: the move is saved (an older message may still show).
  await expect(page.getByRole("link", { name, exact: true })).toHaveAttribute(
    "href",
    `/documents?in=contact:${id}`,
  );
  await page.goto(`/documents?in=contact:${id}`);
  await expect(page.getByRole("link", { name: file })).toBeVisible();
  await page.goto(`/documents?tag=${tag}`);
  await page.getByRole("link", { name: file }).click();
  await confirm(page, "Eliminar");
  await expect(page).toHaveURL(new RegExp(`in=contact:${id}`));
  await expect(page.getByRole("link", { name: file })).toHaveCount(0);
});

test("a contract from a template, checked and stored with the project", async ({ page }) => {
  await signIn(page);
  const name = `Plantilla ${uid()}`;
  await page.goto("/documents/templates/new");
  await page.getByLabel("Nombre de la plantilla").fill(name);
  await page.getByLabel("Texto").fill("# Acuerdo\n{{customer.name}} y {{company.iban}} {{nada}}");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.getByText("Hay un campo que no existe.")).toBeVisible();
  await page.getByLabel("Texto").fill("# Acuerdo\n{{customer.name}} y {{customer.vatNumber}}");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.getByRole("link", { name })).toBeVisible();

  await page.goto("/projects");
  await page.getByRole("link", { name: /Lucía/ }).first().click();
  await expect(page).toHaveURL(/\/projects\/[0-9a-f-]{36}/);
  await page.goto(`${page.url().split("?")[0]}?tab=documents`);
  await page.getByRole("link", { name: "Crear contrato" }).click();
  await page.getByLabel("Plantilla", { exact: true }).selectOption({ label: `${name} (Español)` });
  await expect(page.getByText("Faltan datos en el proyecto")).toBeVisible();
  const text = page.getByLabel("Texto");
  await expect(text).toHaveValue(/\{\{customer\.vatNumber\}\}/);
  await page.getByRole("button", { name: "Crear PDF" }).click();
  await expect(page.getByText("Aún queda un campo sin rellenar")).toBeVisible();
  await text.fill((await text.inputValue()).replace(/\{\{.*?\}\}/g, "sin NIF"));
  await page.getByRole("button", { name: "Crear PDF" }).click();
  await expect(page).toHaveURL(/\/documents\/files\//);
  const href = await page.getByRole("link", { name: "Descargar" }).getAttribute("href");
  const res = await page.request.get(href!);
  expect((await res.body()).subarray(0, 5).toString()).toBe("%PDF-");
});

test("a person's data: copy, then anonymise", async ({ page }) => {
  await signIn(page);
  const name = `Priv${uid()}`;
  const id = await newContact(page, name);
  const zip = await page.request.get(`/api/export/person/${id}`);
  expect(zip.headers()["content-type"]).toBe("application/zip");
  const files = unzipSync(new Uint8Array(await zip.body()));
  expect(strFromU8(files["datos.json"])).toContain(name);
  await confirm(page, "Anonimizar");
  await expect(page.getByText("Datos anonimizados.")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^Anónimo /);
  await page.goto(`/contacts?q=${name}`);
  await expect(page.getByRole("link", { name: new RegExp(name) })).toHaveCount(0);
});

test("full export: tables as JSON and CSV, without secrets", async ({ page, browser }) => {
  await signIn(page);
  await page.goto("/settings/data");
  await expect(page.getByRole("link", { name: "Descargar todo" })).toBeVisible();
  const res = await page.request.get("/api/export/all");
  const files = unzipSync(new Uint8Array(await res.body()));
  expect(Object.keys(files)).toEqual(
    expect.arrayContaining(["json/invoices.json", "csv/contacts.csv"]),
  );
  expect(strFromU8(files["json/quotes.json"])).not.toContain("acceptTokenHash");
  const guest = await browser.newContext();
  for (const url of ["/api/export/all", `/api/export/person/${"0".repeat(8)}`])
    expect((await guest.request.get(new URL(url, page.url()).toString())).status()).toBe(401);
  await guest.close();
});

test("public and installable parts work without signing in", async ({ page, context }) => {
  await page.goto("/legal/subprocessors");
  for (const x of ["Vercel", "Neon", "Resend", "Anthropic", "Mollie"])
    await expect(page.getByRole("cell", { name: x, exact: true })).toBeVisible();
  const manifest = await (await page.request.get("/manifest.webmanifest")).json();
  for (const i of manifest.icons)
    expect((await page.request.get(i.src)).headers()["content-type"]).toBe("image/png");
  await page.goto("/login");
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await context.setOffline(true);
  await page.goto("/login").catch(() => {});
  await expect(page.getByRole("heading", { name: "No hay conexión." })).toBeVisible();
  await context.setOffline(false);
});

test("customers' pages don't install our app", async ({ page }) => {
  await page.goto("/legal/subprocessors");
  await expect(page.locator('link[rel="manifest"]')).toHaveCount(0);
  expect(
    await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length),
  ).toBe(0);
  await page.goto("/login");
  await expect(page.locator('link[rel="manifest"]')).toHaveCount(1);
});

test("odd addresses give a page, not an error", async ({ page }) => {
  await signIn(page);
  for (const q of [`in=contact:${"-".repeat(36)}`, "page=99999999999999999999", "q=a&q=b"])
    expect((await page.goto(`/documents?${q}`))!.status(), q).toBeLessThan(500);
});

test("an address that doesn't exist says so, inside the app", async ({ page }) => {
  await signIn(page);
  await page.goto("/projects/00000000-0000-4000-8000-000000000000");
  await expect(page.getByText("No encontramos esta página.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Ir al inicio" })).toBeVisible();
});
