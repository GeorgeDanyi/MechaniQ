"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  BellRing,
  CheckCircle2,
  ClipboardList,
  Clock3,
  CreditCard,
  FileText,
  PlayCircle,
  ShieldAlert,
  Wrench,
} from "lucide-react";
import {
  cancelWorkOrder,
  completeWorkOrder,
  deliverOnInvoice,
  deliverVehicle,
  interruptWorkOrder,
  markPartsUnavailable,
  postponeWorkOrder,
  returnToRepairForComplaint,
  resolveCustomerRejection,
  updateWorkOrderStatus,
} from "@/app/actions/work-orders";
import { WorkOrderTimer } from "@/components/work-orders/work-order-timer";
import { toastError, toastSuccess } from "@/lib/toast";
import { cn, pluralCs } from "@/lib/utils";
import { createClient } from "@/utils/supabase/client";

export type DashboardWorkOrderItem = {
  id: string;
  status: "received" | "in_progress" | "waiting_parts" | "waiting_customer" | "diagnosis" | "done";
  title: string | null;
  description: string | null;
  pause_reason: string | null;
  pause_note: string | null;
  invoice_pending: boolean | null;
  scheduled_date: string | null;
  estimated_completion: string | null;
  created_at: string;
  updated_at: string;
  pickup_scheduled_at: string | null;
  timer_started_at: string | null;
  timer_total_seconds: number;
  timer_is_running: boolean;
  status_entered_at: string;
  customer_name: string | null;
  customer_phone: string | null;
  vehicle_plate: string | null;
  vehicle_make: string | null;
  vehicle_model: string | null;
  vehicle_year: number | null;
};

export type DashboardRadarAlerts = {
  stkDueCount: number;
  oilServiceCount: number;
  pendingApprovalCount: number;
  overdueInvoicesCount: number;
};

type DashboardKpiFiltersProps = {
  receivedOrders: DashboardWorkOrderItem[];
  inProgressOrders: DashboardWorkOrderItem[];
  doneTodayOrders: DashboardWorkOrderItem[];
  monthlyCount: number;
  radarAlerts?: DashboardRadarAlerts;
};

