import { NextResponse, type NextRequest } from "next/server";

import { verifyViewerCookie, VIEWER_COOKIE_NAME } from "@/lib/viewer-auth";

const BASE =
  process.env.API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8080";

export const dynamic = "force-dynamic";

function clientAddress(request: NextRequest): string | null {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim() || null;
  return request.headers.get("x-real-ip")?.trim() || null;
}

interface PulseResponseShape {
  code?: string;
  data?: {
    forcedLogout?: boolean;
    banned?: boolean;
    ipBlocked?: boolean;
  };
  forcedLogout?: boolean;
  banned?: boolean;
  ipBlocked?: boolean;
}

export async function POST(request: NextRequest) {
  const session = await verifyViewerCookie(request.cookies.get(VIEWER_COOKIE_NAME)?.value);
  const headers: Record<string, string> = {
    "content-type": "application/json",
  };
  if (session?.mode === "user" && session.backendToken) {
    headers["x-viewer-token"] = session.backendToken;
  }
  const address = clientAddress(request);
  const agent = request.headers.get("user-agent");
  const country = request.headers.get("cf-ipcountry");
  if (address) headers["x-forwarded-for"] = address;
  if (agent) headers["user-agent"] = agent;
  if (country) headers["cf-ipcountry"] = country;

  let bodyText = "{}";
  try {
    const raw = await request.text();
    if (raw && raw.trim().length > 0) bodyText = raw;
  } catch {
    bodyText = "{}";
  }

  try {
    const upstream = await fetch(`${BASE}/api/v1/auth/pulse`, {
      method: "POST",
      cache: "no-store",
      headers,
      body: bodyText,
    });

    const rawResponse = await upstream.text();
    let parsed: PulseResponseShape | null = null;

    try {
      parsed = JSON.parse(rawResponse) as PulseResponseShape;
    } catch {
      parsed = null;
    }

    const payload = parsed?.data ?? parsed;
    const isBanOrBlockCode =
      parsed?.code === "IP_BLOCKED" || parsed?.code === "ACCOUNT_BANNED" || upstream.status === 403;
    const shouldClearCookie =
      upstream.status === 401 ||
      isBanOrBlockCode ||
      Boolean(payload?.forcedLogout) ||
      Boolean(payload?.banned) ||
      Boolean(payload?.ipBlocked);

    const response = new NextResponse(rawResponse, {
      status: upstream.status,
      headers: {
        "content-type": upstream.headers.get("content-type") ?? "application/json; charset=utf-8",
        "cache-control": "no-store, no-cache, must-revalidate",
      },
    });

    if (shouldClearCookie) {
      response.cookies.set(VIEWER_COOKIE_NAME, "", {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        maxAge: 0,
      });
    }

    return response;
  } catch {
    return NextResponse.json(
      { success: false, code: "UPSTREAM_ERROR", message: "Không kết nối được tới máy chủ." },
      { status: 502, headers: { "cache-control": "no-store" } },
    );
  }
}
