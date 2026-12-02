/* Lucian UX/UI Prompt #040 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#040 */
"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";

import { useShell } from "@/components/layout/ShellContext";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
  DatabaseIcon,
  FilmIcon,
  FilmReelIcon,
  LogOutIcon,
  MenuIcon,
  MoonIcon,
  SunIcon,
  ThinWatchTogetherIcon,
} from "@/components/ui/icons";

import {
  hasAdminPerm,
  roleDisplayLabel,
  type AdminAuthUser,
  type AdminWorkspaceId,
} from "../shared/admin-types";
import {
  ExternalLinkIcon,
  LayoutGridIcon,
  LockIcon,
  MegaphoneIcon,
  RefreshIcon,
  ShieldIcon,
  SparklesIcon,
  SupportChatIcon,
  UsersDirectoryIcon,
} from "../shared/AdminIcons";

export interface WorkspaceDefinition {
  id: AdminWorkspaceId;
  label: string;
  shortLabel: string;
  description: string;
  badge?: string;
  icon: ReactNode;
}

export const ADMIN_WORKSPACES: WorkspaceDefinition[] = [
  {
    id: "overview",
    label: "Tổng quan & Hệ thống",
    shortLabel: "Tổng quan",
    description: "KPI vận hành, trạng thái khoá tích hợp, xoá cache và nhật ký hệ thống.",
    icon: <LayoutGridIcon />,
  },
  {
    id: "studio",
    label: "Hero & Bố cục",
    shortLabel: "Hero & Bố cục",
    description: "Thiết lập giao diện thương hiệu, thanh thông báo và bảo trì toàn trang.",
    badge: "#1",
    icon: <SparklesIcon />,
  },
  {
    id: "ads",
    label: "Quảng cáo đè & Banner",
    shortLabel: "Quảng cáo",
    description: "Công tắc tổng, danh sách vị trí quảng cáo và kiểm tra hiển thị trực tiếp.",
    icon: <MegaphoneIcon />,
  },
  {
    id: "movies",
    label: "Kho phim & Nội dung",
    shortLabel: "Kho phim",
    description: "Tìm kiếm phim liên nguồn, ghim nổi bật, ẩn phim và gắn nhãn hiển thị.",
    icon: <FilmIcon width={20} height={20} />,
  },
  {
    id: "streaming",
    label: "Máy chủ & Lọc HLS",
    shortLabel: "Máy chủ & HLS",
    description: "Quản lý nguồn phát tuỳ biến, đồng bộ cache và rule xoá quảng cáo M3U8.",
    icon: <DatabaseIcon width={20} height={20} />,
  },
  {
    id: "rooms",
    label: "Xem Chung & Cộng đồng",
    shortLabel: "Xem Chung",
    description: "Khu vực điều phối phòng Xem Chung và báo cáo cộng đồng (mở khoá Pha 3).",
    icon: <ThinWatchTogetherIcon width={20} height={20} />,
  },
  {
    id: "users",
    label: "Người dùng & RBAC",
    shortLabel: "Người dùng",
    description: "Danh bạ tài khoản, nhật ký xem, chặn IP/Subnet, hộp thư hỗ trợ và cảnh báo.",
    icon: <UsersDirectoryIcon />,
  },
  {
    id: "system",
    label: "SEO, Tường lửa & Cài đặt",
    shortLabel: "Hệ thống",
    description: "Ma trận phân quyền RBAC, tài khoản nhân sự, slug bí mật, IP Whitelist & Audit.",
    icon: <ShieldIcon />,
  },
];

interface AdminWorkspaceShellProps {
  user: AdminAuthUser;
  activeWorkspace: AdminWorkspaceId;
  unreadSupportCount: number;
  toast: { kind: "ok" | "err"; text: string } | null;
  onDismissToast: () => void;
  onSelectWorkspace: (id: AdminWorkspaceId) => void;
  onRefresh: () => void;
  onLogout: () => void;
  children: ReactNode;
}

