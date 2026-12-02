/* Lucian UX/UI Prompt #420 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#420 */
import Link from "next/link";
import type { ReactNode } from "react";

import { Thumb } from "@/components/movie/Thumb";
import {
  ChevronRightIcon,
  FilmIcon,
  FilmReelIcon,
  HeartOutlineIcon,
  SeriesIcon,
  TagIcon,
  ThinTrendingIcon,
} from "@/components/ui/icons";
import { formatCount } from "@/lib/format";

export interface CategoryShowcaseItem {
  id: string;
  title: string;
  href: string;
  count: number;
  backdropSrc: string | null;
  fallbackSrc?: string | null;
}

const ICONS: Record<string, ReactNode> = {
  "4k": <FilmReelIcon width={18} height={18} />,
  "phim-le": <FilmIcon width={18} height={18} />,
  "phim-bo": <SeriesIcon width={18} height={18} />,
  "hanh-dong": <ThinTrendingIcon width={18} height={18} />,
  "kinh-di": <TagIcon width={18} height={18} />,
  "tinh-cam": <HeartOutlineIcon width={18} height={18} />,
};

/**
 * Dai the kham pha nhanh 6 nhom noi dung noi bat ngay sau Hero Banner.
 * Ho tro ca Dark Mode lan Light Mode nho lop phu gradient dung token var(--surface).
 */
export function CategoryShowcase({ items }: { items: CategoryShowcaseItem[] }) {
  if (items.length === 0) return null;

  return (
    <section aria-label="Bạn đang quan tâm gì?">
      <div className="mb-4 flex items-center gap-3">
        <span aria-hidden="true" className="h-5 w-1 rounded-full bg-brand" />
        <h2 className="text-lg font-bold tracking-tight text-fg sm:text-xl">
          Bạn đang quan tâm gì?
        </h2>
      </div>

      <div className="ux grid grid-cols-2 gap-3.5 sm:grid-cols-3 xl:grid-cols-6">
        {items.map((item) => (
          <Link
            key={item.id}
            href={item.href}
            className="u420-tile group relative flex min-h-[108px] flex-col justify-between overflow-hidden rounded-2xl border border-border bg-surface p-4"
          >
            {item.backdropSrc && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 overflow-hidden"
              >
                <Thumb
                  src={item.backdropSrc}
                  fallbackSrc={item.fallbackSrc}
                  alt=""
                  sizes="(max-width: 640px) 50vw, (max-width: 1280px) 33vw, 240px"
                  className="scale-110 opacity-35 blur-[2px] transition-transform duration-500 group-hover:scale-125"
                />
              </div>
            )}

            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  "linear-gradient(135deg, color-mix(in srgb, var(--surface) 92%, transparent) 0%, color-mix(in srgb, var(--surface) 64%, transparent) 58%, color-mix(in srgb, var(--brand) 18%, transparent) 100%)",
              }}
            />

            <div className="relative z-10 flex items-center justify-between gap-2">
              <span className="u420-ic grid size-9 place-items-center rounded-xl border border-border bg-chip/90 text-brand backdrop-blur-sm">
                {ICONS[item.id] ?? <FilmReelIcon width={18} height={18} />}
              </span>
              <ChevronRightIcon
                width={16}
                height={16}
                className="text-muted transition-transform duration-300 group-hover:translate-x-0.5 group-hover:text-brand"
              />
            </div>

            <div className="relative z-10 mt-3">
              <h3 className="truncate text-sm font-bold text-fg transition-colors group-hover:text-brand sm:text-[15px]">
                {item.title}
              </h3>
              <p className="mt-0.5 truncate text-xs text-muted">
                {item.count > 0 ? `${formatCount(item.count)} phim` : "Khám phá ngay"}
              </p>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
