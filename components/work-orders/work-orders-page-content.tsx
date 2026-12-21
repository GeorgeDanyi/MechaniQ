"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { ChevronDown, ChevronUp, ClipboardList, MoreHorizontal, Search } from "lucide-react";
import { deleteWorkOrder } from "@/app/actions/work-orders";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { WorkOrderForm, type CustomerOption } from "@/components/work-orders/work-order-form";
import { cn } from "@/lib/utils";
import { toastError, toastSuccess } from "@/lib/toast";
import { getApprovalStatusMeta } from "@/lib/dvi-types";
import { getWorkOrderStatusMeta, type WorkOrderStatus } from "@/lib/work-order-statuses";

export type WorkOrderListItem = {
  id: string;
  order_number: string | null;
  title: string;
  description: string | null;
  status: WorkOrderStatus;
  approval_status?: string;
  customer_name: string;
  vehicle_plate: string;
  vehicle_label: string;
  estimated_completion: string | null;
  total_price: number | null;
  created_at: string;
  updated_at: string;
  unread_notes_count: number;
};

type WorkOrdersPageContentProps = {
  initialOrders: WorkOrderListItem[];
  initialCustomers: CustomerOption[];
  mechanicOptions: string[];
  autoOpenCustomerId?: string;
  autoOpenVehicleId?: string;
  initialSearch?: string;
  initialStatus?: string;
};

type OrderTab =
  | "all"
  | "pending_approval"
  | "received"
  | "diagnosis"
  | "in_progress"
  | "waiting_parts"
  | "waiting_customer"
  | "done"
  | "delivered"
  | "odlozeno"
  | "pozastaveno"
  | "zruseno";

const dateFormatter = new Intl.DateTimeFormat("cs-CZ", { dateStyle: "medium" });
const currencyFormatter = new Intl.NumberFormat("cs-CZ", {
  style: "currency",
  currency: "CZK",
  maximumFractionDigits: 0,
});
const PAGE_SIZE = 10;

type SortKey = "order_number" | "created_at" | "estimated_completion" | "status";
type SortDirection = "asc" | "desc";

const filterTabs: Array<{ key: OrderTab; label: string }> = [
  { key: "all", label: "Všechny" },
  { key: "pending_approval", label: "Čeká na schválení" },
  { key: "received", label: "Čekající na příjem" },
  { key: "diagnosis", label: "Diagnostika" },
  { key: "in_progress", label: "Probíhá" },
  { key: "waiting_parts", label: "Čekající na díly" },
  { key: "waiting_customer", label: "Čeká na zákazníka" },
  { key: "done", label: "Hotovo" },
  { key: "delivered", label: "Vydáno" },
  { key: "odlozeno", label: "Odloženo" },
  { key: "pozastaveno", label: "Pozastaveno" },
  { key: "zruseno", label: "Zrušeno" },
];

function resolveInitialTab(raw?: string): OrderTab {
  if (!raw) return "all";
  const matched = filterTabs.find((tab) => tab.key === raw);
  return matched ? matched.key : "all";
}

