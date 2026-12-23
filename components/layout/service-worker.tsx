"use client";

import { useEffect } from "react";

/** Registers the worker that makes the app installable and shows a page when there is no connection. */
export function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator)
      navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);
  return null;
}
