"use client";

import Link from "next/link";
import { useEffect } from "react";
import { createPortal } from "react-dom";

import { SaveButton } from "@/components/library/SaveButton";
import { Thumb } from "@/components/movie/Thumb";
import { InfoIcon, PlayIcon } from "@/components/ui/icons";
import {
  badgeLabel,
  getBestMovieImage,
  getFallbackMovieImage,
  metaLine,
  ratingLabel,
  typeLabel,
} from "@/lib/format";
import type { MovieSummary } from "@/lib/types";

interface MovieHoverPreviewProps {
  movie: MovieSummary;
  href: string;
  anchorEl: HTMLElement | null;
  open: boolean;
  onPointerEnter: () => void;
  onPointerLeave: () => void;
  onClose: () => void;
}

const VIEWPORT_MARGIN = 16;
const MIN_PREVIEW_WIDTH = 280;
const MAX_PREVIEW_WIDTH = 340;
const EDGE_THRESHOLD = 48;

function computePreviewBox(anchorEl: HTMLElement) {
  const rect = anchorEl.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const width = Math.min(
    MAX_PREVIEW_WIDTH,
    Math.max(MIN_PREVIEW_WIDTH, Math.round(rect.width * 1.3)),
  );

  const centeredLeft = rect.left + rect.width / 2 - width / 2;
  let left: number;
  if (rect.left <= VIEWPORT_MARGIN + EDGE_THRESHOLD || centeredLeft < VIEWPORT_MARGIN) {
    left = rect.left;
  } else if (
    rect.right >= vw - VIEWPORT_MARGIN - EDGE_THRESHOLD ||
    centeredLeft + width > vw - VIEWPORT_MARGIN
  ) {
    left = rect.right - width;
  } else {
    left = centeredLeft;
  }

  left = Math.min(
    Math.max(VIEWPORT_MARGIN, left),
    Math.max(VIEWPORT_MARGIN, vw - width - VIEWPORT_MARGIN),
  );

  // Uoc luong chieu cao khung xem truoc de neo gon trong viewport ca voi card o sat mep tren/duoi.
  const estHeight = Math.round((width * 9) / 16) + 172;
  const centeredTop = rect.top + (rect.height - estHeight) / 2;
  const top = Math.min(
    Math.max(VIEWPORT_MARGIN, centeredTop),
    Math.max(VIEWPORT_MARGIN, vh - estHeight - VIEWPORT_MARGIN),
  );

  return { left, top, width };
}

/**
 * The xem truoc noi kieu Netflix: render qua Portal khi hover chuot tren desktop.
 * Tu do mep man hinh de khong bi cat o cac card ben trai/phai va giu lien mach khi re qua khe ho.
 */
export function MovieHoverPreview({
  movie,
  href,
  anchorEl,
  open,
  onPointerEnter,
  onPointerLeave,
  onClose,
}: MovieHoverPreviewProps) {
  useEffect(() => {
    if (!open) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  if (!open || !anchorEl || typeof document === "undefined") return null;
  if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return null;

  const box = computePreviewBox(anchorEl);
  const playHref = href.includes("?") ? `${href}&play=1` : `${href}?play=1`;
  const badge = badgeLabel(movie);
  const tmdb = ratingLabel("TMDB", movie.tmdb);
  const kind = typeLabel(movie.type);
  const categories = movie.categories
    .map((category) => category.name)
    .filter(Boolean)
    .slice(0, 3)
    .join(" • ");
  const subtitleParts = [
    movie.originName && movie.originName !== movie.name ? movie.originName : null,
    categories || kind || metaLine(movie) || null,
  ].filter(Boolean);

  return createPortal(
    <div
      role="dialog"
      aria-label={`Xem nhanh ${movie.name}`}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
      style={{
        left: `${box.left}px`,
        top: `${box.top}px`,
        width: `${box.width}px`,
      }}
      className="movie-preview-card fixed z-50 overflow-hidden rounded-2xl border border-border bg-surface text-fg shadow-2xl shadow-black/60"
    >
      <Link
        href={href}
        onClick={onClose}
        className="relative block aspect-video w-full overflow-hidden bg-surface-strong"
      >
        <Thumb
          src={getBestMovieImage(movie, "hover")}
          fallbackSrc={getFallbackMovieImage(movie, "hover")}
          expectedAspect="landscape"
          alt={movie.name}
          sizes="340px"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-transparent"
        />
        {tmdb && (
          <span className="pointer-events-none absolute right-2.5 top-2.5 rounded-md bg-black/70 px-2 py-0.5 text-[11px] font-bold text-amber-300 backdrop-blur-sm">
            ★ {tmdb.replace("TMDB ", "")}
          </span>
        )}
        <p className="pointer-events-none absolute inset-x-3 bottom-2.5 line-clamp-1 text-sm font-bold text-white drop-shadow">
          {movie.name}
        </p>
      </Link>

      <div className="space-y-2.5 p-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Link
              href={playHref}
              onClick={onClose}
              aria-label={`Phát ngay ${movie.name}`}
              title="Xem ngay"
              className="grid size-10 place-items-center rounded-full bg-white text-[#14161b] shadow-md ring-1 ring-black/10 transition hover:scale-105 hover:bg-brand hover:text-brand-fg"
            >
              <PlayIcon width={19} height={19} />
            </Link>

            <SaveButton
              movie={movie}
              variant="heart"
              className="!size-10 !border-border !bg-chip !text-fg hover:!border-brand/50 hover:!bg-chip-hover data-[saved=true]:!border-rose-500/50 data-[saved=true]:!bg-rose-500/15 data-[saved=true]:!text-rose-500"
            />
          </div>

          <Link
            href={href}
            onClick={onClose}
            aria-label={`Chi tiết ${movie.name}`}
            title="Chi tiết phim"
            className="grid size-10 place-items-center rounded-full border border-border bg-chip text-fg transition hover:border-brand/50 hover:bg-chip-hover"
          >
            <InfoIcon width={18} height={18} />
          </Link>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {movie.quality && (
            <span className="rounded-md bg-brand px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-brand-fg">
              {movie.quality}
            </span>
          )}
          {movie.year && (
            <span className="rounded-md border border-border bg-chip px-1.5 py-0.5 text-[11px] font-semibold text-fg">
              {movie.year}
            </span>
          )}
          {badge && (
            <span className="rounded-md border border-border bg-chip px-1.5 py-0.5 text-[11px] font-medium text-muted">
              {badge}
            </span>
          )}
          {movie.lang && <span className="text-[11px] text-muted">{movie.lang}</span>}
        </div>

        {subtitleParts.length > 0 && (
          <p className="line-clamp-2 text-xs leading-relaxed text-muted">
            {subtitleParts.join(" — ")}
          </p>
        )}
      </div>
    </div>,
    document.body,
  );
}
