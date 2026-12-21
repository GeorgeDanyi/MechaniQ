"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  BellRing,
  Check,
  CheckCircle2,
  Clock3,
  CreditCard,
  Loader2,
  Mail,
  MessageCircle,
  MessageSquare,
  Phone,
  Play,
  Settings2,
  ShieldAlert,
  Star,
  Wrench,
} from "lucide-react";
import {
  dispatchReminder,
  runAutopilotForCurrentUser,
  saveAutopilotSettings,
} from "@/app/actions/reminders";
import { Button } from "@/components/ui/button";
import { SMS_FEATURE_ENABLED } from "@/lib/feature-flags";
import type {
  AutopilotChannel,
  AutopilotSettings,
  ReminderCandidate,
  ReminderCategory,
  RemindersOverview,
  ReminderType,
} from "@/lib/reminders-engine";
import { toastError, toastSuccess } from "@/lib/toast";
import { cn } from "@/lib/utils";

type FilterTab = "all" | ReminderCategory | "history";

type RemindersPageContentProps = {
  overview: RemindersOverview;
  initialTab?: string;
};

const dateTimeFormatter = new Intl.DateTimeFormat("cs-CZ", {
  dateStyle: "medium",
  timeStyle: "short",
});

const REMINDER_TYPE_LABELS: Record<ReminderType, string> = {
  stk_expired: "Propadlá STK",
  stk_7d: "STK do 7 dní",
  stk_30d: "STK do 30 dní",
  oil_change: "Výměna oleje",
  tyre_change: "Přezutí pneu",
  appointment_24h: "Připomínka termínu",
  review_aftercare: "Google recenze",
  invoice_overdue: "Faktura po splatnosti",
};

function formatWhatsAppPhone(phone: string | null): string | null {
  if (!phone) return null;
  const digits = phone.replace(/[^\d+]/g, "");
  if (!digits) return null;
  if (digits.startsWith("+")) return digits.slice(1);
  if (digits.startsWith("00")) return digits.slice(2);
  if (digits.length === 9) return `420${digits}`;
  return digits;
}

function resolveInitialTab(raw?: string): FilterTab {
  const valid: FilterTab[] = ["all", "stk", "service", "appointment", "review", "invoice", "history"];
  return raw && valid.includes(raw as FilterTab) ? (raw as FilterTab) : "all";
}

