"use client";

import { useMemo, useState, useTransition } from "react";
import { Building2, CalendarDays, Eye, Hash, Loader2, Mail, MapPin, Phone, Trash2, UserRound } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { updateCustomerBillingInfo } from "@/app/actions/customers";
import { createInvoice } from "@/app/actions/invoices";
import { Button } from "@/components/ui/button";
import { PriceListPicker, type PriceListItemOption } from "@/components/ui/price-list-picker";
import type { InvoicePaymentMethod } from "@/lib/database.types";
import { toastError, toastSuccess } from "@/lib/toast";

type InvoiceCreateItem = {
  description: string;
  quantity: number;
  unitPrice: number;
};

type InvoiceCreateBusinessSettings = {
  companyName: string;
  address: string | null;
  ico: string | null;
  dic: string | null;
  isVatPayer: boolean;
  bankAccount: string | null;
  invoiceFooter: string | null;
  logoDataUrl: string | null;
  ownerFullName: string | null;
  ownerPhone: string | null;
};

type StandaloneCustomerOption = {
  id: string;
  full_name: string;
  address: string | null;
  email: string | null;
  ico: string | null;
  dic?: string | null;
  phone: string | null;
};

type InvoiceCreateContentProps = {
  workOrderId: string | null;
  orderNumber: string | null;
  workOrderTitle: string;
  workOrderStatus: string;
  customerId: string | null;
  customerName: string;
  customerAddress: string | null;
  customerIco: string | null;
  customerDic?: string | null;
  customerEmail: string | null;
  customerPhone: string | null;
  availableCustomers?: StandaloneCustomerOption[];
  vehicleLabel: string | null;
  vehicleId: string | null;
  vehiclePlate: string | null;
  vehicleMake: string | null;
  vehicleModel: string | null;
  workOrderDescription: string | null;
  items: InvoiceCreateItem[];
  defaultIssueDate: string;
  defaultDueDate: string;
  priceListItems?: PriceListItemOption[];
  businessSettings: InvoiceCreateBusinessSettings;
};

type EditableInvoiceItem = InvoiceCreateItem & {
  id: string;
};

const currencyFormatter = new Intl.NumberFormat("cs-CZ", { style: "currency", currency: "CZK", maximumFractionDigits: 2 });
const roundedInputClassName =
  "w-full rounded-full border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm text-gray-900 placeholder:text-ink-tertiary focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30";

