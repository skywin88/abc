"use client";

import { usePathname, useSelectedLayoutSegments } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

export type AdPlacementType =
  | "header_banner"
  | "sidebar_banner"
  | "watch_below_player"
  | "catfish_bottom"
  | "floating_corner"
  | "popup_overlay"
  | "player_preroll"
  | "popunder";

export type AdMediaType =
  | "image"
  | "animated_image"
  | "video"
  | "vast_xml"
  | "custom_html"
  | "iframe";

export type AdAnimationPreset = "none" | "glow_pulse" | "shimmer" | "shake" | "hover_zoom";

export interface AdItem {
  id: string;
  title: string;
  placement: AdPlacementType;
  mediaType: AdMediaType;
  mediaUrl: string;
  mobileMediaUrl: string;
  targetUrl: string;
  htmlContent: string;
  vastUrl: string;
  animationPreset: AdAnimationPreset;
  deviceTarget: "all" | "desktop" | "mobile";
  isActive: boolean;
  priority: number;
  allowClose: boolean;
  openInNewTab: boolean;
  skipDelaySeconds: number;
  cooldownMinutes: number;
  startAt: string | null;
  endAt: string | null;
  excludePaths: string;
  ctaText: string;
  badgeLabel: string;
  widthPx: number | null;
  heightPx: number | null;
  impressions: number;
  clicks: number;
  createdAt: string;
}

export interface SiteConfig {
  siteName: string;
  siteSlogan: string;
  logoUrl: string;
  faviconUrl: string;
  headerAnnouncementEnabled: boolean;
  headerAnnouncementText: string;
  headerAnnouncementLink: string;
  playerNoticeText: string;
  footerText: string;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  defaultTheme: "dark" | "light";
  brandColor: string;
}

export interface AdsConfig {
  masterEnabled: boolean;
  hideForVip: boolean;
  prerollEnabled: boolean;
  popunderEnabled: boolean;
  popunderCooldownSec: number;
}

export interface MovieOverride {
  key: string;
  provider: string;
  slug: string;
  hidden: boolean;
  featured: boolean;
  badge: string;
  customTitle: string;
  customPoster: string;
  notice: string;
}

export interface SystemNotice {
  id: string;
  title: string;
  message: string;
  target: string;
  createdAt: string;
}

const DEFAULT_SITE: SiteConfig = {
  siteName: "RapPhim",
  siteSlogan: "Rạp chiếu phim trực tuyến chất lượng cao",
  logoUrl: "",
  faviconUrl: "",
  headerAnnouncementEnabled: false,
  headerAnnouncementText: "",
  headerAnnouncementLink: "",
  playerNoticeText: "",
  footerText: "RapPhim — Xem phim điện ảnh trực tuyến chất lượng cao.",
  maintenanceMode: false,
  maintenanceMessage: "Hệ thống đang bảo trì nâng cấp, vui lòng quay lại sau ít phút.",
  defaultTheme: "dark",
  brandColor: "#c9a45c",
};

const DEFAULT_ADS_CONFIG: AdsConfig = {
  masterEnabled: true,
  hideForVip: true,
  prerollEnabled: true,
  popunderEnabled: false,
  popunderCooldownSec: 90,
};

const SYNC_CHANNEL = "rapphim-live-sync";
const SYNC_STORAGE_KEY = "rapphim.live.version";
const COOLDOWN_PREFIX = "rapphim.ad.cool.";
const POPUNDER_TS_KEY = "rapphim.pu.ts";

/** Phat tin hieu de moi tab dang mo tu tai lai cau hinh va quang cao ngay lap tuc. */
export function broadcastLiveConfigSync(): void {
  const stamp = String(Date.now());
  try {
    localStorage.setItem(SYNC_STORAGE_KEY, stamp);
  } catch {
    // Bo qua neu trinh duyet chan storage.
  }
  if (typeof BroadcastChannel !== "undefined") {
    try {
      const ch = new BroadcastChannel(SYNC_CHANNEL);
      ch.postMessage(stamp);
      ch.close();
    } catch {
      // Bo qua neu BroadcastChannel khong ho tro.
    }
  }
}

interface SiteRuntimeValue {
  site: SiteConfig;
  adsConfig: AdsConfig;
  placements: AdItem[];
  adsEnabled: boolean;
  isMobile: boolean;
  movieOverrides: Record<string, MovieOverride>;
  notices: SystemNotice[];
  configVersion: number;
  getAds: (placement: AdPlacementType) => AdItem[];
  dismissAd: (ad: AdItem) => void;
  trackTelemetry: (adId: string, event: "impression" | "click") => void;
  refreshNow: () => void;
  syncConfigVersion: (serverVersion: number) => void;
}

const SiteRuntimeContext = createContext<SiteRuntimeValue | null>(null);

