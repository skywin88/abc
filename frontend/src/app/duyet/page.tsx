import { PlacementSlot } from "@/components/ads/PlacementSlot";
import { BrowseFilterBar } from "@/components/movie/BrowseFilterBar";
import { MovieGrid } from "@/components/movie/MovieGrid";
import { Pagination } from "@/components/movie/Pagination";
import { EmptyState, ErrorState } from "@/components/ui/States";
import { api, errorMessage, isUnreachable, safe } from "@/lib/api";
import { formatCount } from "@/lib/format";
import { LIST_TYPES, readPage, readProvider } from "@/lib/nav";
import type { MovieSummary, PageResponse, Taxonomy } from "@/lib/types";

export const metadata = {
  title: "Kho phim - Lọc & khám phá phim",
  description:
    "Lọc phim theo thể loại, quốc gia, năm và bản phát Vietsub, Thuyết minh, Lồng tiếng.",
};

const SLUG_RE = /^[a-z0-9-]+$/i;

function readParam(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
}

function readSlugParam(value: string | string[] | undefined): string {
  const raw = readParam(value);
  return SLUG_RE.test(raw) ? raw : "";
}

function readYearParam(value: string | string[] | undefined): number | undefined {
  const raw = readParam(value);
  if (!raw) return undefined;
  const num = Number.parseInt(raw, 10);
  return Number.isFinite(num) && num >= 1900 && num <= 2100 ? num : undefined;
}

export default async function BrowsePage({ searchParams }: PageProps<"/duyet">) {
  const params = await searchParams;
  const hasExplicitProvider = Boolean(readParam(params.provider));
  const provider = readProvider(params.provider);
  const rawType = (Array.isArray(params.type) ? params.type[0] : params.type)?.trim() ?? "";
  const type = LIST_TYPES.some((item) => item.slug === rawType) ? rawType : "latest";
  const category = readSlugParam(params.category);
  const country = readSlugParam(params.country);
  const year = readYearParam(params.year);
  const page = readPage(params.page);

  const [categories, countries] = await Promise.all([
    safe(api.categories(provider), [] as Taxonomy[]),
    safe(api.countries(provider), [] as Taxonomy[]),
  ]);

  let result: PageResponse<MovieSummary> | null = null;
  let failure: string | null = null;
  let unreachable = false;

  try {
    const common = { page, limit: 24, provider, country: country || undefined, year };
    if (category) {
      result = await api.listByCategory(category, common);
    } else if (country) {
      result = await api.listByCountry(country, { page, limit: 24, provider, year });
    } else if (year) {
      result = await api.listByYear(year, { page, limit: 24, provider });
    } else if (type !== "latest") {
      result = await api.listByType(type, common);
    } else {
      result = await api.latest({ page, limit: 24, provider });
    }
  } catch (error) {
    failure = errorMessage(error);
    unreachable = isUnreachable(error);
  }

  const currentYear = new Date().getFullYear();
  const years = Array.from({ length: 24 }, (_, idx) => currentYear - idx);

  const paginationQuery: Record<string, string | undefined> = {
    provider: hasExplicitProvider && provider !== "kkphim" ? provider : undefined,
    type: type === "latest" ? undefined : type,
    category: category || undefined,
    country: country || undefined,
    year: year ? String(year) : undefined,
  };

  return (
    <div className="px-5 pb-14 pt-6 sm:px-8 md:pt-8 lg:px-12">
      <PlacementSlot placement="header_banner" className="mb-6" />

      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-brand">
            Kho phim trực tuyến
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-fg sm:text-3xl">
            Kho phim
          </h1>
          {result && (
            <p className="mt-1 text-sm text-muted">
              {formatCount(result.meta.totalItems)} phim • trang {result.meta.page}/
              {formatCount(result.meta.totalPages)}
            </p>
          )}
        </div>
      </div>

      <BrowseFilterBar
        key={`${type}-${category}-${country}-${year ?? ""}`}
        type={type}
        category={category}
        country={country}
        year={year}
        categories={categories}
        countries={countries}
        years={years}
        listTypes={LIST_TYPES}
        totalItems={result?.meta.totalItems}
      />

      {!result ? (
        <ErrorState
          message={failure ?? "Không tải được danh sách phim."}
          unreachable={unreachable}
        />
      ) : result.items.length === 0 ? (
        <EmptyState description="Không có phim khớp bộ lọc này. Hãy thử nới lỏng hoặc xoá bớt tiêu chí lọc." />
      ) : (
        <>
          <MovieGrid movies={result.items} provider={result.provider} />
          <Pagination
            page={result.meta.page}
            totalPages={result.meta.totalPages}
            basePath="/duyet"
            query={paginationQuery}
          />
        </>
      )}
    </div>
  );
}
