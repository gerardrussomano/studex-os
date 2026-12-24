/**
 * Stands in for Google (sign-in, tokens and Calendar API v3) in the tests: with
 * `vi.stubGlobal("fetch", google.fetch)`, or behind a small server for the
 * browser tests. It answers as Google documents it and remembers what it was asked.
 */
interface Event {
  id: string;
  status: "confirmed" | "cancelled";
  summary?: string;
  description?: string;
  start: { dateTime: string };
  end: { dateTime: string };
  attendees?: { email: string }[];
  hangoutLink?: string;
  conferenceData?: unknown;
}
const SCOPE = "https://www.googleapis.com/auth/calendar.app.created";
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
const json = (status: number, body: unknown) =>
  new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
const failure = (status: number, reason: string) =>
  json(status, { error: { code: status, message: reason, errors: [{ reason }] } });

export class FakeGoogle {
  account = "studex@gmail.test";
  scope = `openid email ${SCOPE}`;
  meet = true;
  /** How often an event is read before its Meet link is ready. */
  meetDelay = 0;
  /** Access was withdrawn in the Google account. */
  revoked = false;
  /** Calendar requests that fail, by method: "POST", "PATCH", "DELETE"… */
  failing = new Set<string>();
  /** Runs just before a calendar request is answered. */
  before?: (method: string, path: string) => Promise<void> | void;
  calendars = new Map<string, { summary: string; timeZone: string; account: string }>();
  events = new Map<string, Event>();
  requests: { method: string; url: string; body: string }[] = [];
  private counter = 0;
  private waiting = new Map<string, number>();

  /** Events a person would see in the calendar. */
  get visible() {
    return [...this.events.values()].filter((e) => e.status !== "cancelled");
  }
  fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : input);
    const method = init?.method ?? "GET";
    const body = init?.body ? String(init.body) : "";
    this.requests.push({ method, url: url.toString(), body });
    if (url.pathname.endsWith("/revoke")) {
      this.revoked = true;
      return json(200, {});
    }
    if (url.pathname.endsWith("/token")) return this.token(new URLSearchParams(body));
    const at = url.pathname.indexOf("/calendar/v3/");
    if (at < 0) return failure(404, "notFound");
    const auth = new Headers(init?.headers).get("authorization");
    if (this.revoked || !auth?.startsWith("Bearer access-")) return failure(401, "authError");
    const path = url.pathname.slice(at + "/calendar/v3/".length);
    await this.before?.(method, path);
    if (this.failing.has(method)) return failure(503, "backendError");
    return this.calendar(method, path, url.searchParams, body ? JSON.parse(body) : {});
  };

  private token(p: URLSearchParams) {
    if (p.get("grant_type") === "refresh_token")
      return this.revoked || !p.get("refresh_token")?.startsWith("1//refresh-")
        ? json(400, { error: "invalid_grant" })
        : json(200, { access_token: `access-${++this.counter}`, expires_in: 3599 });
    if (p.get("code") !== "good-code") return json(400, { error: "invalid_grant" });
    this.revoked = false;
    return json(200, {
      access_token: `access-${++this.counter}`,
      refresh_token: `1//refresh-${this.counter}`,
      scope: this.scope,
      id_token: `${b64({ alg: "RS256" })}.${b64({ email: this.account, email_verified: true })}.sig`,
    });
  }

  private calendar(method: string, path: string, q: URLSearchParams, body: Partial<Event>) {
    if (path === "calendars" && method === "POST") {
      const id = `cal${++this.counter}@group.calendar.google.com`;
      const c = body as unknown as { summary: string; timeZone: string };
      this.calendars.set(id, { ...c, account: this.account });
      return json(200, { id, ...this.properties, ...c });
    }
    const [, cal, , id] = path.split("/").map(decodeURIComponent);
    const calendar = this.calendars.get(cal);
    if (!calendar || calendar.account !== this.account) return failure(404, "notFound");
    if (!path.includes("/events")) return json(200, { id: cal, ...this.properties, ...calendar });
    if (method !== "GET" && q.get("sendUpdates") !== "none")
      throw new Error("Google would write to the guests itself");
    if (method === "POST") {
      const given = body.id!;
      if (!/^[a-v0-9]{5,1024}$/.test(given)) return failure(400, "invalid");
      if (this.events.has(given)) return failure(409, "duplicate");
      const wants = body.conferenceData && q.get("conferenceDataVersion") === "1";
      const e: Event = { ...(body as Event), status: "confirmed" };
      delete e.conferenceData;
      this.events.set(given, e);
      if (wants && this.meet) this.waiting.set(given, this.meetDelay);
      return json(200, this.show(e));
    }
    const e = this.events.get(id);
    if (!e) return failure(404, "notFound");
    if (method === "GET") {
      const left = this.waiting.get(id);
      if (left) this.waiting.set(id, left - 1);
      return json(200, this.show(e));
    }
    if (method === "DELETE") {
      if (e.status === "cancelled") return failure(410, "deleted");
      e.status = "cancelled";
      return json(204, null);
    }
    if (e.status === "cancelled" && body.status !== "confirmed") return failure(404, "notFound");
    Object.assign(e, body);
    return json(200, this.show(e));
  }
  private get properties() {
    return {
      conferenceProperties: {
        allowedConferenceSolutionTypes: this.meet ? ["hangoutsMeet"] : ["addOn"],
      },
    };
  }
  private show(e: Event) {
    const left = this.waiting.get(e.id);
    if (left === undefined) return e;
    if (left === 0) e.hangoutLink ??= `https://meet.google.com/${e.id.slice(0, 10)}`;
    return {
      ...e,
      conferenceData: {
        createRequest: { status: { statusCode: left === 0 ? "success" : "pending" } },
      },
    };
  }
}
