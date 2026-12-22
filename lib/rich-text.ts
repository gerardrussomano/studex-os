import "server-only";
import sanitizeHtml from "sanitize-html";

/** The only HTML ever stored or shown from the rich-text editor. */
export function sanitizeRichText(html: string | null | undefined): string | null {
  if (!html) return null;
  const clean = sanitizeHtml(html, {
    allowedTags: ["p", "br", "strong", "em", "u", "s", "ul", "ol", "li", "blockquote", "code", "a"],
    allowedAttributes: { a: ["href", "rel", "target"] },
    allowedSchemes: ["http", "https", "mailto", "tel"],
    transformTags: {
      a: sanitizeHtml.simpleTransform("a", { rel: "noopener noreferrer", target: "_blank" }),
    },
  }).trim();
  return clean && clean !== "<p></p>" ? clean : null;
}
/** Plain text for emails, CSV and iCal. */
export const richTextToPlain = (html: string | null | undefined) =>
  html
    ? sanitizeHtml(html.replace(/<\/(p|li)>|<br\s*\/?>/g, "\n"), {
        allowedTags: [],
        allowedAttributes: {},
      })
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .trim()
    : "";
