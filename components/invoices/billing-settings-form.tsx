"use client";

import { ChangeEvent, useMemo, useState, useTransition } from "react";
import Image from "next/image";
import { upsertBusinessSettings } from "@/app/actions/invoices";
import { Button } from "@/components/ui/button";
import { toastError, toastSuccess } from "@/lib/toast";

type BillingSettingsFormData = {
  company_name: string;
  address: string;
  ico: string;
  dic: string;
  is_vat_payer: boolean;
  default_due_days: number;
  bank_account: string;
  registry_note: string;
  invoice_footer: string;
  logo_data_url: string;
};

export function BillingSettingsForm({ initialValues }: { initialValues: BillingSettingsFormData }) {
  const [isPending, startTransition] = useTransition();
  const [logoDataUrl, setLogoDataUrl] = useState(initialValues.logo_data_url ?? "");
  const [isVatPayer, setIsVatPayer] = useState(initialValues.is_vat_payer);

  const logoPreview = useMemo(() => (logoDataUrl ? logoDataUrl : null), [logoDataUrl]);

  const onLogoChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/jpg"].includes(file.type)) {
      toastError("Pro PDF faktury nahrajte obrázek ve formátu PNG nebo JPG.");
      event.target.value = "";
      return;
    }
    if (file.size > 500 * 1024) {
      toastError("Logo nesmí být větší než 500 kB.");
      event.target.value = "";
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      if (!result) {
        toastError("Logo se nepodařilo načíst.");
        return;
      }
      setLogoDataUrl(result);
      toastSuccess("Logo je připravené k uložení.");
    };
    reader.readAsDataURL(file);
  };

  const onSubmit = (formData: FormData) => {
    formData.set("logo_data_url", logoDataUrl);
    startTransition(async () => {
      const result = await upsertBusinessSettings(formData);
      if (!result.success) {
        toastError(result.error ?? "Nastavení fakturace se nepodařilo uložit.");
        return;
      }
      toastSuccess("Nastavení fakturace bylo uloženo.");
    });
  };

  return (
    <form action={onSubmit} className="space-y-4">
      <article className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900">Nastavení fakturace</h2>
        <p className="mt-1 text-sm text-slate-600">Údaje se použijí v PDF i HTML náhledu faktur.</p>

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Název firmy / živnostníka</label>
            <input
              name="company_name"
              defaultValue={initialValues.company_name}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Adresa</label>
            <input
              name="address"
              defaultValue={initialValues.address}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">IČO</label>
            <input
              name="ico"
              defaultValue={initialValues.ico}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">DIČ</label>
            <input
              name="dic"
              defaultValue={initialValues.dic}
              disabled={!isVatPayer}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Výchozí splatnost (dny)</label>
            <input
              type="number"
              name="default_due_days"
              min={1}
              max={365}
              defaultValue={initialValues.default_due_days || 14}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Bankovní účet (IBAN nebo účet/kód)</label>
            <input
              name="bank_account"
              defaultValue={initialValues.bank_account}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="md:col-span-2">
            <label className="mb-1 block text-sm font-medium text-slate-700">
              Zápis v rejstříku (§ 435 občanského zákoníku)
            </label>
            <input
              name="registry_note"
              defaultValue={initialValues.registry_note}
              placeholder="např. Společnost zapsaná v OR u Městského soudu v Praze, oddíl C, vložka 123456 (nebo Fyzická osoba zapsaná v ŽR)"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <p className="mt-1 text-xs text-ink-secondary">
              Povinný údaj na fakturách, přejímacích protokolech a online objednávkové stránce.
            </p>
          </div>
        </div>

        <div className="mt-4">
          <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700">
            <input
              type="checkbox"
              name="is_vat_payer"
              defaultChecked={initialValues.is_vat_payer}
              onChange={(event) => setIsVatPayer(event.target.checked)}
              className="h-4 w-4 rounded border-slate-300"
            />
            Je plátce DPH?
          </label>
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Logo (PNG nebo JPG, max 500 kB)</label>
            <input
              type="file"
              accept="image/png,image/jpeg"
              onChange={onLogoChange}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            />
            <input type="hidden" name="logo_data_url" value={logoDataUrl} />
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <div className="flex items-center justify-between">
              <p className="text-xs uppercase tracking-wide text-ink-secondary">Náhled loga</p>
              {logoPreview ? (
                <button
                  type="button"
                  onClick={() => setLogoDataUrl("")}
                  className="text-xs font-medium text-red-600 hover:underline"
                >
                  Odebrat logo
                </button>
              ) : null}
            </div>
            {logoPreview ? (
              <Image
                src={logoPreview}
                alt="Logo faktury"
                width={220}
                height={64}
                className="mt-2 max-h-16 w-auto object-contain"
                unoptimized
              />
            ) : (
              <p className="mt-2 text-sm text-ink-secondary">Logo zatím není nahrané.</p>
            )}
          </div>
        </div>

        <div className="mt-4">
          <label className="mb-1 block text-sm font-medium text-slate-700">Text v patičce faktury</label>
          <textarea
            name="invoice_footer"
            defaultValue={initialValues.invoice_footer}
            rows={3}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div className="mt-5 flex justify-end">
          <Button type="submit" disabled={isPending}>
            {isPending ? "Ukládám..." : "Uložit nastavení"}
          </Button>
        </div>
      </article>
    </form>
  );
}

export type { BillingSettingsFormData };
