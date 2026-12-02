/* Lucian UX/UI Prompt #418 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#418 */
"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { useSiteRuntime } from "@/components/ads/SiteRuntimeProvider";
import { CloseIcon, FilmReelIcon } from "@/components/ui/icons";

type SupportTopicId = "contact" | "terms" | "privacy" | "dmca";

interface SupportTopic {
  id: SupportTopicId;
  label: string;
  title: string;
  paragraphs: string[];
}

const CATEGORY_LINKS = [
  { href: "/danh-sach/phim-le", label: "Phim lẻ" },
  { href: "/danh-sach/phim-bo", label: "Phim bộ" },
  { href: "/kham-pha", label: "Thịnh hành" },
  { href: "/danh-sach/phim-vietsub", label: "Phim Vietsub" },
  { href: "/duyet", label: "Mới cập nhật" },
];

const GENRE_LINKS = [
  { href: "/the-loai/hanh-dong", label: "Hành động" },
  { href: "/the-loai/tinh-cam", label: "Tình cảm" },
  { href: "/the-loai/kinh-di", label: "Kinh dị" },
  { href: "/the-loai/hai-huoc", label: "Hài hước" },
  { href: "/danh-sach/hoat-hinh", label: "Hoạt hình" },
];

const MOBILE_LINKS = [
  { href: "/danh-sach/phim-le", label: "Phim lẻ" },
  { href: "/danh-sach/phim-bo", label: "Phim bộ" },
  { href: "/kham-pha", label: "Xu hướng" },
  { href: "/duyet", label: "Kho phim" },
  { href: "/the-loai/hanh-dong", label: "Hành động" },
];

const SUPPORT_TOPICS: SupportTopic[] = [
  {
    id: "contact",
    label: "Liên hệ",
    title: "Liên hệ & Hỗ trợ",
    paragraphs: [
      "Mọi góp ý về trải nghiệm phát video, báo lỗi tập phim hoặc yêu cầu hợp tác xin gửi về ban quản trị thông qua trang Quản trị hệ thống hoặc kênh hỗ trợ nội bộ.",
      "Đội ngũ vận hành tiếp nhận và phản hồi các yêu cầu kỹ thuật trong vòng 24–48 giờ làm việc.",
    ],
  },
  {
    id: "terms",
    label: "Điều khoản sử dụng",
    title: "Điều khoản sử dụng",
    paragraphs: [
      "Người dùng truy cập nền tảng cho mục đích giải trí cá nhân, phi thương mại và cam kết không khai thác tự động gây quá tải hạ tầng.",
      "Các tính năng đồng bộ hồ sơ, lịch sử xem và phòng xem chung được cung cấp theo trạng thái hiện có nhằm tối ưu trải nghiệm xem phim.",
    ],
  },
  {
    id: "privacy",
    label: "Chính sách bảo mật",
    title: "Chính sách bảo mật",
    paragraphs: [
      "Dữ liệu tùy chọn giao diện, lịch sử xem và danh sách đã lưu được giữ cục bộ trên trình duyệt hoặc gắn với tài khoản thành viên bạn đăng nhập.",
      "Hệ thống không bán hoặc chia sẻ thông tin cá nhân của người xem cho bên thứ ba.",
    ],
  },
  {
    id: "dmca",
    label: "DMCA",
    title: "Thông báo bản quyền (DMCA)",
    paragraphs: [
      "Nền tảng tổng hợp chỉ mục và luồng phát từ các nguồn công khai hoặc kho cá nhân do người vận hành cấu hình; không lưu trữ nội dung trên máy chủ.",
      "Nếu phát hiện nội dung cần gỡ bỏ hoặc điều chỉnh quyền hiển thị, chủ sở hữu bản quyền có thể gửi yêu cầu kèm đường dẫn chi tiết qua mục Liên hệ để được xử lý kịp thời.",
    ],
  },
];

/**
 * Chan trang toan cuc theo phong cach Lucian #418:
 * - Desktop: 4 cot (Thuong hieu + mang xa hoi, Danh muc, The loai, Ho tro) + thanh ban quyen.
 * - Mobile: gon nhe (logo + 1 hang lien ket + ban quyen) nam phia tren thanh dieu huong noi.
 */
