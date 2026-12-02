"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";

import { CloseIcon } from "@/components/ui/icons";

import { AdminApiError, getAdminUserDetail, patchAdminUser } from "../shared/admin-api";
import {
  hasAdminPerm,
  type AdminAuthUser,
  type AdminUserDetail,
  type BanStatus,
  type UserTier,
} from "../shared/admin-types";
import { UserActivityTab } from "./UserActivityTab";
import { UserCommsTab } from "./UserCommsTab";
import { UserSecurityTab } from "./UserSecurityTab";

type DrawerTab = "profile" | "security" | "activity" | "comms";

function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

interface UserDetailDrawerProps {
  shortId: string | null;
  user: AdminAuthUser;
  onClose: () => void;
  onNotify: (kind: "ok" | "err", text: string) => void;
  onUpdated: () => void;
}

export function UserDetailDrawer({
  shortId,
  user,
  onClose,
  onNotify,
  onUpdated,
}: UserDetailDrawerProps) {
  const [tab, setTab] = useState<DrawerTab>("profile");
  const [detail, setDetail] = useState<AdminUserDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [verified, setVerified] = useState(false);
  const [tier, setTier] = useState<UserTier>("free");
  const [vipExpiryInput, setVipExpiryInput] = useState("");
  const [clearVipExpiry, setClearVipExpiry] = useState(false);
  const [banStatus, setBanStatus] = useState<BanStatus>("none");
  const [banReason, setBanReason] = useState("");
  const [banExpiryInput, setBanExpiryInput] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  const canEdit = hasAdminPerm(user, "users", "edit");
  const canCreate = hasAdminPerm(user, "users", "create");

  const applyDetailToForm = useCallback((d: AdminUserDetail) => {
    setDetail(d);
    setName(d.user.name);
    setVerified(d.user.verified);
    setTier(d.user.tier);
    setVipExpiryInput(toLocalInput(d.user.vipExpiresAt));
    setClearVipExpiry(false);
    setBanStatus(d.user.banStatus);
    setBanReason(d.user.banReason || "");
    setBanExpiryInput(toLocalInput(d.user.banExpiresAt));
    setNote(d.user.note || "");
  }, []);

  const loadDetail = useCallback(async () => {
    if (!shortId) return;
    try {
      const data = await getAdminUserDetail(shortId);
      applyDetailToForm(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không tải được chi tiết người dùng.");
    }
  }, [applyDetailToForm, shortId]);

  useEffect(() => {
    if (!shortId) return;
    let cancelled = false;

    async function runLoad() {
      if (!shortId) return;
      try {
        const data = await getAdminUserDetail(shortId);
        if (cancelled) return;
        applyDetailToForm(data);
        setError(null);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Không tải được chi tiết người dùng.");
        }
      }
    }

    runLoad();
    return () => {
      cancelled = true;
    };
  }, [applyDetailToForm, shortId]);

  useEffect(() => {
    if (!shortId) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [shortId, onClose]);

  if (!shortId) return null;

  async function handleSaveProfile(event: FormEvent) {
    event.preventDefault();
    if (!shortId || !canEdit || saving) return;
    setSaving(true);
    try {
      await patchAdminUser(shortId, {
        name: name.trim(),
        verified,
        tier,
        vipExpiresAt: clearVipExpiry
          ? null
          : vipExpiryInput
            ? new Date(vipExpiryInput).toISOString()
            : null,
        clearVipExpiry,
        banStatus,
        banReason: banReason.trim(),
        banExpiresAt:
          banStatus === "temporary" && banExpiryInput
            ? new Date(banExpiryInput).toISOString()
            : null,
        note: note.trim(),
      });
      await loadDetail();
      onNotify("ok", `Đã lưu hồ sơ ${shortId}.`);
      onUpdated();
    } catch (err) {
      onNotify("err", err instanceof AdminApiError ? err.message : "Không cập nhật được hồ sơ.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        onClick={onClose}
        className="fixed inset-0 bg-black/70 backdrop-blur-xs"
        aria-hidden="true"
      />
      <aside className="relative z-10 flex h-full w-full max-w-2xl flex-col border-l border-border bg-surface shadow-2xl">
        <header className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-lg bg-brand/20 px-2 py-0.5 font-mono text-xs font-bold text-brand">
                {shortId}
              </span>
              {detail?.user.verified && (
                <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-400">
                  Đã xác minh
                </span>
              )}
              {detail?.user.vipActive && (
                <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                  VIP Active
                </span>
              )}
            </div>
            <h3 className="mt-1 truncate text-base font-bold text-fg">
              {detail?.user.name || "Đang tải hồ sơ..."}
            </h3>
            <p className="truncate text-xs text-muted">{detail?.user.email || "—"}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hồ sơ"
            className="grid size-8 shrink-0 place-items-center rounded-full bg-chip text-fg hover:bg-chip-hover"
          >
            <CloseIcon width={16} height={16} />
          </button>
        </header>

        <nav className="no-scrollbar flex gap-1.5 overflow-x-auto border-b border-border bg-canvas/40 px-5 py-2.5">
          {(
            [
              ["profile", "Hồ sơ & Điều chỉnh"],
              ["security", "Bảo mật & Thiết bị/IP"],
              ["activity", "Hành vi Xem & Tìm kiếm"],
              ["comms", "Nhắn tin & Cảnh báo"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                tab === id ? "bg-brand text-brand-fg" : "bg-chip text-muted hover:text-fg"
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        <div className="flex-1 overflow-y-auto p-5">
          {error ? (
            <p className="rounded-xl border border-red-500/40 bg-red-500/10 p-4 text-xs text-red-300">
              {error}
            </p>
          ) : !detail ? (
            <div className="skeleton h-56 rounded-2xl" />
          ) : (
            <>
              {tab === "profile" && (
                <form onSubmit={handleSaveProfile} className="grid gap-4 text-xs sm:grid-cols-2">
                  <label className="block">
                    <span className="font-medium text-muted">Tên hiển thị</span>
                    <input
                      value={name}
                      disabled={!canEdit}
                      onChange={(e) => setName(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-border bg-canvas px-3 py-2 text-fg"
                    />
                  </label>

                  <div className="flex items-end pb-2">
                    <label className="flex items-center gap-2 font-semibold text-fg">
                      <input
                        type="checkbox"
                        disabled={!canEdit}
                        checked={verified}
                        onChange={(e) => setVerified(e.target.checked)}
                      />
                      Tích xác minh tài khoản (Verified)
                    </label>
                  </div>

                  <label className="block">
                    <span className="font-medium text-muted">Hạng tài khoản (Tier)</span>
                    <select
                      value={tier}
                      disabled={!canEdit}
                      onChange={(e) => setTier(e.target.value as UserTier)}
                      className="mt-1 w-full rounded-xl border border-border bg-canvas px-3 py-2 text-fg"
                    >
                      <option value="free">Free (Thường)</option>
                      <option value="vip">VIP (Miễn quảng cáo)</option>
                    </select>
                  </label>

                  <label className="block">
                    <span className="font-medium text-muted">Hết hạn VIP (để trống = vĩnh viễn)</span>
                    <div className="mt-1 flex gap-1.5">
                      <input
                        type="datetime-local"
                        disabled={!canEdit || tier !== "vip"}
                        value={vipExpiryInput}
                        onChange={(e) => {
                          setVipExpiryInput(e.target.value);
                          setClearVipExpiry(false);
                        }}
                        className="min-w-0 flex-1 rounded-xl border border-border bg-canvas px-2.5 py-2 text-fg disabled:opacity-45"
                      />
                      {vipExpiryInput && canEdit && (
                        <button
                          type="button"
                          onClick={() => {
                            setVipExpiryInput("");
                            setClearVipExpiry(true);
                          }}
                          className="rounded-xl bg-chip px-2.5 text-[11px] font-semibold text-fg"
                        >
                          Xoá hạn
                        </button>
                      )}
                    </div>
                  </label>

                  <label className="block">
                    <span className="font-medium text-muted">Trạng thái khoá (BanStatus)</span>
                    <select
                      value={banStatus}
                      disabled={!canEdit}
                      onChange={(e) => setBanStatus(e.target.value as BanStatus)}
                      className="mt-1 w-full rounded-xl border border-border bg-canvas px-3 py-2 text-fg"
                    >
                      <option value="none">Bình thường (none)</option>
                      <option value="temporary">Tạm khoá (temporary)</option>
                      <option value="permanent">Khoá vĩnh viễn (permanent)</option>
                      <option value="shadowban">Shadowban (ẩn tương tác)</option>
                    </select>
                  </label>

                  <label className="block">
                    <span className="font-medium text-muted">Hết hạn tạm khoá</span>
                    <input
                      type="datetime-local"
                      disabled={!canEdit || banStatus !== "temporary"}
                      value={banExpiryInput}
                      onChange={(e) => setBanExpiryInput(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-border bg-canvas px-3 py-2 text-fg disabled:opacity-45"
                    />
                  </label>

                  <label className="block sm:col-span-2">
                    <span className="font-medium text-muted">Lý do khoá / cảnh báo hiển thị cho người dùng</span>
                    <input
                      value={banReason}
                      disabled={!canEdit || banStatus === "none"}
                      onChange={(e) => setBanReason(e.target.value)}
                      placeholder="Nhập lý do vi phạm..."
                      maxLength={240}
                      className="mt-1 w-full rounded-xl border border-border bg-canvas px-3 py-2 text-fg disabled:opacity-45"
                    />
                  </label>

                  <label className="block sm:col-span-2">
                    <span className="font-medium text-muted">Ghi chú nội bộ (chỉ Admin xem)</span>
                    <textarea
                      rows={3}
                      value={note}
                      disabled={!canEdit}
                      onChange={(e) => setNote(e.target.value)}
                      maxLength={400}
                      className="mt-1 w-full rounded-xl border border-border bg-canvas px-3 py-2 text-fg"
                    />
                  </label>

                  {canEdit && (
                    <div className="sm:col-span-2">
                      <button
                        type="submit"
                        disabled={saving}
                        className="rounded-full bg-brand px-5 py-2.5 font-bold text-brand-fg hover:brightness-110 disabled:opacity-45"
                      >
                        {saving ? "Đang lưu…" : "Lưu thay đổi hồ sơ"}
                      </button>
                    </div>
                  )}
                </form>
              )}

              {tab === "security" && (
                <UserSecurityTab
                  shortId={shortId}
                  userSummary={detail.user}
                  ipHistory={detail.ipHistory}
                  canEdit={canEdit}
                  canCreate={canCreate}
                  onReload={loadDetail}
                  onUpdated={onUpdated}
                  onNotify={onNotify}
                />
              )}

              {tab === "activity" && (
                <UserActivityTab
                  library={detail.library}
                  interactionLogs={detail.interactionLogs}
                />
              )}

              {tab === "comms" && (
                <UserCommsTab
                  shortId={shortId}
                  canCreate={canCreate}
                  warnings={detail.warnings}
                  tickets={detail.supportTickets}
                  onReload={loadDetail}
                  onNotify={onNotify}
                />
              )}
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
