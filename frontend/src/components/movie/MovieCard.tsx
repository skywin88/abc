"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";

import { SaveButton } from "@/components/library/SaveButton";
import { MovieHoverPreview } from "@/components/movie/MovieHoverPreview";
import { Thumb } from "@/components/movie/Thumb";
import { PlayIcon } from "@/components/ui/icons";
import {
  badgeLabel,
  getBestMovieImage,
  getFallbackMovieImage,
  metaLine,
  relativeTime,
} from "@/lib/format";
import type { MovieSummary } from "@/lib/types";

export type MovieCardVariant = "landscape" | "portrait" | "featured-portrait";

interface MovieCardProps {
  movie: MovieSummary;
  /** Nguon dang xem, gan vao link de trang chi tiet doc dung nguon. */
  provider?: string;
  /** Uu tien tai anh cho vai card dau tien de cai thien LCP. */
  priority?: boolean;
  /** Dong phu thay cho dong thoi gian cap nhat, vi du "Dang xem tap 5". */
  footnote?: string;
  /** Nut phu hien o goc duoi the, vi du nut xoa khoi thu vien. */
  action?: ReactNode;
  /** Bien the khung hinh: ngang 16:9, doc 2:3, hoac doc noi bat co thu hang. */
  variant?: MovieCardVariant;
  /** Thu hang hien thi o goc duoi trai cho bien the featured-portrait. */
  rank?: number;
  /** Bat the xem truoc noi kieu Netflix khi re chuot tren desktop. */
  enablePreview?: boolean;
}

const HOVER_OPEN_DELAY_MS = 300;
const HOVER_CLOSE_GRACE_MS = 90;

const SIZES_BY_VARIANT: Record<MovieCardVariant, string> = {
  landscape: "(max-width: 640px) 100vw, (max-width: 1024px) 50vw, (max-width: 1536px) 33vw, 25vw",
  portrait: "(max-width: 640px) 45vw, (max-width: 1024px) 25vw, 185px",
  "featured-portrait": "(max-width: 640px) 55vw, (max-width: 1024px) 30vw, 240px",
};

/**
 * The phim OTT Dark Cinematic voi 3 bien the (landscape, portrait, featured-portrait)
 * va Portal xem truoc khi hover chuot tren desktop.
 */