export function WorkOrdersPageContent({
  initialOrders,
  initialCustomers,
  mechanicOptions,
  autoOpenCustomerId,
  autoOpenVehicleId,
  initialSearch,
  initialStatus,
}: WorkOrdersPageContentProps) {
  const router = useRouter();
  const [orders, setOrders] = useState(initialOrders);
  const [isPending, startTransition] = useTransition();
  const [isCreateOpen, setCreateOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState(initialSearch ?? "");
  const [statusFilter, setStatusFilter] = useState<OrderTab>(() => resolveInitialTab(initialStatus));
  const [sortKey, setSortKey] = useState<SortKey>("created_at");
  const [sortDirection, setSortDirection] = useState<SortDirection>("desc");
  const [currentPage, setCurrentPage] = useState(1);
  const [openMenuOrderId, setOpenMenuOrderId] = useState<string | null>(null);
  const [deleteTargetOrder, setDeleteTargetOrder] = useState<WorkOrderListItem | null>(null);
  const [stavOpen, setStavOpen] = useState(false);
  const stavRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (autoOpenCustomerId || autoOpenVehicleId) {
      setCreateOpen(true);
    }
  }, [autoOpenCustomerId, autoOpenVehicleId]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, statusFilter]);

  useEffect(() => {
    const handleOutsideClick = () => setOpenMenuOrderId(null);
    window.addEventListener("click", handleOutsideClick);
    return () => {
      window.removeEventListener("click", handleOutsideClick);
    };
  }, []);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (stavRef.current && !stavRef.current.contains(event.target as Node)) {
        setStavOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  const filteredOrders = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    const plateTerm = term.replace(/\s/g, "");
    return orders.filter((order) => {
      if (statusFilter === "pending_approval" && (order.approval_status !== "pending_approval" || order.status === "zruseno")) return false;
      if (statusFilter === "received" && order.status !== "received") return false;
      if (statusFilter === "diagnosis" && order.status !== "diagnosis") return false;
      if (statusFilter === "waiting_customer" && order.status !== "waiting_customer") return false;
      if (statusFilter === "done" && order.status !== "done") return false;
      if (statusFilter === "delivered" && order.status !== "delivered") return false;
      if (statusFilter === "waiting_parts" && order.status !== "waiting_parts") return false;
      if (statusFilter === "odlozeno" && order.status !== "odlozeno") return false;
      if (statusFilter === "pozastaveno" && order.status !== "pozastaveno") return false;
      if (statusFilter === "zruseno" && order.status !== "zruseno") return false;
      if (statusFilter === "in_progress" && order.status !== "in_progress") return false;

      const searchOrderNumber = order.order_number?.toLowerCase() ?? "";
      const searchPlate = order.vehicle_plate.toLowerCase().replace(/\s/g, "");
      const searchCustomer = order.customer_name.toLowerCase();
      if (term && !searchOrderNumber.includes(term) && !searchPlate.includes(plateTerm) && !searchCustomer.includes(term)) return false;

      return true;
    });
  }, [orders, searchTerm, statusFilter]);

  const sortedOrders = useMemo(() => {
    const sorted = [...filteredOrders];
    sorted.sort((a, b) => {
      let compare = 0;
      if (sortKey === "order_number") {
        const left = a.order_number?.trim() ?? "";
        const right = b.order_number?.trim() ?? "";
        if (!left && right) compare = 1;
        else if (left && !right) compare = -1;
        else compare = left.localeCompare(right, "cs", { numeric: true, sensitivity: "base" });
      } else if (sortKey === "created_at") {
        compare = new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
      } else if (sortKey === "estimated_completion") {
        const left = a.estimated_completion ? new Date(a.estimated_completion).getTime() : null;
        const right = b.estimated_completion ? new Date(b.estimated_completion).getTime() : null;
        if (left === null && right !== null) compare = 1;
        else if (left !== null && right === null) compare = -1;
        else if (left !== null && right !== null) compare = left - right;
      } else {
        compare = getWorkOrderStatusMeta(a.status).sortOrder - getWorkOrderStatusMeta(b.status).sortOrder;
      }

      return sortDirection === "asc" ? compare : -compare;
    });
    return sorted;
  }, [filteredOrders, sortDirection, sortKey]);

  const totalOrders = sortedOrders.length;
  const totalPages = Math.max(1, Math.ceil(totalOrders / PAGE_SIZE));

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const paginatedOrders = useMemo(() => {
    const offset = (currentPage - 1) * PAGE_SIZE;
    return sortedOrders.slice(offset, offset + PAGE_SIZE);
  }, [currentPage, sortedOrders]);

  const firstVisible = totalOrders === 0 ? 0 : (currentPage - 1) * PAGE_SIZE + 1;
  const lastVisible = totalOrders === 0 ? 0 : Math.min(currentPage * PAGE_SIZE, totalOrders);
  const pages = useMemo(() => Array.from({ length: totalPages }, (_, index) => index + 1), [totalPages]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
      return;
    }

    setSortKey(key);
    setSortDirection("asc");
  };

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) return null;
    return sortDirection === "asc" ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />;
  };
  const selectedStatusLabel = statusFilter === "all"
    ? "Stav"
    : (filterTabs.find((tab) => tab.key === statusFilter)?.label ?? "Stav");

  const handleDeleteOrder = () => {
    if (!deleteTargetOrder) return;

    startTransition(async () => {
      const result = await deleteWorkOrder(deleteTargetOrder.id);
      if (!result.success) {
        toastError(result.error ?? "Zakázku se nepodařilo smazat.");
        return;
      }

      setOrders((prev) => prev.filter((order) => order.id !== deleteTargetOrder.id));
      setDeleteTargetOrder(null);
      toastSuccess("Zakázka byla smazána.");
    });
  };

  return (
    <section className="space-y-5">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full sm:w-80">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-tertiary" />
          <input
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
            placeholder="Hledat číslo zakázky, SPZ nebo zákazníka..."
            className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 pl-10 text-sm"
          />
        </div>
        <div className="relative" ref={stavRef}>
          <button
            type="button"
            onClick={() => setStavOpen((prev) => !prev)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full border border-slate-200 bg-white text-sm text-slate-600 hover:bg-slate-50 shadow-sm transition-colors"
          >
            {selectedStatusLabel}
            <ChevronDown className="h-4 w-4 text-ink-tertiary" />
          </button>
          {stavOpen ? (
            <div className="absolute top-full mt-2 right-0 z-50 bg-white rounded-xl border border-slate-200 shadow-lg py-1 min-w-[180px]">
              {filterTabs.map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => {
                    setStatusFilter(tab.key);
                    setStavOpen(false);
                  }}
                  className={cn(
                    "w-full text-left px-4 py-2 text-sm hover:bg-slate-50 text-slate-700",
                    statusFilter === tab.key && "font-medium text-brand-600"
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-ink-secondary">
              <tr>
                <th className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => toggleSort("order_number")}
                    className="inline-flex items-center gap-1 text-xs font-medium uppercase tracking-wide text-ink-secondary"
                  >
                    Číslo zakázky
                    {renderSortIcon("order_number")}
                  </button>
                </th>
                <th className="px-4 py-3">Vozidlo</th>
                <th className="px-4 py-3">SPZ</th>
                <th className="px-4 py-3">Zákazník</th>
                <th className="px-4 py-3">Zakázka / Cena</th>
                <th className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => toggleSort("created_at")}
                    className="inline-flex items-center gap-1 text-xs font-medium uppercase tracking-wide text-ink-secondary"
                  >
                    Datum přijetí
                    {renderSortIcon("created_at")}
                  </button>
                </th>
                <th className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => toggleSort("estimated_completion")}
                    className="inline-flex items-center gap-1 text-xs font-medium uppercase tracking-wide text-ink-secondary"
                  >
                    Termín dokončení
                    {renderSortIcon("estimated_completion")}
                  </button>
                </th>
                <th className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => toggleSort("status")}
                    className="inline-flex items-center gap-1 text-xs font-medium uppercase tracking-wide text-ink-secondary"
                  >
                    Stav
                    {renderSortIcon("status")}
                  </button>
                </th>
                <th className="px-4 py-3 text-right">Akce</th>
              </tr>
            </thead>
            <tbody>
              {totalOrders === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10">
                    <div className="flex flex-col items-center justify-center text-center">
                      <ClipboardList className="mb-3 h-10 w-10 text-ink-tertiary" />
                      <p className="text-sm font-medium text-ink-secondary">Žádné zakázky neodpovídají filtru</p>
                    </div>
                  </td>
                </tr>
              ) : (
                paginatedOrders.map((order) => {
                  const statusMeta = getWorkOrderStatusMeta(order.status);
                  return (
                    <tr
                      key={order.id}
                      onClick={() => router.push(`/dashboard/zakazky/${order.id}`)}
                      className="cursor-pointer border-b border-slate-100 text-slate-700 hover:bg-slate-50"
                    >
                      <td className="px-4 py-4">
                        <Link href={`/dashboard/zakazky/${order.id}`} className="font-semibold text-slate-900 hover:text-brand-600 hover:underline">
                          {order.order_number || "-"}
                        </Link>
                      </td>
                      <td className="px-4 py-4">{order.vehicle_label}</td>
                      <td className="px-4 py-4 font-semibold tracking-wider text-slate-700">{order.vehicle_plate}</td>
                      <td className="px-4 py-4">{order.customer_name}</td>
                      <td className="px-4 py-4 max-w-[240px]">
                        <p className="truncate font-medium text-slate-800">{order.title}</p>
                        {order.total_price != null && Number(order.total_price) > 0 ? (
                          <p className="text-xs font-semibold text-brand-700">
                            {currencyFormatter.format(Number(order.total_price))}
                          </p>
                        ) : null}
                      </td>
                      <td className="px-4 py-4">{dateFormatter.format(new Date(order.created_at))}</td>
                      <td className="px-4 py-4">
                        {order.estimated_completion
                          ? dateFormatter.format(new Date(order.estimated_completion))
                          : "-"}
                      </td>
                      <td className="px-4 py-4">
                        <div className="flex flex-col items-start gap-1">
                          <span className={cn("rounded-full px-3 py-1 text-xs font-medium", statusMeta.outlineBadgeClass)}>
                            {statusMeta.label}
                          </span>
                          {order.approval_status && order.approval_status !== "not_required" ? (
                            <span
                              className={cn(
                                "rounded-full px-2 py-0.5 text-[10px] font-medium",
                                getApprovalStatusMeta(order.approval_status).badgeClass
                              )}
                            >
                              {getApprovalStatusMeta(order.approval_status).label}
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="relative px-4 py-4 text-right">
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            setOpenMenuOrderId((prev) => (prev === order.id ? null : order.id));
                          }}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 text-slate-700 hover:bg-slate-50"
                          aria-label="Akce zakázky"
                        >
                          <MoreHorizontal className="h-4 w-4" />
                        </button>
                        {openMenuOrderId === order.id ? (
                          <div
                            className="absolute right-4 top-12 z-20 min-w-[180px] rounded-lg border border-slate-200 bg-white p-1 shadow-lg"
                            onClick={(event) => event.stopPropagation()}
                          >
                            <Link
                              href={`/dashboard/zakazky/${order.id}`}
                              onClick={() => setOpenMenuOrderId(null)}
                              className="block rounded-md px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50"
                            >
                              Otevřít detail
                            </Link>
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuOrderId(null);
                                setDeleteTargetOrder(order);
                              }}
                              className="block w-full rounded-md px-3 py-2 text-left text-sm text-red-600 hover:bg-red-50"
                            >
                              Smazat zakázku
                            </button>
                          </div>
                        ) : null}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <p className="text-sm text-slate-700">{`Zobrazeno ${firstVisible}–${lastVisible} z celkem ${totalOrders} zakázek`}</p>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setCurrentPage((prev) => Math.max(1, prev - 1))}
            disabled={currentPage === 1}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Předchozí
          </button>
          {pages.map((page) => (
            <button
              key={page}
              type="button"
              onClick={() => setCurrentPage(page)}
              className={cn(
                "rounded-lg border px-3 py-1.5 text-sm",
                page === currentPage
                  ? "border-brand-600 bg-brand-600 text-white"
                  : "border-slate-200 text-slate-700 hover:bg-slate-50"
              )}
            >
              {page}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setCurrentPage((prev) => Math.min(totalPages, prev + 1))}
            disabled={currentPage === totalPages}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Další
          </button>
        </div>
      </div>

      <AlertDialog open={!!deleteTargetOrder} onOpenChange={(open) => !open && setDeleteTargetOrder(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Smazat zakázku?</AlertDialogTitle>
            <AlertDialogDescription>
              Tato akce je nevratná. Zakázka bude trvale odstraněna.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Zrušit</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteOrder}
              disabled={isPending}
              className="bg-red-600 text-white hover:bg-red-700"
            >
              Smazat zakázku
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <WorkOrderForm
        isOpen={isCreateOpen}
        onClose={() => setCreateOpen(false)}
        initialCustomers={initialCustomers}
        initialCustomerId={autoOpenCustomerId}
        initialVehicleId={autoOpenVehicleId}
        mechanicOptions={mechanicOptions}
      />
    </section>
  );
}
