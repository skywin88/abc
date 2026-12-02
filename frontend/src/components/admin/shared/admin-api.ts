import type {
  AdInputPayload,
  AdItem,
  AdsConfig,
  AdStripConfig,
  AdminAuthState,
  AdminSecurityConfig,
  AdminSupportReplyInput,
  AdminUserDetail,
  AdminUserSummary,
  AuditEntry,
  CrawlStatus,
  DirectWarning,
  IpBanInput,
  IpBanRule,
  MovieOverride,
  MovieOverrideInput,
  PermissionMatrix,
  RbacPayload,
  SearchMovieItem,
  SiteConfig,
  StaffAccountView,
  StaffSaveInput,
  SupportTicketSummary,
  SystemNotice,
  SystemStatusData,
  UserListPage,
  UserPatchInput,
  UsersSummaryStats,
  WarnInput,
} from "./admin-types";

export class AdminApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: string[];

  constructor(message: string, status: number, code = "API_ERROR", details: string[] = []) {
    super(message);
    this.name = "AdminApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

interface Envelope<T> {
  success?: boolean;
  status?: number;
  code?: string;
  message?: string;
  details?: string[];
  data?: T;
}

export async function adminFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.body && !headers.has("content-type") && !(init.body instanceof FormData)) {
    headers.set("content-type", "application/json");
  }

  const res = await fetch(url, {
    ...init,
    cache: "no-store",
    credentials: "include",
    headers,
  });

  const parsed = (await res.json().catch(() => null)) as Envelope<T> | null;
  if (!res.ok || parsed?.success === false) {
    const msg = parsed?.message?.trim() || `Lỗi máy chủ (HTTP ${res.status}).`;
    const code = parsed?.code ?? "API_ERROR";
    const details = Array.isArray(parsed?.details) ? parsed.details : [];
    throw new AdminApiError(msg, res.status, code, details);
  }

  return (parsed?.data ?? null) as T;
}

// ------------------------------------------------------------------ Auth & Overview

export async function getAdminAuthStatus(): Promise<Omit<AdminAuthState, "loaded">> {
  return adminFetch<Omit<AdminAuthState, "loaded">>("/api/admin/auth");
}

