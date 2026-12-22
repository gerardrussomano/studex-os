"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { payAction } from "@/app/pay/[token]/actions";
import { useHydrated } from "@/components/forms/use-hydrated";
import { Button } from "@/components/ui/button";

export function PayButton({
  token,
  label,
  error,
}: {
  token: string;
  label: string;
  error: string;
}) {
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();
  const hydrated = useHydrated();
  return (
    <div>
      <Button
        disabled={!hydrated || pending}
        className="w-full sm:w-auto"
        onClick={() =>
          start(async () => {
            const url = await payAction(token).catch(() => null);
            if (url) window.location.assign(url);
            else setFailed(true);
          })
        }
      >
        {label}
      </Button>
      {failed ? (
        <p role="alert" className="mt-3 text-status-error">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** Asks again a few times while the bank confirms. */
export function Recheck() {
  const router = useRouter();
  useEffect(() => {
    let left = 12;
    const timer = setInterval(() => {
      if (left-- <= 0) return clearInterval(timer);
      router.refresh();
    }, 5000);
    return () => clearInterval(timer);
  }, [router]);
  return null;
}
