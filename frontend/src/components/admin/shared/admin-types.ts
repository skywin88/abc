import type {
  AdItem,
  AdsConfig,
  MovieOverride,
  SiteConfig,
  SystemNotice,
} from "@/components/ads/SiteRuntimeProvider";
import type { AdStripConfig } from "@/lib/ad-strip-config";
import type { FavoriteEntry, HistoryEntry, SearchEntry } from "@/lib/library";
import type { AdminPermissions, AdminRole } from "@/lib/admin-auth";

export type {
  AdItem,
  AdsConfig,
  AdStripConfig,
  AdminPermissions,
  AdminRole,
  MovieOverride,
  SiteConfig,
  SystemNotice,
};

export type AdminWorkspaceId =
  | "overview"
  | "studio"
  | "ads"
  | "movies"
  | "streaming"
  | "rooms"
  | "users"
  | "system";

export type AdminAction = "view" | "create" | "edit" | "delete";

export interface AdminAuthUser {
  actor: string;
  displayName: string;
  role: AdminRole;
  permissions: AdminPermissions;
}

export interface AdminAuthState {
  loaded: boolean;
  authenticated: boolean;
  user: AdminAuthUser | null;
  needsSetup: boolean;
  tokenConfigured: boolean;
  writable: boolean;
  adminSlug: string;
  sessionTtlHours?: number;
  ipWhitelistCount?: number;
}

export function hasAdminPerm(
  user: AdminAuthUser | null | undefined,
  moduleId: AdminWorkspaceId | string,
  action: AdminAction = "view",
): boolean {
  if (!user) return false;
  const list = user.permissions?.[moduleId];
  if (Array.isArray(list) && list.includes(action)) {
    return true;
  }
  return user.role === "super_admin" || user.role === "superadmin";
}

export function roleDisplayLabel(role: string | null | undefined): string {
  switch (role) {
    case "super_admin":
    case "superadmin":
      return "Super Admin";
    case "content_admin":
    case "admin":
      return "Quản trị Nội dung";
    case "ad_manager":
      return "Quản lý Quảng cáo";
    case "moderator":
      return "Điều phối viên";
    case "uploader":
    case "editor":
      return "Biên tập / Uploader";
    default:
      return role || "Nhân sự";
  }
}

export interface SystemStatusData {
  providers: string[];
  builtInCount: number;
  customCount: number;
  customEnabledCount: number;
  tmdbConfigured: boolean;
  tmdbKeyShape: string;
  homelabConfigured: boolean;
  adminConfigured: boolean;
}

export interface AuditEntry {
  at: string;
  action: string;
  target: string;
  actor: string;
  agent: string;
  ok: boolean;
  detail: string | null;
}

export interface UsersSummaryStats {
  totalUsers: number;
  verifiedCount: number;
  vipCount: number;
  activeVipCount: number;
  bannedCount: number;
  shadowbannedCount: number;
  onlineRecentCount: number;
  openTicketsCount: number;
  unreadSupportCount: number;
  blockedIpCount: number;
  warningCount: number;
}

export type BanStatus = "none" | "temporary" | "permanent" | "shadowban";
export type UserTier = "free" | "vip";
export type WarningSeverity = "info" | "warning" | "critical";

