import type { CSSProperties } from "react";
import { brandThemes } from "./tokens.generated";

/**
 * Customers of Faro see Faro: the interface tokens take its day values, with
 * square corners. Studex is the default look and needs nothing.
 */
export function publicTheme(brand: "studex" | "faro"): CSSProperties {
  if (brand === "studex") return {};
  const c = brandThemes.faro.colors;
  return {
    "--paper": c.surface,
    "--paper-2": c["surface-raised"],
    "--white": c["surface-raised"],
    "--navy": c.action,
    "--navy-900": c["action-hover"],
    "--navy-ink": c.text,
    "--text": c.text,
    "--muted": c["text-muted"],
    "--sky-ink": c["text-muted"],
    "--line": c.line,
    "--line-strong": c["line-strong"],
    "--status-ok": c.positive,
    "--status-ok-50": c["green-50"],
    "--status-error": c.critical,
    "--status-error-50": c["red-50"],
    "--status-warning": c.caution,
    "--status-warning-50": c["buff-100"],
    "--status-info": c.text,
    "--sky-50": c["surface-info"],
    "--radius-sm": "0px",
    "--radius-md": "0px",
    "--radius-lg": "0px",
    background: c.surface,
    color: c.text,
  } as CSSProperties;
}
