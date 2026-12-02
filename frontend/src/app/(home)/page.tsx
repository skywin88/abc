import { PlacementSlot } from "@/components/ads/PlacementSlot";
import { ContinueWatching } from "@/components/library/ContinueWatching";
import { CategoryShowcase, type CategoryShowcaseItem } from "@/components/movie/CategoryShowcase";
import { HeroBanner, type HeroSlide } from "@/components/movie/HeroBanner";
import { MovieCarousel } from "@/components/movie/MovieCarousel";
import { MovieListView } from "@/components/movie/MovieListView";
import { SpotlightPair } from "@/components/movie/SpotlightPair";
import { ErrorState } from "@/components/ui/States";
import { api, errorMessage, isUnreachable, safe } from "@/lib/api";
import {
  getBestMovieImage,
  getFallbackMovieImage,
  prioritizeMoviesForVariant,
} from "@/lib/format";
import { buildChips, readPage, readProvider } from "@/lib/nav";
import type { MovieSummary, PageResponse } from "@/lib/types";

export const metadata = {
  title: "RapPhim - Trang chủ điện ảnh",
  description:
    "Trải nghiệm xem phim trực tuyến toàn màn hình với kho phim lẻ, phim bộ và anime tuyển chọn.",
};

const HERO_SLIDE_COUNT = 6;
const HIGH_RES_PATTERN = /4k|fhd/i;

function pickBackdrop(movies: MovieSummary[] | undefined, fallback: MovieSummary[]) {
  const source = movies && movies.length > 0 ? movies : fallback;
  const top = prioritizeMoviesForVariant(source, "landscape")[0];
  return {
    backdropSrc: top ? getBestMovieImage(top, "landscape") : null,
    fallbackSrc: top ? getFallbackMovieImage(top, "landscape") : null,
  };
}

function pickSpotlightMovies(
  pools: MovieSummary[],
  heroSlugs: Set<string>,
): MovieSummary[] {
  const ordered = prioritizeMoviesForVariant(pools, "landscape");
  const seen = new Set<string>();
  const fresh: MovieSummary[] = [];
  const fallback: MovieSummary[] = [];

  for (const movie of ordered) {
    if (seen.has(movie.slug)) continue;
    seen.add(movie.slug);
    if (heroSlugs.has(movie.slug)) {
      fallback.push(movie);
    } else {
      fresh.push(movie);
    }
  }

  return [...fresh, ...fallback].slice(0, 2);
}

