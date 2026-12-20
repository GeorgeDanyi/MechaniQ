"use client";

import Link from "next/link";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col items-center justify-center px-6 text-center">
      <h1 className="text-3xl font-black text-slate-900">Něco se pokazilo</h1>
      <p className="mt-2 text-slate-600">
        Omlouváme se, při načítání aplikace došlo k chybě.
      </p>
      <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
        <Button onClick={() => reset()} variant="outline">
          Zkusit znovu
        </Button>
        <Button asChild className="bg-brand-600 text-white hover:bg-brand-700">
          <Link href="/dashboard">Zpět na dashboard</Link>
        </Button>
      </div>
    </main>
  );
}
