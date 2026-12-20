import { createRouteHandlerClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import type { Database } from "@/lib/database.types";
import { getStripeClient, isStripeConfigured } from "@/lib/stripe";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";

export async function POST(request: Request) {
  const supabase = createRouteHandlerClient<Database>({ cookies });
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: "Uživatel není přihlášen." }, { status: 401 });
  }

  let confirmText = "";
  try {
    const body = (await request.json()) as { confirm?: string };
    confirmText = String(body.confirm ?? "").trim().toUpperCase();
  } catch {
    return NextResponse.json({ error: "Neplatný požadavek." }, { status: 400 });
  }

  if (confirmText !== "SMAZAT") {
    return NextResponse.json(
      { error: "Pro potvrzení smazání účtu napište přesně SMAZAT." },
      { status: 400 }
    );
  }

  const admin = createSupabaseAdminClient();

  try {
    // 1. Cancel active Stripe subscription if present
    const { data: profileData } = await admin
      .from("profiles")
      .select("stripe_subscription_id")
      .eq("id", user.id)
      .maybeSingle();

    const stripeSubId = (profileData as { stripe_subscription_id?: string | null } | null)
      ?.stripe_subscription_id;
    if (stripeSubId && isStripeConfigured()) {
      try {
        const stripe = getStripeClient();
        await stripe.subscriptions.cancel(stripeSubId);
      } catch {
        // Ignore if subscription is already canceled in Stripe
      }
    }

    // 2. Clean up private storage objects under user's prefix
    try {
      const { data: topEntries } = await admin.storage
        .from("work-order-photos")
        .list(user.id, { limit: 1000 });
      if (topEntries && topEntries.length > 0) {
        const pathsToDelete: string[] = [];
        for (const entry of topEntries) {
          if (entry.id) {
            pathsToDelete.push(`${user.id}/${entry.name}`);
          } else {
            const { data: nested } = await admin.storage
              .from("work-order-photos")
              .list(`${user.id}/${entry.name}`, { limit: 1000 });
            for (const file of nested ?? []) {
              pathsToDelete.push(`${user.id}/${entry.name}/${file.name}`);
            }
          }
        }
        if (pathsToDelete.length > 0) {
          await admin.storage.from("work-order-photos").remove(pathsToDelete);
        }
      }
    } catch {
      // Storage cleanup is best-effort and must not block GDPR erasure
    }

    // 3. Delete auth user (cascades through profiles and tenant tables)
    const { error: deleteError } = await admin.auth.admin.deleteUser(user.id);
    if (deleteError) {
      return NextResponse.json(
        { error: `Smazání účtu se nezdařilo: ${deleteError.message}` },
        { status: 500 }
      );
    }

    await supabase.auth.signOut();
    return NextResponse.json({ success: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Smazání účtu se nezdařilo.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
