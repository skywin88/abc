import { NextResponse, type NextRequest } from "next/server";

/**
 * Proxy SSE cung goc cho luong su kien phong xem chung.
 * Truyen thang body dang stream va tat bo dem trung gian de su kien toi tuc thi.
 */

const BASE =
  process.env.API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8080";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type RouteContext = { params: Promise<{ roomId: string }> };

export async function GET(request: NextRequest, { params }: RouteContext) {
  const { roomId } = await params;
  const search = new URLSearchParams(request.nextUrl.searchParams);
  const headerToken = request.headers.get("x-room-token")?.trim();
  const token = search.get("token")?.trim() || headerToken || "";

  if (!search.has("token") && token) {
    search.set("token", token);
  }

  const query = search.toString();
  const target = `${BASE}/api/v1/rooms/${encodeURIComponent(roomId)}/events${query ? `?${query}` : ""}`;

  try {
    const upstream = await fetch(target, {
      method: "GET",
      cache: "no-store",
      signal: request.signal,
      headers: {
        Accept: "text/event-stream",
        ...(token ? { "x-room-token": token } : {}),
      },
    });

    if (!upstream.ok) {
      const errorText = await upstream.text();
      return new NextResponse(
        errorText ||
          JSON.stringify({
            success: false,
            status: upstream.status,
            code: "UPSTREAM_ERROR",
            message: "Không thể kết nối luồng sự kiện phòng xem chung.",
          }),
        {
          status: upstream.status,
          headers: {
            "content-type": "application/json; charset=utf-8",
            "cache-control": "no-store",
          },
        },
      );
    }

    return new NextResponse(upstream.body, {
      status: 200,
      headers: {
        "content-type": "text/event-stream; charset=utf-8",
        "cache-control": "no-cache, no-transform",
        connection: "keep-alive",
        "x-accel-buffering": "no",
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
