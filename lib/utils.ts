import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function pluralCs(count: number, forms: [string, string, string]): string {
  const [one, few, many] = forms
  if (count === 1) return one
  if (count >= 2 && count <= 4) return few
  return many
}

const WMI_MAP: Record<string, string> = {
  TMB: "Škoda",
  TMA: "Škoda",
  TMK: "Škoda",
  WVW: "Volkswagen",
  WV1: "Volkswagen",
  WV2: "Volkswagen",
  WAU: "Audi",
  WA1: "Audi",
  WBA: "BMW",
  WBS: "BMW",
  WBY: "BMW",
  WB1: "BMW",
  WDD: "Mercedes-Benz",
  WDB: "Mercedes-Benz",
  WDC: "Mercedes-Benz",
  WDF: "Mercedes-Benz",
  VF1: "Renault",
  VF3: "Peugeot",
  VF7: "Citroën",
  ZFA: "Fiat",
  ZAR: "Alfa Romeo",
  ZFF: "Ferrari",
  SAJ: "Jaguar",
  SAL: "Land Rover",
  SAR: "Rover",
  SCC: "Lotus",
  SCF: "Aston Martin",
  TRU: "Audi",
  TRS: "Audi",
  VSS: "SEAT",
  VNK: "Toyota (Evropa)",
  XTA: "Lada",
  YV1: "Volvo",
  YV4: "Volvo",
  SUF: "Subaru (EU)",
  JHM: "Honda",
  JN1: "Nissan",
  KNA: "Kia",
  KNM: "Kia",
  KMH: "Hyundai",
}

const YEAR_MAP: Record<string, number> = {
  A: 2010,
  B: 2011,
  C: 2012,
  D: 2013,
  E: 2014,
  F: 2015,
  G: 2016,
  H: 2017,
  J: 2018,
  K: 2019,
  L: 2020,
  M: 2021,
  N: 2022,
  P: 2023,
  R: 2024,
  S: 2025,
  T: 2026,
  V: 2027,
  "1": 2001,
  "2": 2002,
  "3": 2003,
  "4": 2004,
  "5": 2005,
  "6": 2006,
  "7": 2007,
  "8": 2008,
  "9": 2009,
}

export function decodeVinLocally(vin: string): {
  make: string
  year: string
  error?: string
} {
  if (vin.length !== 17) return { make: "", year: "", error: "VIN musí mít 17 znaků." }
  const wmi = vin.slice(0, 3).toUpperCase()
  const yearChar = vin[9].toUpperCase()
  const make = WMI_MAP[wmi] ?? ""
  const year = YEAR_MAP[yearChar] ? String(YEAR_MAP[yearChar]) : ""
  if (!make && !year) return { make: "", year: "", error: "Výrobce nebyl rozpoznán. Vyplňte ručně." }
  return { make, year }
}

export function formatPhone(phone: string | null): string {
  if (!phone) return "—";
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 9) {
    return `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`;
  }
  if (digits.length === 12 && digits.startsWith("420")) {
    return `+420 ${digits.slice(3, 6)} ${digits.slice(6, 9)} ${digits.slice(9)}`;
  }
  return phone;
}

export function formatCustomerName(
  firstName: string | null | undefined,
  lastName: string | null | undefined,
  fullNameFallback?: string | null
): string {
  const first = (firstName ?? "").trim();
  const last = (lastName ?? "").trim();

  // Máme obě pole — zobraz příjmení první
  if (first && last) return `${last} ${first}`;

  // Máme jen jedno pole
  if (last) return last;
  if (first) return first;

  // Fallback: rozděl full_name a přehoď pořadí
  const full = (fullNameFallback ?? "").trim();
  if (!full) return "Neznámý zákazník";
  const parts = full.split(/\s+/);
  if (parts.length === 1) return parts[0];
  // Poslední slovo = příjmení, zbytek = jméno
  const lastPart = parts[parts.length - 1];
  const firstPart = parts.slice(0, -1).join(" ");
  return `${lastPart} ${firstPart}`;
}
