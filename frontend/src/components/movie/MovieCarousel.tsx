/* Lucian UX/UI Prompt #339 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#339 */
"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import { MovieCard, type MovieCardVariant } from "@/components/movie/MovieCard";
import { ChevronLeftIcon, ChevronRightIcon } from "@/components/ui/icons";
import type { MovieSummary } from "@/lib/types";
import { useDragScroll } from "@/lib/useDragScroll";

interface MovieCarouselProps {
  title: string;
  href?: string;
  movies: MovieSummary[];
  provider?: string;
  variant?: MovieCardVariant;
  numbered?: boolean;
}

const ITEM_WIDTH_BY_VARIANT: Record<MovieCardVariant, string> = {
  landscape: "w-[230px] shrink-0 snap-start sm:w-[265px] lg:w-[290px]",
  portrait:
    "w-[138px] shrink-0 snap-start sm:w-[156px] md:w-[168px] lg:w-[174px] xl:w-[170px] 2xl:w-[182px]",
  "featured-portrait": "w-[184px] shrink-0 snap-start sm:w-[210px] lg:w-[238px]",
};

/**
 * Hang phim truot ngang phong cach OTT: co nut mui ten kinh mo hai ben,
 * ho tro cuon ngang muot va snap tung card theo 3 bien the anh.
 */
export function MovieCarousel({
  title,
  href,
  movies,
  provider,
  variant = "landscape",
  numbered = false,
}: MovieCarouselProps) {
  const trackRef = useRef<HTMLUListElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });
  const { isDragging, dragHandlers } = useDragScroll(trackRef);

  const measure = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    setEdges({ left: el.scrollLeft > 4, right: el.scrollLeft < max - 4 });
  }, []);

  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    el.addEventListener("scroll", measure, { passive: true });
    return () => {
      observer.disconnect();
      el.removeEventListener("scroll", measure);
    };
  }, [measure, movies.length]);

  const scroll = useCallback((direction: 1 | -1) => {
    const el = trackRef.current;
    if (!el) return;
    el.scrollBy({ left: direction * el.clientWidth * 0.78, behavior: "smooth" });
  }, []);

  if (movies.length === 0) return null;

  return (
    <section className="relative">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span aria-hidden="true" className="h-5 w-1 rounded-full bg-brand" />
          <h2 className="text-lg font-bold tracking-tight text-fg sm:text-xl">{title}</h2>
        </div>

        <div className="flex items-center gap-2">
          <div className="hidden items-center gap-1.5 sm:flex">
            <button
              type="button"
              onClick={() => scroll(-1)}
              disabled={!edges.left}
              aria-label={`Cuộn ${title} sang trái`}
              className="grid size-8 place-items-center rounded-full border border-border bg-surface/80 text-fg backdrop-blur-sm transition hover:border-brand/50 hover:bg-surface-hover disabled:opacity-30"
            >
              <ChevronLeftIcon width={18} height={18} />
            </button>
            <button
              type="button"
              onClick={() => scroll(1)}
              disabled={!edges.right}
              aria-label={`Cuộn ${title} sang phải`}
              className="grid size-8 place-items-center rounded-full border border-border bg-surface/80 text-fg backdrop-blur-sm transition hover:border-brand/50 hover:bg-surface-hover disabled:opacity-30"
            >
              <ChevronRightIcon width={18} height={18} />
            </button>
          </div>

          {href && (
            <Link
              href={href}
              className="inline-flex items-center gap-1 rounded-full border border-border bg-chip px-3.5 py-1.5 text-xs font-medium text-fg transition hover:border-brand/45 hover:bg-chip-hover"
            >
              Xem tất cả
              <ChevronRightIcon width={14} height={14} />
            </Link>
          )}
        </div>
      </div>

      <ul
        ref={trackRef}
        {...dragHandlers}
        className={`ux no-scrollbar -mx-5 flex snap-x snap-mandatory select-none gap-4 overflow-x-auto px-5 pb-2 sm:-mx-8 sm:px-8 lg:-mx-12 lg:px-12 ${
          isDragging ? "cursor-grabbing" : edges.left || edges.right ? "cursor-grab" : ""
        }`}
      >
        {movies.map((movie, index) => (
          <li
            key={`${movie.provider}-${movie.slug}-${index}`}
            className={ITEM_WIDTH_BY_VARIANT[variant]}
          >
            <MovieCard
              movie={movie}
              provider={provider ?? movie.provider}
              priority={index < 2}
              variant={variant}
              rank={numbered ? index + 1 : undefined}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
