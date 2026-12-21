"use client";

import { ChangeEvent, DragEvent, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { Camera, Loader2, Trash2, Upload, ZoomIn } from "lucide-react";
import Lightbox from "yet-another-react-lightbox";
import "yet-another-react-lightbox/styles.css";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  ALLOWED_WORK_ORDER_PHOTO_MIMES,
  MAX_WORK_ORDER_PHOTO_BYTES,
} from "@/lib/media-validation";
import { extractWorkOrderPhotoPath, resolveSignedPhotoUrl } from "@/lib/storage-photos";
import { createSupabaseBrowserClient } from "@/lib/supabase";
import { toastError, toastSuccess } from "@/lib/toast";

type PhotoPhase = "prijem" | "oprava" | "vydej";
type PhotoType = "before" | "during" | "after";

type WorkOrderPhoto = {
  id: string;
  url: string;
  storagePath: string;
  filename: string;
  caption: string | null;
  phase: PhotoPhase;
};

type WorkOrderPhotosProps = {
  workOrderId: string;
  tenantUserId?: string;
};

const MAX_PHOTOS = 20;

const PHASE_LABELS: Record<PhotoPhase, string> = {
  prijem: "Příjem",
  oprava: "Oprava",
  vydej: "Výdej",
};

const PHASE_TO_PHOTO_TYPE: Record<PhotoPhase, PhotoType> = {
  prijem: "before",
  oprava: "during",
  vydej: "after",
};

const PHOTO_TYPE_TO_PHASE: Record<PhotoType, PhotoPhase> = {
  before: "prijem",
  during: "oprava",
  after: "vydej",
};

function sanitizeFilename(name: string) {
  return name.replace(/[^a-zA-Z0-9._-]/g, "-");
}

function extractStoragePath(photoUrl: string) {
  const marker = "/work-order-photos/";
  const idx = photoUrl.indexOf(marker);
  if (idx < 0) return null;
  const encodedPath = photoUrl.slice(idx + marker.length).split("?")[0];
  return decodeURIComponent(encodedPath);
}

