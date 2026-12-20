import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test("navigation: sidebar on desktop, bottom bar + quick add on phones", async ({
  page,
  isMobile,
}) => {
  await signIn(page);
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Navegación principal" });
  if (isMobile) {
    await expect(nav).toBeVisible();
    await nav.getByRole("link", { name: "Tareas" }).click();
    await expect(page).toHaveURL(/\/tasks$/);
    await page.getByRole("button", { name: "Más" }).click();
    await page.getByRole("link", { name: "Ajustes" }).click();
    await expect(page).toHaveURL(/\/settings\/company$/);
    await page.getByRole("button", { name: "Añadir rápido" }).click();
    await expect(page.getByRole("dialog", { name: "Añadir rápido" })).toBeVisible();
  } else {
    await nav.getByRole("link", { name: "Ajustes" }).click();
    await expect(page).toHaveURL(/\/settings\/company$/);
    await page.keyboard.press("n");
    const dialog = page.getByRole("dialog", { name: "Añadir rápido" });
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    // also reachable without the shortcut
    await page.getByRole("button", { name: /Añadir rápido/ }).click();
    await expect(dialog).toBeVisible();
  }
});

test("the brand filter keeps its pressed state", async ({ page }) => {
  await signIn(page);
  await page.goto("/");
  const saved = page.waitForResponse((r) => r.request().method() === "POST" && r.ok());
  await page.getByRole("button", { name: "Faro" }).click();
  await expect(page.getByRole("button", { name: "Faro" })).toHaveAttribute("aria-pressed", "true");
  await saved;
  await page.reload();
  await expect(page.getByRole("button", { name: "Faro" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Todas" }).click();
  await expect(page.getByRole("button", { name: "Todas" })).toHaveAttribute("aria-pressed", "true");
});
