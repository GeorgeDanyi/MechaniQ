"use client";

import Link from "next/link";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";

export default function DashboardError({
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
    <section className="rounded-xl border border-rose-200 bg-rose-50 p-6 shadow-sm">
      <h1 className="text-xl font-semibold text-rose-800">Nepodařilo se načíst dashboard</h1>
      <p className="mt-2 text-sm text-rose-700">
        Zkuste akci opakovat nebo se vraťte na hlavní přehled.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => reset()}>
          Zkusit znovu
        </Button>
        <Button asChild className="bg-brand-600 text-white hover:bg-brand-700">
          <Link href="/dashboard">Zpět na dashboard</Link>
        </Button>
      </div>
    </section>
  );
}
