package com.rapphim.warehouse.service.admin;

import com.rapphim.warehouse.common.PageMeta;
import com.rapphim.warehouse.service.ViewerAuthService.ViewerLibrary;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;

/**
 * Mo hinh du lieu, hang so gioi han bo nho, ngoai le va tien ich chuan hoa cho nguoi dung hop nhat.
 */
public final class AdminUsersModels {

    private AdminUsersModels() {}

    public static final int MAX_IP_HISTORY = 20;
    public static final int MAX_BLOCKED_IPS = 500;
    public static final int MAX_WARNINGS = 100;
    public static final int MAX_TICKETS = 200;
    public static final int MAX_MESSAGES = 40;
    public static final int MAX_INTERACTIONS = 30;

    public static final Set<String> VALID_BAN_STATUSES = Set.of("none", "temporary", "permanent", "shadowban");
    public static final Set<String> VALID_SEVERITIES = Set.of("info", "warning", "critical");

    public static class IpBlockedException extends RuntimeException {
        public IpBlockedException(String message) {
            super(message);
        }
    }

    public static class ViewerBannedException extends RuntimeException {
        private final String banStatus;
        private final String banExpiresAt;

        public ViewerBannedException(String message, String banStatus, String banExpiresAt) {
            super(message);
            this.banStatus = banStatus;
            this.banExpiresAt = banExpiresAt;
        }

        public String getBanStatus() {
            return banStatus;
        }

        public String getBanExpiresAt() {
            return banExpiresAt;
        }
    }

    public record IpHistoryEntry(
            String ip, String geo, String device, String os, String browser, String userAgent, String seenAt
    ) {}

    public record InteractionLog(String id, String action, String detail, String ip, String at) {}

    public record UnifiedUser(
            String shortId,
            String userId,
            String email,
            String name,
            String color,
            boolean verified,
            String tier,
            String vipExpiresAt,
            String banStatus,
            String banReason,
            String banExpiresAt,
            long sessionMinEpoch,
            long lastTokenEpoch,
            String note,
            String currentIp,
            String currentGeo,
            String currentDevice,
            String lastSeenAt,
            String createdAt,
            String updatedAt,
            List<IpHistoryEntry> ipHistory,
            List<InteractionLog> interactionLogs
    ) {
        public UnifiedUser withSessionEpoch(long minEpoch, List<InteractionLog> logs, String nowIso) {
            return new UnifiedUser(
                    shortId, userId, email, name, color, verified, tier, vipExpiresAt,
                    banStatus, banReason, banExpiresAt, minEpoch, lastTokenEpoch, note,
                    currentIp, currentGeo, currentDevice, lastSeenAt, createdAt, nowIso,
                    ipHistory, logs
            );
        }
    }

    public record UserSummaryView(
            String shortId,
            String userId,
            String email,
            String name,
            String color,
            boolean verified,
            String tier,
            boolean vipActive,
            String vipExpiresAt,
            String banStatus,
            String banReason,
            String banExpiresAt,
            String note,
            String currentIp,
            String currentGeo,
            String currentDevice,
            String lastSeenAt,
            String createdAt,
            String updatedAt
    ) {}

    public record UsersSummaryStats(
            int totalUsers,
            int verifiedCount,
            int vipCount,
            int activeVipCount,
            int bannedCount,
            int shadowbannedCount,
            int onlineRecentCount,
            int openTicketsCount,
            int unreadSupportCount,
            int blockedIpCount,
            int warningCount
    ) {}

    public record UserListPage(List<UserSummaryView> items, PageMeta meta) {}

    public record UserDetailView(
            UserSummaryView user,
            long sessionMinEpoch,
            List<IpHistoryEntry> ipHistory,
            List<InteractionLog> interactionLogs,
            ViewerLibrary library,
            List<DirectWarning> warnings,
            List<SupportTicket> supportTickets
    ) {}

    public record UserPatchInput(
            Boolean verified,
            String tier,
            String vipExpiresAt,
            Boolean clearVipExpiry,
            String banStatus,
            String banReason,
            String banExpiresAt,
            String note,
            String name
    ) {}

    public record ResetPasswordInput(String newPassword, String password) {
        public String resolvedPassword() {
            return (newPassword != null && !newPassword.isBlank()) ? newPassword : password;
        }
    }

    public record IpBanEntry(String id, String target, String reason, String createdBy, String createdAt, String expiresAt) {}

    public record IpBanInput(String target, String reason, String expiresAt) {}

    public record DirectWarning(
            String id,
            String targetShortId,
            String title,
            String message,
            String severity,
            String createdBy,
            String createdAt,
            List<String> ackedByShortIds
    ) {}

    public record WarningView(String id, String targetShortId, String title, String message, String severity, String createdAt) {}

    public record WarnInput(String title, String message, String severity) {}

    public record SupportMessage(String id, String senderType, String senderName, String content, String createdAt) {}

    public record SupportTicket(
            String id,
            String shortId,
            String userId,
            String userName,
            String userEmail,
            String subject,
            String status,
            String createdAt,
            String updatedAt,
            boolean unreadByAdmin,
            boolean unreadByUser,
            List<SupportMessage> messages
    ) {}

    public record ViewerSupportInput(String subject, String message) {}

