"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";

import { SourceManager } from "@/components/admin/SourceManager";
import { CheckIcon } from "@/components/ui/icons";
import type { AdStripProfile } from "@/lib/ad-strip-config";

import {
  AdminApiError,
  getCrawlStatus,
  getHlsRules,
  runCrawlSync,
  saveCrawlConfig,
  saveHlsRules,
} from "../shared/admin-api";
import {
  hasAdminPerm,
  type AdminAuthUser,
  type AdStripConfig,
  type CrawlStatus,
} from "../shared/admin-types";

interface StreamingBridgeProps {
  user: AdminAuthUser;
  round: number;
  onNotify: (kind: "ok" | "err", text: string) => void;
}

export function StreamingBridge({ user, round, onNotify }: StreamingBridgeProps) {
  const [crawl, setCrawl] = useState<CrawlStatus | null>(null);
  const [crawlForm, setCrawlForm] = useState({
    provider: "kkphim",
    pages: 2,
    slug: "",
    clearCacheFirst: true,
  });
  const [runningCrawl, setRunningCrawl] = useState(false);

  const [hlsRules, setHlsRules] = useState<AdStripConfig | null>(null);
  const [hlsText, setHlsText] = useState({ blockedDomains: "", adKeywords: "", adUrlRegexes: "" });
  const [savingHls, setSavingHls] = useState(false);

  const canCreateCrawl = hasAdminPerm(user, "streaming", "create");
  const canEditRules = hasAdminPerm(user, "streaming", "edit");
  const canDeleteCrawl = hasAdminPerm(user, "streaming", "delete");

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const [crawlData, hlsData] = await Promise.all([
          getCrawlStatus().catch(() => null),
          getHlsRules().catch(() => null),
        ]);
        if (cancelled) return;
        if (crawlData) setCrawl(crawlData);
        if (hlsData) {
          setHlsRules(hlsData);
          setHlsText({
            blockedDomains: hlsData.blockedDomains.join("\n"),
            adKeywords: hlsData.adKeywords.join(", "),
            adUrlRegexes: hlsData.adUrlRegexes.join("\n"),
          });
        }
      } catch {
        // Bo qua loi tam thoi.
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [round]);

  const handleRunCrawl = useCallback(async () => {
    if (!canCreateCrawl || runningCrawl) return;
    setRunningCrawl(true);
    try {
      const next = await runCrawlSync(crawlForm);
      setCrawl(next);
      onNotify("ok", next.lastSummary);
    } catch (err) {
      onNotify("err", err instanceof AdminApiError ? err.message : "Đồng bộ thất bại.");
    } finally {
      setRunningCrawl(false);
    }
  }, [canCreateCrawl, crawlForm, onNotify, runningCrawl]);

  const handleSaveHls = useCallback(
    async (event: FormEvent) => {
      event.preventDefault();
      if (!hlsRules || !canEditRules || savingHls) return;
      setSavingHls(true);
      try {
        const saved = await saveHlsRules({
          ...hlsRules,
          blockedDomains: hlsText.blockedDomains.split(/\r?\n|,/).map((s) => s.trim()).filter(Boolean),
          adKeywords: hlsText.adKeywords.split(/\r?\n|,/).map((s) => s.trim()).filter(Boolean),
          adUrlRegexes: hlsText.adUrlRegexes.split(/\r?\n/).map((s) => s.trim()).filter(Boolean),
        });
        setHlsRules(saved);
        onNotify("ok", "Đã lưu rule lọc quảng cáo HLS.");
      } catch (err) {
        onNotify("err", err instanceof AdminApiError ? err.message : "Lỗi lưu rule lọc HLS.");
      } finally {
        setSavingHls(false);
      }
    },
    [canEditRules, hlsRules, hlsText, onNotify, savingHls],
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-brand/35 bg-brand/10 px-4 py-3 text-xs">
        <span className="font-bold text-brand">Bản chuyển tiếp Máy chủ & Bộ lọc HLS Pha 4</span>
        <span className="text-muted">Quản lý nguồn phim, crawl cache và cấu hình cắt quảng cáo M3U8.</span>
      </div>

      <section className="rounded-2xl border border-border bg-surface/80 p-5 text-xs">
        <h2 className="text-sm font-bold text-fg">Crawl & Đồng bộ Cache tức thì</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-4">
          <label className="block">
            <span className="text-muted">Máy chủ</span>
            <input
              value={crawlForm.provider}
              onChange={(e) => setCrawlForm({ ...crawlForm, provider: e.target.value })}
              className="mt-1 w-full rounded-xl border border-border bg-canvas px-3 py-2 text-fg"
            />
          </label>
          <label className="block">
            <span className="text-muted">Số trang (1-5)</span>
            <input
              type="number"
              min={1}
              max={5}
              value={crawlForm.pages}
              onChange={(e) => setCrawlForm({ ...crawlForm, pages: Number(e.target.value) || 1 })}
              className="mt-1 w-full rounded-xl border border-border bg-canvas px-3 py-2 text-fg"
            />
          </label>
          <label className="block">
            <span className="text-muted">Slug phim cụ thể</span>
            <input
              value={crawlForm.slug}
              onChange={(e) => setCrawlForm({ ...crawlForm, slug: e.target.value })}
              placeholder="Trống = trang mới"
              className="mt-1 w-full rounded-xl border border-border bg-canvas px-3 py-2 text-fg"
            />
          </label>
          <div className="flex items-end">
            {canCreateCrawl && (
              <button
                type="button"
                disabled={runningCrawl}
                onClick={() => void handleRunCrawl()}
                className="w-full rounded-full bg-brand px-4 py-2.5 font-bold text-brand-fg disabled:opacity-45"
              >
                {runningCrawl ? "Đang đồng bộ…" : "Chạy đồng bộ ngay"}
              </button>
            )}
          </div>
        </div>

        {crawl && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-muted">
            <span>Trạng thái: {crawl.lastSummary}</span>
            {canDeleteCrawl && (
              <label className="flex items-center gap-2 text-fg">
                <input
                  type="checkbox"
                  checked={crawl.autoSyncEnabled}
                  onChange={async (e) => {
                    const saved = await saveCrawlConfig({ autoSyncEnabled: e.target.checked });
                    setCrawl(saved);
                    onNotify("ok", "Đã lưu trạng thái đồng bộ tự động.");
                  }}
                />
                Đồng bộ tự động ({crawl.intervalMinutes} phút/lần)
              </label>
            )}
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-border bg-surface/80 p-5">
        <SourceManager embedded />
      </section>

      {hlsRules && (
        <form onSubmit={handleSaveHls} className="grid gap-4 rounded-2xl border border-border bg-surface/80 p-5 text-xs sm:grid-cols-2">
          <div className="flex flex-wrap items-center justify-between gap-3 sm:col-span-2">
            <label className="flex items-center gap-2 text-sm font-bold text-fg">
              <input
                type="checkbox"
                disabled={!canEditRules}
                checked={hlsRules.enabled}
                onChange={(e) => setHlsRules({ ...hlsRules, enabled: e.target.checked })}
              />
              Bật bộ lọc xoá quảng cáo M3U8
            </label>
            <select
              value={hlsRules.profile}
              disabled={!canEditRules}
              onChange={(e) => setHlsRules({ ...hlsRules, profile: e.target.value as AdStripProfile })}
              className="rounded-xl border border-border bg-canvas px-3 py-2 text-fg"
            >
              <option value="auto">Tự động (auto)</option>
              <option value="kkphim">Chuẩn Server #1</option>
              <option value="kkphim_strict">Chuẩn Server #1 (Nâng cao)</option>
              <option value="aggressive">Mạnh (aggressive)</option>
              <option value="none">Tắt lọc (none)</option>
            </select>
          </div>

          <label className="block">
            <span className="text-muted">Timeout tải manifest (ms)</span>
            <input
              type="number"
              disabled={!canEditRules}
              value={hlsRules.timeoutMs}
              onChange={(e) => setHlsRules({ ...hlsRules, timeoutMs: Number(e.target.value) || 5500 })}
              className="mt-1 w-full rounded-xl border border-border bg-canvas px-3 py-2 text-fg"
            />
          </label>

          <label className="block">
            <span className="text-muted">Thời lượng tối đa 1 khối QC (giây)</span>
            <input
              type="number"
              disabled={!canEditRules}
              value={hlsRules.maxAdGroupSeconds}
              onChange={(e) => setHlsRules({ ...hlsRules, maxAdGroupSeconds: Number(e.target.value) || 120 })}
              className="mt-1 w-full rounded-xl border border-border bg-canvas px-3 py-2 text-fg"
            />
          </label>

          <label className="block sm:col-span-2">
            <span className="text-muted">Domain chặn quảng cáo (mỗi dòng 1 domain)</span>
            <textarea
              rows={3}
              disabled={!canEditRules}
              value={hlsText.blockedDomains}
              onChange={(e) => setHlsText({ ...hlsText, blockedDomains: e.target.value })}
              className="mt-1 w-full rounded-xl border border-border bg-canvas px-3 py-2 font-mono text-fg"
            />
          </label>

          <label className="block sm:col-span-2">
            <span className="text-muted">Từ khoá chặn (phân cách bằng dấu phẩy hoặc xuống dòng)</span>
            <textarea
              rows={3}
              disabled={!canEditRules}
              value={hlsText.adKeywords}
              onChange={(e) => setHlsText({ ...hlsText, adKeywords: e.target.value })}
              className="mt-1 w-full rounded-xl border border-border bg-canvas px-3 py-2 font-mono text-fg"
            />
          </label>

          <label className="block sm:col-span-2">
            <span className="text-muted">Regex đường dẫn quảng cáo (mỗi dòng 1 biểu thức)</span>
            <textarea
              rows={2}
              disabled={!canEditRules}
              value={hlsText.adUrlRegexes}
              onChange={(e) => setHlsText({ ...hlsText, adUrlRegexes: e.target.value })}
              className="mt-1 w-full rounded-xl border border-border bg-canvas px-3 py-2 font-mono text-fg"
            />
          </label>

          {canEditRules && (
            <button type="submit" disabled={savingHls} className="inline-flex w-fit items-center gap-1.5 rounded-full bg-brand px-4 py-2 font-bold text-brand-fg">
              <CheckIcon width={14} height={14} />
              <span>{savingHls ? "Đang lưu…" : "Lưu rule lọc HLS"}</span>
            </button>
          )}
        </form>
      )}
    </div>
  );
}
