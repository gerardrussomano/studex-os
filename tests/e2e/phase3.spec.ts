import { expect, test } from "@playwright/test";
import { signIn, uid } from "./helpers";

test("timer: start, follow it across pages, correct the start, stop", async ({ page }, info) => {
  // One timer per person: each device project uses its own.
  await signIn(page, info.project.name === "mobile" ? "marc@studex.test" : undefined);
  const note = `Llamada ${uid()}`;
  await page.goto("/time");
  const bar = page.getByRole("region", { name: "Temporizador en marcha" });
  if (await bar.isVisible()) {
    await page.getByRole("button", { name: "Descartar" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Descartar" }).click();
    await expect(bar).toBeHidden();
  }
  await page.getByLabel("¿En qué trabajas?").fill(note);
  await page.getByRole("button", { name: "Iniciar temporizador" }).click();
  await expect(bar).toContainText(note);
  await expect(page.getByText("Temporizador en marcha.")).toBeVisible();
  await page.goto("/tasks");
  await expect(bar).toContainText(note);
  await bar.getByRole("link").click();
  await page.getByRole("button", { name: "Corregir el inicio" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Fecha").fill("2020-01-01");
  await dialog.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(dialog).toBeHidden();
  await expect(bar).toContainText(/\d{5}:\d\d:\d\d/);
  await bar.getByRole("button", { name: "Parar" }).click();
  await expect(page.getByText(/más de 24 horas/)).toBeVisible();
  await page.getByRole("button", { name: "Corregir el inicio" }).click();
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Amsterdam" });
  await dialog.getByLabel("Fecha").fill(today);
  await dialog.getByLabel("Hora").fill("00:00");
  await dialog.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(dialog).toBeHidden();
  // The bar shows the corrected start before it is stopped.
  await expect(bar).toContainText(/\b\d{1,2}:\d\d:\d\d/);
  await bar.getByRole("button", { name: "Parar" }).click();
  await expect(page.getByText("Horas guardadas.")).toBeVisible();
  await expect(bar).toBeHidden();
  await page.goto("/time/entries");
  await expect(page.getByRole("link", { name: note })).toBeVisible();
});

test("log hours, correct them, delete them", async ({ page }) => {
  await signIn(page);
  const note = `Reunión ${uid()}`;
  await page.goto("/time/entries");
  await page.getByRole("button", { name: "Registrar horas" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Notas").fill(note);
  await dialog.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(dialog.getByText("Escribe la duración o las horas de inicio y fin.")).toBeVisible();
  await dialog.getByLabel("Duración").fill("1h 30");
  await dialog.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(dialog).toBeHidden();
  const row = page.getByRole("row", { name: new RegExp(note) });
  await expect(row).toContainText("1:30");
  await row.getByRole("link", { name: note }).click();
  await page.getByLabel("Duración").fill("2");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(row).toContainText("2:00");
  await row.getByRole("link", { name: note }).click();
  await page.getByRole("button", { name: "Eliminar" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Eliminar" }).click();
  await expect(page).toHaveURL(/\/time\/entries/);
  await expect(page.getByRole("link", { name: note })).toHaveCount(0);
});

test("timesheet: add a row, type hours, clear them", async ({ page }, info) => {
  await signIn(page);
  // A far-off week of its own, so runs don't meet.
  const date = info.project.name === "mobile" ? "2031-03-05" : "2032-03-03";
  await page.goto(`/time?date=${date}`);
  await page.getByLabel("Actividad").last().selectOption({ label: "Formación" });
  await page.getByRole("button", { name: "Añadir fila" }).click();
  const cell = page.getByRole("textbox", { name: /Formación/ }).nth(2);
  await cell.fill("2,5");
  await cell.press("Enter");
  await expect(page.getByRole("row", { name: /^Total/ })).toContainText("2:30");
  await page.reload();
  await expect(cell).toHaveValue("2:30");
  await cell.fill("");
  await cell.press("Enter");
  await expect(page.getByRole("row", { name: /^Total/ })).not.toContainText("2:30");
});

test("reports: group, and download as CSV and PDF", async ({ page }) => {
  await signIn(page);
  await page.goto("/time/reports?period=2027");
  const year = new Date().getFullYear();
  await page.goto(`/time/reports?period=${year}`);
  await page.getByRole("button", { name: "Persona" }).click();
  await expect(page.getByRole("cell", { name: "Marc Puig" })).toBeVisible();
  const csv = await page.request.get(`/api/export/time?period=${year}&format=csv`);
  expect(csv.headers()["content-type"]).toContain("text/csv");
  expect(await csv.text()).toContain("Marc Puig");
  const pdf = await page.request.get(`/api/export/time?period=${year}&group=user&format=pdf`);
  expect((await pdf.body()).subarray(0, 5).toString()).toBe("%PDF-");
});

test("the hours export needs a session", async ({ request }) => {
  const res = await request.get("/api/export/time", { maxRedirects: 0 });
  expect([302, 307, 401]).toContain(res.status());
});
