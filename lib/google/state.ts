import "server-only";
import { env } from "@/lib/env";

/** Proves that the person coming back from Google is the one we sent there. */
export const STATE_COOKIE = {
  name: "studex_google_state",
  options: () => ({
    httpOnly: true,
    // Coming back from Google is a link from another site: "strict" would drop it.
    sameSite: "lax" as const,
    secure: env().APP_URL.startsWith("https:"),
    path: "/api/google",
    maxAge: 600,
  }),
};