function roundTo2(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function toFiniteNumber(value: number, fallback: number) {
  return Number.isFinite(value) ? value : fallback;
}

function createItemId() {
  return `invoice-item-${Math.random().toString(36).slice(2, 11)}`;
}

function parseInputNumber(value: string) {
  if (!value.trim()) return 0;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function getWorkOrderStatusBadgeClasses(status: string) {
  const normalizedStatus = status.trim().toLowerCase();

  if (normalizedStatus.includes("dokon") || normalizedStatus.includes("hotov")) {
    return "bg-emerald-50 text-emerald-700 ring-emerald-200";
  }
  if (normalizedStatus.includes("zru")) {
    return "bg-rose-50 text-rose-700 ring-rose-200";
  }
  if (normalizedStatus.includes("rozprac") || normalizedStatus.includes("prubeh")) {
    return "bg-amber-50 text-amber-700 ring-amber-200";
  }

  return "bg-slate-100 text-slate-700 ring-slate-200";
}

export function InvoiceCreateContent({
  workOrderId,
  orderNumber,
  workOrderTitle,
  workOrderStatus,
  customerId,
  customerName,
  customerAddress,
  customerIco,
  customerDic,
  customerEmail,
  customerPhone,
  availableCustomers = [],
  vehicleLabel,
  vehicleId,
  vehiclePlate,
  vehicleMake,
  vehicleModel,
  workOrderDescription,
  items,
  defaultIssueDate,
  defaultDueDate,
  priceListItems = [],
  businessSettings,
}: InvoiceCreateContentProps) {
  const [selectedCustomerId, setSelectedCustomerId] = useState(customerId ?? "");
  const [issueDate, setIssueDate] = useState(defaultIssueDate);
  const [taxPointDate, setTaxPointDate] = useState(defaultIssueDate);
  const [dueDate, setDueDate] = useState(defaultDueDate);
  const [paymentMethod, setPaymentMethod] = useState<InvoicePaymentMethod>("transfer");
  const [notes, setNotes] = useState(workOrderDescription ?? "");
  const [editableCustomerAddress, setEditableCustomerAddress] = useState(customerAddress ?? "");
  const [editableCustomerIco, setEditableCustomerIco] = useState(customerIco ?? "");
  const [editableCustomerDic, setEditableCustomerDic] = useState(customerDic ?? "");
  const [editableCustomerEmail, setEditableCustomerEmail] = useState(customerEmail ?? "");
  const [editableCustomerPhone, setEditableCustomerPhone] = useState(customerPhone ?? "");
  const [editableCustomerName, setEditableCustomerName] = useState(customerName ?? "");
  const [isBusinessCustomer, setIsBusinessCustomer] = useState(
    Boolean((customerIco ?? "").trim() || (customerDic ?? "").trim())
  );
  const [isPending, startTransition] = useTransition();
  const [isPreviewPending, setIsPreviewPending] = useState(false);
  const router = useRouter();
  const isStandalone = !workOrderId;
  const activeCustomerId = workOrderId ? customerId : selectedCustomerId || null;

  const handleSelectStandaloneCustomer = (pickedId: string) => {
    setSelectedCustomerId(pickedId);
    const found = availableCustomers.find((c) => c.id === pickedId);
    if (!found) {
      setEditableCustomerName("");
      setEditableCustomerAddress("");
      setEditableCustomerIco("");
      setEditableCustomerDic("");
      setEditableCustomerEmail("");
      setEditableCustomerPhone("");
      setIsBusinessCustomer(false);
      return;
    }
    setEditableCustomerName(found.full_name);
    setEditableCustomerAddress(found.address ?? "");
    setEditableCustomerIco(found.ico ?? "");
    setEditableCustomerDic(found.dic ?? "");
    setEditableCustomerEmail(found.email ?? "");
    setEditableCustomerPhone(found.phone ?? "");
    setIsBusinessCustomer(Boolean((found.ico ?? "").trim() || (found.dic ?? "").trim()));
  };
  void vehicleId;
  void vehicleMake;
  void vehicleModel;
  const contextVehicleLabel = vehicleLabel ?? vehiclePlate ?? "-";
  const workOrderStatusBadgeClasses = getWorkOrderStatusBadgeClasses(workOrderStatus);
  const [invoiceItems, setInvoiceItems] = useState<EditableInvoiceItem[]>(
    items.map((item) => ({
      id: createItemId(),
      description: item.description,
      quantity: toFiniteNumber(Number(item.quantity), 0),
      unitPrice: toFiniteNumber(Number(item.unitPrice), 0),
    }))
  );

  const totals = useMemo(() => {
    const subtotal = roundTo2(
      invoiceItems.reduce((sum, item) => sum + toFiniteNumber(item.quantity, 0) * toFiniteNumber(item.unitPrice, 0), 0)
    );
    const effectiveTaxRate = businessSettings.isVatPayer ? 21 : 0;
    const taxAmount = roundTo2((subtotal * effectiveTaxRate) / 100);
    const total = roundTo2(subtotal + taxAmount);
    return { subtotal, effectiveTaxRate, taxAmount, total };
  }, [businessSettings.isVatPayer, invoiceItems]);

  const updateItem = (id: string, updates: Partial<InvoiceCreateItem>) => {
    setInvoiceItems((prev) => prev.map((item) => (item.id === id ? { ...item, ...updates } : item)));
  };

  const removeItem = (id: string) => {
    setInvoiceItems((prev) => prev.filter((item) => item.id !== id));
  };

  const addItem = () => {
    setInvoiceItems((prev) => [...prev, { id: createItemId(), description: "", quantity: 1, unitPrice: 0 }]);
  };

  const addItemFromPriceList = (item: PriceListItemOption) => {
    setInvoiceItems((prev) => [
      ...prev,
      {
        id: createItemId(),
        description: item.name,
        quantity: 1,
        unitPrice: item.default_price,
      },
    ]);
  };

  const submitInvoice = () => {
    const payloadItems = invoiceItems
      .map((item) => ({
        description: item.description.trim(),
        quantity: toFiniteNumber(Number(item.quantity), 0),
        unitPrice: toFiniteNumber(Number(item.unitPrice), 0),
      }))
      .filter((item) => item.description.length > 0);

    if (!payloadItems.length) {
      toastError("Přidejte alespoň jednu položku.");
      return;
    }
    if (!workOrderId && !activeCustomerId) {
      toastError("Vyberte zákazníka pro samostatnou fakturu.");
      return;
    }

    startTransition(async () => {
      const selectedBase = isStandalone
        ? availableCustomers.find((c) => c.id === activeCustomerId)
        : null;
      const originalCustomerName = (selectedBase ? selectedBase.full_name : customerName ?? "").trim();
      const originalAddress = (selectedBase ? selectedBase.address ?? "" : customerAddress ?? "").trim();
      const originalIco = (selectedBase ? selectedBase.ico ?? "" : customerIco ?? "").trim();
      const originalDic = (selectedBase ? selectedBase.dic ?? "" : customerDic ?? "").trim();
      const originalEmail = (selectedBase ? selectedBase.email ?? "" : customerEmail ?? "").trim();
      const originalPhone = (selectedBase ? selectedBase.phone ?? "" : customerPhone ?? "").trim();
      const nextCustomerName = editableCustomerName.trim();
      const nextAddress = editableCustomerAddress.trim();
      const nextIco = isBusinessCustomer ? editableCustomerIco.trim() : "";
      const nextDic = isBusinessCustomer ? editableCustomerDic.trim() : "";
      const nextEmail = editableCustomerEmail.trim();
      const nextPhone = editableCustomerPhone.trim();
      const billingChanged =
        originalCustomerName !== nextCustomerName ||
        originalAddress !== nextAddress ||
        originalIco !== nextIco ||
        originalDic !== nextDic ||
        originalEmail !== nextEmail ||
        originalPhone !== nextPhone;

      if (billingChanged) {
        if (!activeCustomerId) {
          toastError("Chybí identifikátor zákazníka pro aktualizaci fakturačních údajů.");
          return;
        }
        const billingResult = await updateCustomerBillingInfo(
          activeCustomerId,
          nextCustomerName,
          nextAddress,
          nextIco,
          nextEmail,
          nextPhone,
          nextDic
        );
        if (!billingResult.success) {
          toastError(billingResult.error ?? "Fakturační údaje zákazníka se nepodařilo uložit.");
          return;
        }
      }

      const createResult = await createInvoice(workOrderId, issueDate, dueDate, notes, payloadItems, activeCustomerId, {
        taxPointDate: businessSettings.isVatPayer ? taxPointDate : issueDate,
        paymentMethod,
        customerDic: nextDic || null,
        initialStatus: "sent",
      });
      if (!createResult.success || !createResult.data) {
        toastError(createResult.error ?? "Fakturu se nepodařilo vytvořit.");
        return;
      }

      const invoiceId = createResult.data.id;
      toastSuccess("Faktura byla vystavena.");

      router.push(`/dashboard/faktury/${invoiceId}`);
      router.refresh();
    });
  };

  const openPreview = async () => {
    if (!workOrderId && !activeCustomerId) {
      toastError("Nejdříve vyberte zákazníka.");
      return;
    }
    setIsPreviewPending(true);
    try {
      const response = await fetch("/api/invoice/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          work_order_id: workOrderId,
          customer_id: activeCustomerId,
          issueDate,
          taxPointDate: businessSettings.isVatPayer ? taxPointDate : issueDate,
          dueDate,
          paymentMethod,
          notes,
          customerOverride: {
            name: editableCustomerName.trim(),
            address: editableCustomerAddress.trim(),
            ico: isBusinessCustomer ? editableCustomerIco.trim() : "",
            dic: isBusinessCustomer ? editableCustomerDic.trim() : "",
          },
          items: invoiceItems.map((item) => ({
            description: item.description.trim(),
            quantity: toFiniteNumber(Number(item.quantity), 0),
            unitPrice: toFiniteNumber(Number(item.unitPrice), 0),
          })),
        }),
      });

      if (!response.ok) {
        let message = "Náhled faktury se nepodařilo vygenerovat.";
        try {
          const payload = (await response.json()) as { error?: string };
          if (payload?.error) message = payload.error;
        } catch {
          // Keep fallback message for non-JSON failures.
        }
        toastError(message);
        return;
      }

      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      window.open(objectUrl, "_blank", "noopener,noreferrer");
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
    } catch {
      toastError("Náhled faktury se nepodařilo vygenerovat.");
    } finally {
      setIsPreviewPending(false);
    }
  };

  return (
    <section className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h1 className="text-2xl font-bold text-brand-700">Nová faktura</h1>
          <div className="flex items-center gap-2 text-sm text-ink-secondary">
            {isStandalone ? (
              <p>Samostatná faktura bez vazby na zakázku (např. prodej dílů, přezutí, konzultace)</p>
            ) : (
              <>
                <p className="max-w-full overflow-x-auto whitespace-nowrap">
                  Zakázka {orderNumber ?? "-"} · {workOrderTitle} · {customerName} · {contextVehicleLabel}
                </p>
                <span
                  className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${workOrderStatusBadgeClasses}`}
                >
                  {workOrderStatus}
                </span>
              </>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button type="button" variant="outline" className="gap-2" onClick={openPreview} disabled={isPreviewPending || isPending}>
            {isPreviewPending ? (
              <span className="inline-flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                Generuji náhled...
              </span>
            ) : (
              <>
                <Eye className="h-4 w-4" />
                Náhled faktury
              </>
            )}
          </Button>
          <Button type="button" onClick={submitInvoice} disabled={isPending} className="bg-brand-600 text-white hover:bg-brand-700">
            {isPending ? (
              <span className="inline-flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                Vystavuji...
              </span>
            ) : (
              "Vystavit fakturu"
            )}
          </Button>
        </div>
      </header>

      <div className="space-y-0">
        <section className="border-t border-slate-200 py-6">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-blue-50 text-blue-700">
                <Building2 className="h-4 w-4" />
              </span>
              <h3 className="text-base font-semibold text-gray-900">Dodavatel</h3>
            </div>
            <Link href="/dashboard/nastaveni/fakturace" className="text-xs text-brand-600 underline underline-offset-2 hover:text-brand-700">
              Upravit v Nastavení
            </Link>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-ink-secondary">Název společnosti</p>
              <p className="text-sm text-gray-900">{businessSettings.companyName || "-"}</p>
            </div>
            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-ink-secondary">IČO</p>
              <p className="text-sm text-gray-900">{businessSettings.ico || "-"}</p>
            </div>
            <div className="sm:col-span-2 lg:col-span-1">
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-ink-secondary">Adresa</p>
              <p className="text-sm text-gray-900">{businessSettings.address || "-"}</p>
            </div>
          </div>
        </section>

        <section className="border-t border-slate-200 py-6">
          <div className="mb-4 flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-brand-50 text-brand-700">
                <UserRound className="h-4 w-4" />
              </span>
              <h3 className="text-base font-semibold text-gray-900">Odběratel</h3>
            </div>
          </div>
          {isStandalone ? (
            <div className="mb-4 max-w-md">
              <label htmlFor="standalone-customer-select" className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-secondary">
                Vybrat zákazníka *
              </label>
              <select
                id="standalone-customer-select"
                value={selectedCustomerId}
                onChange={(e) => handleSelectStandaloneCustomer(e.target.value)}
                className="w-full rounded-full border border-slate-200 bg-white px-4 py-2.5 text-sm text-gray-900 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30"
              >
                <option value="">-- Vyberte odběratele --</option>
                {availableCustomers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.full_name}
                    {c.ico ? ` (IČO ${c.ico})` : ""}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label htmlFor="customer-name" className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-secondary">
                Zákazník
              </label>
              <div className="relative">
                <UserRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-tertiary" />
                <input
                  id="customer-name"
                  type="text"
                  value={editableCustomerName}
                  onChange={(event) => setEditableCustomerName(event.target.value)}
                  className={roundedInputClassName}
                  placeholder="-"
                />
              </div>
            </div>
            <div>
              <label htmlFor="customer-email" className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-secondary">
                Email
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-tertiary" />
                <input
                  id="customer-email"
                  type="text"
                  value={editableCustomerEmail}
                  onChange={(event) => setEditableCustomerEmail(event.target.value)}
                  className={roundedInputClassName}
                  placeholder="-"
                />
              </div>
            </div>
            <div>
              <label htmlFor="customer-phone" className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-secondary">
                Telefon
              </label>
              <div className="relative">
                <Phone className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-tertiary" />
                <input
                  id="customer-phone"
                  type="text"
                  value={editableCustomerPhone}
                  onChange={(event) => setEditableCustomerPhone(event.target.value)}
                  className={roundedInputClassName}
                  placeholder="-"
                />
              </div>
            </div>
            <div className="sm:col-span-2 lg:col-span-2">
              <label htmlFor="customer-address" className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-secondary">
                Adresa zákazníka
              </label>
              <div className="relative">
                <MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-tertiary" />
                <input
                  id="customer-address"
                  type="text"
                  value={editableCustomerAddress}
                  onChange={(event) => setEditableCustomerAddress(event.target.value)}
                  className={roundedInputClassName}
                  placeholder="-"
                />
              </div>
            </div>
            <div className="lg:self-end">
              <label className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-ink-secondary">
                <input
                  type="checkbox"
                  checked={isBusinessCustomer}
                  onChange={(event) => {
                    const checked = event.target.checked;
                    setIsBusinessCustomer(checked);
                    if (!checked) {
                      setEditableCustomerIco("");
                      setEditableCustomerDic("");
                    }
                  }}
                  className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                />
                Firemní zákazník
              </label>
            </div>
            {isBusinessCustomer ? (
              <>
                <div>
                  <label htmlFor="customer-ico" className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-secondary">
                    IČO zákazníka
                  </label>
                  <div className="relative">
                    <Hash className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-tertiary" />
                    <input
                      id="customer-ico"
                      type="text"
                      value={editableCustomerIco}
                      onChange={(event) => setEditableCustomerIco(event.target.value)}
                      className={roundedInputClassName}
                      placeholder="12345678"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="customer-dic" className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-secondary">
                    DIČ zákazníka
                  </label>
                  <div className="relative">
                    <Hash className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-tertiary" />
                    <input
                      id="customer-dic"
                      type="text"
                      value={editableCustomerDic}
                      onChange={(event) => setEditableCustomerDic(event.target.value)}
                      className={roundedInputClassName}
                      placeholder="CZ12345678"
                    />
                  </div>
                </div>
              </>
            ) : null}
          </div>
        </section>

          <div className="border-t border-slate-200 py-6">
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
              <div>
                <label htmlFor="issue-date" className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-secondary">
                  Datum vystavení
                </label>
                <div className="relative">
                  <CalendarDays className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-tertiary" />
                  <input
                    id="issue-date"
                    type="date"
                    value={issueDate}
                    onChange={(event) => setIssueDate(event.target.value)}
                    className={roundedInputClassName}
                    required
                  />
                </div>
              </div>
              {businessSettings.isVatPayer ? (
                <div>
                  <label htmlFor="duzp-date" className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-secondary">
                    DUZP
                  </label>
                  <div className="relative">
                    <CalendarDays className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-tertiary" />
                    <input
                      id="duzp-date"
                      type="date"
                      value={taxPointDate}
                      onChange={(event) => setTaxPointDate(event.target.value)}
                      className={roundedInputClassName}
                      required
                    />
                  </div>
                </div>
              ) : null}
              <div>
                <label htmlFor="due-date" className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-secondary">
                  Datum splatnosti
                </label>
                <div className="relative">
                  <CalendarDays className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-tertiary" />
                  <input
                    id="due-date"
                    type="date"
                    value={dueDate}
                    onChange={(event) => setDueDate(event.target.value)}
                    className={roundedInputClassName}
                    required
                  />
                </div>
              </div>
              <div>
                <label htmlFor="payment-method" className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-secondary">
                  Způsob úhrady
                </label>
                <select
                  id="payment-method"
                  value={paymentMethod}
                  onChange={(event) => setPaymentMethod(event.target.value as InvoicePaymentMethod)}
                  className="w-full rounded-full border border-slate-200 bg-white px-4 py-2.5 text-sm text-gray-900 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30"
                >
                  <option value="transfer">Bankovním převodem</option>
                  <option value="cash">Hotově</option>
                  <option value="card">Platební kartou</option>
                </select>
              </div>
            </div>
          </div>

        <article className="border-t border-slate-200 pt-6">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h2 className="text-lg font-semibold text-gray-900">Položky faktury</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="bg-black text-left text-xs uppercase tracking-wide text-white">
                <tr>
                  <th className="px-3 py-2">Popis</th>
                  <th className="px-3 py-2 text-right">Množství</th>
                  <th className="px-3 py-2 text-right">Cena/ks</th>
                  <th className="px-3 py-2 text-right">Celkem</th>
                  <th className="w-10 px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {invoiceItems.map((item) => {
                  const rowTotal = roundTo2(toFiniteNumber(item.quantity, 0) * toFiniteNumber(item.unitPrice, 0));
                  return (
                    <tr key={item.id} className="border-b border-gray-50">
                      <td className="px-3 py-3">
                        <input
                          type="text"
                          value={item.description}
                          onChange={(event) => updateItem(item.id, { description: event.target.value })}
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                          placeholder="Popis položky"
                        />
                      </td>
                      <td className="px-3 py-3">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={item.quantity}
                          onFocus={(event) => event.currentTarget.select()}
                          onChange={(event) => updateItem(item.id, { quantity: parseInputNumber(event.target.value) })}
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-right text-sm"
                        />
                      </td>
                      <td className="px-3 py-3">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={item.unitPrice}
                          onFocus={(event) => event.currentTarget.select()}
                          onChange={(event) => updateItem(item.id, { unitPrice: parseInputNumber(event.target.value) })}
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-right text-sm"
                        />
                      </td>
                      <td className="px-3 py-3 text-right font-medium text-gray-900">{currencyFormatter.format(rowTotal)}</td>
                      <td className="px-3 py-3 text-right">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => removeItem(item.id)}
                          aria-label="Smazat položku"
                        >
                          <Trash2 className="h-4 w-4 text-red-600" />
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={addItem}
              className="text-sm font-medium text-ink-secondary underline-offset-2 hover:text-slate-700 hover:underline"
            >
              + Přidat vlastní položku
            </button>
            <PriceListPicker items={priceListItems} onSelect={addItemFromPriceList} buttonLabel="Přidat z ceníku" />
          </div>

          <div className="mt-6 flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
            <div className="w-full md:max-w-xl">
              <label htmlFor="customer-note" className="mb-1 block text-sm font-medium text-slate-700">
                Poznámka pro zákazníka
              </label>
              <textarea
                id="customer-note"
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                className="min-h-[120px] w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                placeholder="Nepovinná poznámka"
              />
            </div>
            <div className="space-y-1 text-right">
              <p className="text-sm text-gray-700">Mezisoučet: {currencyFormatter.format(totals.subtotal)}</p>
              <p className="text-sm text-gray-700">
                DPH ({totals.effectiveTaxRate.toFixed(0)}%): {currencyFormatter.format(totals.taxAmount)}
              </p>
              <p className="text-lg font-bold text-gray-900">Celkem: {currencyFormatter.format(totals.total)}</p>
            </div>
          </div>

        </article>
      </div>
    </section>
  );
}

export type { InvoiceCreateBusinessSettings, InvoiceCreateContentProps, InvoiceCreateItem };
