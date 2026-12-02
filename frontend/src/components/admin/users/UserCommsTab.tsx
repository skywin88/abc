"use client";

import { useState, type FormEvent } from "react";

import { relativeTime } from "@/lib/format";

import { AdminApiError, replySupportTicket, sendAdminWarning } from "../shared/admin-api";
import type {
  DirectWarning,
  SupportTicketSummary,
  WarningSeverity,
} from "../shared/admin-types";

interface UserCommsTabProps {
  shortId: string;
  canCreate: boolean;
  warnings: DirectWarning[];
  tickets: SupportTicketSummary[];
  onReload: () => Promise<void>;
  onNotify: (kind: "ok" | "err", text: string) => void;
}

export function UserCommsTab({
  shortId,
  canCreate,
  warnings,
  tickets,
  onReload,
  onNotify,
}: UserCommsTabProps) {
  const [warnTitle, setWarnTitle] = useState("");
  const [warnSeverity, setWarnSeverity] = useState<WarningSeverity>("warning");
  const [warnMessage, setWarnMessage] = useState("");
  const [sendingWarn, setSendingWarn] = useState(false);

  const [replyText, setReplyText] = useState("");
  const [sendingReply, setSendingReply] = useState(false);

  const latestTicket = tickets[0] ?? null;

  async function handleSendWarn(event: FormEvent) {
    event.preventDefault();
    if (!canCreate || sendingWarn || !warnMessage.trim()) return;
    setSendingWarn(true);
    try {
      await sendAdminWarning(shortId, {
        title: warnTitle.trim() || undefined,
        message: warnMessage.trim(),
        severity: warnSeverity,
      });
      setWarnTitle("");
      setWarnMessage("");
      onNotify("ok", `Đã gửi cảnh báo trực tiếp tới ${shortId}.`);
      await onReload();
    } catch (err) {
      onNotify("err", err instanceof AdminApiError ? err.message : "Không gửi được cảnh báo.");
    } finally {
      setSendingWarn(false);
    }
  }

  async function handleSendSupport(status: "replied" | "closed") {
    if (!canCreate || sendingReply) return;
    const message =
      replyText.trim() || (status === "closed" ? "Đã đóng phiên hỗ trợ." : "");
    if (!message) return;
    setSendingReply(true);
    try {
      await replySupportTicket(shortId, {
        ticketId: latestTicket?.id,
        message,
        status,
      });
      setReplyText("");
      onNotify("ok", `Đã gửi tin nhắn hỗ trợ tới ${shortId}.`);
      await onReload();
    } catch (err) {
      onNotify("err", err instanceof AdminApiError ? err.message : "Không gửi được tin nhắn.");
    } finally {
      setSendingReply(false);
    }
  }

  return (
    <div className="space-y-6 text-xs">
      <section className="space-y-3 rounded-xl border border-border bg-canvas/60 p-4">
        <h4 className="font-bold text-fg">
          Hộp thoại hỗ trợ ({tickets.length})
        </h4>
        {latestTicket ? (
          <div className="max-h-52 space-y-2 overflow-y-auto pr-1">
            {latestTicket.messages.map((m) => (
              <div
                key={m.id}
                className={`rounded-xl px-3 py-2 ${
                  m.senderType === "admin"
                    ? "ml-6 bg-brand/20 text-fg"
                    : "mr-6 border border-border bg-surface text-fg"
                }`}
              >
                <p className="text-[10px] font-bold text-muted">
                  {m.senderName} · <span suppressHydrationWarning>{relativeTime(m.createdAt)}</span>
                </p>
                <p className="mt-0.5 whitespace-pre-wrap">{m.content}</p>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-muted">Người dùng chưa mở ticket nào; gửi tin bên dưới sẽ tạo hội thoại mới.</p>
        )}

        {canCreate && (
          <div className="space-y-2 pt-1">
            <textarea
              rows={2}
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              placeholder="Nhắn tin hỗ trợ nhanh cho người dùng này..."
              className="w-full rounded-xl border border-border bg-canvas px-3 py-2 text-xs text-fg outline-none focus:border-brand/60"
            />
            <div className="flex justify-end gap-2">
              {latestTicket && (
                <button
                  type="button"
                  disabled={sendingReply}
                  onClick={() => void handleSendSupport("closed")}
                  className="rounded-full border border-border bg-chip px-3 py-1.5 font-semibold text-fg"
                >
                  Đóng ticket
                </button>
              )}
              <button
                type="button"
                disabled={sendingReply || !replyText.trim()}
                onClick={() => void handleSendSupport("replied")}
                className="rounded-full bg-brand px-4 py-1.5 font-bold text-brand-fg disabled:opacity-45"
              >
                {sendingReply ? "Đang gửi…" : "Gửi tin nhắn"}
              </button>
            </div>
          </div>
        )}
      </section>

      {canCreate && (
        <form onSubmit={handleSendWarn} className="space-y-2.5 rounded-xl border border-border bg-canvas/60 p-4">
          <h4 className="font-bold text-fg">Gửi Cảnh báo Pop-up trực tiếp tới {shortId}</h4>
          <div className="grid gap-2 sm:grid-cols-2">
            <input
              value={warnTitle}
              onChange={(e) => setWarnTitle(e.target.value)}
              placeholder="Tiêu đề cảnh báo"
              maxLength={100}
              className="rounded-xl border border-border bg-canvas px-3 py-2 text-xs text-fg"
            />
            <select
              value={warnSeverity}
              onChange={(e) => setWarnSeverity(e.target.value as WarningSeverity)}
              className="rounded-xl border border-border bg-canvas px-3 py-2 text-xs text-fg"
            >
              <option value="info">Thông tin (info)</option>
              <option value="warning">Cảnh báo (warning)</option>
              <option value="critical">Khẩn cấp (critical)</option>
            </select>
          </div>
          <textarea
            required
            rows={2}
            maxLength={400}
            value={warnMessage}
            onChange={(e) => setWarnMessage(e.target.value)}
            placeholder="Nội dung cảnh báo hiển thị ngay trên màn hình người dùng..."
            className="w-full rounded-xl border border-border bg-canvas px-3 py-2 text-xs text-fg"
          />
          <button
            type="submit"
            disabled={sendingWarn || !warnMessage.trim()}
            className="rounded-full bg-brand px-4 py-2 font-bold text-brand-fg disabled:opacity-45"
          >
            {sendingWarn ? "Đang gửi…" : "Phát cảnh báo ngay"}
          </button>
        </form>
      )}

      <section className="space-y-2">
        <h4 className="font-bold text-fg">Lịch sử cảnh báo đã nhận ({warnings.length})</h4>
        {warnings.length === 0 ? (
          <p className="rounded-xl bg-canvas/60 p-3 text-muted">Chưa có cảnh báo nào.</p>
        ) : (
          <div className="space-y-1.5">
            {warnings.map((w) => (
              <div key={w.id} className="rounded-xl border border-border bg-canvas/60 px-3 py-2">
                <p className="font-semibold text-fg">
                  [{w.severity}] {w.title}
                  {w.targetShortId === "all" && (
                    <span className="ml-2 text-[10px] text-brand">(Toàn hệ thống)</span>
                  )}
                </p>
                <p className="mt-0.5 text-muted">{w.message}</p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
