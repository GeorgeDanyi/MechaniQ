import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { normalizePhone } from "@/lib/validation";

type BookingPayload = {
  customer_name?: string;
  customer_phone?: string;
  customer_email?: string;
  license_plate?: string;
  vehicle_info?: string;
  service_type?: string;
  preferred_date?: string;
  preferred_time?: string;
  note?: string;
  website?: string; // honeypot
};

function normalizePlate(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
}

export async function POST(
  request: Request,
  { params }: { params: { slug: string } }
) {
  const slug = (params.slug ?? "").trim().toLowerCase();
  if (!slug || !/^[a-z0-9-]+$/.test(slug)) {
    return NextResponse.json({ error: "Neplatná adresa servisu." }, { status: 400 });
  }

  let body: BookingPayload;
  try {
    body = (await request.json()) as BookingPayload;
  } catch {
    return NextResponse.json({ error: "Neplatná data požadavku." }, { status: 400 });
  }

  // Honeypot anti-spam trap
  if (body.website && body.website.trim().length > 0) {
    return NextResponse.json({ success: true });
  }

  const customerName = String(body.customer_name ?? "").trim();
  const rawPhone = String(body.customer_phone ?? "").trim();
  const customerEmail = String(body.customer_email ?? "").trim() || null;
  const licensePlate = normalizePlate(String(body.license_plate ?? ""));
  const vehicleInfo = String(body.vehicle_info ?? "").trim() || null;
  const serviceType = String(body.service_type ?? "").trim();
  const preferredDate = String(body.preferred_date ?? "").trim();
  const preferredTime = String(body.preferred_time ?? "").trim();
  const note = String(body.note ?? "").trim() || null;

  if (!customerName || !rawPhone || !licensePlate || !serviceType || !preferredDate || !preferredTime) {
    return NextResponse.json(
      { error: "Vyplňte prosím všechna povinná pole (jméno, telefon, SPZ, službu, datum a čas)." },
      { status: 400 }
    );
  }

  const normalizedPhone = normalizePhone(rawPhone);
  if (!normalizedPhone) {
    return NextResponse.json({ error: "Zadejte prosím platné telefonní číslo." }, { status: 400 });
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(preferredDate) || !/^\d{2}:\d{2}$/.test(preferredTime)) {
    return NextResponse.json({ error: "Neplatný formát data nebo času." }, { status: 400 });
  }

  const startDate = new Date(`${preferredDate}T${preferredTime}:00`);
  if (Number.isNaN(startDate.getTime())) {
    return NextResponse.json({ error: "Neplatný termín rezervace." }, { status: 400 });
  }
  const endDate = new Date(startDate.getTime() + 60 * 60 * 1000);

  const admin = createSupabaseAdminClient();
  const { data: profileData, error: profileError } = await admin
    .from("profiles")
    .select("id, business_name, booking_enabled")
    .ilike("booking_slug", slug)
    .maybeSingle();

  const profile = profileData as {
    id: string;
    business_name?: string | null;
    booking_enabled?: boolean | null;
  } | null;

  if (profileError || !profile || !profile.booking_enabled) {
    return NextResponse.json(
      { error: "Online rezervace pro tento autoservis momentálně nejsou aktivní." },
      { status: 404 }
    );
  }

  const tenantUserId = profile.id;

  // 1. Find or create customer by phone
  let customerId: string | null = null;
  const { data: existingCustomer } = await admin
    .from("customers")
    .select("id")
    .eq("user_id", tenantUserId)
    .eq("phone", normalizedPhone)
    .maybeSingle();

  if (existingCustomer) {
    customerId = (existingCustomer as { id: string }).id;
  } else {
    const parts = customerName.split(/\s+/).filter(Boolean);
    const firstName = parts[0] ?? customerName;
    const lastName = parts.slice(1).join(" ") || "-";
    const { data: newCustomer } = await admin
      .from("customers")
      .insert({
        user_id: tenantUserId,
        first_name: firstName,
        last_name: lastName,
        full_name: customerName,
        customer_type: "fyzicka",
        phone: normalizedPhone,
        email: customerEmail,
        notes: "Vytvořeno přes online rezervaci",
      } as never)
      .select("id")
      .single();
    customerId = (newCustomer as { id?: string } | null)?.id ?? null;
  }

  // 2. Find or create vehicle by license plate
  let vehicleId: string | null = null;
  if (customerId) {
    const { data: existingVehicle } = await admin
      .from("vehicles")
      .select("id")
      .eq("user_id", tenantUserId)
      .ilike("license_plate", licensePlate)
      .maybeSingle();

    if (existingVehicle) {
      vehicleId = (existingVehicle as { id: string }).id;
    } else {
      const infoParts = (vehicleInfo ?? "").split(/\s+/).filter(Boolean);
      const make = infoParts[0] || "Neupřesněno";
      const model = infoParts.slice(1).join(" ") || "";
      const { data: newVehicle } = await admin
        .from("vehicles")
        .insert({
          user_id: tenantUserId,
          customer_id: customerId,
          license_plate: licensePlate,
          make,
          model: model || null,
        } as never)
        .select("id")
        .single();
      vehicleId = (newVehicle as { id?: string } | null)?.id ?? null;
    }
  }

  // 3. Create calendar appointment automatically
  const appointmentNotes = [
    `Online rezervace: ${serviceType}`,
    vehicleInfo ? `Vozidlo: ${vehicleInfo}` : null,
    note ? `Poznámka zákazníka: ${note}` : null,
  ]
    .filter(Boolean)
    .join(" | ");

  const { data: createdAppointment } = await admin
    .from("appointments")
    .insert({
      user_id: tenantUserId,
      customer_id: customerId,
      vehicle_id: vehicleId,
      appointment_type: "intake",
      title: `Online rezervace: ${serviceType}`,
      start_time: startDate.toISOString(),
      end_time: endDate.toISOString(),
      notes: appointmentNotes,
    } as never)
    .select("id")
    .single();

  const appointmentId = (createdAppointment as { id?: string } | null)?.id ?? null;

  // 4. Record booking request
  const { error: bookingInsertError } = await (admin as unknown as {
    from: (table: string) => {
      insert: (row: Record<string, unknown>) => Promise<{ error: { message: string } | null }>;
    };
  })
    .from("booking_requests")
    .insert({
      user_id: tenantUserId,
      customer_id: customerId,
      vehicle_id: vehicleId,
      appointment_id: appointmentId,
      customer_name: customerName,
      customer_phone: normalizedPhone,
      customer_email: customerEmail,
      license_plate: licensePlate,
      vehicle_info: vehicleInfo,
      service_type: serviceType,
      preferred_date: preferredDate,
      preferred_time: preferredTime,
      note,
      status: "new",
    });

  if (bookingInsertError) {
    return NextResponse.json(
      { error: "Rezervaci se nepodařilo uložit. Zkuste to prosím znovu." },
      { status: 500 }
    );
  }

  return NextResponse.json({
    success: true,
    appointmentId,
    message: "Rezervace byla úspěšně odeslána a zapsána do kalendáře servisu.",
  });
}
