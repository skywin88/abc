"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";

import { useSiteRuntime } from "@/components/ads/SiteRuntimeProvider";
import { useViewerSession, type ViewerWarning } from "@/components/auth/ViewerSessionProvider";
import { BellIcon, CloseIcon } from "@/components/ui/icons";
import { relativeTime } from "@/lib/format";

interface SupportMessage {
  id: string;
  senderRole: "viewer" | "admin";
  senderName: string;
  message: string;
  createdAt: string | null;
}

interface SeverityTheme {
  label: string;
  cardBorder: string;
  badgeClass: string;
  accentBar: string;
}

function resolveSeverityTheme(severity: string): SeverityTheme {
  const norm = severity.trim().toLowerCase();
  if (norm === "critical" || norm === "danger" || norm === "high" || norm === "error") {
    return {
      label: "Khẩn cấp",
      cardBorder: "border-red-500/45",
      badgeClass: "border-red-500/40 bg-red-500/15 text-red-400",
      accentBar: "bg-red-500",
    };
  }
  if (norm === "warning" || norm === "warn" || norm === "medium") {
    return {
      label: "Cảnh báo",
      cardBorder: "border-amber-500/45",
      badgeClass: "border-amber-500/40 bg-amber-500/15 text-amber-300",
      accentBar: "bg-amber-400",
    };
  }
  return {
    label: "Thông báo",
    cardBorder: "border-brand/45",
    badgeClass: "border-brand/40 bg-brand/15 text-brand",
    accentBar: "bg-brand",
  };
}

function extractSupportList(raw: unknown): unknown[] {
  if (Array.isArray(raw)) return raw;
  if (!raw || typeof raw !== "object") return [];
  const obj = raw as Record<string, unknown>;
  if (Array.isArray(obj.messages)) return obj.messages;
  if (obj.thread && typeof obj.thread === "object") {
    const thread = obj.thread as Record<string, unknown>;
    if (Array.isArray(thread.messages)) return thread.messages;
  }
  if (Array.isArray(obj.items)) return obj.items;
  return [];
}

function normalizeSupportMessages(raw: unknown): SupportMessage[] {
  const list = extractSupportList(raw);
  const out: SupportMessage[] = [];
  for (let i = 0; i < list.length; i += 1) {
    const entry = list[i];
    if (!entry || typeof entry !== "object") continue;
    const item = entry as Record<string, unknown>;
    const rawMsg =
      (typeof item.message === "string" && item.message) ||
      (typeof item.content === "string" && item.content) ||
      (typeof item.body === "string" && item.body) ||
      "";
    if (!rawMsg.trim()) continue;

    const rawRole = String(item.senderRole ?? item.sender ?? item.from ?? "viewer").toLowerCase();
    const isAdmin =
      rawRole.includes("admin") ||
      rawRole.includes("staff") ||
      rawRole.includes("mod") ||
      rawRole.includes("support");

    out.push({
      id: typeof item.id === "string" && item.id ? item.id : `msg-${i}`,
      senderRole: isAdmin ? "admin" : "viewer",
      senderName:
        typeof item.senderName === "string" && item.senderName.trim()
          ? item.senderName.trim()
          : isAdmin
            ? "Quản trị viên"
            : "Bạn",
      message: rawMsg.trim(),
      createdAt: typeof item.createdAt === "string" ? item.createdAt : null,
    });
  }
  return out;
}

/**
 * Lop hien thi canh bao thoi gian thuc tu Admin, man hinh khoa tai khoan/IP
 * va ngan keo hop thu ho tro nguoi xem (mo bang su kien "rapphim:open-support"
 * hoac nut noi khi co tin nhan chua doc).
 */
