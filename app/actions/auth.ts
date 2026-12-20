"use server";

import { createServerActionClient } from "@supabase/auth-helpers-nextjs";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { TRIAL_DAYS, TRIAL_SMS_BONUS } from "@/lib/pricing";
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
        emailRedirectTo: `${baseUrl}/auth/callback?next=/dashboard`,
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
      { onConflict: "id" }
    );

    if (profileError) {
      return { success: false, error: "Registrace se nezdařila. Zkuste to prosím znovu." };
    }

    // Grant starter trial SMS credits idempotently so new workshops can test SMS immediately
    if (TRIAL_SMS_BONUS > 0) {
      await (adminSupabase as unknown as {
        rpc: (fn: string, params: Record<string, unknown>) => Promise<unknown>;
      }).rpc("adjust_sms_credits_atomic", {
        p_user_id: data.user.id,
        p_delta: TRIAL_SMS_BONUS,
        p_reason: "trial_bonus",
        p_reference_id: `trial-${data.user.id}`,
        p_note: `Uvítací bonus ${TRIAL_SMS_BONUS} SMS kreditů ke zkušebnímu období`,
      });
    }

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
