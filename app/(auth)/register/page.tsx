"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, useState, useTransition } from "react";
import { CheckCircle2, Wrench } from "lucide-react";
import { registerAction } from "@/app/actions/auth";

function getSafeNext(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) {
    return "/dashboard";
  }
  return raw;
}

export default function RegisterPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = getSafeNext(searchParams.get("next"));
  const [error, setError] = useState<string | null>(null);
  const [needsEmailConfirm, setNeedsEmailConfirm] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [formValues, setFormValues] = useState({
    full_name: "",
    business_name: "",
    email: "",
    password: "",
    confirm_password: "",
    phone: "",
    accept_terms: false,
  });

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    if (!formValues.accept_terms) {
      setError("Pro registraci potvrďte souhlas s VOP, zpracovatelskou smlouvou (DPA) a ochranou osobních údajů.");
      return;
    }

    const data = new FormData();
    data.append("full_name", formValues.full_name);
    data.append("business_name", formValues.business_name);
    data.append("email", formValues.email);
    data.append("password", formValues.password);
    data.append("confirm_password", formValues.confirm_password);
    data.append("phone", formValues.phone);
    data.append("accept_terms", String(formValues.accept_terms));
    data.append("next", nextPath);

    startTransition(async () => {
      const result = await registerAction(data);

      if (!result.success) {
        setError(result.error ?? "Registrace se nezdařila.");
        return;
      }

      if (result.requiresEmailConfirmation) {
        setNeedsEmailConfirm(true);
        return;
      }

      router.push(nextPath);
      router.refresh();
    });
  };

  const inputClass =
    "h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none transition focus:border-brand-600 focus:ring-2 focus:ring-brand-500/20";

  return (
    <section className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
      <div className="mb-8 text-center">
        <Link
          href="/"
          className="mx-auto mb-3 inline-flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-600 transition hover:bg-brand-100"
        >
          <Wrench className="h-5 w-5" />
        </Link>
        <h1 className="text-2xl font-bold text-slate-900">MechaniQ</h1>
        <p className="mt-1.5 text-sm text-ink-secondary">
          14 dní zdarma bez nutnosti zadávat platební kartu
        </p>
      </div>

      {needsEmailConfirm ? (
        <div className="space-y-4 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <p className="text-base font-semibold text-slate-900">Potvrďte prosím svůj e-mail</p>
          <p className="text-sm text-ink-secondary">
            Na adresu <span className="font-medium text-slate-800">{formValues.email}</span> jsme
            poslali ověřovací odkaz. Po kliknutí se rovnou dostanete do své dílny.
          </p>
          <Link
            href="/login"
            className="inline-flex h-10 w-full items-center justify-center rounded-lg bg-brand-600 px-4 text-sm font-semibold text-white transition hover:bg-brand-700"
          >
            Přejít na přihlášení
          </Link>
        </div>
      ) : (
        <form className="grid gap-4" onSubmit={handleSubmit}>
        <div>
          <label htmlFor="full_name" className="mb-1.5 block text-sm font-medium text-slate-700">
            Jméno
          </label>
          <input
            id="full_name"
            name="full_name"
            required
            value={formValues.full_name}
            onChange={(event) =>
              setFormValues((prev) => ({ ...prev, full_name: event.target.value }))
            }
            className={inputClass}
          />
        </div>

        <div>
          <label htmlFor="business_name" className="mb-1.5 block text-sm font-medium text-slate-700">
            Název servisu
          </label>
          <input
            id="business_name"
            name="business_name"
            required
            value={formValues.business_name}
            onChange={(event) =>
              setFormValues((prev) => ({ ...prev, business_name: event.target.value }))
            }
            className={inputClass}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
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
              value={formValues.email}
              onChange={(event) =>
                setFormValues((prev) => ({ ...prev, email: event.target.value }))
              }
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="phone" className="mb-1.5 block text-sm font-medium text-slate-700">
              Telefon
            </label>
            <input
              id="phone"
              name="phone"
              type="tel"
              value={formValues.phone}
              onChange={(event) =>
                setFormValues((prev) => ({ ...prev, phone: event.target.value }))
              }
              className={inputClass}
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="password" className="mb-1.5 block text-sm font-medium text-slate-700">
              Heslo
            </label>
            <input
              id="password"
              name="password"
              type="password"
              autoComplete="new-password"
              required
              value={formValues.password}
              onChange={(event) =>
                setFormValues((prev) => ({ ...prev, password: event.target.value }))
              }
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="confirm_password" className="mb-1.5 block text-sm font-medium text-slate-700">
              Potvrzení hesla
            </label>
            <input
              id="confirm_password"
              name="confirm_password"
              type="password"
              autoComplete="new-password"
              required
              value={formValues.confirm_password}
              onChange={(event) =>
                setFormValues((prev) => ({ ...prev, confirm_password: event.target.value }))
              }
              className={inputClass}
            />
          </div>
        </div>

        <label className="flex items-start gap-2.5 text-xs leading-relaxed text-slate-600">
          <input
            type="checkbox"
            checked={formValues.accept_terms}
            onChange={(event) =>
              setFormValues((prev) => ({ ...prev, accept_terms: event.target.checked }))
            }
            className="mt-0.5 h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
          />
          <span>
            Souhlasím s{" "}
            <Link href="/vop" target="_blank" className="font-medium text-brand-600 underline hover:text-brand-700">
              Všeobecnými obchodními podmínkami
            </Link>
            ,{" "}
            <Link href="/dpa" target="_blank" className="font-medium text-brand-600 underline hover:text-brand-700">
              Smlouvou o zpracování osobních údajů (DPA)
            </Link>{" "}
            a beru na vědomí{" "}
            <Link href="/ochrana-udaju" target="_blank" className="font-medium text-brand-600 underline hover:text-brand-700">
              Zásady ochrany osobních údajů (GDPR)
            </Link>
            .
          </span>
        </label>

        <button
          type="submit"
          disabled={isPending}
          className="mt-2 h-10 w-full rounded-lg bg-brand-600 px-4 text-sm font-semibold text-white transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isPending ? "Vytvářím účet..." : "Vyzkoušet 14 dní zdarma"}
        </button>

        {error ? (
          <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>
        ) : null}
      </form>
      )}

      <p className="mt-6 text-center text-sm text-ink-secondary">
        Už účet máte?{" "}
        <Link href="/login" className="font-semibold text-brand-600 hover:text-brand-700">
          Zpět na přihlášení
        </Link>
      </p>
    </section>
  );
}
