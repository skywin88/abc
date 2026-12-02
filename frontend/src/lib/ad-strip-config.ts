import { readFileSync, statSync } from "node:fs";
import path from "node:path";

/** Che do loc quang cao HLS tuong thich cau hinh ServerNode sau nay cua Admin. */
export type AdStripProfile = "auto" | "kkphim" | "kkphim_strict" | "aggressive" | "none";

export interface AdStripConfig {
  enabled: boolean;
  profile: AdStripProfile;
  timeoutMs: number;
  maxManifestBytes: number;
  maxAdGroupSeconds: number;
  maxAdGroupSegments: number;
  dominantRatio: number;
  maxRemovedRatio: number;
  blockedDomains: string[];
  adKeywords: string[];
  adUrlRegexes: string[];
  convertHostMarkers: string[];
  providerDisclosures: string[];
}

export const DEFAULT_AD_STRIP_CONFIG: AdStripConfig = {
  enabled: true,
  profile: "auto",
  timeoutMs: 5500,
  maxManifestBytes: 2 * 1024 * 1024,
  maxAdGroupSeconds: 120,
  maxAdGroupSegments: 60,
  dominantRatio: 0.6,
  maxRemovedRatio: 0.45,
  blockedDomains: [],
  adKeywords: [
    "adjump", "adsegment", "adsegments", "adserv", "quangcao", "quang-cao", "nhacai", "nha-cai",
    "gamebai", "taixiu", "casino", "shbet", "fb88", "w88", "jun88", "789bet", "hi88", "okvip",
    "new88", "bk8", "mb66", "kufun", "ku777", "thabet", "kubet", "go88", "sunwin", "rikvip",
    "sv388", "soc88", "bet88", "vip88", "nohu", "doubleclick", "googlesyndication", "preroll",
    "midroll", "outstream", "sponsor", "bumper", "9922", "789club", "b52", "hitclub", "iwin",
    "gemwin", "manclub", "yo88", "sun52", "f8bet", "ae888", "mot88", "mu9", "red88", "debet",
    "dabet", "five88", "sin88", "zbet", "may88", "oxbet", "sky88", "ta88", "luck8", "vn88",
    "fun88", "12bet", "m88", "188bet", "v9bet", "dafabet", "ku888", "8xbet", "rik88", "vn138",
    "qh88", "mu88", "tk88", "sodo66", "k8cc", "bong88", "sbotop", "cmd368", "ee88", "onbet",
    "vwin", "win88", "cwin", "uu88", "ku11", "j88", "gk88", "abc8", "hb88", "alo789", "da88",
    "33win", "78win", "88online", "99ok", "bet365", "i999", "i999.ai",
  ],
  adUrlRegexes: [
    "/(?:ads?|ad_?seg(?:ments?)?|qc|promo|commercial(?:_network)?|quang-?cao|adjump|preroll|midroll|sponsor)/",
    "/v\\d+/[0-9a-f]{24,40}/",
  ],
  convertHostMarkers: ["phim1280", "phimapi", "kkphim", "phimimg", "opstream", "streamc"],
  providerDisclosures: ["kkphim", "phimapi", "ophim", "nguonc", "streamc", "phimimg"],
};

const PROFILE_ALIASES: Record<string, AdStripProfile> = {
  auto: "auto",
  kk: "kkphim",
  kkphim: "kkphim",
  ks: "kkphim_strict",
  kkphim_strict: "kkphim_strict",
  ag: "aggressive",
  aggressive: "aggressive",
  no: "none",
  none: "none",
};

export function normalizeAdStripProfile(profile?: string | null): AdStripProfile {
  const key = String(profile ?? "auto").trim().toLowerCase();
  return PROFILE_ALIASES[key] ?? "auto";
}

function cleanStringArray(value: unknown, fallback: string[]): string[] {
  if (!Array.isArray(value)) return [...fallback];
  return value
    .map((item) => (typeof item === "string" ? item.trim() : ""))
    .filter(Boolean);
}

