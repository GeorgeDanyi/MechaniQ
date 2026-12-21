import { createRouteHandlerClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import type { Database } from "@/lib/database.types";
import { assertSameOrigin, checkRateLimit } from "@/lib/rate-limit";
import { assertWorkshopWriteAccess } from "@/lib/workshop-access";

export type ParsedDeliveryNoteItem = {
  sku: string;
  name: string;
  quantity: number;
  unit: string;
  purchase_price: number;
  sale_price: number;
};

const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

function roundCzk(value: number): number {
  return Math.max(0, Math.round(value));
}

function normalizeUnit(raw: string | null | undefined): string {
  const lower = (raw ?? "ks").trim().toLowerCase();
  if (["l", "ltr", "litr", "litrů", "litru"].includes(lower)) return "l";
  if (["sada", "set", "kpl", "sady"].includes(lower)) return "sada";
  if (["m", "bm"].includes(lower)) return "m";
  if (["bal", "balení", "baleni"].includes(lower)) return "bal";
  return "ks";
}

function parseNumberCs(raw: string): number {
  let cleaned = raw
    .replace(/\u00A0/g, "")
    .replace(/\s+/g, "")
    .replace(/Kč|CZK|,-/gi, "");
  // Handle Czech/EU thousand dots when comma is decimal separator (e.g. "1.250,50" -> "1250.50")
  if (cleaned.includes(",") && cleaned.includes(".")) {
    cleaned = cleaned.replace(/\./g, "").replace(",", ".");
  } else if (cleaned.includes(",")) {
    cleaned = cleaned.replace(",", ".");
  } else if (/^\d{1,3}(\.\d{3})+$/.test(cleaned)) {
    cleaned = cleaned.replace(/\./g, "");
  }
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : 0;
}

function parseDeterministicCzechText(
  rawText: string,
  marginPct: number
): { supplier: string; items: ParsedDeliveryNoteItem[] } {
  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length >= 4);

  let supplier = "";
  const lowerAll = rawText.toLowerCase();
  if (lowerAll.includes("auto kelly") || lowerAll.includes("lkq")) supplier = "LKQ / Auto Kelly";
  else if (lowerAll.includes("inter cars")) supplier = "Inter Cars";
  else if (lowerAll.includes("elit")) supplier = "ELIT";
  else if (lowerAll.includes("sag") || lowerAll.includes("apm")) supplier = "SAG / APM";

  const items: ParsedDeliveryNoteItem[] = [];
  const multiplier = 1 + Math.max(0, marginPct) / 100;

  for (const line of lines) {
    // Support TSV / semicolon CSV lines: SKU;Název;Množství;Jednotka;Cena
    const delimParts = line.includes("\t")
      ? line.split("\t").map((p) => p.trim())
      : line.includes(";")
        ? line.split(";").map((p) => p.trim())
        : null;

    if (delimParts && delimParts.length >= 3) {
      if (/^(kód|kod|sku|název|nazev|položka|item)/i.test(delimParts[0])) continue;
      if (delimParts.length >= 5) {
        const sku = delimParts[0].slice(0, 40);
        const name = delimParts[1];
        const qty = parseNumberCs(delimParts[2]) || 1;
        const unit = normalizeUnit(delimParts[3]);
        const purchase = parseNumberCs(delimParts[4]);
        if (name && purchase > 0) {
          items.push({
            sku,
            name,
            quantity: qty,
            unit,
            purchase_price: roundCzk(purchase),
            sale_price: roundCzk(purchase * multiplier),
          });
          continue;
        }
      } else {
        const name = delimParts[0];
        const qty = parseNumberCs(delimParts[1]) || 1;
        const purchase = parseNumberCs(delimParts[2]);
        if (name && purchase > 0) {
          items.push({
            sku: "",
            name,
            quantity: qty,
            unit: "ks",
            purchase_price: roundCzk(purchase),
            sale_price: roundCzk(purchase * multiplier),
          });
          continue;
        }
      }
    }

    // Regex fallback for Czech delivery note lines:
    // e.g. "BO 0451103314  Olejový filtr Bosch   2 ks   189,00 Kč"
    // or   "BO 0451103314  Olejový filtr Bosch   2 ks   189,00   378,00 Kč" (unit price first, total second)
    const match = line.match(
      /^(?:([A-Z0-9._/-]{3,24})\s+)?(.+?)\s+(\d+(?:[.,]\d+)?)\s*(ks|l|sada|set|bal|m)\b\s+(.+)$/i
    );
    if (match) {
      const sku = (match[1] ?? "").trim();
      const name = (match[2] ?? "").trim();
      const quantity = parseNumberCs(match[3]) || 1;
      const unit = normalizeUnit(match[4]);
      const priceChunk = match[5] ?? "";
      const priceMatches = priceChunk.match(/\d[\d\s.]*(?:[.,]\d{1,2})?/g) ?? [];
      const firstPrice = priceMatches[0] ? parseNumberCs(priceMatches[0]) : 0;
      const purchase = firstPrice;
      if (name.length >= 2 && purchase > 0) {
        items.push({
          sku,
          name,
          quantity,
          unit,
          purchase_price: roundCzk(purchase),
          sale_price: roundCzk(purchase * multiplier),
        });
      }
    }
  }

  return { supplier, items };
}

