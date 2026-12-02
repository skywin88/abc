"use client";

import { useCallback, useEffect, useState } from "react";

import { AuditLog } from "@/components/admin/AuditLog";
import { Dashboard } from "@/components/admin/Dashboard";
import { getUsersSummary, purgeAdminCache } from "@/components/admin/shared/admin-api";
import {
  hasAdminPerm,
  type AdminAuthUser,
  type AdminWorkspaceId,
  type UsersSummaryStats,
} from "@/components/admin/shared/admin-types";
import { RefreshIcon } from "@/components/admin/shared/AdminIcons";

interface OverviewWorkspaceProps {
  user: AdminAuthUser;
  writable: boolean;
  round: number;
  onNotify: (kind: "ok" | "err", text: string) => void;
  onRefresh: () => void;
  onNavigate: (workspace: AdminWorkspaceId) => void;
}

export function OverviewWorkspace({
  user,
  writable,
  round,
  onNotify,
  onRefresh,
  onNavigate,
}: OverviewWorkspaceProps) {
  const [summary, setSummary] = useState<UsersSummaryStats | null>(null);
  const [purging, setPurging] = useState(false);

  const canViewUsers = hasAdminPerm(user, "users", "view");
  const canEditKeys = hasAdminPerm(user, "system", "edit");
  const canPurgeCache =
    hasAdminPerm(user, "streaming", "delete") || hasAdminPerm(user, "system", "edit");

  useEffect(() => {
    if (!canViewUsers) return;
    let cancelled = false;

    async function loadSummary() {
      try {
        const stats = await getUsersSummary();
        if (!cancelled) setSummary(stats);
      } catch {
        // Bo qua loi tam thoi de van hien thi phan trang thai he thong.
      }
    }

    loadSummary();
    return () => {
      cancelled = true;
    };
  }, [canViewUsers, round]);

  const handlePurgeCache = useCallback(async () => {
    setPurging(true);
    try {
      const res = await purgeAdminCache("all");
      onNotify(
        "ok",
        res?.cleared?.length
          ? `Đã xoá ${res.cleared.length} vùng cache Caffeine (${res.cleared.join(", ")}).`
          : "Đã xoá sạch toàn bộ cache Caffeine.",
      );
      onRefresh();
    } catch (err) {
      onNotify("err", err instanceof Error ? err.message : "Không xoá được cache.");
    } finally {
      setPurging(false);
    }
  }, [onNotify, onRefresh]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface/75 px-5 py-4">
        <div>
          <h2 className="text-base font-bold text-fg">Bảng điều phối nhanh & Trạng thái hệ thống</h2>
          <p className="mt-0.5 text-xs text-muted">
            Theo dõi KPI người xem, trạng thái khoá kết nối TMDB / ZCloud và lịch sử thao tác quản trị.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canPurgeCache && (
            <button
              type="button"
              disabled={purging}
              onClick={() => void handlePurgeCache()}
              className="inline-flex h-9 items-center gap-2 rounded-full border border-border bg-chip px-4 text-xs font-semibold text-fg transition hover:border-brand/50 hover:bg-chip-hover disabled:opacity-45"
            >
              <RefreshIcon width={14} height={14} className={purging ? "animate-spin" : ""} />
              <span>{purging ? "Đang xoá cache…" : "Xoá toàn bộ Cache Caffeine"}</span>
            </button>
          )}
        </div>
      </div>

      {canViewUsers && (
        <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard
            label="Tổng tài khoản người xem"
            value={summary ? String(summary.totalUsers) : "—"}
            note={
              summary
                ? `${summary.onlineRecentCount} đang hoạt động (5p) · ${summary.verifiedCount} đã xác minh`
                : "Đang tải số liệu..."
            }
            onClick={() => onNavigate("users")}
          />
          <KpiCard
            label="Gói VIP đang hiệu lực"
            value={summary ? String(summary.activeVipCount) : "—"}
            note={summary ? `Tổng đã cấp VIP: ${summary.vipCount} tài khoản` : "Đang tải số liệu..."}
            accent="brand"
            onClick={() => onNavigate("users")}
          />
          <KpiCard
            label="Hỗ trợ & Cảnh báo"
            value={summary ? String(summary.unreadSupportCount) : "—"}
            note={
              summary
                ? `${summary.openTicketsCount} ticket đang mở · ${summary.warningCount} cảnh báo đã phát`
                : "Đang tải số liệu..."
            }
            accent={summary && summary.unreadSupportCount > 0 ? "warn" : undefined}
            onClick={() => onNavigate("users")}
          />
          <KpiCard
            label="Chặn IP & Tài khoản khoá"
            value={summary ? String(summary.blockedIpCount + summary.bannedCount) : "—"}
            note={
              summary
                ? `${summary.blockedIpCount} IP/Subnet · ${summary.bannedCount} khoá · ${summary.shadowbannedCount} shadowban`
                : "Đang tải số liệu..."
            }
            onClick={() => onNavigate("users")}
          />
        </section>
      )}

      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-fg">API Nguồn phim & Khoá tích hợp</h3>
        <Dashboard
          round={round}
          writable={writable}
          cookieAuth
          canEditKeys={canEditKeys}
          onSaved={(message) => {
            onNotify("ok", message);
            onRefresh();
          }}
        />
      </section>

      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-fg">Nhật ký thao tác gần đây</h3>
          {hasAdminPerm(user, "system", "view") && (
            <button
              type="button"
              onClick={() => onNavigate("system")}
              className="text-xs font-semibold text-brand hover:underline"
            >
              Mở Bảo mật & Audit đầy đủ
            </button>
          )}
        </div>
        <AuditLog round={round} limit={25} />
      </section>
    </div>
  );
}

function KpiCard({
  label,
  value,
  note,
  accent,
  onClick,
}: {
  label: string;
  value: string;
  note: string;
  accent?: "brand" | "warn";
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group rounded-2xl border border-border bg-surface/80 px-4 py-3.5 text-left transition hover:border-brand/45 hover:bg-surface-hover"
    >
      <p className="text-xs text-muted">{label}</p>
      <p
        className={`mt-1 text-2xl font-bold tabular-nums ${
          accent === "warn"
            ? "text-amber-400"
            : accent === "brand"
              ? "text-brand"
              : "text-fg"
        }`}
      >
        {value}
      </p>
      <p className="mt-1 text-xs text-muted group-hover:text-fg/80">{note}</p>
    </button>
  );
}
