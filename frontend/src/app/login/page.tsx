import type { Metadata } from "next";

import { LoginGateClient } from "@/components/auth/LoginGateClient";

export const metadata: Metadata = {
  title: "Đăng nhập",
  description: "Đăng nhập, đăng ký tài khoản hoặc vào xem phim ngay với tư cách Khách.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const params = await searchParams;
  const rawNext = Array.isArray(params.next) ? params.next[0] : params.next;

  return <LoginGateClient nextPath={rawNext} />;
}
