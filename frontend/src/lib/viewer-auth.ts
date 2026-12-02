export const VIEWER_COOKIE_NAME = "rapphim_viewer_session";
export const VIEWER_SESSION_MAX_AGE_SEC = 60 * 60 * 24 * 7; // 7 ngay

export type ViewerSessionMode = "user" | "guest";

export interface ViewerCookieSession {
  mode: ViewerSessionMode;
  id: string;
  email?: string;
  name: string;
  color: string;
  createdAt: number;
  backendToken?: string;
  exp: number;
}

const globalForSecret = globalThis as unknown as { __rapphimViewerSecret?: string };

function getViewerSecret(): string {
  const envSecret =
    process.env.VIEWER_SESSION_SECRET ??
    process.env.ADMIN_SESSION_SECRET ??
    process.env.RAPPHIM_ADMIN_TOKEN;
  if (envSecret && envSecret.trim().length > 0) {
    return `rapphim-viewer:${envSecret.trim()}`;
  }
  if (!globalForSecret.__rapphimViewerSecret) {
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    globalForSecret.__rapphimViewerSecret = Array.from(bytes, (b) =>
      b.toString(16).padStart(2, "0"),
    ).join("");
  }
  return globalForSecret.__rapphimViewerSecret;
}

function toBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(b64: string): string {
  const padded = b64.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (b64.length % 4)) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

async function importHmacKey(): Promise<CryptoKey> {
  const raw = new TextEncoder().encode(getViewerSecret());
  return crypto.subtle.importKey("raw", raw, { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
    "verify",
  ]);
}

function bytesToHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

function hexToBytes(hex: string): Uint8Array | null {
  if (!hex || hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) return null;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export async function signViewerCookie(
  session: Omit<ViewerCookieSession, "exp">,
): Promise<string> {
  const full: ViewerCookieSession = {
    ...session,
    exp: Date.now() + VIEWER_SESSION_MAX_AGE_SEC * 1000,
  };
  const payload = toBase64Url(JSON.stringify(full));
  const key = await importHmacKey();
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  return `${payload}.${bytesToHex(sig)}`;
}

export async function verifyViewerCookie(
  rawCookie?: string | null,
): Promise<ViewerCookieSession | null> {
  if (!rawCookie) return null;
  const dot = rawCookie.indexOf(".");
  if (dot <= 0) return null;
  const payload = rawCookie.slice(0, dot);
  const sigHex = rawCookie.slice(dot + 1);
  const sigBytes = hexToBytes(sigHex);
  if (!sigBytes) return null;

  try {
    const key = await importHmacKey();
    const ok = await crypto.subtle.verify(
      "HMAC",
      key,
      sigBytes.buffer as ArrayBuffer,
      new TextEncoder().encode(payload),
    );
    if (!ok) return null;
    const parsed = JSON.parse(fromBase64Url(payload)) as ViewerCookieSession;
    if (
      !parsed ||
      (parsed.mode !== "user" && parsed.mode !== "guest") ||
      typeof parsed.id !== "string" ||
      typeof parsed.exp !== "number" ||
      Date.now() > parsed.exp
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/** Chi cho phep chuyen huong ve duong dan noi bo an toan, tranh open-redirect. */
export function isSafeRedirectPath(raw?: string | null): string {
  if (!raw || typeof raw !== "string") return "/";
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.startsWith("/login")) {
    return "/";
  }
  return trimmed;
}
