"use server";

import { createServerActionClient } from "@supabase/auth-helpers-nextjs";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { LEGAL_OPERATOR } from "@/lib/legal-config";
import { TRIAL_DAYS } from "@/lib/pricing";
import { getAppBaseUrl } from "@/lib/stripe";
import { createSupabaseServerClient } from "@/lib/supabase-server";

export type AuthActionResult = {
  success: boolean;
  error?: string;
  requiresEmailConfirmation?: boolean;
};

function resolveRequestBaseUrl(): string {
  const headerStore = headers();
  const origin = headerStore.get("origin");
  if (origin) return getAppBaseUrl(origin);
  const host = headerStore.get("x-forwarded-host") || headerStore.get("host");
  const proto = headerStore.get("x-forwarded-proto") || "https";
  if (host) return getAppBaseUrl(`${proto}://${host}`);
  return getAppBaseUrl();
}

export async function loginAction(
  email: string,
  password: string
): Promise<AuthActionResult> {
  if (!email || !password) {
    return { success: false, error: "Vyplňte email i heslo." };
  }

  try {
    const supabase = createServerActionClient({ cookies });
    const { error } = await supabase.auth.signInWithPassword({ email, password });

    if (error) {
      const normalizedMessage = String(error.message ?? "").toLowerCase();

      if (normalizedMessage.includes("invalid login credentials")) {
        return { success: false, error: "Nesprávný email nebo heslo. Zkuste to znovu." };
      }

      if (normalizedMessage.includes("email not confirmed")) {
        return { success: false, error: "Váš účet ještě není ověřen. Zkontrolujte email." };
      }

      if (normalizedMessage.includes("too many requests")) {
        return { success: false, error: "Příliš mnoho pokusů. Počkejte chvíli a zkuste to znovu." };
      }

      return { success: false, error: "Přihlášení se nezdařilo. Zkuste to prosím znovu." };
    }

    return { success: true };
  } catch {
    return { success: false, error: "Přihlášení se nezdařilo. Zkuste to prosím znovu." };
  }
}

