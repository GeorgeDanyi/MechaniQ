export const WORK_ORDER_PHOTOS_BUCKET = "work-order-photos";
const DEFAULT_SIGNED_URL_TTL_SECONDS = 60 * 60; // 1 hour

/**
 * Extracts the bucket-relative object path from either a raw storage path
 * (`{userId}/{orderId}/file.jpg`) or a Supabase Storage public/signed URL.
 */
export function extractWorkOrderPhotoPath(value: string | null | undefined): string | null {
  const raw = String(value ?? "").trim();
  if (!raw) return null;

  if (!/^https?:\/\//i.test(raw)) {
    return raw.replace(/^\/+/, "");
  }

  const marker = `/${WORK_ORDER_PHOTOS_BUCKET}/`;
  const idx = raw.indexOf(marker);
  if (idx < 0) return null;
  const encodedPath = raw.slice(idx + marker.length).split("?")[0];
  if (!encodedPath) return null;

  try {
    return decodeURIComponent(encodedPath);
  } catch {
    return encodedPath;
  }
}

type StorageClientLike = {
  storage: {
    from: (bucket: string) => {
      createSignedUrl: (
        path: string,
        expiresIn: number
      ) => Promise<{ data: { signedUrl: string } | null; error: unknown }>;
    };
  };
};

/**
 * Resolves a signed URL for a photo path or stored URL.
 * Works identically on both private and public Supabase buckets.
 */
export async function resolveSignedPhotoUrl(
  client: StorageClientLike,
  storagePathOrUrl: string | null | undefined,
  expiresInSeconds = DEFAULT_SIGNED_URL_TTL_SECONDS
): Promise<string> {
  const raw = String(storagePathOrUrl ?? "").trim();
  if (!raw) return "";

  const objectPath = extractWorkOrderPhotoPath(raw);
  if (!objectPath) {
    return /^https?:\/\//i.test(raw) ? raw : "";
  }

  const { data, error } = await client.storage
    .from(WORK_ORDER_PHOTOS_BUCKET)
    .createSignedUrl(objectPath, expiresInSeconds);

  if (!error && data?.signedUrl) {
    return data.signedUrl;
  }

  // Fallback for legacy external URLs if signing failed
  return /^https?:\/\//i.test(raw) ? raw : "";
}
