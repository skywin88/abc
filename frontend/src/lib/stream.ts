import type { Episode, EpisodeServer } from "./types";

const CLEAN_M3U8_ROUTE = "/api/stream/clean-m3u8";

export interface PlayableStream {
  /** Duong phat cuoi cung dua vao Player (moi .m3u8 deu qua proxy loc quang cao). */
  streamUrl: string | null;
  /** URL .m3u8 goc da chuan hoa truoc proxy (dung de doi chieu/fallback an toan). */
  rawStreamUrl: string | null;
  sourceKind: "hls" | "file";
  embedUrl: string | null;
  extractedFromEmbed: boolean;
}

/** Cau hinh sandbox/blocker an toan khi buoc phai dung iframe cua nguon thu ba. */
export const EMBED_IFRAME_CONFIG = {
  allow: "autoplay; encrypted-media; picture-in-picture; fullscreen",
  sandbox: "allow-scripts allow-same-origin allow-presentation allow-forms",
  referrerPolicy: "no-referrer" as const,
};

function sanitizeHttpUrl(raw?: string | null): string | null {
  if (!raw || typeof raw !== "string") return null;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

/**
 * Boc tach link .m3u8 goc tu cac wrapper embed (VD: player.phimapi.com/player/?url=...).
 * Thu giai ma toi da 3 lop query param truoc khi ket luan la link iframe thuan.
 */
export function extractM3u8FromEmbedUrl(input?: string | null): string | null {
  const safe = sanitizeHttpUrl(input);
  if (!safe) return null;

  if (safe.includes("?") || safe.includes("&")) {
    const match = safe.match(/[?&](?:url|link|source|file|m3u8)=([^&#]+)/i);
    if (match?.[1]) {
      let candidate = match[1].trim();
      for (let i = 0; i < 3; i++) {
        if (!candidate.includes("%")) break;
        try {
          const decoded = decodeURIComponent(candidate).trim();
          if (decoded === candidate) break;
          candidate = decoded;
        } catch {
          break;
        }
      }
      if (/\.m3u8(?:$|[?#&])/i.test(candidate)) {
        return sanitizeHttpUrl(candidate);
      }
    }
  }

  if (/\.m3u8(?:$|[?#&])/i.test(safe) && !/\/player\/?|\/embed\/?/i.test(safe)) {
    return safe;
  }
  return null;
}

export function isHlsStreamUrl(url?: string | null): boolean {
  if (!url) return false;
  if (url.startsWith(CLEAN_M3U8_ROUTE)) return true;
  return /\.m3u8(?:$|[?#&])/i.test(url);
}

/** Chuyen moi URL .m3u8 qua dung mot proxy trung tam /api/stream/clean-m3u8. */
export function cleanM3u8ProxyUrl(rawM3u8Url: string, sourceProvider?: string | null): string {
  const trimmed = rawM3u8Url.trim();
  if (!trimmed) return trimmed;
  if (trimmed.startsWith(`${CLEAN_M3U8_ROUTE}?`)) return trimmed;

  const source = (sourceProvider ?? "unknown").trim().toLowerCase() || "unknown";
  const params = new URLSearchParams({
    url: trimmed,
    source,
  });
  return `${CLEAN_M3U8_ROUTE}?${params.toString()}`;
}

/**
 * Ham chuan hoa stream DUY NHAT ap dung cho tat ca nguon (kkphim, nguonc, vsmov,
 * homelab, nguon tuy chinh tu Admin va kenh TV). Khong bo sot bat ky nguon nao.
 */
export function resolvePlayableStream(
  episode: Pick<Episode, "linkM3u8" | "linkEmbed" | "linkDirect"> | null | undefined,
  sourceProvider?: string | null,
): PlayableStream {
  if (!episode) {
    return {
      streamUrl: null,
      rawStreamUrl: null,
      sourceKind: "hls",
      embedUrl: null,
      extractedFromEmbed: false,
    };
  }

  const embedUrl = sanitizeHttpUrl(episode.linkEmbed);
  const explicitM3u8 = sanitizeHttpUrl(episode.linkM3u8);
  const extractedM3u8 = !explicitM3u8 ? extractM3u8FromEmbedUrl(embedUrl) : null;
  const rawM3u8 = explicitM3u8
    ? (extractM3u8FromEmbedUrl(explicitM3u8) ?? explicitM3u8)
    : extractedM3u8;

  if (rawM3u8) {
    return {
      streamUrl: cleanM3u8ProxyUrl(rawM3u8, sourceProvider),
      rawStreamUrl: rawM3u8,
      sourceKind: "hls",
      embedUrl,
      extractedFromEmbed: Boolean(extractedM3u8),
    };
  }

  const directUrl = sanitizeHttpUrl(episode.linkDirect);
  if (directUrl) {
    if (isHlsStreamUrl(directUrl)) {
      return {
        streamUrl: cleanM3u8ProxyUrl(directUrl, sourceProvider),
        rawStreamUrl: directUrl,
        sourceKind: "hls",
        embedUrl,
        extractedFromEmbed: false,
      };
    }
    return {
      streamUrl: directUrl,
      rawStreamUrl: directUrl,
      sourceKind: "file",
      embedUrl,
      extractedFromEmbed: false,
    };
  }

  return {
    streamUrl: null,
    rawStreamUrl: null,
    sourceKind: "hls",
    embedUrl,
    extractedFromEmbed: false,
  };
}

/** Uu tien chon server co M3U8/stream truc tiep truoc khi phai dung iframe embed. */
export function pickPreferredServerIndex(servers: EpisodeServer[]): number {
  if (servers.length === 0) return 0;
  const hlsOrDirectIdx = servers.findIndex((server) =>
    server.episodes.some((ep) => {
      const resolved = resolvePlayableStream(ep);
      return resolved.streamUrl !== null;
    }),
  );
  return hlsOrDirectIdx >= 0 ? hlsOrDirectIdx : 0;
}
