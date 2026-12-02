import { NextResponse, type NextRequest } from "next/server";

import {
  signViewerCookie,
  verifyViewerCookie,
  VIEWER_COOKIE_NAME,
  VIEWER_SESSION_MAX_AGE_SEC,
  type ViewerCookieSession,
} from "@/lib/viewer-auth";

const BASE =
  process.env.API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8080";

export const dynamic = "force-dynamic";

function clientAddress(request: NextRequest): string | null {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return request.headers.get("x-real-ip");
}

function attachCookie(response: NextResponse, signed: string): NextResponse {
  response.cookies.set(VIEWER_COOKIE_NAME, signed, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: VIEWER_SESSION_MAX_AGE_SEC,
  });
  return response;
}

function clearCookie(response: NextResponse): NextResponse {
  response.cookies.set(VIEWER_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return response;
}

function publicUserFromSession(session: ViewerCookieSession) {
  return {
    id: session.id,
    email: session.email ?? null,
    name: session.name,
    color: session.color,
    createdAt: session.createdAt,
  };
}

export async function GET(request: NextRequest) {
  const session = await verifyViewerCookie(request.cookies.get(VIEWER_COOKIE_NAME)?.value);
  if (!session) {
    return NextResponse.json(
      { success: true, data: { authenticated: false, mode: null, user: null } },
      { headers: { "cache-control": "no-store" } },
    );
  }

  if (session.mode === "user" && session.backendToken) {
    try {
      const upstream = await fetch(`${BASE}/api/v1/auth/me`, {
        cache: "no-store",
        headers: { "x-viewer-token": session.backendToken },
      });
      if (upstream.status === 401) {
        return clearCookie(
          NextResponse.json(
            { success: true, data: { authenticated: false, mode: null, user: null } },
            { headers: { "cache-control": "no-store" } },
          ),
        );
      }
      if (upstream.ok) {
        const body = (await upstream.json().catch(() => null)) as {
          data?: { id: string; email: string; name: string; color: string; createdAt: string };
        } | null;
        if (body?.data) {
          const parsedCreatedAt = Date.parse(body.data.createdAt);
          const refreshed: Omit<ViewerCookieSession, "exp"> = {
            mode: "user",
            id: body.data.id,
            email: body.data.email,
            name: body.data.name,
            color: body.data.color,
            createdAt: Number.isFinite(parsedCreatedAt) ? parsedCreatedAt : session.createdAt,
            backendToken: session.backendToken,
          };
          const res = NextResponse.json(
            {
              success: true,
              data: {
                authenticated: true,
                mode: "user",
                user: {
                  id: refreshed.id,
                  email: refreshed.email ?? null,
                  name: refreshed.name,
                  color: refreshed.color,
                  createdAt: refreshed.createdAt,
                },
              },
            },
            { headers: { "cache-control": "no-store" } },
          );
          return attachCookie(res, await signViewerCookie(refreshed));
        }
      }
    } catch {
      // Backend tam ngung van giu phien tu cookie da ky hop le.
    }
  }

  return NextResponse.json(
    {
      success: true,
      data: {
        authenticated: true,
        mode: session.mode,
        user: publicUserFromSession(session),
      },
    },
    { headers: { "cache-control": "no-store" } },
  );
}

export async function POST(request: NextRequest) {
  let body: {
    action?: string;
    email?: string;
    password?: string;
    name?: string;
    color?: string;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { success: false, code: "INVALID_BODY", message: "Dữ liệu gửi lên không hợp lệ." },
      { status: 400 },
    );
  }

  const action = body.action ?? "login";

  if (action === "guest") {
    const guestSession: Omit<ViewerCookieSession, "exp"> = {
      mode: "guest",
      id: "guest",
      name: (body.name?.trim() || "Khách").slice(0, 40),
      color: body.color?.trim() || "brand",
      createdAt: Date.now(),
    };
    const signed = await signViewerCookie(guestSession);
    return attachCookie(
      NextResponse.json({
        success: true,
        data: { authenticated: true, mode: "guest", user: publicUserFromSession({ ...guestSession, exp: 0 }) },
      }),
      signed,
    );
  }

  if (action !== "login" && action !== "register") {
    return NextResponse.json(
      { success: false, code: "INVALID_ACTION", message: "Thao tác xác thực không hợp lệ." },
      { status: 400 },
    );
  }

  const address = clientAddress(request);
  try {
    const upstream = await fetch(`${BASE}/api/v1/auth/${action}`, {
      method: "POST",
      cache: "no-store",
      headers: {
        "content-type": "application/json",
        ...(address ? { "x-forwarded-for": address } : {}),
      },
      body: JSON.stringify({
        email: body.email ?? "",
        password: body.password ?? "",
        name: body.name ?? "",
        color: body.color ?? "brand",
      }),
    });

    const parsed = (await upstream.json().catch(() => null)) as {
      data?: {
        user?: { id: string; email: string; name: string; color: string; createdAt: string };
        token?: string;
      };
      code?: string;
      message?: string;
    } | null;

    if (!upstream.ok || !parsed?.data?.user || !parsed.data.token) {
      return NextResponse.json(
        {
          success: false,
          code: parsed?.code ?? "AUTH_FAILED",
          message: parsed?.message ?? "Đăng nhập thất bại.",
        },
        { status: upstream.status },
      );
    }

    const user = parsed.data.user;
    const createdAt = Date.parse(user.createdAt);
    const cookiePayload: Omit<ViewerCookieSession, "exp"> = {
      mode: "user",
      id: user.id,
      email: user.email,
      name: user.name,
      color: user.color,
      createdAt: Number.isFinite(createdAt) ? createdAt : Date.now(),
      backendToken: parsed.data.token,
    };
    const signed = await signViewerCookie(cookiePayload);

    return attachCookie(
      NextResponse.json({
        success: true,
        data: {
          authenticated: true,
          mode: "user",
          user: {
            id: user.id,
            email: user.email,
            name: user.name,
            color: user.color,
            createdAt: cookiePayload.createdAt,
          },
        },
      }),
      signed,
    );
  } catch {
    return NextResponse.json(
      { success: false, code: "UPSTREAM_ERROR", message: "Không kết nối được tới máy chủ xác thực." },
      { status: 502 },
    );
  }
}

