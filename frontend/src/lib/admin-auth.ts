export const ADMIN_COOKIE_NAME = "rapphim_admin_session";
const SESSION_MAX_AGE_SEC = 60 * 60 * 12; // 12 gio

export type AdminRole =
  | "super_admin"
  | "content_admin"
  | "ad_manager"
  | "moderator"
  | "uploader"
  | "superadmin"
  | "admin"
  | "editor";

export type AdminPermissions = Record<string, string[]>;

export interface AdminCookieSession {
  actor: string;
  displayName: string;
  role: AdminRole;
  permissions?: AdminPermissions;
  backendToken?: string;
  backendSession?: string;
  exp: number;
}

const globalForSecret = globalThis as unknown as { __rapphimCookieSecret?: string };

function getCookieSecret(): string {
  const envSecret = process.env.ADMIN_SESSION_SECRET ?? process.env.RAPPHIM_ADMIN_TOKEN;
  if (envSecret && envSecret.trim().length > 0) {
    return `rapphim-cookie:${envSecret.trim()}`;
  }
  if (!globalForSecret.__rapphimCookieSecret) {
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    globalForSecret.__rapphimCookieSecret = Array.from(bytes, (b) =>
      b.toString(16).padStart(2, "0"),
    ).join("");
  }
  return globalForSecret.__rapphimCookieSecret;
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
  const raw = new TextEncoder().encode(getCookieSecret());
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

export async function signAdminCookie(
  session: Omit<AdminCookieSession, "exp">,
): Promise<string> {
  const full: AdminCookieSession = {
    ...session,
    exp: Date.now() + SESSION_MAX_AGE_SEC * 1000,
  };
  const payload = toBase64Url(JSON.stringify(full));
  const key = await importHmacKey();
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  return `${payload}.${bytesToHex(sig)}`;
}

export async function verifyAdminCookie(rawCookie?: string | null): Promise<AdminCookieSession | null> {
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
    const parsed = JSON.parse(fromBase64Url(payload)) as AdminCookieSession;
    if (
      !parsed ||
      typeof parsed.actor !== "string" ||
      typeof parsed.role !== "string" ||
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

export { SESSION_MAX_AGE_SEC };
