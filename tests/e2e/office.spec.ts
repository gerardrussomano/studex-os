import { expect, type Page, test } from "@playwright/test";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { signIn, uid } from "./helpers";

async function add(page: Page, kind: "claude" | "muse", name: string) {
  await page.goto("/settings/assistants");
  await page.getByRole("button", { name: "Añadir asistente" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Qué asistente es").selectOption(kind);
  await dialog.getByLabel("Nombre").fill(name);
  await dialog.getByRole("button", { name: "Añadir asistente" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: name })).toBeVisible();
}
const office = (page: Page) => page.getByRole("region", { name: "Oficina virtual" });

test("ask Claude for something and watch it work", async ({ page }) => {
  await signIn(page);
  await add(page, "claude", `Claude ${uid()}`);
  await page.goto("/");
  await expect(office(page).getByText(/Estoy trabajando/)).toHaveCount(0);
  await office(page).getByRole("button", { name: "Pedirle algo" }).click();
  const chat = page.getByRole("region", { name: "Pídele algo a Claude" });
  await expect(
    chat.getByText(/no puede borrar/i).or(chat.getByRole("article").first()),
  ).toBeVisible();
  const title = `Llamar a la universidad ${uid()}`;
  const field = chat.getByLabel("Tu encargo");
  await expect(field).toBeFocused();
  await field.fill(`Crea una tarea: ${title}`);
  // Nothing lies over the button: on a phone the menu and the + button float below.
  const ask = chat.getByRole("button", { name: "Pedir" });
  await expect
    .poll(() =>
      ask.evaluate((el) => {
        const { x, y, width, height } = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(x + width / 2, y + height / 2));
      }),
    )
    .toBe(true);
  await field.press("Enter");

  const bubble = office(page).getByRole("status").first();
  await expect(bubble).toHaveText(/Estoy trabajando en un encargo de Ana/);
  await expect(ask).toBeDisabled();
  await expect(bubble).toHaveText("Estoy trabajando en una tarea nueva");
  await expect(chat.getByText("Hecho. La tarea está en tu lista.").last()).toBeVisible();
  await expect(office(page).getByText(/Estoy trabajando/)).toHaveCount(0);
  // The rest of the home page knows too.
  await expect(page.locator("main").getByRole("link", { name: title })).toBeVisible();
  await chat.getByRole("link", { name: "Tarea nueva" }).last().click();
  await expect(page.getByText(title).first()).toBeVisible();
});

test("Muse opens in its own tab, and its bubble shows what it does here", async ({
  page,
  context,
  baseURL,
}) => {
  await signIn(page);
  const name = `Muse ${uid()}`;
  await add(page, "muse", name);
  await page
    .getByRole("listitem")
    .filter({ hasText: name })
    .getByRole("button", { name: "Crear clave" })
    .click();
  const key = await page.getByRole("dialog").getByLabel(`Clave de ${name}`).first().inputValue();
  await context.route("https://muse.ai/**", (r) => r.fulfill({ body: "Muse" }));
  await page.goto("/");
  const [tab] = await Promise.all([
    context.waitForEvent("page"),
    office(page)
      .getByRole("link", { name: /Abrir Muse/ })
      .click(),
  ]);
  await expect(tab).toHaveURL("https://muse.ai/");
  expect(await tab.evaluate(() => window.opener)).toBeNull();
  await tab.close();

  const client = new Client({ name: "prueba", version: "1" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL("/api/mcp", baseURL), {
      requestInit: { headers: { Authorization: `Bearer ${key}` } },
    }),
  );
  await client.callTool({ name: "list_tasks", arguments: {} });
  await client.close();
  await page.reload();
  await expect(office(page).getByText("Estoy trabajando en la lista de tareas")).toBeVisible();
});

test("only for the founders", async ({ request }) => {
  expect((await request.get("/api/office")).status()).toBe(401);
});

test("without work they have breaks, and stop when you open the chat", async ({ page }) => {
  await signIn(page);
  // A joke of Claude's (lib/office/breaks.ts)
  await page.clock.setFixedTime(new Date("2027-01-12T09:00:02Z"));
  await page.goto("/");
  const joke = office(page).getByText("Estoy pensando. Vale, estoy mirando por la ventana.");
  await expect(joke).toBeVisible();
  await expect(office(page).locator('[data-act="joke"]')).toHaveCount(1);
  await office(page).getByRole("button", { name: "Pedirle algo" }).click();
  await expect(joke).toHaveCount(0);
  await expect(office(page).locator("[data-act]")).toHaveCount(0);
});
