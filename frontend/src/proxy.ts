import { NextResponse, type NextRequest } from "next/server";

import { ADMIN_COOKIE_NAME, verifyAdminCookie } from "@/lib/admin-auth";
import { isSafeRedirectPath, verifyViewerCookie, VIEWER_COOKIE_NAME } from "@/lib/viewer-auth";

const BASE =
  process.env.API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8080";
const PUBLIC_ADMIN_AUTH_PATHS = new Set(["/api/admin/auth"]);
const STATIC_EXT_RE = /\.(?:svg|png|jpg|jpeg|webp|gif|ico|css|js|woff2?|map|txt|xml)$/i;
const ADMIN_SLUG_RE = /^[a-zA-Z0-9_-]{2,48}$/;
const RESERVED_SLUGS = new Set(["admin", "cms", "login", "api", "_next"]);
const ADMIN_SLUG_CACHE_TTL_MS = 15_000;
const ADMIN_SLUG_ERROR_TTL_MS = 5_000;

let cachedSlug: { value: string | null; expiresAt: number } | null = null;
let inFlightSlug: Promise<string | null> | null = null;

function normalizeAdminSlug(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const cleaned = raw.trim().replace(/^\/+|\/+$/g, "");
  if (!cleaned || RESERVED_SLUGS.has(cleaned.toLowerCase())) return null;
  return ADMIN_SLUG_RE.test(cleaned) ? cleaned : null;
}

function getEnvAdminSlug(): string | null {
  return normalizeAdminSlug(process.env.ADMIN_CUSTOM_SLUG ?? process.env.ADMIN_PATH_SLUG);
}

async function resolveCustomAdminSlug(): Promise<string | null> {
  const now = Date.now();
  if (cachedSlug && now < cachedSlug.expiresAt) {
    return cachedSlug.value;
  }
  if (inFlightSlug) {
    return inFlightSlug;
  }

  inFlightSlug = (async () => {
    const envFallback = getEnvAdminSlug();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 800);
    try {
      const res = await fetch(`${BASE}/api/v1/admin/auth/status`, {
        cache: "no-store",
        signal: controller.signal,
      });
      if (!res.ok) {
        cachedSlug = { value: envFallback, expiresAt: Date.now() + ADMIN_SLUG_ERROR_TTL_MS };
        return envFallback;
      }
      const json = (await res.json().catch(() => null)) as {
        data?: { adminSlug?: unknown };
      } | null;
      const slug = normalizeAdminSlug(json?.data?.adminSlug) ?? envFallback;
      cachedSlug = { value: slug, expiresAt: Date.now() + ADMIN_SLUG_CACHE_TTL_MS };
      return slug;
    } catch {
      cachedSlug = { value: envFallback, expiresAt: Date.now() + ADMIN_SLUG_ERROR_TTL_MS };
      return envFallback;
    } finally {
      clearTimeout(timer);
      inFlightSlug = null;
    }
  })();

  return inFlightSlug;
}

/**
 * Middleware (Next.js 16 proxy):
 * 1) Bao ve /api/admin/* bang phien quan tri HttpOnly hoac header x-admin-token (bo qua placeholder "cookie-session").
 * 2) Ho tro duong dan quan tri tuy chinh (adminSlug cache 15s) rewrite an toan ve /admin.
 * 3) Auth Gate cho giao dien nguoi xem: chua co phien User/Guest thi dua ve /login.
 */
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (pathname.startsWith("/api/admin/")) {
    if (PUBLIC_ADMIN_AUTH_PATHS.has(pathname)) {
      return NextResponse.next();
    }

    const cookieValue = request.cookies.get(ADMIN_COOKIE_NAME)?.value;
    const session = await verifyAdminCookie(cookieValue);
    const rawToken = request.headers.get("x-admin-token")?.trim() ?? "";
    const explicitToken = rawToken && rawToken !== "cookie-session" ? rawToken : "";

    if (!session && !explicitToken) {
      return NextResponse.json(
        {
          success: false,
          status: 401,
          code: "UNAUTHORIZED",
          message: "Yêu cầu đăng nhập quản trị để truy cập API này.",
        },
        { status: 401 },
      );
    }

    return NextResponse.next();
  }

  // Bo qua API cong khai, trang quan tri mac dinh (co auth rieng) va tai nguyen tinh.
  if (
    pathname.startsWith("/api/") ||
    pathname.startsWith("/admin") ||
    pathname.startsWith("/cms") ||
    pathname.startsWith("/_next/") ||
    pathname === "/favicon.ico" ||
    STATIC_EXT_RE.test(pathname)
  ) {
    return NextResponse.next();
  }

  if (pathname !== "/login") {
    const customSlug = await resolveCustomAdminSlug();
    if (
      customSlug &&
      (pathname === `/${customSlug}` || pathname.startsWith(`/${customSlug}/`))
    ) {
      const rest = pathname.slice(customSlug.length + 1);
      const rewriteUrl = request.nextUrl.clone();
      rewriteUrl.pathname = `/admin${rest}`;
      return NextResponse.rewrite(rewriteUrl);
    }
  }

  const viewerSession = await verifyViewerCookie(request.cookies.get(VIEWER_COOKIE_NAME)?.value);

  if (pathname === "/login") {
    if (viewerSession) {
      const target = isSafeRedirectPath(request.nextUrl.searchParams.get("next"));
      return NextResponse.redirect(new URL(target, request.url));
    }
    return NextResponse.next();
  }

  if (!viewerSession) {
    const nextPath = `${pathname}${search}`;
    const loginUrl = new URL("/login", request.url);
    if (nextPath && nextPath !== "/") {
      loginUrl.searchParams.set("next", nextPath);
    }
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
