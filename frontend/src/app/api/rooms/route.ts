import { NextResponse, type NextRequest } from "next/server";

/**
 * Proxy cung goc cho thao tac tao phong xem chung moi.
 * Khong de lo API_INTERNAL_URL ra trinh duyet.
 */

const BASE =
  process.env.API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8080";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const target = `${BASE}/api/v1/rooms`;

  try {
    const body = await request.text();
    const response = await fetch(target, {
      method: "POST",
      cache: "no-store",
      headers: {
        Accept: "application/json",
        "content-type": "application/json",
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
