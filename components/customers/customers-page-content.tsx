"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { AlertTriangle, ChevronDown, ChevronUp, MoreHorizontal, Search, Upload, UserPlus, Users } from "lucide-react";
import { deleteCustomer, getCustomerById } from "@/app/actions/customers";
import { CustomerForm, type CustomerFormValues } from "@/components/customers/customer-form";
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
import { VehicleForm } from "@/components/vehicles/vehicle-form";
import { toastError, toastSuccess } from "@/lib/toast";
import { formatCustomerName, formatPhone } from "@/lib/utils";
import { isValidEmail, normalizePhone } from "@/lib/validation";

const contactLinkClassName = "inline-flex items-center rounded py-1 hover:underline";

function InvalidContactWarning({ label }: { label: string }) {
  return (
    <span title={label} aria-label={label} role="img" className="inline-flex">
      <AlertTriangle className="h-3.5 w-3.5 text-red-500" aria-hidden="true" />
    </span>
  );
}

export type CustomerListRow = {
  id: string;
  first_name: string;
  last_name: string;
  full_name?: string | null;
  customer_type: string;
  phone: string | null;
  email: string | null;
  vehicleCount: number;
  lastOrder: string;
  last_order_date: string | null;
};

type CustomersPageContentProps = {
  customers: CustomerListRow[];
};

type SortKey = "name" | "vehicleCount" | "last_order_date";
type SortDirection = "asc" | "desc";
type CustomerTypeFilter = "all" | "person" | "company";

const customerTypeFilterOptions: Array<{ key: CustomerTypeFilter; label: string }> = [
  { key: "all", label: "Všichni" },
  { key: "person", label: "Fyzické osoby" },
  { key: "company", label: "Firmy" },
];
const PAGE_SIZE = 10;

function parseAddress(address: string | null) {
  const [street = "", city = "", zip = ""] = (address ?? "").split(",").map((value) => value.trim());
  return { street, city, zip };
}

