import { Fragment } from "react";
import { boldParts, parseTerms, type TermsBlock } from "@/lib/agreements/text";

const Rich = ({ text }: { text: string }) =>
  boldParts(text).map((p, i) =>
    p.bold ? (
      <strong key={i} className="font-semibold text-navy-ink">
        {p.text}
      </strong>
    ) : (
      <Fragment key={i}>{p.text}</Fragment>
    ),
  );
type Group = TermsBlock | { kind: "list"; items: string[] };

/** General conditions as they are read on screen. The PDF draws the same blocks. */
export function TermsText({ text }: { text: string }) {
  const groups: Group[] = [];
  for (const b of parseTerms(text)) {
    const last = groups.at(-1);
    if (b.kind !== "item") groups.push(b);
    else if (last?.kind === "list") last.items.push(b.text);
    else groups.push({ kind: "list", items: [b.text] });
  }
  return (
    <div className="grid gap-3.5 break-words">
      {groups.map((b, i) => {
        switch (b.kind) {
          case "title":
            return (
              <h3 key={i} className="mt-3 type-subtitle text-navy-ink">
                <Rich text={b.text} />
              </h3>
            );
          case "heading":
            return (
              <h4 key={i} className="mt-3 font-semibold text-navy-ink">
                <Rich text={b.text} />
              </h4>
            );
          case "list":
            return (
              <ul key={i} className="grid list-disc gap-1.5 pl-5">
                {b.items.map((x, j) => (
                  <li key={j}>
                    <Rich text={x} />
                  </li>
                ))}
              </ul>
            );
          case "table":
            return (
              <div key={i} className="overflow-x-auto">
                <table className="w-full border-t border-line-strong text-left text-[0.95rem]">
                  <tbody>
                    {b.rows.map((r, j) => (
                      <tr key={j} className="border-b border-line align-top">
                        {r.map((c, k) => {
                          const Cell = j === 0 ? "th" : "td";
                          return (
                            <Cell
                              key={k}
                              scope={j === 0 ? "col" : undefined}
                              className="py-2.5 pr-4"
                            >
                              <Rich text={c} />
                            </Cell>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          case "item":
            return null;
          default:
            return (
              <p key={i} className="whitespace-pre-line">
                <Rich text={b.text} />
              </p>
            );
        }
      })}
    </div>
  );
}
