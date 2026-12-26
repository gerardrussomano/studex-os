import { z } from "zod";
import { deployEnv } from "./deploy-env";

/**
 * Server environment, validated once. Never import this from client code:
 * nothing here is NEXT_PUBLIC_*, so secrets stay on the server.
 */
const schema = z.object({
  DATABASE_URL: z.string().url(),
  DATABASE_URL_UNPOOLED: z.string().url().optional(),
  AUTH_SECRET: z.string().min(32, "AUTH_SECRET must be at least 32 characters"),
  AUTH_URL: z.string().url().optional(),
  AUTH_GOOGLE_ID: z.string().optional(),
  AUTH_GOOGLE_SECRET: z.string().optional(),
  /** Exactly the co-founders' addresses, comma separated. */
  ALLOWED_EMAILS: z
    .string()
    .min(3)
    .transform((s) =>
      s
        .split(",")
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean),
    )
    .pipe(z.array(z.string().email()).min(1).max(2)),
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().default("Studex OS <no-reply@studexconsulting.eu>"),
  BLOB_READ_WRITE_TOKEN: z.string().optional(),
  ANTHROPIC_API_KEY: z.string().optional(),
  MOLLIE_API_KEY: z.string().optional(),
  CRON_SECRET: z.string().optional(),
  APP_URL: z.string().url().default("http://localhost:3000"),
  /** The public website: its quiz, guide requests and visit totals come in here. */
  SITE_URL: z.string().url().default("https://studexconsulting.eu"),
  /** Test-only sign-in (Playwright). Refused on any Vercel deployment. */
  E2E_AUTH_SECRET: z.string().min(32, "E2E_AUTH_SECRET must be at least 32 characters").optional(),
  /** Test-only stand-in for api.anthropic.com. Refused on any Vercel deployment. */
  E2E_CLAUDE_URL: z.string().url().optional(),
  /** Test-only server in Google's place (browser tests). Refused on any Vercel deployment. */
  E2E_GOOGLE_URL: z.string().url().optional(),
});

export type Env = z.infer<typeof schema>;
let cached: Env | undefined;

/**
 * Validates an environment. Empty values count as unset, so a copied
 * .env.example (`KEY=`) behaves like a missing optional key and a missing
 * required one is reported as such.
 */
export function parseEnv(source: Record<string, string | undefined>): Env {
  const cleaned = Object.fromEntries(
    Object.entries(deployEnv(source)).filter(([, v]) => v !== undefined && v.trim() !== ""),
  );
  const parsed = schema.safeParse(cleaned);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid environment: ${issues}`);
  }
  const onVercel = Boolean(cleaned.VERCEL);
  for (const key of ["E2E_AUTH_SECRET", "E2E_CLAUDE_URL", "E2E_GOOGLE_URL"] as const)
    if (parsed.data[key] && onVercel)
      throw new Error(`${key} must never be set on a Vercel deployment`);
  return parsed.data;
}

/**
 * Which sign-in methods are switched on. The magic link needs Resend on any
 * Vercel deployment: without a key the email (and its sign-in link) would
 * only be printed to the logs, so the method is off instead. Google needs its
 * OAuth client.
 */
export function authMethods(e: Env, onVercel = Boolean(process.env.VERCEL)) {
  return {
    magicLink: Boolean(e.RESEND_API_KEY) || !onVercel,
    google: Boolean(e.AUTH_GOOGLE_ID && e.AUTH_GOOGLE_SECRET),
  };
}

export function env(): Env {
  cached ??= parseEnv(process.env);
  return cached;
}