export function MovieCard({
  movie,
  provider,
  priority = false,
  footnote,
  action,
  variant = "landscape",
  rank,
  enablePreview = true,
}: MovieCardProps) {
  const source = provider ?? movie.provider;
  const href =
    source && source !== "kkphim"
      ? `/phim/${movie.slug}?provider=${source}`
      : `/phim/${movie.slug}`;

  const isPortrait = variant === "portrait" || variant === "featured-portrait";
  const isFeatured = variant === "featured-portrait";
  const imageSrc = getBestMovieImage(movie, variant);
  const fallbackSrc = getFallbackMovieImage(movie, variant);

  const badge = badgeLabel(movie);
  const meta = metaLine(movie);
  const updated = footnote ?? relativeTime(movie.modifiedAt);

  const thumbRef = useRef<HTMLDivElement>(null);
  const openTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scrollHandlerRef = useRef<(() => void) | null>(null);

  const [previewState, setPreviewState] = useState<{
    open: boolean;
    anchorEl: HTMLElement | null;
  }>({ open: false, anchorEl: null });

  const clearTimers = useCallback(() => {
    if (openTimerRef.current) {
      clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const unbindScroll = useCallback(() => {
    if (scrollHandlerRef.current) {
      window.removeEventListener("scroll", scrollHandlerRef.current, true);
      scrollHandlerRef.current = null;
    }
  }, []);

  const closePreview = useCallback(() => {
    clearTimers();
    unbindScroll();
    setPreviewState((prev) => (prev.open ? { open: false, anchorEl: null } : prev));
  }, [clearTimers, unbindScroll]);

  const bindScroll = useCallback(() => {
    if (scrollHandlerRef.current) return;
    scrollHandlerRef.current = closePreview;
    window.addEventListener("scroll", closePreview, { capture: true, passive: true });
  }, [closePreview]);

  useEffect(() => {
    return () => {
      clearTimers();
      unbindScroll();
    };
  }, [clearTimers, unbindScroll]);

  const handleCardPointerEnter = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      if (!enablePreview) return;
      if (event.pointerType && event.pointerType !== "mouse") return;
      if (
        typeof window === "undefined" ||
        !window.matchMedia("(hover: hover) and (pointer: fine)").matches
      ) {
        return;
      }

      if (closeTimerRef.current) {
        clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }

      bindScroll();
      if (openTimerRef.current || previewState.open) return;

      openTimerRef.current = setTimeout(() => {
        openTimerRef.current = null;
        const anchor = thumbRef.current;
        if (!anchor) return;
        setPreviewState({ open: true, anchorEl: anchor });
      }, HOVER_OPEN_DELAY_MS);
    },
    [enablePreview, bindScroll, previewState.open],
  );

  const scheduleClose = useCallback(() => {
    if (openTimerRef.current) {
      clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
    }
    closeTimerRef.current = setTimeout(() => {
      closeTimerRef.current = null;
      unbindScroll();
      setPreviewState((prev) => (prev.open ? { open: false, anchorEl: null } : prev));
    }, HOVER_CLOSE_GRACE_MS);
  }, [unbindScroll]);

  const handlePreviewPointerEnter = useCallback(() => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    bindScroll();
  }, [bindScroll]);

  const frameClass = isFeatured
    ? "aspect-[2/3] border-brand/35 shadow-lg shadow-brand/10 group-hover:border-brand/75 group-hover:shadow-xl group-hover:shadow-brand/25"
    : isPortrait
      ? "aspect-[2/3] border-border group-hover:border-brand/45 group-hover:shadow-xl group-hover:shadow-black/50"
      : "aspect-video border-border group-hover:border-brand/45 group-hover:shadow-xl group-hover:shadow-black/50";

  return (
    <article
      className="group"
      onPointerEnter={handleCardPointerEnter}
      onPointerLeave={scheduleClose}
    >
      <div
        ref={thumbRef}
        className={`relative overflow-hidden rounded-xl border bg-surface transition duration-300 ${frameClass}`}
      >
        <Thumb
          src={imageSrc}
          fallbackSrc={fallbackSrc}
          alt={movie.name}
          priority={priority}
          objectPosition={isPortrait ? "top" : "center"}
          expectedAspect={isPortrait ? "portrait" : "landscape"}
          sizes={SIZES_BY_VARIANT[variant]}
          className="transition-transform duration-500 group-hover:scale-105"
        />

        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent opacity-75 transition-opacity duration-300 group-hover:opacity-95"
        />

        <Link href={href} tabIndex={-1} aria-hidden="true" className="absolute inset-0" />

        {/* Nut Play nho noi o giua khi hover */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-1/2 grid size-11 -translate-x-1/2 -translate-y-1/2 scale-90 place-items-center rounded-full bg-brand text-brand-fg opacity-0 shadow-lg transition duration-300 group-hover:scale-100 group-hover:opacity-100"
        >
          <PlayIcon width={20} height={20} />
        </span>

        {movie.quality && (
          <span className="pointer-events-none absolute left-2.5 top-2.5 rounded-md bg-brand px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-brand-fg shadow">
            {movie.quality}
          </span>
        )}

        <SaveButton movie={movie} className="absolute right-2.5 top-2.5" />

        {rank !== undefined && (
          <span
            aria-label={`Hạng ${rank}`}
            className="pointer-events-none absolute bottom-1.5 left-2.5 select-none font-serif text-4xl font-black leading-none tracking-tighter text-brand drop-shadow-[0_3px_10px_rgba(0,0,0,0.95)] sm:text-5xl"
          >
            {rank}
          </span>
        )}

        {badge && (
          <span className="pointer-events-none absolute bottom-2 right-2.5 rounded-md border border-white/15 bg-black/75 px-2 py-0.5 text-[11px] font-medium text-white backdrop-blur-sm">
            {badge}
          </span>
        )}
      </div>

      <div className="mt-2.5 flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="line-clamp-2-title text-sm font-semibold leading-5 text-fg transition-colors group-hover:text-brand">
            <Link href={href}>{movie.name}</Link>
          </h3>

          {movie.originName && (
            <p className="mt-0.5 truncate text-xs text-muted">{movie.originName}</p>
          )}

          <p className="mt-0.5 truncate text-[11px] text-muted/85">
            {meta}
            {meta && updated ? " • " : ""}
            {updated}
          </p>
        </div>

        {action && <div className="shrink-0">{action}</div>}
      </div>

      {enablePreview && (
        <MovieHoverPreview
          movie={movie}
          href={href}
          anchorEl={previewState.anchorEl}
          open={previewState.open}
          onPointerEnter={handlePreviewPointerEnter}
          onPointerLeave={scheduleClose}
          onClose={closePreview}
        />
      )}
    </article>
  );
}