async function parseWithGemini(params: {
  apiKey: string;
  rawText?: string;
  fileBase64?: string;
  mimeType?: string;
  marginPct: number;
}): Promise<{ supplier: string; items: ParsedDeliveryNoteItem[] }> {
  const prompt = [
    "Jsi účetní a skladový extraktor pro české autoservisy (dodací listy / faktury Auto Kelly, LKQ, Inter Cars, Elit, SAG).",
    "Vytěž ze vstupního dokumentu dodavatele a seznam dílů/kapalin.",
    "Vrať POUZE čistý validní JSON objekt přesně v tomto tvaru bez markdown bloků:",
    '{"supplier":"název dodavatele nebo prázdný string","items":[{"sku":"kód dílu nebo prázdný string","name":"přesný název dílu","quantity":1,"unit":"ks|l|sada|bal|m","purchase_price":123}]}',
    "purchase_price je jednotková nákupní cena bez DPH v CZK jako číslo.",
    "Ignoruj dopravné, slevy, DPH souhrny a patičky.",
  ].join("\n");

  const parts: Array<Record<string, unknown>> = [{ text: prompt }];
  if (params.rawText?.trim()) {
    parts.push({ text: `TEXT DOKUMENTU:\n${params.rawText.slice(0, 20000)}` });
  }
  if (params.fileBase64 && params.mimeType) {
    parts.push({
      inline_data: {
        mime_type: params.mimeType,
        data: params.fileBase64,
      },
    });
  }

  const response = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": params.apiKey,
      },
      body: JSON.stringify({
        contents: [{ role: "user", parts }],
        generationConfig: {
          responseMimeType: "application/json",
          temperature: 0.1,
        },
      }),
    }
  );

  if (!response.ok) {
    throw new Error(`Gemini API vrátilo HTTP ${response.status}.`);
  }

  const payload = (await response.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const jsonText = payload.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
  const parsed = JSON.parse(jsonText) as {
    supplier?: string;
    items?: Array<{
      sku?: string;
      name?: string;
      quantity?: number;
      unit?: string;
      purchase_price?: number;
    }>;
  };

  const multiplier = 1 + Math.max(0, params.marginPct) / 100;
  const items: ParsedDeliveryNoteItem[] = (parsed.items ?? [])
    .map((item) => {
      const purchase = roundCzk(Number(item.purchase_price ?? 0));
      return {
        sku: String(item.sku ?? "").trim().slice(0, 50),
        name: String(item.name ?? "").trim(),
        quantity: Math.max(0.1, Number(item.quantity ?? 1) || 1),
        unit: normalizeUnit(item.unit),
        purchase_price: purchase,
        sale_price: roundCzk(purchase * multiplier),
      };
    })
    .filter((item) => item.name.length > 0);

  return {
    supplier: String(parsed.supplier ?? "").trim(),
    items,
  };
}

