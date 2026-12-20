export type WorkOrderStatus =
  | "received"
  | "diagnosis"
  | "waiting_parts"
  | "waiting_customer"
  | "in_progress"
  | "done"
  | "delivered"
  | "odlozeno"
  | "pozastaveno"
  | "zruseno";

export type WorkOrderStatusMeta = {
  status: WorkOrderStatus;
  label: string;
  timelineLabel: string;
  badgeClass: string;
  outlineBadgeClass: string;
  stripClass: string;
  sortOrder: number;
};

const LEGACY_STATUS_MAP: Record<string, WorkOrderStatus> = {
  received: "received",
  ceka_na_prijem: "received",
  diagnosis: "diagnosis",
  waiting_parts: "waiting_parts",
  ceka_na_dil: "waiting_parts",
  waiting_customer: "waiting_customer",
  in_progress: "in_progress",
  probiha: "in_progress",
  done: "done",
  dokonceno: "done",
  delivered: "delivered",
  odlozeno: "odlozeno",
  pozastaveno: "pozastaveno",
  zruseno: "zruseno",
};

const STATUS_META: Record<WorkOrderStatus, WorkOrderStatusMeta> = {
  received: {
    status: "received",
    label: "Čekající na příjem",
    timelineLabel: "Přijato",
    badgeClass: "bg-orange-100 text-orange-700",
    outlineBadgeClass: "bg-orange-50 text-orange-600 border border-orange-200",
    stripClass: "bg-orange-400",
    sortOrder: 1,
  },
  diagnosis: {
    status: "diagnosis",
    label: "Diagnostika",
    timelineLabel: "Diagnostika",
    badgeClass: "bg-blue-100 text-blue-700",
    outlineBadgeClass: "bg-blue-50 text-blue-600 border border-blue-200",
    stripClass: "bg-blue-500",
    sortOrder: 2,
  },
  waiting_parts: {
    status: "waiting_parts",
    label: "Čekající na díly",
    timelineLabel: "Čeká na díly",
    badgeClass: "bg-red-100 text-red-700",
    outlineBadgeClass: "bg-red-50 text-red-600 border border-red-200",
    stripClass: "bg-red-500",
    sortOrder: 3,
  },
  waiting_customer: {
    status: "waiting_customer",
    label: "Čekající na zákazníka",
    timelineLabel: "Čeká na zákazníka",
    badgeClass: "bg-brand-100 text-brand-700",
    outlineBadgeClass: "bg-brand-50 text-brand-700 border border-brand-200",
    stripClass: "bg-brand-500",
    sortOrder: 4,
  },
  in_progress: {
    status: "in_progress",
    label: "Probíhá",
    timelineLabel: "V opravě",
    badgeClass: "bg-blue-100 text-blue-700",
    outlineBadgeClass: "bg-blue-50 text-blue-600 border border-blue-200",
    stripClass: "bg-blue-500",
    sortOrder: 5,
  },
  done: {
    status: "done",
    label: "Hotovo",
    timelineLabel: "Dokončeno",
    badgeClass: "bg-green-100 text-green-700",
    outlineBadgeClass: "bg-green-50 text-green-600 border border-green-200",
    stripClass: "bg-green-500",
    sortOrder: 6,
  },
  delivered: {
    status: "delivered",
    label: "Vydáno",
    timelineLabel: "Vydáno",
    badgeClass: "bg-slate-100 text-slate-700",
    outlineBadgeClass: "bg-slate-50 text-ink-secondary border border-slate-200",
    stripClass: "bg-emerald-500",
    sortOrder: 7,
  },
  odlozeno: {
    status: "odlozeno",
    label: "Odloženo",
    timelineLabel: "Odloženo",
    badgeClass: "bg-yellow-100 text-yellow-800",
    outlineBadgeClass: "bg-yellow-100 text-yellow-800 border border-yellow-300",
    stripClass: "bg-yellow-400",
    sortOrder: 8,
  },
  pozastaveno: {
    status: "pozastaveno",
    label: "Pozastaveno",
    timelineLabel: "Pozastaveno",
    badgeClass: "bg-gray-200 text-gray-800",
    outlineBadgeClass: "bg-gray-200 text-gray-800 border border-gray-300",
    stripClass: "bg-gray-400",
    sortOrder: 9,
  },
  zruseno: {
    status: "zruseno",
    label: "Zrušeno",
    timelineLabel: "Zrušeno",
    badgeClass: "bg-rose-100 text-rose-700",
    outlineBadgeClass: "bg-rose-50 text-rose-700 border border-rose-200",
    stripClass: "bg-rose-400",
    sortOrder: 10,
  },
};

export function normalizeWorkOrderStatus(raw: string | null | undefined): WorkOrderStatus {
  if (!raw) return "received";
  return LEGACY_STATUS_MAP[raw] ?? "received";
}

export function getWorkOrderStatusMeta(raw: string | null | undefined): WorkOrderStatusMeta {
  const status = normalizeWorkOrderStatus(raw);
  return STATUS_META[status];
}
