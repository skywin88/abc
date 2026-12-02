"use client";

import { useEffect, useState } from "react";

import { type AdItem } from "@/components/ads/SiteRuntimeProvider";
import { CloseIcon } from "@/components/ui/icons";
import { fireVastUrls, resolveVastCreative, type VastCreative } from "@/lib/vast-parser";

/**
 * Lop phat Pre-roll / VAST XML ngay tren khung VideoPlayer truoc khi phat phim chinh.
 */
export function VideoPrerollOverlay({
  ad,
  onTrack,
  onDone,
}: {
  ad: AdItem;
  onTrack: (event: "impression" | "click") => void;
  onDone: () => void;
}) {
  const [vast, setVast] = useState<VastCreative | null>(null);
  const [countdown, setCountdown] = useState(ad.skipDelaySeconds);
  const [muted, setMuted] = useState(true);

  const mediaUrl = vast?.mediaUrl ?? (ad.mediaType === "vast_xml" ? "" : ad.mediaUrl);
  const clickUrl = vast?.clickThroughUrl ?? (ad.targetUrl || null);
  const isImage = ad.mediaType === "image" || ad.mediaType === "animated_image";

  useEffect(() => {
    const controller = new AbortController();
    onTrack("impression");

    if (ad.mediaType === "vast_xml" && ad.vastUrl) {
      resolveVastCreative(ad.vastUrl, controller.signal).then((parsed) => {
        if (controller.signal.aborted) return;
        if (!parsed) {
          onDone();
          return;
        }
        setVast(parsed);
        if (parsed.skipOffsetSec !== null) {
          setCountdown(parsed.skipOffsetSec);
        }
        fireVastUrls(parsed.impressionUrls);
      });
    } else if (!ad.mediaUrl) {
      onDone();
    }

    return () => controller.abort();
  }, [ad, onTrack, onDone]);

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = window.setInterval(() => {
      setCountdown((c) => Math.max(0, c - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [countdown]);

  const handleAdClick = () => {
    onTrack("click");
    if (vast?.clickTrackingUrls.length) {
      fireVastUrls(vast.clickTrackingUrls);
    }
    if (clickUrl) {
      window.open(clickUrl, "_blank", "noopener,noreferrer");
    }
  };

  if (ad.mediaType === "vast_xml" && !vast) {
    return (
      <div className="absolute inset-0 z-30 grid place-items-center bg-black text-xs text-white/75">
        Đang tải quảng cáo…
      </div>
    );
  }

  return (
    <div
      data-no-popunder="true"
      className="absolute inset-0 z-30 flex items-center justify-center bg-black"
    >
      {isImage && mediaUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={mediaUrl}
          alt={ad.title}
          onClick={handleAdClick}
          className="size-full cursor-pointer object-contain"
        />
      ) : mediaUrl ? (
        <video
          src={mediaUrl}
          autoPlay
          muted={muted}
          playsInline
          onEnded={onDone}
          onError={onDone}
          onClick={handleAdClick}
          className="size-full cursor-pointer object-contain"
        />
      ) : null}

      <div className="absolute left-3 top-3 flex items-center gap-2 rounded-full bg-black/75 px-3 py-1 text-xs text-white">
        <span className="font-semibold text-brand">{ad.badgeLabel || "Tài trợ"}</span>
        <span className="max-w-[180px] truncate text-white/85">{ad.title}</span>
      </div>

      <div className="absolute bottom-4 right-3 flex items-center gap-2">
        {!isImage && (
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            className="rounded-full bg-black/75 px-3 py-1.5 text-xs font-medium text-white hover:bg-black"
          >
            {muted ? "Bật tiếng" : "Tắt tiếng"}
          </button>
        )}

        {clickUrl && (
          <button
            type="button"
            onClick={handleAdClick}
            className="rounded-full bg-brand px-3.5 py-1.5 text-xs font-bold text-brand-fg hover:brightness-110"
          >
            {ad.ctaText || "Tìm hiểu thêm"}
          </button>
        )}

        <button
          type="button"
          disabled={countdown > 0}
          onClick={onDone}
          className="flex items-center gap-1.5 rounded-full border border-white/25 bg-black/80 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-black disabled:opacity-75"
        >
          {countdown > 0 ? (
            `Bỏ qua sau ${countdown}s`
          ) : (
            <>
              Bỏ qua quảng cáo
              <CloseIcon width={13} height={13} />
            </>
          )}
        </button>
      </div>
    </div>
  );
}
