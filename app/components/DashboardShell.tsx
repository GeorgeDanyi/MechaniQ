"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { AlertTriangle, Clock3, Lock } from "lucide-react";
import { GlobalSearch } from "@/components/ui/global-search";
import type { SubscriptionBannerInfo } from "@/lib/workshop-access";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";

export function DashboardShell({
  children,
  workshopRole = "owner",
  tenantUserId = null,
  subscriptionBanner = null,
}: {
  children: ReactNode;
  workshopRole?: "owner" | "advisor" | "mechanic";
  tenantUserId?: string | null;
  subscriptionBanner?: SubscriptionBannerInfo;
}) {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileMenuOpen]);

  const isPrintRoute = pathname.endsWith("/protokol");

  if (isPrintRoute) {
    return <div className="min-h-screen bg-slate-50">{children}</div>;
  }

  return (
    <div className="h-screen overflow-hidden bg-white p-0 lg:p-3">
      <div className="flex h-full lg:h-[calc(100vh-1.5rem)] gap-0 lg:gap-3 overflow-hidden">
        <div className="hidden h-full lg:block">
          <Sidebar workshopRole={workshopRole} />
        </div>

        {mobileMenuOpen ? (
          <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true" aria-label="Navigace">
            <div
              className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]"
              onClick={() => setMobileMenuOpen(false)}
              aria-hidden="true"
            />
            <div className="relative z-10 h-full w-[260px] max-w-[82vw] shadow-xl">
              <Sidebar
                workshopRole={workshopRole}
                onNavigate={() => setMobileMenuOpen(false)}
                showCloseButton
                onClose={() => setMobileMenuOpen(false)}
              />
            </div>
          </div>
        ) : null}

        <div className="flex min-w-0 flex-1 flex-col gap-2 lg:gap-3">
          <div className="sticky top-0 lg:top-3 z-40 mechaniq-topbar border-b border-gray-100 bg-white lg:border-b-0">
            <TopBar onOpenMobileMenu={() => setMobileMenuOpen(true)} />
          </div>
          {subscriptionBanner ? (
            <div
              className={`mx-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-xs sm:mx-6 lg:mx-8 ${
                subscriptionBanner.kind === "read_only"
                  ? "border-rose-200 bg-rose-50 text-rose-900"
                  : subscriptionBanner.kind === "past_due"
                    ? "border-amber-200 bg-amber-50 text-amber-900"
                    : "border-brand-200 bg-brand-50 text-brand-900"
              }`}
            >
              <div className="flex items-start gap-2">
                {subscriptionBanner.kind === "read_only" ? (
                  <Lock className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                ) : subscriptionBanner.kind === "past_due" ? (
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                ) : (
                  <Clock3 className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />
                )}
                <div>
                  <span className="font-semibold">{subscriptionBanner.title}</span>
                  <span className="ml-1.5 opacity-90">{subscriptionBanner.description}</span>
                </div>
              </div>
              {workshopRole === "owner" ? (
                <Link
                  href="/dashboard/nastaveni#predplatne"
                  className="shrink-0 rounded-lg bg-brand-600 px-3 py-1.5 font-semibold text-white transition hover:bg-brand-700"
                >
                  {subscriptionBanner.kind === "past_due" ? "Aktualizovat platbu" : "Aktivovat tarif"}
                </Link>
              ) : null}
            </div>
          ) : null}
          <main className="flex-1 overflow-y-auto px-4 pt-2 pb-6 sm:px-6 lg:px-8 lg:pt-3">
            {children}
          </main>
        </div>
      </div>
      <GlobalSearch tenantUserId={tenantUserId} canAccessFinance={workshopRole !== "mechanic"} />
    </div>
  );
}
