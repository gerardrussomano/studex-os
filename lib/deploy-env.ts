/**
 * A trial deployment (VERCEL_ENV "preview") only ever uses its own database.
 * The production address is in its environment too, and building runs the
 * migrations, so without this a pushed branch would change the real data.
 */
export function deployEnv(
  source: Record<string, string | undefined>,
): Record<string, string | undefined> {
  if (source.VERCEL_ENV !== "preview") return source;
  const url = source.PREVIEW_DATABASE_URL?.trim();
  const direct = source.PREVIEW_DATABASE_URL_UNPOOLED?.trim() || url;
  if (!url || !direct)
    throw new Error(
      "PREVIEW_DATABASE_URL is not set: a preview never uses the production database",
    );
  // Neon's pooled address is the direct one plus "-pooler".
  const place = (u: string) => {
    const { hostname, pathname } = new URL(u);
    return hostname.replace("-pooler.", ".") + pathname;
  };
  const real = [source.DATABASE_URL, source.DATABASE_URL_UNPOOLED].flatMap((u) =>
    u?.trim() ? [place(u)] : [],
  );
  if ([url, direct].some((u) => real.includes(place(u))))
    throw new Error("PREVIEW_DATABASE_URL is the production database");
  return {
    ...source,
    DATABASE_URL: url,
    DATABASE_URL_UNPOOLED: direct,
    APP_URL:
      source.APP_URL?.trim() ||
      (source.VERCEL_BRANCH_URL ? `https://${source.VERCEL_BRANCH_URL}` : undefined),
    // Trial data is made up, but the addresses in it may exist.
    RESEND_API_KEY: undefined,
    MOLLIE_API_KEY: undefined,
  };
}
