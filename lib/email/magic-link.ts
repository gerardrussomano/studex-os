import "server-only";
import { sendEmail } from "./send";
import { renderEmailShell } from "./layout";

/** Magic-link sign-in email, in the Studex design system. */
export async function sendMagicLinkEmail({ to, url }: { to: string; url: string }) {
  const heading = "Tu enlace para entrar en Studex OS";
  const text = `Hola:\n\nUsa este enlace para entrar en Studex OS. Caduca en 15 minutos y solo funciona una vez.\n\n${url}\n\nSi no lo has pedido tú, ignora este correo.`;
  const html = renderEmailShell({
    brand: "studex",
    lang: "es",
    eyebrow: "Studex OS",
    heading,
    paragraphs: ["Usa este enlace para entrar. Caduca en 15 minutos y solo funciona una vez."],
    cta: { label: "Entrar en Studex OS", url },
    footnote:
      "Si no lo has pedido tú, ignora este correo. Nadie más puede entrar con tu dirección.",
  });
  await sendEmail({ to, subject: heading, html, text, templateKey: "auth.magic_link" });
}
