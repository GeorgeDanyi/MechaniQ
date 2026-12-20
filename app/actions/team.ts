"use server";

import crypto from "crypto";
import { revalidatePath } from "next/cache";
import { createServerActionClient } from "@supabase/auth-helpers-nextjs";
import { cookies, headers } from "next/headers";
import { Resend } from "resend";
import type { Database } from "@/lib/database.types";
import { escapeHtml, sanitizeEmailDisplayName } from "@/lib/html-escape";
import { getAppBaseUrl } from "@/lib/stripe";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import type { WorkshopRole } from "@/lib/workshop-access";

export type WorkshopMemberItem = {
  id: string;
  email: string;
  full_name: string | null;
  role: WorkshopRole;
  status: "invited" | "active" | "disabled";
  invite_token: string | null;
  created_at: string;
  accepted_at: string | null;
};

type TeamActionResult<T = undefined> = {
  success: boolean;
  error?: string;
  data?: T;
  inviteUrl?: string;
  emailSent?: boolean;
};

function resolveBaseUrl(): string {
  const headerStore = headers();
  const origin = headerStore.get("origin");
  if (origin) return getAppBaseUrl(origin);
  const host = headerStore.get("x-forwarded-host") || headerStore.get("host");
  const proto = headerStore.get("x-forwarded-proto") || "https";
  if (host) return getAppBaseUrl(`${proto}://${host}`);
  return getAppBaseUrl();
}

async function getAuth() {
  const supabase = createServerActionClient<Database>({ cookies });
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) {
    return { supabase, user: null, error: "Uživatel není přihlášen." };
  }
  return { supabase, user, error: null as string | null };
}

