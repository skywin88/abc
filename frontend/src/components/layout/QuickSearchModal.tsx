"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";

import { SearchBox } from "@/components/layout/SearchBox";
import { useShell } from "@/components/layout/ShellContext";
import { CloseIcon } from "@/components/ui/icons";

/**
 * Hop thoai tim kiem nhanh (mo bang Ctrl+K, "/" hoac nut tim kiem tren mobile),
 * thay the cho o tim kiem co dinh tren thanh header YouTube cu.
 */
export function QuickSearchModal() {
  const { searchOpen, closeSearch } = useShell();
  const searchParams = useSearchParams();
  const urlKeyword = searchParams.get("keyword") ?? "";

  if (!searchOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Tìm kiếm phim"
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/75 px-4 pt-20 backdrop-blur-md"
    >
      <button
        type="button"
        aria-label="Đóng tìm kiếm"
        onClick={closeSearch}
        className="fixed inset-0 cursor-default"
      />

      <div className="relative z-10 w-full max-w-2xl rounded-2xl border border-border bg-surface/95 p-4 shadow-2xl">
        <div className="mb-3 flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-widest text-brand">
            Tìm kiếm nhanh
          </span>
          <button
            type="button"
            onClick={closeSearch}
            aria-label="Đóng"
            className="grid size-8 place-items-center rounded-full text-muted transition hover:bg-surface-hover hover:text-fg"
          >
            <CloseIcon width={18} height={18} />
          </button>
        </div>

        <SearchBox
          key={urlKeyword}
          initialKeyword={urlKeyword}
          autoFocus
          onSubmitted={closeSearch}
        />

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-xs text-muted">
          <span>Gõ ít nhất 2 ký tự để xem gợi ý phim & thể loại</span>
          <Link
            href="/duyet"
            onClick={closeSearch}
            className="font-medium text-brand hover:underline"
          >
            Mở bộ lọc phim →
          </Link>
        </div>
      </div>
    </div>
  );
}
