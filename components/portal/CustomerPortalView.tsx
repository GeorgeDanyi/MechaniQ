"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CalendarClock,
  Camera,
  Check,
  CheckCircle2,
  ClipboardCheck,
  CreditCard,
  MapPin,
  Phone,
  RefreshCw,
  ShieldCheck,
  Wrench,
  XCircle,
} from "lucide-react";
import Lightbox from "yet-another-react-lightbox";
import "yet-another-react-lightbox/styles.css";
import type { ApprovalStatus } from "@/lib/database.types";
import { DVI_SEVERITY_META, type DviInspectionItem } from "@/lib/dvi-types";
import { getWorkOrderStatusMeta, type WorkOrderStatus } from "@/lib/work-order-statuses";
import { cn } from "@/lib/utils";

export type PortalOrderData = {
  token: string;
  orderNumber: string;
  title: string;
  description: string | null;
  status: WorkOrderStatus;
  approvalStatus: ApprovalStatus;
  approvalRespondedAt: string | null;
  approvalCustomerNote: string | null;
  approvedItemIds: string[] | null;
  pickupScheduledAt: string | null;
  estimatedCompletion: string | null;
  createdAt: string;
  isVatPayer: boolean;
  service: {
    name: string;
    address: string | null;
    phone: string | null;
    logoDataUrl: string | null;
    bankAccount: string | null;
  };
  customer: {
    firstName: string;
  };
  vehicle: {
    licensePlate: string;
    label: string;
    year: number | null;
    mileage: number | null;
  };
  inspections: DviInspectionItem[];
  items: Array<{
    id: string;
    item_type: "labor" | "part";
    name: string;
    quantity: number;
    unit_price: number;
    total_price: number;
  }>;
  photos: Array<{
    id: string;
    url: string;
    caption: string | null;
    phase: string;
  }>;
  invoice: {
    invoiceNumber: string;
    status: string;
    issueDate: string;
    dueDate: string;
    total: number;
    variableSymbol: string;
    qrCodeDataUrl: string | null;
  } | null;
};

const currencyFormatter = new Intl.NumberFormat("cs-CZ", {
  style: "currency",
  currency: "CZK",
  maximumFractionDigits: 0,
});

const dateFormatter = new Intl.DateTimeFormat("cs-CZ", { dateStyle: "medium" });
const dateTimeFormatter = new Intl.DateTimeFormat("cs-CZ", {
  dateStyle: "medium",
  timeStyle: "short",
});

const PROGRESS_STEPS: Array<{ key: string; label: string }> = [
  { key: "received", label: "Přijato" },
  { key: "in_progress", label: "V opravě" },
  { key: "done", label: "Hotovo" },
  { key: "delivered", label: "Vydáno" },
];

function getStepIndex(status: WorkOrderStatus): number {
  if (status === "received") return 0;
  if (status === "done") return 2;
  if (status === "delivered") return 3;
  return 1;
}