export function DashboardKpiFilters({
  receivedOrders,
  inProgressOrders,
  doneTodayOrders,
  monthlyCount,
  radarAlerts,
}: DashboardKpiFiltersProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [nowMs, setNowMs] = useState(Date.now());
  const [editingScheduleId, setEditingScheduleId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");
  const [partsModalOrderId, setPartsModalOrderId] = useState<string | null>(null);
  const [noShowModalOrderId, setNoShowModalOrderId] = useState<string | null>(null);
  const [customerRejectedModalOrderId, setCustomerRejectedModalOrderId] = useState<string | null>(null);
  const [partialRepairNote, setPartialRepairNote] = useState("");
  const [interruptModalOrderId, setInterruptModalOrderId] = useState<string | null>(null);
  const [interruptNote, setInterruptNote] = useState("");
  const [completeModalOrderId, setCompleteModalOrderId] = useState<string | null>(null);
  const [completeNote, setCompleteNote] = useState("");
  const [partsNote, setPartsNote] = useState("");
  const [deliverModalOrderId, setDeliverModalOrderId] = useState<string | null>(null);
  const [deliverNote, setDeliverNote] = useState("");
  const [problemModalOrderId, setProblemModalOrderId] = useState<string | null>(null);
  const [complaintNote, setComplaintNote] = useState("");
  const refreshDashboard = () => {
    // Safari/WebKit can fail RSC refresh fetches on localhost.
    window.location.assign("/dashboard");
  };

  const handleNoRepair = () => {
    const orderId = customerRejectedModalOrderId!;
    setCustomerRejectedModalOrderId(null);
    startTransition(async () => {
      const result = await resolveCustomerRejection(orderId, "no_repair");
      if (!result.success) toastError(result.error ?? "Nepodařilo se uložit.");
      router.refresh();
    });
  };

  const handlePartialRepairConfirm = () => {
    const orderId = customerRejectedModalOrderId!;
    const note = partialRepairNote.trim();
    setCustomerRejectedModalOrderId(null);
    setPartialRepairNote("");
    startTransition(async () => {
      const result = await resolveCustomerRejection(orderId, "partial_repair", note);
      if (!result.success) toastError(result.error ?? "Nepodařilo se uložit.");
      router.refresh();
    });
  };

  const handleDeliverVehicle = () => {
    const orderId = deliverModalOrderId!;
    const note = deliverNote.trim();
    setDeliverModalOrderId(null);
    setDeliverNote("");
    startTransition(async () => {
      const result = await deliverVehicle(orderId, note);
      if (!result.success) toastError(result.error ?? "Nepodařilo se vydat vozidlo.");
      router.refresh();
    });
  };

  const handleReturnForComplaint = () => {
    const orderId = problemModalOrderId!;
    const note = complaintNote.trim();
    setProblemModalOrderId(null);
    setComplaintNote("");
    startTransition(async () => {
      const result = await returnToRepairForComplaint(orderId, note);
      if (!result.success) toastError(result.error ?? "Nepodařilo se vrátit do opravy.");
      router.refresh();
    });
  };

  const handleDeliverOnInvoice = () => {
    const orderId = problemModalOrderId!;
    setProblemModalOrderId(null);
    startTransition(async () => {
      const result = await deliverOnInvoice(orderId);
      if (!result.success) toastError(result.error ?? "Nepodařilo se vydat na fakturu.");
      router.refresh();
    });
  };

  useEffect(() => {
    const interval = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(interval);
  }, []);

  const totalActiveCount = receivedOrders.length + inProgressOrders.length;

  const handleStatusChange = (
    orderId: string,
    status: "in_progress" | "done" | "pozastaveno" | "delivered" | "waiting_parts" | "waiting_customer"
  ) => {
    startTransition(async () => {
      await updateWorkOrderStatus(orderId, status);
      refreshDashboard();
    });
  };

  const arrivalDateFormatter = new Intl.DateTimeFormat("cs-CZ", {
    day: "numeric",
    month: "numeric",
  });
  const timeFormatter = new Intl.DateTimeFormat("cs-CZ", {
    hour: "2-digit",
    minute: "2-digit",
  });
  const formatArrivalTime = (scheduledDate: string | null) => {
    if (!scheduledDate) {
      return { label: "Termín není zadán", isDelayed: false, isMissing: true };
    }
    const date = new Date(scheduledDate);
    if (Number.isNaN(date.getTime())) {
      return { label: "Termín není zadán", isDelayed: false, isMissing: true };
    }

    const now = new Date();
    const isToday =
      date.getDate() === now.getDate() &&
      date.getMonth() === now.getMonth() &&
      date.getFullYear() === now.getFullYear();
    const label = isToday
      ? `Přijede v ${timeFormatter.format(date)}`
      : `Přijede ${arrivalDateFormatter.format(date)} v ${timeFormatter.format(date)}`;

    return { label, isDelayed: date.getTime() < now.getTime(), isMissing: false };
  };

  const toDateTimeLocalValue = (value: string | null) => {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
    return localDate.toISOString().slice(0, 16);
  };

  const formatWaitingSince = (statusEnteredAt: string) => {
    const startMs = new Date(statusEnteredAt).getTime();
    if (Number.isNaN(startMs)) return "Čekající -";
    const diffHours = Math.max(0, Math.floor((nowMs - startMs) / 3_600_000));
    if (diffHours >= 24) {
      const days = Math.floor(diffHours / 24);
      return `Čekající ${days} ${days === 1 ? "den" : days < 5 ? "dny" : "dní"}`;
    }
    if (diffHours >= 1) return `Čekající ${diffHours} h`;
    const diffMinutes = Math.max(1, Math.floor((nowMs - startMs) / 60_000));
    return `Čekající ${diffMinutes} min`;
  };

  type KpiItem = {
    label: string;
    value: number;
    icon: typeof ClipboardList;
    tone: "slate" | "orange" | "blue" | "green";
    subtitle: string;
  };

  const hoursLabel = `Tento měsíc: ${monthlyCount}. zakázka`;

  const nearestReceived = [...receivedOrders]
    .filter((o) => o.scheduled_date)
    .sort((a, b) => new Date(a.scheduled_date!).getTime() - new Date(b.scheduled_date!).getTime())[0];
  const nearestLabel = nearestReceived
    ? `Nejbližší: ${timeFormatter.format(new Date(nearestReceived.scheduled_date!))} (${nearestReceived.customer_name?.split(" ").at(-1) ?? "?"})`
    : receivedOrders.length > 0
      ? "Termín nezadán"
      : "Žádné zakázky";

  const oldestInProgress = [...inProgressOrders]
    .sort((a, b) => new Date(a.status_entered_at).getTime() - new Date(b.status_entered_at).getTime())[0];
  const oldestDays = oldestInProgress
    ? Math.floor((Date.now() - new Date(oldestInProgress.status_entered_at).getTime()) / 86_400_000)
    : 0;
  const oldestLabel = oldestInProgress
    ? `Nejstarší zakázka: ${oldestDays} ${oldestDays === 1 ? "den" : oldestDays < 5 ? "dny" : "dní"}`
    : "Žádné aktivní zakázky";

  const invoiceLabel = `K fakturaci: ${doneTodayOrders.length} ${pluralCs(doneTodayOrders.length, ["zakázka", "zakázky", "zakázek"])}`;

  const kpis: KpiItem[] = [
    { label: "Celkem aktivních", value: totalActiveCount, icon: ClipboardList, tone: "slate", subtitle: hoursLabel },
    { label: "Čekající na příjem", value: receivedOrders.length, icon: Clock3, tone: "orange", subtitle: nearestLabel },
    { label: "Probíhá", value: inProgressOrders.length, icon: Wrench, tone: "blue", subtitle: oldestLabel },
    { label: "K výdeji dnes", value: doneTodayOrders.length, icon: CheckCircle2, tone: "green", subtitle: invoiceLabel },
  ];
  const renderEmpty = (text: string) => (
    <div className="rounded-xl border border-dashed border-gray-200 p-8 text-center text-sm text-ink-tertiary">
      {text}
    </div>
  );

  const formatVehicleWithPlate = (order: DashboardWorkOrderItem) => {
    const model = [order.vehicle_make, order.vehicle_model].filter(Boolean).join(" ");
    const plate = formatPlate(order.vehicle_plate);
    return model ? `${model} · ${plate}` : plate;
  };

  function formatPlate(plate: string | null): string {
    if (!plate) return "- SPZ -";
    const cleaned = plate.replace(/\s+/g, "").toUpperCase();
    if (cleaned.length === 7) return `${cleaned.slice(0, 3)} ${cleaned.slice(3)}`;
    if (cleaned.length === 8) return `${cleaned.slice(0, 4)} ${cleaned.slice(4)}`;
    return plate.toUpperCase();
  }

  return (
    <section className="space-y-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {kpis.map((tile) => {
          const Icon = tile.icon;
          const iconColor: Record<string, string> = {
            slate: "text-gray-500",
            orange: "text-orange-400",
            blue: "text-blue-400",
            green: "text-green-400",
          };
          return (
            <div key={tile.label} className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white px-6 py-5 shadow-sm">
              <div className="flex items-center gap-2">
                <Icon className={cn("h-4 w-4", iconColor[tile.tone])} />
                <p className="text-xs text-ink-tertiary">{tile.label}</p>
              </div>
              <p className="text-4xl font-bold text-gray-900">{tile.value}</p>
              <p className="text-xs text-ink-tertiary">{tile.subtitle}</p>
            </div>
          );
        })}
      </div>

      {radarAlerts &&
      (radarAlerts.stkDueCount > 0 ||
        radarAlerts.pendingApprovalCount > 0 ||
        radarAlerts.overdueInvoicesCount > 0 ||
        radarAlerts.oilServiceCount > 0) ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-3 shadow-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 pr-1 text-xs font-semibold uppercase tracking-wide text-ink-secondary">
              <BellRing className="h-3.5 w-3.5 text-brand-600" />
              Servisní radar
            </span>

            {radarAlerts.stkDueCount > 0 ? (
              <Link
                href="/dashboard/pripominky?tab=stk"
                className="inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-red-50 px-3 py-1 text-xs font-medium text-red-700 transition hover:bg-red-100"
              >
                <ShieldAlert className="h-3.5 w-3.5" />
                STK k řešení: {radarAlerts.stkDueCount}
              </Link>
            ) : null}

            {radarAlerts.pendingApprovalCount > 0 ? (
              <Link
                href="/dashboard/zakazky?status=pending_approval"
                className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800 transition hover:bg-amber-100"
              >
                <Clock3 className="h-3.5 w-3.5" />
                Čeká na schválení v portálu: {radarAlerts.pendingApprovalCount}
              </Link>
            ) : null}

            {radarAlerts.overdueInvoicesCount > 0 ? (
              <Link
                href="/dashboard/pripominky?tab=invoice"
                className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-3 py-1 text-xs font-medium text-rose-700 transition hover:bg-rose-100"
              >
                <CreditCard className="h-3.5 w-3.5" />
                Faktury po splatnosti: {radarAlerts.overdueInvoicesCount}
              </Link>
            ) : null}

            {radarAlerts.oilServiceCount > 0 ? (
              <Link
                href="/dashboard/pripominky?tab=service"
                className="inline-flex items-center gap-1.5 rounded-full border border-brand-200 bg-brand-50 px-3 py-1 text-xs font-medium text-brand-700 transition hover:bg-brand-100"
              >
                <Wrench className="h-3.5 w-3.5" />
                Výměna oleje: {radarAlerts.oilServiceCount}
              </Link>
            ) : null}
          </div>

          <Link
            href="/dashboard/pripominky"
            className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:text-brand-700 hover:underline"
          >
            Otevřít Připomínky
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      ) : null}

      <div className="flex items-center gap-3">
        <div className="h-px flex-1 bg-slate-200" />
        <span className="text-[10px] font-medium uppercase tracking-widest text-ink-tertiary">Aktivní zakázky</span>
        <div className="h-px flex-1 bg-slate-200" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3">
        <section className="p-5 border-r border-gray-200">
          <header className="mb-4 flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-orange-400" />
            <p className="text-sm font-semibold text-orange-500">Příjem</p>
          </header>
          <div className="space-y-3">
            {receivedOrders.length === 0
              ? renderEmpty("Žádné zakázky na příjmu")
              : receivedOrders.map((order) => {
                  const arrival = formatArrivalTime(order.scheduled_date);
                  return (
                    <article
                      key={order.id}
                      className="relative bg-white rounded-xl p-4 border border-slate-200 min-h-[200px] flex flex-col justify-between"
                    >
                      <span className="absolute left-0 top-4 h-8 w-1.5 rounded-r-full bg-orange-400" />
                      <div className="flex items-start justify-between gap-2">
                        <Link
                          href={`/dashboard/zakazky/${order.id}`}
                          className="text-sm font-medium text-ink-secondary hover:text-brand-600 hover:underline"
                        >
                          {order.customer_name ?? "Neznámý zákazník"}
                        </Link>
                        <Link
                          href={`/dashboard/zakazky/${order.id}`}
                          aria-label="Otevřít detail zakázky"
                          className="rounded-md p-1 text-ink-tertiary hover:bg-slate-100 hover:text-brand-600"
                        >
                          <ArrowUpRight className="h-4 w-4" />
                        </Link>
                      </div>
                      {editingScheduleId === order.id ? (
                        <div className="mt-2 flex items-center gap-2">
                          <input
                            type="datetime-local"
                            value={editValue}
                            onChange={(event) => setEditValue(event.target.value)}
                            onBlur={() => setEditingScheduleId(null)}
                            className="text-sm border border-orange-300 rounded-md px-2 py-1 focus:outline-none focus:ring-2 focus:ring-orange-400"
                          />
                          <button
                            type="button"
                            className="text-xs bg-orange-500 text-white px-2 py-1 rounded"
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={() =>
                              startTransition(async () => {
                                const supabase = createClient();
                                const scheduleValue = editValue ? new Date(editValue).toISOString() : null;
                                const { error } = await supabase
                                  .from("work_orders")
                                  .update({ scheduled_date: scheduleValue } as never)
                                  .eq("id", order.id);
                                if (error) {
                                  toastError("Termín přijetí se nepodařilo uložit.");
                                  return;
                                }
                                setEditingScheduleId(null);
                                toastSuccess("Termín přijetí byl uložen.");
                                refreshDashboard();
                              })
                            }
                          >
                            Uložit
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingScheduleId(order.id);
                            setEditValue(toDateTimeLocalValue(order.scheduled_date));
                          }}
                          className={cn(
                            "mt-2 inline-flex cursor-pointer items-center gap-1 text-sm",
                            arrival.isMissing
                              ? "text-ink-tertiary"
                              : arrival.isDelayed
                              ? "font-semibold text-red-600"
                              : "text-slate-600"
                          )}
                        >
                          <Clock3 className="h-4 w-4 text-ink-tertiary" />
                          {arrival.isDelayed ? `${arrival.label} · Zpoždění` : arrival.label}
                        </button>
                      )}
                      <p className="mt-2 text-xs text-ink-tertiary">{formatVehicleWithPlate(order)}</p>
                      {order.title ? (
                        <Link
                          href={`/dashboard/zakazky/${order.id}`}
                          className="mt-2 flex items-start gap-1.5 text-sm font-medium text-slate-700 hover:text-brand-600 hover:underline line-clamp-2"
                        >
                          <Wrench className="mt-0.5 h-4 w-4 shrink-0 text-ink-tertiary" />
                          <span>{order.title}</span>
                        </Link>
                      ) : null}
                      {order.title && order.description && order.description.length < 80 ? (
                        <p className="mt-1 text-xs text-ink-tertiary">{order.description}</p>
                      ) : null}
                      <div className="mt-4 grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          className="flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-orange-400 bg-white text-sm font-semibold text-orange-600 hover:bg-orange-50 disabled:opacity-60"
                          onClick={() => handleStatusChange(order.id, "in_progress")}
                          disabled={isPending}
                        >
                          Převzít
                        </button>
                        <button
                          type="button"
                          className="flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white text-sm text-ink-secondary hover:bg-gray-50 disabled:opacity-60"
                          onClick={() => setNoShowModalOrderId(order.id)}
                          disabled={isPending}
                        >
                          Nedorazil
                        </button>
                      </div>
                    </article>
                  );
                })}
          </div>
        </section>

        <section className="p-5 border-r border-gray-200">
          <header className="mb-4 flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-blue-400" />
            <p className="text-sm font-semibold text-blue-500">Probíhá</p>
          </header>
          <div className="space-y-3">
            {inProgressOrders.length === 0
              ? renderEmpty("Žádné zakázky v práci")
              : inProgressOrders.map((order) => {
                  if (order.status === "waiting_parts") {
                    return (
                      <article
                        key={order.id}
                        className="relative bg-white rounded-xl p-4 border border-slate-200 min-h-[200px] flex flex-col justify-between"
                      >
                        <span className="absolute left-0 top-4 h-8 w-1.5 rounded-r-full bg-[#0D2B6B]" />
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <Link
                              href={`/dashboard/zakazky/${order.id}`}
                              className="text-sm font-medium text-gray-700 hover:text-brand-600 hover:underline"
                            >
                              {formatPlate(order.vehicle_plate)}
                            </Link>
                            <div className="flex items-center gap-1">
                              <p className="inline-flex rounded-md bg-[#E3F2FD] px-2 py-1 text-[10px] font-bold uppercase tracking-widest text-[#0D2B6B]">
                                Čeká na díly
                              </p>
                              <Link
                                href={`/dashboard/zakazky/${order.id}`}
                                aria-label="Otevřít detail zakázky"
                                className="rounded-md p-1 text-ink-tertiary hover:bg-slate-100 hover:text-brand-600"
                              >
                                <ArrowUpRight className="h-4 w-4" />
                              </Link>
                            </div>
                          </div>
                          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                            <p className="inline-flex items-center gap-1 text-sm text-ink-secondary">
                              <Clock3 className="h-4 w-4 text-ink-tertiary" />
                              {formatWaitingSince(order.status_entered_at)}
                            </p>
                            <WorkOrderTimer
                              workOrderId={order.id}
                              initialIsRunning={order.timer_is_running}
                              initialStartedAt={order.timer_started_at}
                              initialTotalSeconds={order.timer_total_seconds}
                              variant="compact"
                            />
                          </div>
                          <p className="mt-2 text-xs text-ink-tertiary">
                            {order.customer_name ?? "Neznámý zákazník"} · {order.vehicle_make ?? ""} {order.vehicle_model ?? ""}
                          </p>
                          {order.title ? (
                            <Link
                              href={`/dashboard/zakazky/${order.id}`}
                              className="mt-2 flex items-start gap-1.5 text-sm font-medium text-slate-700 hover:text-brand-600 hover:underline line-clamp-2"
                            >
                              <Wrench className="mt-0.5 h-4 w-4 shrink-0 text-ink-tertiary" />
                              <span>{order.title}</span>
                            </Link>
                          ) : null}
                        </div>
                        <div className="mt-4 grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            className="flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-[#0D2B6B] bg-white text-sm font-semibold text-[#0D2B6B] hover:bg-[#E3F2FD] disabled:opacity-60"
                            onClick={() => handleStatusChange(order.id, "in_progress")}
                            disabled={isPending}
                          >
                            Díly dorazily
                          </button>
                          <button
                            type="button"
                            className="flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white text-sm text-ink-secondary hover:bg-gray-50 disabled:opacity-60"
                            onClick={() => { setPartsModalOrderId(order.id); setPartsNote(""); }}
                          >
                            Nedostupné
                          </button>
                        </div>
                      </article>
                    );
                  }

                  return (
                    <article
                      key={order.id}
                      className="relative bg-white rounded-xl p-4 border border-slate-200 min-h-[200px] flex flex-col justify-between"
                    >
                    <span
                      className={`absolute left-0 top-4 h-8 w-1.5 rounded-r-full ${
                        order.status === "waiting_customer" ? "bg-[#BBDEFB]" : "bg-blue-400"
                      }`}
                    />
                    {order.status === "in_progress" ? (
                      <>
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <Link
                              href={`/dashboard/zakazky/${order.id}`}
                              className="text-sm font-medium text-gray-700 hover:text-brand-600 hover:underline"
                            >
                              {formatPlate(order.vehicle_plate)}
                            </Link>
                            <div className="flex items-center gap-1">
                              {order.pause_reason === "complaint" ? (
                                <p className="inline-flex rounded-md bg-red-50 px-2 py-1 text-[10px] font-bold uppercase tracking-widest text-red-600">
                                  Reklamace
                                </p>
                              ) : (
                                <p className="inline-flex rounded-md bg-blue-50 px-2 py-1 text-[10px] font-bold uppercase tracking-widest text-blue-700">
                                  V opravě
                                </p>
                              )}
                              <Link
                                href={`/dashboard/zakazky/${order.id}`}
                                aria-label="Otevřít detail zakázky"
                                className="rounded-md p-1 text-ink-tertiary hover:bg-slate-100 hover:text-brand-600"
                              >
                                <ArrowUpRight className="h-4 w-4" />
                              </Link>
                            </div>
                          </div>
                          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                            <p className="inline-flex items-center gap-1 text-sm text-ink-secondary">
                              <Clock3 className="h-4 w-4 text-ink-tertiary" />
                              {formatWaitingSince(order.status_entered_at)}
                            </p>
                            <WorkOrderTimer
                              workOrderId={order.id}
                              initialIsRunning={order.timer_is_running}
                              initialStartedAt={order.timer_started_at}
                              initialTotalSeconds={order.timer_total_seconds}
                              variant="compact"
                            />
                          </div>
                          <p className="mt-2 text-xs text-ink-tertiary">
                            {order.customer_name ?? "Neznámý zákazník"} · {order.vehicle_make ?? ""} {order.vehicle_model ?? ""}
                          </p>
                          {order.title ? (
                            <Link
                              href={`/dashboard/zakazky/${order.id}`}
                              className="mt-2 flex items-start gap-1.5 text-sm font-medium text-slate-700 hover:text-brand-600 hover:underline line-clamp-2"
                            >
                              <Wrench className="mt-0.5 h-4 w-4 shrink-0 text-ink-tertiary" />
                              <span>{order.title}</span>
                            </Link>
                          ) : null}
                        </div>
                        <div className="mt-4 grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            className="flex h-10 items-center justify-center gap-1 rounded-lg border border-blue-400 bg-white text-sm font-semibold text-blue-600 hover:bg-blue-50 disabled:opacity-60"
                            onClick={() => { setCompleteModalOrderId(order.id); setCompleteNote(""); }}
                            disabled={isPending}
                          >
                            Dokončit
                          </button>
                          <button
                            type="button"
                            className="flex h-10 items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white text-sm text-ink-secondary hover:bg-gray-50 disabled:opacity-60"
                            onClick={() => { setInterruptModalOrderId(order.id); setInterruptNote(""); }}
                            disabled={isPending}
                          >
                            Přerušit
                          </button>
                        </div>
                      </>
                    ) : order.status === "waiting_customer" ? (
                      <>
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <Link
                              href={`/dashboard/zakazky/${order.id}`}
                              className="text-sm font-medium text-gray-700 hover:text-brand-600 hover:underline"
                            >
                              {formatPlate(order.vehicle_plate)}
                            </Link>
                            <div className="flex items-center gap-1">
                              <p className="inline-flex rounded-md bg-[#BBDEFB] px-2 py-1 text-[10px] font-bold uppercase tracking-widest text-[#1976D2]">
                                Čeká na zákazníka
                              </p>
                              <Link
                                href={`/dashboard/zakazky/${order.id}`}
                                aria-label="Otevřít detail zakázky"
                                className="rounded-md p-1 text-ink-tertiary hover:bg-slate-100 hover:text-brand-600"
                              >
                                <ArrowUpRight className="h-4 w-4" />
                              </Link>
                            </div>
                          </div>
                          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                            <p className="inline-flex items-center gap-1 text-sm text-ink-secondary">
                              <Clock3 className="h-4 w-4 text-ink-tertiary" />
                              {formatWaitingSince(order.status_entered_at)}
                            </p>
                            <WorkOrderTimer
                              workOrderId={order.id}
                              initialIsRunning={order.timer_is_running}
                              initialStartedAt={order.timer_started_at}
                              initialTotalSeconds={order.timer_total_seconds}
                              variant="compact"
                            />
                          </div>
                          <p className="mt-2 text-xs text-ink-tertiary">
                            {order.customer_name ?? "Neznámý zákazník"} · {order.vehicle_make ?? ""} {order.vehicle_model ?? ""}
                          </p>
                          {order.title ? (
                            <Link
                              href={`/dashboard/zakazky/${order.id}`}
                              className="mt-2 flex items-start gap-1.5 text-sm font-medium text-slate-700 hover:text-brand-600 hover:underline line-clamp-2"
                            >
                              <Wrench className="mt-0.5 h-4 w-4 shrink-0 text-ink-tertiary" />
                              <span>{order.title}</span>
                            </Link>
                          ) : null}
                          {order.pause_note ? (
                            <div className="mt-2 flex items-start gap-1.5 rounded-lg bg-[#BBDEFB] px-2.5 py-1.5 text-xs text-[#1976D2]">
                              <FileText className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                              <span className="line-clamp-2">{order.pause_note}</span>
                            </div>
                          ) : null}
                        </div>
                        <div className="mt-4 grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => handleStatusChange(order.id, "in_progress")}
                            disabled={isPending}
                            className="flex h-10 w-full items-center justify-center rounded-lg border border-[#1976D2] bg-white text-sm font-semibold text-[#1976D2] hover:bg-[#BBDEFB] disabled:opacity-60"
                          >
                            Schváleno
                          </button>
                          <button
                            type="button"
                            onClick={() => { setCustomerRejectedModalOrderId(order.id); setPartialRepairNote(""); }}
                            className="flex h-10 w-full items-center justify-center rounded-lg border border-gray-300 bg-white text-sm text-ink-secondary hover:bg-gray-50"
                          >
                            Zamítnuto
                          </button>
                        </div>
                      </>
                    ) : (
                      <>
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <Link
                              href={`/dashboard/zakazky/${order.id}`}
                              className="text-sm font-medium text-gray-700 hover:text-brand-600 hover:underline"
                            >
                              {formatPlate(order.vehicle_plate)}
                            </Link>
                            <div className="flex items-center gap-1">
                              <p className="inline-flex rounded-md bg-slate-100 px-2 py-1 text-[10px] font-bold uppercase tracking-widest text-slate-700">
                                Diagnostika
                              </p>
                              <Link
                                href={`/dashboard/zakazky/${order.id}`}
                                aria-label="Otevřít detail zakázky"
                                className="rounded-md p-1 text-ink-tertiary hover:bg-slate-100 hover:text-brand-600"
                              >
                                <ArrowUpRight className="h-4 w-4" />
                              </Link>
                            </div>
                          </div>
                          <p className="mt-2 inline-flex items-center gap-1 text-sm text-slate-600">
                            <Clock3 className="h-4 w-4 text-ink-tertiary" />
                            {formatWaitingSince(order.status_entered_at)}
                          </p>
                          <p className="mt-2 text-xs text-ink-tertiary">
                            {order.customer_name ?? "Neznámý zákazník"} · {order.vehicle_make ?? ""} {order.vehicle_model ?? ""}
                          </p>
                          {order.title ? (
                            <Link
                              href={`/dashboard/zakazky/${order.id}`}
                              className="mt-2 flex items-start gap-1.5 text-sm font-medium text-slate-700 hover:text-brand-600 hover:underline line-clamp-2"
                            >
                              <Wrench className="mt-0.5 h-4 w-4 shrink-0 text-ink-tertiary" />
                              <span>{order.title}</span>
                            </Link>
                          ) : null}
                        </div>
                        <button
                          type="button"
                          className="mt-4 flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-blue-400 bg-white text-sm font-semibold text-blue-600 hover:bg-blue-50 disabled:opacity-60"
                          onClick={() => handleStatusChange(order.id, "in_progress")}
                          disabled={isPending}
                        >
                          <PlayCircle className="h-4 w-4 text-ink-tertiary" />
                          Zahájit opravu
                        </button>
                      </>
                    )}
                    </article>
                  );
                })}
          </div>
        </section>

        <section className="p-5">
          <header className="mb-4 flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-green-400" />
            <p className="text-sm font-semibold text-green-500">Výdej</p>
          </header>
          <div className="space-y-3">
            {doneTodayOrders.length === 0
              ? renderEmpty("Dnes žádný výdej")
              : doneTodayOrders.map((order) => (
                  <article
                    key={order.id}
                    className="relative bg-white rounded-xl p-4 border border-slate-200 min-h-[200px] flex flex-col justify-between"
                  >
                    <span className="absolute left-0 top-4 h-8 w-1.5 rounded-r-full bg-green-400" />
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <Link
                          href={`/dashboard/zakazky/${order.id}`}
                          className="text-sm font-medium text-gray-700 hover:text-brand-600 hover:underline"
                        >
                          {order.customer_name ?? "Neznámý zákazník"}
                        </Link>
                        <div className="flex items-center gap-1">
                          {order.pause_reason === "no_repair" && (
                            <span className="inline-flex rounded-md bg-gray-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest text-ink-secondary">
                              Nedokončeno
                            </span>
                          )}
                          <Link
                            href={`/dashboard/zakazky/${order.id}`}
                            aria-label="Otevřít detail zakázky"
                            className="rounded-md p-1 text-ink-tertiary hover:bg-slate-100 hover:text-brand-600"
                          >
                            <ArrowUpRight className="h-4 w-4" />
                          </Link>
                        </div>
                      </div>
                      <p className="mt-2 inline-flex items-center gap-1 text-sm text-ink-secondary">
                        <Clock3 className="h-4 w-4 text-ink-tertiary" />
                        {order.pickup_scheduled_at
                          ? new Intl.DateTimeFormat("cs-CZ", { dateStyle: "short", timeStyle: "short" }).format(new Date(order.pickup_scheduled_at))
                          : "Čas výdeje neurčen"}
                      </p>
                      <p className="mt-2 text-xs text-ink-tertiary">
                        {order.vehicle_make ?? ""} {order.vehicle_model ?? ""} · {formatPlate(order.vehicle_plate)}
                      </p>
                      {order.title ? (
                        <Link
                          href={`/dashboard/zakazky/${order.id}`}
                          className="mt-2 flex items-start gap-1.5 text-sm font-medium text-slate-700 hover:text-brand-600 hover:underline line-clamp-2"
                        >
                          <Wrench className="mt-0.5 h-4 w-4 shrink-0 text-ink-tertiary" />
                          <span>{order.title}</span>
                        </Link>
                      ) : null}
                    </div>
                    <div className="mt-4 grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => { setDeliverModalOrderId(order.id); setDeliverNote(""); }}
                        className="flex h-10 w-full items-center justify-center rounded-lg border border-green-500 bg-white text-sm font-semibold text-green-700 hover:bg-green-50"
                      >
                        Vydat vozidlo
                      </button>
                      <button
                        type="button"
                        onClick={() => { setProblemModalOrderId(order.id); setComplaintNote(""); }}
                        className="flex h-10 w-full items-center justify-center rounded-lg border border-gray-300 bg-white text-sm text-ink-secondary hover:bg-gray-50"
                      >
                        Problém / Změna
                      </button>
                    </div>
                  </article>
                ))}
          </div>
        </section>
        {partsModalOrderId && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
            <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
              <h2 className="mb-1 text-base font-semibold text-gray-900">Díly nedostupné — jak dál?</h2>
              <p className="mb-4 text-sm text-ink-secondary">Zakázka přejde do stavu Čeká na rozhodnutí zákazníka.</p>
              <textarea
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-red-300"
                rows={3}
                placeholder="Dodavatel zrušil objednávku, zavolat zákazníkovi..."
                value={partsNote}
                onChange={(e) => setPartsNote(e.target.value)}
              />
              <div className="mt-4 flex gap-3">
                <button
                  type="button"
                  className="flex-1 rounded-lg border border-gray-200 bg-white py-2 text-sm text-ink-secondary hover:bg-gray-50"
                  onClick={() => { setPartsModalOrderId(null); setPartsNote(""); }}
                >
                  Zrušit
                </button>
                <button
                  type="button"
                  className="flex-1 rounded-lg bg-red-600 py-2 text-sm font-semibold text-white hover:bg-red-700"
                  onClick={() =>
                    startTransition(async () => {
                      await markPartsUnavailable(partsModalOrderId, partsNote);
                      setPartsModalOrderId(null);
                      setPartsNote("");
                      refreshDashboard();
                    })
                  }
                >
                  Potvrdit
                </button>
              </div>
            </div>
          </div>
        )}
        {noShowModalOrderId && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
            <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
              <h2 className="mb-1 text-base font-semibold text-gray-900">Zákazník nedorazil</h2>
              <p className="mb-6 text-sm text-ink-secondary">Jak chceš zakázku vyřešit?</p>
              <div className="flex flex-col gap-3">
                <button
                  type="button"
                  className="flex h-14 w-full items-center justify-center rounded-xl border border-brand-400 bg-white text-sm font-semibold text-brand-600 hover:bg-brand-50 disabled:opacity-60"
                  onClick={() =>
                    startTransition(async () => {
                      const orderId = noShowModalOrderId;
                      await postponeWorkOrder(orderId);
                      setNoShowModalOrderId(null);
                      window.location.assign(`/dashboard/kalendar?reschedule=${orderId}`);
                    })
                  }
                  disabled={isPending}
                >
                  Přesunout na jindy
                </button>
                <button
                  type="button"
                  className="flex h-14 w-full items-center justify-center rounded-xl border border-red-200 bg-white text-sm font-semibold text-red-600 hover:bg-red-50 disabled:opacity-60"
                  onClick={() =>
                    startTransition(async () => {
                      await cancelWorkOrder(noShowModalOrderId);
                      setNoShowModalOrderId(null);
                      refreshDashboard();
                    })
                  }
                  disabled={isPending}
                >
                  Zrušit zakázku
                </button>
                <button
                  type="button"
                  className="mt-1 text-sm text-ink-tertiary hover:text-gray-600"
                  onClick={() => setNoShowModalOrderId(null)}
                >
                  Zpět
                </button>
              </div>
            </div>
          </div>
        )}
        {interruptModalOrderId && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
            <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
              <h2 className="mb-1 text-base font-semibold text-gray-900">Důvod přerušení práce</h2>
              <p className="mb-4 text-sm text-ink-secondary">Karta zůstane v Probíhá se změněným stavem.</p>
              <div className="flex flex-col gap-3">
                <button
                  type="button"
                  className="flex h-14 w-full items-center justify-center rounded-xl border border-[#0D2B6B] bg-white text-sm font-semibold text-[#0D2B6B] hover:bg-[#E3F2FD] disabled:opacity-60"
                  onClick={() => {
                    const orderId = interruptModalOrderId!;
                    const note = interruptNote;
                    startTransition(async () => {
                      const result = await interruptWorkOrder(orderId, "waiting_parts", note);
                      if (!result.success) {
                        const fallback = await updateWorkOrderStatus(orderId, "waiting_parts");
                        if (!fallback.success) {
                          toastError(result.error ?? fallback.error ?? "Nepodařilo se změnit stav zakázky.");
                          return;
                        }
                        if (note.trim()) {
                          const supabase = createClient();
                          const { data: authData } = await supabase.auth.getUser();
                          if (authData.user) {
                            await supabase.from("work_order_notes").insert({
                              work_order_id: orderId,
                              user_id: authData.user.id,
                              note_type: "internal",
                              content: note.trim(),
                            } as never);
                          }
                        }
                      }
                      setInterruptModalOrderId(null);
                      setInterruptNote("");
                      refreshDashboard();
                    });
                  }}
                  disabled={isPending}
                >
                  Čekám na díly
                </button>
                <button
                  type="button"
                  className="flex h-14 w-full items-center justify-center rounded-xl border border-brand-400 bg-white text-sm font-semibold text-brand-600 hover:bg-brand-50 disabled:opacity-60"
                  onClick={() => {
                    const orderId = interruptModalOrderId!;
                    const note = interruptNote;
                    startTransition(async () => {
                      const result = await interruptWorkOrder(orderId, "waiting_customer", note);
                      if (!result.success) {
                        const fallback = await updateWorkOrderStatus(orderId, "pozastaveno");
                        if (!fallback.success) {
                          toastError(result.error ?? fallback.error ?? "Nepodařilo se změnit stav zakázky.");
                          return;
                        }
                        if (note.trim()) {
                          const supabase = createClient();
                          const { data: authData } = await supabase.auth.getUser();
                          if (authData.user) {
                            await supabase.from("work_order_notes").insert({
                              work_order_id: orderId,
                              user_id: authData.user.id,
                              note_type: "internal",
                              content: note.trim(),
                            } as never);
                          }
                        }
                      }
                      setInterruptModalOrderId(null);
                      setInterruptNote("");
                      refreshDashboard();
                    });
                  }}
                  disabled={isPending}
                >
                  Čekám na zákazníka
                </button>
                <textarea
                  className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-brand-300"
                  rows={2}
                  placeholder="Potřebujeme pravé rameno, volat Novákovi ohledně ceny..."
                  value={interruptNote}
                  onChange={(e) => setInterruptNote(e.target.value)}
                />
                <button
                  type="button"
                  className="text-sm text-ink-tertiary hover:text-gray-600"
                  onClick={() => setInterruptModalOrderId(null)}
                >
                  Zpět
                </button>
              </div>
            </div>
          </div>
        )}
        {completeModalOrderId && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
            <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
              <h2 className="mb-1 text-base font-semibold text-gray-900">Oprava dokončena!</h2>
              <p className="mb-4 text-sm text-ink-secondary">Chceš naplánovat výdej vozidla?</p>
              <textarea
                className="mb-4 w-full rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-brand-300"
                rows={2}
                placeholder="Poznámka k dokončení (volitelné)..."
                value={completeNote}
                onChange={(e) => setCompleteNote(e.target.value)}
              />
              <div className="flex flex-col gap-3">
                <button
                  type="button"
                  className="flex h-14 w-full items-center justify-center rounded-xl bg-brand-600 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
                  onClick={() =>
                    startTransition(async () => {
                      const orderId = completeModalOrderId;
                      await completeWorkOrder(orderId, completeNote);
                      setCompleteModalOrderId(null);
                      setCompleteNote("");
                      window.location.assign(`/dashboard/kalendar?reschedule=${orderId}`);
                    })
                  }
                  disabled={isPending}
                >
                  Naplánovat v kalendáři
                </button>
                <button
                  type="button"
                  className="flex h-14 w-full items-center justify-center rounded-xl border border-gray-300 bg-white text-sm font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-60"
                  onClick={() =>
                    startTransition(async () => {
                      await completeWorkOrder(completeModalOrderId, completeNote);
                      setCompleteModalOrderId(null);
                      setCompleteNote("");
                      refreshDashboard();
                    })
                  }
                  disabled={isPending}
                >
                  Zatím neurčeno
                </button>
                <button
                  type="button"
                  className="text-sm text-ink-tertiary hover:text-gray-600"
                  onClick={() => setCompleteModalOrderId(null)}
                >
                  Zpět
                </button>
              </div>
            </div>
          </div>
        )}
        {customerRejectedModalOrderId && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
            <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl">
              <h2 className="mb-1 text-lg font-bold text-gray-900">Zákazník neschválil postup</h2>
              <p className="mb-4 text-sm text-ink-secondary">Jak dál?</p>
              <textarea
                value={partialRepairNote}
                onChange={(e) => setPartialRepairNote(e.target.value)}
                placeholder="Poznámka k částečné opravě (volitelné)"
                className="mb-4 w-full resize-none rounded-xl border border-gray-200 p-3 text-sm focus:border-blue-400 focus:outline-none"
                rows={2}
              />
              <div className="flex flex-col gap-3">
                <button
                  type="button"
                  onClick={handlePartialRepairConfirm}
                  className="flex h-14 w-full items-center justify-center rounded-xl bg-brand-600 text-sm font-semibold text-white hover:bg-brand-700"
                >
                  Částečná oprava – vrátit do opravy
                </button>
                <button
                  type="button"
                  onClick={handleNoRepair}
                  className="flex h-14 w-full items-center justify-center rounded-xl border border-gray-300 bg-white text-sm font-semibold text-gray-700 hover:bg-gray-50"
                >
                  Ukončit bez opravy
                </button>
              </div>
              <button
                type="button"
                onClick={() => { setCustomerRejectedModalOrderId(null); setPartialRepairNote(""); }}
                className="mt-4 w-full text-sm text-ink-tertiary hover:text-gray-600"
              >
                Zpět
              </button>
            </div>
          </div>
        )}
        {deliverModalOrderId && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
            <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl">
              <h2 className="mb-1 text-lg font-bold text-gray-900">Vydat vozidlo zákazníkovi</h2>
              <p className="mb-4 text-sm text-ink-secondary">
                {doneTodayOrders.find((o) => o.id === deliverModalOrderId)?.vehicle_make ?? ""}{" "}
                {doneTodayOrders.find((o) => o.id === deliverModalOrderId)?.vehicle_model ?? ""} ·{" "}
                {formatPlate(doneTodayOrders.find((o) => o.id === deliverModalOrderId)?.vehicle_plate ?? "")}
              </p>
              <textarea
                value={deliverNote}
                onChange={(e) => setDeliverNote(e.target.value)}
                placeholder="Předávací poznámka (volitelné)"
                className="mb-4 w-full resize-none rounded-xl border border-gray-200 p-3 text-sm focus:border-green-400 focus:outline-none"
                rows={2}
              />
              <div className="flex flex-col gap-3">
                <button
                  type="button"
                  onClick={handleDeliverVehicle}
                  className="flex h-14 w-full items-center justify-center rounded-xl bg-green-600 text-sm font-semibold text-white hover:bg-green-700"
                >
                  Potvrdit výdej
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDeliverModalOrderId(null);
                    setDeliverNote("");
                  }}
                  className="w-full text-sm text-ink-tertiary hover:text-gray-600"
                >
                  Zpět
                </button>
              </div>
            </div>
          </div>
        )}

        {problemModalOrderId && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
            <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl">
              <h2 className="mb-1 text-lg font-bold text-gray-900">Co se stalo?</h2>
              <p className="mb-4 text-sm text-ink-secondary">Vyberte jak pokračovat</p>
              <textarea
                value={complaintNote}
                onChange={(e) => setComplaintNote(e.target.value)}
                placeholder="Popis reklamace (vyplňte pro vrácení do opravy)"
                className="mb-4 w-full resize-none rounded-xl border border-gray-200 p-3 text-sm focus:border-red-400 focus:outline-none"
                rows={2}
              />
              <div className="flex flex-col gap-3">
                <button
                  type="button"
                  onClick={handleReturnForComplaint}
                  className="flex h-14 w-full items-center justify-center rounded-xl border border-red-400 bg-white text-sm font-semibold text-red-600 hover:bg-red-50"
                >
                  Vrátit do opravy – Reklamace
                </button>
                <button
                  type="button"
                  onClick={handleDeliverOnInvoice}
                  className="flex h-14 w-full items-center justify-center rounded-xl border border-gray-300 bg-white text-sm font-semibold text-gray-700 hover:bg-gray-50"
                >
                  Vydat na fakturu
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  setProblemModalOrderId(null);
                  setComplaintNote("");
                }}
                className="mt-4 w-full text-sm text-ink-tertiary hover:text-gray-600"
              >
                Zpět
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
