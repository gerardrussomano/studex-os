"use client";

import { useTranslations } from "next-intl";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useOptimistic, useTransition } from "react";
import { Search } from "lucide-react";
import { Chip, FilterRow } from "./chip";
import { Input, Select } from "./input";

/** Changes search parameters of the current page; null or "" removes one. */
export function useParamSetter() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  return (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    next.delete("page");
    for (const [k, v] of Object.entries(changes)) {
      if (v === null || v === "") next.delete(k);
      else next.set(k, v);
    }
    const q = next.toString();
    router.push(q ? `${pathname}?${q}` : pathname, { scroll: false });
  };
}

/** Filter chips stored in the URL. The option with value "" is the default. */
export function ParamChips({
  name,
  label,
  value,
  options,
  multiple,
}: {
  name: string;
  label: string;
  value: string;
  options: { value: string; label: string }[];
  /** Comma-separated set of pressed values. */
  multiple?: boolean;
}) {
  const set = useParamSetter();
  const [current, setCurrent] = useOptimistic(value);
  const [, startTransition] = useTransition();
  const selected = new Set(current.split(",").filter(Boolean));
  const choose = (v: string) => {
    let next = v;
    if (multiple) {
      if (selected.has(v)) selected.delete(v);
      else selected.add(v);
      next =
        options
          .map((o) => o.value)
          .filter((o) => selected.has(o))
          .join(",") || "none";
    }
    startTransition(() => {
      setCurrent(next);
      set({ [name]: next });
    });
  };
  return (
    <FilterRow label={label}>
      {options.map((o) => (
        <Chip
          key={o.value}
          pressed={multiple ? selected.has(o.value) : current === o.value}
          onClick={() => choose(o.value)}
        >
          {o.label}
        </Chip>
      ))}
    </FilterRow>
  );
}

export function ParamSearch({
  name = "q",
  value,
  label,
}: {
  name?: string;
  value: string;
  label: string;
}) {
  const set = useParamSetter();
  return (
    <form
      role="search"
      className="relative w-full max-w-sm"
      onSubmit={(e) => {
        e.preventDefault();
        set({ [name]: String(new FormData(e.currentTarget).get(name) ?? "") });
      }}
    >
      <Search
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted"
      />
      <Input
        key={value}
        type="search"
        name={name}
        defaultValue={value}
        aria-label={label}
        placeholder={label}
        className="py-2.5 pl-10"
      />
    </form>
  );
}

export function ParamSelect({
  name,
  label,
  value,
  options,
  emptyLabel,
}: {
  name: string;
  label: string;
  value: string;
  options: { value: string; label: string }[];
  emptyLabel?: string;
}) {
  const set = useParamSetter();
  return (
    <Select
      aria-label={label}
      value={value}
      onChange={(e) => set({ [name]: e.target.value })}
      className="w-auto max-w-full py-2.5 text-[0.94rem]"
    >
      {emptyLabel !== undefined ? <option value="">{emptyLabel}</option> : null}
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </Select>
  );
}

export function Pagination({ page, pages }: { page: number; pages: number }) {
  const t = useTranslations("common");
  const set = useParamSetter();
  if (pages <= 1) return null;
  const btn = "rounded-md px-3 py-2 font-medium text-navy-ink hover:underline disabled:opacity-55";
  return (
    <nav
      aria-label={t("pagination")}
      className="mt-5 flex items-center justify-end gap-3 text-[0.94rem]"
    >
      <button className={btn} disabled={page <= 1} onClick={() => set({ page: String(page - 1) })}>
        {t("previous")}
      </button>
      <span className="num text-text">{t("pageOf", { page, pages })}</span>
      <button
        className={btn}
        disabled={page >= pages}
        onClick={() => set({ page: String(page + 1) })}
      >
        {t("next")}
      </button>
    </nav>
  );
}
