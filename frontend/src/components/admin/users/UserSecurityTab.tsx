"use client";

import { useState, type FormEvent } from "react";

import { relativeTime } from "@/lib/format";

import {
  addIpBan,
  AdminApiError,
  forceLogoutAdminUser,
  resetAdminUserPassword,
} from "../shared/admin-api";
import type { AdminUserSummary, IpHistoryEntry } from "../shared/admin-types";

interface UserSecurityTabProps {
  shortId: string;
  userSummary: AdminUserSummary;
  ipHistory: IpHistoryEntry[];
  canEdit: boolean;
  canCreate: boolean;
  onReload: () => Promise<void>;
  onUpdated: () => void;
  onNotify: (kind: "ok" | "err", text: string) => void;
}

export function UserSecurityTab({
  shortId,
  userSummary,
  ipHistory,
  canEdit,
  canCreate,
  onReload,
  onUpdated,
  onNotify,
}: UserSecurityTabProps) {
  const [newPassword, setNewPassword] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleForceLogout() {
    if (!canEdit || busy) return;
    setBusy(true);
    try {
      await forceLogoutAdminUser(shortId);
      await onReload();
      onNotify("ok", `Đã thu hồi mọi phiên đăng nhập cũ của ${shortId}.`);
      onUpdated();
    } catch (err) {
      onNotify("err", err instanceof AdminApiError ? err.message : "Không thu hồi được phiên.");
    } finally {
      setBusy(false);
    }
  }

  async function handleResetPassword(event: FormEvent) {
    event.preventDefault();
    if (!canEdit || busy) return;
    if (newPassword.trim().length < 6) {
      onNotify("err", "Mật khẩu mới tối thiểu 6 ký tự.");
      return;
    }
    setBusy(true);
    try {
      await resetAdminUserPassword(shortId, newPassword.trim());
      setNewPassword("");
      await onReload();
      onNotify("ok", `Đã đặt lại mật khẩu và đăng xuất mọi phiên của ${shortId}.`);
      onUpdated();
    } catch (err) {
      onNotify("err", err instanceof AdminApiError ? err.message : "Không đặt lại được mật khẩu.");
    } finally {
      setBusy(false);
    }
  }

  async function handleQuickIpBan(ip: string) {
    if (!canCreate || !ip) return;
    try {
      await addIpBan({ target: ip, reason: `Khoá từ hồ sơ ${shortId}` });
      onNotify("ok", `Đã thêm IP ${ip} vào danh sách chặn.`);
      onUpdated();
    } catch (err) {
      onNotify("err", err instanceof AdminApiError ? err.message : "Không chặn được IP.");
    }
  }

  return (
    <div className="space-y-5 text-xs">
      <div className="grid gap-3 rounded-xl border border-border bg-canvas/60 p-4 sm:grid-cols-2">
        <div>
          <p className="text-muted">IP / Vị trí hiện tại</p>
          <p className="mt-1 font-mono font-semibold text-fg">
            {userSummary.currentIp || "Chưa ghi nhận"} · {userSummary.currentGeo || "—"}
          </p>
        </div>
        <div>
          <p className="text-muted">Thiết bị gần nhất</p>
          <p className="mt-1 font-semibold text-fg">{userSummary.currentDevice || "Không rõ"}</p>
        </div>
      </div>

      {canEdit && (
        <div className="grid gap-4 rounded-xl border border-border bg-canvas/60 p-4 sm:grid-cols-2">
          <div className="space-y-2">
            <h4 className="font-bold text-fg">Thu hồi phiên đăng nhập</h4>
            <p className="text-muted">Buộc tài khoản đăng nhập lại trên mọi thiết bị ngay lập tức.</p>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleForceLogout()}
              className="rounded-full border border-red-500/40 bg-red-500/15 px-4 py-2 font-semibold text-red-300 hover:bg-red-500/25 disabled:opacity-45"
            >
              Force Logout ngay
            </button>
          </div>

          <form onSubmit={handleResetPassword} className="space-y-2">
            <h4 className="font-bold text-fg">Đặt lại mật khẩu</h4>
            <input
              type="password"
              minLength={6}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Mật khẩu mới (>= 6 ký tự)"
              className="w-full rounded-xl border border-border bg-canvas px-3 py-2 text-fg"
            />
            <button
              type="submit"
              disabled={busy || newPassword.trim().length < 6}
              className="rounded-full bg-brand px-4 py-2 font-bold text-brand-fg disabled:opacity-45"
            >
              Cập nhật mật khẩu
            </button>
          </form>
        </div>
      )}

      <section className="space-y-2">
        <h4 className="font-bold text-fg">Lịch sử IP & Thiết bị ({ipHistory.length})</h4>
        {ipHistory.length === 0 ? (
          <p className="rounded-xl bg-canvas/60 p-3 text-muted">Chưa có lịch sử kết nối.</p>
        ) : (
          <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-canvas/60">
            {ipHistory.map((entry, idx) => (
              <div key={`${entry.ip}-${idx}`} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
                <div className="min-w-0">
                  <p className="font-mono font-semibold text-fg">
                    {entry.ip} <span className="font-sans text-muted">· {entry.geo}</span>
                  </p>
                  <p className="text-[11px] text-muted">
                    {entry.device} · {entry.os} · {entry.browser}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-muted" suppressHydrationWarning>
                    {relativeTime(entry.seenAt)}
                  </span>
                  {canCreate && entry.ip && (
                    <button
                      type="button"
                      onClick={() => void handleQuickIpBan(entry.ip)}
                      className="rounded-full border border-red-500/35 bg-red-500/10 px-2.5 py-1 text-[10px] font-semibold text-red-300 hover:bg-red-500/20"
                    >
                      Chặn IP
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
