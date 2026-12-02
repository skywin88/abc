import Link from "next/link";

import { Thumb } from "@/components/movie/Thumb";
import {
  badgeLabel,
  getBestMovieImage,
  getFallbackMovieImage,
  ratingLabel,
} from "@/lib/format";
import { withProvider } from "@/lib/nav";
import type { MovieSummary } from "@/lib/types";

interface RelatedMoviesProps {
  movies: MovieSummary[];
  /** Nhan mo ta nguon goi y, vi du "cung the loai Hanh Dong". */
  reason?: string;
  /** Hien thi so thu tu xep hang 1, 2, 3... cho cot de xuat ben phai. */
  numbered?: boolean;
}

/**
 * Cot goi y ben phai trang xem phim: danh sach doc danh so 1, 2, 3...
 * kem poster nho, ten phim, nam phat hanh va diem TMDB/IMDb.
 */
export function RelatedMovies({ movies, reason, numbered = true }: RelatedMoviesProps) {
  if (movies.length === 0) {
    return null;
  }

  return (
    <section className="rounded-2xl border border-border bg-surface/70 p-4 backdrop-blur-md">
      <div className="mb-3.5 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-fg">Phim đề xuất</h2>
        {reason && <span className="text-[11px] text-muted">{reason}</span>}
      </div>

      <ul className="flex flex-col gap-3">
        {movies.map((movie, index) => (
          <li key={`${movie.provider}-${movie.slug}`}>
            <RelatedRow movie={movie} rank={numbered ? index + 1 : null} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function rankBadgeClass(rank: number): string {
  if (rank === 1) {
    return "bg-brand text-brand-fg shadow-sm";
  }
  if (rank <= 3) {
    return "border border-brand/40 bg-brand/15 text-brand";
  }
  return "border border-border bg-chip text-muted";
}

function RelatedRow({ movie, rank }: { movie: MovieSummary; rank: number | null }) {
  const href = withProvider(`/phim/${movie.slug}`, movie.provider);
  const badge = badgeLabel(movie);
  const score = ratingLabel("TMDB", movie.tmdb) ?? ratingLabel("IMDb", movie.imdb);
  const metaParts = [movie.year ? String(movie.year) : null, score, badge].filter(
    (part): part is string => Boolean(part),
  );

  return (
    <article className="group flex items-center gap-2.5 rounded-xl p-1 transition hover:bg-surface-hover/70">
      {rank !== null && (
        <span
          aria-hidden="true"
          className={`grid size-6 shrink-0 place-items-center rounded-lg text-[11px] font-bold ${rankBadgeClass(rank)}`}
        >
          {rank}
        </span>
      )}

      <div className="relative aspect-[2/3] w-14 shrink-0 overflow-hidden rounded-lg bg-surface">
        <Thumb
          src={getBestMovieImage(movie, "portrait")}
          fallbackSrc={getFallbackMovieImage(movie, "portrait")}
          alt={movie.name}
          sizes="64px"
          objectPosition="top"
          expectedAspect="portrait"
          className="object-cover transition-transform duration-300 group-hover:scale-[1.04]"
        />
        <Link href={href} aria-label={movie.name} className="absolute inset-0" />
      </div>

      <div className="min-w-0 flex-1">
        <h3 className="line-clamp-2-title text-xs font-semibold leading-4 text-fg transition group-hover:text-brand">
          <Link href={href}>{movie.name}</Link>
        </h3>
        {movie.originName && (
          <p className="mt-0.5 truncate text-[11px] text-muted">{movie.originName}</p>
        )}
        {metaParts.length > 0 && (
          <p className="mt-1 truncate text-[11px] font-medium text-muted">
            {metaParts.join(" • ")}
          </p>
        )}
      </div>
    </article>
  );
}
