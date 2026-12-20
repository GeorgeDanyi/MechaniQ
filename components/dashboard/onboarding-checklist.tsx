"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { ArrowRight, CheckCircle2, Circle, Sparkles, X } from "lucide-react";
import { dismissOnboardingChecklist } from "@/app/actions/onboarding";
import { toastError } from "@/lib/toast";

export type OnboardingStep = {
  id: string;
  title: string;
  description: string;
  href: string;
  completed: boolean;
};

type OnboardingChecklistProps = {
  steps: OnboardingStep[];
};

export function OnboardingChecklist({ steps }: OnboardingChecklistProps) {
  const [hidden, setHidden] = useState(false);
  const [isPending, startTransition] = useTransition();

  const completedCount = steps.filter((step) => step.completed).length;
  const totalCount = steps.length;
  if (hidden || completedCount >= totalCount) return null;

  const progressPct = Math.round((completedCount / totalCount) * 100);

  const handleDismiss = () => {
    setHidden(true);
    startTransition(async () => {
      const result = await dismissOnboardingChecklist();
      if (!result.success) {
        setHidden(false);
        toastError(result.error ?? "Průvodce se nepodařilo skrýt.");
      }
    });
  };

  return (
    <section className="rounded-2xl border border-brand-200 bg-gradient-to-r from-brand-50/70 via-white to-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-600 text-white">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold text-slate-900">
                Rychlé nastavení vašeho servisu
              </h2>
              <span className="rounded-full bg-brand-100 px-2.5 py-0.5 text-xs font-semibold text-brand-700">
                {completedCount} z {totalCount} hotovo
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-600">
              Dokončete 5 krátkých kroků a mějte dílnu připravenou pro ostrý provoz.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleDismiss}
          disabled={isPending}
          aria-label="Skrýt průvodce nastavením"
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-700"
        >
          <span>Skrýt</span>
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
        <div
          className="h-full rounded-full bg-brand-600 transition-all duration-300"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
        {steps.map((step) => (
          <Link
            key={step.id}
            href={step.href}
            className={`group flex flex-col justify-between rounded-xl border p-3 transition ${
              step.completed
                ? "border-emerald-200 bg-emerald-50/40"
                : "border-slate-200 bg-white hover:border-brand-300 hover:shadow-sm"
            }`}
          >
            <div>
              <div className="flex items-center gap-2">
                {step.completed ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                ) : (
                  <Circle className="h-4 w-4 shrink-0 text-slate-300 group-hover:text-brand-500" />
                )}
                <span
                  className={`text-xs font-semibold ${
                    step.completed ? "text-emerald-900 line-through opacity-75" : "text-slate-900"
                  }`}
                >
                  {step.title}
                </span>
              </div>
              <p className="mt-1.5 text-[11px] leading-snug text-slate-600">{step.description}</p>
            </div>
            {!step.completed ? (
              <span className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-brand-600 group-hover:text-brand-700">
                <span>Přejít</span>
                <ArrowRight className="h-3 w-3" />
              </span>
            ) : null}
          </Link>
        ))}
      </div>
    </section>
  );
}
