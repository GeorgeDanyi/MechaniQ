import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase-admin";

/**
 * Legacy alias for the service-role Supabase admin client.
 * Kept for backwards compatibility; prefer createSupabaseAdminClient() directly.
 */
export function createSupabaseServerClient() {
  return createSupabaseAdminClient();
}
