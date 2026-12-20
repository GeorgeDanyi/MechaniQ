"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { ArrowLeft, Building2, CheckSquare, FileStack } from "lucide-react";
import { createFleetBatchInvoice } from "@/app/actions/fleet-invoicing";
import { Button } from "@/components/ui/button";
import type { InvoicePaymentMethod } from "@/lib/database.types";
import { toastError, toastSuccess } from "@/lib/toast";
import { formatLicensePlate } from "@/lib/vehicle-format";

export type FleetCustomerOption = {
  id: string;
  full_name: string;
  customer_type: string;
  ico: string | null;
  dic: string | null;
};

export type UnbilledWorkOrderOption = {
  id: string;
  customer_id: string;
  order_number: string | null;
  title: string;
  status: string;
  total_price: number;
  updated_at: string;
  vehicle_plate: string | null;
  vehicle_name: string;
};

type FleetBatchInvoiceContentProps = {
  customers: FleetCustomerOption[];
  unbilledOrders: UnbilledWorkOrderOption[];
  isVatPayer: boolean;
  vatRate: number;
};

const currencyFormatter = new Intl.NumberFormat("cs-CZ", {
  style: "currency",
  currency: "CZK",
  maximumFractionDigits: 0,
});
const dateFormatter = new Intl.DateTimeFormat("cs-CZ", { dateStyle: "medium" });

function addDaysIso(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}

