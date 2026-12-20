const CZECH_MOD11_WEIGHTS = [6, 3, 7, 9, 10, 5, 8, 4, 2, 1];

function mod97(numericString: string): number {
  let remainder = 0;
  for (let i = 0; i < numericString.length; i += 1) {
    remainder = (remainder * 10 + Number(numericString[i])) % 97;
  }
  return remainder;
}

function isValidCzechMod11(digits: string): boolean {
  if (!digits || /^0+$/.test(digits)) return true;
  const padded = digits.padStart(10, "0");
  if (padded.length !== 10) return false;
  let sum = 0;
  for (let i = 0; i < 10; i += 1) {
    sum += Number(padded[i]) * CZECH_MOD11_WEIGHTS[i];
  }
  return sum % 11 === 0;
}

/**
 * Validates and converts a Czech bank account string (either an existing CZ IBAN or
 * `[prefix-]accountNumber/bankCode`) into a valid Czech IBAN (24 chars),
 * checking both Czech domestic modulo-11 weights and IBAN mod-97 checksum.
 */
export function toCzechIban(rawAccount: string | null | undefined): string | null {
  if (!rawAccount) return null;
  const compact = rawAccount.replace(/\s+/g, "").toUpperCase();
  if (!compact) return null;

  // Already a Czech IBAN: CZ + 2 check digits + 20 digits
  if (/^CZ\d{22}$/.test(compact)) {
    const rearranged = `${compact.slice(4)}1235${compact.slice(2, 4)}`;
    if (mod97(rearranged) !== 1) return null;
    const prefix = compact.slice(8, 14);
    const accountNumber = compact.slice(14, 24);
    if (/^0+$/.test(accountNumber)) return null;
    if (!isValidCzechMod11(prefix) || !isValidCzechMod11(accountNumber)) return null;
    return compact;
  }

  // Standard Czech domestic format: [prefix-]account/bankCode
  const match = compact.match(/^(?:(\d{1,6})-)?(\d{1,10})\/(\d{4})$/);
  if (!match) return null;

  const prefixRaw = match[1] ?? "";
  const accountRaw = match[2];
  const bankCode = match[3];

  if (/^0+$/.test(accountRaw)) return null;
  if (!isValidCzechMod11(prefixRaw) || !isValidCzechMod11(accountRaw)) return null;

  const prefix = prefixRaw.padStart(6, "0");
  const accountNumber = accountRaw.padStart(10, "0");
  const bban = `${bankCode}${prefix}${accountNumber}`;
  // "CZ00" -> C=12, Z=35, 00
  const checkValue = 98 - mod97(`${bban}123500`);
  const checkDigits = String(checkValue).padStart(2, "0");

  return `CZ${checkDigits}${bban}`;
}

export function formatIbanReadable(iban: string | null | undefined): string {
  if (!iban) return "";
  return iban.replace(/\s+/g, "").replace(/(.{4})/g, "$1 ").trim();
}

/**
 * Single source of truth for Czech Variable Symbol across PDF, QR SPAYD, ISDOC, CSV, and UI.
 * Uses the last 10 numeric digits of the invoice number (e.g., FAK-202612-0042 -> 2026120042).
 */
export function formatInvoiceVariableSymbol(invoiceNumber: string | null | undefined): string {
  const digits = String(invoiceNumber ?? "").replace(/\D/g, "");
  return digits.slice(-10) || "0";
}

function sanitizeSpaydText(value: string | null | undefined, maxLen: number): string {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[*]/g, " ")
    .replace(/[^\x20-\x7E]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

function formatSpaydDate(isoDate: string | null | undefined): string | null {
  const match = String(isoDate ?? "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  return `${match[1]}${match[2]}${match[3]}`;
}

export function buildCzechSpaydString(params: {
  iban: string;
  amount: number;
  variableSymbol: string;
  dueDate?: string | null;
  recipientName?: string | null;
  message?: string | null;
}): string {
  const parts: string[] = [
    "SPD*1.0",
    `ACC:${params.iban}`,
    `AM:${params.amount.toFixed(2)}`,
    "CC:CZK",
  ];

  const dt = formatSpaydDate(params.dueDate);
  if (dt) parts.push(`DT:${dt}`);

  const vs = params.variableSymbol.replace(/\D/g, "").slice(-10);
  if (vs && vs !== "0") parts.push(`X-VS:${vs}`);

  const rn = sanitizeSpaydText(params.recipientName, 35);
  if (rn) parts.push(`RN:${rn}`);

  const msg = sanitizeSpaydText(params.message, 60);
  if (msg) parts.push(`MSG:${msg}`);

  return parts.join("*");
}
