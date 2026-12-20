import { decodeVinLocally } from "@/lib/utils";

export type RsvVehicleData = {
  vin: string | null;
  orv_number: string | null;
  make: string | null;
  model: string | null;
  year: number | null;
  fuel_type: string | null;
  engine_volume: number | null;
  engine_power_kw: number | null;
  color: string | null;
  stk_due_date: string | null;
  source: "rsv" | "local_vin";
};

export type RsvLookupResult =
  | {
      success: true;
      data: RsvVehicleData;
      warning?: string;
    }
  | {
      success: false;
      error: string;
      missingApiKey?: boolean;
      fallback?: RsvVehicleData;
    };

function pickString(obj: Record<string, unknown>, keys: string[]): string | null {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === "string" && val.trim()) {
      return val.trim();
    }
    if (typeof val === "number" && Number.isFinite(val)) {
      return String(val);
    }
  }
  return null;
}

function parseFirstInt(raw: string | null): number | null {
  if (!raw) return null;
  const match = raw.replace(/\s+/g, "").match(/\d+/);
  if (!match) return null;
  const parsed = Number(match[0]);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function parseIsoDate(raw: string | null): string | null {
  if (!raw) return null;
  // Handle ISO strings like "2027-05-14T00:00:00" or "2027-05-14"
  const isoMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  }
  // Handle Czech format "14.05.2027"
  const czMatch = raw.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})/);
  if (czMatch) {
    return `${czMatch[3]}-${czMatch[2].padStart(2, "0")}-${czMatch[1].padStart(2, "0")}`;
  }
  return null;
}

function normalizeFuelLabel(raw: string | null): string | null {
  if (!raw) return null;
  const upper = raw.toUpperCase();
  if (upper.includes("NM") || upper.includes("NAFTA") || upper.includes("DIESEL")) return "Nafta";
  if (upper.includes("EL") && (upper.includes("BA") || upper.includes("BENZ") || upper.includes("HYB"))) return "Hybrid (benzín)";
  if (upper.includes("EL") && upper.includes("NM")) return "Hybrid (nafta)";
  if (upper.includes("ELEKTRO") || upper === "EL") return "Elektro";
  if (upper.includes("LPG")) return "Benzín + LPG";
  if (upper.includes("CNG")) return "CNG";
  if (upper.includes("BA") || upper.includes("BENZ")) return "Benzín";
  return raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase();
}

