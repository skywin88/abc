import { NextResponse, type NextRequest } from "next/server";

/**
 * Proxy cung goc cho cac hanh dong trong phong xem chung.
 * Chi cho phep danh sach hanh dong hop le de tranh chuyen tiep duong dan la.
 */

const BASE =
  process.env.API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8080";

const ALLOWED_ACTIONS = new Set([
  "join",
  "playback",
  "episode",
  "movie",
  "settings",
  "chat",
  "leave",
]);

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ roomId: string; action: string }> };

export async function POST(request: NextRequest, { params }: RouteContext) {
  const { roomId, action } = await params;

  if (!ALLOWED_ACTIONS.has(action)) {
    return NextResponse.json(
      {
        success: false,
        status: 404,
        code: "NOT_FOUND",
        message: "Hành động phòng xem chung không hợp lệ.",
      },
      { status: 404, headers: { "cache-control": "no-store" } },
    );
  }

  const target = `${BASE}/api/v1/rooms/${encodeURIComponent(roomId)}/${action}`;
  const roomToken = request.headers.get("x-room-token")?.trim();

  try {
    const body = await request.text();
    const response = await fetch(target, {
      method: "POST",
      cache: "no-store",
      headers: {
        Accept: "application/json",
        "content-type": "application/json",
        ...(roomToken ? { "x-room-token": roomToken } : {}),
      },
      body: body || undefined,
    });

    return new NextResponse(await response.text(), {
      status: response.status,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store",
      },
    });
  } catch {
    return NextResponse.json(
      {
        success: false,
        status: 502,
        code: "UPSTREAM_ERROR",
        message: "Không kết nối được tới máy chủ phòng xem chung.",
      },
      { status: 502, headers: { "cache-control": "no-store" } },
    );
  }
}
