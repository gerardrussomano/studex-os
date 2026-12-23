import type { NextAuthConfig } from "next-auth";
import Google from "next-auth/providers/google";
import { isAllowedEmail, parseAllowList } from "@/lib/auth/allow-list";

/**
 * Edge-safe part of the Auth.js config (no database imports), shared by the
 * proxy and the full config in lib/auth. Only the two addresses in
 * ALLOWED_EMAILS can ever get a session.
 */
export const authConfig = {
  pages: { signIn: "/login", verifyRequest: "/login/check-email", error: "/login" },
  session: { strategy: "jwt", maxAge: 60 * 60 * 24 * 30 },
  trustHost: true,
  providers: [Google({ allowDangerousEmailAccountLinking: true })],
  callbacks: {
    signIn({ user, profile, account }) {
      const allow = parseAllowList(process.env.ALLOWED_EMAILS);
      const email = user?.email ?? profile?.email;
      if (!isAllowedEmail(email, allow)) return false;
      if (account?.provider === "google" && profile && profile.email_verified === false)
        return false;
      return true;
    },
    jwt({ token, user }) {
      if (user?.id) token.sub = user.id;
      return token;
    },
    session({ session, token }) {
      if (session.user && token.sub) session.user.id = token.sub;
      return session;
    },
    authorized({ auth }) {
      const allow = parseAllowList(process.env.ALLOWED_EMAILS);
      return Boolean(auth?.user && isAllowedEmail(auth.user.email, allow));
    },
  },
} satisfies NextAuthConfig;