export function AdminWorkspaceShell({
  user,
  activeWorkspace,
  unreadSupportCount,
  toast,
  onDismissToast,
  onSelectWorkspace,
  onRefresh,
  onLogout,
  children,
}: AdminWorkspaceShellProps) {
  const { theme, toggleTheme } = useShell();
  const [sidebarWide, setSidebarWide] = useState(true);
  const [mobileOpen, setMobileOpen] = useState(false);

  const activeDef = useMemo(
    () => ADMIN_WORKSPACES.find((w) => w.id === activeWorkspace) ?? ADMIN_WORKSPACES[0],
    [activeWorkspace],
  );

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen]);

  const handleSelect = useCallback(
    (id: AdminWorkspaceId, permitted: boolean) => {
      if (!permitted) return;
      onSelectWorkspace(id);
      setMobileOpen(false);
    },
    [onSelectWorkspace],
  );

  const navItems = useMemo(
    () =>
      ADMIN_WORKSPACES.map((item, idx) => ({
        ...item,
        index: idx,
        permitted: hasAdminPerm(user, item.id, "view"),
      })),
    [user],
  );

  return (
    <div className="flex min-h-screen bg-canvas text-fg">
      {/* Desktop Expanding Side Rail (Lucian #040) */}
      <aside
        aria-label="Điều hướng quản trị"
        className={`u040-admin-rail sticky top-0 hidden h-screen shrink-0 flex-col border-r border-border bg-surface/90 px-2.5 py-4 backdrop-blur-xl md:flex ${
          sidebarWide ? "is-wide" : ""
        }`}
      >
        <div className="mb-4 flex items-center justify-between gap-2 px-1.5">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand text-brand-fg shadow-md shadow-brand/20">
              <FilmReelIcon width={20} height={20} />
            </span>
            <div className="u040-admin-label min-w-0">
              <p className="truncate text-xs font-extrabold uppercase tracking-[0.18em] text-fg">
                RapPhim
              </p>
              <p className="truncate text-[10px] font-semibold uppercase tracking-wider text-brand">
                Admin Center
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setSidebarWide((prev) => !prev)}
            aria-expanded={sidebarWide}
            aria-label={sidebarWide ? "Thu gọn thanh bên" : "Mở rộng thanh bên"}
            className="grid size-8 shrink-0 place-items-center rounded-lg border border-border bg-canvas/70 text-muted transition hover:border-brand/40 hover:text-fg"
          >
            {sidebarWide ? <ChevronLeftIcon width={16} height={16} /> : <ChevronRightIcon width={16} height={16} />}
          </button>
        </div>

        <nav className="no-scrollbar flex-1 space-y-1 overflow-y-auto overflow-x-hidden py-1">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              disabled={!item.permitted}
              aria-current={activeWorkspace === item.id ? "page" : undefined}
              title={
                item.permitted
                  ? item.label
                  : `${item.label} — Tài khoản hiện tại không có quyền xem`
              }
              onClick={() => handleSelect(item.id, item.permitted)}
              style={{ "--i": item.index } as React.CSSProperties}
              className={`u040-admin-item text-left text-xs font-semibold ${
                item.permitted
                  ? "text-muted hover:bg-surface-hover hover:text-fg"
                  : "cursor-not-allowed opacity-40"
              }`}
            >
              <span className="relative shrink-0">{item.icon}</span>
              <span className="u040-admin-label flex min-w-0 flex-1 items-center justify-between gap-2">
                <span className="truncate">{item.shortLabel}</span>
                {!item.permitted ? (
                  <LockIcon width={13} height={13} className="shrink-0 text-muted" />
                ) : item.id === "users" && unreadSupportCount > 0 ? (
                  <span className="rounded-full bg-red-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                    {unreadSupportCount}
                  </span>
                ) : item.badge ? (
                  <span className="rounded-full bg-brand/20 px-1.5 py-0.5 text-[10px] font-bold text-brand">
                    {item.badge}
                  </span>
                ) : null}
              </span>
            </button>
          ))}
        </nav>

        <div className="mt-3 rounded-2xl border border-border bg-canvas/70 p-2.5">
          <div className="flex items-center gap-2.5">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand/20 text-xs font-bold uppercase text-brand">
              {(user.displayName || user.actor || "A").slice(0, 2)}
            </span>
            <div className="u040-admin-label min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-fg">{user.displayName}</p>
              <p className="truncate text-[11px] text-brand">{roleDisplayLabel(user.role)}</p>
            </div>
          </div>
        </div>
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            onClick={() => setMobileOpen(false)}
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            aria-hidden="true"
          />
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col border-r border-border bg-surface p-4 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="grid size-9 place-items-center rounded-xl bg-brand text-brand-fg">
                  <FilmReelIcon width={18} height={18} />
                </span>
                <div>
                  <p className="text-xs font-extrabold uppercase tracking-widest text-fg">RapPhim</p>
                  <p className="text-[10px] font-semibold text-brand">8 Không gian quản trị</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Đóng menu"
                className="grid size-8 place-items-center rounded-full bg-chip text-fg"
              >
                <CloseIcon width={16} height={16} />
              </button>
            </div>

            <nav className="flex-1 space-y-1 overflow-y-auto">
              {navItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  disabled={!item.permitted}
                  onClick={() => handleSelect(item.id, item.permitted)}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left text-xs font-semibold transition ${
                    activeWorkspace === item.id
                      ? "bg-brand/15 text-fg ring-1 ring-brand/40"
                      : item.permitted
                        ? "text-muted hover:bg-surface-hover hover:text-fg"
                        : "cursor-not-allowed opacity-40"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    {item.icon}
                    <span>{item.label}</span>
                  </span>
                  {!item.permitted ? (
                    <LockIcon width={13} height={13} />
                  ) : item.id === "users" && unreadSupportCount > 0 ? (
                    <span className="rounded-full bg-red-500 px-1.5 py-0.5 text-[10px] text-white">
                      {unreadSupportCount}
                    </span>
                  ) : null}
                </button>
              ))}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-border bg-canvas/85 px-4 py-3 backdrop-blur-xl sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                aria-label="Mở menu quản trị"
                className="grid size-9 shrink-0 place-items-center rounded-xl border border-border bg-surface text-fg md:hidden"
              >
                <MenuIcon width={18} height={18} />
              </button>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h1 className="truncate text-base font-bold text-fg sm:text-lg">
                    {activeDef.label}
                  </h1>
                  {activeDef.badge && (
                    <span className="rounded-full bg-brand/15 px-2 py-0.5 text-[10px] font-bold text-brand">
                      Trọng tâm {activeDef.badge}
                    </span>
                  )}
                </div>
                <p className="hidden truncate text-xs text-muted sm:block">{activeDef.description}</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {unreadSupportCount > 0 && hasAdminPerm(user, "users", "view") && (
                <button
                  type="button"
                  onClick={() => onSelectWorkspace("users")}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/15 px-3 text-xs font-semibold text-amber-300 transition hover:bg-amber-500/25"
                >
                  <SupportChatIcon width={14} height={14} />
                  <span>{unreadSupportCount} hỗ trợ mới</span>
                </button>
              )}

              <span className="hidden items-center gap-1.5 rounded-full border border-brand/35 bg-brand/10 px-3 py-1 text-xs font-semibold text-brand lg:inline-flex">
                <span>{user.displayName}</span>
                <span className="opacity-70">·</span>
                <span>{roleDisplayLabel(user.role)}</span>
              </span>

              <button
                type="button"
                onClick={toggleTheme}
                aria-label="Đổi giao diện sáng/tối"
                title={theme === "dark" ? "Chế độ sáng" : "Chế độ tối"}
                className="grid size-9 place-items-center rounded-full border border-border bg-surface text-fg transition hover:bg-surface-hover"
              >
                <span className="icon-when-dark">
                  <SunIcon width={16} height={16} />
                </span>
                <span className="icon-when-light">
                  <MoonIcon width={16} height={16} />
                </span>
              </button>

              <Link
                href="/"
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-surface px-3 text-xs font-semibold text-fg transition hover:border-brand/40 hover:bg-surface-hover"
              >
                <ExternalLinkIcon width={14} height={14} />
                <span className="hidden sm:inline">Mở trang chủ</span>
              </Link>

              <button
                type="button"
                onClick={onRefresh}
                aria-label="Làm mới dữ liệu"
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-surface px-3 text-xs font-semibold text-fg transition hover:border-brand/40 hover:bg-surface-hover"
              >
                <RefreshIcon width={14} height={14} />
                <span className="hidden sm:inline">Làm mới</span>
              </button>

              <button
                type="button"
                onClick={onLogout}
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-surface px-3 text-xs font-semibold text-muted transition hover:border-red-500/40 hover:text-red-400"
              >
                <LogOutIcon width={14} height={14} />
                <span className="hidden sm:inline">Đăng xuất</span>
              </button>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {toast && (
            <div
              role="status"
              className={`mb-5 flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs font-medium ${
                toast.kind === "ok"
                  ? "border-brand/45 bg-brand/12 text-fg"
                  : "border-red-500/45 bg-red-500/10 text-red-300"
              }`}
            >
              <span>{toast.text}</span>
              <button
                type="button"
                onClick={onDismissToast}
                className="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold underline"
              >
                Đóng
              </button>
            </div>
          )}

          {children}
        </main>
      </div>
    </div>
  );
}
