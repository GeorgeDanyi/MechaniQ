"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FileUp, Sparkles, Trash2 } from "lucide-react";
import {
  importDeliveryNoteItems,
  type DeliveryNoteImportRow,
} from "@/app/actions/inventory-import";
import { Button } from "@/components/ui/button";
import { FormModal } from "@/components/ui/form-modal";
import { toastError, toastSuccess } from "@/lib/toast";

type DeliveryNoteImportModalProps = {
  isOpen: boolean;
  onClose: () => void;
};

export function DeliveryNoteImportModal({ isOpen, onClose }: DeliveryNoteImportModalProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [isParsing, setParsing] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [rawText, setRawText] = useState("");
  const [marginPct, setMarginPct] = useState("30");
  const [supplier, setSupplier] = useState("");
  const [rows, setRows] = useState<DeliveryNoteImportRow[]>([]);
  const [parseNotice, setParseNotice] = useState<string | null>(null);

  const resetAndClose = () => {
    setFile(null);
    setRawText("");
    setSupplier("");
    setRows([]);
    setParseNotice(null);
    onClose();
  };

  const handleAnalyze = async () => {
    if (!file && !rawText.trim()) {
      toastError("Nahrajte PDF/obrázek nebo vložte text dodacího listu.");
      return;
    }
    setParsing(true);
    setParseNotice(null);
    try {
      const fd = new FormData();
      if (file) fd.set("file", file);
      if (rawText.trim()) fd.set("rawText", rawText.trim());
      fd.set("marginPct", marginPct || "30");

      const response = await fetch("/api/inventory/parse-delivery-note", {
        method: "POST",
        body: fd,
      });
      const payload = (await response.json().catch(() => null)) as {
        success?: boolean;
        supplier?: string;
        items?: DeliveryNoteImportRow[];
        engine?: string;
        error?: string;
      } | null;

      if (!response.ok || !payload?.success) {
        setParseNotice(payload?.error ?? "Dokument se nepodařilo analyzovat.");
        toastError(payload?.error ?? "Dokument se nepodařilo analyzovat.");
        return;
      }

      setSupplier(payload.supplier ?? "");
      setRows(payload.items ?? []);
      if ((payload.items ?? []).length === 0) {
        setParseNotice(
          "Nepodařilo se rozpoznat žádné řádky položek. Zkuste formát např. 'BO123;Olejový filtr Bosch;2;ks;189' na řádek."
        );
      } else {
        toastSuccess(
          `Rozpoznáno ${payload.items!.length} položek (${payload.engine === "gemini" ? "AI" : "chytrý parser"}).`
        );
      }
    } catch {
      toastError("Nepodařilo se spojit se serverem pro zpracování dodacího listu.");
    } finally {
      setParsing(false);
    }
  };

  const handleImport = () => {
    if (rows.length === 0) {
      toastError("Nejsou připraveny žádné položky k naskladnění.");
      return;
    }
    startTransition(async () => {
      const result = await importDeliveryNoteItems({ supplier, items: rows });
      if (!result.success) {
        toastError(result.error ?? "Naskladnění selhalo.");
        return;
      }
      toastSuccess(
        `Naskladněno: ${result.createdCount ?? 0} nových položek, ${result.updatedCount ?? 0} doplněno na sklad.`
      );
      router.refresh();
      resetAndClose();
    });
  };

  return (
    <FormModal
      title="Import dodacího listu dodavatele (AI)"
      isOpen={isOpen}
      onClose={resetAndClose}
    >
      <div className="space-y-4">
        <p className="text-xs text-slate-600">
          Nahrajte PDF nebo fotografii dodacího listu (Auto Kelly, Inter Cars, Elit) nebo vložte
          zkopírované řádky z e-shopu dodavatele. Položky s existujícím SKU se automaticky přičtou ke
          skladu.
        </p>

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Soubor (PDF, JPG/PNG, CSV, TXT)
            </label>
            <input
              type="file"
              accept=".pdf,.csv,.txt,image/*"
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
              className="block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 file:mr-2.5 file:rounded-md file:border-0 file:bg-brand-50 file:px-2.5 file:py-1 file:text-xs file:font-semibold file:text-brand-700"
            />
          </div>
          <div>
            <label htmlFor="dn-margin" className="mb-1 block text-xs font-medium text-slate-700">
              Výchozí marže (%)
            </label>
            <input
              id="dn-margin"
              type="number"
              min="0"
              max="300"
              value={marginPct}
              onChange={(event) => setMarginPct(event.target.value)}
              className="h-9 w-full rounded-lg border border-slate-300 px-3 text-sm outline-none focus:border-brand-600"
            />
          </div>
        </div>

        <div>
          <label htmlFor="dn-text" className="mb-1 block text-xs font-medium text-slate-700">
            Nebo vložte text / řádky dodacího listu (např. Kód;Název;Počet;Jednotka;Cena)
          </label>
          <textarea
            id="dn-text"
            rows={4}
            value={rawText}
            onChange={(event) => setRawText(event.target.value)}
            placeholder={"BO 0451103314;Olejový filtr Bosch;2;ks;189\nCA 5W30;Motorový olej Castrol Edge 5W-30;5;l;245"}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-800 outline-none focus:border-brand-600"
          />
        </div>

        <div className="flex items-center justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={isParsing}
            onClick={handleAnalyze}
            className="gap-1.5 border-brand-200 bg-brand-50 text-brand-700 hover:bg-brand-100"
          >
            <Sparkles className="h-4 w-4" />
            <span>{isParsing ? "Vytěžuji položky..." : "Analyzovat dodací list"}</span>
          </Button>
        </div>

        {parseNotice ? (
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            {parseNotice}
          </p>
        ) : null}

        {rows.length > 0 ? (
          <div className="space-y-3 border-t border-slate-200 pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <label htmlFor="dn-supplier" className="text-xs font-medium text-slate-700">
                  Dodavatel:
                </label>
                <input
                  id="dn-supplier"
                  value={supplier}
                  onChange={(event) => setSupplier(event.target.value)}
                  placeholder="např. Auto Kelly"
                  className="h-8 rounded-lg border border-slate-300 px-2.5 text-xs outline-none focus:border-brand-600"
                />
              </div>
              <span className="text-xs font-semibold text-slate-700">
                Položek ke schválení: {rows.length}
              </span>
            </div>

            <div className="max-h-64 overflow-auto rounded-lg border border-slate-200">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-slate-50 text-left text-slate-500">
                  <tr>
                    <th className="px-2 py-1.5">SKU</th>
                    <th className="px-2 py-1.5">Název</th>
                    <th className="px-2 py-1.5 w-16">Ks</th>
                    <th className="px-2 py-1.5 w-20">Nákup</th>
                    <th className="px-2 py-1.5 w-20">Prodej</th>
                    <th className="px-2 py-1.5 w-8" />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, index) => (
                    <tr key={`${row.sku}-${index}`} className="border-t border-slate-100">
                      <td className="px-1.5 py-1">
                        <input
                          value={row.sku}
                          onChange={(e) =>
                            setRows((prev) =>
                              prev.map((r, i) => (i === index ? { ...r, sku: e.target.value } : r))
                            )
                          }
                          className="h-7 w-24 rounded border border-slate-200 px-1.5 text-xs"
                        />
                      </td>
                      <td className="px-1.5 py-1">
                        <input
                          value={row.name}
                          onChange={(e) =>
                            setRows((prev) =>
                              prev.map((r, i) => (i === index ? { ...r, name: e.target.value } : r))
                            )
                          }
                          className="h-7 w-full min-w-[140px] rounded border border-slate-200 px-1.5 text-xs"
                        />
                      </td>
                      <td className="px-1.5 py-1">
                        <input
                          type="number"
                          min="0.1"
                          step="0.1"
                          value={row.quantity}
                          onChange={(e) =>
                            setRows((prev) =>
                              prev.map((r, i) =>
                                i === index ? { ...r, quantity: Number(e.target.value) || 1 } : r
                              )
                            )
                          }
                          className="h-7 w-14 rounded border border-slate-200 px-1.5 text-xs"
                        />
                      </td>
                      <td className="px-1.5 py-1">
                        <input
                          type="number"
                          min="0"
                          value={row.purchase_price}
                          onChange={(e) =>
                            setRows((prev) =>
                              prev.map((r, i) =>
                                i === index ? { ...r, purchase_price: Number(e.target.value) || 0 } : r
                              )
                            )
                          }
                          className="h-7 w-20 rounded border border-slate-200 px-1.5 text-xs"
                        />
                      </td>
                      <td className="px-1.5 py-1">
                        <input
                          type="number"
                          min="0"
                          value={row.sale_price}
                          onChange={(e) =>
                            setRows((prev) =>
                              prev.map((r, i) =>
                                i === index ? { ...r, sale_price: Number(e.target.value) || 0 } : r
                              )
                            )
                          }
                          className="h-7 w-20 rounded border border-slate-200 px-1.5 text-xs"
                        />
                      </td>
                      <td className="px-1.5 py-1 text-right">
                        <button
                          type="button"
                          onClick={() => setRows((prev) => prev.filter((_, i) => i !== index))}
                          className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          aria-label="Odebrat řádek"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={resetAndClose} disabled={isPending}>
                Zrušit
              </Button>
              <Button
                type="button"
                disabled={isPending}
                onClick={handleImport}
                className="gap-1.5 bg-brand-600 text-white hover:bg-brand-700"
              >
                <FileUp className="h-4 w-4" />
                <span>{isPending ? "Naskladňuji..." : `Naskladnit vše (${rows.length})`}</span>
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    </FormModal>
  );
}
