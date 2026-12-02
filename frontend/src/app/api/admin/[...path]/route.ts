import { NextResponse, type NextRequest } from "next/server";

import { ADMIN_COOKIE_NAME, verifyAdminCookie } from "@/lib/admin-auth";

/**
 * Cau noi toi cac endpoint quan tri cua backend, chuyen tiep xac thuc tu cookie HttpOnly.
 */

const BASE =
  process.env.API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8080";

function clientAddress(request: NextRequest): string | null {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim() || null;
  return request.headers.get("x-real-ip")?.trim() || null;
}

function cleanHeaderToken(raw: string | null): string | null {
  const trimmed = raw?.trim() ?? "";
  if (!trimmed || trimmed === "cookie-session") return null;
  return trimmed;
}

async function forward(request: NextRequest, path: string[], method: string) {
  const target = `${BASE}/api/v1/admin/${path.map(encodeURIComponent).join("/")}${request.nextUrl.search}`;
  const cookieSession = await verifyAdminCookie(request.cookies.get(ADMIN_COOKIE_NAME)?.value);
  const explicitToken = cleanHeaderToken(request.headers.get("x-admin-token"));
  const explicitSession = cleanHeaderToken(request.headers.get("x-admin-session"));
  const token = explicitToken ?? cookieSession?.backendToken ?? null;
  const sessionToken = cookieSession?.backendSession ?? explicitSession ?? null;

  if (!token && !sessionToken) {
    return NextResponse.json(
      { success: false, status: 401, code: "UNAUTHORIZED", message: "Chưa đăng nhập quản trị." },
      { status: 401 },
    );
  }

  const address = clientAddress(request);
  const agent = request.headers.get("user-agent");
  const incomingType = request.headers.get("content-type") ?? "";
  const isMultipart = incomingType.includes("multipart/form-data");

  let body: BodyInit | undefined;
  if (method !== "GET" && method !== "HEAD") {
    if (isMultipart) {
      body = await request.arrayBuffer();
    } else {
      const text = await request.text();
      body = text.length > 0 ? text : undefined;
    }
  }

  try {
    const response = await fetch(target, {
      method,
      cache: "no-store",
      headers: {
        "content-type": isMultipart ? incomingType : "application/json",
        ...(token ? { "x-admin-token": token } : {}),
        ...(sessionToken ? { "x-admin-session": sessionToken } : {}),
        ...(address ? { "x-forwarded-for": address } : {}),
        ...(agent ? { "user-agent": agent } : {}),
      },
      body,
    });

    const responseType = response.headers.get("content-type") ?? "application/json; charset=utf-8";
    return new NextResponse(await response.arrayBuffer(), {
      status: response.status,
      headers: {
        "content-type": responseType,
        "cache-control": "no-store",
      },
    });
  } catch {
    return NextResponse.json(
      { success: false, status: 502, code: "UPSTREAM_ERROR", message: "Không kết nối được tới API." },
      { status: 502 },
    );
  }
}

type Params = { params: Promise<{ path: string[] }> };

export async function GET(request: NextRequest, { params }: Params) {
  return forward(request, (await params).path, "GET");
}

export async function POST(request: NextRequest, { params }: Params) {
  return forward(request, (await params).path, "POST");
}

export async function PUT(request: NextRequest, { params }: Params) {
  return forward(request, (await params).path, "PUT");
}

export async function PATCH(request: NextRequest, { params }: Params) {
  return forward(request, (await params).path, "PATCH");
}

export async function DELETE(request: NextRequest, { params }: Params) {
  return forward(request, (await params).path, "DELETE");
}
