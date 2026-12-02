import type { Metadata } from "next";
import { Be_Vietnam_Pro, Playfair_Display } from "next/font/google";

import { AppShell } from "@/components/layout/AppShell";
import { api, safe } from "@/lib/api";
import "./globals.css";

const beVietnam = Be_Vietnam_Pro({
  variable: "--font-be-vietnam",
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700", "800"],
  display: "swap",
});

const playfair = Playfair_Display({
  variable: "--font-editorial",
  subsets: ["latin", "vietnamese"],
  weight: ["700", "800"],
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "RapPhim - Xem phim điện ảnh trực tuyến",
    template: "%s | RapPhim",
  },
  description:
    "Kho phim điện ảnh trực tuyến chất lượng cao: phim lẻ, phim bộ, anime và truyền hình.",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Danh muc dung chung cho sidebar va trang Duyet. Backend tat van render duoc khung.
  const [categories, countries] = await Promise.all([
    safe(api.categories(), []),
    safe(api.countries(), []),
  ]);

  return (
    <html
      lang="vi"
      className={`${beVietnam.variable} ${playfair.variable}`}
      suppressHydrationWarning
    >
      <head>
        {/* Dat giao dien sang truoc khung hinh dau tien de khong bi nhay mau khi tai lai. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `try{if(JSON.parse(localStorage.getItem("rapphim.theme"))==="light")document.documentElement.classList.add("light")}catch(e){}`,
          }}
        />
      </head>
      <body className="font-sans bg-canvas text-fg selection:bg-brand selection:text-brand-fg">
        <AppShell categories={categories} countries={countries}>
          {children}
        </AppShell>
      </body>
    </html>
  );
}
