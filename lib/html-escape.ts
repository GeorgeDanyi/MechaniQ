export function escapeHtml(value: string | null | undefined): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Strips CR/LF, angle brackets, and quotes from email From display names
 * to prevent SMTP/header injection.
 */
export function sanitizeEmailDisplayName(value: string | null | undefined, fallback = "MechaniQ"): string {
  const cleaned = String(value ?? "")
    .replace(/[\r\n<>"]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
  return cleaned || fallback;
}