    public record AdminSupportReplyInput(String ticketId, String message, String content, String status) {
        public String resolvedMessage() {
            return (message != null && !message.isBlank()) ? message : content;
        }
    }

    public record PulseInput(String path, String action, String detail) {}

    public record PulseResponse(
            boolean authenticated,
            String shortId,
            String tier,
            boolean vipActive,
            String vipExpiresAt,
            String banStatus,
            boolean verified,
            List<WarningView> warnings,
            int unreadSupportCount,
            long configVersion,
            String serverTime
    ) {}

    public record PersistedUsersState(
            boolean legacyMembersMigrated,
            List<UnifiedUser> users,
            List<IpBanEntry> ipBans,
            List<DirectWarning> warnings,
            List<SupportTicket> supportTickets
    ) {
        public static PersistedUsersState defaults() {
            return new PersistedUsersState(false, List.of(), List.of(), List.of(), List.of());
        }

        public PersistedUsersState normalized() {
            return new PersistedUsersState(
                    legacyMembersMigrated,
                    users == null ? List.of() : users.stream().filter(u -> u != null).toList(),
                    ipBans == null ? List.of() : ipBans.stream().filter(b -> b != null).limit(MAX_BLOCKED_IPS).toList(),
                    warnings == null ? List.of() : warnings.stream().filter(w -> w != null).limit(MAX_WARNINGS).toList(),
                    supportTickets == null ? List.of() : supportTickets.stream().filter(t -> t != null).limit(MAX_TICKETS).toList()
            );
        }

        public PersistedUsersState withUsers(List<UnifiedUser> next) {
            return new PersistedUsersState(legacyMembersMigrated, next, ipBans, warnings, supportTickets);
        }

        public PersistedUsersState withIpBans(List<IpBanEntry> next) {
            return new PersistedUsersState(legacyMembersMigrated, users, next, warnings, supportTickets);
        }

        public PersistedUsersState withWarnings(List<DirectWarning> next) {
            return new PersistedUsersState(legacyMembersMigrated, users, ipBans, next, supportTickets);
        }

        public PersistedUsersState withSupportTickets(List<SupportTicket> next) {
            return new PersistedUsersState(legacyMembersMigrated, users, ipBans, warnings, next);
        }
    }

    // ------------------------------------------------------------------ tien ich chuan hoa & cat gioi han

    public static List<InteractionLog> prependLog(List<InteractionLog> current, String action, String detail, String ip, String at) {
        List<InteractionLog> next = new ArrayList<>();
        next.add(new InteractionLog(UUID.randomUUID().toString(), action, detail, ip, at));
        if (current != null) {
            current.stream().limit(MAX_INTERACTIONS - 1).forEach(next::add);
        }
        return List.copyOf(next);
    }

    public static List<SupportMessage> appendMessage(List<SupportMessage> current, SupportMessage msg) {
        List<SupportMessage> next = new ArrayList<>(current == null ? List.of() : current);
        next.add(msg);
        while (next.size() > MAX_MESSAGES) {
            next.remove(0);
        }
        return List.copyOf(next);
    }

    public static void trimTickets(List<SupportTicket> list) {
        while (list.size() > MAX_TICKETS) {
            int closedIdx = -1;
            for (int i = list.size() - 1; i >= 0; i--) {
                if ("closed".equals(list.get(i).status())) {
                    closedIdx = i;
                    break;
                }
            }
            list.remove(closedIdx >= 0 ? closedIdx : list.size() - 1);
        }
    }

    public static int findAdminTicketIndex(List<SupportTicket> list, String shortId, String ticketId) {
        if (ticketId != null && !ticketId.isBlank()) {
            for (int i = 0; i < list.size(); i++) {
                if (list.get(i).id().equals(ticketId.trim()) && list.get(i).shortId().equals(shortId)) {
                    return i;
                }
            }
        }
        for (int i = 0; i < list.size(); i++) {
            if (list.get(i).shortId().equals(shortId) && !"closed".equals(list.get(i).status())) {
                return i;
            }
        }
        return -1;
    }

    public static String normalizeBanStatus(String raw) {
        if (raw == null || raw.isBlank()) {
            return "none";
        }
        String clean = raw.trim().toLowerCase(Locale.ROOT);
        if (!VALID_BAN_STATUSES.contains(clean)) {
            throw new IllegalArgumentException("Trạng thái khoá không hợp lệ: " + raw);
        }
        return clean;
    }

    public static String cleanIsoOrNull(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        try {
            return Instant.parse(raw.trim()).toString();
        } catch (RuntimeException ex) {
            throw new IllegalArgumentException("Định dạng thời gian ISO không hợp lệ: " + raw);
        }
    }

    public static String cleanIsoOrNullQuiet(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        try {
            return Instant.parse(raw.trim()).toString();
        } catch (RuntimeException ex) {
            return null;
        }
    }

    public static String cleanText(String raw, int maxLen, String fallback) {
        if (raw == null) {
            return fallback;
        }
        String trimmed = raw.trim();
        if (trimmed.isEmpty()) {
            return fallback;
        }
        return trimmed.length() > maxLen ? trimmed.substring(0, maxLen) : trimmed;
    }
}
