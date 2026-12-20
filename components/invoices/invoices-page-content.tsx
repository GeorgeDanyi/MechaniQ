"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { CheckCircle, ChevronDown, ChevronUp, Clock, Download, FilePlus, FileStack, FileText, Search } from "lucide-react";
import type { InvoiceStatus } from "@/lib/database.types";

type FilterValue = "all" | "unpaid" | "paid" | "overdue";

export type InvoiceListRow = {
  id: string;
  invoice_number: string;
  issue_date: string;
  due_date: string;
  status: InvoiceStatus;
  total: number;
  customer_id: string;
  work_order_id: string | null;
  work_order_number: string | null;
  customer_name: string;
};

type InvoiceWithDisplayStatus = InvoiceListRow & { displayStatus: InvoiceStatus };
type SortKey = "invoice_number" | "customer_name" | "issue_date" | "due_date" | "total" | "status";
type SortDirection = "asc" | "desc";
const PAGE_SIZE = 10;

type InvoicesPageContentProps = {
  initialInvoices: InvoiceWithDisplayStatus[];
  summary: {
    totalIssued: number;
    unpaid: number;
    paid: number;
  };
  initialFilter?: string;
};

const tabItems: Array<{ key: FilterValue; label: string }> = [
  { key: "all", label: "Všechny" },
  { key: "unpaid", label: "Nezaplacené" },
  { key: "paid", label: "Zaplacené" },
  { key: "overdue", label: "Po splatnosti" },
];

const dateFormatter = new Intl.DateTimeFormat("cs-CZ", { dateStyle: "medium" });
const currencyFormatter = new Intl.NumberFormat("cs-CZ", {
  style: "currency",
  currency: "CZK",
  maximumFractionDigits: 0,
});

function getInitialFilter(value?: string): FilterValue {
  if (value === "unpaid" || value === "paid" || value === "overdue") return value;
  return "all";
}

function getVisualStatus(invoice: InvoiceWithDisplayStatus) {
  if (invoice.displayStatus === "paid") {
    return {
      key: "paid",
      label: "Zaplacená",
      badge: "bg-green-50 text-green-600 border border-green-200",
    } as const;
  }
  if (invoice.displayStatus === "overdue") {
    return {
      key: "overdue",
      label: "Po splatnosti",
      badge: "bg-red-50 text-red-600 border border-red-200",
    } as const;
  }
  if (invoice.status === "draft") {
    return {
      key: "draft",
      label: "Rozpracovaná",
      badge: "bg-slate-50 text-slate-600 border border-slate-200",
    } as const;
  }
  return {
    key: "sent",
    label: "Odeslaná",
    badge: "bg-blue-50 text-blue-600 border border-blue-200",
  } as const;
}