function clampNumber(value: unknown, fallback: number, min: number, max: number): number {
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

export function normalizeAdStripConfig(raw: unknown): AdStripConfig {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const envEnabled = process.env.AD_STRIP_ENABLED;
  const enabled =
    envEnabled === "false" || envEnabled === "0"
      ? false
      : envEnabled === "true" || envEnabled === "1"
        ? true
        : typeof obj.enabled === "boolean"
          ? obj.enabled
          : DEFAULT_AD_STRIP_CONFIG.enabled;

  return {
    enabled,
    profile: normalizeAdStripProfile(
      typeof obj.profile === "string" ? obj.profile : DEFAULT_AD_STRIP_CONFIG.profile,
    ),
    timeoutMs: clampNumber(obj.timeoutMs, DEFAULT_AD_STRIP_CONFIG.timeoutMs, 1000, 30000),
    maxManifestBytes: clampNumber(
      obj.maxManifestBytes,
      DEFAULT_AD_STRIP_CONFIG.maxManifestBytes,
      64 * 1024,
      10 * 1024 * 1024,
    ),
    maxAdGroupSeconds: clampNumber(
      obj.maxAdGroupSeconds,
      DEFAULT_AD_STRIP_CONFIG.maxAdGroupSeconds,
      5,
      600,
    ),
    maxAdGroupSegments: clampNumber(
      obj.maxAdGroupSegments,
      DEFAULT_AD_STRIP_CONFIG.maxAdGroupSegments,
      1,
      300,
    ),
    dominantRatio: clampNumber(obj.dominantRatio, DEFAULT_AD_STRIP_CONFIG.dominantRatio, 0.3, 0.95),
    maxRemovedRatio: clampNumber(
      obj.maxRemovedRatio,
      DEFAULT_AD_STRIP_CONFIG.maxRemovedRatio,
      0.05,
      0.9,
    ),
    blockedDomains: cleanStringArray(obj.blockedDomains, DEFAULT_AD_STRIP_CONFIG.blockedDomains).map(
      (d) => d.toLowerCase().replace(/^\.+/, ""),
    ),
    adKeywords: cleanStringArray(obj.adKeywords, DEFAULT_AD_STRIP_CONFIG.adKeywords),
    adUrlRegexes: cleanStringArray(obj.adUrlRegexes, DEFAULT_AD_STRIP_CONFIG.adUrlRegexes),
    convertHostMarkers: cleanStringArray(
      obj.convertHostMarkers,
      DEFAULT_AD_STRIP_CONFIG.convertHostMarkers,
    ).map((m) => m.toLowerCase()),
    providerDisclosures: cleanStringArray(
      obj.providerDisclosures,
      DEFAULT_AD_STRIP_CONFIG.providerDisclosures,
    ).map((d) => d.toLowerCase()),
  };
}

let cachedPath = "";
let cachedMtimeMs = -1;
let cachedConfig: AdStripConfig | null = null;

/** Xoa cache noi bo de test hoac sau khi Admin luu file config moi. */
export function resetAdStripConfigCache(): void {
  cachedPath = "";
  cachedMtimeMs = -1;
  cachedConfig = null;
}

/**
 * Nap cau hinh loc quang cao tu JSON tap trung (`config/ad-strip.config.json`).
 * Tu dong doc lai khi file thay doi mtime, giup trang Admin sua rule ma khong can sua code.
 */
export function getAdStripConfig(configPath?: string): AdStripConfig {
  const customPath = configPath ?? process.env.AD_STRIP_CONFIG_PATH;
  const defaultPath = path.join(process.cwd(), "config", "ad-strip.config.json");
  const resolvedPath = customPath ?? defaultPath;

  try {
    const stat = customPath
      ? statSync(/*turbopackIgnore: true*/ customPath)
      : statSync(defaultPath);
    if (cachedConfig && cachedPath === resolvedPath && cachedMtimeMs === stat.mtimeMs) {
      return cachedConfig;
    }
    const content = customPath
      ? readFileSync(/*turbopackIgnore: true*/ customPath, "utf-8")
      : readFileSync(defaultPath, "utf-8");
    const raw = JSON.parse(content);
    const normalized = normalizeAdStripConfig(raw);
    cachedPath = resolvedPath;
    cachedMtimeMs = stat.mtimeMs;
    cachedConfig = normalized;
    return normalized;
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code !== "ENOENT") {
      console.warn(
        `[ad-strip-config] Khong doc duoc cau hinh tai ${resolvedPath}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
    return normalizeAdStripConfig(DEFAULT_AD_STRIP_CONFIG);
  }
}
