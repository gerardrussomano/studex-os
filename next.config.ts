import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./i18n/request.ts");

/**
 * Cache Components is off on purpose: every screen in Studex OS is behind
 * authentication and reads the session, so nothing can be prerendered into a
 * static shell. Plain dynamic rendering keeps the auth checks simple and
 * explicit (see docs/DECISIONS.md).
 */
const nextConfig: NextConfig = {
  cacheComponents: false,
  poweredByHeader: false,
  typedRoutes: false,
  // Fonts the PDF renderer reads from disk at run time.
  // Bank statements are up to 4 MB; Vercel takes 4.5 MB a request.
  experimental: { serverActions: { bodySizeLimit: "4.5mb" } },
  outputFileTracingIncludes: {
    "/**": [
      "node_modules/@fontsource/*/files/*-latin*-normal.woff",
      "public/brand/studex/studex-logo.png",
    ],
  },
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
  async headers() {
    return [
      // Everything but the app's own file route, which PDF previews embed (same origin only).
      {
        source: "/((?!api/files/).*)",
        headers: [{ key: "X-Frame-Options", value: "DENY" }],
      },
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(self), microphone=(), geolocation=(), payment=()",
          },
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
        ],
      },
    ];
  },
};

export default withNextIntl(nextConfig);
