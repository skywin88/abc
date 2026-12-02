/* Lucian UX/UI Prompt #040 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#040 */
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { useViewerSession } from "@/components/auth/ViewerSessionProvider";
import { useSiteRuntime } from "@/components/ads/SiteRuntimeProvider";
import { MobileBottomNav } from "@/components/layout/MobileBottomNav";
import { useShell } from "@/components/layout/ShellContext";
import {
  BookmarkIcon,
  FilmReelIcon,
  HistoryIcon,
  LogOutIcon,
  MoonIcon,
  SunIcon,
  ThinAnimeIcon,
  ThinBellIcon,
  ThinBrowseIcon,
  ThinHomeIcon,
  ThinMovieIcon,
  ThinSearchIcon,
  ThinSeriesIcon,
  ThinShortFilmIcon,
  ThinTrendingIcon,
  ThinWatchTogetherIcon,
  TvShowIcon,
} from "@/components/ui/icons";
import { useFavorites, useWatchHistory } from "@/lib/library";
import { useNotifications } from "@/lib/notifications";
import { avatarClass, initialOf, useProfile } from "@/lib/profile";

interface NavItem {
  href: string;
  label: string;
  icon: ReactNode;
  badge?: string;
}

const MAIN_NAV: NavItem[] = [
  { href: "/", label: "TRANG CHỦ", icon: <ThinHomeIcon /> },
  { href: "/tim-kiem", label: "TÌM KIẾM", icon: <ThinSearchIcon /> },
  { href: "/danh-sach/phim-le", label: "PHIM LẺ", icon: <ThinMovieIcon /> },
  { href: "/danh-sach/phim-bo", label: "PHIM BỘ", icon: <ThinSeriesIcon /> },
  { href: "/danh-sach/hoat-hinh", label: "ANIME", icon: <ThinAnimeIcon /> },
  { href: "/danh-sach/tv-shows", label: "PHIM NGẮN", icon: <ThinShortFilmIcon /> },
  { href: "/kham-pha", label: "XU HƯỚNG", icon: <ThinTrendingIcon /> },
  { href: "/duyet", label: "KHO PHIM", icon: <ThinBrowseIcon /> },
  {
    href: "/xem-chung",
    label: "XEM CHUNG",
    icon: <ThinWatchTogetherIcon />,
  },
];

/**
 * Floating Left Sidebar OTT: mac dinh thu gon thanh icon rail 72px,
 * truot mo rong kem nen kinh mo + gradient khi hover hoac focus.
 * Tren mobile hien thanh noi toi gian phia tren + thanh dieu huong duoi dang vien thuoc.
 */
