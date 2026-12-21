"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { createClientComponentClient } from "@supabase/auth-helpers-nextjs";
import { Car, ClipboardList, FileText, Search, Users } from "lucide-react";
import type { Database } from "@/lib/database.types";
import { formatLicensePlate } from "@/lib/vehicle-format";
import { cn } from "@/lib/utils";

type CustomerResult = {
  id: string;
  full_name: string;
  phone: string | null;
};

type VehicleResult = {
  id: string;
  license_plate: string;
  make: string | null;
  model: string | null;
  customer:
    | { id: string; full_name: string }
    | { id: string; full_name: string }[]
    | null;
};

type WorkOrderResult = {
  id: string;
  order_number: string | null;
  title: string;
  description: string | null;
  customer: { full_name: string } | { full_name: string }[] | null;
};

type InvoiceResult = {
  id: string;
  invoice_number: string | null;
  total: number | null;
  customer: { full_name: string } | { full_name: string }[] | null;
};

type SearchItem = {
  id: string;
  label: string;
  description?: string;
  href: string;
  group: "Zákazníci" | "Vozidla" | "Zakázky" | "Faktury";
  icon: "customers" | "vehicles" | "orders" | "invoices";
};

const OPEN_EVENT = "global-search:open";

function getName(value: { full_name: string } | { full_name: string }[] | null | undefined) {
  if (!value) return "";
  if (Array.isArray(value)) return value[0]?.full_name ?? "";
  return value.full_name;
}

