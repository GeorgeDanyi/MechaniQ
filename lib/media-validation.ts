const MAX_LOGO_DATA_URL_LENGTH = 750_000;
const MAX_SIGNATURE_DATA_URL_LENGTH = 350_000;

const RASTER_LOGO_REGEX = /^data:image\/(png|jpeg|jpg);base64,[A-Za-z0-9+/=]+$/;
const PNG_SIGNATURE_REGEX = /^data:image\/png;base64,[A-Za-z0-9+/=]+$/;

export function isSafeRasterLogoDataUrl(value: string | null | undefined): boolean {
  const trimmed = String(value ?? "").trim();
  if (!trimmed) return false;
  if (trimmed.length > MAX_LOGO_DATA_URL_LENGTH) return false;
  return RASTER_LOGO_REGEX.test(trimmed);
}

export function sanitizeRasterLogoDataUrl(value: string | null | undefined): string | null {
  const trimmed = String(value ?? "").trim();
  if (!trimmed) return null;
  return isSafeRasterLogoDataUrl(trimmed) ? trimmed : null;
}

export function isSafeSignatureDataUrl(value: string | null | undefined): boolean {
  const trimmed = String(value ?? "").trim();
  if (!trimmed) return false;
  if (trimmed.length > MAX_SIGNATURE_DATA_URL_LENGTH) return false;
  return PNG_SIGNATURE_REGEX.test(trimmed);
}

export function sanitizeWebsiteUrl(value: string | null | undefined): string | null {
  const trimmed = String(value ?? "").trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export const ALLOWED_WORK_ORDER_PHOTO_MIMES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
]);

export const MAX_WORK_ORDER_PHOTO_BYTES = 5 * 1024 * 1024; // 5 MB
