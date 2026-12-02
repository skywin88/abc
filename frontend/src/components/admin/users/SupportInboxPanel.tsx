"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";

import { relativeTime } from "@/lib/format";

import {
  AdminApiError,
  listSupportTickets,
  replySupportTicket,
  sendAdminWarning,
} from "../shared/admin-api";
import {
  hasAdminPerm,
  type AdminAuthUser,
  type SupportTicketSummary,
  type WarningSeverity,
} from "../shared/admin-types";
import { SupportChatIcon } from "../shared/AdminIcons";

interface SupportInboxPanelProps {
  user: AdminAuthUser;
  round: number;
  onNotify: (kind: "ok" | "err", text: string) => void;
  onRefresh: () => void;
  onOpenUserDrawer: (shortId: string) => void;
}

export function SupportInboxPanel({
  user,
  round,
  onNotify,
  onRefresh,
  onOpenUserDrawer,
}: SupportInboxPanelProps) {
  const [tickets, setTickets] = useState<SupportTicketSummary[] | null>(null);
  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [sendingReply, setSendingReply] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [warnTargetMode, setWarnTargetMode] = useState<"all" | "single">("all");
  const [warnShortId, setWarnShortId] = useState("");
  const [warnTitle, setWarnTitle] = useState("");
  const [warnSeverity, setWarnSeverity] = useState<WarningSeverity>("warning");
  const [warnMessage, setWarnMessage] = useState("");
  const [sendingWarn, setSendingWarn] = useState(false);

  const canCreate = hasAdminPerm(user, "users", "create");

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const items = await listSupportTickets({ status: statusFilter, q: search });
        if (cancelled) return;
        setTickets(items);
        setError(null);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Không tải được hộp thư hỗ trợ.");
        }
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [round, search, statusFilter]);

  const activeTicket = useMemo(() => {
    if (!tickets || tickets.length === 0) return null;
    return tickets.find((t) => t.id === selectedId) ?? tickets[0];
  }, [selectedId, tickets]);

  const sendReply = useCallback(
    async (status: "replied" | "closed") => {
      if (!activeTicket || !canCreate || sendingReply) return;
      const content =
        replyText.trim() || (status === "closed" ? "Đã xử lý xong và đóng phiên hỗ trợ." : "");
      if (!content) {
        onNotify("err", "Vui lòng nhập nội dung phản hồi.");
        return;
      }

      setSendingReply(true);
      try {
        const updated = await replySupportTicket(activeTicket.shortId, {
          ticketId: activeTicket.id,
          message: content,
          status,
        });
        setTickets((prev) =>
          (prev ?? []).map((item) => (item.id === updated.id ? updated : item)),
        );
        setReplyText("");
        onNotify(
          "ok",
          status === "closed"
            ? `Đã phản hồi & đóng ticket của ${updated.shortId}.`
            : `Đã gửi phản hồi tới ${updated.shortId}.`,
        );
        onRefresh();
      } catch (err) {
        onNotify("err", err instanceof AdminApiError ? err.message : "Không gửi được phản hồi.");
      } finally {
        setSendingReply(false);
      }
    },
    [activeTicket, canCreate, onNotify, onRefresh, replyText, sendingReply],
  );

  const handleSendWarning = useCallback(
    async (event: FormEvent) => {
      event.preventDefault();
      if (!canCreate || sendingWarn) return;
      const target = warnTargetMode === "all" ? "all" : warnShortId.trim().toUpperCase();
      if (warnTargetMode === "single" && !target) {
        onNotify("err", "Vui lòng nhập mã ShortID người nhận (vd: USR-000001).");
        return;
      }
      if (!warnMessage.trim()) {
        onNotify("err", "Vui lòng nhập nội dung cảnh báo.");
        return;
      }

      setSendingWarn(true);
      try {
        const res = await sendAdminWarning(target, {
          title: warnTitle.trim() || undefined,
          message: warnMessage.trim(),
          severity: warnSeverity,
        });
        setWarnTitle("");
        setWarnMessage("");
        onNotify(
          "ok",
          res.targetShortId === "all"
            ? "Đã phát cảnh báo pop-up toàn hệ thống."
            : `Đã gửi cảnh báo pop-up tới ${res.targetShortId}.`,
        );
        onRefresh();
      } catch (err) {
        onNotify("err", err instanceof AdminApiError ? err.message : "Không gửi được cảnh báo.");
      } finally {
        setSendingWarn(false);
      }
    },
    [canCreate, onNotify, onRefresh, sendingWarn, warnMessage, warnSeverity, warnShortId, warnTargetMode, warnTitle],
  );

  return (
    <div className="space-y-6">
      <div className="grid gap-5 xl:grid-cols-[360px_1fr]">
        <section className="flex flex-col rounded-2xl border border-border bg-surface/80 p-4">
          <div className="space-y-2.5">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm USR-XXXXXX, tên hoặc tiêu đề..."
              className="w-full rounded-xl border border-border bg-canvas px-3 py-2 text-xs text-fg outline-none focus:border-brand/60"
            />
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ["all", "Tất cả"],
                  ["open", "Mới mở"],
                  ["replied", "Đã trả lời"],
                  ["closed", "Đã đóng"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setStatusFilter(id)}
                  className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                    statusFilter === id
                      ? "bg-brand text-brand-fg"
                      : "bg-chip text-muted hover:text-fg"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-3 max-h-[420px] flex-1 space-y-1.5 overflow-y-auto pr-1">
            {error ? (
              <p className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-300">
                {error}
              </p>
            ) : !tickets ? (
              <div className="skeleton h-32 rounded-xl" />
            ) : tickets.length === 0 ? (
              <p className="p-4 text-center text-xs text-muted">Không có phiên hỗ trợ nào.</p>
            ) : (
              tickets.map((t) => {
                const selected = activeTicket?.id === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSelectedId(t.id)}
                    className={`w-full rounded-xl border p-3 text-left transition ${
                      selected
                        ? "border-brand/60 bg-brand/12"
                        : "border-border bg-canvas/50 hover:bg-surface-hover"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-bold text-brand">{t.shortId}</span>
                      <div className="flex items-center gap-1.5">
                        {t.unreadByAdmin && (
                          <span className="size-2 rounded-full bg-red-500" title="Chưa đọc" />
                        )}
                        <span className="rounded-full bg-chip px-2 py-0.5 text-[10px] font-semibold text-muted">
                          {t.status === "open"
                            ? "Đang mở"
                            : t.status === "replied"
                              ? "Đã trả lời"
                              : "Đã đóng"}
                        </span>
                      </div>
                    </div>
                    <p className="mt-1 truncate text-xs font-semibold text-fg">{t.subject}</p>
                    <p className="mt-0.5 truncate text-[11px] text-muted">
                      {t.userName} · <span suppressHydrationWarning>{relativeTime(t.updatedAt)}</span>
                    </p>
                  </button>
                );
              })
            )}
          </div>
        </section>

        <section className="flex min-h-[420px] flex-col rounded-2xl border border-border bg-surface/80 p-5">
          {!activeTicket ? (
            <div className="grid flex-1 place-items-center text-center text-xs text-muted">
              <div>
                <SupportChatIcon width={28} height={28} className="mx-auto mb-2 opacity-60" />
                Chọn một yêu cầu hỗ trợ bên trái để xem hội thoại và phản hồi.
              </div>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
                <div>
                  <h3 className="text-sm font-bold text-fg">{activeTicket.subject}</h3>
                  <p className="text-xs text-muted">
                    {activeTicket.userName} ({activeTicket.userEmail || activeTicket.shortId})
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenUserDrawer(activeTicket.shortId)}
                  className="rounded-full border border-border bg-canvas px-3 py-1.5 text-xs font-semibold text-fg hover:border-brand/50"
                >
                  Mở hồ sơ {activeTicket.shortId}
                </button>
              </div>

              <div className="my-4 max-h-[300px] flex-1 space-y-2.5 overflow-y-auto pr-1">
                {activeTicket.messages.map((msg) => {
                  const isAdmin = msg.senderType === "admin";
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isAdmin ? "items-end" : "items-start"}`}
                    >
                      <div
                        className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                          isAdmin
                            ? "bg-brand text-brand-fg"
                            : "border border-border bg-canvas text-fg"
                        }`}
                      >
                        <p className="mb-1 text-[10px] font-bold opacity-75">
                          {msg.senderName} ·{" "}
                          <span suppressHydrationWarning>{relativeTime(msg.createdAt)}</span>
                        </p>
                        <p className="whitespace-pre-wrap">{msg.content}</p>
                      </div>
                    </div>
                  );
                })}
              </div>

              {canCreate && (
                <div className="space-y-2 border-t border-border pt-3">
                  <textarea
                    rows={2}
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Nhập tin nhắn phản hồi trực tiếp tới người xem..."
                    className="w-full rounded-xl border border-border bg-canvas px-3 py-2 text-xs text-fg outline-none focus:border-brand/60"
                  />
                  <div className="flex flex-wrap justify-end gap-2">
                    <button
                      type="button"
                      disabled={sendingReply}
                      onClick={() => void sendReply("closed")}
                      className="rounded-full border border-border bg-chip px-3.5 py-1.5 text-xs font-semibold text-fg hover:bg-chip-hover disabled:opacity-45"
                    >
                      Gửi & Đóng ticket
                    </button>
                    <button
                      type="button"
                      disabled={sendingReply || !replyText.trim()}
                      onClick={() => void sendReply("replied")}
                      className="rounded-full bg-brand px-4 py-1.5 text-xs font-bold text-brand-fg hover:brightness-110 disabled:opacity-45"
                    >
                      {sendingReply ? "Đang gửi…" : "Gửi phản hồi"}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      </div>

      {canCreate && (
        <form
          onSubmit={handleSendWarning}
          className="grid gap-4 rounded-2xl border border-border bg-surface/80 p-5 md:grid-cols-3"
        >
          <div className="md:col-span-3">
            <h3 className="text-sm font-bold text-fg">
              Phát Cảnh báo Pop-up (Đích danh USR-XXXXXX hoặc Toàn hệ thống)
            </h3>
            <p className="mt-0.5 text-xs text-muted">
              Hiển thị trực tiếp qua nhịp đồng bộ Pulse trên trình duyệt người xem cho tới khi người dùng xác nhận đã đọc.
            </p>
          </div>

          <label className="block">
            <span className="text-xs font-medium text-muted">Đối tượng nhận</span>
            <select
              value={warnTargetMode}
              onChange={(e) => setWarnTargetMode(e.target.value === "single" ? "single" : "all")}
              className="mt-1 w-full rounded-xl border border-border bg-canvas px-3 py-2 text-xs text-fg"
            >
              <option value="all">Toàn bộ người xem (all)</option>
              <option value="single">Đích danh ShortID (USR-XXXXXX)</option>
            </select>
          </label>

          {warnTargetMode === "single" ? (
            <label className="block">
              <span className="text-xs font-medium text-muted">Mã ShortID người dùng</span>
              <input
                required
                value={warnShortId}
                onChange={(e) => setWarnShortId(e.target.value)}
                placeholder="USR-000001"
                className="mt-1 w-full rounded-xl border border-border bg-canvas px-3 py-2 font-mono text-xs text-fg"
              />
            </label>
          ) : (
            <label className="block">
              <span className="text-xs font-medium text-muted">Tiêu đề cảnh báo</span>
              <input
                value={warnTitle}
                onChange={(e) => setWarnTitle(e.target.value)}
                placeholder="Thông báo từ quản trị viên"
                maxLength={100}
                className="mt-1 w-full rounded-xl border border-border bg-canvas px-3 py-2 text-xs text-fg"
              />
            </label>
          )}

          <label className="block">
            <span className="text-xs font-medium text-muted">Mức độ hiển thị</span>
            <select
              value={warnSeverity}
              onChange={(e) => setWarnSeverity(e.target.value as WarningSeverity)}
              className="mt-1 w-full rounded-xl border border-border bg-canvas px-3 py-2 text-xs text-fg"
            >
              <option value="info">Thông tin (info)</option>
              <option value="warning">Cảnh báo (warning)</option>
              <option value="critical">Khẩn cấp (critical)</option>
            </select>
          </label>

          {warnTargetMode === "single" && (
            <label className="block md:col-span-3">
              <span className="text-xs font-medium text-muted">Tiêu đề cảnh báo</span>
              <input
                value={warnTitle}
                onChange={(e) => setWarnTitle(e.target.value)}
                placeholder="Nhắc nhở từ quản trị viên"
                maxLength={100}
                className="mt-1 w-full rounded-xl border border-border bg-canvas px-3 py-2 text-xs text-fg"
              />
            </label>
          )}

          <label className="block md:col-span-3">
            <span className="text-xs font-medium text-muted">Nội dung cảnh báo</span>
            <textarea
              required
              rows={2}
              maxLength={400}
              value={warnMessage}
              onChange={(e) => setWarnMessage(e.target.value)}
              placeholder="Nhập nội dung pop-up gửi tới người xem..."
              className="mt-1 w-full rounded-xl border border-border bg-canvas px-3 py-2 text-xs text-fg"
            />
          </label>

          <div className="md:col-span-3">
            <button
              type="submit"
              disabled={sendingWarn || !warnMessage.trim()}
              className="rounded-full bg-brand px-5 py-2 text-xs font-bold text-brand-fg hover:brightness-110 disabled:opacity-45"
            >
              {sendingWarn ? "Đang phát cảnh báo…" : "Gửi cảnh báo Pop-up ngay"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