export async function inviteWorkshopMember(input: {
  email: string;
  fullName?: string;
  role: WorkshopRole;
}): Promise<TeamActionResult<WorkshopMemberItem>> {
  const { supabase, user, error: authError } = await getAuth();
  if (!user) return { success: false, error: authError ?? "Uživatel není přihlášen." };

  const email = input.email.trim().toLowerCase();
  const fullName = (input.fullName ?? "").trim() || null;
  const role: WorkshopRole =
    input.role === "advisor" || input.role === "mechanic" ? input.role : "mechanic";

  if (!email || !email.includes("@")) {
    return { success: false, error: "Zadejte platný e-mail člena týmu." };
  }
  if (email === user.email?.toLowerCase()) {
    return { success: false, error: "Nemůžete pozvat svůj vlastní účet majitele." };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("business_name, full_name")
    .eq("id", user.id)
    .maybeSingle();

  const serviceName =
    (profile as { business_name?: string | null; full_name?: string | null } | null)?.business_name ||
    (profile as { business_name?: string | null; full_name?: string | null } | null)?.full_name ||
    "Můj autoservis";

  const rawSupabase = supabase as unknown as {
    from: (table: string) => {
      select: (q: string) => {
        eq: (c: string, v: string) => {
          maybeSingle: () => Promise<{ data: { id: string } | null; error: { message: string } | null }>;
        };
      };
      insert: (v: Record<string, unknown>) => {
        select: (q: string) => {
          single: () => Promise<{ data: Record<string, unknown> | null; error: { message: string; code?: string } | null }>;
        };
      };
    };
  };

  let workshopId: string | null = null;
  const { data: existingWorkshop } = await rawSupabase
    .from("workshops")
    .select("id")
    .eq("owner_id", user.id)
    .maybeSingle();

  if (existingWorkshop?.id) {
    workshopId = existingWorkshop.id;
  } else {
    const { data: createdWorkshop, error: wsError } = await rawSupabase
      .from("workshops")
      .insert({ owner_id: user.id, name: serviceName })
      .select("id")
      .single();

    if (wsError || !createdWorkshop?.id) {
      return { success: false, error: wsError?.message ?? "Nepodařilo se vytvořit záznam dílny." };
    }
    workshopId = String(createdWorkshop.id);
  }

  const inviteToken = crypto.randomBytes(24).toString("hex");
  const { data: memberRow, error: insertError } = await rawSupabase
    .from("workshop_members")
    .insert({
      workshop_id: workshopId,
      owner_id: user.id,
      email,
      full_name: fullName,
      role,
      status: "invited",
      invite_token: inviteToken,
    })
    .select("id, email, full_name, role, status, invite_token, created_at, accepted_at")
    .single();

  if (insertError || !memberRow) {
    if (insertError?.code === "23505") {
      return { success: false, error: "Tento e-mail je již v týmu přidaný nebo pozvaný." };
    }
    return { success: false, error: insertError?.message ?? "Pozvánku se nepodařilo vytvořit." };
  }

  const baseUrl = resolveBaseUrl();
  const inviteUrl = `${baseUrl}/pozvanka/${inviteToken}`;

  let emailSent = false;
  const resendKey = process.env.RESEND_API_KEY?.trim();
  if (resendKey) {
    try {
      const resend = new Resend(resendKey);
      const fromEmail = process.env.RESEND_FROM_EMAIL?.trim() || "onboarding@resend.dev";
      const safeService = sanitizeEmailDisplayName(serviceName, "MechaniQ");
      const roleLabel = role === "advisor" ? "Příjmový technik" : "Mechanik";
      await resend.emails.send({
        from: `${safeService} <${fromEmail}>`,
        to: email,
        subject: `Pozvánka do týmu ${safeService} v MechaniQ`,
        html: `
          <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 560px; margin: 0 auto; color: #0f172a;">
            <h2 style="color: #3451D1;">Pozvánka do dílny ${escapeHtml(serviceName)}</h2>
            <p>Byl jste přizván do autoservisního systému MechaniQ v roli <strong>${escapeHtml(roleLabel)}</strong>.</p>
            <p style="margin: 24px 0;">
              <a href="${escapeHtml(inviteUrl)}" style="background: #3451D1; color: #ffffff; padding: 12px 20px; border-radius: 8px; text-decoration: none; font-weight: 600;">
                Přijmout pozvánku
              </a>
            </p>
            <p style="font-size: 12px; color: #64748b;">Pokud tlačítko nefunguje, otevřete tento odkaz: ${escapeHtml(inviteUrl)}</p>
          </div>
        `,
      });
      emailSent = true;
    } catch {
      emailSent = false;
    }
  }

  revalidatePath("/dashboard/nastaveni");
  return {
    success: true,
    data: memberRow as unknown as WorkshopMemberItem,
    inviteUrl,
    emailSent,
  };
}

export async function updateWorkshopMemberRole(
  memberId: string,
  role: WorkshopRole
): Promise<TeamActionResult> {
  const { supabase, user, error: authError } = await getAuth();
  if (!user) return { success: false, error: authError ?? "Uživatel není přihlášen." };
  if (role !== "advisor" && role !== "mechanic") {
    return { success: false, error: "Neplatná role člena týmu." };
  }

  const { error } = await (supabase as unknown as {
    from: (table: string) => {
      update: (v: Record<string, unknown>) => {
        eq: (c: string, v: string) => {
          eq: (c: string, v: string) => Promise<{ error: { message: string } | null }>;
        };
      };
    };
  })
    .from("workshop_members")
    .update({ role })
    .eq("id", memberId)
    .eq("owner_id", user.id);

  if (error) return { success: false, error: error.message };
  revalidatePath("/dashboard/nastaveni");
  return { success: true };
}

export async function removeWorkshopMember(memberId: string): Promise<TeamActionResult> {
  const { supabase, user, error: authError } = await getAuth();
  if (!user) return { success: false, error: authError ?? "Uživatel není přihlášen." };

  const { error } = await (supabase as unknown as {
    from: (table: string) => {
      delete: () => {
        eq: (c: string, v: string) => {
          eq: (c: string, v: string) => Promise<{ error: { message: string } | null }>;
        };
      };
    };
  })
    .from("workshop_members")
    .delete()
    .eq("id", memberId)
    .eq("owner_id", user.id);

  if (error) return { success: false, error: error.message };
  revalidatePath("/dashboard/nastaveni");
  return { success: true };
}

export async function acceptWorkshopInvite(token: string): Promise<TeamActionResult> {
  const cleanToken = token.trim();
  if (!cleanToken) return { success: false, error: "Chybí token pozvánky." };

  const { user, error: authError } = await getAuth();
  if (!user) return { success: false, error: authError ?? "Pro přijetí pozvánky se nejprve přihlaste." };

  const admin = createSupabaseAdminClient();
  const rawAdmin = admin as unknown as {
    from: (table: string) => {
      select: (q: string) => {
        eq: (c: string, v: string) => {
          maybeSingle: () => Promise<{
            data: { id: string; email: string; status: string; owner_id: string } | null;
          }>;
        };
      };
      update: (v: Record<string, unknown>) => {
        eq: (c: string, v: string) => Promise<{ error: { message: string } | null }>;
      };
    };
  };

  const { data: invite } = await rawAdmin
    .from("workshop_members")
    .select("id, email, status, owner_id")
    .eq("invite_token", cleanToken)
    .maybeSingle();

  if (!invite) {
    return { success: false, error: "Pozvánka nebyla nalezena nebo již byla použita." };
  }

  if (invite.owner_id === user.id) {
    return { success: false, error: "Jste již majitelem této dílny." };
  }

  if (invite.status === "disabled") {
    return { success: false, error: "Tato pozvánka byla deaktivována." };
  }

  if (user.email && invite.email.toLowerCase() !== user.email.toLowerCase()) {
    return {
      success: false,
      error: `Pozvánka je vystavena pro e-mail ${invite.email}. Přihlaste se prosím tímto účtem.`,
    };
  }

  const { error: updateError } = await rawAdmin
    .from("workshop_members")
    .update({
      user_id: user.id,
      status: "active",
      accepted_at: new Date().toISOString(),
      invite_token: null,
    })
    .eq("id", invite.id);

  if (updateError) {
    return { success: false, error: updateError.message };
  }

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/nastaveni");
  return { success: true };
}

export async function saveWorkshopOperationsSettings(input: {
  defaultHourlyRate: number;
  bookingEnabled: boolean;
  bookingSlug: string;
  bookingIntro: string;
}): Promise<TeamActionResult> {
  const { supabase, user, error: authError } = await getAuth();
  if (!user) return { success: false, error: authError ?? "Uživatel není přihlášen." };

  const rate = Number(input.defaultHourlyRate);
  if (!Number.isFinite(rate) || rate < 0 || rate > 50000) {
    return { success: false, error: "Hodinová sazba musí být kladné číslo v Kč." };
  }

  const rawSlug = input.bookingSlug.trim().toLowerCase();
  const normalizedSlug = rawSlug
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "");

  if (input.bookingEnabled && (!normalizedSlug || normalizedSlug.length < 3)) {
    return {
      success: false,
      error: "Pro zapnutí online rezervací zadejte adresu (slug) o délce alespoň 3 znaky.",
    };
  }

  const { error } = await supabase
    .from("profiles")
    .update({
      default_hourly_rate: Math.round(rate),
      booking_enabled: Boolean(input.bookingEnabled),
      booking_slug: normalizedSlug || null,
      booking_intro: input.bookingIntro.trim() || null,
    } as never)
    .eq("id", user.id);

  if (error) {
    if (error.code === "23505") {
      return {
        success: false,
        error: "Tato rezervační adresa je již obsazená jiným servisem. Zvolte jinou.",
      };
    }
    return { success: false, error: error.message };
  }

  revalidatePath("/dashboard/nastaveni");
  return { success: true };
}
