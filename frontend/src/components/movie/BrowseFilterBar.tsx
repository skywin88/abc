"use client";

import { useRouter } from "next/navigation";
import { useCallback, useMemo, useState, type FormEvent } from "react";

import { ChevronDownIcon, CloseIcon, SlidersIcon } from "@/components/ui/icons";
import { formatCount } from "@/lib/format";
import type { ListTypeOption, Taxonomy } from "@/lib/types";

interface BrowseFilterBarProps {
  type: string;
  category: string;
  country: string;
  year?: number;
  categories: Taxonomy[];
  countries: Taxonomy[];
  years: number[];
  listTypes: ListTypeOption[];
  totalItems?: number;
}

interface ActiveFilterPill {
  key: "type" | "category" | "country" | "year";
  label: string;
  value: string;
}

function buildBrowseUrl(params: {
  type?: string;
  category?: string;
  country?: string;
  year?: string;
}): string {
  const search = new URLSearchParams();
  if (params.type && params.type !== "latest") search.set("type", params.type);
  if (params.category) search.set("category", params.category);
  if (params.country) search.set("country", params.country);
  if (params.year) search.set("year", params.year);
  const qs = search.toString();
  return qs ? `/duyet?${qs}` : "/duyet";
}

/**
 * Thanh loc 3 tang cho trang Kho phim:
 * Tang 1 (Loai & Ban phat), Tang 2 (Bo loc dropdown co dong mo tren mobile),
 * Tang 3 (Nhan cac dieu kien dang ap dung de tat nhanh tung muc).
 */