export async function registerAction(formData: FormData): Promise<AuthActionResult> {
  const fullName = String(formData.get("full_name") ?? "").trim();
  const businessName = String(formData.get("business_name") ?? "").trim();
  const phone = String(formData.get("phone") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const confirmPassword = String(formData.get("confirm_password") ?? "");
  const acceptedTerms = String(formData.get("accept_terms") ?? "") === "true";
  const rawNext = String(formData.get("next") ?? "/dashboard").trim();
  const safeNext =
    rawNext.startsWith("/") && !rawNext.startsWith("//") && !rawNext.includes("\\")
      ? rawNext
      : "/dashboard";

  if (!fullName || !businessName || !email || !password || !confirmPassword) {
    return { success: false, error: "Vyplňte všechna povinná pole." };
  }

  if (!acceptedTerms) {
    return {
      success: false,
      error: "Pro vytvoření účtu je nutný souhlas s obchodními podmínkami a zásadami ochrany osobních údajů.",
    };
  }

  if (password.length < 8) {
    return { success: false, error: "Heslo musí mít alespoň 8 znaků." };
  }

  if (password !== confirmPassword) {
    return { success: false, error: "Hesla se neshodují." };
  }

  try {
    const baseUrl = resolveRequestBaseUrl();
    const supabase = createServerActionClient({ cookies });
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: `${baseUrl}/auth/callback?next=${encodeURIComponent(safeNext)}`,
        data: {
          full_name: fullName,
          business_name: businessName,
          phone,
        },
      },
    });

    if (error) {
      const normalizedMessage = String(error.message ?? "").toLowerCase();
      if (error.code === "user_already_exists" || normalizedMessage.includes("already registered")) {
        return {
          success: false,
          error: "Účet s tímto emailem již existuje. Přihlaste se nebo použijte jiný email.",
        };
      }
      return { success: false, error: "Registrace se nezdařila. Zkuste to prosím znovu." };
    }

    if (!data.user?.id) {
      return { success: false, error: "Registrace se nezdařila. Zkuste to prosím znovu." };
    }

    // Supabase returns an obfuscated user with empty identities when email already exists and confirmation is enabled
    if (Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      return {
        success: false,
        error: "Účet s tímto emailem již existuje. Přihlaste se nebo použijte obnovu hesla.",
      };
    }

    const now = new Date();
    const trialEnds = new Date(now.getTime() + TRIAL_DAYS * 24 * 60 * 60 * 1000);
    const adminSupabase = createSupabaseServerClient();
    const { error: profileError } = await adminSupabase.from("profiles").upsert(
      {
        id: data.user.id,
        full_name: fullName,
        business_name: businessName,
        phone: phone || null,
        plan: "dilna",
        subscription_status: "trialing",
        trial_ends_at: trialEnds.toISOString(),
        terms_accepted_at: now.toISOString(),
      } as never,
      { onConflict: "id", ignoreDuplicates: true }
    );

    if (profileError) {
      return { success: false, error: "Registrace se nezdařila. Zkuste to prosím znovu." };
    }

    // Record immutable audit trail of VOP / DPA / Privacy acceptance (GDPR Art. 28 & evidence of consent)
    const reqHeaders = headers();
    const forwardedFor = reqHeaders.get("x-forwarded-for");
    const clientIp =
      forwardedFor?.split(",")[0]?.trim() || reqHeaders.get("x-real-ip")?.trim() || null;
    const userAgent = reqHeaders.get("user-agent")?.slice(0, 500) || null;
    const acceptedAtIso = now.toISOString();

    await (adminSupabase as unknown as {
      from: (table: string) => {
        insert: (rows: Array<Record<string, unknown>>) => Promise<unknown>;
      };
    })
      .from("legal_acceptances")
      .insert([
        {
          user_id: data.user.id,
          document_type: "vop",
          document_version: LEGAL_OPERATOR.vopVersion,
          accepted_at: acceptedAtIso,
          ip_address: clientIp,
          user_agent: userAgent,
        },
        {
          user_id: data.user.id,
          document_type: "dpa",
          document_version: LEGAL_OPERATOR.dpaVersion,
          accepted_at: acceptedAtIso,
          ip_address: clientIp,
          user_agent: userAgent,
        },
        {
          user_id: data.user.id,
          document_type: "privacy",
          document_version: LEGAL_OPERATOR.privacyVersion,
          accepted_at: acceptedAtIso,
          ip_address: clientIp,
          user_agent: userAgent,
        },
      ]);

    return {
      success: true,
      requiresEmailConfirmation: !data.session,
    };
  } catch {
    return { success: false, error: "Registrace se nezdařila. Zkuste to prosím znovu." };
  }
}

export async function requestPasswordResetAction(email: string): Promise<AuthActionResult> {
  const trimmedEmail = email.trim();
  if (!trimmedEmail || !trimmedEmail.includes("@")) {
    return { success: false, error: "Zadejte platnou e-mailovou adresu." };
  }

  try {
    const baseUrl = resolveRequestBaseUrl();
    const supabase = createServerActionClient({ cookies });
    await supabase.auth.resetPasswordForEmail(trimmedEmail, {
      redirectTo: `${baseUrl}/auth/callback?next=/reset-password`,
    });
    // Always return generic success to prevent account enumeration
    return { success: true };
  } catch {
    return { success: true };
  }
}

export async function updatePasswordAction(
  password: string,
  confirmPassword: string
): Promise<AuthActionResult> {
  if (!password || password.length < 8) {
    return { success: false, error: "Nové heslo musí mít alespoň 8 znaků." };
  }
  if (password !== confirmPassword) {
    return { success: false, error: "Hesla se neshodují." };
  }

  try {
    const supabase = createServerActionClient({ cookies });
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return {
        success: false,
        error: "Odkaz pro obnovu hesla vypršel nebo není platný. Požádejte o nový.",
      };
    }

    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
      return {
        success: false,
        error: "Heslo se nepodařilo změnit. Zkuste zvolit silnější heslo nebo požádejte o nový odkaz.",
      };
    }

    return { success: true };
  } catch {
    return { success: false, error: "Heslo se nepodařilo změnit. Zkuste to prosím znovu." };
  }
}

export async function logoutAction() {
  const supabase = createServerActionClient({ cookies });
  await supabase.auth.signOut();
  redirect("/login");
}
