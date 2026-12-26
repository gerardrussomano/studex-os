import { expect, test } from "@playwright/test";
import { signIn, uid } from "./helpers";

const SITE = "https://studexconsulting.eu";
const BOX = "Quiero que Studex me escriba para hablarme de sus servicios.";

test("the website's totals and guide requests", async ({ page }, info) => {
  const email = `noa-${uid()}@example.test`;
  const headers = { origin: SITE, "user-agent": "Mozilla/5.0 (iPhone) Mobile" };
  // Both addresses work without a session, as from the website.
  for (const event of ["view", "view", "whatsapp"])
    expect(
      (
        await page.request.post("/api/visits", {
          headers,
          data: JSON.stringify({ event, page: "index", lang: "es", source: "www.google.com" }),
        })
      ).status(),
    ).toBe(204);
  const res = await page.request.post("/api/guides", {
    headers,
    multipart: { name: "Noa", email, study: "Biología", lang: "es", contacto_servicios: BOX },
  });
  expect(res.status()).toBe(200);

  await signIn(page);
  await page.goto("/website");
  await expect(page.getByRole("heading", { name: "Web", level: 1 })).toBeVisible();
  await expect(page.getByRole("cell", { name: "google.com" })).toBeVisible();
  const row = page.getByRole("row").filter({ hasText: email });
  await expect(row).toContainText(BOX);
  await page.screenshot({ path: info.outputPath("website.png"), fullPage: true });
  // The page itself doesn't scroll sideways; wide tables do.
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBe(0);
  await row.getByRole("button", { name: "Borrar" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Borrar" }).click();
  await expect(row).toHaveCount(0);
});
