"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { CreativeRenderer } from "@/components/ads/CreativeRenderer";
import {
  useSiteRuntime,
  type AdItem,
  type AdPlacementType,
} from "@/components/ads/SiteRuntimeProvider";
import { CloseIcon } from "@/components/ui/icons";

function AdBox({
  ad,
  isMobile,
  compact = false,
  onClose,
  onTrack,
}: {
  ad: AdItem;
  isMobile: boolean;
  compact?: boolean;
  onClose: () => void;
  onTrack: (event: "impression" | "click") => void;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry?.isIntersecting && entry.intersectionRatio >= 0.4) {
          timer = setTimeout(() => onTrack("impression"), 700);
        } else if (timer) {
          clearTimeout(timer);
          timer = null;
        }
      },
      { threshold: [0.4] },
    );
    observer.observe(el);
    return () => {
      if (timer) clearTimeout(timer);
      observer.disconnect();
    };
  }, [onTrack]);

  return (
    <div ref={ref} data-no-popunder="true" className="relative mx-auto w-fit max-w-full">
      <CreativeRenderer
        ad={ad}
        isMobile={isMobile}
        compact={compact}
        onClick={() => onTrack("click")}
      />
      {ad.allowClose && (
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onClose();
          }}
          aria-label="Đóng quảng cáo"
          className="absolute right-1.5 top-1.5 z-10 grid size-6 place-items-center rounded-full bg-black/75 text-white/90 transition hover:bg-black hover:text-brand"
        >
          <CloseIcon width={13} height={13} />
        </button>
      )}
    </div>
  );
}

/** Hien thi quang cao cho mot vi tri cu the (header_banner, sidebar_banner, watch_below_player). */
export function PlacementSlot({
  placement,
  className = "",
}: {
  placement: Extract<AdPlacementType, "header_banner" | "sidebar_banner" | "watch_below_player">;
  className?: string;
}) {
  const { getAds, isMobile, dismissAd, trackTelemetry } = useSiteRuntime();
  const ad = getAds(placement)[0];
  if (!ad) return null;

  return (
    <div className={`w-full ${className}`}>
      <AdBox
        ad={ad}
        isMobile={isMobile}
        onClose={() => dismissAd(ad)}
        onTrack={(evt) => trackTelemetry(ad.id, evt)}
      />
    </div>
  );
}

/** Thanh thong bao dau trang & lop phu quang cao toan cuc (catfish, floating, popup, bao tri). */
export function GlobalLayoutChrome() {
  const pathname = usePathname() || "/";
  const isAdminRoute = pathname.startsWith("/admin") || pathname.startsWith("/cms");
  const { site, getAds, isMobile, dismissAd, trackTelemetry } = useSiteRuntime();
  const [noticeHidden, setNoticeHidden] = useState(false);

  const catfish = getAds("catfish_bottom")[0];
  const floating = getAds("floating_corner")[0];
  const popup = getAds("popup_overlay")[0];

  useEffect(() => {
    if (!popup) return;
    trackTelemetry(popup.id, "impression");
  }, [popup, trackTelemetry]);

  if (isAdminRoute) return null;

  return (
    <>
      {site.maintenanceMode && (
        <div className="fixed inset-0 z-[150] grid place-items-center bg-canvas/95 px-6 text-center backdrop-blur-xl">
          <div className="max-w-md rounded-2xl border border-brand/35 bg-surface p-6 shadow-2xl">
            <p className="text-xs font-bold uppercase tracking-widest text-brand">{site.siteName}</p>
            <h2 className="mt-2 text-xl font-bold text-fg">Hệ thống đang bảo trì</h2>
            <p className="mt-2 text-sm text-muted">{site.maintenanceMessage}</p>
          </div>
        </div>
      )}

      {site.headerAnnouncementEnabled && site.headerAnnouncementText && !noticeHidden && (
        <div className="fixed left-1/2 top-3 z-30 flex max-w-[92vw] -translate-x-1/2 items-center gap-3 rounded-full border border-brand/40 bg-surface/90 px-4 py-1.5 text-xs text-fg shadow-xl backdrop-blur-xl md:left-[calc(50%+36px)]">
          {site.headerAnnouncementLink ? (
            <Link href={site.headerAnnouncementLink} className="truncate font-medium hover:text-brand">
              {site.headerAnnouncementText}
            </Link>
          ) : (
            <span className="truncate font-medium">{site.headerAnnouncementText}</span>
          )}
          <button
            type="button"
            onClick={() => setNoticeHidden(true)}
            aria-label="Ẩn thông báo"
            className="text-muted hover:text-fg"
          >
            <CloseIcon width={13} height={13} />
          </button>
        </div>
      )}

      {popup && (
        <div
          data-no-popunder="true"
          className="fixed inset-0 z-[120] grid place-items-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => popup.allowClose && dismissAd(popup)}
        >
          <div className="relative max-h-[85vh] max-w-lg" onClick={(e) => e.stopPropagation()}>
            <CreativeRenderer
              ad={popup}
              isMobile={isMobile}
              onClick={() => trackTelemetry(popup.id, "click")}
            />
            {popup.allowClose && (
              <button
                type="button"
                onClick={() => dismissAd(popup)}
                aria-label="Đóng popup"
                className="mt-2 w-full rounded-full border border-border bg-surface py-2 text-xs font-semibold text-fg transition hover:bg-surface-hover"
              >
                Đóng quảng cáo
              </button>
            )}
          </div>
        </div>
      )}

      {floating && (
        <div
          data-no-popunder="true"
          className={`fixed right-3 z-40 w-[220px] sm:w-[280px] ${
            catfish ? "bottom-40 md:bottom-28" : "bottom-24 md:bottom-3"
          }`}
        >
          <AdBox
            ad={floating}
            isMobile={isMobile}
            compact
            onClose={() => dismissAd(floating)}
            onTrack={(evt) => trackTelemetry(floating.id, evt)}
          />
        </div>
      )}

      {catfish && (
        <div
          data-no-popunder="true"
          className="fixed inset-x-0 bottom-[76px] z-40 flex justify-center px-2 pb-[max(6px,env(safe-area-inset-bottom))] md:bottom-0 md:left-[72px]"
        >
          <AdBox
            ad={catfish}
            isMobile={isMobile}
            compact
            onClose={() => dismissAd(catfish)}
            onTrack={(evt) => trackTelemetry(catfish.id, evt)}
          />
        </div>
      )}
    </>
  );
}
