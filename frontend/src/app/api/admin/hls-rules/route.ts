import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { NextResponse, type NextRequest } from "next/server";

import {
  getAdStripConfig,
  normalizeAdStripConfig,
  resetAdStripConfigCache,
} from "@/lib/ad-strip-config";
import { ADMIN_COOKIE_NAME, verifyAdminCookie } from "@/lib/admin-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function ensureAdmin(request: NextRequest, minLevel: "moderator" | "admin") {
  const session = await verifyAdminCookie(request.cookies.get(ADMIN_COOKIE_NAME)?.value);
  if (!session) {
    return null;
  }
  if (minLevel === "admin" && session.role !== "superadmin" && session.role !== "admin") {
    return false;
  }
  return session;
}

export async function GET(request: NextRequest) {
  const auth = await ensureAdmin(request, "moderator");
  if (auth === null) {
    return NextResponse.json({ success: false, message: "Chưa đăng nhập quản trị." }, { status: 401 });
  }
  return NextResponse.json({ success: true, data: getAdStripConfig() });
}

export async function PUT(request: NextRequest) {
  const auth = await ensureAdmin(request, "admin");
  if (auth === null) {
    return NextResponse.json({ success: false, message: "Chưa đăng nhập quản trị." }, { status: 401 });
  }
  if (auth === false) {
    return NextResponse.json({ success: false, message: "Không đủ quyền sửa rule lọc HLS." }, { status: 403 });
  }

  try {
    const raw = await request.json();
    const normalized = normalizeAdStripConfig(raw);
    const configFile =
      process.env.AD_STRIP_CONFIG_PATH ?? path.join(process.cwd(), "config", "ad-strip.config.json");
    mkdirSync(path.dirname(configFile), { recursive: true });
    const tempFile = `${configFile}.${Date.now()}.tmp`;
    writeFileSync(tempFile, `${JSON.stringify(normalized, null, 2)}\n`, "utf-8");
    renameSync(tempFile, configFile);
    resetAdStripConfigCache();
    return NextResponse.json({ success: true, data: normalized });
  } catch (err) {
    return NextResponse.json(
      {
        success: false,
        message: err instanceof Error ? err.message : "Không lưu được cấu hình lọc HLS.",
      },
      { status: 400 },
    );
  }
}
