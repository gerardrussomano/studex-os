import { expect, test, type Page } from "@playwright/test";
import { signIn, uid } from "./helpers";

const google = process.env.E2E_GOOGLE_URL;
/** Demo contacts: Aina is an adult student; Marta has a project. */
const aina = "Aina Mas Serra";
const marta = "Marta Ruiz Peña";

const day = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const events = async (page: Page) =>
  (await (await page.request.get(`${google}/events`)).json()) as {
    summary: string;
    start: { dateTime: string };
  }[];
const mailText = (page: Page) =>
  page.frameLocator('iframe[title="Así lo verá el cliente"]').locator("body");
const inWidth = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test("an email from a template: nothing leaves with a gap in it", async ({ page }) => {
  await signIn(page);
  await page.goto("/send");
  expect(await inWidth(page)).toBe(true);
  await page
    .getByRole("main")
    .getByRole("link", { name: /^Correo/ })
    .click();
  await page.getByLabel("Cliente").selectOption({ label: aina });
  await page.getByRole("button", { name: "Faltan documentos" }).click();
  await expect(page.getByLabel("Texto")).toHaveValue(/^Hola, Aina/);
  await expect(page.getByText("Falta completar: {documents}, {deadline}.")).toBeVisible();
  expect(await inWidth(page)).toBe(true);
  const send = page.getByRole("button", { name: "Enviar correo" });
  await send.click();
  await expect(page.getByText(/^Completa esto antes de enviarlo/)).toBeVisible();

  const subject = `Documents ${uid()}`;
  await page.getByLabel("Asunto").fill(subject);
  await page.getByLabel("Texto").fill("Hola, Aina,\n\nEns falta el passaport.");
  await expect(mailText(page)).toContainText("Ens falta el passaport.");
  await send.click();
  // On her page, with what it said.
  await expect(page).toHaveURL(/\/contacts\//);
  await expect(page.getByText(subject)).toBeVisible();
  await page.goto("/send");
  await expect(page.getByRole("link", { name: subject })).toBeVisible();
});

test("a call: in the calendar with its link, moved and cancelled", async ({ page }) => {
  test.skip(!google, "needs the stand-in for Google (pnpm test:e2e)");
  await signIn(page);
  await page.goto("/legal/subprocessors");
  await expect(page.getByRole("cell", { name: "Google", exact: true })).toHaveCount(0);

  await page.goto("/settings/calendar");
  await page.getByRole("link", { name: "Conectar con Google" }).click();
  await expect(page.getByText("studex@gmail.test").first()).toBeVisible();
  await page.goto("/legal/subprocessors");
  await expect(page.getByRole("cell", { name: "Google", exact: true })).toBeVisible();

  // From her own page.
  await page.goto("/contacts?q=Aina");
  await page.getByRole("link", { name: aina }).first().click();
  await page
    .getByRole("navigation", { name: "Enviar a este cliente" })
    .getByRole("link", { name: "Llamada" })
    .click();
  await page.getByLabel("Fecha").fill(day(6));
  await page.getByLabel("Hora", { exact: true }).fill("16:30");
  await expect(mailText(page)).toContainText("16:30");
  expect(await inWidth(page)).toBe(true);
  await page.getByRole("button", { name: "Reservar y enviar" }).click();
  await expect(page).toHaveURL(/\/send\/calls\//);
  await expect(page.getByRole("heading", { name: `Llamada con ${aina}` })).toBeVisible();
  await expect(page.getByRole("link", { name: /^meet\.google\.com/ })).toBeVisible();
  const [event] = await events(page);
  expect(event.summary).toContain(aina);
  const call = page.url();

  // The same founder can't take two at once.
  await page.goto("/send/call");
  await page.getByLabel("Cliente").selectOption({ label: marta });
  await page.getByLabel("Fecha").fill(day(6));
  await page.getByLabel("Hora", { exact: true }).fill("16:45");
  await page.getByRole("button", { name: "Reservar y enviar" }).click();
  await expect(page.getByText("Ya hay otra llamada a las 16:30.")).toBeVisible();

  await page.goto(call);
  await page.getByRole("button", { name: "Cambiar la hora" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Hora", { exact: true }).fill("18:00");
  await dialog.getByRole("button", { name: "Cambiar y enviar" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("18:00 (30 min)")).toBeVisible();
  expect((await events(page))[0].start.dateTime).not.toBe(event.start.dateTime);

  await page.goto(call);
  await page.getByRole("button", { name: "Cancelar la llamada" }).click();
  await dialog.getByRole("button", { name: "Cancelar y avisar" }).click();
  await expect(page.getByText("Cancelada", { exact: true })).toBeVisible();
  expect(await events(page)).toHaveLength(0);
  await expect(page.getByRole("button", { name: "Cambiar la hora" })).toHaveCount(0);
});

test("an invoice is issued and sent with one button", async ({ page }) => {
  await signIn(page);
  await page.goto("/invoices/new");
  await page.getByLabel("Cliente", { exact: true }).selectOption({ label: marta });
  await page.getByLabel("Precio sin IVA").first().fill("1000");
  await page.getByLabel("Descripción").first().fill(`Plan ${uid()}`);
  await page.getByRole("button", { name: "Guardar borrador" }).click();
  await page.getByRole("button", { name: "Emitir y enviar" }).click();
  const dialog = page.getByRole("dialog");
  await expect(mailText(page)).toContainText("1.210,00 €");
  expect(await inWidth(page)).toBe(true);
  await dialog.getByRole("button", { name: "Emitir y enviar" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^STX-\d{4}-\d{4}$/);
  const number = await page.getByRole("heading", { level: 1 }).innerText();
  await page.goto("/send");
  await expect(page.getByRole("link", { name: new RegExp(number) }).first()).toBeVisible();
});

test("a quote starts from the customer's page and goes out", async ({ page }) => {
  await signIn(page);
  await page.goto("/contacts?q=Aina");
  await page.getByRole("link", { name: aina }).first().click();
  await page
    .getByRole("navigation", { name: "Enviar a este cliente" })
    .getByRole("link", { name: "Presupuesto" })
    .click();
  await expect(page.getByLabel("Cliente", { exact: true }).locator("option:checked")).toHaveText(
    aina,
  );
  await page.getByLabel("Marca comercial").selectOption({ label: "Faro" });
  await page.getByLabel("Precio sin IVA").first().fill("500");
  await page.getByLabel("Descripción").first().fill(`Orientación ${uid()}`);
  await page.getByRole("button", { name: "Guardar borrador" }).click();
  await page
    .getByRole("button", { name: /Enviar/ })
    .first()
    .click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Para")).toHaveValue("aina.mas@example.com");
  await dialog.getByRole("button", { name: /Enviar/ }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^FARO-Q/);
});