export async function POST(request: Request) {
  const originCheck = assertSameOrigin(request);
  if (!originCheck.ok) {
    return NextResponse.json({ error: originCheck.error }, { status: 403 });
  }

  const supabase = createRouteHandlerClient<Database>({ cookies });
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: "Uživatel není přihlášen." }, { status: 401 });
  }

  const writeCheck = await assertWorkshopWriteAccess(supabase, user.id);
  if (!writeCheck.allowed) {
    return NextResponse.json({ error: writeCheck.error }, { status: 403 });
  }

  const rl = checkRateLimit(`parse-delivery-note:${writeCheck.access.tenantUserId}`, 20, 10 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Překročen limit zpracování dodacích listů. Zkuste to za několik minut." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  const formData = await request.formData();
  const file = formData.get("file");
  const rawText = String(formData.get("rawText") ?? "").trim();
  const marginPct = Math.max(0, Math.min(300, Number(formData.get("marginPct") ?? 30) || 30));

  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  const hasFile = file instanceof File && file.size > 0;

  if (!hasFile && !rawText) {
    return NextResponse.json(
      { error: "Nahrajte PDF/obrázek dodacího listu nebo vložte text položek." },
      { status: 400 }
    );
  }

  if (hasFile) {
    if (file.size > MAX_FILE_BYTES) {
      return NextResponse.json({ error: "Soubor je příliš velký (maximum je 10 MB)." }, { status: 400 });
    }
    const lowerName = file.name.toLowerCase();
    const isTextOrCsv =
      file.type === "text/plain" ||
      file.type === "text/csv" ||
      file.type === "application/csv" ||
      file.type === "application/vnd.ms-excel" ||
      lowerName.endsWith(".csv") ||
      lowerName.endsWith(".txt");
    const allowedMime =
      file.type === "application/pdf" ||
      file.type.startsWith("image/") ||
      isTextOrCsv;
    if (!allowedMime) {
      return NextResponse.json(
        { error: "Podporované formáty jsou PDF, JPG/PNG obrázek, CSV nebo TXT." },
        { status: 400 }
      );
    }

    if (isTextOrCsv) {
      const textContent = await file.text();
      const parsed = parseDeterministicCzechText(textContent, marginPct);
      return NextResponse.json({
        success: true,
        engine: "parser",
        supplier: parsed.supplier,
        items: parsed.items,
      });
    }

    if (!geminiKey) {
      return NextResponse.json(
        {
          error:
            "Pro automatické čtení PDF a fotografií nastavte proměnnou GEMINI_API_KEY na serveru. Do té doby můžete vložit zkopírovaný text nebo CSV/TSV řádky dodacího listu přímo do textového pole.",
          code: "AI_NOT_CONFIGURED",
        },
        { status: 503 }
      );
    }

    try {
      const arrayBuffer = await file.arrayBuffer();
      const fileBase64 = Buffer.from(arrayBuffer).toString("base64");
      const parsed = await parseWithGemini({
        apiKey: geminiKey,
        fileBase64,
        mimeType: file.type,
        rawText: rawText || undefined,
        marginPct,
      });
      return NextResponse.json({
        success: true,
        engine: "gemini",
        supplier: parsed.supplier,
        items: parsed.items,
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "AI vytěžení dokumentu selhalo.";
      return NextResponse.json({ error: message }, { status: 500 });
    }
  }

  // Raw text path: try deterministic first; if empty and Gemini configured, use Gemini
  const deterministic = parseDeterministicCzechText(rawText, marginPct);
  if (deterministic.items.length > 0 || !geminiKey) {
    return NextResponse.json({
      success: true,
      engine: "parser",
      supplier: deterministic.supplier,
      items: deterministic.items,
    });
  }

  try {
    const parsed = await parseWithGemini({
      apiKey: geminiKey,
      rawText,
      marginPct,
    });
    return NextResponse.json({
      success: true,
      engine: "gemini",
      supplier: parsed.supplier,
      items: parsed.items,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Zpracování textu selhalo.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
