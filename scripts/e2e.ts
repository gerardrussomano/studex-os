/**
 * Runs the browser tests against the current build in isolated stacks, side by
 * side: each has its own database (cloned from a seeded template) and server,
 * so tests can't disturb each other or the development data.
 *
 *   pnpm build && pnpm test:e2e [-- playwright arguments, e.g. a file name]
 *
 * Creates and drops databases named studex_e2e_*, on the local server only.
 */
import "dotenv/config";
import { spawn } from "node:child_process";
import postgres from "postgres";
import { scriptedClaude, startFakeClaude } from "../tests/helpers/fake-claude";

const base = new URL(process.env.DATABASE_URL ?? "");
if (!["localhost", "127.0.0.1"].includes(base.hostname))
  throw new Error("e2e: DATABASE_URL must be a local database");
const urlFor = (name: string) => Object.assign(new URL(base), { pathname: `/${name}` }).toString();
const extra = process.argv.slice(2).filter((a) => a !== "--");
const files = extra.some((a) => !a.startsWith("-"));
const stacks = ["desktop", "mobile"].flatMap((project) =>
  files ? [{ project, shard: "1/1" }] : ["1/2", "2/2"].map((shard) => ({ project, shard })),
);

function run(cmd: string, args: string[], env: Record<string, string>, label?: string) {
  return new Promise<number>((resolve) => {
    const child = spawn(cmd, args, { env: { ...process.env, ...env }, stdio: "pipe" });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    child.on("close", (code) => {
      if (label || code) console.log(`\n── ${label ?? args.join(" ")}\n${out.trim()}`);
      resolve(code ?? 1);
    });
  });
}

async function main() {
  const admin = postgres(urlFor("postgres"), { max: 1, onnotice: () => {} });
  const names = ["studex_e2e_tpl", ...stacks.map((_, i) => `studex_e2e_${i + 1}`)];
  const drop = async () => {
    for (const n of names) await admin.unsafe(`DROP DATABASE IF EXISTS ${n} WITH (FORCE)`);
  };
  // Nobody calls the real Claude from a test.
  const claude = await startFakeClaude(scriptedClaude);
  try {
    await drop();
    await admin.unsafe(`CREATE DATABASE ${names[0]}`);
    const tpl = { DATABASE_URL: urlFor(names[0]), DATABASE_URL_UNPOOLED: urlFor(names[0]) };
    for (const script of ["db:migrate", "db:seed", "db:seed:demo"])
      if (await run("pnpm", ["-s", script], tpl)) return 1;
    for (const n of names.slice(1)) await admin.unsafe(`CREATE DATABASE ${n} TEMPLATE ${names[0]}`);
    const codes = await Promise.all(
      stacks.map(({ project, shard }, i) =>
        run(
          "pnpm",
          [
            "exec",
            "playwright",
            "test",
            "--trace",
            "off",
            "--reporter=line",
            `--project=${project}`,
            `--shard=${shard}`,
            `--output=test-results/${i + 1}`,
            ...extra,
          ],
          {
            DATABASE_URL: urlFor(names[i + 1]),
            DATABASE_URL_UNPOOLED: urlFor(names[i + 1]),
            E2E_PORT: String(3101 + i),
            APP_URL: `http://localhost:${3101 + i}`,
            AUTH_URL: `http://localhost:${3101 + i}`,
            E2E_ISOLATED: "1",
            E2E_GOOGLE_URL: `http://localhost:${3201 + i}`,
            AUTH_GOOGLE_ID: "e2e",
            AUTH_GOOGLE_SECRET: "e2e",
            // Emails are printed by the server, never sent.
            RESEND_API_KEY: "",
            ANTHROPIC_API_KEY: "",
            NEON_AI_GATEWAY_TOKEN: "stand-in",
            NEON_AI_GATEWAY_BASE_URL: claude.url,
          },
          `${project} ${shard}`,
        ),
      ),
    );
    return Math.max(...codes);
  } finally {
    await claude.stop();
    await drop();
    await admin.end();
  }
}
main().then((code) => process.exit(code));
