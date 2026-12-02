"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";

import { broadcastLiveConfigSync } from "@/components/ads/SiteRuntimeProvider";
import { TrashIcon } from "@/components/ui/icons";

import {
  AdminApiError,
  deleteMovieOverride,
  getMovieOverrides,
  saveMovieOverride,
  searchAdminMovies,
} from "../shared/admin-api";
import {
  hasAdminPerm,
  type AdminAuthUser,
  type MovieOverride,
  type MovieOverrideInput,
  type SearchMovieItem,
} from "../shared/admin-types";

interface LegacyMoviesBridgeProps {
  user: AdminAuthUser;
  round: number;
  onNotify: (kind: "ok" | "err", text: string) => void;
  onRefresh: () => void;
}

export function LegacyMoviesBridge({ user, round, onNotify, onRefresh }: LegacyMoviesBridgeProps) {
  const [provider, setProvider] = useState("kkphim");
  const [keyword, setKeyword] = useState("");
  const [results, setResults] = useState<SearchMovieItem[]>([]);
  const [overrides, setOverrides] = useState<MovieOverride[]>([]);
  const [form, setForm] = useState<MovieOverrideInput>({
    provider: "kkphim",
    slug: "",
    hidden: false,
    featured: false,
    badge: "",
    customTitle: "",
    customPoster: "",
    notice: "",
  });
  const [searching, setSearching] = useState(false);
  const [saving, setSaving] = useState(false);

  const canEdit = hasAdminPerm(user, "movies", "edit");
  const canDelete = hasAdminPerm(user, "movies", "delete");

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const list = await getMovieOverrides();
        if (!cancelled) setOverrides(list);
      } catch (err) {
        if (!cancelled) {
          onNotify("err", err instanceof Error ? err.message : "Không tải được danh sách ghi đè phim.");
        }
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [onNotify, round]);

  const handleSearch = useCallback(
    async (event: FormEvent) => {
      event.preventDefault();
      if (searching) return;
      setSearching(true);
      try {
        const list = await searchAdminMovies(provider, keyword);
        setResults(list);
      } catch (err) {
        onNotify("err", err instanceof AdminApiError ? err.message : "Không tìm được phim.");
      } finally {
        setSearching(false);
      }
    },
    [keyword, onNotify, provider, searching],
  );

  const handleSave = useCallback(
    async (event: FormEvent) => {
      event.preventDefault();
      if (!canEdit || saving || !form.slug.trim()) return;
      setSaving(true);
      try {
        await saveMovieOverride(form);
        broadcastLiveConfigSync();
        onNotify("ok", `Đã lưu cấu hình hiển thị cho ${form.provider}:${form.slug}.`);
        onRefresh();
      } catch (err) {
        onNotify("err", err instanceof AdminApiError ? err.message : "Không lưu được ghi đè phim.");
      } finally {
        setSaving(false);
      }
    },
    [canEdit, form, onNotify, onRefresh, saving],
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-brand/35 bg-brand/10 px-4 py-3 text-xs">
        <span className="font-bold text-brand">Bản chuyển tiếp cho Kho phim & Bộ sưu tập Pha 3</span>
        <span className="text-muted">Tìm kiếm liên nguồn và ghim/ẩn/gắn nhãn phim qua `/api/admin/movies*`.</span>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="space-y-4 rounded-2xl border border-border bg-surface/80 p-5 text-xs">
          <h2 className="text-sm font-bold text-fg">Tìm kiếm phim trên các máy chủ</h2>
          <form onSubmit={handleSearch} className="flex gap-2">
            <select
              value={provider}
              onChange={(e) => setProvider(e.target.value)}
              className="rounded-xl border border-border bg-canvas px-3 py-2 text-fg"
            >
              <option value="kkphim">Server #1</option>
              <option value="nguonc">Server #2</option>
              <option value="vsmov">Server #3</option>
              <option value="homelab">Server #4</option>
            </select>
            <input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="Tên phim hoặc để trống lấy mới nhất"
              className="min-w-0 flex-1 rounded-xl border border-border bg-canvas px-3 py-2 text-fg"
            />
            <button type="submit" disabled={searching} className="rounded-xl bg-brand px-4 py-2 font-bold text-brand-fg">
              {searching ? "Tìm…" : "Tìm"}
            </button>
          </form>

          <div className="max-h-96 space-y-2 overflow-y-auto">
            {results.map((m) => (
              <div
                key={`${m.provider}:${m.slug}`}
                className="flex items-center justify-between gap-2 rounded-xl border border-border bg-canvas/60 px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="truncate font-semibold text-fg">{m.name}</p>
                  <p className="truncate text-[11px] text-muted">
                    {m.provider}:{m.slug} · {m.year ?? "N/A"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setForm({
                      provider: m.provider,
                      slug: m.slug,
                      hidden: false,
                      featured: true,
                      badge: "Nổi bật",
                      customTitle: "",
                      customPoster: "",
                      notice: "",
                    })
                  }
                  className="shrink-0 rounded-full border border-border bg-surface px-3 py-1 font-semibold text-fg hover:border-brand/50"
                >
                  Chọn cấu hình
                </button>
              </div>
            ))}
          </div>
        </section>

        <div className="space-y-4 text-xs">
          <form onSubmit={handleSave} className="grid gap-3 rounded-2xl border border-border bg-surface/80 p-5 sm:grid-cols-2">
            <h2 className="text-sm font-bold text-fg sm:col-span-2">Ghim / Ẩn / Gắn nhãn phim</h2>

            <label className="block">
              <span className="text-muted">Máy chủ</span>
              <input
                value={form.provider}
                disabled={!canEdit}
                onChange={(e) => setForm({ ...form, provider: e.target.value })}
                className="mt-1 w-full rounded-xl border border-border bg-canvas px-3 py-2 text-fg"
              />
            </label>

            <label className="block">
              <span className="text-muted">Slug phim</span>
              <input
                required
                value={form.slug}
                disabled={!canEdit}
                onChange={(e) => setForm({ ...form, slug: e.target.value })}
                className="mt-1 w-full rounded-xl border border-border bg-canvas px-3 py-2 text-fg"
              />
            </label>

            <label className="block">
              <span className="text-muted">Nhãn hiển thị (VD: HOT)</span>
              <input
                value={form.badge}
                disabled={!canEdit}
                onChange={(e) => setForm({ ...form, badge: e.target.value })}
                className="mt-1 w-full rounded-xl border border-border bg-canvas px-3 py-2 text-fg"
              />
            </label>

            <label className="block">
              <span className="text-muted">Thông báo trên trang xem</span>
              <input
                value={form.notice}
                disabled={!canEdit}
                onChange={(e) => setForm({ ...form, notice: e.target.value })}
                className="mt-1 w-full rounded-xl border border-border bg-canvas px-3 py-2 text-fg"
              />
            </label>

            <div className="flex gap-4 sm:col-span-2">
              <label className="flex items-center gap-2 text-fg">
                <input
                  type="checkbox"
                  disabled={!canEdit}
                  checked={form.featured}
                  onChange={(e) => setForm({ ...form, featured: e.target.checked })}
                />
                Ghim nổi bật
              </label>
              <label className="flex items-center gap-2 text-fg">
                <input
                  type="checkbox"
                  disabled={!canEdit}
                  checked={form.hidden}
                  onChange={(e) => setForm({ ...form, hidden: e.target.checked })}
                />
                Ẩn phim này
              </label>
            </div>

            {canEdit && (
              <button
                type="submit"
                disabled={saving}
                className="rounded-full bg-brand px-4 py-2 font-bold text-brand-fg sm:col-span-2"
              >
                {saving ? "Đang lưu…" : "Lưu cấu hình phim"}
              </button>
            )}
          </form>

          <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface/80">
            {overrides.length === 0 ? (
              <p className="p-4 text-muted">Chưa có phim nào được tuỳ chỉnh hiển thị.</p>
            ) : (
              overrides.map((ov) => (
                <div key={ov.key} className="flex items-center justify-between gap-2 px-4 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-fg">{ov.key}</p>
                    <p className="text-[11px] text-muted">
                      {ov.featured ? "Ghim nổi bật" : "Thường"} {ov.hidden ? "· Đang ẩn" : ""} {ov.badge ? `· ${ov.badge}` : ""}
                    </p>
                  </div>
                  {canDelete && (
                    <button
                      type="button"
                      aria-label={`Xoá ghi đè ${ov.key}`}
                      onClick={async () => {
                        await deleteMovieOverride(ov.key);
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
