import { expect, test, type Page } from "@playwright/test";
import { signIn, uid } from "./helpers";

const cust = "Marta Ruiz Peña";

async function choose(page: Page, label: string, text: string | RegExp) {
  const select = page.getByLabel(label, { exact: true }).first();
  const option = select.locator("option", { hasText: text }).first();
  await select.selectOption((await option.getAttribute("value"))!);
}
async function confirm(page: Page, button: string) {
  await page.getByRole("button", { name: button, exact: true }).first().click();
  await page
    .getByRole("alertdialog")
    .or(page.getByRole("dialog"))
    .getByRole("button", { name: button })
    .click();
}
async function newInvoice(page: Page, what: string) {
  await page.goto("/invoices/new");
  await choose(page, "Cliente", cust);
  await page.getByLabel("Precio sin IVA").first().fill("1000");
  await page.getByLabel("Descripción").first().fill(what);
  await expect(page.getByText("1.210,00 €")).toBeVisible();
  await page.getByRole("button", { name: "Guardar borrador" }).click();
  await expect(page.getByRole("heading", { name: "Borrador de factura" })).toBeVisible();
}

test("an invoice: draft, issue, payment link, part payments, paid", async ({ page, browser }) => {
  await signIn(page);
  await newInvoice(page, `Plan ${uid()}`);
  await confirm(page, "Emitir factura");
  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).toHaveText(/^STX-\d{4}-\d{4}$/);
  const number = await heading.innerText();
  await expect(page.getByRole("link", { name: "Editar", exact: true })).toHaveCount(0);

  const pdf = await page.request.get(
    (await page.getByRole("link", { name: "Abrir PDF" }).getAttribute("href"))!,
  );
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  expect((await pdf.body()).subarray(0, 5).toString()).toBe("%PDF-");

  const pay = await page
    .getByRole("button", { name: "Copiar enlace de pago" })
    .getAttribute("data-url");
  const guest = await browser.newPage();
  await guest.goto(new URL(pay!).pathname);
  await expect(guest.getByText("1.210,00 €").first()).toBeVisible();
  await expect(guest.getByText(number).first()).toBeVisible();

  await page.getByRole("button", { name: "Registrar pago" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/^Importe/).fill("2000");
  await dialog.getByRole("button", { name: /Registrar|Guardar/ }).click();
  await expect(dialog.locator('[aria-invalid="true"]')).toHaveCount(1);
  await dialog.getByLabel(/^Importe/).fill("210");
  await dialog.getByRole("button", { name: /Registrar|Guardar/ }).click();
  await expect(page.getByText("Pagada en parte").first()).toBeVisible();
  await page.getByRole("button", { name: "Registrar pago" }).click();
  // The dialog proposes what is still open.
  await expect(page.getByRole("dialog").getByLabel(/^Importe/)).toHaveValue(/^1\.?000/);
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /Registrar|Guardar/ })
    .click();
  await expect(page.getByText("Pagada", { exact: true }).first()).toBeVisible();

  await guest.reload();
  await expect(guest.getByText("1.210,00 €")).toHaveCount(0);
  await guest.close();

  // Nobody reads it without signing in, except through its own link.
  const stranger = await browser.newContext();
  const id = page.url().split("/").pop();
  const res = await stranger.request.get(`/api/invoices/${id}/pdf`);
  expect(res.status()).toBe(401);
  expect((await stranger.request.get(`/pay/${id}-${"x".repeat(32)}`)).status()).toBe(404);
  await stranger.close();
  await page.goto(`/invoices?q=${number}`);
  await expect(page.getByRole("row", { name: new RegExp(number) })).toBeVisible();
});

test("a credit note undoes an invoice", async ({ page }) => {
  await signIn(page);
  await newInvoice(page, `Plan ${uid()}`);
  await confirm(page, "Emitir factura");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^STX-/);
  const invoice = page.url();
  await confirm(page, "Crear rectificativa");
  await expect(page.getByRole("heading", { name: "Borrador de rectificativa" })).toBeVisible();
  await confirm(page, "Emitir rectificativa");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^STX-CN-/);
  await page.goto(invoice);
  await expect(page.getByText("Abonada", { exact: true }).first()).toBeVisible();
});

