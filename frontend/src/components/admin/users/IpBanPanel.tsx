"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";

import { TrashIcon } from "@/components/ui/icons";
import { relativeTime } from "@/lib/format";

import { addIpBan, AdminApiError, deleteIpBan, listIpBans } from "../shared/admin-api";
import { hasAdminPerm, type AdminAuthUser, type IpBanRule } from "../shared/admin-types";
import { BanShieldIcon } from "../shared/AdminIcons";

interface IpBanPanelProps {
  user: AdminAuthUser;
  round: number;
  onNotify: (kind: "ok" | "err", text: string) => void;
  onRefresh: () => void;
}

export function IpBanPanel({ user, round, onNotify, onRefresh }: IpBanPanelProps) {
  const [bans, setBans] = useState<IpBanRule[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [target, setTarget] = useState("");
  const [reason, setReason] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [busy, setBusy] = useState(false);

  const canCreate = hasAdminPerm(user, "users", "create");
  const canDelete = hasAdminPerm(user, "users", "delete");

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const items = await listIpBans();
        if (cancelled) return;
        setBans(items);
        setError(null);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Không tải được danh sách chặn IP.");
        }
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [round]);

  const handleAdd = useCallback(
    async (event: FormEvent) => {
      event.preventDefault();
      if (!canCreate || busy) return;
      if (!target.trim()) {
        onNotify("err", "Vui lòng nhập địa chỉ IP hoặc dải CIDR.");
        return;
      }

      setBusy(true);
      try {
        const isoExp = expiresAt ? new Date(expiresAt).toISOString() : null;
        const created = await addIpBan({
          target: target.trim(),
          reason: reason.trim() || undefined,
          expiresAt: isoExp,
        });
        setBans((prev) => [created, ...(prev ?? []).filter((b) => b.id !== created.id)]);
        setTarget("");
        setReason("");
        setExpiresAt("");
        onNotify("ok", `Đã chặn ${created.target}.`);
        onRefresh();
      } catch (err) {
        onNotify("err", err instanceof AdminApiError ? err.message : "Không thêm được lệnh chặn IP.");
      } finally {
        setBusy(false);
      }
    },
    [busy, canCreate, expiresAt, onNotify, onRefresh, reason, target],
  );

  const handleRemove = useCallback(
    async (rule: IpBanRule) => {
      if (!canDelete) return;
      try {
        await deleteIpBan(rule.id);
        setBans((prev) => (prev ?? []).filter((item) => item.id !== rule.id));
        onNotify("ok", `Đã gỡ chặn ${rule.target}.`);
        onRefresh();
      } catch (err) {
        onNotify("err", err instanceof AdminApiError ? err.message : "Không gỡ được lệnh chặn IP.");
      }
    },
    [canDelete, onNotify, onRefresh],
  );

  return (
    <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
      <form
        onSubmit={handleAdd}
        className="h-fit space-y-3.5 rounded-2xl border border-border bg-surface/80 p-5"
      >
        <div className="flex items-center gap-2.5">
          <span className="grid size-9 place-items-center rounded-xl bg-red-500/15 text-red-400">
            <BanShieldIcon width={18} height={18} />
          </span>
          <div>
            <h3 className="text-sm font-bold text-fg">Thêm lệnh chặn IP / Subnet</h3>
            <p className="text-[11px] text-muted">Hỗ trợ IPv4, IPv6 và dải IPv4 CIDR.</p>
          </div>
        </div>

        <label className="block">
          <span className="text-xs font-medium text-muted">Địa chỉ IP hoặc CIDR</span>
          <input
            required
            disabled={!canCreate}
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            placeholder="203.0.113.5 hoặc 203.0.113.0/24"
            className="mt-1 w-full rounded-xl border border-border bg-canvas px-3 py-2 font-mono text-xs text-fg outline-none focus:border-brand/60 disabled:opacity-50"
          />
        </label>

        <label className="block">
          <span className="text-xs font-medium text-muted">Lý do chặn</span>
          <input
            disabled={!canCreate}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Spam / Tấn công / Vi phạm quy định"
            maxLength={240}
            className="mt-1 w-full rounded-xl border border-border bg-canvas px-3 py-2 text-xs text-fg outline-none focus:border-brand/60 disabled:opacity-50"
          />
        </label>

        <label className="block">
          <span className="text-xs font-medium text-muted">Hết hạn (để trống = vĩnh viễn)</span>
          <input
            type="datetime-local"
            disabled={!canCreate}
            value={expiresAt}
            onChange={(e) => setExpiresAt(e.target.value)}
            className="mt-1 w-full rounded-xl border border-border bg-canvas px-3 py-2 text-xs text-fg outline-none focus:border-brand/60 disabled:opacity-50"
          />
        </label>

        {canCreate ? (
          <button
            type="submit"
            disabled={busy || !target.trim()}
            className="w-full rounded-full bg-brand px-4 py-2.5 text-xs font-bold text-brand-fg transition hover:brightness-110 disabled:opacity-45"
          >
            {busy ? "Đang áp dụng…" : "Chặn IP / Subnet ngay"}
          </button>
        ) : (
          <p className="text-xs text-muted">Tài khoản chỉ có quyền xem danh sách chặn IP.</p>
        )}
      </form>

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-fg">
            Danh sách IP đang bị chặn ({bans?.length ?? 0})
          </h3>
        </div>

        {error ? (
          <p className="rounded-2xl border border-red-500/40 bg-red-500/10 p-4 text-xs text-red-300">
            {error}
          </p>
        ) : !bans ? (
          <div className="skeleton h-44 rounded-2xl" />
        ) : bans.length === 0 ? (
          <div className="rounded-2xl border border-border bg-surface/60 p-6 text-center text-xs text-muted">
            Chưa có địa chỉ IP hoặc dải mạng nào bị chặn.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-border bg-surface/75">
            <table className="w-full min-w-[560px] text-left text-xs">
              <thead className="border-b border-border bg-canvas/60 text-[11px] uppercase tracking-wider text-muted">
                <tr>
                  <th className="px-4 py-3">IP / CIDR</th>
                  <th className="px-4 py-3">Lý do</th>
                  <th className="px-4 py-3">Người tạo</th>
                  <th className="px-4 py-3">Hết hạn</th>
                  <th className="px-4 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {bans.map((rule) => (
                  <tr key={rule.id} className="hover:bg-surface-hover/50">
                    <td className="px-4 py-3 font-mono font-semibold text-fg">{rule.target}</td>
                    <td className="px-4 py-3 text-muted">{rule.reason}</td>
                    <td className="px-4 py-3 text-muted">
                      <span>{rule.createdBy}</span>
                      <span className="block text-[10px]" suppressHydrationWarning>
                        {relativeTime(rule.createdAt)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-muted">
                      {rule.expiresAt ? new Date(rule.expiresAt).toLocaleString("vi-VN") : "Vĩnh viễn"}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => void handleRemove(rule)}
                          aria-label={`Gỡ chặn ${rule.target}`}
                          className="inline-flex items-center gap-1 rounded-full border border-border bg-canvas px-3 py-1 text-[11px] font-semibold text-fg hover:border-red-500/40 hover:text-red-400"
                        >
                          <TrashIcon width={12} height={12} />
                          <span>Gỡ chặn</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