export function SiteFooter() {
  const { site } = useSiteRuntime();
  const [activeTopic, setActiveTopic] = useState<SupportTopic | null>(null);
  const year = new Date().getFullYear();

  useEffect(() => {
    if (!activeTopic) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setActiveTopic(null);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeTopic]);

  return (
    <footer className="ux mt-10 border-t border-border bg-surface/65 backdrop-blur-md">
      <div className="mx-auto max-w-[1600px] px-5 py-8 sm:px-8 lg:px-12">
        {/* Giao dien Desktop (>= md): 4 cot */}
        <div className="hidden gap-8 md:grid md:grid-cols-4">
          {/* Cot 1: Thuong hieu + mo ta ngan + mang xa hoi */}
          <div className="space-y-4">
            <Link
              href="/"
              className="inline-flex items-center gap-2.5 text-fg transition hover:opacity-90"
            >
              <span className="grid size-8 shrink-0 place-items-center overflow-hidden rounded-xl bg-brand text-brand-fg shadow-md shadow-brand/20">
                {site.logoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={site.logoUrl} alt={site.siteName} className="size-full object-cover" />
                ) : (
                  <FilmReelIcon width={18} height={18} />
                )}
              </span>
              <span className="text-base font-extrabold uppercase tracking-[0.18em] text-fg">
                {site.siteName}
              </span>
            </Link>

            <p className="max-w-xs text-xs leading-relaxed text-muted">
              {site.siteSlogan ||
                "Trải nghiệm xem phim điện ảnh mượt mà, chất lượng cao và hỗ trợ phòng xem chung."}
            </p>

            <ul className="u418-so flex list-none items-center gap-1 p-0" aria-label="Mạng xã hội">
              <li>
                <button
                  type="button"
                  onClick={() => setActiveTopic(SUPPORT_TOPICS[0])}
                  aria-label="Facebook"
                  className="fb"
                >
                  <svg viewBox="0 0 24 24" className="size-4 fill-current" aria-hidden="true">
                    <path d="M13.5 22v-8h2.7l.4-3h-3.1V9.1c0-.9.3-1.5 1.6-1.5h1.6V5c-.3 0-1.3-.1-2.4-.1-2.4 0-4 1.4-4 4.1V11H8v3h2.3v8h3.2z" />
                  </svg>
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => setActiveTopic(SUPPORT_TOPICS[0])}
                  aria-label="YouTube"
                  className="yt"
                >
                  <svg viewBox="0 0 24 24" className="size-4 fill-current" aria-hidden="true">
                    <path d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.5 12 3.5 12 3.5s-7.5 0-9.4.6A3 3 0 0 0 .5 6.2C0 8.1 0 12 0 12s0 3.9.5 5.8a3 3 0 0 0 2.1 2.1c1.9.6 9.4.6 9.4.6s7.5 0 9.4-.6a3 3 0 0 0 2.1-2.1C24 15.9 24 12 24 12s0-3.9-.5-5.8zM9.6 15.6V8.4L15.8 12l-6.2 3.6z" />
                  </svg>
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => setActiveTopic(SUPPORT_TOPICS[0])}
                  aria-label="Telegram"
                  className="tg"
                >
                  <svg viewBox="0 0 24 24" className="size-4 fill-current" aria-hidden="true">
                    <path d="M21.9 4.2 18.7 19c-.2 1.1-.9 1.3-1.8.8l-5-3.7-2.4 2.3c-.3.3-.5.5-1 .5l.4-5.1 9.3-8.4c.4-.4-.1-.6-.6-.2L6.1 12.5 1.2 11c-1.1-.3-1.1-1.1.2-1.6l19.1-7.4c.9-.3 1.7.2 1.4 2.2z" />
                  </svg>
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => setActiveTopic(SUPPORT_TOPICS[0])}
                  aria-label="X"
                  className="x"
                >
                  <svg viewBox="0 0 24 24" className="size-3.5 fill-current" aria-hidden="true">
                    <path d="M18.9 1.2h3.7l-8 9.2L24 22.8h-7.4l-5.8-7.6-6.6 7.6H.5l8.6-9.8L0 1.2h7.6l5.2 6.9 6.1-6.9zM17.6 20.6h2L6.5 3.2H4.3l13.3 17.4z" />
                  </svg>
                </button>
              </li>
            </ul>
          </div>

          {/* Cot 2: Danh muc */}
          <nav aria-label="Danh mục phim">
            <h3 className="mb-3 text-xs font-bold uppercase tracking-[0.14em] text-fg">
              DANH MỤC
            </h3>
            <ul className="space-y-2.5 text-[13px]">
              {CATEGORY_LINKS.map((item) => (
                <li key={item.href}>
                  <Link href={item.href} className="u418-link">
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          {/* Cot 3: The loai */}
          <nav aria-label="Thể loại phim">
            <h3 className="mb-3 text-xs font-bold uppercase tracking-[0.14em] text-fg">
              THỂ LOẠI
            </h3>
            <ul className="space-y-2.5 text-[13px]">
              {GENRE_LINKS.map((item) => (
                <li key={item.href}>
                  <Link href={item.href} className="u418-link">
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          {/* Cot 4: Ho tro */}
          <nav aria-label="Hỗ trợ và pháp lý">
            <h3 className="mb-3 text-xs font-bold uppercase tracking-[0.14em] text-fg">
              HỖ TRỢ
            </h3>
            <ul className="space-y-2.5 text-[13px]">
              {SUPPORT_TOPICS.map((topic) => (
                <li key={topic.id}>
                  <button
                    type="button"
                    onClick={() => setActiveTopic(topic)}
                    className="u418-link cursor-pointer bg-transparent p-0 text-left"
                  >
                    {topic.label}
                  </button>
                </li>
              ))}
            </ul>
          </nav>
        </div>

        {/* Giao dien Mobile (< md): gon nhe */}
        <div className="space-y-4 md:hidden">
          <div className="flex items-center justify-between gap-3">
            <Link href="/" className="inline-flex items-center gap-2 text-fg">
              <span className="grid size-7 shrink-0 place-items-center overflow-hidden rounded-lg bg-brand text-brand-fg">
                {site.logoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={site.logoUrl} alt={site.siteName} className="size-full object-cover" />
                ) : (
                  <FilmReelIcon width={16} height={16} />
                )}
              </span>
              <span className="text-sm font-extrabold uppercase tracking-[0.16em] text-fg">
                {site.siteName}
              </span>
            </Link>
            <button
              type="button"
              onClick={() => setActiveTopic(SUPPORT_TOPICS[0])}
              className="text-xs font-semibold text-brand hover:underline"
            >
              Liên hệ &amp; DMCA
            </button>
          </div>

          <nav
            aria-label="Liên kết nhanh chân trang"
            className="no-scrollbar flex items-center gap-4 overflow-x-auto text-xs text-muted"
          >
            {MOBILE_LINKS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="u418-link shrink-0 whitespace-nowrap py-0.5"
              >
                {item.label}
              </Link>
            ))}
          </nav>
        </div>

        {/* Thanh ban quyen & mien tru trach nhiem */}
        <div className="mt-7 flex flex-col gap-2 border-t border-border pt-4 text-xs text-muted sm:flex-row sm:items-center sm:justify-between">
          <span>
            © {year} {site.siteName}. Bảo lưu mọi quyền.
          </span>
          <span>Không lưu trữ nội dung trên máy chủ.</span>
        </div>
      </div>

      {/* Hop thoai thong tin ho tro / phap ly nhe */}
      {activeTopic && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="footer-support-title"
          className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <button
            type="button"
            aria-label="Đóng hộp thoại"
            onClick={() => setActiveTopic(null)}
            className="fixed inset-0 cursor-default"
          />
          <div className="relative z-10 w-full max-w-md rounded-2xl border border-border bg-surface p-5 shadow-2xl">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 id="footer-support-title" className="text-base font-bold text-fg">
                {activeTopic.title}
              </h2>
              <button
                type="button"
                onClick={() => setActiveTopic(null)}
                aria-label="Đóng"
                className="grid size-8 place-items-center rounded-full text-muted transition hover:bg-surface-hover hover:text-fg"
              >
                <CloseIcon width={17} height={17} />
              </button>
            </div>

            <div className="space-y-3 text-sm leading-6 text-muted">
              {activeTopic.paragraphs.map((text, idx) => (
                <p key={idx}>{text}</p>
              ))}
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
              <div className="flex flex-wrap gap-1.5">
                {SUPPORT_TOPICS.map((topic) => (
                  <button
                    key={topic.id}
                    type="button"
                    onClick={() => setActiveTopic(topic)}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                      topic.id === activeTopic.id
                        ? "bg-brand text-brand-fg"
                        : "bg-chip text-muted hover:bg-chip-hover hover:text-fg"
                    }`}
                  >
                    {topic.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setActiveTopic(null)}
                className="rounded-full bg-chip px-3.5 py-1.5 text-xs font-semibold text-fg transition hover:bg-chip-hover"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}
    </footer>
  );
}
