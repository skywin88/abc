"use client";

import type { AdItem } from "@/components/ads/SiteRuntimeProvider";

function animationClassOf(preset: AdItem["animationPreset"]): string {
  switch (preset) {
    case "glow_pulse":
      return "ad-glow-pulse";
    case "shimmer":
      return "ad-shimmer";
    case "shake":
      return "ad-shake";
    case "hover_zoom":
      return "ad-hover-zoom";
    default:
      return "";
  }
}

function safeHref(raw?: string | null): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw, "https://rapphim.local");
    if (parsed.protocol === "http:" || parsed.protocol === "https:" || raw.startsWith("/")) {
      return raw;
    }
    return null;
  } catch {
    return null;
  }
}

export function CreativeRenderer({
  ad,
  isMobile,
  onClick,
  compact = false,
}: {
  ad: AdItem;
  isMobile: boolean;
  onClick: () => void;
  compact?: boolean;
}) {
  const mediaSrc = (isMobile && ad.mobileMediaUrl ? ad.mobileMediaUrl : ad.mediaUrl) || ad.mediaUrl;
  const href = safeHref(ad.targetUrl);
  const animClass = animationClassOf(ad.animationPreset);

  if (ad.mediaType === "iframe" && safeHref(ad.mediaUrl || ad.targetUrl)) {
    const frameSrc = safeHref(ad.mediaUrl || ad.targetUrl) ?? "";
    return (
      <div className={`overflow-hidden rounded-xl border border-border bg-surface ${animClass}`}>
        <iframe
          src={frameSrc}
          title={ad.title}
          sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox allow-forms"
          referrerPolicy="no-referrer"
          style={{
            width: ad.widthPx ? `${ad.widthPx}px` : "100%",
            height: ad.heightPx ? `${ad.heightPx}px` : compact ? "70px" : "220px",
          }}
          className="max-w-full border-0"
        />
      </div>
    );
  }

  if (ad.mediaType === "custom_html" && ad.htmlContent) {
    return (
      <div className={`overflow-hidden rounded-xl border border-border bg-surface ${animClass}`}>
        <iframe
          srcDoc={`<!doctype html><html><body style="margin:0;overflow:hidden;background:transparent">${ad.htmlContent}</body></html>`}
          title={ad.title}
          sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox allow-forms"
          style={{
            width: ad.widthPx ? `${ad.widthPx}px` : "100%",
            height: ad.heightPx ? `${ad.heightPx}px` : compact ? "72px" : "220px",
          }}
          className="max-w-full border-0"
        />
      </div>
    );
  }

  const content =
    ad.mediaType === "video" && mediaSrc ? (
      <video
        src={mediaSrc}
        autoPlay
        muted
        loop
        playsInline
        className={`w-full object-cover ${compact ? "max-h-14 sm:max-h-[86px]" : "max-h-[300px]"}`}
      />
    ) : mediaSrc ? (
      // Dung img thuong de admin dan URL anh banner tu bat ky domain nao khong can sua next.config.
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={mediaSrc}
        alt={ad.title}
        loading="lazy"
        style={{
          width: ad.widthPx ? `${ad.widthPx}px` : undefined,
          height: ad.heightPx ? `${ad.heightPx}px` : undefined,
        }}
        className={`w-full object-contain ${compact ? "max-h-14 sm:max-h-[86px]" : "max-h-[260px]"}`}
      />
    ) : (
      <div className="flex items-center justify-between gap-3 bg-surface/95 px-4 py-3 text-sm text-fg">
        <div>
          <p className="font-semibold text-fg">{ad.title}</p>
          {ad.ctaText && <p className="text-xs text-brand">{ad.ctaText}</p>}
        </div>
        {ad.ctaText && (
          <span className="shrink-0 rounded-full bg-brand px-3 py-1 text-xs font-bold text-brand-fg">
            {ad.ctaText}
          </span>
        )}
      </div>
    );

  const wrapperClass = `group relative block overflow-hidden rounded-xl border border-border/80 bg-surface/90 shadow-lg backdrop-blur-md ${animClass}`;

  if (href) {
    return (
      <a
        href={href}
        target={ad.openInNewTab ? "_blank" : "_self"}
        rel={ad.openInNewTab ? "noopener noreferrer nofollow" : undefined}
        onClick={onClick}
        className={wrapperClass}
      >
        {content}
        {ad.badgeLabel && (
          <span className="pointer-events-none absolute left-2 top-1.5 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-medium text-white/85">
            {ad.badgeLabel}
          </span>
        )}
      </a>
    );
  }

  return (
    <div className={wrapperClass}>
      {content}
      {ad.badgeLabel && (
        <span className="pointer-events-none absolute left-2 top-1.5 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-medium text-white/85">
          {ad.badgeLabel}
        </span>
      )}
    </div>
  );
}