function normalizeMake(raw: string | null): string | null {
  if (!raw) return null;
  const upper = raw.toUpperCase();
  const known: Record<string, string> = {
    SKODA: "Škoda",
    "ŠKODA": "Škoda",
    VW: "Volkswagen",
    VOLKSWAGEN: "Volkswagen",
    BMW: "BMW",
    AUDI: "Audi",
    "MERCEDES-BENZ": "Mercedes-Benz",
    MERCEDES: "Mercedes-Benz",
    HYUNDAI: "Hyundai",
    KIA: "Kia",
    TOYOTA: "Toyota",
    FORD: "Ford",
    OPEL: "Opel",
    PEUGEOT: "Peugeot",
    RENAULT: "Renault",
    CITROEN: "Citroën",
    "CITROËN": "Citroën",
    DACIA: "Dacia",
    SEAT: "SEAT",
    VOLVO: "Volvo",
    MAZDA: "Mazda",
    HONDA: "Honda",
    NISSAN: "Nissan",
    FIAT: "Fiat",
    SUZUKI: "Suzuki",
  };
  if (known[upper]) return known[upper];
  return raw
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function normalizeColor(raw: string | null): string | null {
  if (!raw) return null;
  return raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase();
}

export async function lookupVehicleInRsv(params: {
  vin?: string | null;
  orv?: string | null;
  tp?: string | null;
}): Promise<RsvLookupResult> {
  const vin = (params.vin ?? "").trim().toUpperCase().replace(/[^A-HJ-NPR-Z0-9]/g, "");
  const orv = (params.orv ?? "").trim().toUpperCase().replace(/\s+/g, "");
  const tp = (params.tp ?? "").trim().toUpperCase().replace(/\s+/g, "");

  if (!vin && !orv && !tp) {
    return { success: false, error: "Zadejte VIN (17 znaků) nebo číslo ORV z malého technického průkazu." };
  }

  if (vin && vin.length !== 17 && !orv && !tp) {
    return { success: false, error: "VIN musí mít přesně 17 znaků." };
  }

  const localFallback: RsvVehicleData | undefined =
    vin.length === 17
      ? (() => {
          const decoded = decodeVinLocally(vin);
          if (!decoded.make && !decoded.year) return undefined;
          return {
            vin,
            orv_number: orv || null,
            make: decoded.make || null,
            model: null,
            year: decoded.year ? Number(decoded.year) || null : null,
            fuel_type: null,
            engine_volume: null,
            engine_power_kw: null,
            color: null,
            stk_due_date: null,
            source: "local_vin",
          };
        })()
      : undefined;

  const apiKey = process.env.DATAOVOZIDLECH_API_KEY?.trim();
  if (!apiKey) {
    return {
      success: false,
      missingApiKey: true,
      error:
        "Chybí API klíč DATAOVOZIDLECH_API_KEY pro Registr silničních vozidel (registrace zdarma na dataovozidlech.cz/registraceapi).",
      fallback: localFallback,
    };
  }

  const query = new URLSearchParams();
  if (vin.length === 17) query.set("vin", vin);
  if (orv) query.set("orv", orv);
  if (tp) query.set("tp", tp);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);

  try {
    const response = await fetch(
      `https://api.dataovozidlech.cz/api/vehicletechnicaldata/v2?${query.toString()}`,
      {
        method: "GET",
        headers: {
          api_key: apiKey,
          Accept: "application/json",
        },
        cache: "no-store",
        signal: controller.signal,
      }
    );

    if (response.status === 401 || response.status === 403) {
      return {
        success: false,
        error: "API klíč DATAOVOZIDLECH_API_KEY byl odmítnut Registrem silničních vozidel.",
        fallback: localFallback,
      };
    }

    if (response.status === 429) {
      return {
        success: false,
        error: "Překročen limit dotazů státního API (27 dotazů za minutu). Zkuste to za chvíli.",
        fallback: localFallback,
      };
    }

    if (response.status === 404) {
      return {
        success: false,
        error: "Vozidlo nebylo v Registru silničních vozidel ČR nalezeno.",
        fallback: localFallback,
      };
    }

    if (!response.ok) {
      return {
        success: false,
        error: `Registr silničních vozidel vrátil chybu (HTTP ${response.status}).`,
        fallback: localFallback,
      };
    }

    const rawJson = (await response.json()) as Record<string, unknown>;
    const payload =
      rawJson.Data && typeof rawJson.Data === "object"
        ? (rawJson.Data as Record<string, unknown>)
        : rawJson.data && typeof rawJson.data === "object"
          ? (rawJson.data as Record<string, unknown>)
          : rawJson;

    const statusNum = typeof rawJson.Status === "number" ? rawJson.Status : null;
    if (statusNum !== null && statusNum !== 1) {
      return {
        success: false,
        error: "Vozidlo nebylo v Registru silničních vozidel nalezeno.",
        fallback: localFallback,
      };
    }

    const firstReg = pickString(payload, [
      "DatumPrvniRegistrace",
      "DatumPrvniRegistraceVCr",
      "datumPrvniRegistrace",
    ]);
    const firstRegIso = parseIsoDate(firstReg);
    const parsedYear = firstRegIso ? Number(firstRegIso.slice(0, 4)) : null;

    const make = normalizeMake(pickString(payload, ["TovarniZnacka", "tovarniZnacka", "Znacka"]));
    const model =
      pickString(payload, ["ObchodniOznaceni", "obchodniOznaceni", "Typ", "typ"]) ??
      null;
    const fuelType = normalizeFuelLabel(pickString(payload, ["Palivo", "palivo"]));
    const engineVolume = parseFirstInt(
      pickString(payload, ["MotorZdvihObjem", "motorZdvihObjem", "ZdvihObjem"])
    );
    const enginePowerKw = parseFirstInt(
      pickString(payload, ["MotorMaxVykon", "motorMaxVykon", "MaxVykon"])
    );
    const color = normalizeColor(
      pickString(payload, ["VozidloKaroserieBarva", "vozidloKaroserieBarva", "Barva"])
    );
    const stkDueDate = parseIsoDate(
      pickString(payload, [
        "PravidelnaTechnickaProhlidkaDo",
        "pravidelnaTechnickaProhlidkaDo",
        "TechnickaProhlidkaDo",
      ])
    );
    const resolvedVin =
      pickString(payload, ["VIN", "vin"]) ?? (vin.length === 17 ? vin : null);
    const resolvedOrv =
      pickString(payload, ["CisloOrv", "cisloOrv", "Orv"]) ?? (orv || null);

    if (!make && !model && !stkDueDate && !fuelType && !engineVolume) {
      return {
        success: false,
        error: "Registr vrátil prázdná technická data pro zadaný identifikátor.",
        fallback: localFallback,
      };
    }

    return {
      success: true,
      data: {
        vin: resolvedVin,
        orv_number: resolvedOrv,
        make,
        model,
        year: parsedYear && Number.isFinite(parsedYear) ? parsedYear : localFallback?.year ?? null,
        fuel_type: fuelType,
        engine_volume: engineVolume,
        engine_power_kw: enginePowerKw,
        color,
        stk_due_date: stkDueDate,
        source: "rsv",
      },
    };
  } catch (error) {
    const isAbort = error instanceof Error && error.name === "AbortError";
    return {
      success: false,
      error: isAbort
        ? "Dotaz do Registru silničních vozidel vypršel. Zkuste to znovu."
        : "Nepodařilo se spojit s Registrem silničních vozidel.",
      fallback: localFallback,
    };
  } finally {
    clearTimeout(timeout);
  }
}
