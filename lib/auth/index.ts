import "server-only";
import NextAuth from "next-auth";
import Resend from "next-auth/providers/resend";
import Credentials from "next-auth/providers/credentials";
import { DrizzleAdapter } from "@auth/drizzle-adapter";
import { eq } from "drizzle-orm";
import { timingSafeEqual } from "node:crypto";
import { authConfig } from "@/auth.config";
import { db } from "@/lib/db";
import { accounts, sessions, users, verificationTokens } from "@/db/schema";
import { authMethods, env } from "@/lib/env";
import { isAllowedEmail, normaliseEmail } from "./allow-list";
import { sendMagicLinkEmail } from "@/lib/email/magic-link";
import { rateLimit } from "@/lib/rate-limit";

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

/** Test-only provider for Playwright. Enabled only when E2E_AUTH_SECRET is set (refused in production by lib/env). */
const e2eProvider = env().E2E_AUTH_SECRET
  ? [
      Credentials({
        id: "e2e",
        name: "E2E",
        credentials: { email: {}, secret: {} },
        async authorize(creds) {
          const secret = env().E2E_AUTH_SECRET;
          const email = normaliseEmail(typeof creds?.email === "string" ? creds.email : null);
          const given = typeof creds?.secret === "string" ? creds.secret : "";
          if (!secret || !email || !safeEqual(given, secret)) return null;
          if (!isAllowedEmail(email, env().ALLOWED_EMAILS)) return null;
          const [existing] = await db.select().from(users).where(eq(users.email, email));
          const user =
            existing ??
            (
              await db
                .insert(users)
                .values({ email, name: email.split("@")[0] })
                .returning()
            )[0];
          return { id: user.id, email: user.email, name: user.name };
        },
      }),
    ]
  : [];

/** Magic link through Resend, only when authMethods() says it's on. */
const magicLinkProvider = authMethods(env()).magicLink
  ? [
      Resend({
        from: env().EMAIL_FROM,
        maxAge: 15 * 60,
        async sendVerificationRequest({ identifier, url }) {
          // Last line of defence, whichever entry point asked for the link: at most
          // 5 emails per address per hour. Over the limit nothing is sent (silently,
          // so the response doesn't reveal anything).
          if (!(await rateLimit(`auth:send:${identifier.toLowerCase()}`, 5, 60 * 60))) return;
          await sendMagicLinkEmail({ to: identifier, url });
        },
      }),
    ]
  : [];

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  adapter: DrizzleAdapter(db, {
    usersTable: users,
    accountsTable: accounts,
    sessionsTable: sessions,
    verificationTokensTable: verificationTokens,
  }),
  providers: [...authConfig.providers, ...magicLinkProvider, ...e2eProvider],
});
