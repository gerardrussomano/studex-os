import { type Page, expect } from "@playwright/test";

export const USER = process.env.E2E_EMAIL ?? "ana@studex.test";
export const SECRET = process.env.E2E_AUTH_SECRET ?? "local-e2e-secret-only-for-playwright-runs";

/** Signs in through the test-only Auth.js credentials provider. */
export async function signIn(page: Page, email = USER) {
  const csrf = await page.request.get("/api/auth/csrf");
  const { csrfToken } = (await csrf.json()) as { csrfToken: string };
  const res = await page.request.post("/api/auth/callback/e2e", {
    form: { csrfToken, email, secret: SECRET, callbackUrl: "/" },
    maxRedirects: 0,
  });
  return res;
}

export async function expectSignedIn(page: Page) {
  await page.goto("/");
  await expect(page).toHaveURL(/\/$/);
}
