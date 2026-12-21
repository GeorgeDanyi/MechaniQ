"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Check,
  CreditCard,
  Download,
  ExternalLink,
  MessageSquare,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { SMS_FEATURE_ENABLED } from "@/lib/feature-flags";
import {
  getPlanDisplayName,
  getSubscriptionStatusLabel,
  PRICING_PLANS,
  SMS_TOPUP_PACKS,
  type BillingInterval,
  type PlanId,
  type SmsPackId,
} from "@/lib/pricing";
import { toastError, toastInfo, toastSuccess } from "@/lib/toast";

export type SmsCreditTransactionItem = {
  id: string;
  delta: number;
  balance_after: number;
  reason: string;
  note: string | null;
  created_at: string;
};

type BillingAndGdprSectionProps = {
  plan: string;
  subscriptionStatus: string;
  billingInterval: string;
  planRenewalDate: string | null;
  trialEndsAt: string | null;
  hasStripeCustomer: boolean;
  stripeConfigured: boolean;
  smsCredits: number;
  smsTransactions: SmsCreditTransactionItem[];
};

const dateFormatter = new Intl.DateTimeFormat("cs-CZ", { dateStyle: "medium" });
const dateTimeFormatter = new Intl.DateTimeFormat("cs-CZ", {
  dateStyle: "short",
  timeStyle: "short",
});
const czkFormatter = new Intl.NumberFormat("cs-CZ");

const REASON_LABELS: Record<string, string> = {
  trial_bonus: "Uvítací bonus",
  plan_grant: "Příděl v tarifu",
  stripe_topup: "Dobití SMS balíčku",
  sms_sent: "Odeslání SMS",
  sms_refund: "Vrácení kreditů",
  admin_adjustment: "Úprava kreditů",
};