test("a quote is accepted by the customer and becomes an invoice", async ({ page, browser }) => {
  await signIn(page);
  await page.goto("/invoices/quotes/new");
  // Studex signs contracts with private persons; Faro's quotes are accepted with a click.
  await choose(page, "Marca comercial", "Faro");
  await choose(page, "Cliente", cust);
  await page.getByLabel("Precio sin IVA").first().fill("500");
  await page.getByLabel("Descripción").first().fill(`Orientación ${uid()}`);
  await page.getByRole("button", { name: "Guardar borrador" }).click();
  await expect(page.getByRole("heading", { name: "Borrador de presupuesto" })).toBeVisible();
  await confirm(page, "Marcar como enviado");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^FARO-Q-/);
  const quote = page.url();
  const link = await page
    .getByRole("button", { name: "Copiar enlace para aceptar" })
    .getAttribute("data-url");

  const stranger = await browser.newContext();
  const guest = await stranger.newPage();
  await guest.goto(new URL(link!).pathname);
  await expect(guest.getByText("605,00 €").first()).toBeVisible();
  await guest.waitForFunction(() => !document.querySelector("form[inert]"));
  await guest.getByRole("button", { name: "Aceptar presupuesto" }).click();
  await expect(guest.getByRole("alert").first()).toBeVisible();
  await guest.getByLabel("Tu nombre y apellidos").fill("Marta Ruiz");
  await guest.getByRole("checkbox").check();
  await guest.getByRole("button", { name: "Aceptar presupuesto" }).click();
  await expect(guest.getByText("Presupuesto aceptado.")).toBeVisible();
  await expect(guest.getByRole("button", { name: "Aceptar presupuesto" })).toHaveCount(0);
  await stranger.close();

  await page.goto(quote);
  await expect(page.getByText("Aceptado", { exact: true }).first()).toBeVisible();
  await page.getByRole("link", { name: "Ver factura" }).click();
  await expect(page.getByRole("heading", { name: "Borrador de factura" })).toBeVisible();
});

test("hours of a customer go on an invoice once", async ({ page }) => {
  await signIn(page);
  await page.goto("/invoices/hours");
  const card = page.locator("ul", { has: page.getByRole("checkbox") }).first();
  const before = await card.getByRole("checkbox").count();
  await card.getByRole("checkbox").first().uncheck();
  await page.getByRole("button", { name: "Crear factura" }).first().click();
  await expect(page.getByRole("heading", { name: "Borrador de factura" })).toBeVisible();
  await page.goto("/invoices/hours");
  expect(before).toBeGreaterThan(1);
  await expect(card.getByRole("checkbox")).toHaveCount(1);
});

test("a recurring invoice is paused and resumed; a service is added", async ({ page }) => {
  await signIn(page);
  await page.goto("/invoices/recurring");
  await page.getByRole("link", { name: "Mantenimiento de la web" }).click();
  await page.getByRole("button", { name: "Pausar" }).click();
  await expect(page.getByText(/Está en pausa/)).toBeVisible();
  await page.getByRole("button", { name: "Reanudar" }).click();
  await expect(page.getByText(/La próxima factura se crea/)).toBeVisible();

  const name = `Taller ${uid()}`;
  await page.goto("/invoices/services");
  await page.getByRole("button", { name: "Añadir servicio" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/^Nombre \(Español\)/).fill(name);
  await dialog.getByLabel("Precio", { exact: true }).fill("80");
  await dialog.getByRole("button", { name: /Guardar|Añadir/ }).click();
  await expect(page.getByRole("row", { name: new RegExp(name) })).toContainText("80 €");
});

test("the text of a customer email can be changed and put back", async ({ page }) => {
  await signIn(page);
  await page.goto("/settings/emails?text=credit_note_sent&lang=en");
  const subject = page.getByLabel("Asunto");
  const original = await subject.inputValue();
  await subject.fill(`Changed ${uid()}`);
  await page.getByRole("button", { name: /Guardar/ }).click();
  await expect(page.getByRole("button", { name: "Volver al texto original" })).toBeVisible();
  await confirm(page, "Volver al texto original");
  await expect(subject).toHaveValue(original);
});

test("the payment webhook refuses to work without a provider", async ({ request }) => {
  const res = await request.post("/api/webhooks/mollie", { form: { id: "tr_fake" } });
  expect(res.status()).toBe(404);
});
