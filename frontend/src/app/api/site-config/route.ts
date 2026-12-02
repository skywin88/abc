import { NextResponse } from "next/server";

const BASE =
  process.env.API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8080";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const res = await fetch(`${BASE}/api/v1/site/config`, { cache: "no-store" });
    return new NextResponse(await res.text(), {
      status: res.status,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store, no-cache, must-revalidate",
      },
    });
  } catch {
    return NextResponse.json(
      { success: false, message: "Không tải được cấu hình giao diện." },
      { status: 502, headers: { "cache-control": "no-store" } },
    );
  }
}