export function FleetBatchInvoiceContent({
  customers,
  unbilledOrders,
  isVatPayer,
  vatRate,
}: FleetBatchInvoiceContentProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const orderCountByCustomer = useMemo(() => {
    const map = new Map<string, number>();
    for (const order of unbilledOrders) {
      map.set(order.customer_id, (map.get(order.customer_id) ?? 0) + 1);
    }
    return map;
  }, [unbilledOrders]);

  const sortedCustomers = useMemo(() => {
    return [...customers].sort((a, b) => {
      const aCount = orderCountByCustomer.get(a.id) ?? 0;
      const bCount = orderCountByCustomer.get(b.id) ?? 0;
      if (bCount !== aCount) return bCount - aCount;
      if (a.customer_type === "firma" && b.customer_type !== "firma") return -1;
      if (b.customer_type === "firma" && a.customer_type !== "firma") return 1;
      return a.full_name.localeCompare(b.full_name, "cs");
    });
  }, [customers, orderCountByCustomer]);

  const initialCustomerId =
    sortedCustomers.find((c) => (orderCountByCustomer.get(c.id) ?? 0) > 0)?.id ??
    sortedCustomers[0]?.id ??
    "";

  const [selectedCustomerId, setSelectedCustomerId] = useState(initialCustomerId);
  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>(() =>
    unbilledOrders.filter((o) => o.customer_id === initialCustomerId).map((o) => o.id)
  );
  const [issueDate, setIssueDate] = useState(() => addDaysIso(0));
  const [taxPointDate, setTaxPointDate] = useState(() => addDaysIso(0));
  const [dueDate, setDueDate] = useState(() => addDaysIso(14));
  const [paymentMethod, setPaymentMethod] = useState<InvoicePaymentMethod>("transfer");
  const [notes, setNotes] = useState("");

  const customerOrders = useMemo(
    () => unbilledOrders.filter((order) => order.customer_id === selectedCustomerId),
    [unbilledOrders, selectedCustomerId]
  );

  const handleCustomerChange = (nextCustomerId: string) => {
    setSelectedCustomerId(nextCustomerId);
    setSelectedOrderIds(
      unbilledOrders.filter((order) => order.customer_id === nextCustomerId).map((order) => order.id)
    );
  };

  const toggleOrder = (orderId: string) => {
    setSelectedOrderIds((prev) =>
      prev.includes(orderId) ? prev.filter((id) => id !== orderId) : [...prev, orderId]
    );
  };

  const subtotal = useMemo(
    () =>
      customerOrders
        .filter((order) => selectedOrderIds.includes(order.id))
        .reduce((sum, order) => sum + order.total_price, 0),
    [customerOrders, selectedOrderIds]
  );

  const taxAmount = isVatPayer ? Math.round(subtotal * (vatRate / 100)) : 0;
  const grandTotal = subtotal + taxAmount;

  const handleSubmit = () => {
    if (!selectedCustomerId || selectedOrderIds.length === 0) {
      toastError("Vyberte zákazníka a alespoň jednu nefakturovanou zakázku.");
      return;
    }

    startTransition(async () => {
      const result = await createFleetBatchInvoice({
        customerId: selectedCustomerId,
        workOrderIds: selectedOrderIds,
        issueDate,
        taxPointDate,
        dueDate,
        paymentMethod,
        notes,
      });

      if (!result.success || !result.invoiceId) {
        toastError(result.error ?? "Souhrnnou fakturu se nepodařilo vystavit.");
        return;
      }

      toastSuccess("Hromadná faktura pro flotilu byla vystavena.");
      router.push(`/dashboard/faktury/${result.invoiceId}`);
      router.refresh();
    });
  };

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link href="/dashboard/faktury" className="btn-secondary inline-flex items-center gap-2">
            <ArrowLeft className="h-4 w-4" />
            <span>Zpět na faktury</span>
          </Link>
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Hromadná B2B fakturace flotily</h1>
            <p className="text-sm text-ink-secondary">
              Sloučení více dokončených zakázek jednoho firemního zákazníka do jedné měsíční faktury.
            </p>
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <label htmlFor="fleet-customer" className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Building2 className="h-4 w-4 text-brand-600" />
              <span>1. Vyberte firemního zákazníka</span>
            </label>
            <select
              id="fleet-customer"
              value={selectedCustomerId}
              onChange={(event) => handleCustomerChange(event.target.value)}
              className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm outline-none focus:border-brand-600"
            >
              {sortedCustomers.map((customer) => {
                const count = orderCountByCustomer.get(customer.id) ?? 0;
                return (
                  <option key={customer.id} value={customer.id}>
                    {customer.full_name}
                    {customer.ico ? ` (IČO ${customer.ico})` : ""} — {count}{" "}
                    {count === 1 ? "nefakturovaná zakázka" : "nefakturovaných zakázek"}
                  </option>
                );
              })}
            </select>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckSquare className="h-4 w-4 text-brand-600" />
                <h2 className="text-sm font-semibold text-slate-900">
                  2. Zakázky k zahrnutí do souhrnné faktury ({selectedOrderIds.length} / {customerOrders.length})
                </h2>
              </div>
              {customerOrders.length > 0 ? (
                <div className="flex gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setSelectedOrderIds(customerOrders.map((o) => o.id))}
                    className="font-medium text-brand-600 hover:underline"
                  >
                    Vybrat vše
                  </button>
                  <span className="text-slate-300">|</span>
                  <button
                    type="button"
                    onClick={() => setSelectedOrderIds([])}
                    className="font-medium text-slate-500 hover:underline"
                  >
                    Zrušit výběr
                  </button>
                </div>
              ) : null}
            </div>

            {customerOrders.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-4 py-8 text-center text-sm text-ink-secondary">
                Tento zákazník nemá žádné dokončené nebo vydané zakázky bez faktury.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                {customerOrders.map((order) => {
                  const checked = selectedOrderIds.includes(order.id);
                  return (
                    <label
                      key={order.id}
                      className={`flex cursor-pointer items-center justify-between gap-3 px-4 py-3 transition ${
                        checked ? "bg-brand-50/40" : "hover:bg-slate-50"
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleOrder(order.id)}
                          className="h-4 w-4 rounded border-slate-300 text-brand-600"
                        />
                        <div>
                          <p className="text-sm font-semibold text-slate-900">
                            {order.vehicle_plate ? formatLicensePlate(order.vehicle_plate) : "Bez SPZ"}
                            {order.order_number ? ` · ${order.order_number}` : ""}
                          </p>
                          <p className="text-xs text-slate-600">
                            {order.title} ({order.vehicle_name}) · {dateFormatter.format(new Date(order.updated_at))}
                          </p>
                        </div>
                      </div>
                      <span className="shrink-0 text-sm font-bold text-slate-900">
                        {currencyFormatter.format(order.total_price)}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <aside className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-sm font-semibold text-slate-900">Parametry souhrnné faktury</h2>
            <div className="mt-4 space-y-3 text-sm">
              <div>
                <label htmlFor="fleet-issue" className="mb-1 block text-xs font-medium text-slate-600">
                  Datum vystavení
                </label>
                <input
                  id="fleet-issue"
                  type="date"
                  value={issueDate}
                  onChange={(e) => setIssueDate(e.target.value)}
                  className="h-9 w-full rounded-lg border border-slate-300 px-3 text-sm"
                />
              </div>

              {isVatPayer ? (
                <div>
                  <label htmlFor="fleet-duzp" className="mb-1 block text-xs font-medium text-slate-600">
                    DUZP
                  </label>
                  <input
                    id="fleet-duzp"
                    type="date"
                    value={taxPointDate}
                    onChange={(e) => setTaxPointDate(e.target.value)}
                    className="h-9 w-full rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </div>
              ) : null}

              <div>
                <label htmlFor="fleet-due" className="mb-1 block text-xs font-medium text-slate-600">
                  Datum splatnosti
                </label>
                <input
                  id="fleet-due"
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="h-9 w-full rounded-lg border border-slate-300 px-3 text-sm"
                />
              </div>

              <div>
                <label htmlFor="fleet-pay" className="mb-1 block text-xs font-medium text-slate-600">
                  Způsob úhrady
                </label>
                <select
                  id="fleet-pay"
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as InvoicePaymentMethod)}
                  className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                >
                  <option value="transfer">Bankovní převod</option>
                  <option value="card">Kartou</option>
                  <option value="cash">Hotově</option>
                </select>
              </div>

              <div>
                <label htmlFor="fleet-notes" className="mb-1 block text-xs font-medium text-slate-600">
                  Poznámka na faktuře (volitelné)
                </label>
                <textarea
                  id="fleet-notes"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="např. Měsíční vyúčtování vozového parku"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="mt-5 space-y-1.5 border-t border-slate-100 pt-4 text-sm">
              <div className="flex justify-between text-slate-600">
                <span>Vybraných zakázek</span>
                <span className="font-semibold text-slate-900">{selectedOrderIds.length}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>{isVatPayer ? "Základ bez DPH" : "Celkem"}</span>
                <span className="font-semibold text-slate-900">{currencyFormatter.format(subtotal)}</span>
              </div>
              {isVatPayer ? (
                <div className="flex justify-between text-slate-600">
                  <span>DPH ({vatRate} %)</span>
                  <span className="font-semibold text-slate-900">{currencyFormatter.format(taxAmount)}</span>
                </div>
              ) : null}
              <div className="flex justify-between border-t border-slate-100 pt-2 text-base font-bold text-brand-700">
                <span>Celkem k úhradě</span>
                <span>{currencyFormatter.format(grandTotal)}</span>
              </div>
            </div>

            <Button
              type="button"
              disabled={isPending || selectedOrderIds.length === 0}
              onClick={handleSubmit}
              className="mt-5 h-10 w-full gap-2 bg-brand-600 text-white hover:bg-brand-700"
            >
              <FileStack className="h-4 w-4" />
              <span>{isPending ? "Vystavuji fakturu..." : "Vystavit souhrnnou fakturu"}</span>
            </Button>
          </div>
        </aside>
      </div>
    </section>
  );
}