export function GlobalSearch({
  tenantUserId = null,
  canAccessFinance = true,
}: {
  tenantUserId?: string | null;
  canAccessFinance?: boolean;
} = {}) {
  const supabase = createClientComponentClient<Database>();
  const router = useRouter();
  const pathname = usePathname();
  const [isOpen, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [isLoading, setLoading] = useState(false);
  const [resolvedTenantId, setResolvedTenantId] = useState<string | null>(tenantUserId);
  const [customers, setCustomers] = useState<CustomerResult[]>([]);
  const [vehicles, setVehicles] = useState<VehicleResult[]>([]);
  const [workOrders, setWorkOrders] = useState<WorkOrderResult[]>([]);
  const [invoices, setInvoices] = useState<InvoiceResult[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (tenantUserId) {
      setResolvedTenantId(tenantUserId);
      return;
    }
    const loadUser = async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      setResolvedTenantId(user?.id ?? null);
    };
    loadUser();
  }, [supabase, tenantUserId]);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      setDebouncedQuery(query.trim());
    }, 300);
    return () => window.clearTimeout(timeout);
  }, [query]);

  useEffect(() => {
    const onOpen = () => setOpen(true);
    const onKeyDown = (event: KeyboardEvent) => {
      const isMac = navigator.platform.toUpperCase().includes("MAC");
      const isShortcut = isMac ? event.metaKey && event.key.toLowerCase() === "k" : event.ctrlKey && event.key.toLowerCase() === "k";
      if (isShortcut) {
        event.preventDefault();
        setOpen((prev) => !prev);
      }
      if (event.key === "Escape") {
        setOpen(false);
      }
    };

    window.addEventListener(OPEN_EVENT, onOpen);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener(OPEN_EVENT, onOpen);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!isOpen || !debouncedQuery || !resolvedTenantId) {
      setCustomers([]);
      setVehicles([]);
      setWorkOrders([]);
      setInvoices([]);
      setActiveIndex(0);
      return;
    }

    const runSearch = async () => {
      setLoading(true);
      const escaped = debouncedQuery
        .replace(/[.,()"'*\\]/g, "")
        .replace(/[%_]/g, (ch) => `\\${ch}`)
        .slice(0, 80);
      if (!escaped.trim()) {
        setCustomers([]);
        setVehicles([]);
        setWorkOrders([]);
        setInvoices([]);
        setLoading(false);
        return;
      }
      const pattern = `%${escaped}%`;

      const [vehiclesResult, customersResult, workOrdersResult, invoicesResult] = await Promise.all([
        supabase
          .from("vehicles")
          .select("id, license_plate, make, model, customer:customers(id, full_name)")
          .eq("user_id", resolvedTenantId)
          .or(`license_plate.ilike.${pattern},vin.ilike.${pattern},make.ilike.${pattern},model.ilike.${pattern}`)
          .limit(5),
        supabase
          .from("customers")
          .select("id, full_name, phone")
          .eq("user_id", resolvedTenantId)
          .or(`full_name.ilike.${pattern},phone.ilike.${pattern}`)
          .limit(3),
        supabase
          .from("work_orders")
          .select("id, order_number, title, description, customer:customers(full_name)")
          .eq("user_id", resolvedTenantId)
          .or(`order_number.ilike.${pattern},title.ilike.${pattern},description.ilike.${pattern}`)
          .limit(3),
        canAccessFinance
          ? supabase
              .from("invoices")
              .select("id, invoice_number, total, customer:customers(full_name)")
              .eq("user_id", resolvedTenantId)
              .ilike("invoice_number", pattern)
              .limit(3)
          : Promise.resolve({ data: [] }),
      ]);

      setCustomers((customersResult.data ?? []) as CustomerResult[]);
      setVehicles((vehiclesResult.data ?? []) as VehicleResult[]);
      setWorkOrders((workOrdersResult.data ?? []) as WorkOrderResult[]);
      setInvoices(canAccessFinance ? ((invoicesResult.data ?? []) as InvoiceResult[]) : []);
      setActiveIndex(0);
      setLoading(false);
    };

    runSearch();
  }, [canAccessFinance, debouncedQuery, isOpen, resolvedTenantId, supabase]);

  const groupedItems = useMemo(() => {
    const customerItems: SearchItem[] = customers.map((item) => ({
      id: `customer-${item.id}`,
      label: item.full_name,
      description: item.phone ?? undefined,
      href: `/dashboard/zakaznici/${item.id}`,
      group: "Zákazníci",
      icon: "customers",
    }));

    const vehicleItems: SearchItem[] = vehicles.map((item) => ({
      id: `vehicle-${item.id}`,
      label: `${formatLicensePlate(item.license_plate)}  •  ${`${item.make ?? "Neznámá značka"} ${item.model ?? ""}`.trim()}`,
      description: getName(item.customer) || "Bez zákazníka",
      href: `/dashboard/vozidla/${item.id}`,
      group: "Vozidla",
      icon: "vehicles",
    }));

    const orderItems: SearchItem[] = workOrders.map((item) => ({
      id: `work-order-${item.id}`,
      label: item.order_number ?? "Bez čísla zakázky",
      description: `${item.title}${getName(item.customer) ? ` - ${getName(item.customer)}` : ""}`,
      href: `/dashboard/zakazky/${item.id}`,
      group: "Zakázky",
      icon: "orders",
    }));

    const invoiceItems: SearchItem[] = invoices.map((item) => ({
      id: `invoice-${item.id}`,
      label: item.invoice_number ?? "Faktura",
      description: [
        getName(item.customer),
        item.total !== null ? `${Math.round(Number(item.total)).toLocaleString("cs-CZ")} Kč` : "",
      ]
        .filter(Boolean)
        .join(" · "),
      href: `/dashboard/faktury/${item.id}`,
      group: "Faktury",
      icon: "invoices",
    }));

    return {
      customers: customerItems,
      vehicles: vehicleItems,
      workOrders: orderItems,
      invoices: invoiceItems,
      flattened: [...vehicleItems, ...customerItems, ...orderItems, ...invoiceItems],
    };
  }, [customers, vehicles, workOrders, invoices]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (!groupedItems.flattened.length) return;
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setActiveIndex((prev) => (prev + 1) % groupedItems.flattened.length);
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        setActiveIndex((prev) => (prev - 1 + groupedItems.flattened.length) % groupedItems.flattened.length);
      }
      if (event.key === "Enter") {
        const selected = groupedItems.flattened[activeIndex];
        if (!selected) return;
        event.preventDefault();
        setOpen(false);
        router.push(selected.href);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeIndex, groupedItems.flattened, isOpen, router]);

  if (!isOpen) return null;

  const highlightVehiclesSection = /^[A-Za-z0-9]/.test(debouncedQuery) && debouncedQuery.length >= 2;
  const sections = [
    { title: "Vozidla", items: groupedItems.vehicles },
    { title: "Zákazníci", items: groupedItems.customers },
    { title: "Zakázky", items: groupedItems.workOrders },
    { title: "Faktury", items: groupedItems.invoices },
  ] as const;

  let runningIndex = -1;

  return (
    <div className="fixed inset-0 z-[100] flex items-start justify-center bg-slate-950/50 p-4 pt-[12vh]">
      <button className="absolute inset-0" aria-label="Zavřít vyhledávání" onClick={() => setOpen(false)} />

      <div className="relative z-10 w-full max-w-2xl overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl">
        <div className="border-b border-slate-200 p-3">
          <div className="flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2">
            <Search className="h-4 w-4 text-ink-secondary" />
            <input
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Hledat zákazníka, SPZ, VIN, zakázku nebo fakturu..."
              className="w-full bg-transparent text-sm text-slate-800 outline-none placeholder:text-ink-tertiary"
            />
            <kbd className="rounded border border-slate-300 bg-slate-50 px-1.5 py-0.5 text-xs text-ink-secondary">
              ESC
            </kbd>
          </div>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-2">
          {!debouncedQuery ? (
            <p className="px-3 py-6 text-center text-sm text-ink-secondary">
              Začněte psát pro vyhledávání v zákaznících, vozidlech, zakázkách a fakturách.
            </p>
          ) : isLoading ? (
            <div className="space-y-2 px-2 py-2">
              <div className="h-10 animate-pulse rounded bg-slate-100" />
              <div className="h-10 animate-pulse rounded bg-slate-100" />
              <div className="h-10 animate-pulse rounded bg-slate-100" />
            </div>
          ) : groupedItems.flattened.length === 0 ? (
            <p className="px-3 py-6 text-center text-sm text-ink-secondary">Nic jsme nenašli.</p>
          ) : (
            sections.map((section) =>
              section.items.length ? (
                <div key={section.title} className="mb-2">
                  <p
                    className={cn(
                      "px-2 py-1 text-xs font-semibold uppercase tracking-wide text-ink-secondary",
                      section.title === "Vozidla" && highlightVehiclesSection && "font-bold text-slate-800"
                    )}
                  >
                    {section.title}
                  </p>
                  <div className="space-y-1">
                    {section.items.map((item) => {
                      runningIndex += 1;
                      const isActive = runningIndex === activeIndex;

                      return (
                        <Link
                          key={item.id}
                          href={item.href}
                          onClick={() => setOpen(false)}
                          className={cn(
                            "flex items-center gap-3 rounded-md px-2 py-2 transition",
                            isActive ? "bg-brand-50" : "hover:bg-slate-100"
                          )}
                        >
                          {item.icon === "customers" ? (
                            <Users className="h-4 w-4 text-brand-600" />
                          ) : item.icon === "vehicles" ? (
                            <Car className="h-4 w-4 text-brand-600" />
                          ) : item.icon === "invoices" ? (
                            <FileText className="h-4 w-4 text-brand-600" />
                          ) : (
                            <ClipboardList className="h-4 w-4 text-brand-600" />
                          )}
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-slate-900">{item.label}</p>
                            {item.description ? (
                              <p className="truncate text-xs text-ink-secondary">{item.description}</p>
                            ) : null}
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              ) : null
            )
          )}
        </div>
      </div>
    </div>
  );
}

export function openGlobalSearch() {
  window.dispatchEvent(new Event(OPEN_EVENT));
}
