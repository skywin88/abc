"use client";

import { usePathname, useSelectedLayoutSegments } from "next/navigation";
import { Suspense, type ReactNode } from "react";

import { GlobalLayoutChrome } from "@/components/ads/PlacementSlot";
import { SiteRuntimeProvider } from "@/components/ads/SiteRuntimeProvider";
import { ViewerSessionProvider } from "@/components/auth/ViewerSessionProvider";
import { BackToTopButton } from "@/components/layout/BackToTopButton";
import { QuickSearchModal } from "@/components/layout/QuickSearchModal";
import { ShellProvider } from "@/components/layout/ShellContext";
import { Sidebar } from "@/components/layout/Sidebar";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { ViewerAlertsMount } from "@/components/layout/ViewerAlertsMount";
import type { Taxonomy } from "@/lib/types";

interface AppShellProps {
  categories: Taxonomy[];
  countries: Taxonomy[];
  children: ReactNode;
}

/**
 * Khung ung dung OTT: bo thanh header dac kieu YouTube, dung thanh dieu huong
 * doc noi ben trai (icon rail 72px mo rong khi hover) va chua le an toan cho noi dung.
 * Tren /login, /admin, /cms (va route nhom (admin)) an hoan toan Sidebar cong khai,
 * quang cao, chan trang va le trai 72px de (admin)/layout.tsx tu quan ly workspace rieng.
 */
export function AppShell(props: AppShellProps) {
  const { children } = props;
  const pathname = usePathname() || "/";
  const segments = useSelectedLayoutSegments();
  const isAuthGate = pathname === "/login";
  const isAdminRoute =
    segments[0] === "(admin)" ||
    segments[0] === "admin" ||
    pathname.startsWith("/admin") ||
    pathname.startsWith("/cms");
  const showPublicChrome = !isAuthGate && !isAdminRoute;

  return (
    <ShellProvider>
      <ViewerSessionProvider>
        <SiteRuntimeProvider>
          {showPublicChrome && <Sidebar />}
          {showPublicChrome && <GlobalLayoutChrome />}
          {showPublicChrome && (
            <Suspense fallback={null}>
              <QuickSearchModal />
            </Suspense>
          )}
          <main
            className={
              showPublicChrome
                ? "flex min-h-screen flex-col pb-24 md:pb-0 md:pl-[72px]"
                : "min-h-screen"
            }
          >
            {showPublicChrome ? (
              <>
                <div className="flex-1">{children}</div>
                <SiteFooter />
              </>
            ) : (
              children
            )}
          </main>
          {showPublicChrome && <ViewerAlertsMount />}
          {showPublicChrome && <BackToTopButton />}
        </SiteRuntimeProvider>
      </ViewerSessionProvider>
    </ShellProvider>
  );
}
