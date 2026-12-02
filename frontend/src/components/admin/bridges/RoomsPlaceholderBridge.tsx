"use client";

import Link from "next/link";

import { ThinWatchTogetherIcon } from "@/components/ui/icons";

import { ExternalLinkIcon } from "../shared/AdminIcons";

export function RoomsPlaceholderBridge() {
  return (
    <section className="max-w-3xl space-y-4 rounded-2xl border border-border bg-surface/80 p-6">
      <div className="flex items-start gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-brand/15 text-brand">
          <ThinWatchTogetherIcon width={22} height={22} />
        </span>
        <div>
          <span className="rounded-full bg-brand/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-brand">
            Lộ trình Pha 3
          </span>
          <h2 className="mt-1.5 text-base font-bold text-fg">
            Kiểm soát Xem Chung & Cộng đồng sẽ được mở khóa ở Pha 3
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            Phân hệ này đang được giữ sạch theo nguyên tắc không đặt nút điều khiển giả trước khi có tầng xử lý backend tương ứng. Ở Pha 3, bạn sẽ theo dõi được danh sách phòng đang phát, đóng phòng vi phạm, duyệt bình luận và xử lý báo cáo lỗi từ người xem.
          </p>
        </div>
      </div>

      <div className="grid gap-2.5 rounded-xl border border-border bg-canvas/60 p-4 text-xs text-muted sm:grid-cols-3">
        <div>
          <p className="font-semibold text-fg">Giám sát Phòng Xem Chung</p>
          <p className="mt-0.5">Xem số người đang xem đồng bộ & đóng phòng vi phạm.</p>
        </div>
        <div>
          <p className="font-semibold text-fg">Bình luận & Đánh giá</p>
          <p className="mt-0.5">Kiểm duyệt nội dung bình luận trên từng tập phim.</p>
        </div>
        <div>
          <p className="font-semibold text-fg">Báo lỗi link hỏng</p>
          <p className="mt-0.5">Nhận và đánh dấu xử lý các báo cáo lỗi phát video.</p>
        </div>
      </div>

      <div>
        <Link
          href="/xem-chung"
          className="inline-flex items-center gap-1.5 rounded-full border border-border bg-chip px-4 py-2 text-xs font-semibold text-fg transition hover:border-brand/40 hover:bg-chip-hover"
        >
          <ExternalLinkIcon width={14} height={14} />
          <span>Mở sảnh Xem Chung phía người dùng</span>
        </Link>
      </div>
    </section>
  );
}
