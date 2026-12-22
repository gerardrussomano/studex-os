import { type Page, expect } from "@playwright/test";

export const USER = process.env.E2E_EMAIL ?? "ana@studex.test";
export const SECRET = process.env.E2E_AUTH_SECRET ?? "local-e2e-secret-only-for-playwright-runs";

type Cookies = Awaited<ReturnType<ReturnType<Page["context"]>["cookies"]>>;
/** One sign-in per person and worker: the sign-in endpoints are rate limited. */
const sessions = new Map<string, Cookies>();

/** Signs in through the test-only Auth.js credentials provider. */
export async function signInFresh(page: Page, email = USER) {
  const csrf = await page.request.get("/api/auth/csrf");
  const { csrfToken } = (await csrf.json()) as { csrfToken: string };
  return page.request.post("/api/auth/callback/e2e", {
    form: { csrfToken, email, secret: SECRET, callbackUrl: "/" },
    maxRedirects: 0,
  });
}

export async function signIn(page: Page, email = USER) {
  // As for a person: a form can be used once the page's scripts have run.
  const goto = page.goto.bind(page);
  page.goto = async (...args) => {
    const res = await goto(...args);
    await page.waitForFunction(() => !document.querySelector("form[inert]"));
    return res;
  };
  const known = sessions.get(email);
  if (known) return page.context().addCookies(known);
  await signInFresh(page, email);
  sessions.set(email, await page.context().cookies());
}

export async function expectSignedIn(page: Page) {
  await page.goto("/");
  await expect(page).toHaveURL(/\/$/);
}

export const uid = () => Math.random().toString(36).slice(2, 7);
