"use client";

import { PublicError } from "@/components/public/error";

export default function ErrorPage() {
  return <PublicError retry={() => location.reload()} />;
}