export function InvoicesPageContent({ initialInvoices, summary, initialFilter }: InvoicesPageContentProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<FilterValue>(getInitialFilter(initialFilter));
  const [searchTerm, setSearchTerm] = useState("");
  const [sortKey, setSortKey] = useState<SortKey | null>(null);
  const [sortDirection, setSortDirection] = useState<SortDirection | null>(null);
  const [currentPage, setCurrentPage] = useState(1);

  const filteredInvoices = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return initialInvoices.filter((invoice) => {
      if (activeTab === "paid" && invoice.displayStatus !== "paid") return false;
      if (activeTab === "overdue" && invoice.displayStatus !== "overdue") return false;
      if (activeTab === "unpaid" && invoice.displayStatus === "paid") {
        return false;
      }
      if (!term) return true;
      return (
        invoice.invoice_number.toLowerCase().includes(term) ||
        invoice.customer_name.toLowerCase().includes(term)
      );
    });
  }, [activeTab, initialInvoices, searchTerm]);

  const sortedInvoices = useMemo(() => {
    if (!sortKey || !sortDirection) return filteredInvoices;

    const statusSortOrder: Record<InvoiceStatus, number> = {
      draft: 1,
      sent: 2,
      paid: 3,
      overdue: 4,
    };
    const sorted = [...filteredInvoices];
    sorted.sort((left, right) => {
      let compare = 0;
      if (sortKey === "invoice_number") {
        compare = left.invoice_number.localeCompare(right.invoice_number, "cs", { sensitivity: "base", numeric: true });
      } else if (sortKey === "customer_name") {
        compare = left.customer_name.localeCompare(right.customer_name, "cs", { sensitivity: "base" });
      } else if (sortKey === "issue_date") {
        compare = new Date(left.issue_date).getTime() - new Date(right.issue_date).getTime();
      } else if (sortKey === "due_date") {
        compare = new Date(left.due_date).getTime() - new Date(right.due_date).getTime();
      } else if (sortKey === "total") {
        compare = left.total - right.total;
      } else {
        compare = statusSortOrder[left.displayStatus] - statusSortOrder[right.displayStatus];
      }

      return sortDirection === "asc" ? compare : -compare;
    });
    return sorted;
  }, [filteredInvoices, sortDirection, sortKey]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
      return;
    }

    setSortKey(key);
    setSortDirection("asc");
  };

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key || !sortDirection) return null;
    return sortDirection === "asc" ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />;
  };

  useEffect(() => {
    setCurrentPage(1);
  }, [activeTab, searchTerm]);

  const totalInvoices = sortedInvoices.length;
  const totalPages = Math.max(1, Math.ceil(totalInvoices / PAGE_SIZE));

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const paginatedInvoices = useMemo(() => {
    const offset = (currentPage - 1) * PAGE_SIZE;
    return sortedInvoices.slice(offset, offset + PAGE_SIZE);
  }, [currentPage, sortedInvoices]);

  const firstVisible = totalInvoices === 0 ? 0 : (currentPage - 1) * PAGE_SIZE + 1;
  const lastVisible = totalInvoices === 0 ? 0 : Math.min(currentPage * PAGE_SIZE, totalInvoices);
  const pages = useMemo(() => Array.from({ length: totalPages }, (_, index) => index + 1), [totalPages]);

  return (
    <section className="space-y-5">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <article className="card p-5">
          <FileText className="mb-4 h-6 w-6 text-brand-600" />
          <p className="text-3xl font-bold text-gray-900">{currencyFormatter.format(summary.totalIssued)}</p>
          <p className="text-sm text-ink-secondary">Celkem vydáno</p>
        </article>
        <article className="card p-5">
          <Clock className="mb-4 h-6 w-6 text-orange-500" />
          <p className="text-3xl font-bold text-gray-900">{currencyFormatter.format(summary.unpaid)}</p>
          <p className="text-sm text-ink-secondary">Nezaplaceno</p>
        </article>
        <article className="card p-5">
          <CheckCircle className="mb-4 h-6 w-6 text-green-500" />
          <p className="text-3xl font-bold text-gray-900">{currencyFormatter.format(summary.paid)}</p>
          <p className="text-sm text-ink-secondary">Zaplaceno</p>
        </article>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {tabItems.map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveTab(tab.key)}
            className={`rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
              activeTab === tab.key
                ? "bg-brand-600 text-white"
                : "border border-gray-200 bg-white text-gray-600 hover:bg-gray-50"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="flex items-center gap-3">
        <div className="relative w-full max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-tertiary" />
          <input
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
            placeholder="Hledat podle čísla faktury nebo zákazníka..."
            className="w-full rounded-lg border border-gray-200 bg-white px-4 py-3 pl-10 text-sm"
          />
        </div>

        <div className="ml-auto flex flex-wrap shrink-0 items-center gap-2">
          <a
            href={`/api/invoices/export-csv?status=${activeTab}`}
            className="btn-secondary inline-flex items-center gap-2"
          >
            <Download className="h-4 w-4" />
            <span>Export CSV (účetní)</span>
          </a>
          <Link
            href="/dashboard/faktury/flotila"
            className="btn-secondary inline-flex items-center gap-2"
          >
            <FileStack className="h-4 w-4" />
            <span>Hromadná (B2B)</span>
          </Link>
          <Link href="/dashboard/faktury/new" className="btn-primary touch-target inline-flex items-center gap-2">
            <FilePlus className="h-4 w-4" />
            <span>Nová faktura</span>
          </Link>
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
                    onClick={() => toggleSort("invoice_number")}
                    className="inline-flex items-center gap-1 text-xs font-medium uppercase tracking-wide text-ink-secondary"
                  >
                    Číslo faktury
                    {renderSortIcon("invoice_number")}
                  </button>
                </th>
                <th className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => toggleSort("customer_name")}
                    className="inline-flex items-center gap-1 text-xs font-medium uppercase tracking-wide text-ink-secondary"
                  >
                    Zákazník
                    {renderSortIcon("customer_name")}
                  </button>
                </th>
                <th className="px-4 py-3">Zakázka</th>
                <th className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => toggleSort("issue_date")}
                    className="inline-flex items-center gap-1 text-xs font-medium uppercase tracking-wide text-ink-secondary"
                  >
                    Datum vystavení
                    {renderSortIcon("issue_date")}
                  </button>
                </th>
                <th className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => toggleSort("due_date")}
                    className="inline-flex items-center gap-1 text-xs font-medium uppercase tracking-wide text-ink-secondary"
                  >
                    Splatnost
                    {renderSortIcon("due_date")}
                  </button>
                </th>
                <th className="px-4 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort("total")}
                    className="inline-flex items-center gap-1 text-xs font-medium uppercase tracking-wide text-ink-secondary"
                  >
                    Částka
                    {renderSortIcon("total")}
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
              </tr>
            </thead>
            <tbody>
              {totalInvoices === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10">
                    <div className="flex flex-col items-center justify-center text-center">
                      <FileText className="mb-3 h-10 w-10 text-ink-tertiary" />
                      <p className="text-sm font-medium text-ink-secondary">Žádné faktury neodpovídají filtru</p>
                    </div>
                  </td>
                </tr>
              ) : (
                paginatedInvoices.map((invoice) => {
                  const status = getVisualStatus(invoice);
                  return (
                    <tr
                      key={invoice.id}
                      onClick={() => router.push(`/dashboard/faktury/${invoice.id}`)}
                      className="cursor-pointer border-b border-slate-100 text-slate-700 hover:bg-slate-50"
                    >
                      <td className="px-4 py-4 font-semibold text-slate-900">{invoice.invoice_number}</td>
                      <td className="px-4 py-4">{invoice.customer_name}</td>
                      <td className="px-4 py-4">
                        {invoice.work_order_id ? (
                          <Link
                            href={`/dashboard/zakazky/${invoice.work_order_id}`}
                            onClick={(event) => event.stopPropagation()}
                            className="text-xs font-medium text-brand-600 hover:text-brand-700 hover:underline"
                          >
                            {invoice.work_order_number ?? "Bez čísla"}
                          </Link>
                        ) : (
                          "-"
                        )}
                      </td>
                      <td className="px-4 py-4">{dateFormatter.format(new Date(invoice.issue_date))}</td>
                      <td className="px-4 py-4">{dateFormatter.format(new Date(invoice.due_date))}</td>
                      <td className="px-4 py-4 text-right font-semibold text-slate-900">{currencyFormatter.format(invoice.total)}</td>
                      <td className="px-4 py-4">
                        <span className={`rounded-full px-3 py-1 text-xs font-medium ${status.badge}`}>{status.label}</span>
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
        <p className="text-sm text-slate-700">{`Zobrazeno ${firstVisible}–${lastVisible} z celkem ${totalInvoices} faktur`}</p>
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
    </section>
  );
}
