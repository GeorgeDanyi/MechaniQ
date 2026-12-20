"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { ArrowLeft, Download, Loader2, Mail, MessageSquare, Printer, Trash2 } from "lucide-react";
import {
  deleteInvoiceDraft,
  markInvoiceAsPaid,
  sendInvoiceToCustomerPlaceholder,
  updateInvoiceStatus,
} from "@/app/actions/invoices";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { FormModal } from "@/components/ui/form-modal";
import { formatInvoiceVariableSymbol } from "@/lib/czech-iban";
import { toastError, toastSuccess } from "@/lib/toast";
import type { InvoicePaymentMethod, InvoiceStatus } from "@/lib/database.types";

type InvoiceDetailItem = {
  id: string;
  description: string;
  quantity: number;
  unit_price: number;
  total_price: number;
};

type InvoiceDetailData = {
  id: string;
  invoice_number: string;
  issue_date: string;
  tax_point_date?: string | null;
  due_date: string;
  status: InvoiceStatus;
  subtotal: number;
  tax_rate: number;
  tax_amount: number;
  total: number;
  notes: string | null;
  payment_method: InvoicePaymentMethod | null;
  paid_at: string | null;
  customer_name: string;
  customer_address: string | null;
  customer_ico: string | null;
  customer_dic?: string | null;
  issuer_name: string;
  issuer_address: string | null;
  issuer_ico: string | null;
  issuer_dic: string | null;
  issuer_phone: string | null;
  issuer_email: string | null;
  issuer_bank_account: string | null;
  issuer_footer: string | null;
  issuer_is_vat_payer: boolean;
};

type InvoiceDetailContentProps = {
  invoice: InvoiceDetailData;
  items: InvoiceDetailItem[];
  customerNote?: string | null;
};

const dateFormatter = new Intl.DateTimeFormat("cs-CZ", { dateStyle: "medium" });
const currencyFormatter = new Intl.NumberFormat("cs-CZ", { style: "currency", currency: "CZK", maximumFractionDigits: 2 });

function statusLabel(status: InvoiceStatus) {
  if (status === "draft") return "Rozpracovaná";
  if (status === "sent") return "Odeslaná";
  if (status === "paid") return "Zaplacená";
  return "Po splatnosti";
}

function statusClass(status: InvoiceStatus) {
  if (status === "paid") return "bg-green-100 text-green-800";
  if (status === "overdue") return "bg-red-100 text-red-700";
  if (status === "sent") return "bg-blue-100 text-blue-700";
  return "bg-slate-100 text-slate-700";
}

function paymentMethodLabel(value: InvoicePaymentMethod | null) {
  if (value === "cash") return "Hotově";
  if (value === "card") return "Kartou";
  if (value === "transfer") return "Převodem";
  return "-";
}