export function WorkOrderPhotos({ workOrderId, tenantUserId: propTenantUserId }: WorkOrderPhotosProps) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [photos, setPhotos] = useState<WorkOrderPhoto[]>([]);
  const [uploading, setUploading] = useState(false);
  const [activePhase, setActivePhase] = useState<PhotoPhase>("prijem");
  const [isDragOver, setIsDragOver] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [deleteCandidate, setDeleteCandidate] = useState<WorkOrderPhoto | null>(null);

  const loadPhotos = async () => {
    const { data, error } = await supabase
      .from("work_order_photos")
      .select("id, url, storage_path, filename, caption, description, phase, photo_type")
      .eq("work_order_id", workOrderId)
      .order("created_at", { ascending: true });

    if (error) {
      toastError("Nepodařilo se načíst fotky.");
      return;
    }

    const {
      data: { user: currentUser },
    } = await supabase.auth.getUser();
    const tenantUserId = propTenantUserId || currentUser?.id || "";

    const mapped = (
      await Promise.all(
        ((data ?? []) as Array<Record<string, unknown>>).map(async (item) => {
          const storagePath = String(item.storage_path ?? "") || extractStoragePath(String(item.url ?? "")) || "";
          const directUrl = item.url ? String(item.url) : "";
          const resolvedUrl = await resolveSignedPhotoUrl(supabase, storagePath || directUrl, tenantUserId);
          const rawPhase = item.phase ? String(item.phase) : "";
          const rawType = item.photo_type ? String(item.photo_type) : "";
          const phase: PhotoPhase =
            rawPhase === "prijem" || rawPhase === "oprava" || rawPhase === "vydej"
              ? rawPhase
              : rawType === "before" || rawType === "during" || rawType === "after"
                ? PHOTO_TYPE_TO_PHASE[rawType]
                : "prijem";

          return {
            id: String(item.id ?? ""),
            url: resolvedUrl,
            storagePath: storagePath || extractWorkOrderPhotoPath(directUrl) || "",
            filename: String(item.filename ?? "fotka.jpg"),
            caption: item.caption ? String(item.caption) : item.description ? String(item.description) : null,
            phase,
          };
        })
      )
    ).filter((item) => item.id && item.url);
    setPhotos(mapped);
  };

  useEffect(() => {
    loadPhotos();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workOrderId]);

  const handleUpload = async (fileList: FileList) => {
    const files = Array.from(fileList);
    if (!files.length) return;

    if (photos.length + files.length > MAX_PHOTOS) {
      toastError(`Maximální počet je ${MAX_PHOTOS} fotek na zakázku.`);
      return;
    }

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      toastError("Pro nahrání fotek musíte být přihlášen.");
      return;
    }

    setUploading(true);
    let uploadedCount = 0;
    try {
      for (const file of files) {
        if (!ALLOWED_WORK_ORDER_PHOTO_MIMES.has(file.type.toLowerCase())) {
          toastError(`Soubor ${file.name} nemá povolený formát (povoleno: JPG, PNG, WebP, HEIC).`);
          continue;
        }
        if (file.size > MAX_WORK_ORDER_PHOTO_BYTES) {
          toastError(`Soubor ${file.name} překračuje limit 5 MB.`);
          continue;
        }

        const folderUserId = propTenantUserId || user.id;
        const storagePath = `${folderUserId}/${workOrderId}/${Date.now()}-${sanitizeFilename(file.name)}`;
        const { error: uploadError } = await supabase.storage.from("work-order-photos").upload(storagePath, file, {
          upsert: false,
        });

        if (uploadError) {
          toastError(`Nahrání ${file.name} selhalo: ${uploadError.message}`);
          continue;
        }

        const { error: insertError } = await supabase.from("work_order_photos").insert({
          work_order_id: workOrderId,
          storage_path: storagePath,
          filename: file.name,
          photo_type: PHASE_TO_PHOTO_TYPE[activePhase],
          url: storagePath,
          phase: activePhase,
          caption: null,
          description: null,
        } as never);

        if (insertError) {
          await supabase.storage.from("work-order-photos").remove([storagePath]);
          toastError(`Uložení záznamu pro ${file.name} selhalo.`);
          continue;
        }
        uploadedCount += 1;
      }

      if (uploadedCount > 0) {
        await loadPhotos();
        toastSuccess(uploadedCount === 1 ? "Fotka byla nahrána." : `Nahráno fotek: ${uploadedCount}.`);
      }
    } finally {
      setUploading(false);
    }
  };

  const handleSaveCaption = async (photoId: string, value: string) => {
    const trimmed = value.trim() || null;
    const { error } = await supabase
      .from("work_order_photos")
      .update({ caption: trimmed, description: trimmed } as never)
      .eq("id", photoId)
      .eq("work_order_id", workOrderId);

    if (error) {
      toastError("Popisek fotky se nepodařilo uložit.");
      return;
    }

    setPhotos((prev) => prev.map((photo) => (photo.id === photoId ? { ...photo, caption: trimmed } : photo)));
  };

  const handleConfirmDelete = async () => {
    if (!deleteCandidate) return;
    const target = deleteCandidate;

    const { error: deleteError } = await supabase
      .from("work_order_photos")
      .delete()
      .eq("id", target.id)
      .eq("work_order_id", workOrderId);

    if (deleteError) {
      toastError("Fotku se nepodařilo smazat.");
      return;
    }

    const path = target.storagePath || extractStoragePath(target.url);
    if (path) {
      await supabase.storage.from("work-order-photos").remove([path]);
    }

    setPhotos((prev) => prev.filter((photo) => photo.id !== target.id));
    setDeleteCandidate(null);
    toastSuccess("Fotka byla smazána.");
  };

  const onFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    if (!event.target.files) return;
    handleUpload(event.target.files);
    event.target.value = "";
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragOver(false);
    if (event.dataTransfer.files?.length) {
      handleUpload(event.dataTransfer.files);
    }
  };

  const visiblePhotos = photos.filter((photo) => photo.phase === activePhase);
  const lightboxSlides = visiblePhotos.map((photo) => ({
    src: photo.url,
    alt: photo.caption ?? photo.filename,
  }));

  return (
    <article className="card p-5">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="inline-flex items-center gap-2 text-lg font-semibold text-gray-900">
          <Camera className="h-5 w-5 text-brand-600" />
          Fotodokumentace
        </h2>
        <span className="rounded-full bg-gray-100 px-2.5 py-1 text-xs font-medium text-gray-600">
          {photos.length}/{MAX_PHOTOS}
        </span>
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
        {(["prijem", "oprava", "vydej"] as PhotoPhase[]).map((phase) => {
          const isActive = activePhase === phase;
          const phaseCount = photos.filter((p) => p.phase === phase).length;
          return (
            <button
              key={phase}
              type="button"
              onClick={() => setActivePhase(phase)}
              className={
                isActive
                  ? "rounded-lg bg-brand-600 px-3 py-1.5 text-sm font-medium text-white"
                  : "rounded-lg bg-gray-100 px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-200"
              }
            >
              {PHASE_LABELS[phase]} {phaseCount > 0 ? `(${phaseCount})` : ""}
            </button>
          );
        })}
      </div>

      <div
        role="button"
        tabIndex={0}
        onClick={() => fileInputRef.current?.click()}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            fileInputRef.current?.click();
          }
        }}
        onDragOver={(event) => {
          event.preventDefault();
          setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={onDrop}
        className={`cursor-pointer rounded-xl border-2 border-dashed p-5 text-center transition-all ${
          isDragOver
            ? "border-brand-400 bg-brand-50"
            : "border-gray-200 hover:border-brand-400 hover:bg-brand-50"
        }`}
      >
        {uploading ? (
          <Loader2 className="mx-auto h-6 w-6 animate-spin text-brand-600" />
        ) : (
          <Upload className="mx-auto h-6 w-6 text-ink-tertiary" />
        )}
        <p className="mt-2 text-sm text-ink-secondary">Přetáhněte fotky nebo klikněte pro výběr</p>
        <p className="mt-1 text-xs text-ink-tertiary">Max. {MAX_PHOTOS} fotek na zakázku, 5 MB na soubor</p>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={onFileChange}
          disabled={uploading || photos.length >= MAX_PHOTOS}
        />
      </div>

      {visiblePhotos.length === 0 ? (
        <p className="py-4 text-center text-sm text-ink-tertiary">Žádné fotky pro tuto fázi</p>
      ) : (
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {visiblePhotos.map((photo, index) => (
            <div key={photo.id} className="overflow-hidden rounded-lg border border-gray-200 bg-gray-50">
              <div className="group relative aspect-square overflow-hidden bg-gray-100">
                <button
                  type="button"
                  onClick={() => setLightboxIndex(index)}
                  className="h-full w-full"
                  aria-label="Zvětšit fotku"
                >
                  <Image
                    src={photo.url}
                    alt={photo.caption ?? photo.filename}
                    fill
                    unoptimized
                    className="object-cover transition-transform group-hover:scale-105"
                  />
                </button>
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center gap-2 bg-black/35 opacity-0 transition-opacity group-hover:opacity-100">
                  <button
                    type="button"
                    onClick={() => setLightboxIndex(index)}
                    className="pointer-events-auto rounded-lg bg-white/90 p-1.5 text-gray-800 hover:bg-white"
                    aria-label="Zobrazit detail"
                  >
                    <ZoomIn className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteCandidate(photo)}
                    className="pointer-events-auto rounded-lg bg-red-600 p-1.5 text-white hover:bg-red-700"
                    aria-label="Smazat fotku"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
              <div className="p-2">
                <input
                  defaultValue={photo.caption ?? ""}
                  onBlur={(event) => handleSaveCaption(photo.id, event.target.value)}
                  placeholder="Přidat popisek..."
                  className="w-full rounded border border-gray-200 bg-white px-2 py-1 text-xs text-gray-800 focus:border-brand-500 focus:outline-none"
                />
              </div>
            </div>
          ))}
        </div>
      )}

      <Lightbox
        open={lightboxIndex !== null}
        close={() => setLightboxIndex(null)}
        index={lightboxIndex ?? 0}
        slides={lightboxSlides}
      />

      <ConfirmDialog
        isOpen={Boolean(deleteCandidate)}
        onClose={() => setDeleteCandidate(null)}
        onConfirm={handleConfirmDelete}
        title="Smazat fotku?"
        description="Tato akce je nevratná. Fotka bude odstraněna ze zakázky i z úložiště."
      />
    </article>
  );
}
