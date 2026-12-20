"use client";

import Link from "next/link";
import { useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  FileText,
  Grid2x2,
  Printer,
  Scissors,
  Snowflake,
  Sun,
  Tag,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  TYRE_RIM_LABELS,
  TYRE_SEASON_LABELS,
  type TyreRimType,
  type TyreSeason,
} from "@/lib/inventory-types";
import { cn } from "@/lib/utils";

type PrintMode = "a4-4up" | "thermal-100x150" | "summary-receipt";
type WheelPosition = "FL" | "FR" | "RL" | "RR";

export type PneuhotelLabelData = {
  id: string;
  storage_location: string;
  season: TyreSeason;
  tyre_size: string | null;
  brand_model: string | null;
  dot_code: string | null;
  tread_fl_mm: number | null;
  tread_fr_mm: number | null;
  tread_rl_mm: number | null;
  tread_rr_mm: number | null;
  rim_type: TyreRimType;
  condition_notes: string | null;
  stored_at: string;
  customer_name: string;
  customer_phone: string | null;
  customer_email: string | null;
  vehicle_id: string | null;
  vehicle_plate: string | null;
  vehicle_label: string | null;
  service_name: string;
  service_address: string | null;
  service_phone: string | null;
  service_ico: string | null;
  qr_svg: string;
  qr_url: string;
};

const dateFormatter = new Intl.DateTimeFormat("cs-CZ", { dateStyle: "medium" });

const WHEEL_META: Array<{
  pos: WheelPosition;
  code: string;
  label: string;
  key: "tread_fl_mm" | "tread_fr_mm" | "tread_rl_mm" | "tread_rr_mm";
}> = [
  { pos: "FL", code: "LP", label: "Levé přední", key: "tread_fl_mm" },
  { pos: "FR", code: "PP", label: "Pravé přední", key: "tread_fr_mm" },
  { pos: "RL", code: "LZ", label: "Levé zadní", key: "tread_rl_mm" },
  { pos: "RR", code: "PZ", label: "Pravé zadní", key: "tread_rr_mm" },
];

function isLowTread(season: TyreSeason, mm: number | null): boolean {
  if (mm === null) return false;
  return season === "winter" ? mm < 4 : mm < 1.6;
}

function WheelPositionDiagram({
  activePos,
  monochrome = false,
}: {
  activePos: WheelPosition;
  monochrome?: boolean;
}) {
  const activeFill = monochrome ? "#000000" : "#3451D1";
  const idleFill = monochrome ? "#ffffff" : "#e2e8f0";
  const stroke = monochrome ? "#000000" : "#475569";

  return (
    <svg
      viewBox="0 0 64 96"
      className="h-14 w-10 shrink-0"
      aria-hidden="true"
    >
      {/* Direction arrow (front of car) */}
      <polygon points="32,3 27,10 37,10" fill={stroke} />
      {/* Chassis */}
      <rect
        x="16"
        y="14"
        width="32"
        height="72"
        rx="10"
        fill="none"
        stroke={stroke}
        strokeWidth="2"
      />
      {/* Windshield line */}
      <line x1="21" y1="31" x2="43" y2="31" stroke={stroke} strokeWidth="1.5" />
      {/* Axles */}
      <line x1="12" y1="28" x2="52" y2="28" stroke={stroke} strokeWidth="1.5" />
      <line x1="12" y1="70" x2="52" y2="70" stroke={stroke} strokeWidth="1.5" />
      {/* FL */}
      <rect
        x="4"
        y="18"
        width="9"
        height="20"
        rx="3"
        fill={activePos === "FL" ? activeFill : idleFill}
        stroke={stroke}
        strokeWidth="1.5"
      />
      {/* FR */}
      <rect
        x="51"
        y="18"
        width="9"
        height="20"
        rx="3"
        fill={activePos === "FR" ? activeFill : idleFill}
        stroke={stroke}
        strokeWidth="1.5"
      />
      {/* RL */}
      <rect
        x="4"
        y="60"
        width="9"
        height="20"
        rx="3"
        fill={activePos === "RL" ? activeFill : idleFill}
        stroke={stroke}
        strokeWidth="1.5"
      />
      {/* RR */}
      <rect
        x="51"
        y="60"
        width="9"
        height="20"
        rx="3"
        fill={activePos === "RR" ? activeFill : idleFill}
        stroke={stroke}
        strokeWidth="1.5"
      />
    </svg>
  );
}

