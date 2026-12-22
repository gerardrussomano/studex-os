"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/input";
import { toast } from "@/components/ui/toaster";
import { LEAD_STAGES, type LeadStage } from "@/lib/crm/constants";
import { moveLeadAction } from "./actions";

/** Moves a lead; "lost" asks for the reason first. Shared by the board and the contact page. */
export function useMoveLead() {
  const t = useTranslations();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [losing, setLosing] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState(false);
  const run = (id: string, stage: LeadStage, why = "") =>
    start(async () => {
      try {
        const res = await moveLeadAction({ id, stage, reason: why });
        if (!res.ok) {
          toast.error(t("common.unexpected"));
          return;
        }
        toast.success(t((res.message ?? "crm.moved") as "crm.moved"));
        if (res.redirectTo) router.push(res.redirectTo);
      } catch {
        toast.error(t("common.unexpected"));
      }
    });
  const move = (id: string, stage: LeadStage) => {
    if (stage === "lost") {
      setReason("");
      setError(false);
      setLosing(id);
    } else run(id, stage);
  };
  const dialog = (
    <Dialog open={losing !== null} onOpenChange={(o) => !o && setLosing(null)}>
      <DialogContent
        title={t("crm.lostTitle")}
        description={t("crm.lostBody")}
        closeLabel={t("common.close")}
      >
        <form
          className="grid gap-5"
          onSubmit={(e) => {
            e.preventDefault();
            if (!reason.trim()) return setError(true);
            run(losing!, "lost", reason);
            setLosing(null);
          }}
        >
          <Field
            label={t("crm.fields.lostReason")}
            error={error ? t("crm.errors.lostReason") : undefined}
          >
            {(p) => (
              <Input
                {...p}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                maxLength={300}
              />
            )}
          </Field>
          <div className="flex justify-end">
            <Button type="submit" size="sm">
              {t("crm.markLost")}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
  return { move, dialog, pending };
}

export function StageControl({ id, stage }: { id: string; stage: LeadStage }) {
  const t = useTranslations();
  const { move, dialog, pending } = useMoveLead();
  return (
    <>
      <Select
        aria-label={t("crm.fields.stage")}
        value={stage}
        disabled={pending}
        onChange={(e) => move(id, e.target.value as LeadStage)}
        className="w-auto max-w-full py-2 text-[0.94rem]"
      >
        {LEAD_STAGES.map((s) => (
          <option key={s} value={s}>
            {t(`crm.stages.${s}`)}
          </option>
        ))}
      </Select>
      {dialog}
    </>
  );
}
