"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";

import { CreativeRenderer } from "@/components/ads/CreativeRenderer";
import {
  broadcastLiveConfigSync,
  type AdAnimationPreset,
  type AdMediaType,
  type AdPlacementType,
} from "@/components/ads/SiteRuntimeProvider";
import { TrashIcon } from "@/components/ui/icons";

import { AdminApiError, deleteAdItem, getAdsBundle, saveAdItem, saveAdsConfig } from "../shared/admin-api";
import { hasAdminPerm, type AdInputPayload, type AdItem, type AdsConfig, type AdminAuthUser } from "../shared/admin-types";

const PLACEMENT_OPTIONS: Array<{ value: AdPlacementType; label: string }> = [
  { value: "header_banner", label: "Banner đầu trang" },
  { value: "sidebar_banner", label: "Banner cột phải (Xem phim)" },
  { value: "watch_below_player", label: "Banner dưới Player" },
  { value: "catfish_bottom", label: "Catfish cố định đáy" },
  { value: "floating_corner", label: "Góc nổi (Floating)" },
  { value: "popup_overlay", label: "Popup giữa màn hình" },
  { value: "player_preroll", label: "Pre-roll Video / VAST" },
  { value: "popunder", label: "Popunder click" },
];

const MASTER_SWITCHES: Array<[keyof Omit<AdsConfig, "popunderCooldownSec">, string]> = [
  ["masterEnabled", "Bật quảng cáo toàn trang"],
  ["hideForVip", "Ẩn quảng cáo cho VIP"],
  ["prerollEnabled", "Bật Pre-roll Video/VAST"],
  ["popunderEnabled", "Bật Popunder click"],
];

const EMPTY_AD: AdInputPayload = {
  title: "",
  placement: "header_banner",
  mediaType: "image",
  mediaUrl: "",
  mobileMediaUrl: "",
  targetUrl: "",
  htmlContent: "",
  vastUrl: "",
  animationPreset: "none",
  deviceTarget: "all",
  isActive: true,
  priority: 60,
  allowClose: true,
  openInNewTab: true,
  skipDelaySeconds: 5,
  cooldownMinutes: 0,
  startAt: null,
  endAt: null,
  excludePaths: "/admin,/cms",
  ctaText: "Xem ngay",
  badgeLabel: "Tài trợ",
  widthPx: null,
  heightPx: null,
};

