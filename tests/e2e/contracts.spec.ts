import { type Browser, expect, type Page, test } from "@playwright/test";
import { signIn } from "./helpers";

async function choose(page: Page, label: string, text: string) {
  const select = page.getByLabel(label, { exact: true }).first();
  const option = select.locator("option", { hasText: text }).first();
  await select.selectOption((await option.getAttribute("value"))!);
}
async function confirm(page: Page, button: string) {
  await page.getByRole("button", { name: button, exact: true }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: button, exact: true }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
}
/** A fresh private link for one signer: the address is only shown once. */
async function linkFor(page: Page, name: string) {
  await page
    .locator("li", { hasText: name })
    .getByRole("button", { name: "Copiar un enlace nuevo" })
    .click();
  const url = await page.getByLabel("Enlace privado").inputValue();
  await page.getByRole("dialog").getByRole("button", { name: "Cerrar" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  return new URL(url).pathname;
}
async function guestAt(browser: Browser, page: Page, path: string) {
  const context = await browser.newContext({ viewport: page.viewportSize() });
  const guest = await context.newPage();
  const res = await guest.goto(new URL(path, page.url()).toString());
  await guest.waitForFunction(() => !document.querySelector("form[inert]"));
  return { guest, res: res!, close: () => context.close() };
}
async function draw(guest: Page) {
  const pad = guest.getByTestId("signature");
  await pad.scrollIntoViewIfNeeded();
  const box = (await pad.boundingBox())!;
  await guest.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.6);
  await guest.mouse.down();
  for (let i = 1; i <= 12; i++)
    await guest.mouse.move(
      box.x + box.width * (0.2 + i * 0.05),
      box.y + box.height * (i % 2 ? 0.3 : 0.7),
    );
  await guest.mouse.up();
}
const SIGN = "Firmar y contratar con obligación de pago";
const fits = (p: Page) =>
  p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test("a minor and her mother sign, we sign, and the contract is withdrawn", async ({
  page,
  browser,
}) => {
  test.setTimeout(90_000);
  await signIn(page);
  await page.goto("/invoices/quotes/new");
  await choose(page, "Cliente", "Lucía");
  await choose(page, "Servicio", "Plan Solicitud");
  await expect(page.getByLabel("Los precios incluyen el IVA")).toBeChecked();
  await expect(page.getByLabel("Precio con IVA").first()).toHaveValue("390,00");
  await expect(page.getByLabel("Qué incluye el servicio")).toHaveValue(/Análisis de perfil/);
  await page.getByRole("button", { name: "Guardar borrador" }).click();
  await expect(page.getByText("Está todo.")).toBeVisible();
  await confirm(page, "Enviar a firmar");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^STX-Q-/);
  await expect(page.getByText(/Falta la firma de: Lucía.*Carmen.*Studex/)).toBeVisible();
  const contract = page.url();

  // The student: nothing ticked, the whole document and its PDF before signing.
  const path = await linkFor(page, "Estudiante");
  const student = await guestAt(browser, page, path);
  expect(await fits(student.guest)).toBe(true);
  expect(student.res.headers()["x-robots-tag"] ?? "noindex").toContain("noindex");
  await expect(student.guest.locator('meta[name="robots"]').first()).toHaveAttribute(
    "content",
    /noindex/,
  );
  await expect(student.guest.getByText("390,00 €").first()).toBeVisible();
  const pdf = await student.guest.request.get(`${path}/pdf`);
  expect(pdf.headers()["content-type"]).toContain("application/pdf");
  const boxes = student.guest.getByRole("checkbox");
  await expect(boxes).toHaveCount(2);
  for (const b of await boxes.all()) await expect(b).not.toBeChecked();
  await student.guest.getByRole("button", { name: SIGN }).click();
  await expect(student.guest.getByRole("alert").first()).toBeVisible();
  await boxes.first().check();
  await student.guest.getByLabel("Nombre y apellidos").fill("Lucía Ficticia");
  await draw(student.guest);
  await student.guest.getByRole("button", { name: SIGN }).click();
  await expect(student.guest.getByText("Ya has firmado.", { exact: true })).toBeVisible();

  // With one signature it isn't accepted, and we can't sign yet.
  await page.goto(contract);
  await expect(page.getByText("Firmado en parte").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Firmar por Studex" })).toHaveCount(0);

  const mother = await guestAt(browser, page, await linkFor(page, "Madre, padre o tutor legal"));
  await expect(mother.guest.getByRole("checkbox")).toHaveCount(3);
  for (const b of await mother.guest.getByRole("checkbox").all()) await b.check();
  await mother.guest.getByLabel("Nombre y apellidos").fill("Carmen Ficticia");
  await draw(mother.guest);
  await mother.guest.getByRole("button", { name: SIGN }).click();
  await expect(mother.guest.getByText("Ya has firmado.", { exact: true })).toBeVisible();
  await mother.close();

  await page.goto(contract);
  await confirm(page, "Firmar por Studex");
  await expect(page.getByText("El contrato está completo").first()).toBeVisible();

  await student.guest.reload();
  await student.guest.getByRole("link", { name: "Desistir del contrato" }).click();
  await student.guest.waitForFunction(() => !document.querySelector("form[inert]"));
  await student.guest.getByRole("button", { name: "Continuar" }).click();
  await student.guest.getByRole("button", { name: /Confirmar/ }).click();
  await expect(student.guest.getByText(/Amsterdam|Ámsterdam/).first()).toBeVisible();
  await student.close();

  await page.goto(contract);
  await expect(page.getByText("Desistido", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Devolver como máximo el")).toBeVisible();
  await page.goto("/invoices/withdrawals");
  await expect(page.getByText("lucia.", { exact: false }).first()).toBeVisible();
});

test("says what is missing, and a cancelled link shows nothing", async ({ page, browser }) => {
  await signIn(page);
  await page.goto("/invoices/quotes/new");
  await choose(page, "Cliente", "Hugo");
  await choose(page, "Servicio", "Plan Completo");
  await page.getByLabel("Madre, padre o tutor legal").selectOption("");
  await page.getByRole("button", { name: "Guardar borrador" }).click();
  await expect(page.getByText(/es menor de edad: falta su madre/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Enviar a firmar" })).toBeDisabled();

  await page.goto("/contacts?q=Hugo");
  await page.getByRole("link", { name: /Hugo/ }).first().click();
  await page.getByRole("link", { name: "Editar" }).first().click();
  await page.getByLabel("Fecha de nacimiento").fill("2000-02-02");
  await page.getByRole("button", { name: "Guardar" }).first().click();
  await expect(page.getByText("2 de febrero de 2000")).toBeVisible();
  await page.goto("/invoices/quotes");
  await page
    .getByRole("link", { name: /Borrador/ })
    .first()
    .click();
  await confirm(page, "Enviar a firmar");
  const path = await linkFor(page, "Estudiante");
  await confirm(page, "Anular enlaces");
  const { guest, close } = await guestAt(browser, page, path);
  await expect(guest.getByRole("button", { name: SIGN })).toHaveCount(0);
  await expect(guest.getByText("690,00 €")).toHaveCount(0);
  expect((await guest.request.get(`${path}/pdf`)).status()).toBe(404);
  await close();
});

test("withdrawing from the public page doesn't say whether the contract exists", async ({
  page,
}) => {
  await page.goto("/desistir?lang=ca");
  await page.waitForFunction(() => !document.querySelector("form[inert]"));
  expect(await fits(page)).toBe(true);
  await page.locator("#name").fill("Persona Ficticia");
  await page.locator("#reference").fill("STX-Q-0000");
  await page.locator("#email").fill("persona@example.test");
  await page.locator("form button[type=submit]").click();
  await expect(page.locator("blockquote")).toContainText("STX-Q-0000");
  await page.getByRole("button", { name: /Confirmar/ }).click();
  await expect(page.locator("blockquote")).toHaveCount(0);
  await expect(page.getByText("persona@example.test").first()).toBeVisible();
});

test("the conditions are versions", async ({ page }) => {
  await signIn(page);
  await page.goto("/settings/terms");
  await expect(page.getByText("Vigente", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Crear versión nueva" })).toBeVisible();
  await page.goto("/settings/terms?brand=studex&lang=nl");
  await expect(page.getByText(/no tiene condiciones vigentes/)).toBeVisible();
});

test("a plan on an invoice costs what the catalogue says, VAT included", async ({ page }) => {
  await signIn(page);
  await page.goto("/invoices/new");
  await choose(page, "Cliente", "Marta");
  await choose(page, "Servicio", "Plan Completo");
  await expect(page.getByLabel("Precio con IVA").first()).toHaveValue("690,00");
  await page.getByRole("button", { name: "Guardar borrador" }).click();
  await expect(page.getByRole("heading", { name: "Borrador de factura" })).toBeVisible();
  await expect(page.getByText("690,00 €").first()).toBeVisible();
  await expect(page.getByText("834,90 €")).toHaveCount(0);
});
