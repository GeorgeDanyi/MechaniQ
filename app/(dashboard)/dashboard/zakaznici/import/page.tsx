"use client";

import Link from "next/link";
import { ChangeEvent, DragEvent, useMemo, useState } from "react";
import Papa from "papaparse";
import { createClientComponentClient } from "@supabase/auth-helpers-nextjs";
import { CheckCircle2, FileUp, UploadCloud } from "lucide-react";
import { toast } from "sonner";
import { importCustomers, type ImportCustomerInput, type ImportCustomersResult } from "@/app/actions/customers";
import { Button } from "@/components/ui/button";
import { toastError, toastLoading, toastSuccess } from "@/lib/toast";
import type { Database } from "@/lib/database.types";

type Step = 1 | 2 | 3 | 4;
type MappingTarget = "ignore" | "full_name" | "phone" | "email" | "address" | "city" | "zip" | "notes";

type DuplicatePreview = {
  row: number;
  name: string;
  reason: string;
};

const mappingOptions: Array<{ value: MappingTarget; label: string }> = [
  { value: "ignore", label: "Ignorovat" },
  { value: "full_name", label: "Jméno" },
  { value: "phone", label: "Telefon" },
  { value: "email", label: "Email" },
  { value: "address", label: "Adresa / Ulice" },
  { value: "city", label: "Město" },
  { value: "zip", label: "PSČ" },
  { value: "notes", label: "Poznámky" },
];

