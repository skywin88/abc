"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";

import { broadcastLiveConfigSync } from "@/components/ads/SiteRuntimeProvider";
import { TrashIcon } from "@/components/ui/icons";

import {
  addSystemNotice,
  AdminApiError,
  deleteSystemNotice,
  getAdminSiteConfig,
  getPublicSiteNotices,
  saveAdminSiteConfig,
} from "../shared/admin-api";
import { hasAdminPerm, type AdminAuthUser, type SiteConfig, type SystemNotice } from "../shared/admin-types";

const TEXT_FIELDS: Array<{ key: keyof Pick<SiteConfig, "siteName" | "siteSlogan" | "logoUrl" | "faviconUrl">; label: string; placeholder?: string }> = [
  { key: "siteName", label: "Tên thương hiệu" },
  { key: "siteSlogan", label: "Khẩu hiệu / Slogan" },
  { key: "logoUrl", label: "URL Logo tuỳ chỉnh", placeholder: "/images/logo.png hoặc https://..." },
  { key: "faviconUrl", label: "URL Favicon" },
];

export function LegacyStudioBridge({
  user,
  round,
  onNotify,
}: {
  user: AdminAuthUser;
  round: number;
  onNotify: (kind: "ok" | "err", text: string) => void;
}) {
  const [site, setSite] = useState<SiteConfig | null>(null);
  const [notices, setNotices] = useState<SystemNotice[]>([]);
  const [noticeForm, setNoticeForm] = useState({ title: "", message: "", target: "all" });
  const [savingSite, setSavingSite] = useState(false);
  const [savingNotice, setSavingNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canEditStudio = hasAdminPerm(user, "studio", "edit");
  const canCreateNotice = hasAdminPerm(user, "users", "create");
  const canDeleteNotice = hasAdminPerm(user, "users", "delete");

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const [siteData, noticeList] = await Promise.all([
          getAdminSiteConfig(),
          getPublicSiteNotices().catch(() => []),
        ]);
        if (cancelled) return;
        setSite(siteData);
        setNotices(noticeList);
        setError(null);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Không tải được cấu hình giao diện.");
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [round]);

  const handleSaveSite = useCallback(
    async (event: FormEvent) => {
      event.preventDefault();
      if (!site || !canEditStudio || savingSite) return;
      setSavingSite(true);
      try {
        const saved = await saveAdminSiteConfig(site);
        setSite(saved);
        broadcastLiveConfigSync();
        onNotify("ok", "Đã lưu cấu hình giao diện & đồng bộ ra trang chủ.");
      } catch (err) {
        onNotify("err", err instanceof AdminApiError ? err.message : "Không lưu được cấu hình.");
      } finally {
        setSavingSite(false);
      }
    },
    [canEditStudio, onNotify, savingSite, site],
  );

  const handleAddNotice = useCallback(
    async (event: FormEvent) => {
      event.preventDefault();
      if (!canCreateNotice || savingNotice) return;
      setSavingNotice(true);
      try {
        const created = await addSystemNotice(noticeForm);
        setNotices((prev) => [created, ...prev]);
        setNoticeForm({ title: "", message: "", target: "all" });
        broadcastLiveConfigSync();
        onNotify("ok", "Đã phát thông báo hệ thống tới người xem.");
      } catch (err) {
        onNotify("err", err instanceof AdminApiError ? err.message : "Không gửi được thông báo.");
      } finally {
        setSavingNotice(false);
      }
    },
    [canCreateNotice, noticeForm, onNotify, savingNotice],
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-brand/35 bg-brand/10 px-4 py-3 text-xs">
        <span className="font-bold text-brand">Bản chuẩn bị cho Hero Studio & Layout Builder Pha 2</span>
        <span className="text-muted">Kết nối `/api/admin/site-config` & `/api/admin/users/notices`.</span>
      </div>

      {error ? (
        <p className="rounded-2xl border border-red-500/40 bg-red-500/10 p-4 text-xs text-red-300">{error}</p>
      ) : !site ? (
        <div className="skeleton h-64 rounded-2xl" />
      ) : (
        <div className="grid gap-6 xl:grid-cols-[1.35fr_1fr]">
          <form onSubmit={handleSaveSite} className="grid gap-4 rounded-2xl border border-border bg-surface/80 p-5 text-xs sm:grid-cols-2">
            <h2 className="text-sm font-bold text-fg sm:col-span-2">Thương hiệu, Thông báo đầu trang & Bảo trì</h2>
            {TEXT_FIELDS.map((field) => (
              <label key={field.key} className="block">
                <span className="font-medium text-muted">{field.label}</span>
                <input
                  value={site[field.key]}
                  disabled={!canEditStudio}
                  placeholder={field.placeholder}
                  onChange={(e) => setSite({ ...site, [field.key]: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-border bg-canvas px-3 py-2 text-fg"
                />
              </label>
            ))}

            <label className="block">
              <span className="font-medium text-muted">Màu nhấn (--brand)</span>
              <div className="mt-1 flex gap-2">
                <input type="color" disabled={!canEditStudio} value={site.brandColor} onChange={(e) => setSite({ ...site, brandColor: e.target.value })} className="h-9 w-12 rounded-lg border border-border bg-canvas" />
                <input value={site.brandColor} disabled={!canEditStudio} onChange={(e) => setSite({ ...site, brandColor: e.target.value })} className="flex-1 rounded-xl border border-border bg-canvas px-3 py-2 text-fg" />
              </div>
            </label>

            <label className="block">
              <span className="font-medium text-muted">Giao diện mặc định</span>
              <select value={site.defaultTheme} disabled={!canEditStudio} onChange={(e) => setSite({ ...site, defaultTheme: e.target.value === "light" ? "light" : "dark" })} className="mt-1 w-full rounded-xl border border-border bg-canvas px-3 py-2 text-fg">
                <option value="dark">Tối (Dark Cinematic)</option>
                <option value="light">Sáng (Light)</option>
              </select>
            </label>

            <div className="space-y-2 border-t border-border pt-3 sm:col-span-2">
              <label className="flex items-center gap-2 font-semibold text-fg">
                <input type="checkbox" disabled={!canEditStudio} checked={site.headerAnnouncementEnabled} onChange={(e) => setSite({ ...site, headerAnnouncementEnabled: e.target.checked })} />
                Hiện thanh thông báo nổi ở đầu trang
              </label>
              <input disabled={!canEditStudio} value={site.headerAnnouncementText} onChange={(e) => setSite({ ...site, headerAnnouncementText: e.target.value })} placeholder="Nội dung thông báo đầu trang..." className="w-full rounded-xl border border-border bg-canvas px-3 py-2 text-fg" />
              <input disabled={!canEditStudio} value={site.headerAnnouncementLink} onChange={(e) => setSite({ ...site, headerAnnouncementLink: e.target.value })} placeholder="Link khi bấm vào thông báo (tuỳ chọn)" className="w-full rounded-xl border border-border bg-canvas px-3 py-2 text-fg" />
            </div>

            <label className="block sm:col-span-2">
              <span className="font-medium text-muted">Lưu ý ngay dưới trình phát</span>
              <input disabled={!canEditStudio} value={site.playerNoticeText} onChange={(e) => setSite({ ...site, playerNoticeText: e.target.value })} className="mt-1 w-full rounded-xl border border-border bg-canvas px-3 py-2 text-fg" />
            </label>

            <label className="block sm:col-span-2">
              <span className="font-medium text-muted">Chân trang (Footer text)</span>
              <input disabled={!canEditStudio} value={site.footerText} onChange={(e) => setSite({ ...site, footerText: e.target.value })} className="mt-1 w-full rounded-xl border border-border bg-canvas px-3 py-2 text-fg" />
            </label>

            <div className="space-y-2 border-t border-border pt-3 sm:col-span-2">
              <label className="flex items-center gap-2 font-semibold text-amber-300">
                <input type="checkbox" disabled={!canEditStudio} checked={site.maintenanceMode} onChange={(e) => setSite({ ...site, maintenanceMode: e.target.checked })} />
                Bật chế độ bảo trì toàn trang
              </label>
              <input disabled={!canEditStudio} value={site.maintenanceMessage} onChange={(e) => setSite({ ...site, maintenanceMessage: e.target.value })} className="w-full rounded-xl border border-border bg-canvas px-3 py-2 text-fg" />
            </div>

            {canEditStudio && (
              <div className="sm:col-span-2">
                <button type="submit" disabled={savingSite} className="rounded-full bg-brand px-5 py-2.5 font-bold text-brand-fg hover:brightness-110 disabled:opacity-45">
                  {savingSite ? "Đang lưu…" : "Lưu & Áp dụng ngay"}
                </button>
              </div>
            )}
          </form>

          <section className="space-y-4 rounded-2xl border border-border bg-surface/80 p-5 text-xs">
            <h2 className="text-sm font-bold text-fg">Bảng thông báo hệ thống ({notices.length})</h2>
            {canCreateNotice && (
              <form onSubmit={handleAddNotice} className="space-y-2.5">
                <input required value={noticeForm.title} onChange={(e) => setNoticeForm({ ...noticeForm, title: e.target.value })} placeholder="Tiêu đề thông báo" className="w-full rounded-xl border border-border bg-canvas px-3 py-2 text-fg" />
                <textarea required rows={3} value={noticeForm.message} onChange={(e) => setNoticeForm({ ...noticeForm, message: e.target.value })} placeholder="Nội dung thông báo..." className="w-full rounded-xl border border-border bg-canvas px-3 py-2 text-fg" />
                <button type="submit" disabled={savingNotice} className="w-full rounded-full bg-brand px-4 py-2 font-bold text-brand-fg disabled:opacity-45">
                  {savingNotice ? "Đang phát…" : "Phát thông báo ngay"}
                </button>
              </form>
            )}

            <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-canvas/60">
              {notices.length === 0 ? (
                <p className="p-4 text-muted">Chưa có thông báo nào.</p>
              ) : (
                notices.map((n) => (
                  <div key={n.id} className="flex items-start justify-between gap-2 px-3 py-2.5">
                    <div className="min-w-0">
                      <p className="font-semibold text-fg">{n.title}</p>
                      <p className="mt-0.5 text-muted">{n.message}</p>
                    </div>
                    {canDeleteNotice && (
                      <button
                        type="button"
                        aria-label="Xoá thông báo"
                        onClick={async () => {
                          await deleteSystemNotice(n.id);
                          setNotices((prev) => prev.filter((item) => item.id !== n.id));
                          broadcastLiveConfigSync();
                        }}
                        className="rounded-full p-1 text-muted hover:text-red-400"
                      >
                        <TrashIcon width={14} height={14} />
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
