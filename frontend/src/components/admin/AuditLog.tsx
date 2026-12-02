"use client";

import { useEffect, useState } from "react";

import { adminFetch } from "@/components/admin/shared/admin-api";
import type { AuditEntry } from "@/components/admin/shared/admin-types";
import { ClockIcon } from "@/components/ui/icons";
import { relativeTime } from "@/lib/format";

const ACTIONS: Record<string, string> = {
  "auth.setup": "Khởi tạo Super Admin",
  "auth.login": "Đăng nhập quản trị",
  "source.save": "Lưu máy chủ phim",
  "source.delete": "Xoá máy chủ phim",
  "setting.set": "Đặt khoá hệ thống",
  "setting.clear": "Xoá khoá hệ thống",
  "site.save": "Cập nhật giao diện & thông báo",
  "ad.save": "Lưu quảng cáo",
  "ads.config": "Cập nhật cấu hình quảng cáo",
  "ad.delete": "Xoá quảng cáo",
  "user.update": "Cập nhật hồ sơ người xem",
  "user.force_logout": "Thu hồi phiên người xem",
  "user.reset_password": "Đặt lại mật khẩu người xem",
  "user.warn": "Gửi cảnh báo trực tiếp",
  "user.support.reply": "Phản hồi hỗ trợ người xem",
  "ipban.add": "Chặn IP / Subnet",
  "ipban.remove": "Gỡ chặn IP / Subnet",
  "rbac.role.save": "Lưu ma trận phân quyền",
  "rbac.staff.save": "Lưu tài khoản nhân sự",
  "rbac.staff.delete": "Xoá tài khoản nhân sự",
  "rbac.security.save": "Cập nhật bảo mật quản trị",
  "movie.override": "Ghim / ẩn / gắn nhãn phim",
  "movie.override.delete": "Bỏ ghi đè phim",
  "crawl.config": "Lưu cấu hình đồng bộ tự động",
  "crawl.run": "Chạy đồng bộ / nạp cache",
  "cache.purge": "Xoá cache Caffeine",
};

interface AuditLogProps {
  round?: number;
  token?: string;
  limit?: number;
}

/**
 * Nhat ky thao tac quan tri: dung cookie HttpOnly qua /api/admin/audit,
 * khong bao gio gui gia tri gia "cookie-session".
 */
export function AuditLog({ round = 0, token, limit = 50 }: AuditLogProps) {
  const [entries, setEntries] = useState<AuditEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const explicitToken = token && token !== "cookie-session" ? token.trim() : "";

    async function load() {
      try {
        const headers = explicitToken ? { "x-admin-token": explicitToken } : undefined;
        const data = await adminFetch<AuditEntry[]>("/api/admin/audit", { headers });
        if (cancelled) return;
        setEntries(Array.isArray(data) ? data.slice(0, limit) : []);
        setError(null);
      } catch (cause) {
        if (cancelled) return;
        setError(cause instanceof Error ? cause.message : "Không đọc được nhật ký.");
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [limit, round, token]);

  if (error) {
    return (
      <p className="mt-2 rounded-xl border border-border bg-surface px-4 py-3 text-sm text-muted">
        {error}
      </p>
    );
  }

  if (!entries) {
    return <div className="skeleton mt-2 h-24 rounded-xl" />;
  }

  if (entries.length === 0) {
    return (
      <p className="mt-2 rounded-xl bg-surface px-4 py-4 text-sm text-muted">
        Chưa có thao tác nào được ghi lại.
      </p>
    );
  }

  return (
    <ul className="mt-2 divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface/70">
      {entries.map((entry, index) => (
        <li key={`${entry.at}-${index}`} className="flex items-start gap-3 px-4 py-2.5">
          <ClockIcon width={16} height={16} className="mt-0.5 shrink-0 text-muted" />

          <div className="min-w-0 flex-1">
            <p className="text-sm text-fg">
              <span className="font-medium">{ACTIONS[entry.action] ?? entry.action}</span>
              <span className="ml-2 rounded bg-chip px-1.5 py-0.5 text-xs text-fg">
                {entry.target}
              </span>
              {!entry.ok && <span className="ml-2 text-xs text-red-400">— thất bại</span>}
            </p>
            <p className="mt-0.5 truncate text-xs text-muted">
              từ {entry.actor}
              {entry.detail ? ` · ${entry.detail}` : ""}
            </p>
          </div>

          <span className="shrink-0 text-xs text-muted" suppressHydrationWarning>
            {relativeTime(entry.at)}
          </span>
        </li>
      ))}
    </ul>
  );
}
