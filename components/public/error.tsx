"use client";

import { useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import ca from "@/messages/documents/ca.json";
import en from "@/messages/documents/en.json";
import es from "@/messages/documents/es.json";
import nl from "@/messages/documents/nl.json";

const TEXTS = { es: es.errors, ca: ca.errors, en: en.errors, nl: nl.errors };
type Lang = keyof typeof TEXTS;
const wanted = () =>
  navigator.languages.map((l) => l.slice(0, 2).toLowerCase()).find((l): l is Lang => l in TEXTS) ??
  "es";

/** Something failed outside the app itself: customers' links and the sign-in page. */
export function PublicError({ retry }: { retry: () => void }) {
  const lang = useSyncExternalStore<Lang>(
    () => () => {},
    wanted,
    () => "es",
  );
  const t = TEXTS[lang];
  return (
    <main
      lang={lang}
      role="alert"
      className="mx-auto grid min-h-dvh max-w-[40em] content-center gap-6 px-6 py-16"
    >
      <h1 className="type-title text-navy-ink">{t.unexpected}</h1>
      <p>
        <Button onClick={retry}>{t.retry}</Button>
      </p>
    </main>
  );
}
