const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/;
const LOCAL_PREFIXES = ["420", "421"];

export function isValidEmail(value: string | null | undefined): boolean {
  const trimmed = (value ?? "").trim();
  if (!trimmed) return true;
  return EMAIL_PATTERN.test(trimmed);
}

export function normalizePhone(value: string | null | undefined): string | null {
  const cleaned = (value ?? "").replace(/[\s\-.()]/g, "");
  if (!cleaned) return null;

  const withPlus = cleaned.startsWith("00") ? `+${cleaned.slice(2)}` : cleaned;
  if (!/^\+?\d+$/.test(withPlus)) return null;

  if (!withPlus.startsWith("+")) {
    return withPlus.length === 9 ? formatLocalPhone("420", withPlus) : null;
  }

  const digits = withPlus.slice(1);
  const localPrefix = LOCAL_PREFIXES.find((prefix) => digits.startsWith(prefix));
  if (localPrefix) {
    const national = digits.slice(localPrefix.length);
    return national.length === 9 ? formatLocalPhone(localPrefix, national) : null;
  }

  return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : null;
}

function formatLocalPhone(prefix: string, national: string) {
  return `+${prefix} ${national.slice(0, 3)} ${national.slice(3, 6)} ${national.slice(6)}`;
}