export function InvoiceDetailContent({ invoice: initialInvoice, items, customerNote }: InvoiceDetailContentProps) {
  const [invoice, setInvoice] = useState(initialInvoice);
  const [isPending, startTransition] = useTransition();
  const [pendingAction, setPendingAction] = useState<"status" | "paid" | "send" | null>(null);
  const [isPaidModalOpen, setIsPaidModalOpen] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [paidAt, setPaidAt] = useState(() => new Date().toISOString().slice(0, 10));
  const [paymentMethod, setPaymentMethod] = useState<InvoicePaymentMethod>("transfer");

  const paymentTotalWithTax = useMemo(
    () => items.reduce((sum, item) => sum + item.total_price * (1 + (invoice.issuer_is_vat_payer ? invoice.tax_rate : 0) / 100), 0),
    [invoice.issuer_is_vat_payer, invoice.tax_rate, items]
  );
  const effectiveTaxRate = invoice.issuer_is_vat_payer ? invoice.tax_rate : 0;
  const effectiveTaxAmount = invoice.issuer_is_vat_payer ? invoice.tax_amount : 0;
  const effectiveTotal = invoice.issuer_is_vat_payer ? invoice.total : invoice.subtotal;

  const setStatus = (status: InvoiceStatus) => {
    setPendingAction("status");
    startTransition(async () => {
      try {
        const result = await updateInvoiceStatus(invoice.id, status);
        if (!result.success || !result.data) {
          toastError(result.error ?? "Stav faktury se nepodařilo změnit.");
          return;
        }
        setInvoice((prev) => ({ ...prev, status: result.data!.status, paid_at: result.data!.paid_at, payment_method: result.data!.payment_method }));
        toastSuccess("Stav faktury byl změněn.");
      } finally {
        setPendingAction(null);
      }
    });
  };

  const markPaid = () => {
    setPendingAction("paid");
    startTransition(async () => {
      try {
        const result = await markInvoiceAsPaid(invoice.id, paidAt, paymentMethod);
        if (!result.success || !result.data) {
          toastError(result.error ?? "Fakturu se nepodařilo označit jako zaplacenou.");
          return;
        }
        setInvoice((prev) => ({ ...prev, status: result.data!.status, paid_at: result.data!.paid_at, payment_method: result.data!.payment_method }));
        toastSuccess("Faktura byla označena jako zaplacená.");
        setIsPaidModalOpen(false);
      } finally {
        setPendingAction(null);
      }
    });
  };

  const sendToCustomer = () => {
    setPendingAction("send");
    startTransition(async () => {
      try {
        const result = await sendInvoiceToCustomerPlaceholder(invoice.id);
        if (!result.success) {
          toastError(result.error ?? "Odeslání selhalo.");
          return;
        }
        toastSuccess("Faktura byla odeslána e-mailem.");
      } finally {
        setPendingAction(null);
      }
    });
  };

  const removeDraft = async () => {
    const result = await deleteInvoiceDraft(invoice.id);
    if (!result.success) {
      toastError(result.error ?? "Fakturu se nepodařilo smazat.");
      return;
    }
    toastSuccess("Draft faktura byla smazána.");
    window.location.href = "/dashboard/faktury";
  };

  return (
    <section className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link href="/dashboard/faktury" className="btn-secondary inline-flex items-center gap-2">
            <ArrowLeft className="h-4 w-4" />
            <span>Zpět</span>
          </Link>
          <h1 className="text-2xl font-bold text-brand-700">{invoice.invoice_number}</h1>
          <span className={`rounded-full px-3 py-1 text-xs font-semibold ${statusClass(invoice.status)}`}>
            {statusLabel(invoice.status)}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a href={`/api/invoice/${invoice.id}/isdoc`} className="btn-secondary inline-flex items-center gap-2">
            <Download className="h-4 w-4" />
            <span>Export ISDOC</span>
          </a>
          <a href={`/api/invoice/${invoice.id}/pdf?inline=1`} target="_blank" rel="noreferrer" className="btn-secondary inline-flex items-center gap-2">
            <Printer className="h-4 w-4" />
            <span>Tisk / Export PDF</span>
          </a>
        </div>
      </header>

      <article className="card p-6">
        <h2 className="mb-4 text-lg font-semibold text-gray-900">Fakturační údaje</h2>
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <p className="text-xs uppercase tracking-wide text-ink-secondary">Dodavatel</p>
            <p className="mt-1 font-semibold text-gray-900">{invoice.issuer_name || "-"}</p>
            <p className="text-sm text-gray-600">{invoice.issuer_address || "-"}</p>
            <p className="text-sm text-gray-600">IČO: {invoice.issuer_ico || "-"}</p>
            <p className="text-sm text-gray-600">DIČ: {invoice.issuer_dic || "-"}</p>
          </div>
          <div>
            <p className="text-xs uppercase tracking-wide text-ink-secondary">Odběratel</p>
            <p className="mt-1 font-semibold text-gray-900">{invoice.customer_name}</p>
            <p className="text-sm text-gray-600">{invoice.customer_address || "-"}</p>
            <p className="text-sm text-gray-600">IČO: {invoice.customer_ico || "-"}</p>
            {invoice.customer_dic ? (
              <p className="text-sm text-gray-600">DIČ: {invoice.customer_dic}</p>
            ) : null}
          </div>
        </div>
      </article>

      <article className="card p-6">
        <h2 className="mb-4 text-lg font-semibold text-gray-900">Položky faktury</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="border-b border-gray-100 text-left text-xs uppercase tracking-wide text-ink-secondary">
              <tr>
                <th className="px-3 py-2">Popis</th>
                <th className="px-3 py-2 text-right">Množství</th>
                <th className="px-3 py-2 text-right">Cena/ks</th>
                <th className="px-3 py-2 text-right">DPH</th>
                <th className="px-3 py-2 text-right">Celkem</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id} className="border-b border-gray-50">
                  <td className="px-3 py-3">{item.description}</td>
                  <td className="px-3 py-3 text-right">{item.quantity}</td>
                  <td className="px-3 py-3 text-right">{currencyFormatter.format(item.unit_price)}</td>
                  <td className="px-3 py-3 text-right">{effectiveTaxRate.toFixed(0)}%</td>
                  <td className="px-3 py-3 text-right font-medium">
                    {currencyFormatter.format(item.total_price * (1 + effectiveTaxRate / 100))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-4 space-y-1 text-right">
          <p className="text-sm text-gray-700">Mezisoučet: {currencyFormatter.format(invoice.subtotal)}</p>
          <p className="text-sm text-gray-700">DPH: {currencyFormatter.format(effectiveTaxAmount)}</p>
          <p className="text-lg font-bold text-gray-900">Celkem: {currencyFormatter.format(effectiveTotal)}</p>
          {paymentTotalWithTax !== effectiveTotal ? (
            <p className="text-xs text-ink-secondary">Součet položek se může lišit od uložené celkové částky.</p>
          ) : null}
        </div>

        {customerNote && customerNote.trim() ? (
          <div className="card mt-4 border border-brand-100 bg-brand-50 p-4">
            <div className="inline-flex items-center gap-2 text-sm font-medium text-brand-700">
              <MessageSquare className="h-4 w-4 text-brand-600" />
              Poznámka
            </div>
            <p className="mt-1 whitespace-pre-wrap text-sm text-gray-700">{customerNote}</p>
          </div>
        ) : null}
      </article>

      <article className="card p-6">
        <h2 className="mb-4 text-lg font-semibold text-gray-900">Platební informace</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <p className="text-sm text-gray-700">
            <span className="text-ink-secondary">Datum vystavení:</span> {dateFormatter.format(new Date(invoice.issue_date))}
          </p>
          {invoice.issuer_is_vat_payer && invoice.tax_point_date ? (
            <p className="text-sm text-gray-700">
              <span className="text-ink-secondary">DUZP:</span> {dateFormatter.format(new Date(invoice.tax_point_date))}
            </p>
          ) : null}
          <p className="text-sm text-gray-700">
            <span className="text-ink-secondary">Datum splatnosti:</span> {dateFormatter.format(new Date(invoice.due_date))}
          </p>
          <p className="text-sm text-gray-700">
            <span className="text-ink-secondary">Způsob platby:</span> {paymentMethodLabel(invoice.payment_method)}
          </p>
          <p className="text-sm text-gray-700">
            <span className="text-ink-secondary">Variabilní symbol:</span> {formatInvoiceVariableSymbol(invoice.invoice_number)}
          </p>
        </div>
        <span className={`mt-4 inline-flex rounded-full px-4 py-2 text-sm font-semibold ${statusClass(invoice.status)}`}>
          {statusLabel(invoice.status)}
        </span>
      </article>

      <article className="card p-6">
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-ink-secondary">Akce</h2>
        <div className="grid gap-2 sm:grid-cols-2">
          <Button variant="outline" onClick={() => setStatus("sent")} disabled={isPending || invoice.status === "sent" || invoice.status === "paid"}>
            {isPending && pendingAction === "status" ? <Loader2 className="h-4 w-4 animate-spin" /> : "Odeslaná"}
          </Button>
          <Button variant="outline" onClick={() => setStatus("overdue")} disabled={isPending || invoice.status === "overdue" || invoice.status === "paid"}>
            {isPending && pendingAction === "status" ? <Loader2 className="h-4 w-4 animate-spin" /> : "Po splatnosti"}
          </Button>
          <Button onClick={() => setIsPaidModalOpen(true)} disabled={isPending || invoice.status === "paid"}>
            {isPending && pendingAction === "paid" ? <Loader2 className="h-4 w-4 animate-spin" /> : "Označit jako zaplaceno"}
          </Button>
          <Button variant="outline" className="gap-2" onClick={sendToCustomer} disabled={isPending}>
            {isPending && pendingAction === "send" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}
            Odeslat zákazníkovi
          </Button>
          <Button asChild variant="outline" className="gap-2 sm:col-span-2">
            <a href={`/api/invoice/${invoice.id}/pdf`}>
              <Printer className="h-4 w-4" />
              Stáhnout PDF
            </a>
          </Button>
          {invoice.status === "draft" ? (
            <Button variant="destructive" className="gap-2 sm:col-span-2" onClick={() => setIsDeleteOpen(true)}>
              <Trash2 className="h-4 w-4" />
              Smazat koncept faktury
            </Button>
          ) : null}
        </div>
      </article>

      <p className="text-xs text-ink-secondary">
        {invoice.issuer_footer ||
          (invoice.issuer_is_vat_payer ? "Faktura byla vystavena plátcem DPH." : "Nejsem plátce DPH.")}
      </p>

      <FormModal title="Označit jako zaplaceno" isOpen={isPaidModalOpen} onClose={() => setIsPaidModalOpen(false)}>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            markPaid();
          }}
        >
          <div>
            <label htmlFor="paid_at" className="mb-1 block text-sm font-medium text-slate-700">
              Datum platby
            </label>
            <input
              id="paid_at"
              type="date"
              value={paidAt}
              onChange={(event) => setPaidAt(event.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              required
            />
          </div>
          <div>
            <label htmlFor="payment_method" className="mb-1 block text-sm font-medium text-slate-700">
              Způsob úhrady
            </label>
            <select
              id="payment_method"
              value={paymentMethod}
              onChange={(event) => setPaymentMethod(event.target.value as InvoicePaymentMethod)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="transfer">Převodem</option>
              <option value="card">Kartou</option>
              <option value="cash">Hotově</option>
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setIsPaidModalOpen(false)}>
              Zrušit
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending && pendingAction === "paid" ? (
                <span className="inline-flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Ukládám...
                </span>
              ) : (
                "Uložit platbu"
              )}
            </Button>
          </div>
        </form>
      </FormModal>

      <ConfirmDialog
        isOpen={isDeleteOpen}
        onClose={() => setIsDeleteOpen(false)}
        onConfirm={removeDraft}
        title="Smazat draft fakturu?"
        description="Smazání je nevratné. Fakturu lze smazat pouze ve stavu rozpracovaná."
      />
    </section>
  );
}

export type { InvoiceDetailData, InvoiceDetailItem };
