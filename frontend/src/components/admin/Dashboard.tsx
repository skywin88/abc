"use client";

import { useEffect, useState } from "react";

import { adminFetch } from "@/components/admin/shared/admin-api";
import type { SystemStatusData } from "@/components/admin/shared/admin-types";
import { CheckIcon, CloseIcon, DatabaseIcon } from "@/components/ui/icons";

/** Bang trang thai API & khoa he thong (khong doc nguoc gia tri khoa). */
export function Dashboard({
  round = 0,
  token = "",
  writable = true,
  cookieAuth = true,
  canEditKeys = true,
  onSaved,
}: {
  round?: number;
  token?: string;
  writable?: boolean;
  cookieAuth?: boolean;
  canEditKeys?: boolean;
  onSaved: (message: string) => void;
}) {
  const [status, setStatus] = useState<SystemStatusData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const data = await adminFetch<SystemStatusData>("/api/system/status");
        if (cancelled) return;
        setStatus(data);
        setError(null);
      } catch (cause) {
        if (!cancelled) {
          setError(cause instanceof Error ? cause.message : "Không đọc được trạng thái hệ thống.");
        }
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [round]);

  if (error) {
    return (
      <p className="mt-4 rounded-xl border border-border bg-surface px-4 py-3 text-sm text-muted">
        {error}
      </p>
    );
  }

  if (!status) {
    return (
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className="skeleton h-24 rounded-xl" />
        ))}
      </div>
    );
  }

  const allowKeyEdit = writable && canEditKeys && (cookieAuth || token !== "");
  const tmdbWarn =
    status.tmdbKeyShape === "v3"
      ? "Đang dùng khoá v3 thay vì token v4; hệ thống tự gọi theo chuẩn v3."
      : status.tmdbKeyShape === "khong ro"
        ? "Định dạng khoá chưa khớp v3/v4, vui lòng kiểm tra lại khoảng trắng."
        : undefined;

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Máy chủ đang hoạt động"
          value={String(status.providers.length)}
          note={`${status.builtInCount} dựng sẵn + ${status.customEnabledCount} tự thêm`}
        />
        <StatCard
          label="Máy chủ tự thêm"
          value={String(status.customCount)}
          note={
            status.customCount === status.customEnabledCount
              ? "Tất cả đang bật"
              : `${status.customCount - status.customEnabledCount} đang tắt`
          }
        />
        <KeyCard
          label="Khoá Máy chủ #4 (ZCloud)"
          name="zcloudApiKey"
          hint="Khoá x-api-key của kho riêng."
          configured={status.homelabConfigured}
          token={token}
          canEdit={allowKeyEdit}
          onSaved={onSaved}
        />
        <KeyCard
          label="Metadata TMDB"
          name="tmdbAccessToken"
          hint="Token đọc v4 của TheMovieDB."
          configured={status.tmdbConfigured}
          warning={tmdbWarn}
          token={token}
          canEdit={allowKeyEdit}
          onSaved={onSaved}
        />
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-border bg-surface/60 px-4 py-3">
        <span className="text-xs font-medium text-muted">Mã máy chủ dùng được:</span>
        {status.providers.map((code) => (
          <code key={code} className="rounded-md bg-chip px-2 py-0.5 text-xs font-semibold text-fg">
            {code}
          </code>
        ))}
      </div>
    </>
  );
}

function StatCard({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="rounded-2xl border border-border bg-surface/80 px-4 py-3.5">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums text-fg">{value}</p>
      <p className="mt-1 text-xs text-muted">{note}</p>
    </div>
  );
}

function KeyCard({
  label,
  name,
  hint,
  configured,
  warning,
  token,
  canEdit,
  onSaved,
}: {
  label: string;
  name: string;
  hint: string;
  configured: boolean;
  warning?: string;
  token: string;
  canEdit: boolean;
  onSaved: (message: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(nextValue: string) {
    setBusy(true);
    try {
      const explicitToken = token && token !== "cookie-session" ? token.trim() : "";
      await adminFetch("/api/admin/settings", {
        method: "POST",
        headers: explicitToken ? { "x-admin-token": explicitToken } : undefined,
        body: JSON.stringify({ name, value: nextValue }),
      });
      setValue("");
      setOpen(false);
      onSaved(nextValue ? `Đã lưu ${label}.` : `Đã xoá ${label}.`);
    } catch (cause) {
      onSaved(cause instanceof Error ? cause.message : "Không lưu được khoá.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-2xl border border-border bg-surface/80 px-4 py-3.5">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-1.5 flex items-center gap-2 text-sm font-semibold text-fg">
        <span className={`grid size-5 place-items-center rounded-full ${configured ? "bg-brand text-brand-fg" : "bg-chip text-muted"}`}>
          {configured ? <CheckIcon width={13} height={13} /> : <CloseIcon width={13} height={13} />}
        </span>
        {configured ? "Đã cấu hình" : "Chưa cấu hình"}
      </p>
      {warning && (
        <p className="mt-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-300">
          {warning}
        </p>
      )}
      {open ? (
        <form onSubmit={(e) => { e.preventDefault(); void submit(value); }} className="mt-2.5 space-y-2">
          <input
            autoFocus
            type="password"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="Dán giá trị khoá mới"
            disabled={busy}
            className="w-full rounded-xl border border-border bg-canvas px-2.5 py-1.5 text-xs text-fg outline-none focus:border-brand/60"
          />
          <div className="flex flex-wrap gap-1.5">
            <button type="submit" disabled={busy || value.trim() === ""} className="rounded-full bg-brand px-3 py-1 text-xs font-bold text-brand-fg disabled:opacity-40">
              Lưu
            </button>
            {configured && (
              <button type="button" onClick={() => void submit("")} disabled={busy} className="rounded-full bg-chip px-3 py-1 text-xs text-muted hover:text-fg disabled:opacity-40">
                Xoá khoá
              </button>
            )}
            <button type="button" onClick={() => setOpen(false)} className="rounded-full px-2.5 py-1 text-xs text-muted hover:text-fg">
              Huỷ
            </button>
          </div>
        </form>
      ) : (
        <div className="mt-2 flex items-center justify-between gap-2">
          <span className="truncate text-[11px] text-muted">{hint}</span>
          {canEdit && (
            <button type="button" onClick={() => setOpen(true)} className="shrink-0 rounded-full bg-chip px-2.5 py-1 text-xs font-semibold text-fg hover:bg-chip-hover">
              {configured ? "Đổi" : "Đặt"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** Goi y khi chua co nguon phim tu them nao. */
export function EmptyHint() {
  return (
    <p className="mt-2 flex items-center gap-2 rounded-xl bg-surface px-4 py-5 text-sm text-muted">
      <DatabaseIcon width={18} height={18} />
      Chưa có máy chủ tự thêm nào. Điền thông tin ở khung bên dưới để thêm mới.
    </p>
  );
}
