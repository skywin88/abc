import { NextResponse, type NextRequest } from "next/server";

import { verifyViewerCookie, VIEWER_COOKIE_NAME } from "@/lib/viewer-auth";

const BASE =
  process.env.API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8080";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const qs = request.nextUrl.searchParams.toString();
  const target = `${BASE}/api/v1/layout/placements${qs ? `?${qs}` : ""}`;
  const session = await verifyViewerCookie(request.cookies.get(VIEWER_COOKIE_NAME)?.value);
  const headers: Record<string, string> = {};
  if (session?.mode === "user" && session.backendToken) {
    headers["x-viewer-token"] = session.backendToken;
  }

  try {
    const res = await fetch(target, { cache: "no-store", headers });
    return new NextResponse(await res.text(), {
      status: res.status,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store, no-cache, must-revalidate",
      },
    });
  } catch {
    return NextResponse.json(
      { success: true, data: { enabled: false, placements: [], configVersion: 0 } },
      { status: 200, headers: { "cache-control": "no-store" } },
    );
  }
}