export interface AdminUserSummary {
  shortId: string;
  userId: string;
  email: string;
  name: string;
  color: string;
  verified: boolean;
  tier: UserTier;
  vipActive: boolean;
  vipExpiresAt: string | null;
  banStatus: BanStatus;
  banReason: string;
  banExpiresAt: string | null;
  note: string;
  currentIp: string | null;
  currentGeo: string | null;
  currentDevice: string | null;
  lastSeenAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PageMeta {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
}

export interface UserListPage {
  items: AdminUserSummary[];
  meta: PageMeta;
}

export interface IpHistoryEntry {
  ip: string;
  geo: string;
  device: string;
  os: string;
  browser: string;
  userAgent: string;
  seenAt: string;
}

export interface InteractionLog {
  id: string;
  action: string;
  detail: string;
  ip: string;
  at: string;
}

export interface ViewerLibrarySnapshot {
  favorites: FavoriteEntry[];
  history: HistoryEntry[];
  searches: SearchEntry[];
  positions: Record<string, number>;
  updatedAt: string | null;
}

export interface DirectWarning {
  id: string;
  targetShortId: string;
  title: string;
  message: string;
  severity: WarningSeverity;
  createdBy: string;
  createdAt: string;
  ackedByShortIds: string[];
}

export interface SupportMessage {
  id: string;
  senderType: "viewer" | "admin" | string;
  senderName: string;
  content: string;
  createdAt: string;
}

export interface SupportTicketSummary {
  id: string;
  shortId: string;
  userId: string;
  userName: string;
  userEmail: string;
  subject: string;
  status: "open" | "replied" | "closed" | string;
  createdAt: string;
  updatedAt: string;
  unreadByAdmin: boolean;
  unreadByUser: boolean;
  messages: SupportMessage[];
}

export interface AdminUserDetail {
  user: AdminUserSummary;
  sessionMinEpoch: number;
  ipHistory: IpHistoryEntry[];
  interactionLogs: InteractionLog[];
  library: ViewerLibrarySnapshot;
  warnings: DirectWarning[];
  supportTickets: SupportTicketSummary[];
}

export interface UserPatchInput {
  verified?: boolean;
  tier?: UserTier;
  vipExpiresAt?: string | null;
  clearVipExpiry?: boolean;
  banStatus?: BanStatus;
  banReason?: string;
  banExpiresAt?: string | null;
  note?: string;
  name?: string;
}

export interface IpBanRule {
  id: string;
  target: string;
  reason: string;
  createdBy: string;
  createdAt: string;
  expiresAt: string | null;
}

export interface IpBanInput {
  target: string;
  reason?: string;
  expiresAt?: string | null;
}

export interface WarnInput {
  title?: string;
  message: string;
  severity?: WarningSeverity;
}

export interface AdminSupportReplyInput {
  ticketId?: string;
  message: string;
  status?: "replied" | "closed";
}

export type PermissionMatrix = Record<string, Record<string, boolean>>;

export interface StaffAccountView {
  id: string;
  username: string;
  displayName: string;
  role: string;
  legacyRole: string;
  enabled: boolean;
  customPermissions: PermissionMatrix | null;
  effectivePermissions: PermissionMatrix;
  createdAt: string;
}

export interface StaffSaveInput {
  id?: string;
  username: string;
  displayName?: string;
  role?: string;
  password?: string;
  enabled?: boolean;
  customPermissions?: PermissionMatrix | null;
}

export interface AdminSecurityConfig {
  adminSlug: string;
  ipWhitelist: string[];
  sessionTtlHours: number;
}

export interface RbacPayload {
  actor: string;
  currentRole: string;
  rolePermissions: Record<string, PermissionMatrix>;
  staff: StaffAccountView[];
  security: AdminSecurityConfig;
  modules: string[];
  actions: string[];
  roles: string[];
}

export interface CrawlStatus {
  autoSyncEnabled: boolean;
  intervalMinutes: number;
  pagesPerRun: number;
  lastRunAt: string | null;
  lastStatus: string;
  lastSummary: string;
}

export interface SearchMovieItem {
  slug: string;
  name: string;
  originName: string | null;
  posterUrl: string | null;
  year: number | null;
  provider: string;
}

export interface AdInputPayload {
  id?: string;
  title: string;
  placement: AdItem["placement"];
  mediaType: AdItem["mediaType"];
  mediaUrl: string;
  mobileMediaUrl: string;
  targetUrl: string;
  htmlContent: string;
  vastUrl: string;
  animationPreset: AdItem["animationPreset"];
  deviceTarget: AdItem["deviceTarget"];
  isActive: boolean;
  priority: number;
  allowClose: boolean;
  openInNewTab: boolean;
  skipDelaySeconds: number;
  cooldownMinutes: number;
  startAt: string | null;
  endAt: string | null;
  excludePaths: string;
  ctaText: string;
  badgeLabel: string;
  widthPx: number | null;
  heightPx: number | null;
}

export interface MovieOverrideInput {
  provider: string;
  slug: string;
  hidden: boolean;
  featured: boolean;
  badge: string;
  customTitle: string;
  customPoster: string;
  notice: string;
}
