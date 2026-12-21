"use client";

import Link from "next/link";
import { useState } from "react";
import { Check, MessageSquare } from "lucide-react";
import { SMS_FEATURE_ENABLED } from "@/lib/feature-flags";
import { PRICING_PLANS, SMS_TOPUP_PACKS, TRIAL_DAYS, type BillingInterval } from "@/lib/pricing";

const czkFormatter = new Intl.NumberFormat("cs-CZ");

export function PricingSection({ isAuthenticated }: { isAuthenticated: boolean }) {
  const [interval, setInterval] = useState<BillingInterval>("yearly");

  return (
    <section id="cenik" className="border-t border-slate-200 bg-slate-50 py-20">
      <div className="mx-auto max-w-6xl px-6">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-xs font-semibold uppercase tracking-wider text-brand-600">
            Transparentní ceník
          </p>
          <h2 className="mt-2 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
            Cena jedné hodiny práce na dílně za celý měsíc klidu
          </h2>
          <p className="mt-3 text-base text-slate-600">
            Každý tarif začíná {TRIAL_DAYS} dny zdarma bez nutnosti zadávat kartu. Všechny ceny jsou uvedeny bez DPH.
          </p>

          <div className="mt-6 inline-flex items-center rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
            <button
              type="button"
              onClick={() => setInterval("monthly")}
              className={`rounded-lg px-4 py-2 text-sm font-medium transition ${
                interval === "monthly"
                  ? "bg-brand-600 text-white shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Měsíční platba
            </button>
            <button
              type="button"
              onClick={() => setInterval("yearly")}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition ${
                interval === "yearly"
                  ? "bg-brand-600 text-white shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <span>Roční platba</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                  interval === "yearly"
                    ? "bg-white/20 text-white"
                    : "bg-emerald-50 text-emerald-700"
                }`}
              >
                Ušetříte 20 %
              </span>
            </button>
          </div>
        </div>

        <div className="mt-12 grid gap-6 lg:grid-cols-3">
          {PRICING_PLANS.map((plan) => {
            const displayPrice =
              interval === "yearly" ? plan.yearlyMonthlyEquivalentCzk : plan.monthlyPriceCzk;
            const ctaHref = isAuthenticated
              ? "/dashboard/nastaveni#predplatne"
              : `/register?plan=${plan.id}&interval=${interval}`;

            return (
              <div
                key={plan.id}
                className={`relative flex flex-col rounded-2xl border bg-white p-7 shadow-sm ${
                  plan.highlighted
                    ? "border-brand-600 ring-2 ring-brand-600/15"
                    : "border-slate-200"
                }`}
              >
                {plan.badge ? (
                  <span className="absolute -top-3 right-6 rounded-full bg-brand-600 px-3 py-1 text-xs font-semibold text-white">
                    {plan.badge}
                  </span>
                ) : null}

                <div>
                  <h3 className="text-xl font-bold text-slate-900">{plan.name}</h3>
                  <p className="mt-1.5 text-sm text-slate-600">{plan.tagline}</p>
                </div>

                <div className="mt-6 border-b border-slate-100 pb-6">
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-4xl font-bold tracking-tight text-slate-900">
                      {czkFormatter.format(displayPrice)} Kč
                    </span>
                    <span className="text-sm text-slate-500">/ měsíc</span>
                  </div>
                  <p className="mt-1.5 text-xs text-slate-500">
                    {interval === "yearly"
                      ? `Fakturováno ročně ${czkFormatter.format(plan.yearlyTotalCzk)} Kč (místo ${czkFormatter.format(
                          plan.monthlyPriceCzk
                        )} Kč/měs.)`
                      : `Při roční platbě jen ${czkFormatter.format(plan.yearlyMonthlyEquivalentCzk)} Kč / měsíc`}
                  </p>
                  <p className="mt-2 inline-block rounded-md bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
                    {plan.maxMechanicsLabel}
                  </p>
                </div>

                <ul className="mt-6 flex-1 space-y-3 text-sm text-slate-700">
                  {plan.features.map((feature) => (
                    <li key={feature} className="flex items-start gap-2.5">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>

                <Link
                  href={ctaHref}
                  className={`mt-8 inline-flex h-11 w-full items-center justify-center rounded-xl px-4 text-sm font-semibold transition ${
                    plan.highlighted
                      ? "bg-brand-600 text-white hover:bg-brand-700"
                      : "border border-slate-300 bg-white text-slate-900 hover:bg-slate-50"
                  }`}
                >
                  {isAuthenticated ? "Spravovat tarif v nastavení" : `Vyzkoušet ${plan.name} na ${TRIAL_DAYS} dní zdarma`}
                </Link>
              </div>
            );
          })}
        </div>

        {SMS_FEATURE_ENABLED ? (
          <div className="mt-10 rounded-2xl border border-slate-200 bg-white p-6">
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
                  <MessageSquare className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-slate-900">
                    Dobíjecí balíčky SMS kreditů bez expirace
                  </h3>
                  <p className="mt-0.5 text-sm text-slate-600">
                    Kdykoliv potřebujete více SMS nad rámec tarifu (nebo u tarifu Solo), jedním kliknutím dobijete kredity.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {SMS_TOPUP_PACKS.map((pack) => (
                  <div
                    key={pack.id}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                  >
                    <span className="font-semibold text-slate-900">{pack.credits} SMS</span>
                    <span className="mx-1.5 text-slate-400">·</span>
                    <span className="font-medium text-brand-700">{czkFormatter.format(pack.priceCzk)} Kč</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