export function RemindersPageContent({ overview, initialTab }: RemindersPageContentProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [activeTab, setActiveTab] = useState<FilterTab>(() => resolveInitialTab(initialTab));
  const [reminders, setReminders] = useState<ReminderCandidate[]>(overview.activeReminders);
  const [customMessages, setCustomMessages] = useState<Record<string, string>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [settings, setSettings] = useState<AutopilotSettings>(overview.settings);
  const [runningAutopilot, setRunningAutopilot] = useState(false);

  const counts = useMemo(
    () => ({
      all: reminders.length,
      stk: reminders.filter((r) => r.category === "stk").length,
      service: reminders.filter((r) => r.category === "service").length,
      appointment: reminders.filter((r) => r.category === "appointment").length,
      review: reminders.filter((r) => r.category === "review").length,
      invoice: reminders.filter((r) => r.category === "invoice").length,
      history: overview.history.length,
    }),
    [overview.history.length, reminders]
  );

  const visibleReminders = useMemo(() => {
    if (activeTab === "all") return reminders;
    if (activeTab === "history") return [];
    return reminders.filter((item) => item.category === activeTab);
  }, [activeTab, reminders]);

  const getMessage = (item: ReminderCandidate) => customMessages[item.key] ?? item.suggestedMessage;

  const handleDispatch = (
    item: ReminderCandidate,
    channel: "whatsapp" | "email" | "sms" | "dismissed"
  ) => {
    const message = getMessage(item);

    if (channel === "whatsapp") {
      const waPhone = formatWhatsAppPhone(item.customerPhone);
      const waUrl = waPhone
        ? `https://wa.me/${waPhone}?text=${encodeURIComponent(message)}`
        : `https://wa.me/?text=${encodeURIComponent(message)}`;
      window.open(waUrl, "_blank", "noopener,noreferrer");
    }

    setBusyKey(item.key);
    startTransition(async () => {
      try {
        const result = await dispatchReminder({
          candidate: item,
          channel,
          serviceName: overview.serviceName,
          customMessage: message,
        });
        if (!result.success) {
          toastError(result.error ?? "Připomínku se nepodařilo zpracovat.");
          return;
        }
        setReminders((prev) => prev.filter((r) => r.key !== item.key));
        toastSuccess(
          channel === "dismissed"
            ? "Připomínka označena jako vyřízená."
            : channel === "whatsapp"
              ? "WhatsApp otevřen a připomínka zapsána do historie."
              : channel === "email"
                ? `E-mail odeslán na ${item.customerEmail}.`
                : `SMS odeslána na ${item.customerPhone}.`
        );
        router.refresh();
      } finally {
        setBusyKey(null);
      }
    });
  };

  const handleSaveSettings = () => {
    startTransition(async () => {
      const result = await saveAutopilotSettings(settings);
      if (!result.success) {
        toastError(result.error ?? "Nastavení autopilota se nepodařilo uložit.");
        return;
      }
      toastSuccess("Nastavení autopilota bylo uloženo.");
      router.refresh();
    });
  };

  const handleRunAutopilotNow = async () => {
    setRunningAutopilot(true);
    try {
      const result = await runAutopilotForCurrentUser();
      if (!result.success || !result.data) {
        toastError(result.error ?? "Autopilot se nepodařilo spustit.");
        return;
      }
      const { sent, skipped, failed } = result.data;
      toastSuccess(`Autopilot dokončen: odesláno ${sent}, přeskočeno ${skipped}, chyb ${failed}.`);
      router.refresh();
    } finally {
      setRunningAutopilot(false);
    }
  };

  const kpiCards = [
    {
      label: "STK k řešení",
      value: counts.stk,
      subtitle: "Propadlé nebo do 45 dní",
      icon: ShieldAlert,
      tone: "text-red-500",
      tab: "stk" as FilterTab,
    },
    {
      label: "Olej a přezutí",
      value: counts.service,
      subtitle: "Servisní intervaly vozidel",
      icon: Wrench,
      tone: "text-amber-500",
      tab: "service" as FilterTab,
    },
    {
      label: "Termíny a recenze",
      value: counts.appointment + counts.review,
      subtitle: "Návštěvy do 48 h a aftercare",
      icon: Star,
      tone: "text-brand-600",
      tab: (counts.appointment > 0 ? "appointment" : "review") as FilterTab,
    },
    {
      label: "Po splatnosti",
      value: counts.invoice,
      subtitle: "Neuhrazené faktury",
      icon: CreditCard,
      tone: "text-rose-500",
      tab: "invoice" as FilterTab,
    },
  ];

  const tabs: Array<{ key: FilterTab; label: string; count: number }> = [
    { key: "all", label: "Vše aktivní", count: counts.all },
    { key: "stk", label: "STK", count: counts.stk },
    { key: "service", label: "Olej a pneu", count: counts.service },
    { key: "appointment", label: "Termíny", count: counts.appointment },
    { key: "review", label: "Google recenze", count: counts.review },
    { key: "invoice", label: "Po splatnosti", count: counts.invoice },
    { key: "history", label: "Historie odeslaných", count: counts.history },
  ];

  return (
    <section className="space-y-6">
      {/* Top KPI Row matching Dashboard graphic style */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              onClick={() => setActiveTab(card.tab)}
              className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-4 text-left shadow-sm transition hover:border-brand-300"
            >
              <div className="flex items-center gap-2">
                <Icon className={cn("h-4 w-4", card.tone)} />
                <p className="text-xs text-ink-tertiary">{card.label}</p>
              </div>
              <p className="text-3xl font-bold text-gray-900">{card.value}</p>
              <p className="text-xs text-ink-tertiary">{card.subtitle}</p>
            </button>
          );
        })}
      </div>

      {/* Autopilot control strip */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
              <BellRing className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">Autopilot servisních připomínek</h2>
              <p className="text-xs text-ink-secondary">
                Hlídá končící STK, výměny oleje, nadcházející termíny i žádosti o Google recenze. Posílejte jedním klikem přes WhatsApp, e-mail nebo SMS.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowSettings((prev) => !prev)}
              className="h-9 gap-1.5 text-xs"
            >
              <Settings2 className="h-3.5 w-3.5" />
              {showSettings ? "Skrýt nastavení" : "Nastavení autopilota"}
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={runningAutopilot || counts.all === 0}
              onClick={handleRunAutopilotNow}
              className="h-9 gap-1.5 bg-brand-600 text-xs text-white hover:bg-brand-700"
            >
              {runningAutopilot ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
              {runningAutopilot ? "Odesílám..." : "Spustit autopilot teď"}
            </Button>
          </div>
        </div>

        {showSettings ? (
          <div className="mt-5 space-y-4 border-t border-slate-100 pt-4">
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Odkaz na Google recenze vašeho servisu
                </label>
                <input
                  type="url"
                  value={settings.google_review_url}
                  onChange={(e) => setSettings((prev) => ({ ...prev, google_review_url: e.target.value }))}
                  placeholder="https://g.page/r/..."
                  className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-brand-600"
                />
                <p className="mt-1 text-[11px] text-ink-tertiary">
                  Automaticky se vkládá do aftercare zpráv 3 dny po výdeji vozidla.
                </p>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Preferovaný automatický kanál (pro denní cron)
                </label>
                <select
                  value={SMS_FEATURE_ENABLED ? settings.autopilot_channel : "email"}
                  disabled={!SMS_FEATURE_ENABLED}
                  onChange={(e) =>
                    setSettings((prev) => ({ ...prev, autopilot_channel: e.target.value as AutopilotChannel }))
                  }
                  className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none focus:border-brand-600 disabled:bg-slate-50 disabled:text-slate-600"
                >
                  <option value="email">E-mail (automaticky) + WhatsApp (1 klik)</option>
                  {SMS_FEATURE_ENABLED ? <option value="sms">SMS (SMSAPI)</option> : null}
                  {SMS_FEATURE_ENABLED ? <option value="both">E-mail + SMS</option> : null}
                </select>
              </div>
            </div>

            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {[
                { key: "autopilot_stk_enabled", label: "Automatické STK (30 / 7 dní)" },
                { key: "autopilot_oil_enabled", label: "Výměna oleje (datum / km)" },
                { key: "autopilot_appointment_enabled", label: "Připomínka termínu (24 h)" },
                { key: "autopilot_review_enabled", label: "Žádost o Google recenzi" },
              ].map((toggle) => (
                <label
                  key={toggle.key}
                  className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-medium text-slate-700"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(settings[toggle.key as keyof AutopilotSettings])}
                    onChange={(e) =>
                      setSettings((prev) => ({
                        ...prev,
                        [toggle.key]: e.target.checked,
                      }))
                    }
                    className="h-4 w-4 rounded border-slate-300 text-brand-600"
                  />
                  <span>{toggle.label}</span>
                </label>
              ))}
            </div>

            <div className="flex justify-end">
              <Button
                type="button"
                size="sm"
                disabled={isPending}
                onClick={handleSaveSettings}
                className="bg-brand-600 text-white hover:bg-brand-700"
              >
                {isPending ? "Ukládám..." : "Uložit nastavení autopilota"}
              </Button>
            </div>
          </div>
        ) : null}
      </div>

      {/* Category Filter Tabs */}
      <div className="flex flex-wrap gap-2">
        {tabs.map((tab) => {
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition",
                active
                  ? "border-brand-600 bg-brand-600 text-white"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              )}
            >
              <span>{tab.label}</span>
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.5 text-[10px] font-semibold",
                  active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-700"
                )}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Active Reminders List OR Sent History */}
      {activeTab === "history" ? (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          {overview.history.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <Clock3 className="mx-auto h-8 w-8 text-ink-tertiary" />
              <p className="mt-2 text-sm font-medium text-ink-secondary">
                Zatím nebyly odeslány žádné připomínky.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-ink-secondary">
                  <tr>
                    <th className="px-4 py-3">Datum</th>
                    <th className="px-4 py-3">Typ</th>
                    <th className="px-4 py-3">Zákazník / SPZ</th>
                    <th className="px-4 py-3">Kanál</th>
                    <th className="px-4 py-3">Stav</th>
                  </tr>
                </thead>
                <tbody>
                  {overview.history.map((log) => (
                    <tr key={log.id} className="border-b border-slate-100 text-slate-700">
                      <td className="px-4 py-3 text-xs text-ink-secondary">
                        {dateTimeFormatter.format(new Date(log.created_at))}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {REMINDER_TYPE_LABELS[log.reminder_type] ?? log.reminder_type}
                      </td>
                      <td className="px-4 py-3">
                        <span>{log.customer_name ?? log.recipient ?? "-"}</span>
                        {log.vehicle_plate ? (
                          <span className="ml-2 font-mono text-xs text-ink-secondary">{log.vehicle_plate}</span>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 text-xs uppercase text-ink-secondary">{log.channel}</td>
                      <td className="px-4 py-3">
                        <span
                          className={cn(
                            "rounded-full px-2.5 py-0.5 text-xs font-medium",
                            log.status === "sent"
                              ? "bg-emerald-100 text-emerald-800"
                              : log.status === "dismissed"
                                ? "bg-slate-100 text-slate-600"
                                : "bg-rose-100 text-rose-700"
                          )}
                        >
                          {log.status === "sent"
                            ? "Odesláno"
                            : log.status === "dismissed"
                              ? "Vyřízeno"
                              : "Chyba"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : visibleReminders.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white px-6 py-12 text-center">
          <CheckCircle2 className="mx-auto h-9 w-9 text-emerald-500" />
          <p className="mt-2 text-base font-semibold text-slate-900">Vše v pořádku</p>
          <p className="mt-1 text-sm text-ink-secondary">
            V této kategorii teď nečeká žádná nevyřízená připomínka.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {visibleReminders.map((item) => {
            const isBusy = busyKey === item.key;
            const urgencyBadge =
              item.urgency === "critical"
                ? "bg-red-100 text-red-700 border-red-200"
                : item.urgency === "warning"
                  ? "bg-amber-100 text-amber-800 border-amber-200"
                  : "bg-brand-50 text-brand-700 border-brand-200";
            const stripColor =
              item.urgency === "critical"
                ? "bg-red-500"
                : item.urgency === "warning"
                  ? "bg-amber-400"
                  : "bg-brand-500";

            return (
              <article
                key={item.key}
                className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <span className={cn("absolute left-0 top-4 h-10 w-1.5 rounded-r-full", stripColor)} aria-hidden="true" />

                <div className="flex flex-wrap items-start justify-between gap-3 pl-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-semibold text-slate-900">{item.title}</h3>
                      <span className={cn("inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium", urgencyBadge)}>
                        {item.badgeLabel}
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-ink-secondary">
                      {item.customerName} · {item.subtitle}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    {item.customerPhone ? (
                      <a
                        href={`tel:${item.customerPhone.replace(/\s+/g, "")}`}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Phone className="h-3.5 w-3.5 text-ink-tertiary" />
                        {item.customerPhone}
                      </a>
                    ) : null}
                    <Link
                      href={item.detailHref}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Otevřít
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>

                <div className="mt-3 pl-2">
                  <label className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-ink-tertiary">
                    Připravená zpráva pro zákazníka (lze upravit)
                  </label>
                  <textarea
                    rows={2}
                    value={getMessage(item)}
                    onChange={(e) =>
                      setCustomMessages((prev) => ({
                        ...prev,
                        [item.key]: e.target.value,
                      }))
                    }
                    className="w-full rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-800 outline-none focus:border-brand-600 focus:bg-white"
                  />
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 pl-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      disabled={isBusy}
                      onClick={() => handleDispatch(item, "whatsapp")}
                      className="h-8 gap-1.5 border border-emerald-200 bg-emerald-50 text-xs font-medium text-emerald-800 hover:bg-emerald-100"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      Poslat přes WhatsApp
                    </Button>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isBusy || !item.customerEmail}
                      title={item.customerEmail ? `Odeslat na ${item.customerEmail}` : "Zákazník nemá e-mail"}
                      onClick={() => handleDispatch(item, "email")}
                      className="h-8 gap-1.5 text-xs"
                    >
                      {isBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Mail className="h-3.5 w-3.5" />}
                      Poslat e-mail
                    </Button>

                    {SMS_FEATURE_ENABLED ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isBusy || !item.customerPhone}
                        title={item.customerPhone ? `Odeslat SMS na ${item.customerPhone}` : "Zákazník nemá telefon"}
                        onClick={() => handleDispatch(item, "sms")}
                        className="h-8 gap-1.5 text-xs"
                      >
                        <MessageSquare className="h-3.5 w-3.5" />
                        Poslat SMS
                      </Button>
                    ) : null}
                  </div>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleDispatch(item, "dismissed")}
                    className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-ink-secondary hover:bg-slate-100 hover:text-slate-800"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Označit jako vyřízené
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
