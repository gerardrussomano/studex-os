"use client";

import { PublicError } from "@/components/public/error";
import "./globals.css";

/** The layout itself failed, for instance because the database can't be reached. */
export default function GlobalError() {
  return (
    <html lang="es">
      <body className="min-h-dvh">
        <title>Studex</title>
        <PublicError retry={() => location.reload()} />
      </body>
    </html>
  );
}
