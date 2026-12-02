import { notFound } from "next/navigation";

import { RelatedMovies } from "@/components/movie/RelatedMovies";
import { ErrorState } from "@/components/ui/States";
import { MovieCast } from "@/components/watch/MovieCast";
import { MovieDescription } from "@/components/watch/MovieDescription";
import type { GalleryImage } from "@/components/watch/MovieGallery";
import { WatchClient } from "@/components/watch/WatchClient";
import { api, ApiRequestError, errorMessage, isUnreachable, safe } from "@/lib/api";
import { stripHtml } from "@/lib/format";
import { readProvider } from "@/lib/nav";
import type { MovieDetail, MovieSummary, ProviderCode } from "@/lib/types";

export async function generateMetadata({ params, searchParams }: PageProps<"/phim/[slug]">) {
  const { slug } = await params;
  const provider = readProvider((await searchParams).provider);
  const movie = await safe(api.detail(slug, provider), null);

  if (!movie) {
    return { title: "Không tìm thấy phim" };
  }

  return {
    title: movie.name,
    description: stripHtml(movie.content).slice(0, 180) || undefined,
    openGraph: {
      title: movie.name,
      images: movie.posterUrl ? [movie.posterUrl] : undefined,
    },
  };
}

export default async function MoviePage({ params, searchParams }: PageProps<"/phim/[slug]">) {
  const { slug } = await params;
  const resolvedSearch = await searchParams;
  const provider = readProvider(resolvedSearch.provider);
  const autoPlay = resolvedSearch.play === "1";
  const initialServerIndex = parsePositiveInt(resolvedSearch.server);
  const initialEpisodeIndex = parsePositiveInt(resolvedSearch.ep);

  let movie: MovieDetail | null = null;
  let failure: string | null = null;
  let unreachable = false;
  let missing = false;

  try {
    movie = await api.detail(slug, provider);
  } catch (error) {
    missing = error instanceof ApiRequestError && error.isNotFound;
    failure = errorMessage(error);
    unreachable = isUnreachable(error);
  }

  if (missing) {
    notFound();
  }

  if (!movie) {
    return (
      <div className="px-4 py-5 sm:px-6">
        <ErrorState message={failure ?? "Không tải được thông tin phim."} unreachable={unreachable} />
      </div>
    );
  }

  const related = await loadRelated(movie, provider);

  // Dien vien va anh nen tu TheMovieDB. Loi hoac thieu khoa TMDB khong duoc lam hong
  // trang xem, nen di qua `safe`; thieu thi do ve ten tho / anh tu nguon phim.
  const tmdb = movie.tmdb;
  const tmdbDetail = tmdb?.id
    ? await safe(api.tmdbMovie(tmdb.id, tmdb.type === "tv" ? "tv" : "movie"), null)
    : null;
  const tmdbCast = tmdbDetail?.cast ?? [];
  const tmdbImages = collectGalleryImages(movie, tmdbDetail);

  return (
    <WatchClient
      key={`${movie.provider}:${movie.slug}:${autoPlay ? "watch" : "info"}`}
      movie={movie}
      cast={<MovieCast cast={tmdbCast} actors={movie.actors} />}
      related={<RelatedMovies movies={related.movies} reason={related.reason} />}
      backdropUrl={tmdbDetail?.backdropUrl ?? null}
      tmdbImages={tmdbImages}
      initialShowPlayer={autoPlay}
      initialServerIndex={initialServerIndex}
      initialEpisodeIndex={initialEpisodeIndex}
    >
      <MovieDescription movie={movie} />
    </WatchClient>
  );
}

function parsePositiveInt(raw: string | string[] | undefined): number | null {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (!value) return null;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function collectGalleryImages(
  movie: MovieDetail,
  tmdbDetail: { backdropUrl?: string | null; posterUrl?: string | null } | null,
): GalleryImage[] {
  const candidates: Array<{ url: string | null | undefined; label: string }> = [
    { url: tmdbDetail?.backdropUrl, label: `${movie.name} — Ảnh nền` },
    { url: movie.thumbUrl, label: `${movie.name} — Ảnh ngang` },
    { url: tmdbDetail?.posterUrl, label: `${movie.name} — Poster` },
    { url: movie.posterUrl, label: `${movie.name} — Ảnh bìa` },
  ];

  const seen = new Set<string>();
  const images: GalleryImage[] = [];
  for (const item of candidates) {
    const clean = item.url?.trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    images.push({ url: clean, label: item.label });
  }
  return images;
}

/**
 * Goi y phim theo the loai dau tien, khong co thi theo quoc gia, cuoi cung la
 * phim moi cap nhat. Loi o buoc nay khong duoc lam hong trang xem phim nen
 * moi truy van deu di qua `safe`.
 */
async function loadRelated(
  movie: MovieDetail,
  provider: ProviderCode,
): Promise<{ movies: MovieSummary[]; reason?: string }> {
  const params = { limit: 12, provider } as const;
  const category = movie.categories[0];
  const country = movie.countries[0];

  if (category) {
    const page = await safe(api.listByCategory(category.slug, params), null);
    const movies = exclude(page?.items, movie.slug);
    if (movies.length > 0) {
      return { movies, reason: `cùng thể loại ${category.name}` };
    }
  }

  if (country) {
    const page = await safe(api.listByCountry(country.slug, params), null);
    const movies = exclude(page?.items, movie.slug);
    if (movies.length > 0) {
      return { movies, reason: `cùng quốc gia ${country.name}` };
    }
  }

  const page = await safe(api.latest(params), null);
  return { movies: exclude(page?.items, movie.slug), reason: "mới cập nhật" };
}

function exclude(items: MovieSummary[] | undefined, slug: string): MovieSummary[] {
  return (items ?? []).filter((item) => item.slug !== slug).slice(0, 10);
}
