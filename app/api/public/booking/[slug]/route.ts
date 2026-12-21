import { NextResponse } from "next/server";
import { Resend } from "resend";
import { escapeHtml, sanitizeEmailDisplayName } from "@/lib/html-escape";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { isValidEmail, normalizePhone } from "@/lib/validation";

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

/**
 * Converts a local Europe/Prague date ("YYYY-MM-DD") and time ("HH:MM") to an accurate UTC Date,
 * respecting CET (+01:00) and CEST (+02:00) daylight saving transitions regardless of server TZ.
 */
function pragueLocalToUtcDate(dateStr: string, timeStr: string): Date | null {
  const [y, m, d] = dateStr.split("-").map(Number);
  const [hh, mm] = timeStr.split(":").map(Number);
  if (!y || !m || !d || Number.isNaN(hh) || Number.isNaN(mm)) return null;
  if (m < 1 || m > 12 || d < 1 || d > 31 || hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;

  // Probe UTC timestamp and measure Prague offset at that instant
  const approxUtcMs = Date.UTC(y, m - 1, d, hh, mm, 0);
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Prague",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

  const getOffsetMinutes = (utcMs: number) => {
    const parts = formatter.formatToParts(new Date(utcMs));
    const lookup = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
    const pragueAsUtc = Date.UTC(
      lookup("year"),
      lookup("month") - 1,
      lookup("day"),
      lookup("hour") === 24 ? 0 : lookup("hour"),
      lookup("minute"),
      0
    );
    return (pragueAsUtc - utcMs) / 60_000;
  };

  const offset1 = getOffsetMinutes(approxUtcMs);
  const refinedUtcMs = approxUtcMs - offset1 * 60_000;
  const offset2 = getOffsetMinutes(refinedUtcMs);
  const finalUtcMs = approxUtcMs - offset2 * 60_000;
  const result = new Date(finalUtcMs);
  return Number.isNaN(result.getTime()) ? null : result;
}

function getPragueWeekday1To7(dateStr: string): number {
  const [y, m, d] = dateStr.split("-").map(Number);
  const jsDay = new Date(Date.UTC(y, m - 1, d, 12, 0, 0)).getUTCDay(); // 0=Sun..6=Sat
  return jsDay === 0 ? 7 : jsDay; // 1=Mon..7=Sun
}

function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

export async function POST(
  request: Request,
  { params }: { params: { slug: string } }
) {
  const slug = (params.slug ?? "").trim().toLowerCase();
  if (!slug || !/^[a-z0-9-]+$/.test(slug)) {
    return NextResponse.json({ error: "Neplatná adresa servisu." }, { status: 400 });
  }

  const clientIp = getClientIp(request);
  const rl = checkRateLimit(`booking:${slug}:${clientIp}`, 5, 15 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Příliš mnoho rezervačních požadavků. Zkuste to prosím za několik minut." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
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

  const customerName = String(body.customer_name ?? "").trim().slice(0, 120);
  const rawPhone = String(body.customer_phone ?? "").trim();
  const customerEmail = String(body.customer_email ?? "").trim().slice(0, 160) || null;
  const licensePlate = normalizePlate(String(body.license_plate ?? ""));
  const vehicleInfo = String(body.vehicle_info ?? "").trim().slice(0, 120) || null;
  const serviceType = String(body.service_type ?? "").trim().slice(0, 120);
  const preferredDate = String(body.preferred_date ?? "").trim();
  const preferredTime = String(body.preferred_time ?? "").trim();
  const note = String(body.note ?? "").trim().slice(0, 1000) || null;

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

  if (customerEmail && !isValidEmail(customerEmail)) {
    return NextResponse.json({ error: "Zadejte prosím platnou e-mailovou adresu." }, { status: 400 });
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(preferredDate) || !/^\d{2}:\d{2}$/.test(preferredTime)) {
    return NextResponse.json({ error: "Neplatný formát data nebo času." }, { status: 400 });
  }

  const startDate = pragueLocalToUtcDate(preferredDate, preferredTime);
  if (!startDate) {
    return NextResponse.json({ error: "Neplatný termín rezervace." }, { status: 400 });
  }

  const nowMs = Date.now();
  const maxFutureMs = nowMs + 90 * 24 * 60 * 60 * 1000;
  if (startDate.getTime() < nowMs - 15 * 60 * 1000) {
    return NextResponse.json(
      { error: "Nelze rezervovat termín v minulosti. Vyberte prosím budoucí datum a čas." },
      { status: 400 }
    );
  }
  if (startDate.getTime() > maxFutureMs) {
    return NextResponse.json(
      { error: "Online rezervace lze zadávat nejvýše 90 dní dopředu." },
      { status: 400 }
    );
  }

  const endDate = new Date(startDate.getTime() + 60 * 60 * 1000);

  const admin = createSupabaseAdminClient();
  const { data: profileData, error: profileError } = await admin
    .from("profiles")
    .select("id, business_name, booking_enabled")
    .eq("booking_slug", slug)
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

  // Validate against workshop working hours for the requested weekday
  const weekday = getPragueWeekday1To7(preferredDate);
  const { data: hoursRow } = await admin
    .from("working_hours")
    .select("is_closed, opens_at, closes_at")
    .eq("user_id", tenantUserId)
    .eq("weekday", weekday)
    .maybeSingle();

  const wh = hoursRow as { is_closed?: boolean | null; opens_at?: string | null; closes_at?: string | null } | null;
  if (wh) {
    if (wh.is_closed) {
      return NextResponse.json(
        { error: "V tento den má autoservis zavřeno. Vyberte prosím jiný pracovní den." },
        { status: 400 }
      );
    }
    if (wh.opens_at && wh.closes_at) {
      const reqMin = timeToMinutes(preferredTime);
      const openMin = timeToMinutes(wh.opens_at);
      const closeMin = timeToMinutes(wh.closes_at);
      if (reqMin < openMin || reqMin >= closeMin) {
        return NextResponse.json(
          {
            error: `Zvolený čas je mimo provozní dobu servisu (${wh.opens_at.slice(0, 5)}–${wh.closes_at.slice(0, 5)}).`,
          },
          { status: 400 }
        );
      }
    }
  }

  // Prevent excessive slot overbooking (max 3 concurrent appointments in the same 60min slot)
  const { count: overlappingCount } = await admin
    .from("appointments")
    .select("id", { count: "exact", head: true })
    .eq("user_id", tenantUserId)
    .lt("start_time", endDate.toISOString())
    .gt("end_time", startDate.toISOString());

  if ((overlappingCount ?? 0) >= 3) {
    return NextResponse.json(
      { error: "Tento časový slot je již plně obsazen. Zvolte prosím jiný čas nebo den." },
      { status: 409 }
    );
  }

  // 1. Find or create customer by phone (default marketing_opt_out = true for booking leads!)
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
        marketing_opt_out: true,
        notes: "Vytvořeno přes online rezervaci",
      } as never)
      .select("id")
      .single();
    customerId = (newCustomer as { id?: string } | null)?.id ?? null;
  }

  // 2. Find or create vehicle scoped to the same customer (never link another customer's vehicle)
  let vehicleId: string | null = null;
  if (customerId) {
    const { data: existingVehicle } = await admin
      .from("vehicles")
      .select("id")
      .eq("user_id", tenantUserId)
      .eq("customer_id", customerId)
      .eq("license_plate", licensePlate)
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

  // 5. Best-effort email notification to the workshop owner
  const resendApiKey = process.env.RESEND_API_KEY?.trim();
  if (resendApiKey) {
    try {
      const { data: ownerAuth } = await admin.auth.admin.getUserById(tenantUserId);
      const ownerEmail = ownerAuth?.user?.email?.trim();
      if (ownerEmail) {
        const resend = new Resend(resendApiKey);
        const fromAddress = process.env.RESEND_FROM_EMAIL?.trim() || "notifikace@mechaniq.cz";
        const fromName = sanitizeEmailDisplayName(profile.business_name || "MechaniQ", "MechaniQ");
        const appOrigin = (process.env.NEXT_PUBLIC_APP_URL || "https://mechaniq.cz").replace(/\/+$/, "");
        await resend.emails.send({
          from: `${fromName} <${fromAddress}>`,
          to: ownerEmail,
          subject: `Nová online rezervace: ${licensePlate} (${preferredDate} ${preferredTime})`,
          html: `
            <div style="font-family: Arial, sans-serif; color: #0f172a; max-width: 560px; line-height: 1.55;">
              <h2 style="color: #3451D1; margin-bottom: 12px;">Nová online rezervace</h2>
              <p><strong>Zákazník:</strong> ${escapeHtml(customerName)} (${escapeHtml(normalizedPhone)}${customerEmail ? `, ${escapeHtml(customerEmail)}` : ""})</p>
              <p><strong>Vozidlo:</strong> ${escapeHtml(licensePlate)}${vehicleInfo ? ` — ${escapeHtml(vehicleInfo)}` : ""}</p>
              <p><strong>Služba:</strong> ${escapeHtml(serviceType)}</p>
              <p><strong>Termín:</strong> ${escapeHtml(preferredDate)} v ${escapeHtml(preferredTime)}</p>
              ${note ? `<p><strong>Poznámka:</strong> ${escapeHtml(note)}</p>` : ""}
              <p style="margin-top: 18px;">
                <a href="${escapeHtml(`${appOrigin}/dashboard/kalendar`)}" style="display:inline-block;background:#3451D1;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:600;">
                  Otevřít v kalendáři MechaniQ
                </a>
              </p>
            </div>
          `,
        });
      }
    } catch {
      // Do not fail customer booking if owner email notification cannot be delivered
    }
  }

  return NextResponse.json({
    success: true,
    appointmentId,
    message: "Rezervace byla úspěšně odeslána a zapsána do kalendáře servisu.",
  });
}
