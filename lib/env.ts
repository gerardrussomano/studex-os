import { z } from "zod";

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
  /** Test-only sign-in (Playwright). Refused on any Vercel deployment. */
  E2E_AUTH_SECRET: z.string().min(32, "E2E_AUTH_SECRET must be at least 32 characters").optional(),
});

export type Env = z.infer<typeof schema>;
let cached: Env | undefined;

export function env(): Env {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid environment: ${issues}`);
  }
  const onVercel = Boolean(process.env.VERCEL);
  if (parsed.data.E2E_AUTH_SECRET && onVercel) {
    throw new Error("E2E_AUTH_SECRET must never be set on a Vercel deployment");
  }
  // Without a key, emails (magic links included) would be written to the logs.
  if (!parsed.data.RESEND_API_KEY && onVercel) {
    throw new Error("RESEND_API_KEY is required on Vercel deployments");
  }
  cached = parsed.data;
  return cached;
}
