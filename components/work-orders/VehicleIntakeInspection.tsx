"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Car, Check, Eraser, FileText, Fuel, Gauge, PenTool, RotateCcw, Save, Trash2 } from "lucide-react";
import { saveWorkOrderIntake } from "@/app/actions/work-orders";
import { Button } from "@/components/ui/button";
import {
  DAMAGE_TYPE_COLORS,
  DAMAGE_TYPE_LABELS,
  FUEL_LEVEL_OPTIONS,
  type DamageMarker,
  type DamageMarkerType,
} from "@/lib/intake-types";
import { toastError, toastSuccess } from "@/lib/toast";
import { cn } from "@/lib/utils";

type VehicleIntakeInspectionProps = {
  workOrderId: string;
  initialMarkers: DamageMarker[];
  initialFuelLevel: number | null;
  initialMileage: number | null;
  vehicleMileage: number | null;
  initialSignatureDataUrl: string | null;
  initialSignedAt: string | null;
};

const dateTimeFormatter = new Intl.DateTimeFormat("cs-CZ", {
  dateStyle: "medium",
  timeStyle: "short",
});

export function VehicleIntakeInspection({
  workOrderId,
  initialMarkers,
  initialFuelLevel,
  initialMileage,
  vehicleMileage,
  initialSignatureDataUrl,
  initialSignedAt,
}: VehicleIntakeInspectionProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [markers, setMarkers] = useState<DamageMarker[]>(initialMarkers);
  const [activeType, setActiveType] = useState<DamageMarkerType>("scratch");
  const [fuelLevel, setFuelLevel] = useState<number | null>(initialFuelLevel);
  const [mileageInput, setMileageInput] = useState<string>(
    initialMileage !== null
      ? String(initialMileage)
      : vehicleMileage !== null
        ? String(vehicleMileage)
        : ""
  );
  const [signatureDataUrl, setSignatureDataUrl] = useState<string | null>(initialSignatureDataUrl);
  const [signedAt, setSignedAt] = useState<string | null>(initialSignedAt);
  const [isEditingSignature, setEditingSignature] = useState<boolean>(!initialSignatureDataUrl);
  const [hasDrawnStroke, setHasDrawnStroke] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);

  useEffect(() => {
    if (!isEditingSignature) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 2.4;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
  }, [isEditingSignature]);

  const handleSilhouetteClick = (event: React.MouseEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = Math.round(((event.clientX - rect.left) / rect.width) * 1000) / 10;
    const y = Math.round(((event.clientY - rect.top) / rect.height) * 1000) / 10;
    const clampedX = Math.max(2, Math.min(98, x));
    const clampedY = Math.max(2, Math.min(98, y));

    setMarkers((prev) => [
      ...prev,
      {
        id: `dmg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        x: clampedX,
        y: clampedY,
        type: activeType,
        note: "",
      },
    ]);
  };

  const updateMarker = (id: string, patch: Partial<DamageMarker>) => {
    setMarkers((prev) => prev.map((m) => (m.id === id ? { ...m, ...patch } : m)));
  };

  const removeMarker = (id: string) => {
    setMarkers((prev) => prev.filter((m) => m.id !== id));
  };

  const getCanvasPoint = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (event.clientX - rect.left) * scaleX,
      y: (event.clientY - rect.top) * scaleY,
    };
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    const pt = getCanvasPoint(event);
    if (!canvas || !ctx || !pt) return;
    canvas.setPointerCapture(event.pointerId);
    isDrawingRef.current = true;
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    const ctx = canvasRef.current?.getContext("2d");
    const pt = getCanvasPoint(event);
    if (!ctx || !pt) return;
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    if (!hasDrawnStroke) setHasDrawnStroke(true);
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    try {
      canvasRef.current?.releasePointerCapture(event.pointerId);
    } catch {
      // Ignore capture release error.
    }
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    setHasDrawnStroke(false);
  };

  const applyCanvasSignature = () => {
    const canvas = canvasRef.current;
    if (!canvas || !hasDrawnStroke) {
      toastError("Nejdříve se podepište do rámečku.");
      return;
    }
    const dataUrl = canvas.toDataURL("image/png");
    setSignatureDataUrl(dataUrl);
    setSignedAt(new Date().toISOString());
    setEditingSignature(false);
    setHasDrawnStroke(false);
    toastSuccess("Podpis připraven — klikněte na Uložit kontrolu.");
  };

  const handleSave = () => {
    let finalSignature = signatureDataUrl;
    let finalSignedAt = signedAt;

    if (isEditingSignature && hasDrawnStroke && canvasRef.current) {
      finalSignature = canvasRef.current.toDataURL("image/png");
      finalSignedAt = new Date().toISOString();
      setSignatureDataUrl(finalSignature);
      setSignedAt(finalSignedAt);
      setEditingSignature(false);
      setHasDrawnStroke(false);
    }

    const parsedMileage = mileageInput.trim() ? Number(mileageInput.trim()) : null;
    if (parsedMileage !== null && (!Number.isFinite(parsedMileage) || parsedMileage < 0)) {
      toastError("Zadejte platný stav kilometrů.");
      return;
    }

    startTransition(async () => {
      const result = await saveWorkOrderIntake(workOrderId, {
        intake_damage_markers: markers,
        intake_fuel_level: fuelLevel,
        intake_mileage: parsedMileage,
        customer_signature_data_url: finalSignature,
        customer_signed_at: finalSignedAt,
        syncVehicleMileage: parsedMileage !== null,
      });

      if (!result.success) {
        toastError(result.error ?? "Příjmovou kontrolu se nepodařilo uložit.");
        return;
      }

      toastSuccess("Příjmová kontrola a podpis byly uloženy.");
      router.refresh();
    });
  };

  return (
    <div className="rounded-lg border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-4">
        <div className="flex items-center gap-2">
          <Car className="h-5 w-5 text-brand-600" />
          <h2 className="font-semibold text-slate-900">Příjmová kontrola a podpis zákazníka</h2>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href={`/dashboard/zakazky/${workOrderId}/protokol`}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <FileText className="h-3.5 w-3.5" />
            Protokol k tisku
          </Link>
          <Button
            type="button"
            size="sm"
            onClick={handleSave}
            disabled={isPending}
            className="h-8 gap-1.5 bg-brand-600 px-3 text-xs text-white hover:bg-brand-700"
          >
            <Save className="h-3.5 w-3.5" />
            {isPending ? "Ukládám..." : "Uložit kontrolu"}
          </Button>
        </div>
      </div>

      <div className="space-y-5 p-5">
        {/* Fuel level + Intake mileage */}
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-secondary">
              <Fuel className="h-3.5 w-3.5 text-ink-tertiary" />
              Stav paliva při příjmu
            </p>
            <div className="flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
              {FUEL_LEVEL_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setFuelLevel(fuelLevel === option.value ? null : option.value)}
                  className={cn(
                    "flex-1 rounded-md py-2 text-xs font-medium transition",
                    fuelLevel === option.value
                      ? "bg-brand-600 text-white shadow-sm"
                      : "text-slate-600 hover:bg-white"
                  )}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label
              htmlFor="intake-mileage"
              className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-secondary"
            >
              <Gauge className="h-3.5 w-3.5 text-ink-tertiary" />
              Stav tachometru při příjmu (km)
            </label>
            <input
              id="intake-mileage"
              type="number"
              min="0"
              value={mileageInput}
              onChange={(event) => setMileageInput(event.target.value)}
              placeholder="např. 148500"
              className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-800 outline-none focus:border-brand-600"
            />
          </div>
        </div>

        {/* Interactive car silhouette */}
        <div className="border-t border-slate-100 pt-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm font-semibold text-slate-900">Zakreslení stavu karoserie</p>
              <p className="text-xs text-ink-secondary">
                Zvolte typ poškození a klikněte na místo na vozidle.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(Object.keys(DAMAGE_TYPE_LABELS) as DamageMarkerType[]).map((type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => setActiveType(type)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition",
                    activeType === type
                      ? "border-brand-600 bg-brand-50 text-brand-700"
                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  )}
                >
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: DAMAGE_TYPE_COLORS[type] }}
                    aria-hidden="true"
                  />
                  {DAMAGE_TYPE_LABELS[type]}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <svg
              viewBox="0 0 560 220"
              className="mx-auto w-full max-w-[560px] cursor-crosshair select-none"
              onClick={handleSilhouetteClick}
              role="img"
              aria-label="Silueta vozidla pro označení poškození"
            >
              {/* Direction labels */}
              <text x="16" y="114" fontSize="11" fill="#64748b" fontWeight="600">PŘEDEK</text>
              <text x="500" y="114" fontSize="11" fill="#64748b" fontWeight="600">ZADEK</text>
              <text x="255" y="18" fontSize="10" fill="#94a3b8">LEVÁ STRANA (ŘIDIČ)</text>
              <text x="252" y="212" fontSize="10" fill="#94a3b8">PRAVÁ STRANA</text>

              {/* Wheels */}
              <rect x="130" y="34" width="66" height="16" rx="5" fill="#334155" />
              <rect x="364" y="34" width="66" height="16" rx="5" fill="#334155" />
              <rect x="130" y="170" width="66" height="16" rx="5" fill="#334155" />
              <rect x="364" y="170" width="66" height="16" rx="5" fill="#334155" />

              {/* Side mirrors */}
              <ellipse cx="212" cy="36" rx="10" ry="7" fill="#e2e8f0" stroke="#64748b" strokeWidth="1.5" />
              <ellipse cx="212" cy="184" rx="10" ry="7" fill="#e2e8f0" stroke="#64748b" strokeWidth="1.5" />

              {/* Main car body (top-down outline) */}
              <path
                d="M 88 70 Q 82 110 88 150 Q 98 172 135 174 L 425 174 Q 465 172 476 150 Q 482 110 476 70 Q 465 48 425 46 L 135 46 Q 98 48 88 70 Z"
                fill="#ffffff"
                stroke="#475569"
                strokeWidth="2.2"
              />

              {/* Front hood line & headlights */}
              <path d="M 100 62 Q 112 66 112 78" fill="none" stroke="#94a3b8" strokeWidth="2" />
              <path d="M 100 158 Q 112 154 112 142" fill="none" stroke="#94a3b8" strokeWidth="2" />
              <line x1="184" y1="54" x2="184" y2="166" stroke="#cbd5e1" strokeWidth="1.5" />

              {/* Windshield */}
              <path
                d="M 186 60 Q 214 54 240 62 L 240 158 Q 214 166 186 160 Z"
                fill="#e2e8f0"
                stroke="#64748b"
                strokeWidth="1.5"
              />

              {/* Roof */}
              <rect
                x="244"
                y="62"
                width="124"
                height="96"
                rx="10"
                fill="#f8fafc"
                stroke="#94a3b8"
                strokeWidth="1.5"
              />

              {/* Door divider lines */}
              <line x1="305" y1="47" x2="305" y2="62" stroke="#cbd5e1" strokeWidth="1.5" />
              <line x1="305" y1="158" x2="305" y2="173" stroke="#cbd5e1" strokeWidth="1.5" />

              {/* Rear window */}
              <path
                d="M 372 64 L 418 70 L 418 150 L 372 156 Z"
                fill="#e2e8f0"
                stroke="#64748b"
                strokeWidth="1.5"
              />

              {/* Trunk & rear bumper line */}
              <line x1="426" y1="54" x2="426" y2="166" stroke="#cbd5e1" strokeWidth="1.5" />

              {/* Damage markers */}
              {markers.map((marker, index) => {
                const cx = (marker.x / 100) * 560;
                const cy = (marker.y / 100) * 220;
                return (
                  <g key={marker.id}>
                    <circle
                      cx={cx}
                      cy={cy}
                      r="11"
                      fill={DAMAGE_TYPE_COLORS[marker.type]}
                      stroke="#ffffff"
                      strokeWidth="2"
                    />
                    <text
                      x={cx}
                      y={cy + 4}
                      textAnchor="middle"
                      fontSize="11"
                      fontWeight="700"
                      fill="#ffffff"
                    >
                      {index + 1}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {markers.length > 0 ? (
            <div className="mt-3 space-y-2">
              {markers.map((marker, index) => (
                <div
                  key={marker.id}
                  className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2"
                >
                  <span
                    className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                    style={{ backgroundColor: DAMAGE_TYPE_COLORS[marker.type] }}
                  >
                    {index + 1}
                  </span>
                  <select
                    value={marker.type}
                    onChange={(event) =>
                      updateMarker(marker.id, { type: event.target.value as DamageMarkerType })
                    }
                    className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-700"
                  >
                    {(Object.keys(DAMAGE_TYPE_LABELS) as DamageMarkerType[]).map((type) => (
                      <option key={type} value={type}>
                        {DAMAGE_TYPE_LABELS[type]}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={marker.note}
                    onChange={(event) => updateMarker(marker.id, { note: event.target.value })}
                    placeholder="Poznámka (např. pravý přední blatník, 10 cm)..."
                    className="h-8 min-w-[180px] flex-1 rounded-md border border-slate-200 px-2.5 text-xs text-slate-800 outline-none focus:border-brand-600"
                  />
                  <button
                    type="button"
                    onClick={() => removeMarker(marker.id)}
                    className="rounded-md p-1.5 text-ink-tertiary hover:bg-red-50 hover:text-red-600"
                    aria-label="Odstranit bod poškození"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-2 text-xs text-ink-tertiary">
              Zatím nebylo označeno žádné vnější poškození vozidla.
            </p>
          )}
        </div>

        {/* Digital customer signature */}
        <div className="border-t border-slate-100 pt-4">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <PenTool className="h-4 w-4 text-brand-600" />
              <p className="text-sm font-semibold text-slate-900">Digitální podpis zákazníka</p>
            </div>
            {signedAt && signatureDataUrl && !isEditingSignature ? (
              <span className="text-xs text-emerald-700">
                Podepsáno {dateTimeFormatter.format(new Date(signedAt))}
              </span>
            ) : null}
          </div>

          <p className="mb-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-600">
            Svým podpisem zákazník potvrzuje předání vozidla do opravy, souhlasí se zapsaným stavem tachometru,
            paliva a karoserie a bere na vědomí, že servis zpracovává jeho kontaktní a identifikační údaje za
            účelem plnění zakázky a zákonné evidence (čl. 6 odst. 1 písm. b) a c) GDPR).
          </p>

          {!isEditingSignature && signatureDataUrl ? (
            <div className="space-y-2">
              <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-white p-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={signatureDataUrl}
                  alt="Digitální podpis zákazníka"
                  className="max-h-32 w-auto object-contain"
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setEditingSignature(true)}
                  className="gap-1.5 text-xs"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Podepsat znovu
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setSignatureDataUrl(null);
                    setSignedAt(null);
                    setEditingSignature(true);
                  }}
                  className="gap-1.5 text-xs text-red-600 hover:bg-red-50 hover:text-red-700"
                >
                  <Eraser className="h-3.5 w-3.5" />
                  Odstranit podpis
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="overflow-hidden rounded-xl border border-dashed border-slate-300 bg-white">
                <canvas
                  ref={canvasRef}
                  width={560}
                  height={160}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  className="h-36 w-full cursor-crosshair touch-none bg-white"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-ink-tertiary">
                  Zákazník se může podepsat prstem na tabletu, mobilu nebo myší.
                </p>
                <div className="flex items-center gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={clearCanvas} className="gap-1.5 text-xs">
                    <Eraser className="h-3.5 w-3.5" />
                    Vymazat
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={applyCanvasSignature}
                    disabled={!hasDrawnStroke}
                    className="gap-1.5 bg-brand-600 text-xs text-white hover:bg-brand-700"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Potvrdit podpis
                  </Button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
