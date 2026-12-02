import type { Metadata } from "next";

import { AdminRoot } from "@/components/admin/shell/AdminRoot";

export const metadata: Metadata = {
  title: {
    absolute: "Quản trị hệ thống | RapPhim",
  },
  description:
    "Trung tâm điều hành RapPhim: tổng quan hệ thống, quản lý người dùng, RBAC, quảng cáo, kho phim và bảo mật.",
};

export default function AdminPage() {
  return <AdminRoot />;
}
