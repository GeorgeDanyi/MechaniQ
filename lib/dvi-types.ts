import type { ApprovalStatus } from "@/lib/database.types";

export type DviSeverity = "ok" | "recommended" | "urgent";

export type DviInspectionItem = {
  id: string;
  work_order_id: string;
  category: string;
  item_name: string;
  severity: DviSeverity;
  note: string | null;
  photo_url: string | null;
  estimated_price: number | null;
  sort_order: number;
  created_at: string;
};

export const DVI_CATEGORIES = [
  "Brzdy",
  "Pneumatiky a kola",
  "Podvozek a řízení",
  "Motor a kapaliny",
  "Osvětlení a elektro",
  "Karoserie a skla",
  "Ostatní",
] as const;

export const DVI_SEVERITY_META: Record<
  DviSeverity,
  {
    label: string;
    shortLabel: string;
    badgeClass: string;
    dotClass: string;
    cardClass: string;
    sortRank: number;
  }
> = {
  urgent: {
    label: "Nutná oprava",
    shortLabel: "Nutné",
    badgeClass: "bg-red-100 text-red-700 border border-red-200",
    dotClass: "bg-red-500",
    cardClass: "border-red-200 bg-red-50/50",
    sortRank: 1,
  },
  recommended: {
    label: "Doporučujeme brzy",
    shortLabel: "Doporučeno",
    badgeClass: "bg-amber-100 text-amber-800 border border-amber-200",
    dotClass: "bg-amber-500",
    cardClass: "border-amber-200 bg-amber-50/50",
    sortRank: 2,
  },
  ok: {
    label: "V pořádku",
    shortLabel: "OK",
    badgeClass: "bg-emerald-100 text-emerald-800 border border-emerald-200",
    dotClass: "bg-emerald-500",
    cardClass: "border-emerald-200 bg-emerald-50/40",
    sortRank: 3,
  },
};

export const DEFAULT_DVI_CHECKLIST: Array<{ category: string; item_name: string }> = [
  { category: "Brzdy", item_name: "Přední brzdové destičky a kotouče" },
  { category: "Brzdy", item_name: "Zadní brzdové destičky a kotouče" },
  { category: "Pneumatiky a kola", item_name: "Hloubka dezénu, tlak a stav pneumatik" },
  { category: "Podvozek a řízení", item_name: "Čepy, silentbloky, ramena a vůle náprav" },
  { category: "Podvozek a řízení", item_name: "Tlumiče, pružiny a manžety poloos" },
  { category: "Motor a kapaliny", item_name: "Motorový olej, filtry a těsnost motoru" },
  { category: "Motor a kapaliny", item_name: "Brzdová a chladicí kapalina" },
  { category: "Motor a kapaliny", item_name: "Řemeny, kladky a výfuková soustava" },
  { category: "Osvětlení a elektro", item_name: "Autobaterie a dobíjení" },
  { category: "Osvětlení a elektro", item_name: "Přední, zadní a směrová světla" },
  { category: "Karoserie a skla", item_name: "Čelní sklo, stěrače a ostřikovače" },
  { category: "Ostatní", item_name: "Povinná výbava a platnost STK" },
];

export const APPROVAL_STATUS_META: Record<
  ApprovalStatus,
  { label: string; badgeClass: string }
> = {
  not_required: {
    label: "Nevyžádáno",
    badgeClass: "bg-slate-100 text-slate-600 border border-slate-200",
  },
  pending_approval: {
    label: "Čeká na schválení",
    badgeClass: "bg-amber-100 text-amber-800 border border-amber-200",
  },
  approved: {
    label: "Schváleno zákazníkem",
    badgeClass: "bg-emerald-100 text-emerald-800 border border-emerald-200",
  },
  rejected: {
    label: "Zamítnuto zákazníkem",
    badgeClass: "bg-rose-100 text-rose-700 border border-rose-200",
  },
};

export function getApprovalStatusMeta(raw: string | null | undefined) {
  if (raw === "pending_approval" || raw === "approved" || raw === "rejected") {
    return APPROVAL_STATUS_META[raw];
  }
  return APPROVAL_STATUS_META.not_required;
}