export function Sidebar() {
  const pathname = usePathname() || "/";
  const isAdminRoute = pathname.startsWith("/admin") || pathname.startsWith("/cms");
  const { openSearch, theme, toggleTheme } = useShell();
  const { site } = useSiteRuntime();
  const { unreadCount } = useNotifications();
  const { favorites } = useFavorites();
  const { history } = useWatchHistory();
  const { profile } = useProfile();
  const { mode, user, logout } = useViewerSession();
  const accountLabel =
    mode === "guest" ? "Tài khoản Khách" : (user?.email ?? "Thành viên");

  const libraryLinks: NavItem[] = [
    {
      href: "/dang-xem",
      label: "ĐANG XEM",
      icon: <HistoryIcon width={20} height={20} />,
      badge: history.length > 0 ? String(history.length) : undefined,
    },
    {
      href: "/da-luu",
      label: "ĐÃ LƯU",
      icon: <BookmarkIcon width={20} height={20} />,
      badge: favorites.length > 0 ? String(favorites.length) : undefined,
    },
    {
      href: "/truyen-hinh",
      label: "TRUYỀN HÌNH",
      icon: <TvShowIcon width={20} height={20} />,
    },
  ];

  return (
    <>
      {/* Thanh dieu huong noi phia duoi tren mobile (<768px) */}
      {!isAdminRoute && <MobileBottomNav />}

      {/* Floating Left Sidebar tren desktop: icon rail 72px kinh mo, mo rong muot khi hover. */}
      <aside
        aria-label="Điều hướng chính"
        className="ux u040-rail group/rail fixed bottom-0 left-0 top-0 z-40 hidden flex-col overflow-hidden py-4 md:flex"
      >
        {/* Logo tren cung */}
        <Link
          href="/"
          aria-label={`${site.siteName} - Trang chủ`}
          className="mb-5 flex h-11 shrink-0 items-center gap-3.5 px-[18px]"
        >
          <span className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-xl bg-brand text-brand-fg shadow-lg shadow-brand/20">
            {site.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={site.logoUrl} alt={site.siteName} className="size-full object-cover" />
            ) : (
              <FilmReelIcon width={20} height={20} />
            )}
          </span>
          <span className="u040-label whitespace-nowrap text-base font-extrabold uppercase tracking-[0.2em] text-fg">
            {site.siteName}
          </span>
        </Link>

        {/* Danh muc chinh */}
        <nav className="no-scrollbar flex-1 space-y-1 overflow-y-auto px-2.5">
          {MAIN_NAV.map((item, idx) => {
            const active = isActive(pathname, item.href);
            const style = { "--i": idx } as React.CSSProperties;

            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                title={item.label}
                style={style}
                className={`relative flex h-11 items-center gap-4 rounded-xl px-3.5 transition focus-visible:outline-2 focus-visible:outline-brand ${
                  active
                    ? "bg-brand/15 text-brand"
                    : "text-fg/75 hover:bg-surface-hover/80 hover:text-fg"
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 top-2.5 bottom-2.5 w-1 rounded-r-full bg-brand"
                  />
                )}
                <span className="shrink-0">{item.icon}</span>
                <span className="u040-label whitespace-nowrap text-[12px] font-semibold tracking-[0.08em]">
                  {item.label}
                </span>
              </Link>
            );
          })}

          <div className="my-2.5 px-2">
            <hr className="border-border" />
          </div>

          {libraryLinks.map((item, idx) => {
            const active = isActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                title={item.label}
                style={{ "--i": MAIN_NAV.length + idx } as React.CSSProperties}
                className={`relative flex h-10 items-center gap-4 rounded-xl px-3.5 transition focus-visible:outline-2 focus-visible:outline-brand ${
                  active
                    ? "bg-brand/15 text-brand"
                    : "text-muted hover:bg-surface-hover/80 hover:text-fg"
                }`}
              >
                <span className="shrink-0">{item.icon}</span>
                <span className="u040-label flex flex-1 items-center justify-between whitespace-nowrap text-[11px] font-semibold tracking-[0.08em]">
                  <span>{item.label}</span>
                  {item.badge && (
                    <span
                      suppressHydrationWarning
                      className="rounded-full bg-chip px-2 py-0.5 text-[10px] text-fg"
                    >
                      {item.badge}
                    </span>
                  )}
                </span>
              </Link>
            );
          })}
        </nav>

        {/* Duoi cung: Thong bao + Ho so + nut doi giao dien / CMS */}
        <div className="mt-2 space-y-1 border-t border-border px-2.5 pt-3">
          <Link
            href="/thong-bao"
            aria-current={isActive(pathname, "/thong-bao") ? "page" : undefined}
            title="Thông báo"
            className={`relative flex h-11 items-center gap-4 rounded-xl px-3.5 transition ${
              isActive(pathname, "/thong-bao")
                ? "bg-brand/15 text-brand"
                : "text-fg/80 hover:bg-surface-hover/80 hover:text-fg"
            }`}
          >
            <span className="relative shrink-0">
              <ThinBellIcon />
              {unreadCount > 0 && (
                <span
                  suppressHydrationWarning
                  className="absolute -right-1 -top-1 grid min-w-4 place-items-center rounded-full bg-brand px-1 text-[10px] font-bold leading-4 text-brand-fg"
                >
                  {unreadCount > 9 ? "9+" : unreadCount}
                </span>
              )}
            </span>
            <span className="u040-label whitespace-nowrap text-[12px] font-semibold tracking-[0.06em]">
              Thông báo
            </span>
          </Link>

          <Link
            href="/ho-so"
            onClick={(event) => {
              if (event.detail > 0) event.currentTarget.blur();
            }}
            aria-current={isActive(pathname, "/ho-so") ? "page" : undefined}
            title={profile.name}
            className={`flex h-11 items-center gap-3.5 rounded-xl px-2.5 transition ${
              isActive(pathname, "/ho-so")
                ? "bg-brand/15 text-brand"
                : "text-fg/85 hover:bg-surface-hover/80 hover:text-fg"
            }`}
          >
            <span
              suppressHydrationWarning
              className={`grid size-8 shrink-0 place-items-center rounded-full text-xs font-bold ring-1 ring-white/20 ${avatarClass(profile.color)}`}
            >
              {initialOf(profile.name)}
            </span>
            <span className="u040-label min-w-0 flex-1 whitespace-nowrap">
              <span className="block truncate text-xs font-semibold text-fg" suppressHydrationWarning>
                {profile.name}
              </span>
              <span className="block truncate text-[10px] text-muted" suppressHydrationWarning>
                {accountLabel}
              </span>
            </span>
          </Link>

          <button
            type="button"
            onClick={() => void logout()}
            title={mode === "guest" ? "Thoát phiên khách" : "Đăng xuất"}
            aria-label={mode === "guest" ? "Thoát phiên khách" : "Đăng xuất"}
            className="flex h-10 w-full items-center gap-4 rounded-xl px-3.5 text-red-400 transition hover:bg-red-500/15 focus-visible:outline-2 focus-visible:outline-brand"
          >
            <LogOutIcon width={18} height={18} className="shrink-0" />
            <span className="u040-label whitespace-nowrap text-xs font-semibold">
              {mode === "guest" ? "Thoát phiên khách" : "Đăng xuất"}
            </span>
          </button>

          <div className="flex items-center gap-1.5 pt-1">
            <button
              type="button"
              onClick={openSearch}
              title="Tìm kiếm nhanh (Ctrl+K)"
              className="flex h-9 flex-1 items-center gap-3 rounded-xl px-3 text-xs text-muted transition hover:bg-surface-hover/80 hover:text-fg"
            >
              <ThinSearchIcon width={16} height={16} className="shrink-0" />
              <span className="u040-label whitespace-nowrap text-[11px]">
                Tìm nhanh <kbd className="ml-1 rounded border border-border px-1 text-[10px]">/</kbd>
              </span>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              title={theme === "dark" ? "Chuyển chế độ sáng" : "Chuyển chế độ tối"}
              aria-label="Đổi giao diện sáng/tối"
              className="u040-label grid size-9 shrink-0 place-items-center rounded-xl text-muted transition hover:bg-surface-hover/80 hover:text-fg"
            >
              <span className="icon-when-dark">
                <SunIcon width={16} height={16} />
              </span>
              <span className="icon-when-light">
                <MoonIcon width={16} height={16} />
              </span>
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}

function isActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}
