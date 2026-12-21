export const WORK_ORDER_PHOTOS_BUCKET = "work-order-photos";
const DEFAULT_SIGNED_URL_TTL_SECONDS = 60 * 60; // 1 hour

/**
 * Extracts and normalizes the bucket-relative object path from either a raw storage path
 * (`{userId}/{orderId}/file.jpg`) or a Supabase Storage public/signed URL.
 * Rejects path traversal segments (`..`) and leading/duplicate slashes.
 */
export function extractWorkOrderPhotoPath(value: string | null | undefined): string | null {
  const raw = String(value ?? "").trim();
  if (!raw) return null;

  let candidate: string;
  if (!/^https?:\/\//i.test(raw)) {
    candidate = raw;
  } else {
    const marker = `/${WORK_ORDER_PHOTOS_BUCKET}/`;
    const idx = raw.indexOf(marker);
    if (idx < 0) return null;
    const encodedPath = raw.slice(idx + marker.length).split("?")[0];
    if (!encodedPath) return null;
    try {
      candidate = decodeURIComponent(encodedPath);
    } catch {
      return null;
    }
  }

  const normalized = candidate.replace(/\\/g, "/").replace(/^\/+/, "");
  if (!normalized) return null;
  const segments = normalized.split("/");
  if (segments.some((seg) => !seg || seg === "." || seg === "..")) {
    return null;
  }
  return normalized;
}

export function isTenantOwnedPhotoPath(
  pathOrUrl: string | null | undefined,
  expectedTenantUserId: string
): boolean {
  if (!expectedTenantUserId) return false;
  const objectPath = extractWorkOrderPhotoPath(pathOrUrl);
  if (!objectPath) return false;
  return objectPath.startsWith(`${expectedTenantUserId}/`);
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
 * Resolves a signed URL for a tenant-owned photo path inside the private bucket.
 * Strictly requires `expectedTenantUserId` so service-role callers can NEVER mint
 * signed URLs for another tenant's objects or external tracking URLs.
 */
export async function resolveSignedPhotoUrl(
  client: StorageClientLike,
  storagePathOrUrl: string | null | undefined,
  expectedTenantUserId: string,
  expiresInSeconds = DEFAULT_SIGNED_URL_TTL_SECONDS
): Promise<string> {
  if (!expectedTenantUserId) return "";
  const objectPath = extractWorkOrderPhotoPath(storagePathOrUrl);
  if (!objectPath) return "";

  if (!objectPath.startsWith(`${expectedTenantUserId}/`)) {
    return "";
  }

  const { data, error } = await client.storage
    .from(WORK_ORDER_PHOTOS_BUCKET)
    .createSignedUrl(objectPath, expiresInSeconds);

  if (!error && data?.signedUrl) {
    return data.signedUrl;
  }

  return "";
}
