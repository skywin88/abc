"use client";

import { useCallback, useState, type FormEvent } from "react";

import { AuditLog } from "@/components/admin/AuditLog";

import { AdminApiError, saveSecurityConfig } from "../shared/admin-api";
import { hasAdminPerm, type AdminAuthUser, type RbacPayload } from "../shared/admin-types";
import { ShieldIcon } from "../shared/AdminIcons";
import { RbacMatrixPanel } from "./RbacMatrixPanel";

type SystemSubTab = "security" | "rbac" | "audit";

interface RbacAndSecurityWorkspaceProps {
  user: AdminAuthUser;
  round: number;
  onNotify: (kind: "ok" | "err", text: string) => void;
  onRefresh: () => void;
}

export function RbacAndSecurityWorkspace({
  user,
  round,
  onNotify,
  onRefresh,
}: RbacAndSecurityWorkspaceProps) {
  const [subTab, setSubTab] = useState<SystemSubTab>("security");
  const [adminSlug, setAdminSlug] = useState("admin");
  const [whitelistText, setWhitelistText] = useState("");
  const [sessionTtlHours, setSessionTtlHours] = useState(12);
  const [loadedSecurity, setLoadedSecurity] = useState(false);
  const [savingSecurity, setSavingSecurity] = useState(false);

  const canEditSystem = hasAdminPerm(user, "system", "edit");

  const handleSnapshotLoaded = useCallback(
    (snapshot: RbacPayload) => {
      if (loadedSecurity) return;
      setAdminSlug(snapshot.security.adminSlug || "admin");
      setWhitelistText((snapshot.security.ipWhitelist ?? []).join("\n"));
      setSessionTtlHours(snapshot.security.sessionTtlHours || 12);
      setLoadedSecurity(true);
    },
    [loadedSecurity],
  );

  const handleSaveSecurity = useCallback(
    async (event: FormEvent) => {
      event.preventDefault();
      if (!canEditSystem || savingSecurity) return;
      setSavingSecurity(true);
      try {
        const parsedIps = whitelistText
          .split(/\r?\n|,/)
          .map((item) => item.trim())
          .filter(Boolean);
        const saved = await saveSecurityConfig({
          adminSlug: adminSlug.trim().toLowerCase(),
          ipWhitelist: parsedIps,
          sessionTtlHours: Number(sessionTtlHours) || 12,
        });
        setAdminSlug(saved.adminSlug);
        setWhitelistText(saved.ipWhitelist.join("\n"));
        setSessionTtlHours(saved.sessionTtlHours);
        onNotify(
          "ok",
          `Đã lưu cấu hình bảo mật (/${saved.adminSlug}, TTL ${saved.sessionTtlHours}h, ${saved.ipWhitelist.length} IP whitelist).`,
        );
        onRefresh();
      } catch (err) {
        onNotify(
          "err",
          err instanceof AdminApiError ? err.message : "Không lưu được cấu hình bảo mật.",
        );
      } finally {
        setSavingSecurity(false);
      }
    },
    [adminSlug, canEditSystem, onNotify, onRefresh, savingSecurity, sessionTtlHours, whitelistText],
  );

  const cleanSlugPreview = adminSlug.trim().toLowerCase().replace(/[^a-z0-9-]/g, "") || "admin";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        {(
          [
            ["security", "Bảo mật & Tường lửa"],
            ["rbac", "Phân quyền RBAC & Nhân sự"],
            ["audit", "Nhật ký thao tác quản trị"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubTab(id)}
            className={`rounded-full px-4 py-2 text-xs font-semibold transition ${
              subTab === id
                ? "bg-brand text-brand-fg shadow-sm"
                : "border border-border bg-surface text-muted hover:border-brand/40 hover:text-fg"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className={subTab === "rbac" ? "block" : "hidden"}>
        <RbacMatrixPanel
          user={user}
          round={round}
          onNotify={onNotify}
          onRefresh={onRefresh}
          onSnapshotLoaded={handleSnapshotLoaded}
        />
      </div>

      {subTab === "security" && (
        <form
          onSubmit={handleSaveSecurity}
          className="grid max-w-4xl gap-5 rounded-2xl border border-border bg-surface/80 p-6 md:grid-cols-2"
        >
          <div className="flex items-start gap-3 md:col-span-2">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand/15 text-brand">
              <ShieldIcon width={20} height={20} />
            </span>
            <div>
              <h2 className="text-base font-bold text-fg">
                Bảo mật Cổng Quản trị (Section 8.4)
              </h2>
              <p className="mt-0.5 text-xs text-muted">
                Tuỳ biến đường dẫn bí mật (`adminSlug`), danh sách IP được phép đăng nhập và thời hạn phiên HttpOnly.
              </p>
            </div>
          </div>

          <label className="block">
            <span className="text-xs font-semibold text-fg">Đường dẫn quản trị tuỳ chỉnh (adminSlug)</span>
            <input
              value={adminSlug}
              onChange={(e) => setAdminSlug(e.target.value)}
              disabled={!canEditSystem}
              placeholder="admin"
              pattern="[a-zA-Z0-9-]{3,32}"
              className="mt-1 w-full rounded-xl border border-border bg-canvas px-3 py-2 text-sm text-fg outline-none focus:border-brand/60 disabled:opacity-60"
            />
            <span className="mt-1.5 block text-[11px] leading-relaxed text-muted">
              Xem trước URL: <code className="text-brand">/{cleanSlugPreview}</code> · Proxy tự chuyển tiếp (cache 15 giây). Dài 3–32 ký tự `a-z, 0-9, -`.
            </span>
          </label>

          <label className="block">
            <span className="text-xs font-semibold text-fg">Thời hạn phiên đăng nhập (giờ)</span>
            <input
              type="number"
              min={1}
              max={168}
              value={sessionTtlHours}
              onChange={(e) => setSessionTtlHours(Number(e.target.value) || 12)}
              disabled={!canEditSystem}
              className="mt-1 w-full rounded-xl border border-border bg-canvas px-3 py-2 text-sm text-fg outline-none focus:border-brand/60 disabled:opacity-60"
            />
            <span className="mt-1.5 block text-[11px] text-muted">
              Giới hạn hợp lệ: 1 đến 168 giờ (7 ngày). Mặc định 12 giờ.
            </span>
          </label>

          <label className="block md:col-span-2">
            <span className="text-xs font-semibold text-fg">
              IP Whitelist truy cập trang quản trị (tối đa 50 IP / CIDR)
            </span>
            <textarea
              rows={4}
              value={whitelistText}
              onChange={(e) => setWhitelistText(e.target.value)}
              disabled={!canEditSystem}
              placeholder={"127.0.0.1\n192.168.1.0/24"}
              className="mt-1 w-full rounded-xl border border-border bg-canvas px-3 py-2 font-mono text-xs text-fg outline-none focus:border-brand/60 disabled:opacity-60"
            />
            <span className="mt-1.5 block text-[11px] text-amber-300/90">
              Để trống nếu muốn cho phép mọi IP. Lưu ý: nếu nhập sai IP của chính mình bạn sẽ bị chặn đăng nhập cho tới khi sửa trong dữ liệu máy chủ.
            </span>
          </label>

          {canEditSystem && (
            <div className="md:col-span-2">
              <button
                type="submit"
                disabled={savingSecurity}
                className="rounded-full bg-brand px-5 py-2.5 text-xs font-bold text-brand-fg transition hover:brightness-110 disabled:opacity-45"
              >
                {savingSecurity ? "Đang lưu…" : "Lưu cấu hình bảo mật"}
              </button>
            </div>
          )}
        </form>
      )}

      {subTab === "audit" && (
        <section className="space-y-3">
          <div>
            <h2 className="text-base font-bold text-fg">Nhật ký hoạt động nhân sự & hệ thống</h2>
            <p className="mt-0.5 text-xs text-muted">
              Ghi lại tối đa 80 thao tác gần nhất từ toàn bộ nhân sự và khoá quản trị (không bao giờ ghi giá trị khoá hay mật khẩu).
            </p>
          </div>
          <AuditLog round={round} limit={80} />
        </section>
      )}
    </div>
  );
}
