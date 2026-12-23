import { renderFeed } from "@/lib/calendar/feeds";
import { rateLimit } from "@/lib/rate-limit";

/** Secret per-user calendar feed (read-only) for Google/Apple Calendar. */
export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";
  if (!(await rateLimit(`ical:${ip}`, 120, 3600))) return new Response(null, { status: 429 });
  const token = (await params).token.replace(/\.ics$/, "");
  const body = /^[\w-]{43}$/.test(token) ? await renderFeed(token) : null;
  if (!body) return new Response(null, { status: 404 });
  return new Response(body, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="studex-os.ics"',
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}
