"use client";

import Link from "next/link";
import { ArrowLeft, BellOff, Car, Mail, Phone, ShieldAlert } from "lucide-react";
import { CustomerDetailActions } from "@/components/customers/customer-detail-actions";
import type { TableRow } from "@/lib/database.types";
import { formatCustomerName } from "@/lib/utils";
import { getWorkOrderStatusMeta } from "@/lib/work-order-statuses";

type Customer = TableRow<"customers">;
type Vehicle = TableRow<"vehicles">;
type WorkOrder = Pick<
  TableRow<"work_orders">,
  "id" | "order_number" | "status" | "updated_at" | "total_price"
>;

type CustomerDetailContentProps = {
  customer: Customer;
  vehicles: Vehicle[];
  workOrders: WorkOrder[];
};

const dateFormatter = new Intl.DateTimeFormat("cs-CZ", { dateStyle: "medium" });
const currencyFormatter = new Intl.NumberFormat("cs-CZ", {
  style: "currency",
  currency: "CZK",
  maximumFractionDigits: 0,
});

export function CustomerDetailContent({ customer, vehicles, workOrders }: CustomerDetailContentProps) {
  const fullName = formatCustomerName(customer.first_name, customer.last_name, customer.full_name);
  const customerExt = customer as Customer & {
    marketing_opt_out?: boolean | null;
    anonymized_at?: string | null;
  };
  const initials = fullName
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");

  return (
    <section className="space-y-6">
      <div className="flex items-center justify-between">
        <Link href="/dashboard/zakaznici" className="btn-secondary inline-flex items-center gap-2">
          <ArrowLeft className="h-4 w-4" />
          <span>Zpět</span>
        </Link>
        <CustomerDetailActions customer={customer} />
      </div>

      <header className="flex flex-wrap items-center gap-4">
        <div className="flex h-14 w-14 items-center justify-center rounded-full bg-brand-100 text-lg font-semibold text-brand-700">
          {initials}
        </div>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{fullName}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-4 text-sm text-ink-secondary">
            <p className="inline-flex items-center gap-1.5">
              <Mail className="h-4 w-4 text-ink-tertiary" />
              {customer.email ?? "-"}
            </p>
            <p className="inline-flex items-center gap-1.5">
              <Phone className="h-4 w-4 text-ink-tertiary" />
              {customer.phone ?? "-"}
            </p>
            {customerExt.marketing_opt_out ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800">
                <BellOff className="h-3.5 w-3.5" />
                Připomínky odhlášeny (opt-out)
              </span>
            ) : null}
            {customerExt.anonymized_at ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                <ShieldAlert className="h-3.5 w-3.5" />
                GDPR anonymizováno
              </span>
            ) : null}
          </div>
        </div>
      </header>

      <article className="card p-6">
        <h2 className="mb-4 text-lg font-semibold text-gray-900">Vozidla zákazníka</h2>
        <div className="space-y-2">
          {vehicles.length === 0 ? (
            <p className="rounded-lg border border-dashed border-gray-300 bg-gray-50 px-4 py-6 text-center text-sm text-ink-secondary">
              Zatím nejsou evidována žádná vozidla.
            </p>
          ) : (
            vehicles.map((vehicle) => (
              <Link
                key={vehicle.id}
                href={`/dashboard/vozidla/${vehicle.id}`}
                className="flex items-center justify-between rounded-lg border border-gray-100 px-4 py-3 transition-colors hover:border-brand-200 hover:bg-slate-50"
              >
                <div className="flex items-center gap-2">
                  <Car className="h-4 w-4 text-ink-tertiary" />
                  <p className="text-sm">
                    <span className="font-bold text-brand-700">{vehicle.license_plate}</span>{" "}
                    <span className="text-gray-700">{vehicle.make ?? "Neznámá značka"} {vehicle.model ?? ""}</span>
                  </p>
                </div>
                <p className="text-xs text-ink-secondary">{vehicle.year ?? "-"}</p>
              </Link>
            ))
          )}
        </div>
      </article>

      <article className="card p-6">
        <h2 className="mb-4 text-lg font-semibold text-gray-900">Historie zakázek</h2>
        {workOrders.length === 0 ? (
          <p className="rounded-lg border border-dashed border-gray-300 bg-gray-50 px-4 py-6 text-center text-sm text-ink-secondary">
            Pro tohoto zákazníka zatím nejsou evidované žádné zakázky.
          </p>
        ) : (
          <div className="space-y-3">
            {workOrders.map((order) => {
              const style = getWorkOrderStatusMeta(order.status);
              return (
                <Link
                  key={order.id}
                  href={`/dashboard/zakazky/${order.id}`}
                  className="card flex min-h-[72px] overflow-hidden transition-shadow hover:shadow-md"
                >
                  <span className={`w-1 shrink-0 ${style.stripClass}`} aria-hidden="true" />
                  <div className="flex w-full items-center justify-between gap-4 px-5 py-4">
                    <div>
                      <p className="font-bold text-brand-700">{order.order_number ?? "Bez čísla zakázky"}</p>
                      <p className="text-sm text-ink-secondary">{dateFormatter.format(new Date(order.updated_at))}</p>
                    </div>
                    <div className="text-right">
                      <span className={`rounded-full px-3 py-1 text-xs font-medium ${style.badgeClass}`}>{style.label}</span>
                      <p className="mt-1 text-sm font-semibold text-gray-700">
                        {order.total_price ? currencyFormatter.format(order.total_price) : "-"}
                      </p>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </article>
    </section>
  );
}
