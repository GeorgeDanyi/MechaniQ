import { NextResponse } from "next/server";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";

export const runtime = "nodejs";

type ApprovePayload = {
  decision?: "approved" | "rejected";
  approvedItemIds?: string[];
  note?: string;
};

const LOCKED_WORK_ORDER_STATUSES = new Set(["done", "delivered", "zruseno"]);

export async function POST(
  request: Request,
  { params }: { params: { token: string } }
) {
  const token = String(params.token ?? "").trim();
  if (!/^[a-f0-9]{16,64}$/i.test(token)) {
    return NextResponse.json({ success: false, error: "Neplatný odkaz zakázky." }, { status: 400 });
  }

  const rl = checkRateLimit(`portal-approve:${token}:${getClientIp(request)}`, 10, 10 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { success: false, error: "Příliš mnoho pokusů. Zkuste to prosím za chvíli." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  let body: ApprovePayload;
  try {
    body = (await request.json()) as ApprovePayload;
  } catch {
    return NextResponse.json({ success: false, error: "Neplatný formát požadavku." }, { status: 400 });
  }

  const decision = body.decision;
  if (decision !== "approved" && decision !== "rejected") {
    return NextResponse.json({ success: false, error: "Neplatné rozhodnutí." }, { status: 400 });
  }

  const customerNote = typeof body.note === "string" ? body.note.trim().slice(0, 1000) : "";

  const admin = createSupabaseAdminClient();
  const { data: orderData, error: orderError } = await admin
    .from("work_orders")
    .select("id, user_id, status, approval_status, public_token_expires_at, order_number")
    .eq("public_token", token)
    .maybeSingle();

  if (orderError || !orderData) {
    return NextResponse.json({ success: false, error: "Zakázka nebyla nalezena." }, { status: 404 });
  }

  const order = orderData as unknown as {
    id: string;
    user_id: string;
    status: string;
    approval_status: string | null;
    public_token_expires_at: string | null;
    order_number: string | null;
  };

  if (order.public_token_expires_at && new Date(order.public_token_expires_at).getTime() < Date.now()) {
    return NextResponse.json(
      { success: false, error: "Platnost tohoto odkazu již vypršela. Kontaktujte prosím servis." },
      { status: 410 }
    );
  }

  if (LOCKED_WORK_ORDER_STATUSES.has(order.status)) {
    return NextResponse.json(
      { success: false, error: "Zakázka je již uzavřena a nelze k ní odesílat schválení." },
      { status: 409 }
    );
  }

  // Only allow submitting a decision when the workshop has actively requested approval
  if (order.approval_status !== "pending_approval") {
    return NextResponse.json(
      {
        success: false,
        error:
          order.approval_status === "approved" || order.approval_status === "rejected"
            ? "Rozhodnutí k této zakázce již bylo odesláno."
            : "Tato zakázka momentálně nečeká na schválení zákazníkem.",
      },
      { status: 409 }
    );
  }

  const [{ data: orderItems }, { data: settingsData }] = await Promise.all([
    admin
      .from("work_order_items")
      .select("id, name, total_price")
      .eq("work_order_id", order.id),
    admin
      .from("business_settings")
      .select("is_vat_payer")
      .eq("user_id", order.user_id)
      .maybeSingle(),
  ]);

  const isVatPayer = Boolean((settingsData as { is_vat_payer?: boolean | null } | null)?.is_vat_payer ?? false);
  const validItems = (orderItems ?? []) as Array<{ id: string; name: string; total_price: number | null }>;
  const validItemIdSet = new Set(validItems.map((i) => i.id));
  const requestedIds = Array.isArray(body.approvedItemIds)
    ? body.approvedItemIds.map((id) => String(id)).filter((id) => validItemIdSet.has(id))
    : validItems.map((i) => i.id);

  if (decision === "approved" && validItems.length > 0 && requestedIds.length === 0) {
    return NextResponse.json(
      { success: false, error: "Vyberte alespoň jednu položku ke schválení, nebo zvolte zamítnutí." },
      { status: 400 }
    );
  }

  const approvedSum = validItems
    .filter((i) => requestedIds.includes(i.id))
    .reduce((sum, i) => sum + Number(i.total_price ?? 0), 0);

  const respondedAt = new Date().toISOString();
  const updatePayload: Record<string, unknown> = {
    approval_status: decision,
    approval_responded_at: respondedAt,
    approval_customer_note: customerNote || null,
    approval_approved_item_ids: decision === "approved" ? requestedIds : [],
  };

  if (decision === "approved" && validItems.length > 0) {
    updatePayload.total_price = Number(approvedSum.toFixed(2));
  }

  const transitionedToInProgress = decision === "approved" && order.status === "waiting_customer";
  if (transitionedToInProgress) {
    updatePayload.status = "in_progress";
  }

  // Atomic conditional UPDATE prevents double-submit race conditions
  const { data: updatedOrder, error: updateError } = await admin
    .from("work_orders")
    .update(updatePayload as never)
    .eq("id", order.id)
    .eq("approval_status", "pending_approval")
    .select("id")
    .maybeSingle();

  if (updateError) {
    return NextResponse.json({ success: false, error: "Rozhodnutí se nepodařilo uložit." }, { status: 500 });
  }
  if (!updatedOrder) {
    return NextResponse.json(
      { success: false, error: "Rozhodnutí k této zakázce již bylo mezitím odesláno." },
      { status: 409 }
    );
  }

  if (transitionedToInProgress) {
    await admin.from("work_order_status_logs").insert({
      work_order_id: order.id,
      user_id: order.user_id,
      from_status: "waiting_customer",
      to_status: "in_progress",
    } as never);
  }

  const priceSuffix = isVatPayer ? "Kč bez DPH" : "Kč";
  const rejectedNames = validItems
    .filter((i) => !requestedIds.includes(i.id))
    .map((i) => i.name);

  const noteText =
    decision === "approved"
      ? `Zákazník schválil opravu přes klientský portál (${requestedIds.length}/${validItems.length} položek, ${Math.round(approvedSum).toLocaleString("cs-CZ")} ${priceSuffix}).${rejectedNames.length > 0 ? ` Neschválené položky: ${rejectedNames.join(", ")}.` : ""}${customerNote ? ` Vzkaz: "${customerNote}"` : ""}`
      : `Zákazník neschválil rozpočet / žádá kontakt přes klientský portál.${customerNote ? ` Vzkaz: "${customerNote}"` : ""}`;

  await admin.from("work_order_notes").insert({
    work_order_id: order.id,
    user_id: order.user_id,
    content: noteText,
    note_type: "customer",
  } as never);

  return NextResponse.json({
    success: true,
    decision,
    respondedAt,
    approvedItemIds: decision === "approved" ? requestedIds : [],
  });
}