export function BrowseFilterBar({
  type,
  category,
  country,
  year,
  categories,
  countries,
  years,
  listTypes,
  totalItems,
}: BrowseFilterBarProps) {
  const router = useRouter();

  const [selectedCategory, setSelectedCategory] = useState(category);
  const [selectedCountry, setSelectedCountry] = useState(country);
  const [selectedYear, setSelectedYear] = useState(year ? String(year) : "");
  const [mobileOpen, setMobileOpen] = useState(false);

  const navigateTo = useCallback(
    (next: { type?: string; category?: string; country?: string; year?: string }) => {
      router.push(buildBrowseUrl(next));
    },
    [router],
  );

  const toggleMobileDrawer = useCallback(() => {
    setMobileOpen((prev) => !prev);
  }, []);

  const handleTypeSelect = useCallback(
    (nextType: string) => {
      navigateTo(nextType === "latest" ? {} : { type: nextType });
    },
    [navigateTo],
  );

  const handleApply = useCallback(
    (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const hasTaxonomyFilter = Boolean(selectedCategory || selectedCountry || selectedYear);
      navigateTo(
        hasTaxonomyFilter
          ? {
              category: selectedCategory,
              country: selectedCountry,
              year: selectedYear,
            }
          : {},
      );
      setMobileOpen(false);
    },
    [navigateTo, selectedCategory, selectedCountry, selectedYear],
  );

  const handleReset = useCallback(() => {
    setSelectedCategory("");
    setSelectedCountry("");
    setSelectedYear("");
    setMobileOpen(false);
    navigateTo({});
  }, [navigateTo]);

  const activeDropdownCount = useMemo(
    () => [category, country, year].filter(Boolean).length,
    [category, country, year],
  );

  const hasAnyFilter = useMemo(
    () => Boolean(category || country || year || type !== "latest"),
    [category, country, year, type],
  );

  const categoryNameMap = useMemo(
    () => new Map(categories.map((item) => [item.slug, item.name])),
    [categories],
  );

  const countryNameMap = useMemo(
    () => new Map(countries.map((item) => [item.slug, item.name])),
    [countries],
  );

  const typeLabelMap = useMemo(
    () => new Map(listTypes.map((item) => [item.slug, item.label])),
    [listTypes],
  );

  const activePills = useMemo<ActiveFilterPill[]>(() => {
    const pills: ActiveFilterPill[] = [];
    if (type !== "latest" && !category && !country && !year) {
      pills.push({
        key: "type",
        label: "Loại",
        value: typeLabelMap.get(type) ?? type,
      });
    }
    if (category) {
      pills.push({
        key: "category",
        label: "Thể loại",
        value: categoryNameMap.get(category) ?? category,
      });
    }
    if (country) {
      pills.push({
        key: "country",
        label: "Quốc gia",
        value: countryNameMap.get(country) ?? country,
      });
    }
    if (year) {
      pills.push({
        key: "year",
        label: "Năm",
        value: String(year),
      });
    }
    return pills;
  }, [type, category, country, year, typeLabelMap, categoryNameMap, countryNameMap]);

  const handleRemovePill = useCallback(
    (key: ActiveFilterPill["key"]) => {
      const next = {
        type: key === "type" ? undefined : type,
        category: key === "category" ? "" : category,
        country: key === "country" ? "" : country,
        year: key === "year" ? "" : year ? String(year) : "",
      };
      // Chi giu lai type khi khong con bo loc taxonomy nao.
      if (next.category || next.country || next.year) {
        next.type = undefined;
      }
      navigateTo(next);
    },
    [navigateTo, type, category, country, year],
  );

  const isLatestActive = type === "latest" && !category && !country && !year;

  return (
    <section className="mb-8 space-y-3.5" aria-label="Bộ lọc kho phim">
      {/* Tang 1: Dai pill Loai & Ban phat + nut mo rong bo loc tren mobile */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
          <button
            type="button"
            onClick={() => handleTypeSelect("latest")}
            aria-pressed={isLatestActive}
            className={`shrink-0 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
              isLatestActive
                ? "border-brand bg-brand text-brand-fg shadow"
                : "border-border bg-chip text-fg/85 hover:border-brand/40 hover:bg-chip-hover"
            }`}
          >
            Mới cập nhật
          </button>

          {listTypes.map((item) => {
            const active = type === item.slug && !category && !country && !year;
            return (
              <button
                key={item.slug}
                type="button"
                onClick={() => handleTypeSelect(item.slug)}
                aria-pressed={active}
                className={`shrink-0 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                  active
                    ? "border-brand bg-brand text-brand-fg shadow"
                    : "border-border bg-chip text-fg/85 hover:border-brand/40 hover:bg-chip-hover"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-3 md:hidden">
          <button
            type="button"
            onClick={toggleMobileDrawer}
            aria-expanded={mobileOpen}
            className="inline-flex h-9 items-center gap-2 rounded-full border border-border bg-surface/80 px-4 text-xs font-semibold text-fg backdrop-blur-md transition hover:border-brand/40 hover:bg-surface-hover"
          >
            <SlidersIcon width={15} height={15} className="text-brand" />
            <span>Bộ lọc</span>
            {activeDropdownCount > 0 && (
              <span className="inline-grid size-5 place-items-center rounded-full bg-brand text-[11px] font-bold text-brand-fg">
                {activeDropdownCount}
              </span>
            )}
            <ChevronDownIcon
              width={16}
              height={16}
              className={`text-muted transition-transform duration-200 ${
                mobileOpen ? "rotate-180" : ""
              }`}
            />
          </button>

          {totalItems !== undefined && (
            <span className="text-xs text-muted">{formatCount(totalItems)} kết quả</span>
          )}
        </div>
      </div>

      {/* Tang 2: Bang dropdown kinh mo (luon hien tren md+, dong mo tren mobile) */}
      <div
        className={`${
          mobileOpen ? "block" : "hidden"
        } rounded-2xl border border-border bg-surface/75 p-4 shadow-sm backdrop-blur-xl sm:p-5 md:block`}
      >
        <form onSubmit={handleApply} className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-end">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 md:flex md:flex-1 md:flex-wrap md:items-end">
            <label className="flex flex-col gap-1.5 text-xs font-medium text-muted md:min-w-44 md:flex-1">
              <span>Thể loại</span>
              <select
                name="category"
                value={selectedCategory}
                onChange={(event) => setSelectedCategory(event.target.value)}
                className="h-10 w-full rounded-xl border border-border bg-canvas/85 px-3 text-xs font-medium text-fg outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/20"
              >
                <option value="">Tất cả thể loại</option>
                {categories.map((item) => (
                  <option key={item.slug} value={item.slug}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1.5 text-xs font-medium text-muted md:min-w-44 md:flex-1">
              <span>Quốc gia</span>
              <select
                name="country"
                value={selectedCountry}
                onChange={(event) => setSelectedCountry(event.target.value)}
                className="h-10 w-full rounded-xl border border-border bg-canvas/85 px-3 text-xs font-medium text-fg outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/20"
              >
                <option value="">Tất cả quốc gia</option>
                {countries.map((item) => (
                  <option key={item.slug} value={item.slug}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1.5 text-xs font-medium text-muted md:min-w-36 md:flex-1">
              <span>Năm phát hành</span>
              <select
                name="year"
                value={selectedYear}
                onChange={(event) => setSelectedYear(event.target.value)}
                className="h-10 w-full rounded-xl border border-border bg-canvas/85 px-3 text-xs font-medium text-fg outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/20"
              >
                <option value="">Mọi năm</option>
                {years.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1 md:pt-0">
            <button
              type="submit"
              className="h-10 rounded-full bg-brand px-5 text-xs font-bold text-brand-fg shadow transition hover:brightness-110"
            >
              Áp dụng
            </button>

            {(hasAnyFilter || Boolean(selectedCategory || selectedCountry || selectedYear)) && (
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex h-10 items-center rounded-full border border-border bg-chip px-4 text-xs font-medium text-fg transition hover:border-brand/40 hover:bg-chip-hover"
              >
                Xoá lọc
              </button>
            )}
          </div>
        </form>
      </div>

      {/* Tang 3: Nhan cac bo loc dang bat de go nhanh chi voi 1 cham */}
      {activePills.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">
            Đang lọc:
          </span>

          {activePills.map((pill) => (
            <button
              key={pill.key}
              type="button"
              onClick={() => handleRemovePill(pill.key)}
              aria-label={`Bỏ lọc ${pill.label}: ${pill.value}`}
              className="inline-flex items-center gap-1.5 rounded-full border border-brand/35 bg-brand/10 px-3 py-1 text-xs font-medium text-fg transition hover:border-brand hover:bg-brand/20"
            >
              <span className="text-muted">{pill.label}:</span>
              <span className="font-semibold text-brand">{pill.value}</span>
              <CloseIcon width={14} height={14} className="text-muted" />
            </button>
          ))}

          <button
            type="button"
            onClick={handleReset}
            className="rounded-full px-2.5 py-1 text-xs font-medium text-muted underline-offset-4 transition hover:text-fg hover:underline"
          >
            Xoá tất cả
          </button>
        </div>
      )}
    </section>
  );
}
