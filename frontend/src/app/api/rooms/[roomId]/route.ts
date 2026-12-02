import { NextResponse, type NextRequest } from "next/server";

/**
 * Proxy cung goc lay thong tin cong khai cua mot phong xem chung.
 */

const BASE =
  process.env.API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8080";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ roomId: string }> };

export async function GET(_request: NextRequest, { params }: RouteContext) {
  const { roomId } = await params;
  const target = `${BASE}/api/v1/rooms/${encodeURIComponent(roomId)}`;

  try {
    const response = await fetch(target, {
      method: "GET",
      cache: "no-store",
      headers: { Accept: "application/json" },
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
