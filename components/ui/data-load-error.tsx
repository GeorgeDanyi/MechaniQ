"use client";

import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";

export function DataLoadError({
  title = "Načtení dat se nepodařilo",
  message = "Zkuste stránku obnovit. Pokud problém přetrvává, kontaktujte podporu.",
}: {
  title?: string;
  message?: string;
}) {
  return (
    <section className="rounded-xl border border-rose-200 bg-rose-50 p-6 shadow-sm">
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 text-rose-600" />
        <div>
          <h2 className="text-lg font-semibold text-rose-800">{title}</h2>
          <p className="mt-1 text-sm text-rose-700">{message}</p>
          <Button className="mt-3" variant="outline" onClick={() => window.location.reload()}>
            Obnovit stránku
          </Button>
        </div>
      </div>
    </section>
  );
}
