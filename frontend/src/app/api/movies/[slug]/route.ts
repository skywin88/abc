import { NextResponse, type NextRequest } from "next/server";

import { api, ApiRequestError, errorMessage, safe } from "@/lib/api";
import { readProvider } from "@/lib/nav";
import type { MovieDetail, MovieSummary, ProviderCode } from "@/lib/types";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ slug: string }> };

function excludeCurrent(items: MovieSummary[] | undefined, slug: string): MovieSummary[] {
  return (items ?? []).filter((item) => item.slug !== slug).slice(0, 8);
}

async function loadRelatedMovies(movie: MovieDetail, provider: ProviderCode): Promise<MovieSummary[]> {
  const params = { limit: 12, provider } as const;

  if (movie.categories[0]) {
    const page = await safe(api.listByCategory(movie.categories[0].slug, params), null);
    const items = excludeCurrent(page?.items, movie.slug);
    if (items.length > 0) return items;
  }

  if (movie.countries[0]) {
    const page = await safe(api.listByCountry(movie.countries[0].slug, params), null);
    const items = excludeCurrent(page?.items, movie.slug);
    if (items.length > 0) return items;
  }

  const page = await safe(api.latest(params), null);
  return excludeCurrent(page?.items, movie.slug);
}

/**
 * Proxy cung goc lay chi tiet phim kem toi da 8 phim de xuat
 * de phong xem chung doi phim muot ma khong can tai lai trang.
 */
export async function GET(request: NextRequest, { params }: RouteContext) {
  const { slug } = await params;
  const provider = readProvider(request.nextUrl.searchParams.get("provider") ?? undefined);

  try {
    const movie = await api.detail(slug, provider);
    const related = await loadRelatedMovies(movie, provider);

    return NextResponse.json(
      { success: true, data: { movie, related } },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof ApiRequestError) {
      return NextResponse.json(
        {
          success: false,
          status: error.status,
          code: error.code,
          message: error.message,
        },
        { status: error.status, headers: { "cache-control": "no-store" } },
      );
    }

    return NextResponse.json(
      {
        success: false,
        status: 500,
        code: "INTERNAL_ERROR",
        message: errorMessage(error),
      },
      { status: 500, headers: { "cache-control": "no-store" } },
    );
  }
}
