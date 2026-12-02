import Link from "next/link";

import { Thumb } from "@/components/movie/Thumb";
import { InfoIcon, PlayIcon } from "@/components/ui/icons";
import {
  badgeLabel,
  getBestMovieImage,
  getFallbackMovieImage,
  ratingLabel,
} from "@/lib/format";
import type { MovieSummary } from "@/lib/types";

function movieHref(movie: MovieSummary): string {
  return movie.provider && movie.provider !== "kkphim"
    ? `/phim/${movie.slug}?provider=${movie.provider}`
    : `/phim/${movie.slug}`;
}

/**
 * Cap banner ngang 16:9 dat o giua trang chu de tao diem nhan thi giac xen ke cac hang poster doc.
 */
export function SpotlightPair({ movies }: { movies: MovieSummary[] }) {
  const pair = movies.slice(0, 2);
  if (pair.length === 0) return null;

  return (
    <section aria-label="Tiêu điểm điện ảnh">
      <div className="mb-4 flex items-center gap-3">
        <span aria-hidden="true" className="h-5 w-1 rounded-full bg-brand" />
        <h2 className="text-lg font-bold tracking-tight text-fg sm:text-xl">
          Tiêu điểm đáng xem
        </h2>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {pair.map((movie) => {
          const href = movieHref(movie);
          const playHref = href.includes("?") ? `${href}&play=1` : `${href}?play=1`;
          const tmdb = ratingLabel("TMDB", movie.tmdb);
          const badge = badgeLabel(movie);

          return (
            <article
              key={`${movie.provider}-${movie.slug}`}
              className="group relative aspect-video overflow-hidden rounded-2xl border border-border bg-surface shadow-lg transition duration-300 hover:border-brand/55"
            >
              <Thumb
                src={movie.thumbUrl || getBestMovieImage(movie, "landscape")}
                fallbackSrc={getFallbackMovieImage(movie, "landscape")}
                expectedAspect="landscape"
                alt={movie.name}
                sizes="(max-width: 1024px) 100vw, 50vw"
                className="transition-transform duration-700 group-hover:scale-105"
              />

              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/92 via-black/45 to-black/10"
              />

              <Link
                href={href}
                tabIndex={-1}
                aria-hidden="true"
                className="absolute inset-0"
              />

              <div className="relative z-10 flex h-full flex-col justify-end p-5 sm:p-6">
                <div className="mb-2.5 flex flex-wrap items-center gap-2">
                  {tmdb && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-brand px-2.5 py-0.5 text-[11px] font-bold text-brand-fg shadow">
                      ★ {tmdb.replace("TMDB ", "")}
                    </span>
                  )}
                  {movie.quality && (
                    <span className="rounded-full border border-white/20 bg-black/55 px-2.5 py-0.5 text-[11px] font-semibold uppercase text-white backdrop-blur-sm">
                      {movie.quality}
                    </span>
                  )}
                  {movie.year && (
                    <span className="rounded-full border border-white/20 bg-black/55 px-2.5 py-0.5 text-[11px] font-medium text-white/90 backdrop-blur-sm">
                      {movie.year}
                    </span>
                  )}
                  {badge && (
                    <span className="rounded-full border border-white/20 bg-black/55 px-2.5 py-0.5 text-[11px] font-medium text-white/90 backdrop-blur-sm">
                      {badge}
                    </span>
                  )}
                </div>

                <h3 className="line-clamp-1 text-xl font-extrabold tracking-tight text-white drop-shadow sm:text-2xl">
                  {movie.name}
                </h3>

                {movie.originName && movie.originName !== movie.name && (
                  <p className="mt-0.5 line-clamp-1 text-xs font-medium text-amber-200/90 sm:text-sm">
                    {movie.originName}
                  </p>
                )}

                <div className="mt-4 flex flex-wrap items-center gap-2.5">
                  <Link
                    href={playHref}
                    className="inline-flex h-10 items-center gap-2 rounded-full bg-brand px-4 text-xs font-bold uppercase tracking-wider text-brand-fg shadow-lg transition hover:brightness-110"
                  >
                    <PlayIcon width={16} height={16} />
                    Xem ngay
                  </Link>
                  <Link
                    href={href}
                    className="inline-flex h-10 items-center gap-1.5 rounded-full border border-white/25 bg-black/55 px-4 text-xs font-semibold text-white backdrop-blur-md transition hover:border-white/45 hover:bg-black/75"
                  >
                    <InfoIcon width={16} height={16} />
                    Chi tiết
                  </Link>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