export function useSiteRuntime(): SiteRuntimeValue {
  const ctx = useContext(SiteRuntimeContext);
  if (!ctx) {
    throw new Error("useSiteRuntime must be used inside SiteRuntimeProvider");
  }
  return ctx;
}

function isCooldownActive(adId: string, cooldownMinutes: number): boolean {
  if (cooldownMinutes <= 0) return false;
  try {
    const raw = sessionStorage.getItem(`${COOLDOWN_PREFIX}${adId}`);
    if (!raw) return false;
    const closedAt = Number(raw);
    return Number.isFinite(closedAt) && Date.now() - closedAt < cooldownMinutes * 60_000;
  } catch {
    return false;
  }
}

export function SiteRuntimeProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname() || "/";
  const segments = useSelectedLayoutSegments();
  const isAdminRoute =
    segments[0] === "(admin)" ||
    segments[0] === "admin" ||
    pathname.startsWith("/admin") ||
    pathname.startsWith("/cms") ||
    pathname === "/login";

  const [site, setSite] = useState<SiteConfig>(DEFAULT_SITE);
  const [adsConfig, setAdsConfig] = useState<AdsConfig>(DEFAULT_ADS_CONFIG);
  const [placements, setPlacements] = useState<AdItem[]>([]);
  const [adsEnabled, setAdsEnabled] = useState(true);
  const [movieOverrides, setMovieOverrides] = useState<Record<string, MovieOverride>>({});
  const [notices, setNotices] = useState<SystemNotice[]>([]);
  const [configVersion, setConfigVersion] = useState(0);
  const [isMobile, setIsMobile] = useState(false);
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(() => new Set());
  const [tick, setTick] = useState(0);

  const trackedImpressions = useRef<Set<string>>(new Set());
  const loadedVersionRef = useRef(0);

  const refreshNow = useCallback(() => {
    setTick((n) => n + 1);
  }, []);

  const syncConfigVersion = useCallback(
    (serverVersion: number) => {
      if (
        typeof serverVersion === "number" &&
        Number.isFinite(serverVersion) &&
        serverVersion > loadedVersionRef.current
      ) {
        loadedVersionRef.current = serverVersion;
        refreshNow();
      }
    },
    [refreshNow],
  );

  useEffect(() => {
    const checkViewport = () => setIsMobile(window.innerWidth < 768);
    checkViewport();
    window.addEventListener("resize", checkViewport);
    return () => window.removeEventListener("resize", checkViewport);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const device = isMobile ? "mobile" : "desktop";

    async function loadAll() {
      try {
        const [siteRes, adsRes] = await Promise.all([
          fetch("/api/site-config", { cache: "no-store" }),
          isAdminRoute
            ? Promise.resolve(null)
            : fetch(
                `/api/layout/placements?device=${device}&path=${encodeURIComponent(pathname)}`,
                { cache: "no-store" },
              ),
        ]);

        let nextVersion = loadedVersionRef.current;

        if (!cancelled && siteRes.ok) {
          const siteJson = await siteRes.json();
          const data = siteJson?.data;
          if (data?.site) setSite({ ...DEFAULT_SITE, ...data.site });
          if (data?.ads) setAdsConfig({ ...DEFAULT_ADS_CONFIG, ...data.ads });
          if (data?.movieOverrides) setMovieOverrides(data.movieOverrides);
          if (Array.isArray(data?.notices)) setNotices(data.notices);
          if (typeof data?.configVersion === "number" && Number.isFinite(data.configVersion)) {
            nextVersion = Math.max(nextVersion, data.configVersion);
          }
        }

        if (!cancelled && adsRes && adsRes.ok) {
          const adsJson = await adsRes.json();
          const data = adsJson?.data;
          setAdsEnabled(Boolean(data?.enabled));
          setPlacements(Array.isArray(data?.placements) ? data.placements : []);
          if (typeof data?.configVersion === "number" && Number.isFinite(data.configVersion)) {
            nextVersion = Math.max(nextVersion, data.configVersion);
          }
        }

        if (!cancelled && nextVersion > 0) {
          loadedVersionRef.current = nextVersion;
          setConfigVersion(nextVersion);
        }
      } catch {
        // Giu trang thai an toan khi backend dang khoi dong lai.
      }
    }

    loadAll();
    return () => {
      cancelled = true;
    };
  }, [pathname, isAdminRoute, isMobile, tick]);

  // Ap mau thuong hieu dong tu Admin len CSS variable --brand.
  useEffect(() => {
    if (site.brandColor && /^#[0-9a-fA-F]{3,8}$/.test(site.brandColor)) {
      document.documentElement.style.setProperty("--brand", site.brandColor);
      document.documentElement.style.setProperty("--chip-active", site.brandColor);
    }
    if (site.faviconUrl) {
      let link = document.querySelector<HTMLLinkElement>("link[rel='icon']");
      if (!link) {
        link = document.createElement("link");
        link.rel = "icon";
        document.head.appendChild(link);
      }
      link.href = site.faviconUrl;
    }
  }, [site.brandColor, site.faviconUrl]);

  // Lang nghe BroadcastChannel + storage + focus + rapphim:config-sync de cap nhat ngay khi Admin thay doi.
  useEffect(() => {
    const onFocus = () => refreshNow();
    const onStorage = (event: StorageEvent) => {
      if (event.key === SYNC_STORAGE_KEY) refreshNow();
    };
    const onConfigSync = (event: Event) => {
      const customEvent = event as CustomEvent<unknown>;
      const detail = customEvent.detail;
      if (typeof detail === "number") {
        syncConfigVersion(detail);
      } else if (
        typeof detail === "object" &&
        detail !== null &&
        typeof (detail as { configVersion?: unknown }).configVersion === "number"
      ) {
        syncConfigVersion((detail as { configVersion: number }).configVersion);
      } else {
        refreshNow();
      }
    };

    window.addEventListener("focus", onFocus);
    window.addEventListener("storage", onStorage);
    window.addEventListener("rapphim:config-sync", onConfigSync);

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== "undefined") {
      try {
        channel = new BroadcastChannel(SYNC_CHANNEL);
        channel.onmessage = () => refreshNow();
      } catch {
        channel = null;
      }
    }

    return () => {
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("rapphim:config-sync", onConfigSync);
      channel?.close();
    };
  }, [refreshNow, syncConfigVersion]);

  const dismissAd = useCallback((ad: AdItem) => {
    setDismissedIds((prev) => {
      const next = new Set(prev);
      next.add(ad.id);
      return next;
    });
    if (ad.cooldownMinutes > 0) {
      try {
        sessionStorage.setItem(`${COOLDOWN_PREFIX}${ad.id}`, String(Date.now()));
      } catch {
        // Bo qua neu sessionStorage bi chan.
      }
    }
  }, []);

  const trackTelemetry = useCallback(
    (adId: string, event: "impression" | "click") => {
      if (event === "impression") {
        const key = `${pathname}::${adId}`;
        if (trackedImpressions.current.has(key)) return;
        trackedImpressions.current.add(key);
      }
      fetch("/api/layout/telemetry", {
        method: "POST",
        keepalive: true,
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: adId, t: event === "click" ? "c" : "imp" }),
      }).catch(() => undefined);
    },
    [pathname],
  );

  const getAds = useCallback(
    (placement: AdPlacementType): AdItem[] => {
      if (isAdminRoute || !adsEnabled || !adsConfig.masterEnabled) return [];
      return placements.filter(
        (ad) =>
          ad.placement === placement &&
          !dismissedIds.has(ad.id) &&
          !isCooldownActive(ad.id, ad.cooldownMinutes),
      );
    },
    [isAdminRoute, adsEnabled, adsConfig.masterEnabled, placements, dismissedIds],
  );

  // Kich hoat Popunder khi duoc bat trong Admin (co cooldown chong spam).
  useEffect(() => {
    if (isAdminRoute || !adsEnabled || !adsConfig.popunderEnabled) return;
    const popunderAd = getAds("popunder")[0];
    if (!popunderAd || !popunderAd.targetUrl) return;

    const onClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target || target.closest("[data-no-popunder='true']")) return;
      try {
        const last = Number(localStorage.getItem(POPUNDER_TS_KEY) ?? "0");
        if (Date.now() - last < adsConfig.popunderCooldownSec * 1000) return;
        localStorage.setItem(POPUNDER_TS_KEY, String(Date.now()));
        trackTelemetry(popunderAd.id, "click");
        window.open(popunderAd.targetUrl, "_blank", "noopener,noreferrer");
      } catch {
        // Bo qua neu trinh duyet chan popup.
      }
    };

    window.addEventListener("click", onClick);
    return () => window.removeEventListener("click", onClick);
  }, [isAdminRoute, adsEnabled, adsConfig.popunderEnabled, adsConfig.popunderCooldownSec, getAds, trackTelemetry]);

  const value = useMemo<SiteRuntimeValue>(
    () => ({
      site,
      adsConfig,
      placements,
      adsEnabled,
      isMobile,
      movieOverrides,
      notices,
      configVersion,
      getAds,
      dismissAd,
      trackTelemetry,
      refreshNow,
      syncConfigVersion,
    }),
    [
      site,
      adsConfig,
      placements,
      adsEnabled,
      isMobile,
      movieOverrides,
      notices,
      configVersion,
      getAds,
      dismissAd,
      trackTelemetry,
      refreshNow,
      syncConfigVersion,
    ],
  );

  return <SiteRuntimeContext.Provider value={value}>{children}</SiteRuntimeContext.Provider>;
}
