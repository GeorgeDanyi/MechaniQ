"use server";

import { revalidatePath } from "next/cache";
import { createServerActionClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";
import type { Database } from "@/lib/database.types";
import { assertWorkshopWriteAccess } from "@/lib/workshop-access";

export async function dismissOnboardingChecklist(): Promise<{ success: boolean; error?: string }> {
  const supabase = createServerActionClient<Database>({ cookies });
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { success: false, error: "Uživatel není přihlášen." };
  }

  const check = await assertWorkshopWriteAccess(supabase, user.id, "canManageTeam");
  if (!check.allowed) {
    return { success: false, error: check.error };
  }

  const { error } = await supabase
    .from("profiles")
    .update({ onboarding_dismissed: true } as never)
    .eq("id", check.access.tenantUserId);

  if (error) {
    return { success: false, error: error.message };
  }

  revalidatePath("/dashboard");
  return { success: true };
}
