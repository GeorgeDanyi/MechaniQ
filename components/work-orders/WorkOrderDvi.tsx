"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Camera,
  CheckCircle2,
  ClipboardCheck,
  ChevronDown,
  ChevronUp,
  ListChecks,
  Loader2,
  Plus,
  PlusCircle,
  Trash2,
} from "lucide-react";
import { addDviChecklistPreset, addDviItem, deleteDviItem, updateDviItem } from "@/app/actions/dvi";
import { addWorkOrderItem } from "@/app/actions/work-orders";
import { Button } from "@/components/ui/button";
import { VoiceInputButton } from "@/components/ui/voice-input-button";
import {
  DVI_CATEGORIES,
  DVI_SEVERITY_META,
  type DviInspectionItem,
  type DviSeverity,
} from "@/lib/dvi-types";
import { createSupabaseBrowserClient } from "@/lib/supabase";
import {
  ALLOWED_WORK_ORDER_PHOTO_MIMES,
  MAX_WORK_ORDER_PHOTO_BYTES,
} from "@/lib/media-validation";
import { toastError, toastSuccess } from "@/lib/toast";
import { cn } from "@/lib/utils";

type WorkOrderDviProps = {
  workOrderId: string;
  tenantUserId?: string;
  initialItems: DviInspectionItem[];
  availablePhotos?: Array<{ id: string; url: string; caption: string | null }>;
  onWorkOrderItemAdded?: (item: {
    id: string;
    item_type: "labor" | "part";
    name: string;
    quantity: number;
    unit_price: number | null;
    total_price: number | null;
  }) => void;
};

const currencyFormatter = new Intl.NumberFormat("cs-CZ", {
  style: "currency",
  currency: "CZK",
  maximumFractionDigits: 0,
});

