"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Search, Tag } from "lucide-react";
import { cn } from "@/lib/utils";

export type PriceListItemOption = {
  id: string;
  name: string;
  item_type: "labor" | "part";
  default_price: number;
};

type PriceListPickerProps = {
  items: PriceListItemOption[];
  onSelect: (item: PriceListItemOption) => void;
  buttonLabel?: string;
  className?: string;
};

const currencyFormatter = new Intl.NumberFormat("cs-CZ", {
  style: "currency",
  currency: "CZK",
  maximumFractionDigits: 0,
});

export function PriceListPicker({
  items,
  onSelect,
  buttonLabel = "Vybrat z ceníku",
  className,
}: PriceListPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | "labor" | "part">("all");
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (typeFilter !== "all" && item.item_type !== typeFilter) return false;
      if (q && !item.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [items, query, typeFilter]);

  return (
    <div ref={rootRef} className={cn("relative inline-block", className)}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-brand-200 bg-brand-50/70 px-3 text-xs font-medium text-brand-700 transition hover:bg-brand-100/80"
      >
        <Tag className="h-3.5 w-3.5" />
        <span>{buttonLabel}</span>
      </button>

      {open ? (
        <div className="absolute left-0 top-full z-40 mt-1.5 w-80 max-w-[90vw] rounded-xl border border-slate-200 bg-white p-2.5 shadow-xl">
          <div className="relative mb-2">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-tertiary" />
            <input
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Hledat v ceníku..."
              className="h-8 w-full rounded-lg border border-slate-200 pl-8 pr-2.5 text-xs text-slate-800 outline-none focus:border-brand-500"
            />
          </div>

          <div className="mb-2 flex gap-1">
            {(
              [
                { key: "all", label: "Vše" },
                { key: "labor", label: "Práce" },
                { key: "part", label: "Díl" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setTypeFilter(tab.key)}
                className={cn(
                  "flex-1 rounded-md py-1 text-xs font-medium transition",
                  typeFilter === tab.key
                    ? "bg-brand-600 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="max-h-56 overflow-y-auto">
            {items.length === 0 ? (
              <div className="px-2 py-4 text-center">
                <p className="text-xs text-ink-secondary">V ceníku zatím nemáte žádné položky.</p>
                <Link
                  href="/dashboard/nastaveni"
                  onClick={() => setOpen(false)}
                  className="mt-1.5 inline-block text-xs font-medium text-brand-600 hover:underline"
                >
                  Nastavit ceník v Nastavení
                </Link>
              </div>
            ) : filtered.length === 0 ? (
              <p className="px-2 py-4 text-center text-xs text-ink-secondary">Žádná položka neodpovídá filtru.</p>
            ) : (
              <div className="space-y-1">
                {filtered.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelect(item);
                      setOpen(false);
                      setQuery("");
                    }}
                    className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition hover:bg-slate-50"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-800">{item.name}</p>
                      <p className="text-[11px] text-ink-tertiary">
                        {item.item_type === "labor" ? "Práce" : "Díl"}
                      </p>
                    </div>
                    <span className="shrink-0 font-semibold text-brand-700">
                      {currencyFormatter.format(item.default_price)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
