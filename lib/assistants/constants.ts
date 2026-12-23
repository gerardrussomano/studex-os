export const ASSISTANT_KINDS = ["claude", "muse", "other"] as const;
export type AssistantKind = (typeof ASSISTANT_KINDS)[number];

/** Hosts we know belong to an assistant's own app. Any other gets a warning before approval. */
const KNOWN: Record<string, AssistantKind> = {
  "claude.ai": "claude",
  "claude.com": "claude",
  "meta.ai": "muse",
  "www.meta.ai": "muse",
};
const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

export interface Destination {
  host: string;
  /** It goes to a program on the person's own computer. */
  local: boolean;
  known: AssistantKind | null;
}
export function destinationOf(uri: string): Destination {
  const { host, hostname } = new URL(uri);
  return { host, local: LOOPBACK.has(hostname), known: KNOWN[host] ?? null };
}
export const isKnownOrigin = (origin: string) =>
  URL.canParse(origin) &&
  new URL(origin).protocol === "https:" &&
  destinationOf(origin).known !== null;

/** https, or a program on the person's own computer. No fragments, no user:password@. */
export function isRedirectUri(uri: string): boolean {
  if (uri.length > 500 || !URL.canParse(uri)) return false;
  const u = new URL(uri);
  if (u.hash || uri.includes("#") || u.username || u.password) return false;
  return u.protocol === "https:" || (u.protocol === "http:" && LOOPBACK.has(u.hostname));
}

/** Exact match; on the person's own computer the port may differ (RFC 8252, 7.3). */
export function redirectAllowed(registered: readonly string[], uri: string): boolean {
  if (!isRedirectUri(uri)) return false;
  if (registered.includes(uri)) return true;
  const portless = (v: string) => {
    const u = new URL(v);
    u.port = "";
    return u.href;
  };
  return (
    new URL(uri).protocol === "http:" &&
    registered.some((r) => new URL(r).protocol === "http:" && portless(r) === portless(uri))
  );
}
