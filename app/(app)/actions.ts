"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { signOut } from "@/lib/auth";
import { requireUser } from "@/lib/auth/session";

export async function signOutAction() {
  await signOut({ redirectTo: "/login" });
}

import { BRAND_FILTER_COOKIE } from "@/lib/brand-filter";
const brandFilterSchema = z.enum(["all", "studex", "faro"]);

/** Global trade-name filter (Studex / Faro / all), remembered per browser. */
export async function setBrandFilterAction(value: string) {
  await requireUser();
  const parsed = brandFilterSchema.parse(value);
  (await cookies()).set(BRAND_FILTER_COOKIE, parsed, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  revalidatePath("/", "layout");
}
