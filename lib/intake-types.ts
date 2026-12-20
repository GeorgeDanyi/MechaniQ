export type DamageMarkerType = "scratch" | "dent" | "crack" | "rust" | "other";

export type DamageMarker = {
  id: string;
  x: number; // 0..100 percentage across silhouette width
  y: number; // 0..100 percentage across silhouette height
  type: DamageMarkerType;
  note: string;
};

export const DAMAGE_TYPE_LABELS: Record<DamageMarkerType, string> = {
  scratch: "Škrábanec",
  dent: "Promáčklina",
  crack: "Prasklina",
  rust: "Koroze",
  other: "Jiné",
};

export const DAMAGE_TYPE_COLORS: Record<DamageMarkerType, string> = {
  scratch: "#f59e0b",
  dent: "#ef4444",
  crack: "#0284c7",
  rust: "#b45309",
  other: "#3451D1",
};

export const FUEL_LEVEL_OPTIONS: Array<{ value: number; label: string }> = [
  { value: 0, label: "Rezerva" },
  { value: 25, label: "1/4" },
  { value: 50, label: "1/2" },
  { value: 75, label: "3/4" },
  { value: 100, label: "Plná" },
];

export function formatFuelLevel(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "-";
  const matched = FUEL_LEVEL_OPTIONS.find((opt) => opt.value === value);
  return matched ? `${matched.label} (${value} %)` : `${value} %`;
}

export function parseDamageMarkers(raw: unknown): DamageMarker[] {
  if (!Array.isArray(raw)) return [];
  const validTypes = new Set<DamageMarkerType>(["scratch", "dent", "crack", "rust", "other"]);
  return raw
    .map((entry, idx) => {
      if (!entry || typeof entry !== "object") return null;
      const row = entry as Record<string, unknown>;
      const x = Number(row.x);
      const y = Number(row.y);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
      const rawType = String(row.type ?? "scratch") as DamageMarkerType;
      return {
        id: String(row.id ?? `marker-${idx + 1}`),
        x: Math.max(0, Math.min(100, x)),
        y: Math.max(0, Math.min(100, y)),
        type: validTypes.has(rawType) ? rawType : "scratch",
        note: String(row.note ?? ""),
      };
    })
    .filter((item): item is DamageMarker => item !== null);
}
