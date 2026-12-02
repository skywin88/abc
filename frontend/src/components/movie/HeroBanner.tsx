"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

import { SaveButton } from "@/components/library/SaveButton";
import { Thumb } from "@/components/movie/Thumb";
import { TrailerModal } from "@/components/movie/TrailerModal";
import { InfoIcon, PlayIcon } from "@/components/ui/icons";
import { stripHtml, thumbOf } from "@/lib/format";
import type { MovieSummary } from "@/lib/types";
import { useDragScroll } from "@/lib/useDragScroll";

export interface HeroSlide extends MovieSummary {
  content?: string | null;
  trailerUrl?: string | null;
}

const AUTO_ADVANCE_MS = 7000;
const SWIPE_THRESHOLD_PX = 36;

function movieHref(movie: HeroSlide): string {
  return movie.provider && movie.provider !== "kkphim"
    ? `/phim/${movie.slug}?provider=${movie.provider}`
    : `/phim/${movie.slug}`;
}

function scoreOf(movie: HeroSlide): string | null {
  const tmdb = movie.tmdb?.voteAverage;
  if (tmdb && tmdb > 0) return tmdb.toFixed(1);
  const imdb = movie.imdb?.voteAverage;
  if (imdb && imdb > 0) return imdb.toFixed(1);
  return null;
}

/**
 * Hero Banner toan man hinh 100vh (Seamless Theme Fade + Drag-Swipe):
 * - Giu vung trung tam & goc tren phai cua anh nen sang trong, khong phu toi toan khung.
 * - Gradient cuc bo o canh day & goc duoi trai dung var(--canvas) de hoa muot ca Dark lan Light Mode.
 * - Ho tro keo chuot / vuot ngang qua lai giua cac slide.
 */
