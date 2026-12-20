"use client";

import { useTranslations } from "next-intl";
import { useOptimistic, useTransition } from "react";
import { Chip, FilterRow } from "@/components/ui/chip";
import { setBrandFilterAction } from "@/app/(app)/actions";
import type { BrandFilter as Value } from "@/lib/brand-filter";

/** Global trade-name filter, built from the Chip spec (aria-pressed, pressed = navy). */
export function BrandFilter({ value }: { value: Value }) {
  const t = useTranslations("brandFilter");
  const [optimistic, setOptimistic] = useOptimistic(value);
  const [, startTransition] = useTransition();
  const options: Value[] = ["all", "studex", "faro"];
  return (
    <FilterRow label={t("label")}>
      {options.map((o) => (
        <Chip
          key={o}
          pressed={optimistic === o}
          onClick={() =>
            startTransition(async () => {
              setOptimistic(o);
              await setBrandFilterAction(o);
            })
          }
        >
          {t(o)}
        </Chip>
      ))}
    </FilterRow>
  );
}
