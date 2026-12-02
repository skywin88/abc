"use client";

import { useState, type FormEvent } from "react";

import { CloseIcon, ThinWatchTogetherIcon } from "@/components/ui/icons";
import { useProfile } from "@/lib/profile";
import { createWatchRoom, writeRoomSession, type RoomControlMode } from "@/lib/room";
import type { ProviderCode } from "@/lib/types";

interface CreateRoomModalProps {
  open: boolean;
  movieSlug: string;
  provider: ProviderCode;
  movieName: string;
  posterUrl: string | null;
  serverIndex: number;
  episodeIndex: number;
  episodeName: string | null;
  onClose: () => void;
  onCreated: (roomId: string) => void;
}

/**
 * Hop thoai tao phong xem chung cho bo phim dang chon: tuy chon dat mat khau
 * va phan quyen dieu khien phat / chon tap.
 */
export function CreateRoomModal({
  open,
  movieSlug,
  provider,
  movieName,
  posterUrl,
  serverIndex,
  episodeIndex,
  episodeName,
  onClose,
  onCreated,
}: CreateRoomModalProps) {
  const { profile, update: updateProfile } = useProfile();
  const [hostName, setHostName] = useState("");
  const [password, setPassword] = useState("");
  const [controlMode, setControlMode] = useState<RoomControlMode>("host_only");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const effectiveName = (hostName.trim() || profile.name || "Chủ phòng").slice(0, 40);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);

    try {
      const cleanCustomName = hostName.trim();
      if (cleanCustomName && cleanCustomName !== profile.name) {
        updateProfile({ name: cleanCustomName });
      }

      const result = await createWatchRoom({
        movieSlug,
        provider,
        movieName,
        posterUrl,
        serverIndex,
        episodeIndex,
        episodeName,
        controlMode,
        password: password.trim() || null,
        hostName: effectiveName,
        hostColor: profile.color,
      });

      writeRoomSession(result.room.roomId, {
        token: result.token,
        memberId: result.memberId,
        host: result.host,
        name: effectiveName,
      });

      onCreated(result.room.roomId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không tạo được phòng xem chung.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Tạo phòng xem chung"
      className="fixed inset-0 z-50 grid place-items-center p-4"
    >
      <button
        type="button"
        aria-label="Đóng"
        onClick={onClose}
        className="fixed inset-0 bg-black/75 backdrop-blur-sm"
      />
      <form
        onSubmit={handleSubmit}
        className="relative z-10 w-full max-w-md rounded-2xl border border-border bg-surface p-5 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="grid size-9 place-items-center rounded-xl bg-brand/15 text-brand">
              <ThinWatchTogetherIcon width={19} height={19} />
            </span>
            <div>
              <h2 className="text-base font-bold text-fg">Tạo phòng xem chung</h2>
              <p className="line-clamp-1 text-xs text-muted">
                {movieName}
                {episodeName ? ` — ${episodeName}` : ""}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="grid size-8 place-items-center rounded-full text-muted transition hover:bg-surface-hover hover:text-fg"
          >
            <CloseIcon width={17} height={17} />
          </button>
        </div>

        <div className="mt-4 space-y-3.5">
          <div>
            <label htmlFor="create-room-host" className="block text-xs font-semibold text-fg">
              Tên hiển thị của bạn
            </label>
            <input
              id="create-room-host"
              type="text"
              maxLength={40}
              value={hostName}
              onChange={(e) => setHostName(e.target.value)}
              placeholder={profile.name || "Chủ phòng"}
              className="mt-1.5 h-10 w-full rounded-xl border border-border bg-bg/70 px-3 text-sm text-fg outline-none transition focus:border-brand"
            />
          </div>

          <div>
            <label htmlFor="create-room-password" className="block text-xs font-semibold text-fg">
              Mật khẩu phòng <span className="font-normal text-muted">(để trống nếu công khai)</span>
            </label>
            <input
              id="create-room-password"
              type="password"
              maxLength={64}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Nhập mật khẩu bảo vệ phòng..."
              className="mt-1.5 h-10 w-full rounded-xl border border-border bg-bg/70 px-3 text-sm text-fg outline-none transition focus:border-brand"
            />
          </div>

          <div>
            <p className="text-xs font-semibold text-fg">Quyền điều khiển & chọn tập</p>
            <div className="mt-1.5 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setControlMode("host_only")}
                className={`rounded-xl border px-3 py-2 text-left text-xs transition ${
                  controlMode === "host_only"
                    ? "border-brand bg-brand/15 font-semibold text-brand"
                    : "border-border bg-chip text-fg hover:bg-chip-hover"
                }`}
              >
                Chỉ chủ phòng
                <span className="mt-0.5 block text-[11px] font-normal text-muted">
                  Khách chỉ xem & chat
                </span>
              </button>
              <button
                type="button"
                onClick={() => setControlMode("everyone")}
                className={`rounded-xl border px-3 py-2 text-left text-xs transition ${
                  controlMode === "everyone"
                    ? "border-brand bg-brand/15 font-semibold text-brand"
                    : "border-border bg-chip text-fg hover:bg-chip-hover"
                }`}
              >
                Mọi người
                <span className="mt-0.5 block text-[11px] font-normal text-muted">
                  Ai cũng tua/đổi tập được
                </span>
              </button>
            </div>
          </div>

          {error && (
            <p className="rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-400">
              {error}
            </p>
          )}
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-full border border-border bg-chip px-4 text-xs font-medium text-fg transition hover:bg-chip-hover"
          >
            Huỷ
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="h-9 rounded-full bg-brand px-5 text-xs font-bold text-brand-fg transition hover:opacity-90 disabled:opacity-60"
          >
            {submitting ? "Đang tạo phòng..." : "Tạo phòng ngay"}
          </button>
        </div>
      </form>
    </div>
  );
}