export function HeroBanner({ slides }: { slides: HeroSlide[] }) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [trailerOpen, setTrailerOpen] = useState(false);
  const [dragOffset, setDragOffset] = useState(0);

  const dragRef = useRef<{ active: boolean; pointerId: number | null; startX: number }>({
    active: false,
    pointerId: null,
    startX: 0,
  });
  const thumbStripRef = useRef<HTMLDivElement>(null);
  const { isDragging: isThumbDragging, dragHandlers: thumbDragHandlers } =
    useDragScroll(thumbStripRef);

  const count = slides.length;
  const safeIndex = count > 0 ? activeIndex % count : 0;
  const current = slides[safeIndex];

  const selectSlide = useCallback((index: number) => {
    setActiveIndex(index);
  }, []);

  const stepSlide = useCallback(
    (delta: number) => {
      if (count <= 1) return;
      setActiveIndex((prev) => (prev + delta + count) % count);
    },
    [count],
  );

  const closeTrailer = useCallback(() => setTrailerOpen(false), []);

  useEffect(() => {
    if (count <= 1 || paused || trailerOpen || dragOffset !== 0) return;
    if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }

    const timer = setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % count);
    }, AUTO_ADVANCE_MS);

    return () => clearInterval(timer);
  }, [count, paused, trailerOpen, dragOffset]);

  function onPointerDown(event: ReactPointerEvent<HTMLElement>) {
    if (count <= 1) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest("a, button, input, select, textarea")) return;

    dragRef.current = { active: true, pointerId: event.pointerId, startX: event.clientX };
    event.currentTarget.setPointerCapture(event.pointerId);
    setPaused(true);
  }

  function onPointerMove(event: ReactPointerEvent<HTMLElement>) {
    if (!dragRef.current.active || dragRef.current.pointerId !== event.pointerId) return;
    const delta = event.clientX - dragRef.current.startX;
    setDragOffset(Math.max(-160, Math.min(160, delta)));
  }

  function finishDrag(event: ReactPointerEvent<HTMLElement>) {
    if (!dragRef.current.active || dragRef.current.pointerId !== event.pointerId) return;
    const delta = event.clientX - dragRef.current.startX;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    dragRef.current = { active: false, pointerId: null, startX: 0 };
    setDragOffset(0);
    setPaused(false);

    if (delta <= -SWIPE_THRESHOLD_PX) {
      stepSlide(1);
    } else if (delta >= SWIPE_THRESHOLD_PX) {
      stepSlide(-1);
    }
  }

  if (!current) return null;

  const href = movieHref(current);
  const score = scoreOf(current);
  const description = stripHtml(current.content);

  return (
    <>
      <section
        aria-label="Phim nổi bật"
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => {
          if (!dragRef.current.active) setPaused(false);
        }}
        onFocusCapture={() => setPaused(true)}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
            setPaused(false);
          }
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        onDragStart={(event) => event.preventDefault()}
        className={`relative h-[100svh] min-h-[580px] max-h-[960px] w-full select-none overflow-hidden bg-canvas touch-pan-y ${
          count > 1 ? (dragOffset !== 0 ? "cursor-grabbing" : "cursor-grab") : ""
        }`}
      >
        {/* Lop anh nen crossfade, giu nguyen do sang goc */}
        {slides.map((slide, index) => {
          const isCurrent = index === safeIndex;
          return (
            <div
              key={`${slide.provider}-${slide.slug}`}
              aria-hidden={!isCurrent}
              style={
                isCurrent && dragOffset !== 0
                  ? { transform: `translate3d(${dragOffset * 0.28}px, 0, 0) scale(1.02)` }
                  : undefined
              }
              className={`absolute inset-0 ${
                dragOffset !== 0 ? "transition-none" : "transition-all duration-700"
              } ${isCurrent ? "opacity-100" : "pointer-events-none opacity-0"}`}
            >
              <Thumb
                src={thumbOf(slide)}
                alt={slide.name}
                priority={index === 0}
                sizes="100vw"
                className="pointer-events-none scale-[1.02] object-cover"
              />
            </div>
          );
        })}

        {/* Lop phu cuc bo: hoa canh day vao var(--canvas) va tao nen doc chu nhe o goc duoi-trai */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "linear-gradient(to top, var(--canvas) 0%, color-mix(in srgb, var(--canvas) 78%, transparent) 15%, color-mix(in srgb, var(--canvas) 20%, transparent) 34%, transparent 54%)",
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 w-full md:w-[62%]"
          style={{
            background:
              "radial-gradient(ellipse 92% 76% at 8% 84%, color-mix(in srgb, var(--canvas) 86%, transparent) 0%, color-mix(in srgb, var(--canvas) 48%, transparent) 44%, transparent 78%)",
          }}
        />

        {/* Goc tren phai: nut pill kinh mo "Trailer" luon tuong phan tot tren moi anh */}
        <div className="absolute right-4 top-4 z-20 md:right-10 md:top-8">
          <button
            type="button"
            onClick={() => setTrailerOpen(true)}
            className="inline-flex h-10 items-center gap-2 rounded-full border border-white/25 bg-[#14161b]/55 px-4 text-xs font-semibold uppercase tracking-wider text-white backdrop-blur-md transition hover:border-brand/70 hover:bg-[#14161b]/80"
          >
            <PlayIcon width={15} height={15} className="text-brand" />
            Trailer
          </button>
        </div>

        {/* Noi dung goc duoi trai + dai thumbnail goc duoi phai */}
        <div className="relative z-10 flex h-full flex-col justify-end px-5 pb-10 pt-24 sm:px-8 md:px-12 md:pb-12 lg:px-16">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            {/* Goc duoi trai: thong tin phim dong bo theo theme */}
            <div className="max-w-2xl">
              <div className="mb-3 flex flex-wrap items-center gap-2">
                {score && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-brand px-2.5 py-0.5 text-xs font-bold text-brand-fg shadow">
                    ★ {score}
                  </span>
                )}
                {current.year && (
                  <span className="rounded-full border border-border bg-surface/80 px-2.5 py-0.5 text-xs font-medium text-fg backdrop-blur-sm">
                    {current.year}
                  </span>
                )}
                {current.quality && (
                  <span className="rounded-full border border-border bg-surface/80 px-2.5 py-0.5 text-xs font-medium text-fg backdrop-blur-sm">
                    {current.quality}
                  </span>
                )}
                {current.lang && (
                  <span className="rounded-full border border-border bg-surface/80 px-2.5 py-0.5 text-xs font-medium text-fg/90 backdrop-blur-sm">
                    {current.lang}
                  </span>
                )}
                {current.episodeCurrent && (
                  <span className="rounded-full border border-brand/40 bg-brand/15 px-2.5 py-0.5 text-xs font-semibold text-brand backdrop-blur-sm">
                    {current.episodeCurrent}
                  </span>
                )}
              </div>

              <h1 className="text-3xl font-extrabold leading-tight tracking-tight text-fg [text-shadow:0_2px_18px_color-mix(in_srgb,var(--canvas)_85%,transparent)] sm:text-5xl lg:text-[52px]">
                {current.name}
              </h1>

              {current.originName && current.originName !== current.name && (
                <p className="mt-1.5 text-sm font-semibold text-brand sm:text-base">
                  {current.originName}
                </p>
              )}

              {current.categories.length > 0 && (
                <ul className="mt-3 flex flex-wrap gap-1.5">
                  {current.categories.slice(0, 4).map((category) => (
                    <li key={category.slug}>
                      <Link
                        href={`/the-loai/${category.slug}`}
                        className="inline-block rounded-md border border-border bg-surface/75 px-2.5 py-1 text-[11px] font-medium text-fg/90 backdrop-blur-sm transition hover:border-brand/60 hover:text-brand"
                      >
                        {category.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}

              {description && (
                <p className="line-clamp-3-desc mt-3 max-w-xl text-sm leading-relaxed text-fg/85 [text-shadow:0_1px_12px_color-mix(in_srgb,var(--canvas)_80%,transparent)]">
                  {description}
                </p>
              )}

              {/* Cum nut hanh dong: Play tron noi bat + Yeu thich + Chi tiet */}
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <Link
                  href={href.includes("?") ? `${href}&play=1` : `${href}?play=1`}
                  aria-label={`Xem ngay ${current.name}`}
                  className="grid size-14 place-items-center rounded-full bg-brand text-brand-fg shadow-xl shadow-brand/30 transition hover:scale-105 hover:brightness-110"
                >
                  <PlayIcon width={26} height={26} />
                </Link>

                <SaveButton movie={current} variant="heart" />

                <Link
                  href={href}
                  className="inline-flex h-12 items-center gap-2 rounded-full border border-border bg-surface/80 px-5 text-sm font-semibold text-fg backdrop-blur-md transition hover:border-brand/50 hover:bg-surface-hover"
                >
                  <InfoIcon width={18} height={18} />
                  Chi tiết
                </Link>
              </div>
            </div>

            {/* Goc duoi phai: dai thumbnail gon nhu anh mau, ho tro keo chuot ngang */}
            {count > 1 && (
              <div
                ref={thumbStripRef}
                onPointerDown={(event) => {
                  const el = thumbStripRef.current;
                  if (el && el.scrollWidth > el.clientWidth + 2) {
                    event.stopPropagation();
                  }
                  thumbDragHandlers.onPointerDown(event);
                }}
                onClickCapture={thumbDragHandlers.onClickCapture}
                onDragStart={thumbDragHandlers.onDragStart}
                className={`no-scrollbar flex max-w-full items-center gap-1.5 overflow-x-auto px-0.5 py-1 sm:gap-2 lg:max-w-[580px] ${
                  isThumbDragging ? "cursor-grabbing" : "cursor-grab"
                }`}
              >
                {slides.map((slide, index) => {
                  const active = index === safeIndex;
                  return (
                    <button
                      key={`thumb-${slide.provider}-${slide.slug}`}
                      type="button"
                      onClick={() => selectSlide(index)}
                      aria-label={`Chọn phim ${slide.name}`}
                      aria-current={active ? "true" : undefined}
                      className={`group relative aspect-video w-[54px] shrink-0 overflow-hidden rounded-lg transition duration-300 sm:w-[62px] ${
                        active
                          ? "opacity-100 ring-2 ring-fg/90 shadow-lg shadow-black/45"
                          : "opacity-65 ring-1 ring-border hover:opacity-95"
                      }`}
                    >
                      <Thumb src={thumbOf(slide)} alt={slide.name} sizes="72px" />
                      {active && (
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-x-0 bottom-0 h-[2.5px] bg-fg/95"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </section>

      <TrailerModal
        open={trailerOpen}
        title={current.name}
        trailerUrl={current.trailerUrl}
        detailHref={href}
        onClose={closeTrailer}
      />
    </>
  );
}