function normalizeColumnName(columnName: string) {
  return columnName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[_-]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function matchesColumn(normalized: string, terms: string[]) {
  return terms.some((term) => normalized === term || normalized.includes(term));
}

function autoMapColumn(columnName: string): string | null {
  const normalized = normalizeColumnName(columnName);

  if (matchesColumn(normalized, ["jmeno", "name", "full name", "full_name", "cele jmeno"])) {
    return "full_name";
  }
  if (matchesColumn(normalized, ["telefon", "phone", "tel", "mobil"])) {
    return "phone";
  }
  if (matchesColumn(normalized, ["email", "e mail", "mail"])) {
    return "email";
  }
  if (matchesColumn(normalized, ["ulice", "adresa", "street", "address"])) {
    return "address";
  }
  if (matchesColumn(normalized, ["mesto", "city"])) {
    return "city";
  }
  if (matchesColumn(normalized, ["psc", "zip", "postal"])) {
    return "zip";
  }
  if (matchesColumn(normalized, ["poznamky", "notes", "note"])) {
    return "notes";
  }
  return null;
}

export default function ImportCustomersPage() {
  const supabase = createClientComponentClient<Database>();
  const [step, setStep] = useState<Step>(1);
  const [isDragging, setDragging] = useState(false);
  const [fileName, setFileName] = useState("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<Record<string, string>[]>([]);
  const [mapping, setMapping] = useState<Record<string, MappingTarget>>({});
  const [autoDetectedMapping, setAutoDetectedMapping] = useState<Record<string, MappingTarget>>({});
  const [mappedRows, setMappedRows] = useState<ImportCustomerInput[]>([]);
  const [duplicates, setDuplicates] = useState<DuplicatePreview[]>([]);
  const [duplicateStrategy, setDuplicateStrategy] = useState<"skip" | "update">("skip");
  const [isSubmitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<ImportCustomersResult | null>(null);

  const previewRows = useMemo(() => rows.slice(0, 5), [rows]);

  const parseFile = (file: File) => {
    if (!file.name.toLowerCase().endsWith(".csv")) {
      toastError("Vyberte prosím CSV soubor.");
      return;
    }

    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        if (results.errors.length) {
          toastError(`CSV obsahuje chyby: ${results.errors[0].message}`);
          return;
        }

        const parsedRows = (results.data ?? []).filter((row) =>
          Object.values(row).some((value) => String(value ?? "").trim() !== "")
        );

        if (!parsedRows.length) {
          toastError("CSV neobsahuje žádná data.");
          return;
        }

        const detectedHeaders = Object.keys(parsedRows[0] ?? {});
        const defaultMapping = detectedHeaders.reduce<Record<string, MappingTarget>>((acc, header) => {
          const autoTarget = autoMapColumn(header);
          acc[header] = (autoTarget as MappingTarget | null) ?? "ignore";
          return acc;
        }, {});

        setFileName(file.name);
        setRows(parsedRows);
        setHeaders(detectedHeaders);
        setMapping(defaultMapping);
        setAutoDetectedMapping(defaultMapping);
        setStep(2);
      },
      error: (error) => {
        toastError(`Nepodařilo se načíst CSV: ${error.message}`);
      },
    });
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) parseFile(file);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) parseFile(file);
  };

  const moveToConfirmation = async () => {
    const hasNameMapping = Object.values(mapping).includes("full_name");
    if (!hasNameMapping) {
      toastError("Musíte namapovat alespoň jeden sloupec na jméno.");
      return;
    }

    const transformed = rows
      .map((row) => {
        const resultRow: ImportCustomerInput = {};
        const streetParts: string[] = [];
        const cityParts: string[] = [];
        const zipParts: string[] = [];
        const notesParts: string[] = [];
        for (const header of headers) {
          const target = mapping[header];
          if (!target || target === "ignore") continue;
          const rawValue = String(row[header] ?? "").trim();
          if (!rawValue) continue;

          if (target === "address") {
            streetParts.push(rawValue);
            continue;
          }
          if (target === "city") {
            cityParts.push(rawValue);
            continue;
          }
          if (target === "zip") {
            zipParts.push(rawValue);
            continue;
          }
          if (target === "notes") {
            notesParts.push(rawValue);
            continue;
          }

          resultRow[target] = rawValue;
        }

        const composedAddress = [...streetParts, ...cityParts, ...zipParts].filter(Boolean).join(", ");
        if (composedAddress) {
          resultRow.address = composedAddress;
        }
        if (notesParts.length) {
          resultRow.notes = notesParts.join("\n");
        }

        return resultRow;
      })
      .filter((row) =>
        [row.full_name, row.phone, row.email, row.address, row.notes].some((value) => String(value ?? "").trim())
      );

    if (!transformed.length) {
      toastError("Po mapování nezůstala žádná data k importu.");
      return;
    }

    const { data: existingCustomers, error } = await supabase
      .from("customers")
      .select("id, full_name, phone, email");

    if (error) {
      toastError(error.message);
      return;
    }
    const existingCustomerRows = (existingCustomers ?? []) as Array<{
      id: string;
      full_name: string;
      phone: string | null;
      email: string | null;
    }>;

    const phoneSet = new Set(
      existingCustomerRows
        .map((customer) => customer.phone?.trim().toLowerCase())
        .filter((value): value is string => Boolean(value))
    );
    const emailSet = new Set(
      existingCustomerRows
        .map((customer) => customer.email?.trim().toLowerCase())
        .filter((value): value is string => Boolean(value))
    );

    const detectedDuplicates = transformed
      .map((row, index) => {
        const phoneMatch = row.phone ? phoneSet.has(row.phone.trim().toLowerCase()) : false;
        const emailMatch = row.email ? emailSet.has(row.email.trim().toLowerCase()) : false;
        if (!phoneMatch && !emailMatch) return null;
        return {
          row: index + 1,
          name: row.full_name || "Bez jména",
          reason: phoneMatch && emailMatch ? "Duplicitní telefon i email" : phoneMatch ? "Duplicitní telefon" : "Duplicitní email",
        };
      })
      .filter((item): item is DuplicatePreview => Boolean(item));

    setMappedRows(transformed);
    setDuplicates(detectedDuplicates);
    setStep(3);
  };

  const runImport = async () => {
    setSubmitting(true);
    const loadingId = toastLoading("Probíhá import zákazníků...");

    const actionResult = await importCustomers({
      rows: mappedRows,
      duplicateStrategy,
    });
    toast.dismiss(loadingId);

    setSubmitting(false);

    if (!actionResult.success || !actionResult.data) {
      toastError(actionResult.error ?? "Import se nezdařil.");
      return;
    }

    toastSuccess("Import zákazníků byl dokončen.");
    setResult(actionResult.data);
    setStep(4);
  };

  return (
    <section className="space-y-4">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold text-gray-900">Import zákazníků z CSV</h1>
        <p className="text-sm text-ink-secondary">Nahrajte CSV, namapujte sloupce a potvrďte import.</p>
      </div>

      <article className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <p className="mb-4 text-sm font-medium text-slate-600">Krok {step} / 4</p>

        {step === 1 ? (
          <div className="space-y-4">
            <div
              onDragOver={(event) => {
                event.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={handleDrop}
              className={`rounded-xl border-2 border-dashed p-10 text-center transition ${
                isDragging ? "border-brand-600 bg-brand-600/5" : "border-slate-300 bg-slate-50"
              }`}
            >
              <UploadCloud className="mx-auto h-8 w-8 text-ink-secondary" />
              <p className="mt-2 text-sm text-slate-600">Přetáhněte CSV soubor sem</p>
              <p className="text-xs text-ink-secondary">nebo</p>
              <label className="mt-2 inline-flex cursor-pointer items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-sm text-white">
                <FileUp className="h-4 w-4" />
                Vybrat soubor
                <input type="file" accept=".csv" className="hidden" onChange={handleFileChange} />
              </label>
            </div>
          </div>
        ) : null}

        {step === 2 ? (
          <div className="space-y-4">
            <p className="text-sm text-slate-600">
              Soubor: <span className="font-medium text-slate-800">{fileName}</span>
            </p>

            <div>
              <h3 className="mb-2 text-sm font-semibold text-slate-800">Náhled prvních 5 řádků</h3>
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50">
                    <tr>
                      {headers.map((header) => (
                        <th key={header} className="px-3 py-2 text-left text-xs uppercase text-ink-secondary">
                          {header}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {previewRows.map((row, index) => (
                      <tr key={index} className="border-t border-slate-100">
                        {headers.map((header) => (
                          <td key={`${index}-${header}`} className="px-3 py-2 text-slate-700">
                            {row[header]}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div>
              <h3 className="mb-2 text-sm font-semibold text-slate-800">Mapování sloupců</h3>
              <div className="grid gap-2 sm:grid-cols-2">
                {headers.map((header) => {
                  const autoTarget = autoDetectedMapping[header];
                  const isAutoDetected =
                    Boolean(autoTarget && autoTarget !== "ignore") && (mapping[header] ?? "ignore") === autoTarget;

                  return (
                  <label
                    key={header}
                    className={`rounded-lg border p-3 ${
                      isAutoDetected ? "border-emerald-300 bg-emerald-50/40" : "border-slate-200"
                    }`}
                  >
                    <p className="mb-2 text-sm font-medium text-slate-700">{header}</p>
                    <select
                      value={mapping[header] ?? "ignore"}
                      onChange={(event) =>
                        setMapping((prev) => ({
                          ...prev,
                          [header]: event.target.value as MappingTarget,
                        }))
                      }
                      className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                    >
                      {mappingOptions.map((option) => (
                        <option key={option.value} value={option.value}>
                          Namapovat na... {option.label}
                        </option>
                      ))}
                    </select>
                    {isAutoDetected ? (
                      <p className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Automaticky rozpoznáno
                      </p>
                    ) : null}
                  </label>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end">
              <Button className="bg-brand-600 text-white hover:bg-brand-700" onClick={moveToConfirmation}>
                Pokračovat
              </Button>
            </div>
          </div>
        ) : null}

        {step === 3 ? (
          <div className="space-y-4">
            <p className="text-sm text-slate-700">
              K importu je připraveno <span className="font-semibold">{mappedRows.length}</span> zákazníků.
            </p>

            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
              Detekované duplicity: <span className="font-semibold">{duplicates.length}</span>
              {duplicates.length > 0 ? (
                <ul className="mt-2 list-disc pl-5">
                  {duplicates.slice(0, 5).map((duplicate) => (
                    <li key={`${duplicate.row}-${duplicate.name}`}>
                      Řádek {duplicate.row}: {duplicate.name} ({duplicate.reason})
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>

            <div className="space-y-2">
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="radio"
                  checked={duplicateStrategy === "skip"}
                  onChange={() => setDuplicateStrategy("skip")}
                />
                Přeskočit duplicity
              </label>
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="radio"
                  checked={duplicateStrategy === "update"}
                  onChange={() => setDuplicateStrategy("update")}
                />
                Aktualizovat existující zákazníky
              </label>
            </div>

            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setStep(2)}>
                Zpět
              </Button>
              <Button
                className="bg-brand-600 text-white hover:bg-brand-700"
                onClick={runImport}
                disabled={isSubmitting}
              >
                {isSubmitting ? "Importuji..." : "Spustit import"}
              </Button>
            </div>
          </div>
        ) : null}

        {step === 4 && result ? (
          <div className="space-y-4">
            <h3 className="text-lg font-semibold text-slate-900">Výsledek importu</h3>
            <div className="grid gap-2 sm:grid-cols-3">
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm">
                Importováno: <span className="font-semibold">{result.imported}</span>
              </div>
              <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm">
                Aktualizováno: <span className="font-semibold">{result.updated}</span>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
                Přeskočeno: <span className="font-semibold">{result.skipped}</span>
              </div>
            </div>

            {result.skippedItems.length ? (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="mb-2 text-sm font-medium text-slate-800">Důvody přeskočení</p>
                <ul className="list-disc pl-5 text-sm text-slate-600">
                  {result.skippedItems.slice(0, 10).map((item) => (
                    <li key={`${item.row}-${item.reason}`}>
                      Řádek {item.row}: {item.reason}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            <div className="flex justify-end">
              <Button asChild className="bg-brand-600 text-white hover:bg-brand-700">
                <Link href="/dashboard/zakaznici">Zpět na seznam zákazníků</Link>
              </Button>
            </div>
          </div>
        ) : null}
      </article>
    </section>
  );
}
