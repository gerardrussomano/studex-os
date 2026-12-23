import { brandThemes } from "@/lib/brand/tokens.generated";
import en from "@/messages/en.json";
import es from "@/messages/es.json";
import ca from "@/messages/ca.json";

export const dynamic = "force-static";

const c = brandThemes.studex.colors;
const texts = [
  ["es", es.offline],
  ["ca", ca.offline],
  ["en", en.offline],
] as const;

/** Kept on the device by the service worker, so everything it needs is in the page itself. */
export function GET() {
  const html = `<!doctype html>
<html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Studex OS</title>
<style>
body{margin:0;min-height:100vh;display:grid;place-items:center;background:${c.paper};color:${c.text};font:1rem/1.6 system-ui,sans-serif}
main{max-width:26rem;padding:2rem}
h1{margin:0 0 .5rem;font:500 1.8rem/1.15 Georgia,serif;color:${c["navy-ink"]}}
p{margin:0 0 .5rem}
section+section{margin-top:1.5rem;padding-top:1.5rem;border-top:1px solid ${c.line}}
h2{margin:0 0 .25rem;font:500 1.2rem/1.2 Georgia,serif;color:${c["navy-ink"]}}
a{display:inline-block;margin-top:.5rem;padding:.7rem 1.2rem;border-radius:4px;background:${c.navy};color:${c.white};text-decoration:none;font-weight:600}
</style></head><body><main>
${texts.map(([lang, x], i) => `<section lang="${lang}"><${i ? "h2" : "h1"}>${x.title}</${i ? "h2" : "h1"}><p>${x.body}</p>${i ? "" : `<a href="/">${x.retry}</a>`}</section>`).join("\n")}
</main></body></html>`;
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}
