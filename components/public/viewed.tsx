"use client";

import { useEffect } from "react";
import { viewedAction } from "@/app/firma/[token]/actions";

/** Tells us that a person opened the document, not a mail scanner. */
export function Viewed({ token }: { token: string }) {
  useEffect(() => {
    void viewedAction(token).catch(() => {});
  }, [token]);
  return null;
}
