"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Copy } from "lucide-react";
import {
  regenerateFeedAction,
  revokeFeedAction,
  setFeedLayersAction,
} from "@/app/(app)/calendar/actions";
import { ActionButton } from "@/components/forms/action-button";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Checkbox, Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/status";
import { toast } from "@/components/ui/toaster";
import { LAYERS } from "@/lib/calendar/layers";

/** Secret calendar address: pick layers, create, copy once, revoke. */
export function FeedCard({ active, initial }: { active: boolean; initial: string[] }) {
  const t = useTranslations();
  const [layers, setLayers] = useState(initial);
  const [url, setUrl] = useState("");
  const [pending, start] = useTransition();
  const run = (create: boolean) =>
    start(async () => {
      try {
        const res = await (create
          ? regenerateFeedAction({ layers })
          : setFeedLayersAction({ layers }));
        if (!res.ok) {
          toast.error(t(layers.length ? "common.unexpected" : "calendar.errors.oneLayer"));
          return;
        }
        if (create) setUrl((res.data as { url: string }).url);
        else toast.success(t("common.saved"));
      } catch {
        toast.error(t("common.unexpected"));
      }
    });
  return (
    <Card id="feed">
      <CardTitle>{t("calendar.feedTitle")}</CardTitle>
      <p className="mt-2 mb-5 max-w-[44em] text-[0.95rem] text-text">{t("calendar.feedBody")}</p>
      <fieldset>
        <legend className="mb-2 type-label text-navy-ink">{t("calendar.layersLabel")}</legend>
        <div className="flex flex-wrap gap-x-6 gap-y-3">
          {LAYERS.map((l) => (
            <label key={l} className="flex items-center gap-2.5 text-[0.95rem] text-text">
              <Checkbox
                checked={layers.includes(l)}
                onChange={(e) =>
                  setLayers(LAYERS.filter((x) => (x === l ? e.target.checked : layers.includes(x))))
                }
              />
              {t(`calendar.layers.${l}`)}
            </label>
          ))}
        </div>
      </fieldset>
      {url ? (
        <div className="mt-5 grid gap-3">
          <Notice tone="info">{t("calendar.feedOnce")}</Notice>
          <div className="flex gap-2">
            <Input
              readOnly
              value={url}
              aria-label={t("calendar.feedAddress")}
              onFocus={(e) => e.target.select()}
            />
            <Button
              variant="ghost"
              size="icon"
              aria-label={t("common.copy")}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(url);
                  toast.success(t("common.copied"));
                } catch {
                  toast.error(t("common.copyFailed"));
                }
              }}
            >
              <Copy className="size-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      ) : null}
      <div className="mt-6 flex flex-wrap justify-end gap-3">
        {active || url ? (
          <>
            <ActionButton
              action={revokeFeedAction}
              input={{}}
              variant="danger"
              confirm={t("calendar.feedRevokeConfirm")}
            >
              {t("calendar.feedRevoke")}
            </ActionButton>
            <Button variant="ghost" size="sm" disabled={pending} onClick={() => run(false)}>
              {t("calendar.feedSaveLayers")}
            </Button>
          </>
        ) : null}
        <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(true)}>
          {t(active || url ? "calendar.feedRegenerate" : "calendar.feedCreate")}
        </Button>
      </div>
    </Card>
  );
}
