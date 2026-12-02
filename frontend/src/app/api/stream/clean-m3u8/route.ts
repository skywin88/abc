import { NextResponse, type NextRequest } from "next/server";

import { getAdStripConfig, normalizeAdStripProfile } from "@/lib/ad-strip-config";
import {
  cleanM3u8Manifest,
  isSafePublicStreamUrl,
  resolveManifestRelativeUrls,
} from "@/lib/m3u8-cleaner";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_PROXY_DEPTH = 4;
const MAX_REDIRECT_HOPS = 3;

const PROXY_SECURITY_HEADERS: Record<string, string> = {
  "x-content-type-options": "nosniff",
  "content-security-policy": "default-src 'none'; sandbox",
};

function buildChildProxyUrl(absUrl: string, source: string, profile: string, depth: number): string {
  const params = new URLSearchParams({
    url: absUrl,
    source,
    depth: String(depth),
  });
  if (profile && profile !== "auto") {
    params.set("profile", profile);
  }
  return `/api/stream/clean-m3u8?${params.toString()}`;
}

async function fetchUpstreamManifest(
  initialUrl: URL,
  timeoutMs: number,
  maxBytes: number,
): Promise<{ text: string; finalUrl: string }> {
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop++) {
    const response = await fetch(currentUrl.toString(), {
      method: "GET",
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        accept: "application/vnd.apple.mpegurl, application/x-mpegurl, text/plain, */*",
        "user-agent": "RapPhimWareHouse-StreamCleaner/1.0",
      },
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) {
        throw new Error(`redirect_missing_location:${response.status}`);
      }
      const nextSafeUrl = isSafePublicStreamUrl(new URL(location, currentUrl).toString());
      if (!nextSafeUrl) {
        throw new Error("redirect_blocked_ssrf");
      }
      currentUrl = nextSafeUrl;
      continue;
    }

    if (!response.ok) {
      throw new Error(`upstream_http_${response.status}`);
    }

    const declaredLength = Number(response.headers.get("content-length") ?? "0");
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      throw new Error(`manifest_too_large_${declaredLength}`);
    }

    const reader = response.body?.getReader();
    if (!reader) {
      const text = await response.text();
      return { text, finalUrl: currentUrl.toString() };
    }

    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        totalBytes += value.byteLength;
        if (totalBytes > maxBytes) {
          await reader.cancel().catch(() => undefined);
          throw new Error(`manifest_exceeded_${maxBytes}_bytes`);
        }
        chunks.push(value);
      }
    }

    const combined = Buffer.concat(chunks.map((c) => Buffer.from(c))).toString("utf-8");
    return { text: combined, finalUrl: currentUrl.toString() };
  }

  throw new Error("too_many_redirects");
}

/**
 * Proxy HLS trung tam cho tat ca nguon (kkphim, nguonc, vsmov, homelab, custom M3U8, TV).
 * Xu ly Master Playlist de quy, loai bo khoi quang cao #EXT-X-DISCONTINUITY & chu ky QC,
 * kem fallback an toan + log ro nguon khi gap su co.
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const rawUrl = params.get("url") ?? "";
  const source = (params.get("source") ?? "unknown").trim().toLowerCase() || "unknown";
  const depthRaw = Number.parseInt(params.get("depth") ?? "0", 10);
  const depth = Number.isFinite(depthRaw) && depthRaw >= 0 ? depthRaw : 0;
  const profileParam = params.get("profile");

  const safeUrl = isSafePublicStreamUrl(rawUrl);
  if (!safeUrl) {
    console.warn(`[stream-clean] source=${source} reason=invalid_or_blocked_url url=${rawUrl}`);
    return new NextResponse("URL stream không hợp lệ hoặc bị chặn.", { status: 400 });
  }

  if (depth > MAX_PROXY_DEPTH) {
    console.warn(`[stream-clean] source=${source} reason=max_depth_exceeded url=${safeUrl.toString()}`);
    return new NextResponse("Vượt quá độ sâu playlist lồng nhau.", { status: 400 });
  }

  const config = getAdStripConfig();
  const effectiveProfile = normalizeAdStripProfile(profileParam ?? config.profile);

  let fetchedText = "";
  let finalUrl = safeUrl.toString();

  try {
    const upstream = await fetchUpstreamManifest(safeUrl, config.timeoutMs, config.maxManifestBytes);
    fetchedText = upstream.text;
    finalUrl = upstream.finalUrl;
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    console.error(`[stream-clean] source=${source} url=${safeUrl.toString()} reason=fetch_failed:${reason}`);
    return new NextResponse("Không tải được luồng phát từ máy chủ.", { status: 502 });
  }

  if (!fetchedText.includes("#EXTM3U")) {
    console.warn(`[stream-clean] source=${source} url=${finalUrl} reason=non_m3u8_response`);
    return new NextResponse("Phản hồi từ máy chủ không phải danh sách phát M3U8.", { status: 502 });
  }

  try {
    const result = cleanM3u8Manifest(fetchedText, finalUrl, {
      config,
      profile: effectiveProfile,
      proxyBuilder: (absUrl) => buildChildProxyUrl(absUrl, source, effectiveProfile, depth + 1),
    });

    if (result.fallbackReason) {
      console.warn(
        `[stream-clean] source=${source} url=${finalUrl} mode=${result.mode} reason=fallback:${result.fallbackReason}`,
      );
    }

    return new NextResponse(result.manifest, {
      status: 200,
      headers: {
        ...PROXY_SECURITY_HEADERS,
        "content-type": "application/vnd.apple.mpegurl; charset=utf-8",
        "cache-control": result.fallbackReason ? "no-store" : "public, max-age=30",
        "x-stream-clean-mode": result.mode,
        "x-stream-stripped-segments": String(result.strippedCount),
      },
    });
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    console.error(
      `[stream-clean] source=${source} url=${finalUrl} reason=filter_error_fallback:${reason}`,
    );
    return new NextResponse(resolveManifestRelativeUrls(fetchedText, finalUrl), {
      status: 200,
      headers: {
        ...PROXY_SECURITY_HEADERS,
        "content-type": "application/vnd.apple.mpegurl; charset=utf-8",
        "cache-control": "no-store",
        "x-stream-clean-mode": "error-fallback",
      },
    });
  }
}