export async function PATCH(request: NextRequest) {
  const session = await verifyViewerCookie(request.cookies.get(VIEWER_COOKIE_NAME)?.value);
  if (!session) {
    return NextResponse.json(
      { success: false, code: "UNAUTHORIZED", message: "Chưa đăng nhập." },
      { status: 401 },
    );
  }

  let body: { name?: string; color?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { success: false, code: "INVALID_BODY", message: "Dữ liệu không hợp lệ." },
      { status: 400 },
    );
  }

  const nextName = (body.name?.trim() || session.name).slice(0, 40);
  const nextColor = body.color?.trim() || session.color;

  if (session.mode === "user" && session.backendToken) {
    try {
      const upstream = await fetch(`${BASE}/api/v1/auth/profile`, {
        method: "PUT",
        cache: "no-store",
        headers: {
          "content-type": "application/json",
          "x-viewer-token": session.backendToken,
        },
        body: JSON.stringify({ name: nextName, color: nextColor }),
      });
      if (!upstream.ok) {
        const err = await upstream.json().catch(() => null);
        return NextResponse.json(
          {
            success: false,
            code: err?.code ?? "UPDATE_FAILED",
            message: err?.message ?? "Không cập nhật được hồ sơ.",
          },
          { status: upstream.status },
        );
      }
    } catch {
      return NextResponse.json(
        { success: false, code: "UPSTREAM_ERROR", message: "Không kết nối được tới máy chủ." },
        { status: 502 },
      );
    }
  }

  const nextPayload: Omit<ViewerCookieSession, "exp"> = {
    mode: session.mode,
    id: session.id,
    ...(session.email ? { email: session.email } : {}),
    name: nextName,
    color: nextColor,
    createdAt: session.createdAt,
    ...(session.backendToken ? { backendToken: session.backendToken } : {}),
  };
  const signed = await signViewerCookie(nextPayload);
  return attachCookie(
    NextResponse.json({
      success: true,
      data: {
        authenticated: true,
        mode: session.mode,
        user: publicUserFromSession({ ...nextPayload, exp: 0 }),
      },
    }),
    signed,
  );
}

export async function DELETE() {
  return clearCookie(NextResponse.json({ success: true, data: { authenticated: false } }));
}