export function CustomersPageContent({ customers }: CustomersPageContentProps) {
  const router = useRouter();
  const [customerRows, setCustomerRows] = useState(customers);
  const [isPending, startTransition] = useTransition();
  const [isCreateOpen, setCreateOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<(CustomerFormValues & { phone: string | null }) | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [customerTypeFilter, setCustomerTypeFilter] = useState<CustomerTypeFilter>("all");
  const [isCustomerTypeFilterOpen, setCustomerTypeFilterOpen] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey | null>(null);
  const [sortDirection, setSortDirection] = useState<SortDirection | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [openMenuCustomerId, setOpenMenuCustomerId] = useState<string | null>(null);
  const [deleteTargetCustomer, setDeleteTargetCustomer] = useState<CustomerListRow | null>(null);
  const [addVehicleForCustomer, setAddVehicleForCustomer] = useState<{ id: string; full_name: string } | null>(null);
  const customerTypeFilterRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (customerTypeFilterRef.current && !customerTypeFilterRef.current.contains(event.target as Node)) {
        setCustomerTypeFilterOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  useEffect(() => {
    const handleOutsideClick = () => setOpenMenuCustomerId(null);
    window.addEventListener("click", handleOutsideClick);
    return () => {
      window.removeEventListener("click", handleOutsideClick);
    };
  }, []);

  useEffect(() => {
    setCurrentPage(1);
  }, [customerTypeFilter, searchTerm]);

  useEffect(() => {
    setCustomerRows(customers);
  }, [customers]);

  const filteredCustomers = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return customerRows.filter((row) => {
      const fullName = formatCustomerName(row.first_name, row.last_name, row.full_name).toLowerCase();
      const email = (row.email ?? "").toLowerCase();
      const phone = (row.phone ?? "").toLowerCase();
      const matchesSearch = !term || fullName.includes(term) || email.includes(term) || phone.includes(term);
      const matchesType = customerTypeFilter === "all"
        || (customerTypeFilter === "company" && row.customer_type === "firma")
        || (customerTypeFilter === "person" && row.customer_type !== "firma");

      return matchesSearch && matchesType;
    });
  }, [customerRows, customerTypeFilter, searchTerm]);

  const sortedCustomers = useMemo(() => {
    if (!sortKey || !sortDirection) return filteredCustomers;

    const sorted = [...filteredCustomers];
    sorted.sort((left, right) => {
      if (sortKey === "last_order_date") {
        const leftDate = left.last_order_date ? new Date(left.last_order_date).getTime() : null;
        const rightDate = right.last_order_date ? new Date(right.last_order_date).getTime() : null;

        if (leftDate === null && rightDate === null) return 0;
        if (leftDate === null) return 1;
        if (rightDate === null) return -1;

        return sortDirection === "asc" ? leftDate - rightDate : rightDate - leftDate;
      }

      const compare = sortKey === "name"
        ? formatCustomerName(left.first_name, left.last_name, left.full_name).localeCompare(
            formatCustomerName(right.first_name, right.last_name, right.full_name),
            "cs",
            { sensitivity: "base" }
          )
        : left.vehicleCount - right.vehicleCount;

      return sortDirection === "asc" ? compare : -compare;
    });

    return sorted;
  }, [filteredCustomers, sortDirection, sortKey]);

  const totalCustomers = sortedCustomers.length;
  const totalPages = Math.max(1, Math.ceil(totalCustomers / PAGE_SIZE));

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const paginatedCustomers = useMemo(() => {
    const offset = (currentPage - 1) * PAGE_SIZE;
    return sortedCustomers.slice(offset, offset + PAGE_SIZE);
  }, [currentPage, sortedCustomers]);

  const firstVisible = totalCustomers === 0 ? 0 : (currentPage - 1) * PAGE_SIZE + 1;
  const lastVisible = totalCustomers === 0 ? 0 : Math.min(currentPage * PAGE_SIZE, totalCustomers);
  const pages = useMemo(() => Array.from({ length: totalPages }, (_, index) => index + 1), [totalPages]);

  const toggleSort = (key: SortKey) => {
    if (sortKey !== key) {
      setSortKey(key);
      setSortDirection("asc");
      return;
    }

    if (sortDirection === "asc") {
      setSortDirection("desc");
      return;
    }

    if (sortDirection === "desc") {
      setSortKey(null);
      setSortDirection(null);
      return;
    }

    setSortDirection("asc");
  };

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key || !sortDirection) return null;
    return sortDirection === "asc" ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />;
  };

  const handleEditCustomer = async (customerId: string) => {
    setOpenMenuCustomerId(null);
    const result = await getCustomerById(customerId);
    if (!result.success || !result.data) {
      toastError(result.error ?? "Zákazníka se nepodařilo načíst.");
      return;
    }

    const customer = result.data;
    const { street, city, zip } = parseAddress(customer.address);
    setEditingCustomer({
      id: customer.id,
      customer_type: customer.customer_type === "firma" ? "firma" : "fyzicka",
      ico: customer.ico ?? "",
      dic: customer.dic ?? "",
      company_name: customer.customer_type === "firma" ? customer.first_name : "",
      first_name: customer.first_name,
      last_name: customer.last_name,
      phone_prefix: customer.phone?.trim().startsWith("+421") ? "+421" : "+420",
      phone_number: customer.phone ? customer.phone.replace(/^\+\d{3}\s?/, "").trim() : "",
      phone: customer.phone,
      email: customer.email ?? "",
      address: customer.address ?? "",
      street,
      city,
      zip,
      notes: customer.notes ?? "",
    });
    setCreateOpen(false);
  };

  const handleDeleteCustomer = () => {
    if (!deleteTargetCustomer) return;

    startTransition(async () => {
      const result = await deleteCustomer(deleteTargetCustomer.id);
      if (!result.success) {
        toastError(result.error ?? "Zákazníka se nepodařilo smazat.");
        return;
      }

      setCustomerRows((prev) => prev.filter((customer) => customer.id !== deleteTargetCustomer.id));
      setDeleteTargetCustomer(null);
      toastSuccess("Zákazník byl smazán.");
    });
  };

  const selectedCustomerTypeFilterLabel = customerTypeFilterOptions.find(
    (option) => option.key === customerTypeFilter
  )?.label ?? "Všichni";

  return (
    <section className="space-y-5">
      <div className="flex items-center gap-3">
        <div className="relative w-full max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-tertiary" />
          <input
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
            placeholder="Hledat podle jména, emailu nebo telefonu..."
            className="w-full rounded-lg border border-gray-200 bg-white px-4 py-3 pl-10 text-sm"
          />
        </div>

        <div className="relative" ref={customerTypeFilterRef}>
          <button
            type="button"
            onClick={() => setCustomerTypeFilterOpen((prev) => !prev)}
            className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2 text-sm text-slate-600 shadow-sm transition-colors hover:bg-slate-50"
            aria-label="Typ zákazníka"
          >
            {selectedCustomerTypeFilterLabel}
            <ChevronDown className="h-4 w-4 text-ink-tertiary" />
          </button>
          {isCustomerTypeFilterOpen ? (
            <div className="absolute right-0 top-full z-50 mt-2 min-w-[180px] rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
              {customerTypeFilterOptions.map((option) => (
                <button
                  key={option.key}
                  type="button"
                  onClick={() => {
                    setCustomerTypeFilter(option.key);
                    setCustomerTypeFilterOpen(false);
                  }}
                  className={`w-full px-4 py-2 text-left text-sm hover:bg-slate-50 ${
                    customerTypeFilter === option.key ? "font-medium text-brand-600" : "text-slate-700"
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <div className="ml-auto flex shrink-0 items-center gap-2">
          <Link
            href="/dashboard/zakaznici/import"
            className="btn-secondary inline-flex items-center gap-2 text-sm"
          >
            <Upload className="h-4 w-4" />
            <span>Import CSV</span>
          </Link>
          <button
            type="button"
            className="btn-primary touch-target inline-flex shrink-0 items-center gap-2"
            onClick={() => {
              setEditingCustomer(null);
              setCreateOpen(true);
            }}
          >
            <UserPlus className="h-4 w-4" />
            <span>Nový zákazník</span>
          </button>
        </div>
      </div>

      {filteredCustomers.length === 0 ? (
        <div className="card flex flex-col items-center justify-center py-16 text-center">
          <Users className="mb-4 h-12 w-12 text-ink-tertiary" />
          <p className="text-base font-medium text-ink-secondary">Žádní zákazníci neodpovídají hledání</p>
        </div>
      ) : (
        <>
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-ink-secondary">
                  <tr>
                    <th className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => toggleSort("name")}
                        className="inline-flex items-center gap-1 text-xs font-medium uppercase tracking-wide text-ink-secondary"
                      >
                        Jméno/Firma
                        {renderSortIcon("name")}
                      </button>
                    </th>
                    <th className="px-4 py-3">Telefon</th>
                    <th className="px-4 py-3">E-mail</th>
                    <th className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => toggleSort("vehicleCount")}
                        className="inline-flex items-center gap-1 text-xs font-medium uppercase tracking-wide text-ink-secondary"
                      >
                        Vozidla
                        {renderSortIcon("vehicleCount")}
                      </button>
                    </th>
                    <th className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => toggleSort("last_order_date")}
                        className="inline-flex items-center gap-1 text-xs font-medium uppercase tracking-wide text-ink-secondary"
                      >
                        Poslední zakázka
                        {renderSortIcon("last_order_date")}
                      </button>
                    </th>
                    <th className="px-4 py-3">Akce</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedCustomers.map((row) => {
                    const fullName = formatCustomerName(row.first_name, row.last_name, row.full_name);
                    const email = row.email?.trim() ?? "";
                    const normalizedPhone = row.phone?.trim() ? normalizePhone(row.phone) : null;
                    return (
                      <tr
                        key={row.id}
                        onClick={() => router.push(`/dashboard/zakaznici/${row.id}`)}
                        className="cursor-pointer border-b border-slate-100 text-slate-700 hover:bg-slate-50"
                      >
                        <td className="px-4 py-4">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-slate-900">{fullName}</span>
                            {row.customer_type === "firma" ? (
                              <span className="rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                                Firma
                              </span>
                            ) : null}
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-4">
                          <div className="flex items-center gap-1.5">
                            {normalizedPhone ? (
                              <a
                                href={`tel:${normalizedPhone.replace(/\s/g, "")}`}
                                onClick={(event) => event.stopPropagation()}
                                className={contactLinkClassName}
                              >
                                {formatPhone(row.phone)}
                              </a>
                            ) : (
                              <span>{formatPhone(row.phone)}</span>
                            )}
                            {row.phone?.trim() && !normalizedPhone ? <InvalidContactWarning label="Neplatný telefon" /> : null}
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-4">
                          <div className="flex items-center gap-1.5">
                            {email && isValidEmail(email) ? (
                              <a
                                href={`mailto:${email}`}
                                onClick={(event) => event.stopPropagation()}
                                className={contactLinkClassName}
                              >
                                {row.email}
                              </a>
                            ) : (
                              <span>{row.email ?? "-"}</span>
                            )}
                            {email && !isValidEmail(email) ? <InvalidContactWarning label="Neplatný e-mail" /> : null}
                          </div>
                        </td>
                        <td className="px-4 py-4">{row.vehicleCount}</td>
                        <td className="px-4 py-4">{row.lastOrder}</td>
                        <td className="relative px-4 py-4 text-right">
                          <button
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              setOpenMenuCustomerId((prev) => (prev === row.id ? null : row.id));
                            }}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 text-slate-700 hover:bg-slate-50"
                            aria-label="Akce zákazníka"
                          >
                            <MoreHorizontal className="h-4 w-4" />
                          </button>
                          {openMenuCustomerId === row.id ? (
                            <div
                              className="absolute right-4 top-12 z-20 min-w-[180px] rounded-lg border border-slate-200 bg-white p-1 shadow-lg"
                              onClick={(event) => event.stopPropagation()}
                            >
                              <button
                                type="button"
                                onClick={() => void handleEditCustomer(row.id)}
                                className="block w-full rounded-md px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50"
                              >
                                Upravit
                              </button>
                              <Link
                                href={`/dashboard/zakaznici/${row.id}`}
                                onClick={() => setOpenMenuCustomerId(null)}
                                className="block rounded-md px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50"
                              >
                                Otevřít detail
                              </Link>
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuCustomerId(null);
                                  setDeleteTargetCustomer(row);
                                }}
                                className="block w-full rounded-md px-3 py-2 text-left text-sm text-red-600 hover:bg-red-50"
                              >
                                Smazat
                              </button>
                            </div>
                          ) : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <p className="text-sm text-slate-700">{`Zobrazeno ${firstVisible}–${lastVisible} z celkem ${totalCustomers} zákazníků`}</p>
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
                  className={`rounded-lg border px-3 py-1.5 text-sm ${
                    page === currentPage
                      ? "border-brand-600 bg-brand-600 text-white"
                      : "border-slate-200 text-slate-700 hover:bg-slate-50"
                  }`}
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
        </>
      )}

      <CustomerForm
        isOpen={isCreateOpen || !!editingCustomer}
        onClose={() => {
          setCreateOpen(false);
          setEditingCustomer(null);
        }}
        customer={editingCustomer}
        onAddVehicle={(customerId) => {
          setCreateOpen(false);
          setEditingCustomer(null);
          setAddVehicleForCustomer({
            id: customerId,
            full_name: "",
          });
        }}
      />
      {addVehicleForCustomer ? (
        <VehicleForm
          isOpen={true}
          onClose={() => setAddVehicleForCustomer(null)}
          customers={customerRows.map((c) => ({
            id: c.id,
            full_name: formatCustomerName(c.first_name, c.last_name, c.full_name),
          }))}
          initialCustomerId={addVehicleForCustomer.id}
        />
      ) : null}
      <AlertDialog open={!!deleteTargetCustomer} onOpenChange={(open) => !open && setDeleteTargetCustomer(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Smazat zákazníka?</AlertDialogTitle>
            <AlertDialogDescription>
              Tato akce je nevratná. Zákazník bude trvale odstraněn.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Zrušit</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteCustomer}
              disabled={isPending}
              className="bg-red-600 text-white hover:bg-red-700"
            >
              Smazat zákazníka
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
