"use client";

import { useEffect, useState } from "react";

import { SearchIcon } from "@/components/ui/icons";
import { relativeTime } from "@/lib/format";

import { RbacMatrixPanel } from "../rbac/RbacMatrixPanel";
import { getUsersSummary, listAdminUsers } from "../shared/admin-api";
import {
  hasAdminPerm,
  type AdminAuthUser,
  type AdminUserSummary,
  type PageMeta,
  type UsersSummaryStats,
} from "../shared/admin-types";
import { IpBanPanel } from "./IpBanPanel";
import { SupportInboxPanel } from "./SupportInboxPanel";
import { UserDetailDrawer } from "./UserDetailDrawer";

type UsersSubTab = "directory" | "ip-bans" | "support" | "rbac";
type DirectoryFilter = "all" | "vip" | "free" | "temporary" | "permanent" | "shadowban";

interface UsersWorkspaceProps {
  user: AdminAuthUser;
  round: number;
  onNotify: (kind: "ok" | "err", text: string) => void;
  onRefresh: () => void;
}

export function UsersWorkspace({ user, round, onNotify, onRefresh }: UsersWorkspaceProps) {
  const [subTab, setSubTab] = useState<UsersSubTab>("directory");
  const [summary, setSummary] = useState<UsersSummaryStats | null>(null);
  const [searchInput, setSearchInput] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [filter, setFilter] = useState<DirectoryFilter>("all");
  const [page, setPage] = useState(1);
  const [users, setUsers] = useState<AdminUserSummary[] | null>(null);
  const [meta, setMeta] = useState<PageMeta | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedShortId, setSelectedShortId] = useState<string | null>(null);

  const canViewSystem = hasAdminPerm(user, "system", "view");

  useEffect(() => {
    let cancelled = false;
    async function loadSummary() {
      try {
        const stats = await getUsersSummary();
        if (!cancelled) setSummary(stats);
      } catch {
        // Bo qua loi thong ke nhanh.
      }
    }
    loadSummary();
    return () => {
      cancelled = true;
    };
  }, [round]);

  useEffect(() => {
    if (subTab !== "directory") return;
    let cancelled = false;

    async function loadDirectory() {
      try {
        const tier = filter === "vip" || filter === "free" ? filter : undefined;
        const banStatus =
          filter === "temporary" || filter === "permanent" || filter === "shadowban"
            ? filter
            : undefined;
        const data = await listAdminUsers({
          q: appliedQuery,
          tier,
          banStatus,
          page,
          size: 20,
        });
        if (cancelled) return;
        setUsers(data.items);
        setMeta(data.meta);
        setError(null);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Không tải được danh bạ người dùng.");
        }
      }
    }

    loadDirectory();
    return () => {
      cancelled = true;
    };
  }, [appliedQuery, filter, page, round, subTab]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["directory", "Danh sách người dùng"],
              ["ip-bans", `Chặn IP / Subnet${summary ? ` (${summary.blockedIpCount})` : ""}`],
              [
                "support",
                `Hỗ trợ & Cảnh báo${summary && summary.unreadSupportCount > 0 ? ` (${summary.unreadSupportCount})` : ""}`,
              ],
              ...(canViewSystem ? ([["rbac", "Phân quyền RBAC"]] as const) : []),
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={`rounded-full px-4 py-2 text-xs font-semibold transition ${
                subTab === id
                  ? "bg-brand text-brand-fg shadow-sm"
                  : "border border-border bg-surface text-muted hover:border-brand/40 hover:text-fg"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {summary && (
          <div className="flex flex-wrap gap-2 text-[11px] text-muted">
            <span className="rounded-full bg-surface px-3 py-1">
              Tổng: <strong className="text-fg">{summary.totalUsers}</strong>
            </span>
            <span className="rounded-full bg-surface px-3 py-1">
              VIP hiệu lực: <strong className="text-brand">{summary.activeVipCount}</strong>
            </span>
            <span className="rounded-full bg-surface px-3 py-1">
              Online (5p): <strong className="text-emerald-400">{summary.onlineRecentCount}</strong>
            </span>
          </div>
        )}
      </div>

      {subTab === "directory" && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface/80 p-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setPage(1);
                setAppliedQuery(searchInput);
              }}
              className="flex min-w-[260px] flex-1 gap-2"
            >
              <div className="relative flex-1">
                <SearchIcon
                  width={15}
                  height={15}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"
                />
                <input
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Tìm USR-XXXXXX, email, tên hoặc địa chỉ IP..."
                  className="w-full rounded-xl border border-border bg-canvas py-2 pl-9 pr-3 text-xs text-fg outline-none focus:border-brand/60"
                />
              </div>
              <button
                type="submit"
                className="rounded-xl bg-brand px-4 py-2 text-xs font-bold text-brand-fg hover:brightness-110"
              >
                Tìm kiếm
              </button>
            </form>

            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ["all", "Tất cả"],
                  ["vip", "VIP"],
                  ["free", "Free"],
                  ["temporary", "Tạm khoá"],
                  ["permanent", "Khoá vĩnh viễn"],
                  ["shadowban", "Shadowban"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setFilter(id);
                    setPage(1);
                  }}
                  className={`rounded-full px-3 py-1.5 text-[11px] font-semibold transition ${
                    filter === id
                      ? "bg-chip-active text-chip-active-fg"
                      : "bg-chip text-muted hover:text-fg"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {error ? (
            <p className="rounded-2xl border border-red-500/40 bg-red-500/10 p-4 text-xs text-red-300">
              {error}
            </p>
          ) : !users ? (
            <div className="skeleton h-64 rounded-2xl" />
          ) : users.length === 0 ? (
            <div className="rounded-2xl border border-border bg-surface/60 p-8 text-center text-xs text-muted">
              Không tìm thấy người dùng nào khớp điều kiện lọc.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-border bg-surface/80">
              <table className="w-full min-w-[780px] text-left text-xs">
                <thead className="border-b border-border bg-canvas/60 text-[11px] uppercase tracking-wider text-muted">
                  <tr>
                    <th className="px-4 py-3">ShortID</th>
                    <th className="px-4 py-3">Người dùng & Email</th>
                    <th className="px-4 py-3">Hạng</th>
                    <th className="px-4 py-3">Trạng thái</th>
                    <th className="px-4 py-3">IP / Thiết bị</th>
                    <th className="px-4 py-3 text-right">Hoạt động cuối</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {users.map((item) => (
                    <tr
                      key={item.shortId}
                      onClick={() => setSelectedShortId(item.shortId)}
                      className="cursor-pointer transition hover:bg-surface-hover/70"
                    >
                      <td className="px-4 py-3 font-mono font-bold text-brand">{item.shortId}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-fg">{item.name}</span>
                          {item.verified && (
                            <span className="rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-400">
                              ✓
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-muted">{item.email || "—"}</p>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                            item.vipActive
                              ? "bg-amber-500/20 text-amber-300"
                              : item.tier === "vip"
                                ? "bg-chip text-muted"
                                : "bg-chip text-fg/80"
                          }`}
                        >
                          {item.vipActive ? "VIP" : item.tier === "vip" ? "VIP (Hết hạn)" : "FREE"}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <BanBadge status={item.banStatus} />
                      </td>
                      <td className="px-4 py-3 text-muted">
                        <p className="font-mono text-[11px] text-fg">{item.currentIp || "—"}</p>
                        <p className="text-[10px]">
                          {item.currentGeo || "—"} · {item.currentDevice || "—"}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-right text-muted" suppressHydrationWarning>
                        {item.lastSeenAt ? relativeTime(item.lastSeenAt) : "Chưa online"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {meta && meta.totalPages > 1 && (
            <div className="flex items-center justify-between text-xs text-muted">
              <span>
                Trang {meta.page} / {meta.totalPages} · Tổng {meta.totalItems} tài khoản
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={meta.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="rounded-full border border-border bg-surface px-3.5 py-1.5 font-semibold text-fg disabled:opacity-40"
                >
                  Trang trước
                </button>
                <button
                  type="button"
                  disabled={meta.page >= meta.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="rounded-full border border-border bg-surface px-3.5 py-1.5 font-semibold text-fg disabled:opacity-40"
                >
                  Trang sau
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {subTab === "ip-bans" && (
        <IpBanPanel user={user} round={round} onNotify={onNotify} onRefresh={onRefresh} />
      )}

      {subTab === "support" && (
        <SupportInboxPanel
          user={user}
          round={round}
          onNotify={onNotify}
          onRefresh={onRefresh}
          onOpenUserDrawer={(id) => setSelectedShortId(id)}
        />
      )}

      {subTab === "rbac" && canViewSystem && (
        <RbacMatrixPanel user={user} round={round} onNotify={onNotify} onRefresh={onRefresh} />
      )}

      <UserDetailDrawer
        shortId={selectedShortId}
        user={user}
        onClose={() => setSelectedShortId(null)}
        onNotify={onNotify}
        onUpdated={onRefresh}
      />
    </div>
  );
}

function BanBadge({ status }: { status: AdminUserSummary["banStatus"] }) {
  if (status === "permanent") {
    return (
      <span className="rounded-full bg-red-500/20 px-2.5 py-0.5 text-[10px] font-bold text-red-300">
        Khoá vĩnh viễn
      </span>
    );
  }
  if (status === "temporary") {
    return (
      <span className="rounded-full bg-amber-500/20 px-2.5 py-0.5 text-[10px] font-bold text-amber-300">
        Tạm khoá
      </span>
    );
  }
  if (status === "shadowban") {
    return (
      <span className="rounded-full bg-purple-500/20 px-2.5 py-0.5 text-[10px] font-bold text-purple-300">
        Shadowban
      </span>
    );
  }
  return (
    <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-400">
      Hoạt động
    </span>
  );
}