export function CustomerPortalView({ data }: { data: PortalOrderData }) {
  const router = useRouter();
  const [approvalStatus, setApprovalStatus] = useState<ApprovalStatus>(data.approvalStatus);
  const [respondedAt, setRespondedAt] = useState<string | null>(data.approvalRespondedAt);
  const [respondedNote, setRespondedNote] = useState<string | null>(data.approvalCustomerNote);
  const [selectedItemIds, setSelectedItemIds] = useState<string[]>(() =>
    data.approvedItemIds && data.approvedItemIds.length > 0
      ? data.approvedItemIds
      : data.items.map((item) => item.id)
  );
  const [customerNote, setCustomerNote] = useState("");
  const [submitting, setSubmitting] = useState<"approved" | "rejected" | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lightboxSlides, setLightboxSlides] = useState<Array<{ src: string; alt: string }>>([]);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Sync local state when fresh server data arrives after refresh
  useEffect(() => {
    setApprovalStatus(data.approvalStatus);
    setRespondedAt(data.approvalRespondedAt);
    setRespondedNote(data.approvalCustomerNote);
  }, [data.approvalStatus, data.approvalRespondedAt, data.approvalCustomerNote]);

  // Auto-refresh portal when returning to tab/window so mechanic & customer see live DVI/status updates
  useEffect(() => {
    const refresh = () => router.refresh();
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        refresh();
      }
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [router]);

  const handleManualRefresh = () => {
    setIsRefreshing(true);
    router.refresh();
    window.setTimeout(() => setIsRefreshing(false), 600);
  };

  const statusMeta = getWorkOrderStatusMeta(data.status);
  const stepIndex = getStepIndex(data.status);

  const sortedInspections = useMemo(
    () =>
      [...data.inspections].sort(
        (a, b) => DVI_SEVERITY_META[a.severity].sortRank - DVI_SEVERITY_META[b.severity].sortRank
      ),
    [data.inspections]
  );

  const dviCounts = useMemo(
    () =>
      data.inspections.reduce(
        (acc, item) => {
          acc[item.severity] += 1;
          return acc;
        },
        { urgent: 0, recommended: 0, ok: 0 }
      ),
    [data.inspections]
  );

  const canRespond = approvalStatus === "pending_approval";

  const selectedSubtotal = useMemo(
    () =>
      data.items
        .filter((item) => !canRespond || selectedItemIds.includes(item.id))
        .reduce((sum, item) => sum + item.total_price, 0),
    [canRespond, data.items, selectedItemIds]
  );
  const vatAmount = data.isVatPayer ? selectedSubtotal * 0.21 : 0;
  const grandTotal = selectedSubtotal + vatAmount;

  const toggleItem = (id: string) => {
    setSelectedItemIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const openSinglePhoto = (src: string, alt: string) => {
    setLightboxSlides([{ src, alt }]);
    setLightboxIndex(0);
  };

  const openGalleryPhoto = (index: number) => {
    setLightboxSlides(
      data.photos.map((photo) => ({
        src: photo.url,
        alt: photo.caption || "Fotodokumentace zakázky",
      }))
    );
    setLightboxIndex(index);
  };

  const handleSubmitDecision = async (decision: "approved" | "rejected") => {
    if (decision === "approved" && data.items.length > 0 && selectedItemIds.length === 0) {
      setErrorMessage("Vyberte alespoň jednu položku ke schválení, nebo zvolte možnost Zavolejte mi.");
      return;
    }

    setErrorMessage(null);
    setSubmitting(decision);
    try {
      const response = await fetch(`/api/public/portal/${data.token}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decision,
          approvedItemIds: selectedItemIds,
          note: customerNote.trim(),
        }),
      });
      const result = (await response.json()) as {
        success: boolean;
        error?: string;
        respondedAt?: string;
      };
      if (!response.ok || !result.success) {
        setErrorMessage(result.error ?? "Rozhodnutí se nepodařilo odeslat. Zkuste to prosím znovu.");
        return;
      }
      setApprovalStatus(decision);
      setRespondedAt(result.respondedAt ?? new Date().toISOString());
      setRespondedNote(customerNote.trim() || null);
    } catch {
      setErrorMessage("Chyba spojení se serverem. Zkuste to prosím znovu.");
    } finally {
      setSubmitting(null);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 pb-14 text-slate-900">
      {/* Top service bar */}
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            {data.service.logoDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={data.service.logoDataUrl}
                alt={data.service.name}
                className="h-10 w-auto max-w-[120px] object-contain"
              />
            ) : (
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
                <Wrench className="h-5 w-5" />
              </div>
            )}
            <div>
              <p className="text-base font-bold text-slate-900">{data.service.name}</p>
              {data.service.address ? (
                <p className="flex items-center gap-1 text-xs text-ink-secondary">
                  <MapPin className="h-3 w-3" />
                  {data.service.address}
                </p>
              ) : null}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleManualRefresh}
              title="Obnovit aktuální stav"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              <RefreshCw className={cn("h-3.5 w-3.5", isRefreshing && "animate-spin")} />
              <span className="hidden sm:inline">Obnovit</span>
            </button>
            {data.service.phone ? (
              <a
                href={`tel:${data.service.phone.replace(/\s+/g, "")}`}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Phone className="h-3.5 w-3.5 text-brand-600" />
                {data.service.phone}
              </a>
            ) : null}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-5 px-4 pt-5 sm:px-6">
        {/* Status & Vehicle hero card */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-ink-tertiary">
                Zakázka {data.orderNumber}
              </p>
              <h1 className="mt-1 text-xl font-bold text-slate-900 sm:text-2xl">{data.title}</h1>
              <p className="mt-1 text-sm text-ink-secondary">
                Dobrý den {data.customer.firstName}, zde je aktuální přehled vašeho vozidla.
              </p>
            </div>
            <span
              className={cn(
                "inline-flex rounded-full px-3 py-1 text-xs font-semibold",
                statusMeta.outlineBadgeClass
              )}
            >
              {statusMeta.label}
            </span>
          </div>

          {/* Vehicle pill strip */}
          <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl bg-slate-50 px-4 py-3 text-sm">
            <span className="rounded-md border border-slate-300 bg-white px-2.5 py-0.5 font-mono text-sm font-bold tracking-wider text-slate-900">
              {data.vehicle.licensePlate}
            </span>
            <span className="font-medium text-slate-800">{data.vehicle.label}</span>
            {data.vehicle.year ? <span className="text-ink-secondary">({data.vehicle.year})</span> : null}
            {data.vehicle.mileage !== null ? (
              <span className="text-xs text-ink-secondary">
                · {data.vehicle.mileage.toLocaleString("cs-CZ")} km
              </span>
            ) : null}
          </div>

          {/* 4-step progress tracker */}
          <div className="mt-5 grid grid-cols-4 gap-2">
            {PROGRESS_STEPS.map((step, idx) => {
              const completed = idx < stepIndex;
              const current = idx === stepIndex;
              return (
                <div key={step.key} className="space-y-1.5">
                  <div
                    className={cn(
                      "h-2 rounded-full transition-colors",
                      completed || current ? "bg-brand-600" : "bg-slate-200"
                    )}
                  />
                  <p
                    className={cn(
                      "text-center text-[11px] font-medium sm:text-xs",
                      current ? "font-semibold text-brand-700" : completed ? "text-slate-700" : "text-ink-tertiary"
                    )}
                  >
                    {step.label}
                  </p>
                </div>
              );
            })}
          </div>

          {data.pickupScheduledAt || data.estimatedCompletion ? (
            <div className="mt-4 flex items-center gap-2 rounded-lg border border-brand-100 bg-brand-50/50 px-3.5 py-2.5 text-xs text-brand-800">
              <CalendarClock className="h-4 w-4 shrink-0 text-brand-600" />
              <span>
                Plánované vyzvednutí / dokončení:{" "}
                <strong>
                  {data.pickupScheduledAt
                    ? dateTimeFormatter.format(new Date(data.pickupScheduledAt))
                    : dateFormatter.format(new Date(data.estimatedCompletion!))}
                </strong>
              </span>
            </div>
          ) : null}
        </section>

        {/* Approval Banner if already responded */}
        {approvalStatus === "approved" ? (
          <section className="flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-900">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
            <div className="text-sm">
              <p className="font-semibold">Děkujeme, opravu jste schválili</p>
              {respondedAt ? (
                <p className="mt-0.5 text-xs text-emerald-800">
                  Potvrzeno {dateTimeFormatter.format(new Date(respondedAt))}
                </p>
              ) : null}
              {respondedNote ? <p className="mt-1 text-xs italic">Váš vzkaz: &ldquo;{respondedNote}&rdquo;</p> : null}
            </div>
          </section>
        ) : approvalStatus === "rejected" ? (
          <section className="flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-rose-900">
            <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
            <div className="text-sm">
              <p className="font-semibold">Zaslali jste žádost o úpravu / kontaktování</p>
              <p className="mt-0.5 text-xs text-rose-800">
                Servis byl informován a brzy se vám ozve telefonicky.
              </p>
              {respondedNote ? <p className="mt-1 text-xs italic">Váš vzkaz: &ldquo;{respondedNote}&rdquo;</p> : null}
            </div>
          </section>
        ) : null}

        {/* Digital Vehicle Inspection (DVI) */}
        {sortedInspections.length > 0 ? (
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ClipboardCheck className="h-5 w-5 text-brand-600" />
                <h2 className="text-base font-bold text-slate-900">Výsledky prohlídky vozidla</h2>
              </div>
              <div className="flex flex-wrap gap-1.5 text-xs font-semibold">
                {dviCounts.urgent > 0 ? (
                  <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-red-700">
                    Nutná oprava: {dviCounts.urgent}
                  </span>
                ) : null}
                {dviCounts.recommended > 0 ? (
                  <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-amber-800">
                    Doporučujeme: {dviCounts.recommended}
                  </span>
                ) : null}
                <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-emerald-800">
                  V pořádku: {dviCounts.ok}
                </span>
              </div>
            </div>

            <div className="space-y-2.5">
              {sortedInspections.map((item) => {
                const meta = DVI_SEVERITY_META[item.severity];
                return (
                  <div
                    key={item.id}
                    className={cn("rounded-xl border p-3.5", meta.cardClass)}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={cn("h-2.5 w-2.5 rounded-full", meta.dotClass)} aria-hidden="true" />
                          <p className="text-sm font-semibold text-slate-900">{item.item_name}</p>
                        </div>
                        <p className="mt-0.5 text-xs text-ink-secondary">{item.category}</p>
                        {item.note ? (
                          <p className="mt-2 rounded-lg bg-white/80 px-3 py-2 text-xs text-slate-700">
                            {item.note}
                          </p>
                        ) : null}
                      </div>

                      <div className="flex shrink-0 flex-col items-end gap-1.5">
                        <span className={cn("rounded-full px-2.5 py-0.5 text-[11px] font-semibold", meta.badgeClass)}>
                          {meta.label}
                        </span>
                        {item.estimated_price ? (
                          <span className="text-xs font-semibold text-slate-800">
                            odhad {currencyFormatter.format(item.estimated_price)}
                          </span>
                        ) : null}
                      </div>
                    </div>

                    {item.photo_url ? (
                      <button
                        type="button"
                        onClick={() => openSinglePhoto(item.photo_url!, item.item_name)}
                        className="mt-3 block overflow-hidden rounded-lg border border-slate-200 bg-white"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={item.photo_url}
                          alt={item.item_name}
                          className="h-36 w-full max-w-[260px] object-cover transition hover:opacity-90"
                        />
                      </button>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </section>
        ) : null}

        {/* Estimate / Items & 1-click Approval */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-brand-600" />
              <h2 className="text-base font-bold text-slate-900">
                {canRespond ? "Rozpočet ke schválení" : "Položky a kalkulace opravy"}
              </h2>
            </div>
            {canRespond ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                <AlertTriangle className="h-3.5 w-3.5" />
                Čeká na vaše potvrzení
              </span>
            ) : null}
          </div>

          {data.items.length === 0 ? (
            <p className="text-sm text-ink-secondary">
              Položky a finální kalkulace budou doplněny po dokončení diagnostiky.
            </p>
          ) : (
            <div className="space-y-2">
              {data.items.map((item) => {
                const isSelected = !canRespond || selectedItemIds.includes(item.id);
                return (
                  <label
                    key={item.id}
                    className={cn(
                      "flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3 text-sm transition",
                      canRespond ? "cursor-pointer" : "cursor-default",
                      isSelected
                        ? "border-slate-200 bg-white"
                        : "border-slate-100 bg-slate-50 opacity-60"
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      {canRespond ? (
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleItem(item.id)}
                          className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                        />
                      ) : (
                        <Check className="h-4 w-4 shrink-0 text-emerald-600" />
                      )}
                      <div className="min-w-0">
                        <p className="font-medium text-slate-900">{item.name}</p>
                        <p className="text-xs text-ink-secondary">
                          {item.item_type === "part" ? "Náhradní díl" : "Práce"} · {item.quantity}x{" "}
                          {currencyFormatter.format(item.unit_price)}
                        </p>
                      </div>
                    </div>
                    <span className="shrink-0 font-semibold text-slate-900">
                      {currencyFormatter.format(item.total_price)}
                    </span>
                  </label>
                );
              })}

              <div className="mt-4 rounded-xl bg-slate-50 p-4 space-y-1.5 text-sm">
                {data.isVatPayer ? (
                  <>
                    <div className="flex justify-between text-ink-secondary">
                      <span>Mezisoučet bez DPH</span>
                      <span>{currencyFormatter.format(selectedSubtotal)}</span>
                    </div>
                    <div className="flex justify-between text-ink-secondary">
                      <span>DPH 21 %</span>
                      <span>{currencyFormatter.format(vatAmount)}</span>
                    </div>
                  </>
                ) : null}
                <div className="flex items-baseline justify-between border-t border-slate-200 pt-2.5 text-base font-bold text-slate-900">
                  <span>{data.isVatPayer ? "Celkem s DPH" : "Celkem k úhradě"}</span>
                  <span className="text-lg text-brand-700">{currencyFormatter.format(grandTotal)}</span>
                </div>
                {!data.isVatPayer ? (
                  <p className="text-right text-[11px] text-ink-tertiary">Neplátce DPH</p>
                ) : null}
              </div>
            </div>
          )}

          {/* 1-click Approval Form */}
          {canRespond ? (
            <div className="mt-5 space-y-3 border-t border-slate-100 pt-4">
              <div>
                <label htmlFor="portal-customer-note" className="mb-1.5 block text-xs font-medium text-slate-700">
                  Vzkaz pro servis (nepovinné)
                </label>
                <textarea
                  id="portal-customer-note"
                  rows={2}
                  value={customerNote}
                  onChange={(e) => setCustomerNote(e.target.value)}
                  placeholder="Např. Můžete rovnou vyměnit i stěrače / Vyzvednu si auto zítra po 16:00..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-800 outline-none focus:border-brand-600"
                />
              </div>

              {errorMessage ? (
                <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {errorMessage}
                </p>
              ) : null}

              <div className="grid gap-2.5 sm:grid-cols-2">
                <button
                  type="button"
                  disabled={submitting !== null}
                  onClick={() => handleSubmitDecision("approved")}
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-brand-600 px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-700 disabled:opacity-60"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {submitting === "approved"
                    ? "Odesílám schválení..."
                    : `Schválit opravu (${currencyFormatter.format(grandTotal)})`}
                </button>
                <button
                  type="button"
                  disabled={submitting !== null}
                  onClick={() => handleSubmitDecision("rejected")}
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
                >
                  <Phone className="h-4 w-4" />
                  {submitting === "rejected" ? "Odesílám..." : "Neschvaluji / zavolejte mi"}
                </button>
              </div>
            </div>
          ) : null}
        </section>

        {/* Invoice & Instant QR Payment */}
        {data.invoice ? (
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-3 flex items-center gap-2">
              <CreditCard className="h-5 w-5 text-brand-600" />
              <h2 className="text-base font-bold text-slate-900">Faktura a QR platba</h2>
            </div>

            <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
              <div className="space-y-1 text-sm">
                <p className="font-semibold text-slate-900">Faktura {data.invoice.invoiceNumber}</p>
                <p className="text-xs text-ink-secondary">
                  Vystaveno: {dateFormatter.format(new Date(data.invoice.issueDate))} · Splatnost:{" "}
                  {dateFormatter.format(new Date(data.invoice.dueDate))}
                </p>
                <p className="text-xs text-ink-secondary">
                  Variabilní symbol: <span className="font-mono font-semibold text-slate-800">{data.invoice.variableSymbol}</span>
                </p>
                {data.service.bankAccount ? (
                  <p className="text-xs text-ink-secondary">
                    Účet: <span className="font-mono font-semibold text-slate-800">{data.service.bankAccount}</span>
                  </p>
                ) : null}
                <p className="pt-1 text-lg font-bold text-brand-700">
                  {currencyFormatter.format(data.invoice.total)}
                </p>
                {data.invoice.status === "paid" ? (
                  <span className="inline-flex rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                    Uhrazeno
                  </span>
                ) : null}
              </div>

              {data.invoice.qrCodeDataUrl && data.invoice.status !== "paid" ? (
                <div className="flex flex-col items-center rounded-xl border border-slate-200 bg-slate-50 p-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={data.invoice.qrCodeDataUrl}
                    alt="QR platba"
                    className="h-32 w-32 rounded bg-white p-1"
                  />
                  <p className="mt-1.5 text-[11px] font-medium text-ink-secondary">Naskenujte v bankovní aplikaci</p>
                </div>
              ) : null}
            </div>
          </section>
        ) : null}

        {/* Photo gallery */}
        {data.photos.length > 0 ? (
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-3 flex items-center gap-2">
              <Camera className="h-5 w-5 text-brand-600" />
              <h2 className="text-base font-bold text-slate-900">Fotodokumentace ({data.photos.length})</h2>
            </div>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {data.photos.map((photo, index) => (
                <button
                  key={photo.id}
                  type="button"
                  onClick={() => openGalleryPhoto(index)}
                  className="group overflow-hidden rounded-xl border border-slate-200 bg-slate-50 text-left"
                >
                  <div className="aspect-square overflow-hidden">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={photo.url}
                      alt={photo.caption || "Fotka vozidla"}
                      className="h-full w-full object-cover transition-transform group-hover:scale-105"
                    />
                  </div>
                  {photo.caption ? (
                    <p className="truncate px-2.5 py-1.5 text-xs text-slate-700">{photo.caption}</p>
                  ) : null}
                </button>
              ))}
            </div>
          </section>
        ) : null}

        <footer className="pt-2 text-center text-xs text-ink-tertiary">
          Online servisní přehled provozován v systému MechaniQ
        </footer>
      </main>

      <Lightbox
        open={lightboxIndex !== null}
        close={() => setLightboxIndex(null)}
        index={lightboxIndex ?? 0}
        slides={lightboxSlides}
      />
    </div>
  );
}
