import { createRouteHandlerClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import type { Database } from "@/lib/database.types";
import { assertSameOrigin } from "@/lib/rate-limit";
import { getStripeClient, isStripeConfigured } from "@/lib/stripe";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { getWorkshopAccessForUser } from "@/lib/workshop-access";

async function purgeUserStorageBucket(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  userId: string
): Promise<void> {
  const bucket = admin.storage.from("work-order-photos");
  const queue: string[] = [userId];
  const filesToDelete: string[] = [];

  while (queue.length > 0) {
    const prefix = queue.shift()!;
    let offset = 0;
    const pageSize = 500;

    while (true) {
      const { data: entries, error } = await bucket.list(prefix, {
        limit: pageSize,
        offset,
      });
      if (error || !entries || entries.length === 0) break;

      for (const entry of entries) {
        const fullPath = `${prefix}/${entry.name}`;
        if (entry.id) {
          filesToDelete.push(fullPath);
        } else {
          queue.push(fullPath);
        }
      }

      if (entries.length < pageSize) break;
      offset += pageSize;
    }
  }

  for (let i = 0; i < filesToDelete.length; i += 100) {
    const batch = filesToDelete.slice(i, i + 100);
    await bucket.remove(batch);
  }
}

export async function POST(request: Request) {
  const originCheck = assertSameOrigin(request);
  if (!originCheck.ok) {
    return NextResponse.json({ error: originCheck.error }, { status: 403 });
  }

  const supabase = createRouteHandlerClient<Database>({ cookies });
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: "Uživatel není přihlášen." }, { status: 401 });
  }

  const access = await getWorkshopAccessForUser(supabase, user.id);
  if (!access.canManageBilling) {
    return NextResponse.json(
      { error: "Smazání účtu dílny může provést pouze majitel servisu." },
      { status: 403 }
    );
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

    // 2. Paginated recursive cleanup of private storage photos
    try {
      await purgeUserStorageBucket(admin, user.id);
    } catch {
      // Do not block GDPR erasure if storage is temporarily unavailable
    }

    // 3. Delete child rows in FK-safe order (invoices/work_orders have ON DELETE RESTRICT on customers/vehicles)
    await (admin as unknown as { from: (t: string) => { delete: () => { eq: (c: string, v: string) => Promise<unknown> } } })
      .from("invoice_work_orders")
      .delete()
      .eq("user_id", user.id);
    await admin.from("invoices").delete().eq("user_id", user.id);
    await admin.from("work_orders").delete().eq("user_id", user.id);
    await admin.from("appointments").delete().eq("user_id", user.id);
    await admin.from("vehicles").delete().eq("user_id", user.id);
    await admin.from("customers").delete().eq("user_id", user.id);

    // 4. Delete auth user (cascades remaining profile & operational tables)
    const { error: deleteError } = await admin.auth.admin.deleteUser(user.id);
    if (deleteError) {
      return NextResponse.json(
        { error: "Smazání účtu se nezdařilo. Kontaktujte prosím podporu." },
        { status: 500 }
      );
    }

    await supabase.auth.signOut();
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: "Smazání účtu se nezdařilo." }, { status: 500 });
  }
}
