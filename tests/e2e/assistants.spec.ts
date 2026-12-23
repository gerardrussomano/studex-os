import {
  auth,
  Client,
  type OAuthClientProvider,
  type OAuthTokens,
  type StoredOAuthClientInformation,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import { expect, test } from "@playwright/test";
import { signIn, uid } from "./helpers";

const CALLBACK = "https://claude.ai/api/mcp/auth_callback";
const text = (r: unknown) => (r as { content: { text: string }[] }).content[0].text;

/** What an assistant's own app keeps while it signs in. */
class Keychain implements OAuthClientProvider {
  url?: URL;
  info?: StoredOAuthClientInformation;
  stored?: OAuthTokens;
  verifier = "";
  redirectUrl = CALLBACK;
  clientMetadata = { client_name: "Claude", redirect_uris: [CALLBACK] };
  state = () => "estado-1";
  clientInformation = () => this.info;
  saveClientInformation = (i: StoredOAuthClientInformation) => void (this.info = i);
  tokens = () => this.stored;
  saveTokens = (t: OAuthTokens) => void (this.stored = t);
  redirectToAuthorization = (u: URL) => void (this.url = u);
  saveCodeVerifier = (v: string) => void (this.verifier = v);
  codeVerifier = () => this.verifier;
}

test("Claude asks for access, a founder allows it, and it adds a task", async ({
  page,
  baseURL,
}) => {
  const server = new URL("/api/mcp", baseURL);
  const keys = new Keychain();
  expect(await auth(keys, { serverUrl: server })).toBe("REDIRECT");

  // The founder isn't signed in yet: the request survives the sign-in page.
  await page.goto(keys.url!.href);
  await expect(page).toHaveURL(/\/login\?next=%2Fconnect/);
  await signIn(page);
  await page.route(`${CALLBACK}**`, (r) => r.fulfill({ body: "de vuelta" }));
  await page.goto(keys.url!.href);
  await expect(page.getByText("claude.ai", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Con qué nombre entra")).toHaveValue(/^claude$|-/);
  await page.getByLabel("Con qué nombre entra").selectOption("claude");
  await page.getByRole("button", { name: "Permitir", exact: true }).click();
  await page.waitForURL(`${CALLBACK}**`);
  const back = new URL(page.url()).searchParams;
  expect(back.get("state")).toBe("estado-1");
  expect(back.get("iss")).toBe(new URL(baseURL!).origin);
  expect(
    await auth(keys, {
      serverUrl: server,
      authorizationCode: back.get("code")!,
      iss: back.get("iss")!,
    }),
  ).toBe("AUTHORIZED");

  // Older and newer versions of the protocol.
  const title = `Tarea ${uid()}`;
  for (const mode of ["legacy", "auto"] as const) {
    const client = new Client({ name: "prueba", version: "1" }, { versionNegotiation: { mode } });
    await client.connect(new StreamableHTTPClientTransport(server, { authProvider: keys }));
    const { tools } = await client.listTools();
    expect(tools.length).toBeGreaterThan(15);
    const options = JSON.parse(text(await client.callTool({ name: "get_options", arguments: {} })));
    const res = await client.callTool({
      name: "create_task",
      arguments: { title: `${title} ${mode}`, assigneeId: options.founders[0].id },
    });
    expect(res.isError).toBeFalsy();
    const { url } = JSON.parse(text(res));
    await page.goto(new URL(url).pathname);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(`${title} ${mode}`);
    await expect(page.getByText("Claude").first()).toBeVisible();
    // What a founder does alone isn't there.
    const no = await client.callTool({ name: "delete_task", arguments: {} }).catch((e) => e);
    expect(JSON.stringify(no) + String(no)).toMatch(/not found|unknown/i);
    await client.close();
  }

  // Its access can be renewed, and ends when it is removed.
  const before = keys.stored!;
  expect(await auth(keys, { serverUrl: server })).toBe("AUTHORIZED");
  expect(keys.stored!.access_token).not.toBe(before.access_token);
  await page.goto("/settings/assistants");
  await expect(page.getByText("Tarea nueva").first()).toBeVisible();
  const row = page.getByRole("listitem").filter({ hasText: "Conectado" }).first();
  await row.getByRole("button", { name: "Quitar" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Quitar" }).click();
  await expect(page.getByText("Asistente quitado.")).toBeVisible();
  const after = await page.request.post(server.href, {
    headers: { Authorization: `Bearer ${keys.stored!.access_token}` },
    data: {},
  });
  expect(after.status()).toBe(401);
});

test("a key for apps without a sign-in screen, for looking only", async ({ page, baseURL }) => {
  await signIn(page);
  await page.goto("/settings/assistants");
  await page.getByRole("button", { name: "Añadir asistente" }).click();
  const name = `Muse ${uid()}`;
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Qué asistente es").selectOption("muse");
  await dialog.getByLabel("Nombre").fill(name);
  await dialog.getByLabel(/Puede añadir/).uncheck();
  await dialog.getByRole("button", { name: "Añadir asistente" }).click();
  const row = page.getByRole("listitem").filter({ hasText: name });
  await expect(row).toContainText("Solo consulta");
  await row.getByRole("button", { name: "Crear clave" }).click();
  const key = await page.getByRole("dialog").getByLabel(`Clave de ${name}`).first().inputValue();
  await page.keyboard.press("Escape");
  await expect(row).toContainText("Con clave hasta");
  await expect(page.getByText(key)).toHaveCount(0);

  const client = new Client({ name: "prueba", version: "1" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL("/api/mcp", baseURL), {
      requestInit: { headers: { Authorization: `Bearer ${key}` } },
    }),
  );
  const { tools } = await client.listTools();
  expect(tools.map((t) => t.name)).toContain("search");
  expect(tools.every((t) => t.annotations?.readOnlyHint)).toBe(true);
  await client.close();
  // The public list says so while Muse has access.
  await page.goto("/legal/subprocessors");
  await expect(page.getByText("Meta (Muse)")).toBeVisible();
});

test("a connection that isn't right goes nowhere", async ({ page, request, baseURL }) => {
  const no = await request.post("/api/mcp", { data: {} });
  expect(no.status()).toBe(401);
  expect(no.headers()["www-authenticate"]).toBe(
    `Bearer resource_metadata="${new URL(baseURL!).origin}/.well-known/oauth-protected-resource/api/mcp"`,
  );
  const bad = await request.post("/api/oauth/register", {
    data: { client_name: "x", redirect_uris: ["http://evil.example/cb"] },
  });
  expect(bad.status()).toBe(400);
  const reg = await request.post("/api/oauth/register", {
    data: { client_name: "Claude <b>", redirect_uris: ["https://evil.example/cb"] },
  });
  const { client_id, client_name } = await reg.json();
  expect(client_name).toBe("Claude b");
  const ask = (o: Record<string, string>) =>
    `/connect?${new URLSearchParams({
      client_id,
      redirect_uri: "https://evil.example/cb",
      response_type: "code",
      code_challenge: "a".repeat(43),
      code_challenge_method: "S256",
      state: "x",
      ...o,
    })}`;
  await signIn(page);
  await page.goto(ask({}));
  await expect(page.getByText("evil.example", { exact: true })).toBeVisible();
  await expect(page.getByText(/No reconocemos esta dirección/)).toBeVisible();
  await expect(page.getByRole("link", { name: "No permitir" })).toHaveAttribute(
    "href",
    /^https:\/\/evil\.example\/cb\?error=access_denied/,
  );
  const gone = await request.post("/api/oauth/token", {
    form: {
      grant_type: "refresh_token",
      refresh_token: "x",
      client_id: "00000000-0000-4000-8000-000000000000",
    },
  });
  expect((await gone.json()).error).toBe("invalid_client");
  await page.goto(ask({ redirect_uri: "https://other.example/cb" }));
  await expect(page.getByText("Este enlace de conexión no vale.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Permitir" })).toHaveCount(0);
});
