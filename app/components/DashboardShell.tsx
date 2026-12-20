"use client";

import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { GlobalSearch } from "@/components/ui/global-search";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";

export function DashboardShell({
  children,
  workshopRole = "owner",
}: {
  children: ReactNode;
  workshopRole?: "owner" | "advisor" | "mechanic";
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
          <main className="flex-1 overflow-y-auto px-4 pt-2 pb-6 sm:px-6 lg:px-8 lg:pt-3">
            {children}
          </main>
        </div>
      </div>
      <GlobalSearch />
    </div>
  );
}