export function BillingAndGdprSection({
  plan,
  subscriptionStatus,
  billingInterval,
  planRenewalDate,
  trialEndsAt,
  hasStripeCustomer,
  stripeConfigured,
  smsCredits,
  smsTransactions,
}: BillingAndGdprSectionProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [selectedInterval, setSelectedInterval] = useState<BillingInterval>(
    billingInterval === "yearly" ? "yearly" : "monthly"
  );
  const [loadingAction, setLoadingAction] = useState<string | null>(null);
  const [isExporting, setExporting] = useState(false);
  const [isDeleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [isDeleting, setDeleting] = useState(false);

  const statusMeta = getSubscriptionStatusLabel(subscriptionStatus);

  useEffect(() => {
    const billingParam = searchParams.get("billing");
    if (billingParam === "success") {
      toastSuccess("Předplatné bylo úspěšně aktivováno.");
      router.replace("/dashboard/nastaveni#predplatne");
    } else if (billingParam === "sms_success") {
      toastSuccess("SMS kredity byly připsány na váš účet.");
      router.replace("/dashboard/nastaveni#predplatne");
    } else if (billingParam === "canceled") {
      toastInfo("Platba byla zrušena. Žádná částka nebyla stržena.");
      router.replace("/dashboard/nastaveni#predplatne");
    }
  }, [router, searchParams]);

  const startPlanCheckout = async (planId: PlanId) => {
    setLoadingAction(`plan:${planId}`);
    try {
      const response = await fetch("/api/stripe/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "subscription", planId, interval: selectedInterval }),
      });
      const payload = (await response.json().catch(() => null)) as { url?: string; error?: string } | null;
      if (!response.ok || !payload?.url) {
        toastError(payload?.error ?? "Nepodařilo se spustit Stripe Checkout.");
        return;
      }
      window.location.href = payload.url;
    } catch {
      toastError("Nepodařilo se spojit s platební bránou.");
    } finally {
      setLoadingAction(null);
    }
  };

  const startSmsPackCheckout = async (packId: SmsPackId) => {
    setLoadingAction(`sms:${packId}`);
    try {
      const response = await fetch("/api/stripe/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "sms_pack", packId }),
      });
      const payload = (await response.json().catch(() => null)) as { url?: string; error?: string } | null;
      if (!response.ok || !payload?.url) {
        toastError(payload?.error ?? "Nepodařilo se spustit nákup SMS kreditů.");
        return;
      }
      window.location.href = payload.url;
    } catch {
      toastError("Nepodařilo se spojit s platební bránou.");
    } finally {
      setLoadingAction(null);
    }
  };

  const openStripePortal = async () => {
    setLoadingAction("portal");
    try {
      const response = await fetch("/api/stripe/portal", { method: "POST" });
      const payload = (await response.json().catch(() => null)) as { url?: string; error?: string } | null;
      if (!response.ok || !payload?.url) {
        toastError(payload?.error ?? "Nepodařilo se otevřít zákaznický portál.");
        return;
      }
      window.location.href = payload.url;
    } catch {
      toastError("Nepodařilo se spojit se Stripe portálem.");
    } finally {
      setLoadingAction(null);
    }
  };

  const handleExportData = async () => {
    setExporting(true);
    try {
      const response = await fetch("/api/account/export");
      if (!response.ok) {
        toastError("Export dat se nezdařil.");
        return;
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `mechaniq-export-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      toastSuccess("Export dat byl stažen.");
    } catch {
      toastError("Export dat se nezdařil.");
    } finally {
      setExporting(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (deleteConfirmText.trim().toUpperCase() !== "SMAZAT") {
      toastError("Pro potvrzení napište přesně SMAZAT.");
      return;
    }
    setDeleting(true);
    try {
      const response = await fetch("/api/account/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: deleteConfirmText }),
      });
      const payload = (await response.json().catch(() => null)) as { success?: boolean; error?: string } | null;
      if (!response.ok || !payload?.success) {
        toastError(payload?.error ?? "Smazání účtu se nezdařilo.");
        return;
      }
      toastSuccess("Účet a veškerá data byla smazána.");
      window.location.href = "/";
    } catch {
      toastError("Smazání účtu se nezdařilo.");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <article id="predplatne" className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <div className="flex items-center gap-2">
              <CreditCard className="h-5 w-5 text-brand-600" />
              <h2 className="text-lg font-semibold text-slate-900">
                {SMS_FEATURE_ENABLED ? "Předplatné a SMS kredity" : "Předplatné"}
              </h2>
            </div>
            <p className="mt-1 text-sm text-slate-600">
              {SMS_FEATURE_ENABLED
                ? "Správa tarifu, zúčtovacího období a kreditní peněženky pro odesílání SMS."
                : "Správa tarifu, fakturačního období a platební karty."}
            </p>
          </div>
          {hasStripeCustomer ? (
            <Button
              type="button"
              variant="outline"
              disabled={loadingAction !== null || !stripeConfigured}
              onClick={openStripePortal}
              className="gap-2"
            >
              <ExternalLink className="h-4 w-4" />
              <span>{loadingAction === "portal" ? "Otevírám..." : "Spravovat faktury a kartu (Stripe)"}</span>
            </Button>
          ) : null}
        </div>

        <div className={`mt-4 grid gap-3 ${SMS_FEATURE_ENABLED ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Aktuální tarif</p>
            <div className="mt-1.5 flex items-center gap-2">
              <span className="text-lg font-bold text-slate-900">{getPlanDisplayName(plan)}</span>
              <span className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${statusMeta.badgeClass}`}>
                {statusMeta.label}
              </span>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              {subscriptionStatus === "trialing" ? "Konec zkušebního období" : "Datum obnovy"}
            </p>
            <p className="mt-1.5 text-lg font-bold text-slate-900">
              {subscriptionStatus === "trialing" && trialEndsAt
                ? dateFormatter.format(new Date(trialEndsAt))
                : planRenewalDate
                  ? dateFormatter.format(new Date(planRenewalDate))
                  : "Není nastaveno"}
            </p>
          </div>

          {SMS_FEATURE_ENABLED ? (
            <div className="rounded-lg border border-brand-200 bg-brand-50/50 p-3.5">
              <p className="text-xs font-medium uppercase tracking-wide text-brand-700">Zůstatek SMS kreditů</p>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="text-2xl font-bold text-brand-700">{czkFormatter.format(smsCredits)}</span>
                <span className="text-xs text-brand-700/80">SMS segmentů</span>
              </div>
            </div>
          ) : null}
        </div>

        {!stripeConfigured ? (
          <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
            Platební brána Stripe čeká na doplnění klíčů <code className="font-mono">STRIPE_SECRET_KEY</code> a{" "}
            <code className="font-mono">STRIPE_WEBHOOK_SECRET</code> v prostředí serveru. Po jejich přidání se
            tlačítka níže okamžitě zprovozní.
          </div>
        ) : null}

        <div className="mt-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-slate-900">Vybrat nebo změnit tarif (ceny bez DPH)</h3>
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setSelectedInterval("monthly")}
                className={`rounded-md px-3 py-1.5 font-medium transition ${
                  selectedInterval === "monthly"
                    ? "bg-brand-600 text-white"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Měsíčně
              </button>
              <button
                type="button"
                onClick={() => setSelectedInterval("yearly")}
                className={`rounded-md px-3 py-1.5 font-medium transition ${
                  selectedInterval === "yearly"
                    ? "bg-brand-600 text-white"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Ročně (-20 %)
              </button>
            </div>
          </div>

          <div className="mt-3 grid gap-4 lg:grid-cols-3">
            {PRICING_PLANS.map((tier) => {
              const isCurrentActiveExact =
                plan.toLowerCase() === tier.id &&
                subscriptionStatus === "active" &&
                (billingInterval === "yearly" ? "yearly" : "monthly") === selectedInterval;
              const price =
                selectedInterval === "yearly" ? tier.yearlyMonthlyEquivalentCzk : tier.monthlyPriceCzk;

              return (
                <div
                  key={tier.id}
                  className={`flex flex-col rounded-xl border p-4 ${
                    tier.highlighted ? "border-brand-500 bg-brand-50/20" : "border-slate-200 bg-white"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-base font-bold text-slate-900">{tier.name}</span>
                    {tier.badge ? (
                      <span className="rounded-full bg-brand-600 px-2 py-0.5 text-[11px] font-semibold text-white">
                        {tier.badge}
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1 text-xs text-slate-600">{tier.maxMechanicsLabel}</p>
                  <p className="mt-3 text-2xl font-bold text-slate-900">
                    {czkFormatter.format(price)} Kč
                    <span className="text-xs font-normal text-slate-500"> / měs.</span>
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {selectedInterval === "yearly"
                      ? `Roční fakturace ${czkFormatter.format(tier.yearlyTotalCzk)} Kč`
                      : "Měsíční fakturace bez závazku"}
                  </p>

                  <ul className="mt-3 flex-1 space-y-1.5 text-xs text-slate-700">
                    {tier.features.slice(0, 4).map((feat) => (
                      <li key={feat} className="flex items-start gap-1.5">
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-600" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>

                  <Button
                    type="button"
                    disabled={loadingAction !== null || isCurrentActiveExact}
                    onClick={() => startPlanCheckout(tier.id)}
                    className={`mt-4 w-full ${
                      tier.highlighted
                        ? "bg-brand-600 text-white hover:bg-brand-700"
                        : "bg-slate-900 text-white hover:bg-slate-800"
                    }`}
                  >
                    {loadingAction === `plan:${tier.id}`
                      ? "Přesměrovávám..."
                      : isCurrentActiveExact
                        ? "Aktivní tarif"
                        : subscriptionStatus === "active"
                          ? `Změnit na ${tier.name} (Stripe)`
                          : `Zvolit ${tier.name}`}
                  </Button>
                </div>
              );
            })}
          </div>
        </div>

        {SMS_FEATURE_ENABLED ? (
        <div className="mt-6 border-t border-slate-100 pt-5">
          <div className="flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-brand-600" />
            <h3 className="text-sm font-semibold text-slate-900">Dobít SMS kredity (bez expirace)</h3>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            {SMS_TOPUP_PACKS.map((pack) => (
              <div
                key={pack.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-3.5"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-slate-900">{pack.label}</span>
                    {pack.badge ? (
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                        {pack.badge}
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1 text-lg font-bold text-brand-700">
                    {czkFormatter.format(pack.priceCzk)} Kč
                  </p>
                  <p className="text-xs text-slate-500">{pack.pricePerSmsLabel}</p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={loadingAction !== null}
                  onClick={() => startSmsPackCheckout(pack.id)}
                  className="mt-3 w-full"
                >
                  {loadingAction === `sms:${pack.id}` ? "Přesměrovávám..." : "Dobít přes Stripe"}
                </Button>
              </div>
            ))}
          </div>

          {smsTransactions.length > 0 ? (
            <div className="mt-4">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                Poslední pohyby SMS kreditů
              </p>
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-left text-slate-500">
                    <tr>
                      <th className="px-3 py-2 font-medium">Datum</th>
                      <th className="px-3 py-2 font-medium">Typ</th>
                      <th className="px-3 py-2 font-medium">Poznámka</th>
                      <th className="px-3 py-2 text-right font-medium">Změna</th>
                      <th className="px-3 py-2 text-right font-medium">Zůstatek</th>
                    </tr>
                  </thead>
                  <tbody>
                    {smsTransactions.map((tx) => (
                      <tr key={tx.id} className="border-t border-slate-100">
                        <td className="px-3 py-2 text-slate-600">
                          {dateTimeFormatter.format(new Date(tx.created_at))}
                        </td>
                        <td className="px-3 py-2 font-medium text-slate-800">
                          {REASON_LABELS[tx.reason] ?? tx.reason}
                        </td>
                        <td className="px-3 py-2 text-slate-600">{tx.note ?? "-"}</td>
                        <td
                          className={`px-3 py-2 text-right font-semibold ${
                            tx.delta >= 0 ? "text-emerald-700" : "text-rose-700"
                          }`}
                        >
                          {tx.delta > 0 ? `+${tx.delta}` : tx.delta}
                        </td>
                        <td className="px-3 py-2 text-right font-medium text-slate-900">
                          {tx.balance_after}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}
        </div>
        ) : null}
      </article>

      <article className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-5 w-5 text-slate-700" />
          <h2 className="text-lg font-semibold text-slate-900">Soukromí, GDPR a správa účtu</h2>
        </div>
        <p className="mt-1 text-sm text-slate-600">
          Kdykoliv si můžete stáhnout kompletní zálohu svých dat nebo svůj účet trvale smazat.{" "}
          <Link href="/vop" target="_blank" className="font-medium text-brand-600 hover:underline">
            Obchodní podmínky
          </Link>{" "}
          ·{" "}
          <Link href="/ochrana-udaju" target="_blank" className="font-medium text-brand-600 hover:underline">
            Ochrana osobních údajů
          </Link>
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant="outline"
            disabled={isExporting}
            onClick={handleExportData}
            className="gap-2"
          >
            <Download className="h-4 w-4" />
            <span>{isExporting ? "Připravuji export..." : "Stáhnout export dat (JSON)"}</span>
          </Button>

          <Button
            type="button"
            variant="destructive"
            onClick={() => {
              setDeleteConfirmText("");
              setDeleteOpen(true);
            }}
            className="gap-2"
          >
            <Trash2 className="h-4 w-4" />
            <span>Smazat účet a všechna data</span>
          </Button>
        </div>
      </article>

      <AlertDialog open={isDeleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Trvale smazat účet MechaniQ?</AlertDialogTitle>
            <AlertDialogDescription>
              Tato akce je nevratná. Smaže váš profil, všechny zákazníky, vozidla, zakázky, fotodokumentaci,
              faktury i historii skladu a případné aktivní předplatné ve Stripe okamžitě zruší. Před smazáním
              doporučujeme stáhnout si JSON export dat.
            </AlertDialogDescription>
          </AlertDialogHeader>

          <div className="my-2">
            <label htmlFor="delete-account-confirm" className="mb-1 block text-xs font-medium text-slate-700">
              Pro potvrzení napište <span className="font-bold text-rose-700">SMAZAT</span>:
            </label>
            <input
              id="delete-account-confirm"
              value={deleteConfirmText}
              onChange={(event) => setDeleteConfirmText(event.target.value)}
              placeholder="SMAZAT"
              className="h-9 w-full rounded-lg border border-slate-300 px-3 text-sm outline-none focus:border-rose-500"
            />
          </div>

          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>Zrušit</AlertDialogCancel>
            <Button
              type="button"
              variant="destructive"
              disabled={isDeleting || deleteConfirmText.trim().toUpperCase() !== "SMAZAT"}
              onClick={handleDeleteAccount}
            >
              {isDeleting ? "Mažu účet..." : "Trvale smazat účet"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