export function ViewerAlertsMount() {
  const {
    mode,
    pendingWarnings,
    unreadSupportCount,
    banNotice,
    ackWarning,
    refreshSupportCount,
    logout,
  } = useViewerSession();
  const { getAds } = useSiteRuntime();
  const hasCatfish = getAds("catfish_bottom").length > 0;

  const [supportOpen, setSupportOpen] = useState(false);
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [loadingInbox, setLoadingInbox] = useState(false);
  const [sending, setSending] = useState(false);
  const [draft, setDraft] = useState("");
  const [supportError, setSupportError] = useState<string | null>(null);
  const [loadTick, setLoadTick] = useState(0);

  const openSupport = useCallback(() => {
    setSupportOpen(true);
    setSupportError(null);
    setLoadTick((n) => n + 1);
  }, []);

  const closeSupport = useCallback(() => {
    setSupportOpen(false);
  }, []);

  useEffect(() => {
    const onOpenSupport = () => openSupport();
    window.addEventListener("rapphim:open-support", onOpenSupport);
    return () => window.removeEventListener("rapphim:open-support", onOpenSupport);
  }, [openSupport]);

  useEffect(() => {
    if (!supportOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeSupport();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [supportOpen, closeSupport]);

  useEffect(() => {
    if (!supportOpen) return;
    let cancelled = false;

    async function loadMessages() {
      setLoadingInbox(true);
      try {
        const res = await fetch("/api/auth/support", { cache: "no-store" });
        const json = (await res.json().catch(() => null)) as {
          data?: unknown;
          message?: string;
        } | null;
        if (cancelled) return;

        if (!res.ok) {
          if (res.status === 404) {
            setMessages([]);
            setSupportError(null);
          } else {
            setSupportError(json?.message ?? "Không tải được hộp thư hỗ trợ.");
          }
          return;
        }

        setMessages(normalizeSupportMessages(json?.data));
        setSupportError(null);
        refreshSupportCount(0);
      } catch {
        if (!cancelled) {
          setSupportError("Không kết nối được tới máy chủ hỗ trợ.");
        }
      } finally {
        if (!cancelled) setLoadingInbox(false);
      }
    }

    void loadMessages();
    return () => {
      cancelled = true;
    };
  }, [supportOpen, loadTick, refreshSupportCount]);

  const handleSend = useCallback(
    async (event: FormEvent) => {
      event.preventDefault();
      const text = draft.trim();
      if (!text || sending) return;

      setSending(true);
      setSupportError(null);
      try {
        const res = await fetch("/api/auth/support", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ message: text }),
        });
        const json = (await res.json().catch(() => null)) as {
          data?: unknown;
          message?: string;
        } | null;

        if (!res.ok) {
          setSupportError(json?.message ?? "Không gửi được tin nhắn hỗ trợ.");
          return;
        }

        setDraft("");
        const updatedList = normalizeSupportMessages(json?.data);
        if (updatedList.length > 0) {
          setMessages(updatedList);
        } else {
          setLoadTick((n) => n + 1);
        }
      } catch {
        setSupportError("Mất kết nối tới máy chủ hỗ trợ.");
      } finally {
        setSending(false);
      }
    },
    [draft, sending],
  );

  const activeWarning: ViewerWarning | null = pendingWarnings[0] ?? null;
  const warningTheme = activeWarning ? resolveSeverityTheme(activeWarning.severity) : null;

  return (
    <>
      {/* Man hinh khoa khi tai khoan hoac IP bi han che */}
      {banNotice && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="viewer-ban-title"
          className="ux fixed inset-0 z-[160] grid place-items-center bg-canvas/92 p-4 backdrop-blur-xl"
        >
          <div className="w-full max-w-md overflow-hidden rounded-2xl border border-red-500/40 bg-surface/95 shadow-2xl">
            <div className="h-1 w-full bg-red-500" />
            <div className="p-6">
              <span className="inline-flex rounded-full border border-red-500/40 bg-red-500/15 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-red-400">
                {banNotice.ipBlocked ? "Hạn chế IP" : "Khoá tài khoản"}
              </span>
              <h2 id="viewer-ban-title" className="mt-3 text-lg font-bold text-fg">
                {banNotice.ipBlocked
                  ? "Truy cập từ địa chỉ IP này đã bị tạm chặn"
                  : "Tài khoản của bạn tạm thời bị khoá"}
              </h2>
              <p className="mt-2 text-sm leading-6 text-muted">{banNotice.reason}</p>
              {banNotice.expiresAt && (
                <p className="mt-2 text-xs text-muted">
                  Thời hạn dự kiến: {relativeTime(banNotice.expiresAt) ?? banNotice.expiresAt}
                </p>
              )}

              <div className="mt-5 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={openSupport}
                  className="rounded-full bg-brand px-4 py-2 text-xs font-bold text-brand-fg transition hover:brightness-110"
                >
                  Liên hệ hỗ trợ
                </button>
                {!banNotice.ipBlocked && (
                  <button
                    type="button"
                    onClick={() => void logout()}
                    className="rounded-full border border-border bg-chip px-4 py-2 text-xs font-semibold text-fg transition hover:bg-chip-hover"
                  >
                    Về trang đăng nhập
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Hop thoai canh bao tu quan tri vien */}
      {activeWarning && warningTheme && !banNotice && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="viewer-warning-title"
          className="ux fixed inset-0 z-[155] grid place-items-center bg-black/75 p-4 backdrop-blur-md"
        >
          <div
            className={`w-full max-w-md overflow-hidden rounded-2xl border bg-surface/95 shadow-2xl backdrop-blur-2xl ${warningTheme.cardBorder}`}
          >
            <div className={`h-1 w-full ${warningTheme.accentBar}`} />
            <div className="p-5 sm:p-6">
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider ${warningTheme.badgeClass}`}
                >
                  <BellIcon width={13} height={13} />
                  {warningTheme.label}
                </span>
                {pendingWarnings.length > 1 && (
                  <span className="rounded-full bg-chip px-2 py-0.5 text-[11px] font-medium text-muted">
                    Còn {pendingWarnings.length} thông báo
                  </span>
                )}
              </div>

              <h2 id="viewer-warning-title" className="mt-3 text-base font-bold text-fg sm:text-lg">
                {activeWarning.title}
              </h2>
              {activeWarning.message && (
                <p className="mt-2 whitespace-pre-line text-sm leading-6 text-muted">
                  {activeWarning.message}
                </p>
              )}
              {activeWarning.createdAt && (
                <p className="mt-2 text-[11px] text-muted" suppressHydrationWarning>
                  {relativeTime(activeWarning.createdAt) ?? activeWarning.createdAt}
                </p>
              )}

              <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-border pt-4">
                <button
                  type="button"
                  onClick={openSupport}
                  className="rounded-full border border-border bg-chip px-3.5 py-2 text-xs font-semibold text-fg transition hover:bg-chip-hover"
                >
                  Phản hồi hỗ trợ
                </button>
                <button
                  type="button"
                  onClick={() => void ackWarning(activeWarning.id)}
                  className="rounded-full bg-brand px-4 py-2 text-xs font-bold text-brand-fg transition hover:brightness-110"
                >
                  Đã hiểu
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Vien thuoc ho tro noi goc duoi trai khi co phan hoi chua doc */}
      {unreadSupportCount > 0 && !supportOpen && !banNotice && (
        <button
          type="button"
          onClick={openSupport}
          aria-label={`Mở hộp thư hỗ trợ (${unreadSupportCount} tin chưa đọc)`}
          className={`ux fixed left-4 z-40 inline-flex items-center gap-2 rounded-full border border-brand/45 bg-surface/90 px-3.5 py-2 text-xs font-semibold text-fg shadow-xl backdrop-blur-xl transition hover:border-brand hover:bg-surface-hover md:left-[88px] ${
            hasCatfish ? "bottom-36 md:bottom-20" : "bottom-24 md:bottom-5"
          }`}
        >
          <span className="grid size-5 place-items-center rounded-full bg-brand text-[10px] font-bold text-brand-fg">
            {unreadSupportCount > 9 ? "9+" : unreadSupportCount}
          </span>
          <span>Tin nhắn hỗ trợ</span>
        </button>
      )}

      {/* Ngan keo hop thu ho tro nguoi xem */}
      {supportOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="support-drawer-title"
          className="ux fixed inset-0 z-[165] flex justify-end bg-black/65 backdrop-blur-sm"
        >
          <button
            type="button"
            aria-label="Đóng hộp thư hỗ trợ"
            onClick={closeSupport}
            className="flex-1 cursor-default"
          />
          <aside className="flex h-full w-full max-w-md flex-col border-l border-border bg-surface/95 shadow-2xl backdrop-blur-2xl">
            <header className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
              <div>
                <h2 id="support-drawer-title" className="text-base font-bold text-fg">
                  Hỗ trợ &amp; Phản hồi
                </h2>
                <p className="text-xs text-muted">
                  {mode === "user"
                    ? "Trao đổi trực tiếp với ban quản trị"
                    : "Kênh hỗ trợ phiên truy cập hiện tại"}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setLoadTick((n) => n + 1)}
                  className="rounded-full bg-chip px-3 py-1.5 text-[11px] font-semibold text-fg transition hover:bg-chip-hover"
                >
                  Làm mới
                </button>
                <button
                  type="button"
                  onClick={closeSupport}
                  aria-label="Đóng"
                  className="grid size-8 place-items-center rounded-full text-muted transition hover:bg-surface-hover hover:text-fg"
                >
                  <CloseIcon width={17} height={17} />
                </button>
              </div>
            </header>

            <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
              {loadingInbox && messages.length === 0 ? (
                <div className="space-y-2.5">
                  <div className="skeleton h-14 rounded-2xl" />
                  <div className="skeleton h-14 w-4/5 rounded-2xl" />
                </div>
              ) : messages.length === 0 ? (
                <p className="rounded-2xl border border-border bg-canvas/50 px-4 py-5 text-center text-xs leading-6 text-muted">
                  Chưa có tin nhắn nào. Bạn có thể gửi yêu cầu hỗ trợ hoặc khiếu nại bên dưới để quản trị viên phản hồi.
                </p>
              ) : (
                messages.map((item) => {
                  const fromAdmin = item.senderRole === "admin";
                  return (
                    <div
                      key={item.id}
                      className={`flex flex-col ${fromAdmin ? "items-start" : "items-end"}`}
                    >
                      <span className="mb-1 px-1 text-[10px] font-medium text-muted">
                        {item.senderName}
                        {item.createdAt ? ` · ${relativeTime(item.createdAt) ?? item.createdAt}` : ""}
                      </span>
                      <div
                        className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                          fromAdmin
                            ? "border border-border bg-surface-hover text-fg"
                            : "bg-brand font-medium text-brand-fg"
                        }`}
                      >
                        <p className="whitespace-pre-wrap break-words">{item.message}</p>
                      </div>
                    </div>
                  );
                })
              )}

              {supportError && (
                <p role="alert" className="rounded-xl border border-red-500/35 bg-red-500/10 px-3 py-2 text-xs text-red-400">
                  {supportError}
                </p>
              )}
            </div>

            <form onSubmit={handleSend} className="border-t border-border p-4">
              <div className="flex items-end gap-2">
                <textarea
                  rows={2}
                  maxLength={800}
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  placeholder="Nhập nội dung cần hỗ trợ..."
                  disabled={sending}
                  className="min-h-[44px] flex-1 resize-none rounded-xl border border-border bg-canvas px-3 py-2 text-sm text-fg outline-none placeholder:text-muted focus:border-brand/60 disabled:opacity-50"
                />
                <button
                  type="submit"
                  disabled={sending || draft.trim().length === 0}
                  className="h-10 shrink-0 rounded-xl bg-brand px-4 text-xs font-bold text-brand-fg transition hover:brightness-110 disabled:opacity-40"
                >
                  {sending ? "Đang gửi..." : "Gửi"}
                </button>
              </div>
            </form>
          </aside>
        </div>
      )}
    </>
  );
}
