import { NextResponse, type NextRequest } from "next/server";

import { ADMIN_COOKIE_NAME, verifyAdminCookie } from "@/lib/admin-auth";

const BASE =
  process.env.API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8080";

/** Tim kiem va kiem tra phim tu cac nguon / Kho rieng phuc vu tab Quan ly Phim trong Admin. */
export async function GET(request: NextRequest) {
  const session = await verifyAdminCookie(request.cookies.get(ADMIN_COOKIE_NAME)?.value);
  if (!session) {
    return NextResponse.json({ success: false, message: "Chưa đăng nhập quản trị." }, { status: 401 });
  }

  const sp = request.nextUrl.searchParams;
  const provider = sp.get("provider") ?? "kkphim";
  const keyword = sp.get("keyword")?.trim() ?? "";
  const slug = sp.get("slug")?.trim() ?? "";
  const page = sp.get("page") ?? "1";

  let target = `${BASE}/api/v1/movies/latest?provider=${encodeURIComponent(provider)}&page=${encodeURIComponent(page)}&limit=18`;
  if (slug) {
    target = `${BASE}/api/v1/movies/${encodeURIComponent(slug)}?provider=${encodeURIComponent(provider)}`;
  } else if (keyword) {
    target = `${BASE}/api/v1/movies/search?keyword=${encodeURIComponent(keyword)}&provider=${encodeURIComponent(provider)}&page=${encodeURIComponent(page)}&limit=18`;
  }

  try {
    const res = await fetch(target, { cache: "no-store" });
    return new NextResponse(await res.text(), {
      status: res.status,
      headers: { "content-type": "application/json; charset=utf-8" },
    });
  } catch {
    return NextResponse.json({ success: false, message: "Không tải được danh sách phim." }, { status: 502 });
  }
}
