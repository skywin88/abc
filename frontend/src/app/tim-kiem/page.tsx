import { PlacementSlot } from "@/components/ads/PlacementSlot";
import { SearchBox } from "@/components/layout/SearchBox";
import { Pagination } from "@/components/movie/Pagination";
import { SearchResultList } from "@/components/movie/SearchResultList";
import { EmptyState, ErrorState, PageHeading } from "@/components/ui/States";
import { api, errorMessage } from "@/lib/api";
import { formatCount } from "@/lib/format";
import { readPage, readProvider } from "@/lib/nav";
import type { MovieSummary, PageResponse } from "@/lib/types";

export const metadata = {
  title: "Tìm kiếm phim",
};

export default async function SearchPage({ searchParams }: PageProps<"/tim-kiem">) {
  const params = await searchParams;
  const raw = Array.isArray(params.keyword) ? params.keyword[0] : params.keyword;
  const keyword = (raw ?? "").trim();
  const provider = readProvider(params.provider);
  const page = readPage(params.page);

  return (
    <div className="px-5 pb-14 pt-6 sm:px-8 md:pt-8 lg:px-12">
      <PlacementSlot placement="header_banner" className="mb-6" />

      {/* Thanh tim kiem tich hop truc tiep vao trang Tim kiem */}
      <div className="mb-8 max-w-2xl">
        <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.2em] text-brand">
          Tìm kiếm phim
        </p>
        <SearchBox key={keyword} initialKeyword={keyword} />
      </div>

      {!keyword ? (
        <EmptyState
          title="Nhập tên phim để tìm kiếm"
          description="Tìm theo tên tiếng Việt, tên gốc hoặc từ khóa phim..."
        />
      ) : (
        <SearchResults keyword={keyword} provider={provider} page={page} />
      )}
    </div>
  );
}

async function SearchResults({
  keyword,
  provider,
  page,
}: {
  keyword: string;
  provider: ReturnType<typeof readProvider>;
  page: number;
}) {
  let result: PageResponse<MovieSummary> | null = null;
  let failure: string | null = null;

  try {
    result = await api.search(keyword, { page, limit: 24, provider });
  } catch (error) {
    failure = errorMessage(error);
  }

  if (!result) {
    return <ErrorState message={failure ?? "Không tìm kiếm được."} />;
  }

  const { items, meta } = result;

  return (
    <>
      <PageHeading
        title={`Kết quả cho "${keyword}"`}
        subtitle={`${formatCount(meta.totalItems)} phim • trang ${meta.page}/${formatCount(meta.totalPages)}`}
      />

      <SearchResultList movies={items} provider={result.provider} keyword={keyword} />

      <Pagination
        page={meta.page}
        totalPages={meta.totalPages}
        basePath="/tim-kiem"
        query={{
          keyword,
          provider: provider === "kkphim" ? undefined : provider,
        }}
      />
    </>
  );
}
