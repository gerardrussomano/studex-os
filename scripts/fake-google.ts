/**
 * Stands in for Google in the browser tests: the consent screen says yes at
 * once, and the calendar lives in memory. Started by scripts/e2e.ts, one per
 * server: `tsx scripts/fake-google.ts <port>`.
 */
import { createServer } from "node:http";
import { FakeGoogle } from "../tests/helpers/fake-google";

const google = new FakeGoogle();
const port = Number(process.argv[2]);
createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://localhost:${port}`);
  if (url.pathname === "/o/oauth2/v2/auth") {
    const back = new URL(url.searchParams.get("redirect_uri")!);
    back.searchParams.set("code", "good-code");
    back.searchParams.set("state", url.searchParams.get("state")!);
    return res.writeHead(302, { Location: back.toString() }).end();
  }
  // For the tests: what a person would see in the calendar.
  if (url.pathname === "/events")
    return res
      .writeHead(200, { "Content-Type": "application/json" })
      .end(JSON.stringify(google.visible));
  let body = "";
  for await (const chunk of req) body += chunk;
  const answer = await google.fetch(url, {
    method: req.method,
    headers: { authorization: req.headers.authorization ?? "" },
    body: body || undefined,
  });
  res.writeHead(answer.status, { "Content-Type": "application/json" }).end(await answer.text());
}).listen(port, () => console.log(`fake Google on ${port}`));
