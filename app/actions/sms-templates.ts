"use server";

import { revalidatePath } from "next/cache";
import { createServerActionClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";
import type { Database, TableRow } from "@/lib/database.types";
import { DEFAULT_SMS_TEMPLATES } from "@/lib/sms-templates";
import { assertWorkshopWriteAccess } from "@/lib/workshop-access";

type SmsTemplate = TableRow<"sms_templates">;

export type SmsTemplateActionResult<T = undefined> = {
  success: boolean;
  error?: string;
  data?: T;
};

async function getAuthenticatedContext() {
  const supabase = createServerActionClient<Database>({ cookies });
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return { supabase, userId: null as string | null, error: "Uživatel není přihlášen." };
  }

  const check = await assertWorkshopWriteAccess(supabase, user.id, "canManageTeam");
  if (!check.allowed) {
    return { supabase, userId: null as string | null, error: check.error };
  }

  return { supabase, userId: check.access.tenantUserId, error: null as string | null };
}

export async function ensureDefaultSmsTemplates(): Promise<SmsTemplateActionResult> {
  const { supabase, userId, error: authError } = await getAuthenticatedContext();
  if (!userId) return { success: false, error: authError ?? "Uživatel není přihlášen." };

  const { data: existingTemplates, error: fetchError } = await supabase
    .from("sms_templates")
    .select("id, trigger")
    .eq("user_id", userId);
  if (fetchError) {
    return { success: false, error: fetchError.message };
  }

  const typedExistingTemplates = (existingTemplates ?? []) as Array<Pick<SmsTemplate, "trigger">>;
  const existingTriggers = new Set(typedExistingTemplates.map((template) => template.trigger));
  const missingTemplates = DEFAULT_SMS_TEMPLATES.filter(
    (template) => !existingTriggers.has(template.trigger)
  );

  if (missingTemplates.length > 0) {
    const insertPayload = missingTemplates.map((template) => ({
      user_id: userId,
      name: template.name,
      trigger: template.trigger,
      message: template.message,
      is_active: template.is_active,
    }));

    const { error: insertError } = await supabase
      .from("sms_templates")
      .upsert(insertPayload as never, { onConflict: "user_id,trigger", ignoreDuplicates: true });
    if (insertError) {
      return { success: false, error: insertError.message };
    }
  }

  return { success: true };
}

export async function updateSmsTemplate(
  input: { id: string; name: string; message: string; is_active: boolean }
): Promise<SmsTemplateActionResult<SmsTemplate>> {
  const { id, name, message, is_active } = input;
  if (!id) return { success: false, error: "Chybí identifikátor šablony." };

  const normalizedName = name.trim();
  const normalizedMessage = message.trim();
  if (!normalizedName || !normalizedMessage) {
    return { success: false, error: "Název i text zprávy jsou povinné." };
  }

  const { supabase, userId, error: authError } = await getAuthenticatedContext();
  if (!userId) return { success: false, error: authError ?? "Uživatel není přihlášen." };

  const { data, error } = await supabase
    .from("sms_templates")
    .update({
      name: normalizedName,
      message: normalizedMessage,
      is_active,
    } as never)
    .eq("id", id)
    .eq("user_id", userId)
    .select("*")
    .single();

  if (error || !data) {
    return { success: false, error: error?.message ?? "Šablonu se nepodařilo uložit." };
  }

  revalidatePath("/dashboard/nastaveni/sms");
  return { success: true, data };
}
