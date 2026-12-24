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
/** The assistant's own app, let in with a key. */
async function appOf(page: Page, name: string, baseURL: string) {
  await page
    .getByRole("listitem")
    .filter({ hasText: name })
    .getByRole("button", { name: "Crear clave" })
    .click();
  const dialog = page.getByRole("dialog");
  const key = await dialog.getByLabel(`Clave de ${name}`).first().inputValue();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  const client = new Client({ name: "prueba", version: "1" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL("/api/mcp", baseURL), {
      requestInit: { headers: { Authorization: `Bearer ${key}` } },
    }),
  );
  return async (tool: string, args: Record<string, unknown> = {}) => {
    const res = await client.callTool({ name: tool, arguments: args });
    const [first] = res.content as { text: string }[];
    expect(res.isError, first.text).toBeFalsy();
    return JSON.parse(first.text);
  };
}
const office = (page: Page) => page.getByRole("region", { name: "Oficina virtual" });

test("ask Claude for something and watch it work in your own account", async ({
  page,
  baseURL,
}) => {
  await signIn(page);
  const name = `Claude ${uid()}`;
  await add(page, "claude", name);
  // What Claude does in the founder's account, once the ERP has started it there.
  const claude = await appOf(page, name, baseURL!);

  await page.goto("/");
  await office(page).getByRole("button", { name: "Pedirle algo" }).click();
  const chat = page.getByRole("region", { name: "Pídele algo a Claude" });
  await chat.getByRole("link", { name: "Conectar mi cuenta" }).click();
  await page.getByRole("button", { name: "Conectar mi cuenta" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Dirección (Fire URL)").fill("https://example.com/trig_1/fire");
  await dialog.getByLabel("Token").fill("sk-ant-oat01-stand-in-stand-in");
  await dialog.getByRole("button", { name: "Conectar mi cuenta" }).click();
  await expect(dialog.getByText(/Copia la dirección entera/)).toBeVisible();
  await dialog
    .getByLabel("Dirección (Fire URL)")
    .fill("https://api.anthropic.com/v1/claude_code/routines/trig_0123456789/fire");
  await dialog.getByRole("button", { name: "Conectar mi cuenta" }).click();
  await expect(page.getByText(/^Conectada desde el/)).toBeVisible();

  await page.goto("/");
  await office(page).getByRole("button", { name: "Pedirle algo" }).click();
  await expect(chat.getByText(/no puede borrar/i)).toBeVisible();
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
  await expect(chat.getByRole("link", { name: /Verlo en Claude/ })).toHaveAttribute(
    "href",
    /^https:\/\/claude\.ai\//,
  );
  const request = await claude("get_office_request");
  expect(request).toMatchObject({ waiting: true, request: `Crea una tarea: ${title}` });
  await claude("create_task", {
    title,
    assigneeId: request.from.founderId,
    dueDate: request.today.split(" ")[1],
  });
  await expect(bubble).toHaveText("Estoy trabajando en una tarea nueva");
  await claude("answer_office_request", { id: request.id, answer: "Hecho. Está en tu lista." });
  await expect(chat.getByText("Hecho. Está en tu lista.")).toBeVisible();
  await expect(office(page).getByText(/Estoy trabajando/)).toHaveCount(0);
  // The rest of the home page knows too.
  await expect(page.locator("main").getByRole("link", { name: title })).toBeVisible();
  await chat.getByRole("link", { name: "Tarea nueva" }).click();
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
  const muse = await appOf(page, name, baseURL!);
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
  await muse("list_tasks");
  await page.reload();
  await expect(office(page).getByText("Estoy trabajando en la lista de tareas")).toBeVisible();
  // Whoever is working doesn't join the party.
  await office(page).getByRole("button", { name: "¡Fiesta!" }).click();
  await expect(office(page).locator('[data-act="party"]')).toHaveCount(1);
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

test("the button starts a party, also with the chat open, and stops it", async ({ page }) => {
  await signIn(page);
  // Both sit still at this moment.
  await page.clock.setFixedTime(new Date("2027-01-12T09:00:16Z"));
  await page.goto("/");
  const party = office(page).locator('[data-act="party"]');
  const start = office(page).getByRole("button", { name: "¡Fiesta!" });
  // Muse may still be at work from the test before: then only Claude parties.
  const idle = await office(page).locator('[data-working="false"]').count();
  expect(idle).toBeGreaterThan(0);
  await start.click();
  await expect(party).toHaveCount(idle);
  await expect(office(page).getByText("¡Fiesta en la oficina!")).toBeVisible();
  await office(page).getByRole("button", { name: "Parar" }).click();
  await expect(party).toHaveCount(0);
  await office(page).getByRole("button", { name: "Pedirle algo" }).click();
  await start.click();
  await expect(party.first()).toBeVisible();
});
