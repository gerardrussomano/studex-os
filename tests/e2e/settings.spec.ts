import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test.beforeEach(async ({ page }) => {
  await signIn(page);
});

test("company settings: validation errors in Spanish, then save", async ({ page }) => {
  await page.goto("/settings/company");
  const iban = page.getByLabel("IBAN");
  await iban.fill("NL00ABNA0417164300");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.getByText("Revisa el IBAN: el dígito de control no cuadra.")).toBeVisible();
  await iban.fill("NL91 ABNA 0417 1643 00");
  await page.getByLabel("Ciudad").fill("Utrecht");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.getByText("Cambios guardados.")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("IBAN")).toHaveValue("NL91ABNA0417164300");
});

test("trade names: list both series and edit one", async ({ page }) => {
  await page.goto("/settings/trade-names");
  await expect(page.getByText(/STX-\d{4}-\d{4}/)).toBeVisible();
  await expect(page.getByText(/FARO-\d{4}-\d{4}/)).toBeVisible();
  await page.getByRole("link", { name: /Editar marca Faro/ }).click();
  await page.getByLabel("Plazo de pago").fill("21");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.getByText("Cambios guardados.")).toBeVisible();
  await page.getByLabel("Plazo de pago").fill("14");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.getByText("Cambios guardados.").first()).toBeVisible();
});

test("a prefix already used by another trade name is refused", async ({ page }) => {
  await page.goto("/settings/trade-names");
  await page.getByRole("link", { name: /Editar marca Faro/ }).click();
  await page.getByLabel("Prefijo de facturas").fill("STX");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.getByText("Ese prefijo ya lo usa otra serie.")).toBeVisible();
});

test("the UI language can be switched to Catalan and back", async ({ page }) => {
  await page.goto("/settings/profile");
  await page.getByLabel("Idioma de la aplicación").selectOption("ca");
  await page.getByRole("button", { name: "Guardar cambios" }).first().click();
  await expect(page.getByRole("heading", { name: "El teu perfil" })).toBeVisible();
  await page.getByLabel("Idioma de l'aplicació").selectOption("es");
  await page.getByRole("button", { name: "Desar els canvis" }).first().click();
  await expect(page.getByRole("heading", { name: "Tu perfil" })).toBeVisible();
});

test("the hidden design page renders every section", async ({ page }) => {
  await page.goto("/design");
  for (const h of ["Colour", "Type", "Buttons", "Status", "Table"]) {
    await expect(page.getByRole("heading", { name: h, exact: true })).toBeVisible();
  }
  await expect(page.locator("body")).not.toContainText("Holanda");
});
