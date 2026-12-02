/* Lucian UX/UI Prompt #041 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#041 */
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { useShell } from "@/components/layout/ShellContext";
import {
  ThinBrowseIcon,
  ThinHomeIcon,
  ThinSearchIcon,
  ThinSeriesIcon,
  ThinTrendingIcon,
} from "@/components/ui/icons";
import { avatarClass, initialOf, useProfile } from "@/lib/profile";

function isTabActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * Thanh dieu huong noi dang vien thuoc phia duoi tren mobile (< md),
 * thay the cho nut hamburger va ngan keo truot.
 */
export function MobileBottomNav() {
  const pathname = usePathname() || "/";
  const { openSearch, searchOpen } = useShell();
  const { profile } = useProfile();

  const homeActive = !searchOpen && isTabActive(pathname, "/");
  const searchActive = searchOpen || isTabActive(pathname, "/tim-kiem");
  const browseActive = !searchOpen && isTabActive(pathname, "/duyet");
  const trendingActive = !searchOpen && isTabActive(pathname, "/kham-pha");
  const seriesActive = !searchOpen && isTabActive(pathname, "/danh-sach/phim-bo");
  const profileActive = !searchOpen && isTabActive(pathname, "/ho-so");

  return (
    <nav
      aria-label="Điều hướng di động"
      className="ux mobile-bottom-pill fixed inset-x-3 bottom-[max(12px,env(safe-area-inset-bottom))] z-40 rounded-full border border-border bg-surface/88 px-2 py-1.5 backdrop-blur-xl md:hidden"
    >
      <ul className="m-0 grid list-none grid-cols-6 items-center gap-0.5 p-0">
        <li className="min-w-0">
          <Link
            href="/"
            aria-label="Trang chủ"
            aria-current={homeActive ? "page" : undefined}
            data-active={homeActive}
            className={`u041-item relative flex flex-col items-center justify-center gap-0.5 rounded-full py-1.5 text-[10px] font-semibold ${
              homeActive ? "bg-brand/18 text-brand" : "text-muted hover:text-fg"
            }`}
          >
            <span className="u041-icon">
              <ThinHomeIcon width={19} height={19} />
            </span>
            <span className="whitespace-nowrap text-[10px] font-semibold leading-none">
              Trang chủ
            </span>
            {homeActive && (
              <span aria-hidden="true" className="h-1 w-3 rounded-full bg-brand" />
            )}
          </Link>
        </li>

        <li className="min-w-0">
          <button
            type="button"
            onClick={openSearch}
            aria-label="Tìm kiếm"
            aria-pressed={searchActive}
            data-active={searchActive}
            className={`u041-item relative flex w-full flex-col items-center justify-center gap-0.5 rounded-full py-1.5 text-[10px] font-semibold ${
              searchActive ? "bg-brand/18 text-brand" : "text-muted hover:text-fg"
            }`}
          >
            <span className="u041-icon">
              <ThinSearchIcon width={19} height={19} />
            </span>
            <span className="whitespace-nowrap text-[10px] font-semibold leading-none">
              Tìm kiếm
            </span>
            {searchActive && (
              <span aria-hidden="true" className="h-1 w-3 rounded-full bg-brand" />
            )}
          </button>
        </li>

        <li className="min-w-0">
          <Link
            href="/duyet"
            aria-label="Kho phim"
            aria-current={browseActive ? "page" : undefined}
            data-active={browseActive}
            className={`u041-item relative flex flex-col items-center justify-center gap-0.5 rounded-full py-1.5 text-[10px] font-semibold ${
              browseActive ? "bg-brand/18 text-brand" : "text-muted hover:text-fg"
            }`}
          >
            <span className="u041-icon">
              <ThinBrowseIcon width={19} height={19} />
            </span>
            <span className="whitespace-nowrap text-[10px] font-semibold leading-none">
              Kho phim
            </span>
            {browseActive && (
              <span aria-hidden="true" className="h-1 w-3 rounded-full bg-brand" />
            )}
          </Link>
        </li>

        <li className="min-w-0">
          <Link
            href="/kham-pha"
            aria-label="Xu hướng"
            aria-current={trendingActive ? "page" : undefined}
            data-active={trendingActive}
            className={`u041-item relative flex flex-col items-center justify-center gap-0.5 rounded-full py-1.5 text-[10px] font-semibold ${
              trendingActive ? "bg-brand/18 text-brand" : "text-muted hover:text-fg"
            }`}
          >
            <span className="u041-icon">
              <ThinTrendingIcon width={19} height={19} />
            </span>
            <span className="whitespace-nowrap text-[10px] font-semibold leading-none">
              Xu hướng
            </span>
            {trendingActive && (
              <span aria-hidden="true" className="h-1 w-3 rounded-full bg-brand" />
            )}
          </Link>
        </li>

        <li className="min-w-0">
          <Link
            href="/danh-sach/phim-bo"
            aria-label="Phim bộ"
            aria-current={seriesActive ? "page" : undefined}
            data-active={seriesActive}
            className={`u041-item relative flex flex-col items-center justify-center gap-0.5 rounded-full py-1.5 text-[10px] font-semibold ${
              seriesActive ? "bg-brand/18 text-brand" : "text-muted hover:text-fg"
            }`}
          >
            <span className="u041-icon">
              <ThinSeriesIcon width={19} height={19} />
            </span>
            <span className="whitespace-nowrap text-[10px] font-semibold leading-none">
              Phim bộ
            </span>
            {seriesActive && (
              <span aria-hidden="true" className="h-1 w-3 rounded-full bg-brand" />
            )}
          </Link>
        </li>

        <li className="min-w-0">
          <Link
            href="/ho-so"
            aria-label="Cá nhân"
            aria-current={profileActive ? "page" : undefined}
            data-active={profileActive}
            className={`u041-item relative flex flex-col items-center justify-center gap-0.5 rounded-full py-1.5 text-[10px] font-semibold ${
              profileActive ? "bg-brand/18 text-brand" : "text-muted hover:text-fg"
            }`}
          >
            <span
              suppressHydrationWarning
              className={`u041-icon grid size-5 place-items-center rounded-full text-[10px] font-bold ring-1 ring-white/20 ${avatarClass(profile.color)}`}
            >
              {initialOf(profile.name)}
            </span>
            <span className="whitespace-nowrap text-[10px] font-semibold leading-none">
              Cá nhân
            </span>
            {profileActive && (
              <span aria-hidden="true" className="h-1 w-3 rounded-full bg-brand" />
            )}
          </Link>
        </li>
      </ul>
    </nav>
  );
}
