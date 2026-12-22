import { expect, test } from "@playwright/test";
import { SECRET, signIn, signInFresh } from "./helpers";

test("unauthenticated visitors are sent to the sign-in page", async ({ page }) => {
  await page.goto("/settings/company");
  await expect(page).toHaveURL(/\/login\?next=%2Fsettings%2Fcompany/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Entra en Studex OS.");
  // Locally: magic link on (no Resend key, links go to the console), Google off (no OAuth client).
  await expect(page.getByRole("button", { name: "Enviar enlace de acceso" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Entrar con Google/ })).toHaveCount(
    process.env.AUTH_GOOGLE_ID ? 1 : 0,
  );
});

test("API routes answer 401 without a session", async ({ request }) => {
  const res = await request.get("/api/files/123", { maxRedirects: 0 });
  expect(res.status()).toBe(401);
});

test("an address outside ALLOWED_EMAILS cannot get a session", async ({ page }) => {
  const res = await signInFresh(page, "eve@example.com");
  expect(res.headers()["location"] ?? "").toMatch(/error/);
  await page.goto("/");
  await expect(page).toHaveURL(/\/login/);
});

test("a wrong test secret is refused", async ({ page }) => {
  const csrf = await (await page.request.get("/api/auth/csrf")).json();
  const res = await page.request.post("/api/auth/callback/e2e", {
    form: { csrfToken: csrf.csrfToken, email: "ana@studex.test", secret: SECRET + "x" },
    maxRedirects: 0,
  });
  expect(res.headers()["location"] ?? "").toMatch(/error/);
});

test("magic link form does not reveal whether an address is allowed", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Correo electrónico").fill("someone@example.com");
  await page.getByRole("button", { name: "Enviar enlace de acceso" }).click();
  await expect(page).toHaveURL(/\/login\/check-email/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Revisa tu correo.");
});

test("signed-in co-founder sees the dashboard, and pages carry a CSP", async ({ page }) => {
  await signIn(page);
  const res = await page.goto("/");
  expect(res?.headers()["content-security-policy"]).toContain("nonce-");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^Hola/);
  await expect(page.getByRole("group", { name: "Marca comercial" })).toBeVisible();
});

test("a prefetch header does not bypass the auth gate", async ({ request }) => {
  const res = await request.get("/api/anything", {
    headers: { Purpose: "prefetch", "Next-Router-Prefetch": "1" },
    maxRedirects: 0,
  });
  expect(res.status()).toBe(401);
});

test("a rejected session lands on the login page instead of looping", async ({ page }) => {
  await signIn(page);
  await page.goto("/login?error=SessionExpired");
  await expect(page).toHaveURL(/\/login\?error=SessionExpired/);
  await expect(page.getByText("Tu sesión ya no es válida.")).toBeVisible();
});
