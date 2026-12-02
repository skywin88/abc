"use client";

import { useEffect, useRef, useState } from "react";

import { Thumb } from "@/components/movie/Thumb";
import { CloseIcon, ThinSearchIcon } from "@/components/ui/icons";
import { getBestMovieImage, getFallbackMovieImage } from "@/lib/format";
import type { ProviderCode } from "@/lib/types";

export interface RoomSuggestMovie {
  slug: string;
  name: string;
  year: number | null;
  thumbUrl: string | null;
  posterUrl: string | null;
  provider: ProviderCode;
}

interface RoomMovieSearchModalProps {
  open: boolean;
  switchingKey?: string | null;
  onClose: () => void;
  onSelect: (movie: RoomSuggestMovie) => void;
}

/**
 * Hop thoai tim phim nhanh ngay trong phong xem chung, giu nguoi dung o lai
 * /xem-chung/[roomId] va khong de lo ten nguon ben thu ba.
 */
export function RoomMovieSearchModal({
  open,
  switchingKey = null,
  onClose,
  onSelect,
}: RoomMovieSearchModalProps) {
  const [keyword, setKeyword] = useState("");
  const [searching, setSearching] = useState(false);
  const [movies, setMovies] = useState<RoomSuggestMovie[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const focusTimer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 20);

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !switchingKey) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);

    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, switchingKey, onClose]);

  useEffect(() => {
    if (!open) return;
    const trimmed = keyword.trim();
    if (trimmed.length < 2) {
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(`/api/suggest?keyword=${encodeURIComponent(trimmed)}`, {
          signal: controller.signal,
        });
        const data = (await res.json()) as { movies?: RoomSuggestMovie[] };
        setMovies(Array.isArray(data.movies) ? data.movies : []);
      } catch {
        // Bo qua khi nguoi dung go tiep va huy request truoc.
      } finally {
        setSearching(false);
      }
    }, 220);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [open, keyword]);

  if (!open) return null;

  const trimmed = keyword.trim();
  const visibleMovies = trimmed.length < 2 ? [] : movies;
  const isBusy = Boolean(switchingKey);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Tìm phim mới cho phòng"
      className="fixed inset-0 z-50 grid place-items-center p-4"
    >
      <button
        type="button"
        aria-label="Đóng"
        disabled={isBusy}
        onClick={onClose}
        className="fixed inset-0 bg-black/75 backdrop-blur-sm"
      />

      <div className="relative z-10 w-full max-w-lg rounded-2xl border border-border bg-surface p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-fg">Tìm phim mới cho phòng</h2>
            <p className="mt-0.5 text-xs text-muted">
              Chọn một bộ phim để đổi phát đồng bộ cho tất cả thành viên.
            </p>
          </div>
          <button
            type="button"
            disabled={isBusy}
            onClick={onClose}
            aria-label="Đóng"
            className="grid size-8 place-items-center rounded-full text-muted transition hover:bg-surface-hover hover:text-fg disabled:opacity-50"
          >
            <CloseIcon width={17} height={17} />
          </button>
        </div>

        <div className="relative mt-4">
          <ThinSearchIcon
            width={17}
            height={17}
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted"
          />
          <input
            ref={inputRef}
            type="search"
            value={keyword}
            disabled={isBusy}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="Nhập tên phim muốn đổi sang..."
            className="h-11 w-full rounded-xl border border-border bg-bg/70 pl-10 pr-3 text-sm text-fg outline-none transition focus:border-brand disabled:opacity-60"
          />
        </div>

        <div className="mt-3 max-h-80 space-y-2 overflow-y-auto pr-0.5">
          {trimmed.length < 2 && (
            <p className="py-6 text-center text-xs text-muted">
              Nhập ít nhất 2 ký tự để tìm phim.
            </p>
          )}
          {trimmed.length >= 2 && searching && (
            <p className="py-6 text-center text-xs text-muted">Đang tìm phim...</p>
          )}
          {trimmed.length >= 2 && !searching && visibleMovies.length === 0 && (
            <p className="py-6 text-center text-xs text-muted">Không tìm thấy phim phù hợp.</p>
          )}
          {visibleMovies.map((movie) => {
            const itemKey = `${movie.provider}:${movie.slug}`;
            const isSwitching = switchingKey === itemKey;
            return (
              <button
                key={itemKey}
                type="button"
                disabled={isBusy}
                onClick={() => onSelect(movie)}
                className="flex w-full items-center gap-3 rounded-xl border border-border bg-chip/60 p-2.5 text-left transition hover:border-brand/50 hover:bg-chip-hover disabled:cursor-wait disabled:opacity-65"
              >
                <div className="relative aspect-[2/3] w-10 shrink-0 overflow-hidden rounded-lg bg-surface-hover">
                  <Thumb
                    src={getBestMovieImage(movie, "portrait")}
                    fallbackSrc={getFallbackMovieImage(movie, "portrait")}
                    alt={movie.name}
                    sizes="44px"
                    objectPosition="top"
                    expectedAspect="portrait"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-fg">{movie.name}</p>
                  <p className="text-xs text-muted">
                    {movie.year ? `Năm ${movie.year}` : "Mới cập nhật"}
                  </p>
                </div>
                <span className="shrink-0 rounded-full bg-brand/15 px-3 py-1 text-xs font-semibold text-brand">
                  {isSwitching ? "Đang đổi..." : "Chọn phim"}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