export function LegacyAdsBridge({
  user,
  round,
  onNotify,
  onRefresh,
}: {
  user: AdminAuthUser;
  round: number;
  onNotify: (kind: "ok" | "err", text: string) => void;
  onRefresh: () => void;
}) {
  const [config, setConfig] = useState<AdsConfig>({
    masterEnabled: true,
    hideForVip: true,
    prerollEnabled: true,
    popunderEnabled: false,
    popunderCooldownSec: 90,
  });
  const [items, setItems] = useState<AdItem[]>([]);
  const [form, setForm] = useState<AdInputPayload>(EMPTY_AD);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canCreate = hasAdminPerm(user, "ads", "create");
  const canEdit = hasAdminPerm(user, "ads", "edit");
  const canDelete = hasAdminPerm(user, "ads", "delete");

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const bundle = await getAdsBundle();
        if (cancelled) return;
        setConfig(bundle.config);
        setItems(bundle.items);
        setError(null);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Không tải được danh sách quảng cáo.");
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [round]);

  const updateToggle = useCallback(
    async (key: keyof Omit<AdsConfig, "popunderCooldownSec">, val: boolean) => {
      if (!canEdit) return;
      try {
        const saved = await saveAdsConfig({ ...config, [key]: val });
        setConfig(saved);
        broadcastLiveConfigSync();
        onNotify("ok", "Đã cập nhật cấu hình quảng cáo tổng.");
      } catch (err) {
        onNotify("err", err instanceof AdminApiError ? err.message : "Lỗi lưu cấu hình quảng cáo.");
      }
    },
    [canEdit, config, onNotify],
  );

  const handleSaveAd = useCallback(
    async (event: FormEvent) => {
      event.preventDefault();
      if (saving || (!canCreate && !form.id) || (!canEdit && form.id)) return;
      setSaving(true);
      try {
        await saveAdItem(form);
        setForm(EMPTY_AD);
        broadcastLiveConfigSync();
        onNotify("ok", "Đã lưu quảng cáo & đẩy đồng bộ tức thì.");
        onRefresh();
      } catch (err) {
        onNotify("err", err instanceof AdminApiError ? err.message : "Không lưu được quảng cáo.");
      } finally {
        setSaving(false);
      }
    },
    [canCreate, canEdit, form, onNotify, onRefresh, saving],
  );

  if (error) {
    return <p className="rounded-2xl border border-red-500/40 bg-red-500/10 p-4 text-xs text-red-300">{error}</p>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-brand/35 bg-brand/10 px-4 py-3 text-xs">
        <span className="font-bold text-brand">Bản chuyển tiếp cho Ads & VAST Builder Pha 4</span>
        <span className="text-muted">Mọi công tắc và quảng cáo dưới đây đồng bộ thật qua `/api/admin/ads`.</span>
      </div>

      <div className="grid gap-3 rounded-2xl border border-border bg-surface/80 p-4 text-xs sm:grid-cols-2 lg:grid-cols-4">
        {MASTER_SWITCHES.map(([key, label]) => (
          <label key={key} className="flex items-center gap-2 font-semibold text-fg">
            <input type="checkbox" disabled={!canEdit} checked={config[key]} onChange={(e) => void updateToggle(key, e.target.checked)} />
            {label}
          </label>
        ))}
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.1fr_1fr]">
        <form onSubmit={handleSaveAd} className="grid gap-3 rounded-2xl border border-border bg-surface/80 p-5 text-xs sm:grid-cols-2">
          <h2 className="text-sm font-bold text-fg sm:col-span-2">{form.id ? "Chỉnh sửa quảng cáo" : "Tạo quảng cáo mới"}</h2>
          <label className="block sm:col-span-2">
            <span className="text-muted">Tiêu đề</span>
            <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="mt-1 w-full rounded-xl border border-border bg-canvas px-3 py-2 text-fg" />
          </label>
          <label className="block">
            <span className="text-muted">Vị trí hiển thị</span>
            <select value={form.placement} onChange={(e) => setForm({ ...form, placement: e.target.value as AdPlacementType })} className="mt-1 w-full rounded-xl border border-border bg-canvas px-3 py-2 text-fg">
              {PLACEMENT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-muted">Định dạng</span>
            <select value={form.mediaType} onChange={(e) => setForm({ ...form, mediaType: e.target.value as AdMediaType })} className="mt-1 w-full rounded-xl border border-border bg-canvas px-3 py-2 text-fg">
              <option value="image">Ảnh tĩnh</option>
              <option value="animated_image">Ảnh động GIF/WEBP</option>
              <option value="video">Video MP4</option>
              <option value="vast_xml">VAST XML URL</option>
              <option value="custom_html">HTML Sandbox</option>
              <option value="iframe">Iframe Sandbox</option>
            </select>
          </label>
          <label className="block sm:col-span-2">
            <span className="text-muted">URL Media / Iframe</span>
            <input value={form.mediaUrl} onChange={(e) => setForm({ ...form, mediaUrl: e.target.value })} placeholder="https://..." className="mt-1 w-full rounded-xl border border-border bg-canvas px-3 py-2 text-fg" />
          </label>
          <label className="block">
            <span className="text-muted">Link đích (Target URL)</span>
            <input value={form.targetUrl} onChange={(e) => setForm({ ...form, targetUrl: e.target.value })} className="mt-1 w-full rounded-xl border border-border bg-canvas px-3 py-2 text-fg" />
          </label>
          <label className="block">
            <span className="text-muted">Hiệu ứng</span>
            <select value={form.animationPreset} onChange={(e) => setForm({ ...form, animationPreset: e.target.value as AdAnimationPreset })} className="mt-1 w-full rounded-xl border border-border bg-canvas px-3 py-2 text-fg">
              <option value="none">Không hiệu ứng</option>
              <option value="glow_pulse">Phát sáng nhịp</option>
              <option value="shimmer">Ánh kim quét</option>
              <option value="shake">Rung nhẹ</option>
              <option value="hover_zoom">Phóng nhẹ khi rê</option>
            </select>
          </label>
          {form.mediaType === "vast_xml" && (
            <label className="block sm:col-span-2">
              <span className="text-muted">VAST XML URL</span>
              <input value={form.vastUrl} onChange={(e) => setForm({ ...form, vastUrl: e.target.value })} className="mt-1 w-full rounded-xl border border-border bg-canvas px-3 py-2 text-fg" />
            </label>
          )}
          {form.mediaType === "custom_html" && (
            <label className="block sm:col-span-2">
              <span className="text-muted">Mã HTML (Sandbox)</span>
              <textarea rows={3} value={form.htmlContent} onChange={(e) => setForm({ ...form, htmlContent: e.target.value })} className="mt-1 w-full rounded-xl border border-border bg-canvas px-3 py-2 text-fg" />
            </label>
          )}
          <div className="flex flex-wrap gap-3 sm:col-span-2">
            <label className="flex items-center gap-1.5 text-fg">
              <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />
              Kích hoạt
            </label>
            <label className="flex items-center gap-1.5 text-fg">
              <input type="checkbox" checked={form.allowClose} onChange={(e) => setForm({ ...form, allowClose: e.target.checked })} />
              Cho phép đóng [X]
            </label>
          </div>
          <div className="flex gap-2 sm:col-span-2">
            {(canCreate || (form.id && canEdit)) && (
              <button type="submit" disabled={saving} className="rounded-full bg-brand px-4 py-2 font-bold text-brand-fg disabled:opacity-45">
                {saving ? "Đang lưu…" : form.id ? "Cập nhật quảng cáo" : "Thêm quảng cáo"}
              </button>
            )}
            {form.id && (
              <button type="button" onClick={() => setForm(EMPTY_AD)} className="rounded-full bg-chip px-3.5 py-2 text-fg">
                Huỷ sửa
              </button>
            )}
          </div>
        </form>

        <div className="space-y-4">
          <div className="rounded-2xl border border-border bg-surface/80 p-4">
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-muted">Xem trước trực tiếp</p>
            <CreativeRenderer ad={{ ...form, id: form.id || "preview", impressions: 0, clicks: 0, createdAt: "" }} isMobile={false} onClick={() => undefined} />
          </div>
          <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface/80 text-xs">
            {items.length === 0 ? (
              <p className="p-4 text-muted">Chưa có quảng cáo nào.</p>
            ) : (
              items.map((ad) => (
                <div key={ad.id} className="flex items-center gap-2.5 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-fg">{ad.title}</p>
                    <p className="truncate text-[11px] text-muted">{ad.placement} · {ad.impressions} xem / {ad.clicks} bấm</p>
                  </div>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={async () => {
                        await saveAdItem({ ...ad, isActive: !ad.isActive });
                        broadcastLiveConfigSync();
                        onRefresh();
                      }}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${ad.isActive ? "bg-brand text-brand-fg" : "bg-chip text-muted"}`}
                    >
                      {ad.isActive ? "Đang bật" : "Đang tắt"}
                    </button>
                  )}
                  {canEdit && (
                    <button type="button" onClick={() => setForm({ ...EMPTY_AD, ...ad })} className="rounded-full bg-chip px-2.5 py-1 text-[11px] text-fg">
                      Sửa
                    </button>
                  )}
                  {canDelete && (
                    <button
                      type="button"
                      aria-label="Xoá quảng cáo"
                      onClick={async () => {
                        await deleteAdItem(ad.id);
                        broadcastLiveConfigSync();
                        onRefresh();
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
        </div>
      </div>
    </div>
  );
}
