import { createRouteHandlerClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import type { Database } from "@/lib/database.types";
import { generateInvoicePdf } from "@/lib/invoice-pdf-generator";
import { getWorkshopAccessForUser } from "@/lib/workshop-access";

export const runtime = "nodejs";

export async function GET(
  request: Request,
  { params }: { params: { id: string } }
) {
  const supabase = createRouteHandlerClient<Database>({ cookies });
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Uživatel není přihlášen." }, { status: 401 });
  }

  const access = await getWorkshopAccessForUser(supabase, user.id);
  if (!access.canAccessFinance) {
    return NextResponse.json({ error: "Nemáte oprávnění pro přístup k fakturám." }, { status: 403 });
  }

  const invoiceId = params.id;
  if (!invoiceId) {
    return NextResponse.json({ error: "Chybí identifikátor faktury." }, { status: 400 });
  }

  const result = await generateInvoicePdf(
    supabase as unknown as Parameters<typeof generateInvoicePdf>[0],
    access.tenantUserId,
    invoiceId
  );
  if (!result.success) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  const url = new URL(request.url);
  const inline = url.searchParams.get("inline") === "1";

  return new NextResponse(new Uint8Array(result.pdfBuffer), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Cache-Control": "no-store",
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${result.fileName}"`,
    },
  });
}
