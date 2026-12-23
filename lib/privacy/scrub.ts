const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Replaces a person's name, email and phone in free text. Whole words only, so
 * "Mar" doesn't touch "Marca"; accents may be missing ("Lucia" for "Lucía").
 */
export function scrubber(
  c: { firstName: string; lastName: string | null; email: string | null; phone: string | null },
  alias: string,
) {
  const words = [
    [c.firstName, c.lastName].filter(Boolean).join(" "),
    c.lastName ?? "",
    ...(c.lastName ?? "").split(/\s+/),
    c.firstName,
    c.email ?? "",
    c.phone ?? "",
  ]
    .map((w) => w.trim())
    .filter((w) => w.length > 2 && !/^(del|las|los|van|von|der|den)$/i.test(w))
    .sort((a, b) => b.length - a.length);
  const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "");
  const all = [...new Set(words.flatMap((w) => [w, plain(w)]))];
  if (!all.length) return { text: (s: string) => s, hits: () => false };
  const pattern = `(?<![\\p{L}\\p{N}])(?:${all.map(escape).join("|")})(?![\\p{L}\\p{N}])`;
  return {
    text: (s: string) =>
      s
        .normalize("NFC")
        .replace(new RegExp(pattern, "giu"), alias)
        // "Ana Ana" after a name that wasn't written in full
        .replaceAll(`${alias} ${alias}`, alias),
    hits: (s: string) => new RegExp(pattern, "iu").test(s.normalize("NFC")),
  };
}
