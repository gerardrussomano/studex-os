/** Pure helpers for the two-email allow-list (unit-tested). */
export function normaliseEmail(email: string | null | undefined): string | null {
  if (!email) return null;
  const e = email.trim().toLowerCase();
  return e.length ? e : null;
}

export function parseAllowList(raw: string | undefined): string[] {
  return (raw ?? "")
    .split(",")
    .map((e) => normaliseEmail(e))
    .filter((e): e is string => Boolean(e));
}

export function isAllowedEmail(
  email: string | null | undefined,
  allowList: readonly string[],
): boolean {
  const e = normaliseEmail(email);
  return e !== null && allowList.includes(e);
}
