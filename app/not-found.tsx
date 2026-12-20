import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col items-center justify-center px-6 text-center">
      <h1 className="text-4xl font-black text-slate-900">404</h1>
      <h2 className="mt-2 text-2xl font-semibold text-slate-900">Stránka nebyla nalezena</h2>
      <p className="mt-2 text-slate-600">
        Možná byla přesunuta nebo adresa obsahuje překlep.
      </p>
      <Button asChild className="mt-5 bg-brand-600 text-white hover:bg-brand-700">
        <Link href="/dashboard">Zpět na dashboard</Link>
      </Button>
    </main>
  );
}
