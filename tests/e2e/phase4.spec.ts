import { expect, test } from "@playwright/test";
import { signIn, uid } from "./helpers";

const pdf = (name: string) => ({
  name,
  mimeType: "application/pdf",
  buffer: Buffer.from(`%PDF-1.4\n${name}\n%%EOF`),
});
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Amsterdam" });

test("quick add: a receipt becomes an expense to reimburse, and is reimbursed", async ({
  page,
}) => {
  await signIn(page);
  const supplier = `Papelería ${uid()}`;
  await page.goto("/book");
  await page
    .getByRole("button", { name: /Añadir rápido/ })
    .first()
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /ticket/i })
    .click();
  await expect(page).toHaveURL(/expenses\/new/);
  await page.locator('input[type="file"]').setInputFiles(pdf(`${supplier}.pdf`));
  await expect(page.getByRole("link", { name: `${supplier}.pdf` })).toBeVisible();
  await page.getByRole("button", { name: "Registrar", exact: true }).click();
  await expect(page.getByLabel("Proveedor")).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByText(/No hemos podido guardar/)).toBeVisible();
  await page.getByLabel("Proveedor").fill(supplier);
  await page.getByLabel("Categoría").selectOption({ label: "Oficina" });
  await page.getByLabel("Importe con IVA").fill("121");
  await page.getByLabel("Pagado por").selectOption({ index: 1 });
  await page.getByRole("button", { name: "Registrar", exact: true }).click();
  await expect(page).toHaveURL(/\/book$/);
  const row = page.getByRole("row", { name: new RegExp(supplier) });
  await expect(row).toContainText("121 €");
  await expect(row).not.toContainText("Sin justificante");
  await row.getByRole("link", { name: supplier }).click();
  await expect(page.getByText("121 €, de los que 21 € son IVA.")).toBeVisible();
  await page.getByRole("button", { name: "Marcar como reembolsado" }).click();
  await expect(
    page.getByRole("button", { name: "Marcar como pendiente de reembolso" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Archivar" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Archivar" }).click();
  await expect(page).toHaveURL(/\/book$/);
  await page.getByRole("button", { name: "Archivados" }).click();
  await expect(row).toBeVisible();
});

test("bank: import a statement once, register a payment from it, undo the link", async ({
  page,
}) => {
  await signIn(page);
  const shop = `Tienda ${uid()}`;
  await page.goto("/book/bank");
  if (!(await page.getByText("NL20INGB0001234567").isVisible())) {
    await page.getByRole("button", { name: "Añadir cuenta" }).click();
    const d = page.getByRole("dialog");
    await d.getByLabel("Nombre").fill("Principal");
    await d.getByLabel("IBAN").fill("NL20INGB0001234567");
    await d.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(d).toBeHidden();
  }
  const csv = [
    '"Datum","Naam / Omschrijving","Rekening","Tegenrekening","Code","Af Bij","Bedrag (EUR)","Mutatiesoort","Mededelingen"',
    `"${today().replaceAll("-", "")}","${shop}","NL20INGB0001234567","","BA","Af","36,30","Betaalautomaat","Pasvolgnr 001"`,
  ].join("\n");
  const file = { name: "ing.csv", mimeType: "text/csv", buffer: Buffer.from(csv) };
  await page.getByLabel("Archivo CSV").setInputFiles(file);
  await page.getByRole("button", { name: "Importar 1 movimiento" }).click();
  await expect(page.getByText("1 movimiento importado.")).toBeVisible();
  await page.getByLabel("Archivo CSV").setInputFiles(file);
  await expect(page.getByText(/Ningún movimiento nuevo, 1 ya importado/)).toBeVisible();

  await page.getByRole("link", { name: shop }).click();
  await page.getByRole("link", { name: "Registrar gasto" }).click();
  await expect(page.getByLabel("Proveedor")).toHaveValue(shop);
  await expect(page.getByLabel("Importe con IVA")).toHaveValue("36,30");
  await page.getByLabel("Categoría").selectOption({ label: "Oficina" });
  await page.getByRole("button", { name: "Registrar", exact: true }).click();
  await expect(page).toHaveURL(/\/book\/bank$/);
  await page.getByRole("button", { name: "Vinculados" }).click();
  await page
    .getByRole("row", { name: new RegExp(shop) })
    .getByRole("link")
    .first()
    .click();
  await page.getByRole("button", { name: "Deshacer el vínculo" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Deshacer el vínculo" }).click();
  await expect(page.getByRole("button", { name: "Vincular", exact: true })).toBeVisible();
  // The expense it created is offered again.
  await page.getByRole("button", { name: "Vincular", exact: true }).click();
  await expect(page).toHaveURL(/\/book\/bank$/);
});

test("income, results, VAT and the exports", async ({ page }) => {
  await signIn(page);
  const text = `Charla ${uid()}`;
  await page.goto("/book/income");
  await page.getByRole("button", { name: "Añadir otro ingreso" }).click();
  const d = page.getByRole("dialog");
  await d.getByLabel("Concepto").fill(text);
  await d.getByLabel("Importe con IVA").fill("1210");
  await d.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(d).toBeHidden();
  await expect(page.getByRole("row", { name: new RegExp(text) })).toContainText("1.000 €");

  await page.goto("/book/reports");
  await expect(page.getByRole("heading", { name: "Pérdidas y ganancias" })).toBeVisible();
  await page.goto("/book/vat?period=2027-Q1");
  await expect(page.getByText("T1 2027")).toBeVisible();
  await expect(page.getByRole("row", { name: /Ventas al tipo general/ })).toBeVisible();

  for (const [url, type] of [
    ["/api/export/book?format=csv", "text/csv"],
    ["/api/export/book?format=pdf", "application/pdf"],
    ["/api/export/book?report=vat&format=pdf", "application/pdf"],
    ["/api/export/expenses", "text/csv"],
    ["/api/export/accountant", "application/zip"],
  ]) {
    const res = await page.request.get(url);
    expect(res.status(), url).toBe(200);
    expect(res.headers()["content-type"], url).toContain(type);
    expect((await res.body()).length, url).toBeGreaterThan(100);
  }
});

test("exports are closed without a session", async ({ request }) => {
  for (const url of ["/api/export/book", "/api/export/expenses", "/api/export/accountant"])
    expect((await request.get(url, { maxRedirects: 0 })).status(), url).not.toBe(200);
});

test("mileage: set the rate once, then log a return trip", async ({ page }) => {
  await signIn(page);
  await page.goto("/settings/tax");
  await page.getByLabel(/Kilometraje por km/).fill("0,20");
  await page
    .locator("form")
    .filter({ has: page.getByLabel(/Kilometraje por km/) })
    .getByRole("button", { name: /Guardar/ })
    .click();
  await expect(page.getByText(/guardad/i).first()).toBeVisible();
  await page.goto("/book/mileage");
  const purpose = `Reunión ${uid()}`;
  await page.getByRole("button", { name: "Registrar trayecto" }).click();
  const d = page.getByRole("dialog");
  await d.getByLabel("Desde").fill("Ámsterdam");
  await d.getByLabel("Hasta").fill("Utrecht");
  await d.getByLabel("Kilómetros").fill("44,5");
  await d.getByLabel(/Ida y vuelta/).check();
  await d.getByLabel("Motivo").fill(purpose);
  await d.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(d).toBeHidden();
  await expect(page.getByRole("row", { name: new RegExp(purpose) })).toContainText("89,0");
});
