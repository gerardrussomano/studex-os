import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import { authConfig } from "@/auth.config";
import { isAllowedEmail, parseAllowList } from "@/lib/auth/allow-list";

const { auth } = NextAuth(authConfig);

/** Paths reachable without a session. Each one protects itself (token, secret or Auth.js). */
const PUBLIC_PREFIXES = [
  "/login",
  "/api/auth",
  "/api/cron", // Authorization: Bearer CRON_SECRET
  "/api/ical", // secret per-user token
  "/api/webhooks", // provider signature / lookup
  "/q/", // public quote accept link (token)
  "/firma/", // public contract link: sign, download, withdraw (token)
  "/desistir", // public withdrawal form; records a request, reveals nothing
  "/pay/", // public invoice payment link (token)
  "/legal/subprocessors",
  "/.well-known", // how assistants find the sign-in; holds nothing private
  "/api/oauth", // one-time codes and tokens of assistants
  "/api/mcp", // Authorization: Bearer <assistant's token>
  "/api/quiz", // the website's quiz: known names only, with limits
  "/api/guides", // the website's free guides: our own email only, with limits
  "/api/visits", // the website's daily totals: only adds one, returns nothing
];

function buildCsp(nonce: string, https: boolean): string {
  const isDev = process.env.NODE_ENV === "development";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    // React/Radix set inline style attributes; styles carry no script risk here.
    "style-src 'self' 'unsafe-inline'",
    // Files are private Blob objects served through our own routes, never public Blob URLs.
    "img-src 'self' blob: data: https://lh3.googleusercontent.com",
    "font-src 'self' data:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self' https://accounts.google.com",
    "frame-ancestors 'none'",
    "manifest-src 'self'",
    "worker-src 'self' blob:",
    ...(https ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}

export default auth((req) => {
  const { pathname, search } = req.nextUrl;
  const isPublic = PUBLIC_PREFIXES.some(
    (p) => pathname === p || pathname.startsWith(p.endsWith("/") ? p : `${p}/`),
  );
  // A token alone isn't enough: the address must still be on the allow-list.
  const signedIn = isAllowedEmail(
    req.auth?.user?.email,
    parseAllowList(process.env.ALLOWED_EMAILS),
  );

  if (!isPublic && !signedIn) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
    const url = new URL("/login", req.nextUrl.origin);
    if (pathname !== "/") url.searchParams.set("next", `${pathname}${search}`);
    return NextResponse.redirect(url);
  }
  // /login?error=… is always served, so a session the app rejects (user row
  // gone, address removed) can't bounce between /login and / forever.
  if (signedIn && pathname === "/login" && !req.nextUrl.searchParams.has("error")) {
    return NextResponse.redirect(new URL("/", req.nextUrl.origin));
  }

  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = buildCsp(nonce, req.nextUrl.protocol === "https:");
  const headers = new Headers(req.headers);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", csp);
  const res = NextResponse.next({ request: { headers } });
  // Stored files set their own, stricter policy (see app/api/files/[id]).
  if (!pathname.startsWith("/api/files/")) res.headers.set("Content-Security-Policy", csp);
  return res;
});

// Prefetches go through the proxy too: skipping them by header would let any
// request with "Purpose: prefetch" past the auth gate.
export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|brand/|icons/|fonts/|robots.txt|manifest.webmanifest|sw.js|offline.html).*)",
  ],
};
