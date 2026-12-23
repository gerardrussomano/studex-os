import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { auth } from "./index";
import { db } from "@/lib/db";
import { assistants, users } from "@/db/schema";
import { env } from "@/lib/env";
import { isAllowedEmail } from "./allow-list";

export interface CurrentUser {
  id: string;
  email: string;
  name: string | null;
  initials: string;
  locale: "es" | "ca" | "en";
  keyboardShortcuts: boolean;
}

export function initialsOf(name: string | null | undefined, email: string): string {
  const source = name?.trim() || email.split("@")[0];
  const parts = source.split(/[\s._-]+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0][0] + parts[1][0] : source.slice(0, 2);
  return letters.toUpperCase();
}

/** Returns the signed-in co-founder or null. Re-checks the allow-list on every call. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const session = await auth();
  const id = session?.user?.id;
  if (!id || !isAllowedEmail(session.user?.email, env().ALLOWED_EMAILS)) return null;
  const [row] = await db.select().from(users).where(eq(users.id, id));
  if (!row || !isAllowedEmail(row.email, env().ALLOWED_EMAILS)) return null;
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    initials: row.initials ?? initialsOf(row.name, row.email),
    locale: row.locale,
    keyboardShortcuts: row.keyboardShortcuts,
  };
});

/** Use at the top of every page, server action and route handler. */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  // The error flag makes the proxy serve /login even though a (rejected) token exists.
  if (!user) redirect("/login?error=SessionExpired");
  return user;
}

/** For route handlers: throws a 401-able error instead of redirecting. */
export class UnauthorizedError extends Error {
  constructor() {
    super("Unauthorized");
  }
}
export async function requireUserOrThrow(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) throw new UnauthorizedError();
  return user;
}

/** Both co-founders (for "mine / the other person's / both" filters and assignees). */
export const getTeam = cache(async () => {
  const rows = await db.select().from(users).orderBy(asc(users.createdAt));
  return rows
    .filter((u) => isAllowedEmail(u.email, env().ALLOWED_EMAILS))
    .map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      initials: u.initials ?? initialsOf(u.name, u.email),
    }));
});

/**
 * Everyone whose name can appear next to a record: the founders and the
 * assistants, also those removed since. Never for choosing who does something.
 */
export const getPeople = cache(async () => {
  const [team, helpers] = await Promise.all([
    getTeam(),
    db
      .select({ id: users.id, name: users.name, email: users.email })
      .from(assistants)
      .innerJoin(users, eq(users.id, assistants.userId)),
  ]);
  return [...team, ...helpers];
});
