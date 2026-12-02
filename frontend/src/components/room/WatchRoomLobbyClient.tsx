"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";

import { CreateRoomModal } from "@/components/room/CreateRoomModal";
import { ThinSearchIcon, ThinWatchTogetherIcon } from "@/components/ui/icons";
import { fetchWatchRoomInfo } from "@/lib/room";
import type { ProviderCode } from "@/lib/types";

interface SuggestMovieItem {
  slug: string;
  name: string;
  year: number | null;
  thumbUrl: string | null;
  posterUrl: string | null;
  provider: ProviderCode;
}

/**
 * Sanh chinh cua tinh nang Xem chung (/xem-chung):
 * 1) Nhap ma ID phong de tham gia nhanh
 * 2) Tim phim va tao phong moi kem mat khau tuy chon
 */
export function WatchRoomLobbyClient() {
  const router = useRouter();

  const [roomCode, setRoomCode] = useState("");
  const [checkingCode, setCheckingCode] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  const [keyword, setKeyword] = useState("");
  const [searching, setSearching] = useState(false);
  const [movies, setMovies] = useState<SuggestMovieItem[]>([]);
  const [selectedMovie, setSelectedMovie] = useState<SuggestMovieItem | null>(null);

  useEffect(() => {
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
        const data = (await res.json()) as { movies?: SuggestMovieItem[] };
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
  }, [keyword]);

  const visibleMovies = keyword.trim().length < 2 ? [] : movies;

  async function handleJoinByCode(event: FormEvent) {
    event.preventDefault();
    const clean = roomCode.trim().toUpperCase();
    if (!clean || checkingCode) return;
    setCheckingCode(true);
    setJoinError(null);

    try {
      await fetchWatchRoomInfo(clean);
      router.push(`/xem-chung/${encodeURIComponent(clean)}`);
    } catch (err) {
      setJoinError(err instanceof Error ? err.message : "Không tìm thấy mã phòng này.");
    } finally {
      setCheckingCode(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl px-5 pb-16 pt-6 sm:px-8 md:pt-8">
      <div className="flex items-center gap-3">
        <span className="grid size-11 place-items-center rounded-2xl bg-brand/15 text-brand">
          <ThinWatchTogetherIcon width={22} height={22} />
        </span>
        <div>
          <h1 className="text-2xl font-bold text-fg">Xem chung</h1>
          <p className="text-sm text-muted">
            Tạo phòng riêng có mật khẩu, chọn tập phim và xem đồng bộ cùng bạn bè.
          </p>
        </div>
      </div>

      <div className="mt-7 grid gap-6 md:grid-cols-2">
        {/* Vao phong bang ma ID */}
        <form
          onSubmit={handleJoinByCode}
          className="rounded-2xl border border-border bg-surface/75 p-5 backdrop-blur-md"
        >
          <h2 className="text-base font-bold text-fg">Tham gia bằng mã phòng</h2>
          <p className="mt-1 text-xs text-muted">
            Nhập mã ID phòng gồm 6 ký tự do chủ phòng chia sẻ.
          </p>

          <div className="mt-4 flex gap-2">
            <input
              type="text"
              maxLength={12}
              value={roomCode}
              onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
              placeholder="Nhập ID phòng vào đây"
              className="h-11 min-w-0 flex-1 rounded-xl border border-border bg-bg/70 px-3.5 text-sm font-semibold uppercase tracking-widest text-fg outline-none transition placeholder:font-normal placeholder:normal-case placeholder:tracking-normal focus:border-brand"
            />
            <button
              type="submit"
              disabled={!roomCode.trim() || checkingCode}
              className="h-11 shrink-0 rounded-xl bg-brand px-5 text-sm font-bold text-brand-fg transition hover:opacity-90 disabled:opacity-50"
            >
              {checkingCode ? "Đang tìm..." : "Vào phòng"}
            </button>
          </div>

          {joinError && (
            <p className="mt-3 rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-400">
              {joinError}
            </p>
          )}
        </form>

        {/* Tao phong moi bang cach tim phim */}
        <div className="rounded-2xl border border-border bg-surface/75 p-5 backdrop-blur-md">
          <h2 className="text-base font-bold text-fg">Tạo phòng xem chung mới</h2>
          <p className="mt-1 text-xs text-muted">
            Tìm nhanh một bộ phim để mở phòng, hoặc bấm nút Xem chung ngay trong trang phát phim.
          </p>

          <div className="relative mt-4">
            <ThinSearchIcon
              width={17}
              height={17}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted"
            />
            <input
              type="search"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="Nhập tên phim muốn xem chung..."
              className="h-11 w-full rounded-xl border border-border bg-bg/70 pl-10 pr-3 text-sm text-fg outline-none transition focus:border-brand"
            />
          </div>

          <div className="mt-3 max-h-72 space-y-2 overflow-y-auto">
            {searching && <p className="py-3 text-center text-xs text-muted">Đang tìm phim...</p>}
            {!searching && keyword.trim().length >= 2 && visibleMovies.length === 0 && (
              <p className="py-3 text-center text-xs text-muted">Không tìm thấy phim phù hợp.</p>
            )}
            {visibleMovies.map((movie) => (
              <button
                key={`${movie.provider}:${movie.slug}`}
                type="button"
                onClick={() => setSelectedMovie(movie)}
                className="flex w-full items-center gap-3 rounded-xl border border-border bg-chip/60 p-2.5 text-left transition hover:border-brand/50 hover:bg-chip-hover"
              >
                {(movie.thumbUrl || movie.posterUrl) && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={movie.thumbUrl ?? movie.posterUrl ?? ""}
                    alt={movie.name}
                    className="h-12 w-9 shrink-0 rounded-lg object-cover"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-fg">{movie.name}</p>
                  <p className="text-xs text-muted">
                    {movie.year ? `Năm ${movie.year}` : "Mới cập nhật"}
                  </p>
                </div>
                <span className="shrink-0 rounded-full bg-brand/15 px-3 py-1 text-xs font-semibold text-brand">
                  Mở phòng
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {selectedMovie && (
        <CreateRoomModal
          open={Boolean(selectedMovie)}
          movieSlug={selectedMovie.slug}
          provider={selectedMovie.provider}
          movieName={selectedMovie.name}
          posterUrl={selectedMovie.posterUrl ?? selectedMovie.thumbUrl}
          serverIndex={0}
          episodeIndex={0}
          episodeName={null}
          onClose={() => setSelectedMovie(null)}
          onCreated={(roomId) => {
            setSelectedMovie(null);
            router.push(`/xem-chung/${roomId}`);
          }}
        />
      )}
    </div>
  );
}
