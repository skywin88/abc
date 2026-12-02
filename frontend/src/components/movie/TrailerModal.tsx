"use client";

import Link from "next/link";
import { useEffect } from "react";

import { CloseIcon, PlayIcon } from "@/components/ui/icons";

interface TrailerModalProps {
  open: boolean;
  title: string;
  trailerUrl: string | null | undefined;
  detailHref?: string;
  onClose: () => void;
}

const YOUTUBE_ID_RE = /^[a-zA-Z0-9_-]{6,20}$/;

function safeHttpUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

/** Chuyen link YouTube thuong thanh link embed an toan de phat ngay trong hop thoai. */
function toEmbedUrl(raw: string | null | undefined): string | null {
  const safe = safeHttpUrl(raw);
  if (!safe) return null;
  try {
    const url = new URL(safe);
    const host = url.hostname.replace(/^www\./, "");
    let id: string | null = null;
    if (host === "youtube.com" || host === "m.youtube.com") {
      if (url.pathname.startsWith("/embed/")) {
        id = url.pathname.split("/")[2] ?? null;
      } else if (url.pathname.startsWith("/shorts/")) {
        id = url.pathname.split("/")[2] ?? null;
      } else {
        id = url.searchParams.get("v");
      }
    } else if (host === "youtu.be") {
      id = url.pathname.slice(1).split("/")[0] ?? null;
    }
    if (id && YOUTUBE_ID_RE.test(id)) {
      return `https://www.youtube.com/embed/${encodeURIComponent(id)}?autoplay=1&rel=0`;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Hop thoai phat trailer nen kinh mo, dung cho nut "Trailer" tren Hero Banner
 * va trang xem phim.
 */
export function TrailerModal({
  open,
  title,
  trailerUrl,
  detailHref,
  onClose,
}: TrailerModalProps) {
  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const embed = toEmbedUrl(trailerUrl);
  const safeExternalUrl = safeHttpUrl(trailerUrl);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Trailer: ${title}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
    >
      <button
        type="button"
        aria-label="Đóng trailer"
        onClick={onClose}
        className="fixed inset-0 cursor-default"
      />

      <div className="relative z-10 w-full max-w-4xl overflow-hidden rounded-2xl border border-white/15 bg-[#0c0e15]/95 shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-brand">
              Trailer chính thức
            </p>
            <h2 className="truncate text-base font-semibold text-white">{title}</h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="grid size-9 shrink-0 place-items-center rounded-full bg-white/10 text-white transition hover:bg-white/20"
          >
            <CloseIcon width={18} height={18} />
          </button>
        </div>

        <div className="relative aspect-video w-full bg-black">
          {embed ? (
            <iframe
              src={embed}
              title={`Trailer ${title}`}
              allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
              allowFullScreen
              className="size-full border-0"
            />
          ) : safeExternalUrl ? (
            <div className="flex size-full flex-col items-center justify-center gap-4 px-6 text-center">
              <p className="text-sm text-white/80">
                Trình phát trailer không hỗ trợ nhúng trực tiếp.
              </p>
              <a
                href={safeExternalUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-10 items-center gap-2 rounded-full bg-brand px-5 text-sm font-semibold text-brand-fg transition hover:opacity-90"
              >
                <PlayIcon width={18} height={18} />
                Mở trailer ở tab mới
              </a>
            </div>
          ) : (
            <div className="flex size-full flex-col items-center justify-center gap-4 px-6 text-center">
              <p className="text-sm text-white/75">
                Phim này hiện chưa có trailer.
              </p>
              {detailHref && (
                <Link
                  href={detailHref}
                  onClick={onClose}
                  className="inline-flex h-10 items-center gap-2 rounded-full bg-brand px-5 text-sm font-semibold text-brand-fg transition hover:opacity-90"
                >
                  <PlayIcon width={18} height={18} />
                  Xem phim ngay
                </Link>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
