"use client";

import Link from "next/link";
import { FormEvent, useState, useTransition } from "react";
import { CheckCircle2, Wrench } from "lucide-react";
import { requestPasswordResetAction } from "@/app/actions/auth";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [isPending, startTransition] = useTransition();

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    startTransition(async () => {
      const result = await requestPasswordResetAction(email);
      if (!result.success) {
        setError(result.error ?? "Požadavek se nepodařilo odeslat.");
        return;
      }
      setSent(true);
    });
  };

  return (
    <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
      <div className="mb-8 text-center">
        <Link
          href="/"
          className="mx-auto mb-3 inline-flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-600 transition hover:bg-brand-100"
        >
          <Wrench className="h-5 w-5" />
        </Link>
        <h1 className="text-2xl font-bold text-slate-900">Zapomenuté heslo</h1>
        <p className="mt-1.5 text-sm text-ink-secondary">
          Zadejte e-mail vašeho účtu a pošleme vám odkaz pro nastavení nového hesla.
        </p>
      </div>

      {sent ? (
        <div className="space-y-5 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <div className="space-y-1.5">
            <p className="text-sm font-semibold text-slate-900">Odkaz byl odeslán</p>
            <p className="text-sm text-ink-secondary">
              Pokud u nás účet pro <span className="font-medium text-slate-800">{email}</span> existuje,
              obdržíte během několika minut e-mail s instrukcemi. Zkontrolujte případně i složku Spam.
            </p>
          </div>
          <Link
            href="/login"
            className="inline-flex h-10 w-full items-center justify-center rounded-lg bg-brand-600 px-4 text-sm font-semibold text-white transition hover:bg-brand-700"
          >
            Zpět na přihlášení
          </Link>
        </div>
      ) : (
        <form className="space-y-4" onSubmit={handleSubmit}>
          <div>
            <label htmlFor="email" className="mb-1.5 block text-sm font-medium text-slate-700">
              Email
            </label>
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="vas@autoservis.cz"
              className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none transition focus:border-brand-600 focus:ring-2 focus:ring-brand-500/20"
            />
          </div>

          <button
            type="submit"
            disabled={isPending}
            className="h-10 w-full rounded-lg bg-brand-600 px-4 text-sm font-semibold text-white transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isPending ? "Odesílám..." : "Poslat odkaz pro obnovu"}
          </button>

          {error ? (
            <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {error}
            </p>
          ) : null}
        </form>
      )}

      <p className="mt-6 text-center text-sm text-ink-secondary">
        Vzpomněli jste si?{" "}
        <Link href="/login" className="font-semibold text-brand-600 hover:text-brand-700">
          Zpět na přihlášení
        </Link>
      </p>
    </section>
  );
}