export async function postAdminAuth(payload: {
  action: "login" | "setup";
  token?: string;
  username?: string;
  password?: string;
  displayName?: string;
}): Promise<{ actor: string; displayName: string; role: string; adminSlug?: string }> {
  return adminFetch("/api/admin/auth", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function logoutAdmin(): Promise<void> {
  await adminFetch("/api/admin/auth", { method: "DELETE" });
}

export async function getSystemStatus(): Promise<SystemStatusData> {
  return adminFetch<SystemStatusData>("/api/system/status");
}

export async function saveAdminSetting(name: string, value: string): Promise<void> {
  await adminFetch("/api/admin/settings", {
    method: "POST",
    body: JSON.stringify({ name, value }),
  });
}

export async function purgeAdminCache(cacheName = "all"): Promise<{ cleared: string[] }> {
  return adminFetch<{ cleared: string[] }>("/api/admin/cache/purge", {
    method: "POST",
    body: JSON.stringify({ cacheName }),
  });
}

export async function getAuditLogs(): Promise<AuditEntry[]> {
  return adminFetch<AuditEntry[]>("/api/admin/audit");
}

// ------------------------------------------------------------------ Users Directory, IP Bans & Support (v2)

export async function getUsersSummary(): Promise<UsersSummaryStats> {
  return adminFetch<UsersSummaryStats>("/api/admin/v2/users/summary");
}

export async function listAdminUsers(params: {
  q?: string;
  tier?: string;
  banStatus?: string;
  page?: number;
  size?: number;
}): Promise<UserListPage> {
  const sp = new URLSearchParams();
  if (params.q?.trim()) sp.set("q", params.q.trim());
  if (params.tier && params.tier !== "all") sp.set("tier", params.tier);
  if (params.banStatus && params.banStatus !== "all") sp.set("banStatus", params.banStatus);
  sp.set("page", String(params.page ?? 1));
  sp.set("size", String(params.size ?? 20));
  return adminFetch<UserListPage>(`/api/admin/v2/users?${sp.toString()}`);
}

export async function getAdminUserDetail(shortId: string): Promise<AdminUserDetail> {
  return adminFetch<AdminUserDetail>(`/api/admin/v2/users/${encodeURIComponent(shortId)}`);
}

export async function patchAdminUser(
  shortId: string,
  input: UserPatchInput,
): Promise<AdminUserSummary> {
  return adminFetch<AdminUserSummary>(`/api/admin/v2/users/${encodeURIComponent(shortId)}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export async function forceLogoutAdminUser(shortId: string): Promise<AdminUserSummary> {
  return adminFetch<AdminUserSummary>(
    `/api/admin/v2/users/${encodeURIComponent(shortId)}/force-logout`,
    { method: "POST" },
  );
}

export async function resetAdminUserPassword(
  shortId: string,
  newPassword: string,
): Promise<AdminUserSummary> {
  return adminFetch<AdminUserSummary>(
    `/api/admin/v2/users/${encodeURIComponent(shortId)}/reset-password`,
    { method: "POST", body: JSON.stringify({ newPassword }) },
  );
}

export async function sendAdminWarning(shortId: string, input: WarnInput): Promise<DirectWarning> {
  return adminFetch<DirectWarning>(`/api/admin/v2/users/${encodeURIComponent(shortId)}/warn`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function replySupportTicket(
  shortId: string,
  input: AdminSupportReplyInput,
): Promise<SupportTicketSummary> {
  return adminFetch<SupportTicketSummary>(
    `/api/admin/v2/users/${encodeURIComponent(shortId)}/support`,
    { method: "POST", body: JSON.stringify(input) },
  );
}

export async function listIpBans(): Promise<IpBanRule[]> {
  return adminFetch<IpBanRule[]>("/api/admin/v2/users/ip-bans");
}

export async function addIpBan(input: IpBanInput): Promise<IpBanRule> {
  return adminFetch<IpBanRule>("/api/admin/v2/users/ip-bans", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function deleteIpBan(id: string): Promise<void> {
  await adminFetch<void>(`/api/admin/v2/users/ip-bans/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export async function listSupportTickets(params?: {
  status?: string;
  q?: string;
}): Promise<SupportTicketSummary[]> {
  const sp = new URLSearchParams();
  if (params?.status && params.status !== "all") sp.set("status", params.status);
  if (params?.q?.trim()) sp.set("q", params.q.trim());
  const qs = sp.toString();
  return adminFetch<SupportTicketSummary[]>(
    `/api/admin/v2/users/support-tickets${qs ? `?${qs}` : ""}`,
  );
}

// ------------------------------------------------------------------ RBAC & Security (v2)

export async function getRbacSnapshot(): Promise<RbacPayload> {
  return adminFetch<RbacPayload>("/api/admin/v2/rbac");
}

export async function saveRolePermissions(
  role: string,
  permissions: PermissionMatrix,
): Promise<PermissionMatrix> {
  return adminFetch<PermissionMatrix>("/api/admin/v2/rbac/roles", {
    method: "POST",
    body: JSON.stringify({ role, permissions }),
  });
}

export async function saveStaffAccount(input: StaffSaveInput): Promise<StaffAccountView> {
  return adminFetch<StaffAccountView>("/api/admin/v2/rbac/staff", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function deleteStaffAccount(id: string): Promise<void> {
  await adminFetch<void>(`/api/admin/v2/rbac/staff/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export async function saveSecurityConfig(input: {
  adminSlug?: string;
  ipWhitelist?: string[];
  sessionTtlHours?: number;
}): Promise<AdminSecurityConfig> {
  return adminFetch<AdminSecurityConfig>("/api/admin/v2/rbac/security", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

// ------------------------------------------------------------------ Bridges (v1 endpoints)

export async function getAdminSiteConfig(): Promise<SiteConfig> {
  return adminFetch<SiteConfig>("/api/admin/site-config");
}

export async function saveAdminSiteConfig(config: SiteConfig): Promise<SiteConfig> {
  return adminFetch<SiteConfig>("/api/admin/site-config", {
    method: "POST",
    body: JSON.stringify(config),
  });
}

export async function getPublicSiteNotices(): Promise<SystemNotice[]> {
  const data = await adminFetch<{ notices?: SystemNotice[] }>("/api/site-config");
  return Array.isArray(data?.notices) ? data.notices : [];
}

export async function addSystemNotice(body: {
  title: string;
  message: string;
  target: string;
}): Promise<SystemNotice> {
  return adminFetch<SystemNotice>("/api/admin/users/notices", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function deleteSystemNotice(id: string): Promise<void> {
  await adminFetch<void>(`/api/admin/users/notices/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export async function getAdsBundle(): Promise<{ config: AdsConfig; items: AdItem[] }> {
  return adminFetch<{ config: AdsConfig; items: AdItem[] }>("/api/admin/ads");
}

export async function saveAdItem(input: AdInputPayload): Promise<AdItem> {
  return adminFetch<AdItem>("/api/admin/ads", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function saveAdsConfig(config: AdsConfig): Promise<AdsConfig> {
  return adminFetch<AdsConfig>("/api/admin/ads/config", {
    method: "POST",
    body: JSON.stringify(config),
  });
}

export async function deleteAdItem(id: string): Promise<void> {
  await adminFetch<void>(`/api/admin/ads/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export async function searchAdminMovies(
  provider: string,
  keyword: string,
): Promise<SearchMovieItem[]> {
  const sp = new URLSearchParams({ provider, keyword });
  const data = await adminFetch<{ items?: SearchMovieItem[] }>(
    `/api/admin/movies?${sp.toString()}`,
  );
  return Array.isArray(data?.items) ? data.items : [];
}

export async function getMovieOverrides(): Promise<MovieOverride[]> {
  return adminFetch<MovieOverride[]>("/api/admin/movies/overrides");
}

export async function saveMovieOverride(input: MovieOverrideInput): Promise<MovieOverride> {
  return adminFetch<MovieOverride>("/api/admin/movies/overrides", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function deleteMovieOverride(key: string): Promise<void> {
  await adminFetch<void>(`/api/admin/movies/overrides/${encodeURIComponent(key)}`, {
    method: "DELETE",
  });
}

export async function getCrawlStatus(): Promise<CrawlStatus> {
  return adminFetch<CrawlStatus>("/api/admin/crawl");
}

export async function saveCrawlConfig(input: {
  autoSyncEnabled: boolean;
  intervalMinutes?: number;
  pagesPerRun?: number;
}): Promise<CrawlStatus> {
  return adminFetch<CrawlStatus>("/api/admin/crawl/config", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function runCrawlSync(input: {
  provider: string;
  pages: number;
  slug: string;
  clearCacheFirst: boolean;
}): Promise<CrawlStatus> {
  return adminFetch<CrawlStatus>("/api/admin/crawl/run", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function getHlsRules(): Promise<AdStripConfig> {
  return adminFetch<AdStripConfig>("/api/admin/hls-rules");
}

export async function saveHlsRules(config: AdStripConfig): Promise<AdStripConfig> {
  return adminFetch<AdStripConfig>("/api/admin/hls-rules", {
    method: "PUT",
    body: JSON.stringify(config),
  });
}