export function PneuhotelLabelPrint({ data }: { data: PneuhotelLabelData }) {
  const [mode, setMode] = useState<PrintMode>("a4-4up");

  const storedDate = dateFormatter.format(new Date(data.stored_at));
  const SeasonIcon = data.season === "winter" ? Snowflake : Sun;
  const backHref = data.vehicle_id ? `/dashboard/vozidla/${data.vehicle_id}` : "/dashboard/sklad?tab=pneuhotel";

  const pageCss =
    mode === "thermal-100x150"
      ? `@page { size: 100mm 150mm; margin: 3mm; }`
      : mode === "a4-4up"
        ? `@page { size: A4 portrait; margin: 8mm; }`
        : `@page { size: A4 portrait; margin: 10mm; }`;

  return (
    <div className="min-h-screen bg-slate-100 print:bg-white">
      <style>{`
        ${pageCss}
        @media print {
          html, body {
            background: #ffffff !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
        }
        .qr-box svg {
          width: 100%;
          height: 100%;
          display: block;
        }
      `}</style>

      {/* Non-printable toolbar */}
      <div className="sticky top-0 z-20 border-b border-slate-200 bg-white px-4 py-3 shadow-sm print:hidden">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href={backHref}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft className="h-4 w-4" />
              Zpět
            </Link>
            <div>
              <h1 className="text-sm font-semibold text-slate-900">
                Tisk štítků Pneuhotel · {data.vehicle_plate ?? data.customer_name}
              </h1>
              <p className="text-xs text-ink-secondary">
                Regál {data.storage_location} · {TYRE_SEASON_LABELS[data.season]}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1">
              {[
                { key: "a4-4up" as const, label: "A4 (4 štítky)", icon: Grid2x2 },
                { key: "thermal-100x150" as const, label: "Termo 100×150 mm", icon: Tag },
                { key: "summary-receipt" as const, label: "1× Štítek + Protokol", icon: FileText },
              ].map((opt) => {
                const Icon = opt.icon;
                const active = mode === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setMode(opt.key)}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition",
                      active
                        ? "bg-brand-600 text-white shadow-sm"
                        : "text-slate-600 hover:text-slate-900"
                    )}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <Button
              type="button"
              onClick={() => window.print()}
              className="h-9 gap-1.5 bg-brand-600 text-xs text-white hover:bg-brand-700"
            >
              <Printer className="h-4 w-4" />
              Vytisknout
            </Button>
          </div>
        </div>
      </div>

      {/* MODE 1: A4 2x2 grid (4 individual wheel labels on 1 sheet) */}
      {mode === "a4-4up" ? (
        <main className="mx-auto max-w-[210mm] p-6 print:max-w-none print:p-0">
          <div className="grid grid-cols-2 gap-3 print:gap-2">
            {WHEEL_META.map((wheel) => {
              const treadMm = data[wheel.key];
              const low = isLowTread(data.season, treadMm);
              return (
                <article
                  key={wheel.pos}
                  className="flex flex-col justify-between rounded-xl border-2 border-dashed border-slate-400 bg-white p-4 print:h-[136mm] print:rounded-none print:border-slate-500"
                >
                  {/* Top header: Service + Rack */}
                  <div>
                    <div className="flex items-start justify-between gap-2 border-b border-slate-200 pb-2.5">
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-500">
                          {data.service_name} · Pneuhotel
                        </p>
                        <p className="mt-0.5 font-mono text-2xl font-extrabold tracking-tight text-slate-900">
                          {data.vehicle_plate ?? "BEZ SPZ"}
                        </p>
                      </div>
                      <div className="rounded-lg border-2 border-slate-900 bg-slate-900 px-2.5 py-1 text-right text-white">
                        <p className="text-[9px] uppercase tracking-wider text-slate-300">Regál</p>
                        <p className="text-base font-bold leading-tight">{data.storage_location}</p>
                      </div>
                    </div>

                    {/* Wheel position highlight + SVG car diagram + QR */}
                    <div className="mt-3 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-3">
                        <WheelPositionDiagram activePos={wheel.pos} />
                        <div>
                          <span className="inline-block rounded-md bg-brand-600 px-2.5 py-0.5 text-xl font-black tracking-wide text-white">
                            {wheel.code}
                          </span>
                          <p className="mt-0.5 text-xs font-semibold text-slate-700">{wheel.label}</p>
                          <p className={cn("mt-1 text-sm font-bold", low ? "text-red-600" : "text-slate-900")}>
                            Dezén: {treadMm !== null ? `${treadMm} mm` : "—"}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-col items-center">
                        <div
                          className="qr-box h-[74px] w-[74px] rounded border border-slate-200 p-0.5"
                          dangerouslySetInnerHTML={{ __html: data.qr_svg }}
                        />
                        <span className="mt-0.5 text-[8px] font-medium uppercase text-slate-500">
                          Skenovat v MechaniQ
                        </span>
                      </div>
                    </div>

                    {/* Details */}
                    <div className="mt-3 space-y-1 border-t border-slate-200 pt-2.5 text-xs text-slate-800">
                      <p className="font-semibold text-slate-900">
                        {data.customer_name}
                        {data.customer_phone ? ` · ${data.customer_phone}` : ""}
                      </p>
                      {data.vehicle_label ? (
                        <p className="text-slate-600">{data.vehicle_label}</p>
                      ) : null}
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <span className="inline-flex items-center gap-1 rounded border border-slate-300 px-1.5 py-0.5 text-[11px] font-semibold">
                          <SeasonIcon className="h-3 w-3" />
                          {TYRE_SEASON_LABELS[data.season]}
                        </span>
                        <span className="rounded border border-slate-300 px-1.5 py-0.5 text-[11px] font-medium">
                          {TYRE_RIM_LABELS[data.rim_type]}
                        </span>
                        {data.tyre_size ? (
                          <span className="rounded border border-slate-300 px-1.5 py-0.5 font-mono text-[11px] font-semibold">
                            {data.tyre_size}
                          </span>
                        ) : null}
                      </div>
                      {(data.brand_model || data.dot_code) ? (
                        <p className="text-[11px] text-slate-600">
                          {[data.brand_model, data.dot_code ? `DOT ${data.dot_code}` : null]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  {/* Bottom warnings / notes / date */}
                  <div className="mt-2 space-y-1.5">
                    {low ? (
                      <div className="flex items-center gap-1.5 rounded bg-red-600 px-2 py-1 text-[10px] font-bold uppercase text-white">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                        Nízký dezén ({treadMm} mm) — nabídnout nové pneu
                      </div>
                    ) : null}
                    {data.condition_notes ? (
                      <p className="line-clamp-2 rounded bg-slate-100 px-2 py-1 text-[10px] text-slate-700">
                        Poznámka: {data.condition_notes}
                      </p>
                    ) : null}
                    <div className="flex items-center justify-between border-t border-slate-200 pt-1.5 text-[10px] text-slate-500">
                      <span>Uloženo: {storedDate}</span>
                      <span>ID: {data.id.slice(0, 8).toUpperCase()}</span>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </main>
      ) : null}

      {/* MODE 2: Thermal printer 100x150 mm (4 monochrome high-contrast labels, 1 per page) */}
      {mode === "thermal-100x150" ? (
        <main className="mx-auto flex flex-col items-center gap-6 p-6 print:block print:p-0">
          {WHEEL_META.map((wheel, index) => {
            const treadMm = data[wheel.key];
            const low = isLowTread(data.season, treadMm);
            return (
              <article
                key={wheel.pos}
                className={cn(
                  "flex h-[144mm] w-[94mm] flex-col justify-between border-2 border-black bg-white p-3.5 text-black shadow-sm print:shadow-none",
                  index < WHEEL_META.length - 1 && "print:break-after-page"
                )}
              >
                <div>
                  <div className="flex items-center justify-between border-b-2 border-black pb-2">
                    <p className="text-[10px] font-bold uppercase tracking-wider">
                      {data.service_name}
                    </p>
                    <p className="text-[10px] font-bold uppercase">PNEUHOTEL</p>
                  </div>

                  {/* Huge Plate + Rack */}
                  <div className="mt-2 flex items-stretch justify-between gap-2">
                    <div className="flex-1 rounded border-2 border-black px-2 py-1.5">
                      <p className="text-[9px] font-bold uppercase">SPZ</p>
                      <p className="font-mono text-2xl font-black leading-none">
                        {data.vehicle_plate ?? "BEZ SPZ"}
                      </p>
                    </div>
                    <div className="rounded bg-black px-2.5 py-1.5 text-right text-white">
                      <p className="text-[9px] font-bold uppercase">REGÁL</p>
                      <p className="text-xl font-black leading-none">{data.storage_location}</p>
                    </div>
                  </div>

                  {/* Wheel code + SVG + QR */}
                  <div className="mt-3 flex items-center justify-between border-y-2 border-black py-2.5">
                    <div className="flex items-center gap-2.5">
                      <WheelPositionDiagram activePos={wheel.pos} monochrome />
                      <div>
                        <p className="text-3xl font-black leading-none">{wheel.code}</p>
                        <p className="mt-0.5 text-xs font-bold uppercase">{wheel.label}</p>
                        <p className="mt-1 text-sm font-black">
                          Dezén: {treadMm !== null ? `${treadMm} mm` : "—"}
                        </p>
                      </div>
                    </div>

                    <div
                      className="qr-box h-[78px] w-[78px] shrink-0"
                      dangerouslySetInnerHTML={{ __html: data.qr_svg }}
                    />
                  </div>

                  {/* Specs */}
                  <div className="mt-2.5 space-y-1 text-xs">
                    <p className="text-sm font-black">{data.customer_name}</p>
                    {data.customer_phone ? <p className="font-semibold">Tel: {data.customer_phone}</p> : null}
                    {data.vehicle_label ? <p className="font-medium">{data.vehicle_label}</p> : null}
                    <p className="pt-1 font-bold uppercase">
                      {TYRE_SEASON_LABELS[data.season]} · {TYRE_RIM_LABELS[data.rim_type]}
                    </p>
                    <p className="font-mono text-sm font-black">
                      {data.tyre_size || "Rozměr neuveden"}
                    </p>
                    {(data.brand_model || data.dot_code) ? (
                      <p className="font-medium">
                        {[data.brand_model, data.dot_code ? `DOT ${data.dot_code}` : null]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="space-y-1.5">
                  {low ? (
                    <div className="border-2 border-black bg-black px-2 py-1 text-center text-[11px] font-black uppercase text-white">
                      POZOR: NÍZKÝ DEZÉN ({treadMm} mm)
                    </div>
                  ) : null}
                  {data.condition_notes ? (
                    <p className="border border-black px-2 py-1 text-[10px] font-medium">
                      Pozn.: {data.condition_notes}
                    </p>
                  ) : null}
                  <div className="flex justify-between border-t border-black pt-1 text-[10px] font-bold">
                    <span>Uloženo: {storedDate}</span>
                    <span>Kolo {index + 1}/4</span>
                  </div>
                </div>
              </article>
            );
          })}
        </main>
      ) : null}

      {/* MODE 3: 1x Summary rack label + Customer storage receipt (A4) */}
      {mode === "summary-receipt" ? (
        <main className="mx-auto max-w-[210mm] p-6 print:max-w-none print:p-0">
          <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm print:rounded-none print:border-0 print:p-0 print:shadow-none">
            {/* TOP HALF: Clean Summary Label for Tyre Stack */}
            <section className="rounded-xl border-2 border-slate-900 p-6">
              <div className="flex items-center justify-between gap-6">
                {/* Left: Plate, Vehicle, Customer contact */}
                <div className="min-w-0 flex-1 space-y-4">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-widest text-slate-500">
                      {data.service_name} · Souhrnný štítek sady
                    </p>
                    <p className="mt-1 font-mono text-4xl font-black tracking-tight text-slate-900">
                      {data.vehicle_plate ?? "BEZ SPZ"}
                    </p>
                    <p className="mt-1 text-base font-medium text-slate-700">
                      {data.vehicle_label || "Vozidlo neuvedeno"}
                    </p>
                  </div>

                  <div className="border-t border-slate-200 pt-3">
                    <p className="text-base font-bold text-slate-900">{data.customer_name}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-0.5 text-sm text-slate-700">
                      <span>Tel: {data.customer_phone || "—"}</span>
                      <span>E-mail: {data.customer_email || "—"}</span>
                    </div>
                  </div>
                </div>

                {/* Right: Storage position + QR code aligned cleanly */}
                <div className="flex shrink-0 items-stretch gap-3">
                  <div className="flex min-w-[132px] flex-col justify-center rounded-xl bg-slate-900 px-5 py-4 text-center text-white">
                    <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-300">
                      Pozice
                    </p>
                    <p className="mt-1 text-3xl font-black leading-none tracking-tight">
                      {data.storage_location}
                    </p>
                  </div>
                  <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 p-2">
                    <div
                      className="qr-box h-[104px] w-[104px]"
                      dangerouslySetInnerHTML={{ __html: data.qr_svg }}
                    />
                  </div>
                </div>
              </div>
            </section>

            {/* Cut line */}
            <div className="my-6 flex items-center gap-3 text-slate-400">
              <div className="h-px flex-1 border-t-2 border-dashed border-slate-300" />
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider">
                <Scissors className="h-3.5 w-3.5" />
                Odstřihnout — doklad pro zákazníka
              </span>
              <div className="h-px flex-1 border-t-2 border-dashed border-slate-300" />
            </div>

            {/* BOTTOM HALF: Customer Storage Receipt */}
            <section className="rounded-xl border border-slate-300 p-5">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-3">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">Potvrzení o úschově sady kol (Pneuhotel)</h2>
                  <p className="text-xs text-slate-600">
                    {data.service_name}
                    {data.service_address ? ` · ${data.service_address}` : ""}
                    {data.service_ico ? ` · IČO ${data.service_ico}` : ""}
                    {data.service_phone ? ` · Tel: ${data.service_phone}` : ""}
                  </p>
                </div>
                <div className="text-right text-xs text-slate-600">
                  <p className="font-semibold text-slate-900">Evidenční pozice: {data.storage_location}</p>
                  <p>Datum převzetí: {storedDate}</p>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-4 text-xs">
                <div className="space-y-1">
                  <p className="font-semibold uppercase tracking-wide text-slate-500">Zákazník a vozidlo</p>
                  <p className="text-sm font-semibold text-slate-900">{data.customer_name}</p>
                  {data.customer_phone ? <p className="text-slate-700">Telefon: {data.customer_phone}</p> : null}
                  <p className="text-slate-700">
                    Vozidlo: <strong>{data.vehicle_plate ?? "—"}</strong>{" "}
                    {data.vehicle_label ? `(${data.vehicle_label})` : ""}
                  </p>
                </div>

                <div className="space-y-1">
                  <p className="font-semibold uppercase tracking-wide text-slate-500">Uskladněná sada</p>
                  <p className="text-slate-800">
                    Sezóna: <strong>{TYRE_SEASON_LABELS[data.season]}</strong> ·{" "}
                    <strong>{TYRE_RIM_LABELS[data.rim_type]}</strong>
                  </p>
                  <p className="text-slate-800">
                    Rozměr / značka: <strong>{data.tyre_size || "—"}</strong>{" "}
                    {data.brand_model ? `· ${data.brand_model}` : ""}
                    {data.dot_code ? ` (DOT ${data.dot_code})` : ""}
                  </p>
                  <p className="text-slate-800">
                    Dezén (mm):{" "}
                    <strong>
                      LP {data.tread_fl_mm ?? "—"} / PP {data.tread_fr_mm ?? "—"} / LZ {data.tread_rl_mm ?? "—"} / PZ{" "}
                      {data.tread_rr_mm ?? "—"}
                    </strong>
                  </p>
                </div>
              </div>

              <div className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700">
                <strong>Stav při převzetí (poškození disků, kryty, ventily):</strong>{" "}
                {data.condition_notes || "Bez zjevných závad při převzetí."}
              </div>

              <p className="mt-3 text-[11px] text-slate-500">
                Výdej uskladněné sady probíhá po předchozí domluvě termínu přezutí. Uschovejte si toto potvrzení pro
                rychlé dohledání sady.
              </p>

              <div className="mt-8 grid grid-cols-2 gap-10 pt-2 text-xs text-slate-600">
                <div>
                  <div className="border-t border-slate-400 pt-1.5">Podpis zákazníka (předal sadu)</div>
                </div>
                <div>
                  <div className="border-t border-slate-400 pt-1.5">Podpis za servis ({data.service_name})</div>
                </div>
              </div>
            </section>
          </div>
        </main>
      ) : null}
    </div>
  );
}
