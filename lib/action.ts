import "server-only";
import { revalidatePath } from "next/cache";
import type { z } from "zod";
import { type CurrentUser, requireUser } from "@/lib/auth/session";
import { zodFieldErrors } from "@/lib/company/schemas";
import { UserError } from "@/lib/errors";

export type FormResult =
  | { ok: true; redirectTo?: string; message?: string; warning?: boolean; data?: unknown }
  | {
      ok: false;
      fieldErrors?: Record<string, string>;
      formError?: string;
      values?: Record<string, string>;
    };

type Success = Omit<Extract<FormResult, { ok: true }>, "ok"> | void;

/**
 * Every mutation goes through here: session check, Zod validation, then the
 * service. Expected problems (UserError) become a message; anything else is
 * a bug and surfaces as an error.
 */
export function action<S extends z.ZodType>(
  schema: S,
  run: (input: z.output<S>, user: CurrentUser) => Promise<Success>,
): (input: unknown) => Promise<FormResult> {
  return async (input) => {
    const user = await requireUser();
    const parsed = schema.safeParse(input);
    if (!parsed.success) return { ok: false, fieldErrors: zodFieldErrors(parsed.error) };
    try {
      const res = await run(parsed.data, user);
      // Two users, dynamic pages: refresh everything rather than track paths.
      revalidatePath("/", "layout");
      return { ok: true, ...(res ?? {}) };
    } catch (e) {
      if (e instanceof UserError)
        return e.field
          ? { ok: false, fieldErrors: { [e.field]: e.message }, values: e.values }
          : { ok: false, formError: e.message };
      throw e;
    }
  };
}
