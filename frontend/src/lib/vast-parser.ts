export interface VastCreative {
  mediaUrl: string;
  clickThroughUrl: string | null;
  impressionUrls: string[];
  clickTrackingUrls: string[];
  skipOffsetSec: number | null;
}

const MAX_WRAPPER_DEPTH = 3;

function sanitizeHttpUrl(raw?: string | null): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

function parseSkipOffset(raw?: string | null): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) return Math.round(Number(trimmed));
  const hms = trimmed.match(/^(\d+):(\d+):(\d+(?:\.\d+)?)$/);
  if (hms) {
    return Number(hms[1]) * 3600 + Number(hms[2]) * 60 + Math.round(Number(hms[3]));
  }
  return null;
}

function collectTexts(doc: Document, tagName: string): string[] {
  const nodes = Array.from(doc.getElementsByTagName(tagName));
  return nodes
    .map((n) => sanitizeHttpUrl(n.textContent))
    .filter((v): v is string => Boolean(v));
}

/** Phan tich VAST XML (ho tro Wrapper long nhau toi da 3 cap) cho Pre-roll Video Ads. */
export async function resolveVastCreative(
  vastUrl: string,
  signal?: AbortSignal,
  depth = 0,
): Promise<VastCreative | null> {
  if (depth > MAX_WRAPPER_DEPTH) return null;
  const safeUrl = sanitizeHttpUrl(vastUrl);
  if (!safeUrl) return null;

  try {
    const res = await fetch(safeUrl, { signal, cache: "no-store" });
    if (!res.ok) return null;
    const xmlText = await res.text();
    const doc = new DOMParser().parseFromString(xmlText, "text/xml");

    const impressions = collectTexts(doc, "Impression");
    const wrapperUri = sanitizeHttpUrl(doc.getElementsByTagName("VASTAdTagURI")[0]?.textContent);
    if (wrapperUri) {
      const inner = await resolveVastCreative(wrapperUri, signal, depth + 1);
      if (!inner) return null;
      return {
        ...inner,
        impressionUrls: [...impressions, ...inner.impressionUrls],
      };
    }

    const mediaFiles = Array.from(doc.getElementsByTagName("MediaFile"));
    const preferred =
      mediaFiles.find((node) => /mp4|mpegurl|webm/i.test(node.getAttribute("type") ?? "")) ??
      mediaFiles[0];
    const mediaUrl = sanitizeHttpUrl(preferred?.textContent);
    if (!mediaUrl) return null;

    const clickThroughUrl = sanitizeHttpUrl(
      doc.getElementsByTagName("ClickThrough")[0]?.textContent,
    );
    const clickTrackingUrls = collectTexts(doc, "ClickTracking");
    const linear = doc.getElementsByTagName("Linear")[0];
    const skipOffsetSec = parseSkipOffset(linear?.getAttribute("skipoffset"));

    return {
      mediaUrl,
      clickThroughUrl,
      impressionUrls: impressions,
      clickTrackingUrls,
      skipOffsetSec,
    };
  } catch {
    return null;
  }
}

export function fireVastUrls(urls: string[]): void {
  for (const url of urls) {
    const safe = sanitizeHttpUrl(url);
    if (!safe) continue;
    fetch(safe, { mode: "no-cors", keepalive: true }).catch(() => undefined);
  }
}