export default async function HomePage({ searchParams }: PageProps<"/">) {
  const params = await searchParams;
  const hasExplicitProvider = Boolean(params.provider);
  const provider = readProvider(params.provider);
  const page = readPage(params.page);

  // Khi co ?provider=... hoac ?page>1, giu che do danh sach phan trang theo dung URL.
  if (hasExplicitProvider || page > 1) {
    let result: PageResponse<MovieSummary> | null = null;
    let failure: string | null = null;
    let unreachable = false;

    try {
      result = await api.latest({ page, limit: 24, provider });
    } catch (error) {
      failure = errorMessage(error);
      unreachable = isUnreachable(error);
    }

    if (!result) {
      return (
        <div className="px-5 pb-14 pt-20 sm:px-8 md:pt-8 lg:px-12">
          <ErrorState
            message={failure ?? "Không tải được danh sách phim."}
            unreachable={unreachable}
          />
        </div>
      );
    }

    return (
      <MovieListView
        title="Phim mới cập nhật"
        page={result}
        basePath="/"
        chips={buildChips("/", provider)}
        query={{ provider: provider === "kkphim" ? undefined : provider }}
        beforeContent={<ContinueWatching />}
      />
    );
  }

  let latest: PageResponse<MovieSummary> | null = null;
  let failure: string | null = null;
  let unreachable = false;

  try {
    latest = await api.latest({ page: 1, limit: 24, provider: "kkphim" });
  } catch (error) {
    failure = errorMessage(error);
    unreachable = isUnreachable(error);
  }

  if (!latest) {
    return (
      <div className="px-5 pb-14 pt-20 sm:px-8 md:pt-8 lg:px-12">
        <ErrorState
          message={failure ?? "Không tải được danh sách phim."}
          unreachable={unreachable}
        />
      </div>
    );
  }

  // Nap song song cac danh muc, the loai va chi tiet 6 phim Hero.
  const heroCandidates = latest.items.slice(0, HERO_SLIDE_COUNT);
  const [
    seriesPage,
    singlePage,
    theaterPage,
    animePage,
    actionPage,
    horrorPage,
    romancePage,
    ...heroDetails
  ] = await Promise.all([
    safe(api.listByType("phim-bo", { page: 1, limit: 18, provider: "kkphim" }), null),
    safe(api.listByType("phim-le", { page: 1, limit: 18, provider: "kkphim" }), null),
    safe(
      api.listByType("phim-le", {
        page: 1,
        limit: 18,
        sortField: "year",
        sortType: "desc",
        provider: "kkphim",
      }),
      null,
    ),
    safe(api.listByType("hoat-hinh", { page: 1, limit: 18, provider: "kkphim" }), null),
    safe(api.listByCategory("hanh-dong", { page: 1, limit: 12, provider: "kkphim" }), null),
    safe(api.listByCategory("kinh-di", { page: 1, limit: 12, provider: "kkphim" }), null),
    safe(api.listByCategory("tinh-cam", { page: 1, limit: 12, provider: "kkphim" }), null),
    ...heroCandidates.map((item) => safe(api.detail(item.slug, item.provider), null)),
  ]);

  const heroSlides: HeroSlide[] = heroCandidates.map((item, index) => {
    const detail = heroDetails[index];
    return {
      ...item,
      content: detail?.content ?? null,
      trailerUrl: detail?.trailerUrl ?? null,
      categories: detail?.categories?.length ? detail.categories : item.categories,
      tmdb: detail?.tmdb ?? item.tmdb,
      imdb: detail?.imdb ?? item.imdb,
    };
  });

  const highResMovies = latest.items.filter((movie) =>
    HIGH_RES_PATTERN.test(movie.quality ?? ""),
  );

  const categoryItems: CategoryShowcaseItem[] = [
    {
      id: "4k",
      title: "Phim 4K",
      href: "/duyet?sortField=year",
      count: highResMovies.length,
      ...pickBackdrop(highResMovies, latest.items),
    },
    {
      id: "phim-le",
      title: "Phim lẻ",
      href: "/danh-sach/phim-le",
      count: singlePage?.meta.totalItems ?? 0,
      ...pickBackdrop(singlePage?.items, latest.items),
    },
    {
      id: "phim-bo",
      title: "Phim bộ",
      href: "/danh-sach/phim-bo",
      count: seriesPage?.meta.totalItems ?? 0,
      ...pickBackdrop(seriesPage?.items, latest.items),
    },
    {
      id: "hanh-dong",
      title: "Hành Động",
      href: "/the-loai/hanh-dong",
      count: actionPage?.meta.totalItems ?? 0,
      ...pickBackdrop(actionPage?.items, latest.items),
    },
    {
      id: "kinh-di",
      title: "Kinh Dị",
      href: "/the-loai/kinh-di",
      count: horrorPage?.meta.totalItems ?? 0,
      ...pickBackdrop(horrorPage?.items, latest.items),
    },
    {
      id: "tinh-cam",
      title: "Tình Cảm",
      href: "/the-loai/tinh-cam",
      count: romancePage?.meta.totalItems ?? 0,
      ...pickBackdrop(romancePage?.items, latest.items),
    },
  ];

  const heroSlugs = new Set(heroCandidates.map((item) => item.slug));
  const landscapeLatest = prioritizeMoviesForVariant(latest.items, "landscape");
  const trendingMovies = prioritizeMoviesForVariant(latest.items, "featured-portrait").slice(
    0,
    10,
  );
  const seriesMovies = seriesPage
    ? prioritizeMoviesForVariant(seriesPage.items, "portrait")
    : [];
  const singleMovies = singlePage
    ? prioritizeMoviesForVariant(singlePage.items, "portrait")
    : [];
  const theaterMovies = theaterPage
    ? prioritizeMoviesForVariant(theaterPage.items, "portrait")
    : [];
  const animeMovies = animePage
    ? prioritizeMoviesForVariant(animePage.items, "portrait")
    : [];
  const spotlightMovies = pickSpotlightMovies(
    [
      ...(singlePage?.items ?? []),
      ...(seriesPage?.items ?? []),
      ...(actionPage?.items ?? []),
      ...latest.items,
    ],
    heroSlugs,
  );

  return (
    <div className="pb-16">
      <HeroBanner slides={heroSlides} />

      <PlacementSlot placement="header_banner" className="px-5 pt-6 sm:px-8 lg:px-12" />

      <div className="relative z-10 mt-2 space-y-10 px-5 pt-4 sm:mt-4 sm:px-8 lg:px-12">
        <CategoryShowcase items={categoryItems} />

        <ContinueWatching />

        <MovieCarousel
          title="Phim vừa lên sóng"
          variant="landscape"
          href="/duyet"
          movies={landscapeLatest}
        />

        <MovieCarousel
          title="Top Thịnh Hành"
          variant="featured-portrait"
          numbered
          href="/duyet"
          movies={trendingMovies}
        />

        {seriesMovies.length > 0 && (
          <MovieCarousel
            title="Phim bộ mới cập nhật"
            variant="portrait"
            href="/danh-sach/phim-bo"
            movies={seriesMovies}
          />
        )}

        {singleMovies.length > 0 && (
          <MovieCarousel
            title="Phim lẻ đặc sắc"
            variant="portrait"
            href="/danh-sach/phim-le"
            movies={singleMovies}
          />
        )}

        <SpotlightPair movies={spotlightMovies} />

        {theaterMovies.length > 0 && (
          <MovieCarousel
            title="Phim chiếu rạp"
            variant="portrait"
            href="/danh-sach/phim-le?sortField=year"
            movies={theaterMovies}
          />
        )}

        {animeMovies.length > 0 && (
          <MovieCarousel
            title="Hoạt hình"
            variant="portrait"
            href="/danh-sach/hoat-hinh"
            movies={animeMovies}
          />
        )}
      </div>
    </div>
  );
}