export function WorkOrderDvi({
  workOrderId,
  tenantUserId,
  initialItems,
  availablePhotos = [],
  onWorkOrderItemAdded,
}: WorkOrderDviProps) {
  const router = useRouter();
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const [items, setItems] = useState<DviInspectionItem[]>(initialItems);
  const [isPending, startTransition] = useTransition();
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [isAddingCustom, setAddingCustom] = useState(false);
  const [customCategory, setCustomCategory] = useState<string>(DVI_CATEGORIES[0]);
  const [customName, setCustomName] = useState("");
  const [customSeverity, setCustomSeverity] = useState<DviSeverity>("recommended");
  const [customNote, setCustomNote] = useState("");
  const [customPrice, setCustomPrice] = useState("");
  const [uploadingItemId, setUploadingItemId] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const photoTargetIdRef = useRef<string | null>(null);

  const counts = useMemo(() => {
    return items.reduce(
      (acc, item) => {
        acc[item.severity] += 1;
        return acc;
      },
      { ok: 0, recommended: 0, urgent: 0 }
    );
  }, [items]);

  const handleLoadPreset = () => {
    startTransition(async () => {
      const result = await addDviChecklistPreset(workOrderId);
      if (!result.success || !result.data) {
        toastError(result.error ?? "Checklist se nepodařilo načíst.");
        return;
      }
      setItems((prev) => [...prev, ...result.data!]);
      toastSuccess("12bodová digitální prohlídka byla připravena.");
      router.refresh();
    });
  };

  const handleAddCustom = (event: React.FormEvent) => {
    event.preventDefault();
    if (!customName.trim()) {
      toastError("Zadejte název kontrolovaného bodu.");
      return;
    }

    const parsedPrice = customPrice.trim() ? Number(customPrice.trim()) : null;
    startTransition(async () => {
      const result = await addDviItem(workOrderId, {
        category: customCategory,
        item_name: customName.trim(),
        severity: customSeverity,
        note: customNote.trim() || null,
        estimated_price: parsedPrice !== null && Number.isFinite(parsedPrice) ? parsedPrice : null,
        sort_order: items.length + 1,
      });

      if (!result.success || !result.data) {
        toastError(result.error ?? "Položku prohlídky se nepodařilo uložit.");
        return;
      }

      setItems((prev) => [...prev, result.data!]);
      setCustomName("");
      setCustomNote("");
      setCustomPrice("");
      setAddingCustom(false);
      toastSuccess("Bod prohlídky byl přidán.");
      router.refresh();
    });
  };

  const handleQuickSeverity = (item: DviInspectionItem, nextSeverity: DviSeverity) => {
    if (item.severity === nextSeverity) return;
    const prevItems = items;
    setItems((prev) => prev.map((row) => (row.id === item.id ? { ...row, severity: nextSeverity } : row)));
    if (nextSeverity !== "ok") {
      setExpandedId(item.id);
    }

    startTransition(async () => {
      const result = await updateDviItem(workOrderId, item.id, { severity: nextSeverity });
      if (!result.success) {
        setItems(prevItems);
        toastError(result.error ?? "Stav bodu se nepodařilo změnit.");
      }
    });
  };

  const handleSaveDetails = (
    itemId: string,
    patch: { note?: string | null; estimated_price?: number | null; photo_url?: string | null }
  ) => {
    startTransition(async () => {
      const result = await updateDviItem(workOrderId, itemId, patch);
      if (!result.success || !result.data) {
        toastError(result.error ?? "Změnu se nepodařilo uložit.");
        return;
      }
      setItems((prev) => prev.map((row) => (row.id === itemId ? result.data! : row)));
      toastSuccess("Bod prohlídky uložen.");
    });
  };

  const handleDelete = (itemId: string) => {
    const prevItems = items;
    setItems((prev) => prev.filter((row) => row.id !== itemId));
    startTransition(async () => {
      const result = await deleteDviItem(workOrderId, itemId);
      if (!result.success) {
        setItems(prevItems);
        toastError(result.error ?? "Bod prohlídky se nepodařilo smazat.");
        return;
      }
      toastSuccess("Bod prohlídky byl odstraněn.");
    });
  };

  const handleConvertToWorkOrderItem = (item: DviInspectionItem) => {
    startTransition(async () => {
      const fd = new FormData();
      fd.set("work_order_id", workOrderId);
      fd.set("item_type", "labor");
      fd.set("name", item.note ? `${item.item_name} — ${item.note}` : item.item_name);
      fd.set("quantity", "1");
      fd.set("unit_price", String(item.estimated_price ?? 0));

      const result = await addWorkOrderItem(fd);
      if (!result.success || !result.data) {
        toastError(result.error ?? "Položku se nepodařilo přidat do zakázky.");
        return;
      }

      if (onWorkOrderItemAdded) {
        onWorkOrderItemAdded(
          result.data as {
            id: string;
            item_type: "labor" | "part";
            name: string;
            quantity: number;
            unit_price: number | null;
            total_price: number | null;
          }
        );
      }
      toastSuccess("Závada byla přidána do položek zakázky.");
      router.refresh();
    });
  };

  const triggerPhotoUploadForItem = (itemId: string) => {
    photoTargetIdRef.current = itemId;
    photoInputRef.current?.click();
  };

  const handlePhotoFileSelected = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    const targetItemId = photoTargetIdRef.current;
    event.target.value = "";
    if (!file || !targetItemId) return;

    if (!ALLOWED_WORK_ORDER_PHOTO_MIMES.has(file.type.toLowerCase())) {
      toastError("Vyberte prosím obrázek ve formátu JPG, PNG, WebP nebo HEIC.");
      return;
    }
    if (file.size > MAX_WORK_ORDER_PHOTO_BYTES) {
      toastError("Fotka je větší než limit 5 MB.");
      return;
    }

    setUploadingItemId(targetItemId);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        toastError("Pro nahrání fotky musíte být přihlášen.");
        return;
      }

      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "-");
      const folderUserId = tenantUserId || user.id;
      const storagePath = `${folderUserId}/${workOrderId}/dvi-${Date.now()}-${safeName}`;
      const { error: uploadError } = await supabase.storage
        .from("work-order-photos")
        .upload(storagePath, file, { upsert: false });

      if (uploadError) {
        toastError(`Nahrání fotky selhalo: ${uploadError.message}`);
        return;
      }

      handleSaveDetails(targetItemId, { photo_url: storagePath });
    } finally {
      setUploadingItemId(null);
    }
  };

  return (
    <div className="rounded-lg border border-slate-200 bg-white">
      <input
        ref={photoInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handlePhotoFileSelected}
      />

      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-4">
        <div className="flex items-center gap-2">
          <ClipboardCheck className="h-5 w-5 text-brand-600" />
          <div>
            <h2 className="font-semibold text-slate-900">Digitální prohlídka vozidla (DVI)</h2>
            <p className="text-xs text-ink-secondary">
              Výsledky se semaforem a fotkami se automaticky zobrazí zákazníkovi v klientském portálu.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {items.length > 0 ? (
            <div className="flex items-center gap-1.5 text-xs font-medium">
              <span className="rounded-full bg-red-100 px-2 py-0.5 text-red-700">Nutné: {counts.urgent}</span>
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-amber-800">Dop.: {counts.recommended}</span>
              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-emerald-800">OK: {counts.ok}</span>
            </div>
          ) : null}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setAddingCustom((prev) => !prev)}
            className="h-8 gap-1.5 text-xs"
          >
            <Plus className="h-3.5 w-3.5" />
            Vlastní bod
          </Button>
        </div>
      </div>

      <div className="space-y-4 p-5">
        {isAddingCustom ? (
          <form onSubmit={handleAddCustom} className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Kategorie</label>
                <select
                  value={customCategory}
                  onChange={(e) => setCustomCategory(e.target.value)}
                  className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm"
                >
                  {DVI_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-700">Kontrolovaný bod</label>
                <input
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder="např. Levý přední kulový čep"
                  className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
                  required
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Stav</label>
                <select
                  value={customSeverity}
                  onChange={(e) => setCustomSeverity(e.target.value as DviSeverity)}
                  className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm"
                >
                  <option value="ok">V pořádku (OK)</option>
                  <option value="recommended">Doporučujeme brzy</option>
                  <option value="urgent">Nutná oprava</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Orientační cena (Kč)</label>
                <input
                  type="number"
                  min="0"
                  value={customPrice}
                  onChange={(e) => setCustomPrice(e.target.value)}
                  placeholder="nepovinné"
                  className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
                />
              </div>
              <div className="flex items-end">
                <VoiceInputButton
                  onTranscript={(spoken) =>
                    setCustomNote((prev) => (prev.trim() ? `${prev.trim()} ${spoken}` : spoken))
                  }
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Poznámka pro zákazníka</label>
              <input
                value={customNote}
                onChange={(e) => setCustomNote(e.target.value)}
                placeholder="např. vůle v čepu, doporučujeme výměnu a geometrii"
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setAddingCustom(false)}>
                Zrušit
              </Button>
              <Button type="submit" size="sm" disabled={isPending} className="bg-brand-600 text-white hover:bg-brand-700">
                Přidat bod
              </Button>
            </div>
          </form>
        ) : null}

        {items.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-8 text-center">
            <ListChecks className="h-8 w-8 text-brand-600" />
            <p className="mt-2 text-sm font-semibold text-slate-900">
              Začněte digitální prohlídku jedním kliknutím
            </p>
            <p className="mt-1 max-w-md text-xs text-ink-secondary">
              Načtěte 12bodový dílenský checklist (brzdy, podvozek, kapaliny, pneu, baterie) a jen naklikejte semafor.
            </p>
            <Button
              type="button"
              onClick={handleLoadPreset}
              disabled={isPending}
              className="mt-4 gap-2 bg-brand-600 text-white hover:bg-brand-700"
            >
              {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              Načíst 12bodový checklist
            </Button>
          </div>
        ) : (
          <div className="space-y-2">
            {items.map((item) => {
              const isExpanded = expandedId === item.id;
              const sevMeta = DVI_SEVERITY_META[item.severity];
              return (
                <DviItemRow
                  key={item.id}
                  item={item}
                  sevMeta={sevMeta}
                  isExpanded={isExpanded}
                  isPending={isPending}
                  isUploadingPhoto={uploadingItemId === item.id}
                  availablePhotos={availablePhotos}
                  onToggleExpand={() => setExpandedId(isExpanded ? null : item.id)}
                  onChangeSeverity={(next) => handleQuickSeverity(item, next)}
                  onSaveDetails={(patch) => handleSaveDetails(item.id, patch)}
                  onUploadPhoto={() => triggerPhotoUploadForItem(item.id)}
                  onDelete={() => handleDelete(item.id)}
                  onConvertToWorkOrderItem={() => handleConvertToWorkOrderItem(item)}
                />
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

type DviItemRowProps = {
  item: DviInspectionItem;
  sevMeta: (typeof DVI_SEVERITY_META)[DviSeverity];
  isExpanded: boolean;
  isPending: boolean;
  isUploadingPhoto: boolean;
  availablePhotos: Array<{ id: string; url: string; caption: string | null }>;
  onToggleExpand: () => void;
  onChangeSeverity: (next: DviSeverity) => void;
  onSaveDetails: (patch: { note?: string | null; estimated_price?: number | null; photo_url?: string | null }) => void;
  onUploadPhoto: () => void;
  onDelete: () => void;
  onConvertToWorkOrderItem: () => void;
};

function DviItemRow({
  item,
  sevMeta,
  isExpanded,
  isPending,
  isUploadingPhoto,
  availablePhotos,
  onToggleExpand,
  onChangeSeverity,
  onSaveDetails,
  onUploadPhoto,
  onDelete,
  onConvertToWorkOrderItem,
}: DviItemRowProps) {
  const [noteDraft, setNoteDraft] = useState(item.note ?? "");
  const [priceDraft, setPriceDraft] = useState(
    item.estimated_price !== null && item.estimated_price !== undefined ? String(item.estimated_price) : ""
  );

  return (
    <div className={cn("rounded-xl border transition-colors", sevMeta.cardClass)}>
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
        <button
          type="button"
          onClick={onToggleExpand}
          className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
        >
          <span className={cn("h-2.5 w-2.5 shrink-0 rounded-full", sevMeta.dotClass)} aria-hidden="true" />
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-slate-900">{item.item_name}</p>
            <p className="truncate text-xs text-ink-secondary">
              {item.category}
              {item.note ? ` · ${item.note}` : ""}
              {item.estimated_price ? ` · ${currencyFormatter.format(item.estimated_price)}` : ""}
            </p>
          </div>
        </button>

        <div className="flex items-center gap-1.5">
          {(["ok", "recommended", "urgent"] as DviSeverity[]).map((sev) => {
            const active = item.severity === sev;
            const activeColors =
              sev === "ok"
                ? "bg-emerald-600 text-white border-emerald-600"
                : sev === "recommended"
                  ? "bg-amber-500 text-white border-amber-500"
                  : "bg-red-600 text-white border-red-600";
            return (
              <button
                key={sev}
                type="button"
                onClick={() => onChangeSeverity(sev)}
                disabled={isPending}
                className={cn(
                  "h-7 rounded-md border px-2 text-xs font-semibold transition",
                  active
                    ? activeColors
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                )}
              >
                {DVI_SEVERITY_META[sev].shortLabel}
              </button>
            );
          })}
          <button
            type="button"
            onClick={onToggleExpand}
            className="rounded-md p-1 text-ink-tertiary hover:bg-white/70 hover:text-slate-800"
            aria-label="Rozbalit detail bodu"
          >
            {isExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {isExpanded ? (
        <div className="space-y-3 border-t border-slate-200/70 bg-white/80 px-3.5 py-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <div className="mb-1 flex items-center justify-between">
                <label className="text-xs font-medium text-slate-700">Poznámka mechanika pro zákazníka</label>
                <VoiceInputButton
                  onTranscript={(spoken) =>
                    setNoteDraft((prev) => (prev.trim() ? `${prev.trim()} ${spoken}` : spoken))
                  }
                />
              </div>
              <input
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                placeholder="Např. zbývají 2 mm obložení, doporučujeme výměnu..."
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Orientační cena (Kč)</label>
              <input
                type="number"
                min="0"
                value={priceDraft}
                onChange={(e) => setPriceDraft(e.target.value)}
                placeholder="např. 3500"
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {item.photo_url ? (
              <div className="flex items-center gap-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={item.photo_url}
                  alt={item.item_name}
                  className="h-14 w-14 rounded-lg border border-slate-200 object-cover"
                />
                <button
                  type="button"
                  onClick={() => onSaveDetails({ photo_url: null })}
                  className="text-xs text-red-600 hover:underline"
                >
                  Odebrat fotku
                </button>
              </div>
            ) : null}

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onUploadPhoto}
              disabled={isUploadingPhoto}
              className="h-8 gap-1.5 text-xs"
            >
              {isUploadingPhoto ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Camera className="h-3.5 w-3.5" />}
              {isUploadingPhoto ? "Nahrávám..." : "Vyfotit / nahrát fotku"}
            </Button>

            {availablePhotos.length > 0 && !item.photo_url ? (
              <select
                defaultValue=""
                onChange={(e) => {
                  if (e.target.value) {
                    onSaveDetails({ photo_url: e.target.value });
                  }
                }}
                className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-700"
              >
                <option value="">Nebo vybrat z fotek zakázky...</option>
                {availablePhotos.map((p, idx) => (
                  <option key={p.id} value={p.url}>
                    {p.caption || `Fotka #${idx + 1}`}
                  </option>
                ))}
              </select>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              {item.severity !== "ok" ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={onConvertToWorkOrderItem}
                  disabled={isPending}
                  className="h-8 gap-1.5 border-brand-200 bg-brand-50/70 text-xs text-brand-700 hover:bg-brand-100/80"
                >
                  <PlusCircle className="h-3.5 w-3.5" />
                  Převést do položek zakázky
                </Button>
              ) : null}
              <button
                type="button"
                onClick={onDelete}
                disabled={isPending}
                className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs text-red-600 hover:bg-red-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Smazat bod
              </button>
            </div>

            <Button
              type="button"
              size="sm"
              disabled={isPending}
              onClick={() => {
                const parsed = priceDraft.trim() ? Number(priceDraft.trim()) : null;
                onSaveDetails({
                  note: noteDraft.trim() || null,
                  estimated_price: parsed !== null && Number.isFinite(parsed) ? parsed : null,
                });
              }}
              className="h-8 bg-brand-600 px-3 text-xs text-white hover:bg-brand-700"
            >
              Uložit poznámku
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
