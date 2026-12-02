import { NextResponse, type NextRequest } from "next/server";

import { verifyViewerCookie, VIEWER_COOKIE_NAME } from "@/lib/viewer-auth";

const BASE =
  process.env.API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8080";

export const dynamic = "force-dynamic";

async function forwardLibrary(request: NextRequest, method: "GET" | "PUT") {
  const session = await verifyViewerCookie(request.cookies.get(VIEWER_COOKIE_NAME)?.value);
  if (!session || session.mode !== "user" || !session.backendToken) {
    return NextResponse.json(
      { success: false, code: "UNAUTHORIZED", message: "Chỉ tài khoản đã đăng ký mới đồng bộ thư viện." },
      { status: 401 },
    );
  }

  try {
    const upstream = await fetch(`${BASE}/api/v1/auth/library`, {
      method,
      cache: "no-store",
      headers: {
        "content-type": "application/json",
        "x-viewer-token": session.backendToken,
      },
      body: method === "PUT" ? await request.text() : undefined,
    });

    return new NextResponse(await upstream.text(), {
      status: upstream.status,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store",
      },
    });
  } catch {
    return NextResponse.json(
      { success: false, code: "UPSTREAM_ERROR", message: "Không kết nối được tới máy chủ." },
      { status: 502 },
    );
  }
}

export async function GET(request: NextRequest) {
  return forwardLibrary(request, "GET");
}

export async function PUT(request: NextRequest) {
  return forwardLibrary(request, "PUT");
}
