"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { markViewed, type SignError, signOnline } from "@/lib/agreements/service";
import { strokesSchema } from "@/lib/agreements/signature";
import { signedMoment } from "@/lib/agreements/labels";
import { withdrawByLink, withdrawPublicly } from "@/lib/agreements/withdrawal";
import { clientIp } from "@/lib/http-client-ip";
import { documentLanguages } from "@/lib/i18n/documents";
import { rateLimit } from "@/lib/rate-limit";

const token = z.string().max(100);
/** The address is only used to slow down robots. It isn't kept with the signature. */
const allowed = async (what: string, times: number) =>
  rateLimit(`${what}:${await clientIp()}`, times, 600);

/** From the browser, not from the page itself: mail scanners also open links. */
export async function viewedAction(input: unknown): Promise<void> {
  const v = token.safeParse(input);
  if (v.success && (await allowed("viewed", 60))) await markViewed(v.data);
}

const signSchema = z.object({
  token,
  typedName: z
    .string()
    .trim()
    .min(5)
    .max(120)
    .regex(/\S\s+\S/),
  accepted: z.array(z.string().max(20)).max(5),
  strokes: strokesSchema,
  documentSha256: z.string().max(64),
});
export type SignResult = SignError | "busy" | "unexpected" | null;
export async function signAction(input: unknown): Promise<SignResult> {
  if (!(await allowed("sign", 20))) return "busy";
  const v = signSchema.safeParse(input);
  if (!v.success) {
    const field = v.error.issues[0]?.path[0];
    return field === "typedName" ? "name" : field === "strokes" ? "signature" : "unexpected";
  }
  const error = await signOnline(v.data.token, v.data);
  if (!error) revalidatePath(`/firma/${v.data.token}`);
  return error;
}

const who = {
  name: z.string().trim().min(3).max(120),
  email: z.string().trim().toLowerCase().email().max(254),
};
export type WithdrawField = "name" | "email" | "reference";
export type WithdrawResult =
  | { ok: true; at: string; receipt: boolean; late: boolean }
  | { ok: false; error: WithdrawField | "busy" | "unexpected" };
const wrong = (e: z.ZodError): WithdrawResult => {
  const field = e.issues[0]?.path[0];
  return {
    ok: false,
    error: field === "name" || field === "email" || field === "reference" ? field : "unexpected",
  };
};

export async function withdrawAction(input: unknown): Promise<WithdrawResult> {
  if (!(await allowed("withdraw", 10))) return { ok: false, error: "busy" };
  const v = z.object({ token, ...who }).safeParse(input);
  if (!v.success) return wrong(v.error);
  const done = await withdrawByLink(v.data.token, v.data);
  if (!done) return { ok: false, error: "unexpected" };
  revalidatePath(`/firma/${v.data.token}`);
  return {
    ok: true,
    at: signedMoment(done.row.receivedAt, done.language),
    receipt: done.receipt,
    late: done.row.inTime === false,
  };
}
/** The same answer whether or not the contract exists. */
export async function withdrawPubliclyAction(input: unknown): Promise<WithdrawResult> {
  if (!(await allowed("withdraw", 10))) return { ok: false, error: "busy" };
  const v = z
    .object({
      ...who,
      reference: z.string().trim().min(3).max(200),
      language: z.enum(documentLanguages),
    })
    .safeParse(input);
  if (!v.success) return wrong(v.error);
  const done = await withdrawPublicly(v.data);
  return {
    ok: true,
    at: signedMoment(done.row.receivedAt, v.data.language),
    receipt: done.receipt,
    late: false,
  };
}
