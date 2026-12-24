import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { UserError } from "@/lib/errors";
import { finishConnect } from "@/lib/google/connection";
import { STATE_COOKIE } from "@/lib/google/state";

/** Google sends the person back here. */
export async function GET(req: Request) {
  const user = await requireUser();
  const q = new URL(req.url).searchParams;
  const jar = await cookies();
  const expected = jar.get(STATE_COOKIE.name)?.value;
  jar.set(STATE_COOKIE.name, "", { ...STATE_COOKIE.options(), maxAge: 0 });
  redirect(`/settings/calendar?${await finish(user.id, q, expected)}`);
}

async function finish(userId: string, q: URLSearchParams, expected: string | undefined) {
  const code = q.get("code");
  if (!expected || q.get("state") !== expected) return "error=state";
  if (!code) return "error=denied";
  try {
    await finishConnect(code, userId);
    return "connected=1";
  } catch (e) {
    if (e instanceof UserError) return `error=${e.message.split(".").at(-1)}`;
    throw e;
  }
}
