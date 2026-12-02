package com.rapphim.warehouse.service.admin;

import com.rapphim.warehouse.common.PageMeta;
import com.rapphim.warehouse.config.AdminProperties;
import com.rapphim.warehouse.exception.ResourceNotFoundException;
import com.rapphim.warehouse.exception.UnauthorizedException;
import com.rapphim.warehouse.service.AdminStateService;
import com.rapphim.warehouse.service.ViewerAuthService;
import com.rapphim.warehouse.service.ViewerAuthService.ViewerAccount;
import com.rapphim.warehouse.service.ViewerAuthService.ViewerLibrary;
import com.rapphim.warehouse.service.admin.AdminUsersModels.AdminSupportReplyInput;
import com.rapphim.warehouse.service.admin.AdminUsersModels.DirectWarning;
import com.rapphim.warehouse.service.admin.AdminUsersModels.InteractionLog;
import com.rapphim.warehouse.service.admin.AdminUsersModels.IpBanEntry;
import com.rapphim.warehouse.service.admin.AdminUsersModels.IpBanInput;
import com.rapphim.warehouse.service.admin.AdminUsersModels.IpBlockedException;
import com.rapphim.warehouse.service.admin.AdminUsersModels.IpHistoryEntry;
import com.rapphim.warehouse.service.admin.AdminUsersModels.PersistedUsersState;
import com.rapphim.warehouse.service.admin.AdminUsersModels.PulseInput;
import com.rapphim.warehouse.service.admin.AdminUsersModels.PulseResponse;
import com.rapphim.warehouse.service.admin.AdminUsersModels.SupportTicket;
import com.rapphim.warehouse.service.admin.AdminUsersModels.UnifiedUser;
import com.rapphim.warehouse.service.admin.AdminUsersModels.UserDetailView;
import com.rapphim.warehouse.service.admin.AdminUsersModels.UserListPage;
import com.rapphim.warehouse.service.admin.AdminUsersModels.UserPatchInput;
import com.rapphim.warehouse.service.admin.AdminUsersModels.UserSummaryView;
import com.rapphim.warehouse.service.admin.AdminUsersModels.UsersSummaryStats;
import com.rapphim.warehouse.service.admin.ClientMetaParser.ParsedClient;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Service;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.concurrent.TimeUnit;

import static com.rapphim.warehouse.service.admin.AdminUsersModels.cleanIsoOrNull;
import static com.rapphim.warehouse.service.admin.AdminUsersModels.cleanText;
import static com.rapphim.warehouse.service.admin.AdminUsersModels.normalizeBanStatus;
import static com.rapphim.warehouse.service.admin.AdminUsersModels.prependLog;
import static com.rapphim.warehouse.service.admin.AdminUsersModeration.checkHardBan;
import static com.rapphim.warehouse.service.admin.AdminUsersModeration.isCurrentlyHardBanned;
import static com.rapphim.warehouse.service.admin.AdminUsersModeration.isVipCurrentlyActive;
import static com.rapphim.warehouse.service.admin.AdminUsersModeration.isWithinWindow;
import static com.rapphim.warehouse.service.admin.AdminUsersStore.findByUserId;
import static com.rapphim.warehouse.service.admin.AdminUsersStore.findByUserIdOrEmail;
import static com.rapphim.warehouse.service.admin.AdminUsersStore.nextStrictEpoch;
import static com.rapphim.warehouse.service.admin.AdminUsersStore.upsertUser;

/**
 * Quan ly danh ba nguoi dung hop nhat, theo doi IP/thiet bi, chan IP/Subnet,
 * canh bao truc tiep, hop thoai ho tro va dong bo VIP luu trong {@code admin-users.json}.
 */
@Service
public class AdminUsersService {

    private static final Logger log = LoggerFactory.getLogger(AdminUsersService.class);
    private static final long ONLINE_WINDOW_MS = TimeUnit.MINUTES.toMillis(5);
    private static final long HEARTBEAT_PERSIST_WINDOW_MS = TimeUnit.MINUTES.toMillis(5);

    private final ViewerAuthService viewerAuthService;
    private final ObjectProvider<AdminStateService> adminStateProvider;
    private final AdminUsersStore store;

    private volatile PersistedUsersState state;

    public AdminUsersService(AdminProperties adminProperties,
                             ObjectMapper mapper,
                             @Lazy ViewerAuthService viewerAuthService) {
        this(adminProperties, mapper, viewerAuthService, null);
    }

    @Autowired
    public AdminUsersService(AdminProperties adminProperties,
                             ObjectMapper mapper,
                             @Lazy ViewerAuthService viewerAuthService,
                             ObjectProvider<AdminStateService> adminStateProvider) {
        this.viewerAuthService = viewerAuthService;
        this.adminStateProvider = adminStateProvider;
        this.store = new AdminUsersStore(adminProperties, mapper);
        this.state = initializeState();
    }

    // ------------------------------------------------------------------ dong bo tu ViewerAuthService

    public synchronized void onViewerRegistered(ViewerAccount account, String ip, String ua, String cfCountry) {
        if (account == null) return;
        String now = Instant.now().toString();
        ParsedClient client = ClientMetaParser.parse(ip, ua, cfCountry);
        List<UnifiedUser> next = new ArrayList<>(state.users());
        UnifiedUser existing = findByUserIdOrEmail(next, account.id(), account.email());
        UnifiedUser created = existing != null
                ? mergeTracking(existing, account.displayName(), account.color(), client, "register", "Đăng ký tài khoản", now, 0L)
                : store.newUnifiedUser(next, account.id(), account.email(), account.displayName(), account.color(), client, now);
        upsertUser(next, created);
        persistAndSwap(state.withUsers(List.copyOf(next)));
    }

    public synchronized void onViewerLoggedIn(ViewerAccount account, long tokenEpochMs, String ip, String ua, String cfCountry) {
        if (account == null) return;
        String now = Instant.now().toString();
        ParsedClient client = ClientMetaParser.parse(ip, ua, cfCountry);
        List<UnifiedUser> next = new ArrayList<>(state.users());
        UnifiedUser target = store.ensureAccountEntry(next, account, now);
        UnifiedUser updated = mergeTracking(target, account.displayName(), account.color(),
                client, "login", "Đăng nhập thành công", now, tokenEpochMs);
        upsertUser(next, updated);
        persistAndSwap(state.withUsers(List.copyOf(next)));
    }

    public synchronized void onViewerProfileUpdated(ViewerAccount account) {
        if (account == null) return;
        List<UnifiedUser> next = new ArrayList<>(state.users());
        UnifiedUser existing = findByUserIdOrEmail(next, account.id(), account.email());
        if (existing == null) return;
        String now = Instant.now().toString();
        List<InteractionLog> logs = prependLog(existing.interactionLogs(), "profile_update",
                "Cập nhật tên: " + account.displayName(), existing.currentIp(), now);
        upsertUser(next, copyUserMetadata(existing, account.email(), account.displayName(), account.color(),
                existing.verified(), existing.tier(), existing.vipExpiresAt(), existing.banStatus(),
                existing.banReason(), existing.banExpiresAt(), existing.note(), existing.lastSeenAt(), now, logs));
        persistAndSwap(state.withUsers(List.copyOf(next)));
    }

    public synchronized void recordLibrarySync(String userId, String ip) {
        UnifiedUser existing = findByUserId(state.users(), userId);
        if (existing == null) return;
        String now = Instant.now().toString();
        String cleanIp = ip != null ? ClientMetaParser.normalizeIp(ip) : existing.currentIp();
        List<UnifiedUser> next = new ArrayList<>(state.users());
        List<InteractionLog> logs = prependLog(existing.interactionLogs(), "library_sync", "Đồng bộ thư viện", cleanIp, now);
        upsertUser(next, copyUserMetadata(existing, existing.email(), existing.name(), existing.color(),
                existing.verified(), existing.tier(), existing.vipExpiresAt(), existing.banStatus(),
                existing.banReason(), existing.banExpiresAt(), existing.note(), now, now, logs));
        persistAndSwap(state.withUsers(List.copyOf(next)));
    }

    // ------------------------------------------------------------------ kiem tra IP ban, ban tai khoan & VIP

    public boolean isIpBlocked(String ip) {
        return AdminUsersModeration.isIpBlocked(state.ipBans(), ip);
    }

    public void assertIpNotBlocked(String ip) {
        if (isIpBlocked(ip)) {
            throw new IpBlockedException("Địa chỉ IP của bạn đang bị chặn truy cập hệ thống.");
        }
    }

    public void assertAccountNotBanned(String userId) {
        UnifiedUser user = findByUserId(state.users(), userId);
        if (user != null) checkHardBan(user);
    }

    public void assertViewerSessionValid(String userId, long tokenIssuedAtMs) {
        UnifiedUser user = findByUserId(state.users(), userId);
        if (user == null) return;
        checkHardBan(user);
        if (user.sessionMinEpoch() > 0 && tokenIssuedAtMs < user.sessionMinEpoch()) {
            throw new UnauthorizedException("Phiên đăng nhập đã bị thu hồi. Vui lòng đăng nhập lại.");
        }
    }

    public long sessionMinEpochForUser(String userId) {
        UnifiedUser user = findByUserId(state.users(), userId);
        return user != null ? user.sessionMinEpoch() : 0L;
    }

    public boolean isViewerVipActive(String viewerToken) {
        if (viewerToken == null || viewerToken.isBlank()) return false;
        String userId = viewerAuthService.resolveUserIdIfValid(viewerToken);
        if (userId == null) return false;
        UnifiedUser user = findByUserId(state.users(), userId);
        return user != null && isVipCurrentlyActive(user) && !isCurrentlyHardBanned(user);
    }

    // ------------------------------------------------------------------ Pulse, Canh bao & Ho tro (Viewer)

    public synchronized PulseResponse pulse(String userId, PulseInput input, String ip, String ua, String cfCountry) {
        assertIpNotBlocked(ip);
        long cfgVersion = resolveConfigVersion();
        String now = Instant.now().toString();
        if (userId == null || userId.isBlank()) {
            return new PulseResponse(false, null, "free", false, null, "none", false,
                    AdminUsersModeration.unreadWarningsFor(state.warnings(), "all"), 0, cfgVersion, now);
        }
        boolean newlyCreated = false;
        List<UnifiedUser> next = new ArrayList<>(state.users());
        UnifiedUser user = findByUserId(next, userId);
        if (user == null) {
            ViewerAccount acc = viewerAuthService.snapshotAccounts().stream()
                    .filter(a -> a.id().equals(userId)).findFirst().orElse(null);
            if (acc == null) throw new UnauthorizedException("Phiên đăng nhập không hợp lệ.");
            user = store.ensureAccountEntry(next, acc, now);
            newlyCreated = true;
        }
        checkHardBan(user);

        ParsedClient client = ClientMetaParser.parse(ip, ua, cfCountry);
        String action = input != null && input.action() != null && !input.action().isBlank()
                ? cleanText(input.action(), 40, "") : null;
        String detail = input != null ? cleanText(input.detail(), 160,
                input.path() != null ? cleanText(input.path(), 160, "") : "") : "";

        boolean clientUnchanged = Objects.equals(user.currentIp(), client.ip())
                && Objects.equals(user.currentGeo(), client.geo())
                && Objects.equals(user.currentDevice(), client.device());
        boolean isRoutineHeartbeat = (action == null || action.isEmpty());
        boolean recentLastSeen = isWithinWindow(user.lastSeenAt(), HEARTBEAT_PERSIST_WINDOW_MS);

        UnifiedUser active = user;
        // Giam ghi dia dinh ky 45s neu IP/thiet bi khong doi, khong co action rieng va lastSeenAt < 5 phut
        if (newlyCreated || !clientUnchanged || !isRoutineHeartbeat || !recentLastSeen) {
            active = mergeTracking(user, user.name(), user.color(), client, action, detail, now, 0L);
            upsertUser(next, active);
            persistAndSwap(state.withUsers(List.copyOf(next)));
        }

        String activeShortId = active.shortId();
        int unreadSupport = (int) state.supportTickets().stream()
                .filter(t -> t.shortId().equals(activeShortId) && t.unreadByUser()).count();
        return new PulseResponse(true, activeShortId, active.tier(), isVipCurrentlyActive(active),
                active.vipExpiresAt(), active.banStatus(), active.verified(),
                AdminUsersModeration.unreadWarningsFor(state.warnings(), activeShortId),
                unreadSupport, cfgVersion, now);
    }

    private long resolveConfigVersion() {
        AdminStateService adminState = adminStateProvider != null ? adminStateProvider.getIfAvailable() : null;
        return adminState != null ? adminState.configVersion() : 0L;
    }

    public synchronized boolean ackWarning(String warningId, String userId) {
        UnifiedUser user = requireUserByUserId(userId);
        persistAndSwap(state.withWarnings(
                AdminUsersModeration.ackWarningList(state.warnings(), warningId, user.shortId())));
        return true;
    }

    public synchronized List<SupportTicket> viewerSupportThreads(String userId) {
        UnifiedUser user = requireUserByUserId(userId);
        var res = AdminUsersModeration.markUserThreadsRead(state.supportTickets(), user.shortId());
        if (res.dirty()) persistAndSwap(state.withSupportTickets(res.updatedAll()));
        return res.userTickets();
    }

    public synchronized SupportTicket sendViewerSupportMessage(String userId, String subject, String content) {
        UnifiedUser user = requireUserByUserId(userId);
        PersistedUsersState next = AdminUsersModeration.appendViewerSupport(state, user, subject, content);
        persistAndSwap(next);
        return next.supportTickets().get(0);
    }

    // ------------------------------------------------------------------ API Quan tri nguoi dung (v2)

    public synchronized UsersSummaryStats summaryStats() {
        syncAccountsFromViewerAuthIfNeeded();
        long nowMs = System.currentTimeMillis();
        int verified = 0, vip = 0, activeVip = 0, banned = 0, shadow = 0, online = 0;
        for (UnifiedUser u : state.users()) {
            if (u.verified()) verified++;
            if ("vip".equals(u.tier())) vip++;
            if (isVipCurrentlyActive(u) && !isCurrentlyHardBanned(u)) activeVip++;
            if (isCurrentlyHardBanned(u)) banned++;
            if ("shadowban".equals(u.banStatus())) shadow++;
            if (u.lastSeenAt() != null) {
                try {
                    if (nowMs - Instant.parse(u.lastSeenAt()).toEpochMilli() <= ONLINE_WINDOW_MS) online++;
                } catch (RuntimeException ignored) {}
            }
        }
        int openTickets = (int) state.supportTickets().stream().filter(t -> !"closed".equals(t.status())).count();
        int unreadSupport = (int) state.supportTickets().stream().filter(SupportTicket::unreadByAdmin).count();
        return new UsersSummaryStats(state.users().size(), verified, vip, activeVip, banned, shadow,
                online, openTickets, unreadSupport, state.ipBans().size(), state.warnings().size());
    }

    public synchronized UserListPage listUsers(String q, String tier, String banStatus, int page, int size) {
        syncAccountsFromViewerAuthIfNeeded();
        String normQ = q == null ? "" : q.trim().toLowerCase(Locale.ROOT);
        String normTier = tier == null ? "" : tier.trim().toLowerCase(Locale.ROOT);
        String normBan = banStatus == null ? "" : banStatus.trim().toLowerCase(Locale.ROOT);

        List<UserSummaryView> filtered = state.users().stream()
                .filter(u -> normQ.isEmpty() || u.shortId().toLowerCase(Locale.ROOT).contains(normQ)
                        || u.email().toLowerCase(Locale.ROOT).contains(normQ)
                        || u.name().toLowerCase(Locale.ROOT).contains(normQ)
                        || (u.currentIp() != null && u.currentIp().toLowerCase(Locale.ROOT).contains(normQ)))
                .filter(u -> normTier.isEmpty() || "all".equals(normTier) || u.tier().equalsIgnoreCase(normTier))
                .filter(u -> normBan.isEmpty() || "all".equals(normBan) || u.banStatus().equalsIgnoreCase(normBan))
                .sorted(Comparator.comparing(UnifiedUser::updatedAt, Comparator.nullsLast(Comparator.reverseOrder())))
                .map(this::toSummaryView)
                .toList();

        int safeSize = Math.max(1, Math.min(100, size));
        int safePage = Math.max(1, page);
        int from = Math.min((safePage - 1) * safeSize, filtered.size());
        int to = Math.min(from + safeSize, filtered.size());
        return new UserListPage(filtered.subList(from, to), PageMeta.of(safePage, safeSize, filtered.size()));
    }

    public synchronized UserDetailView getUserDetail(String shortId) {
        syncAccountsFromViewerAuthIfNeeded();
        UnifiedUser user = requireUserByShortId(shortId);
        ViewerLibrary library = viewerAuthService.librarySnapshot(user.userId());
        List<DirectWarning> userWarnings = state.warnings().stream()
                .filter(w -> "all".equals(w.targetShortId()) || w.targetShortId().equals(user.shortId())).toList();
        List<SupportTicket> userTickets = state.supportTickets().stream()
                .filter(t -> t.shortId().equals(user.shortId())).toList();
        return new UserDetailView(toSummaryView(user), user.sessionMinEpoch(),
                user.ipHistory(), user.interactionLogs(), library, userWarnings, userTickets);
    }

    public synchronized UserSummaryView updateUser(String shortId, UserPatchInput input, String actor) {
        if (input == null) return toSummaryView(requireUserByShortId(shortId));
        UnifiedUser current = requireUserByShortId(shortId);
        String now = Instant.now().toString();
        String tier = input.tier() != null ? ("vip".equalsIgnoreCase(input.tier()) ? "vip" : "free") : current.tier();
        String vipExp = Boolean.TRUE.equals(input.clearVipExpiry()) ? null
                : (input.vipExpiresAt() != null ? cleanIsoOrNull(input.vipExpiresAt()) : current.vipExpiresAt());
        String banStatus = input.banStatus() != null ? normalizeBanStatus(input.banStatus()) : current.banStatus();
        String banReason = "none".equals(banStatus) ? ""
                : (input.banReason() != null ? cleanText(input.banReason(), 240, "") : current.banReason());
        String banExp = "none".equals(banStatus) ? null
                : (input.banExpiresAt() != null ? cleanIsoOrNull(input.banExpiresAt()) : current.banExpiresAt());
        boolean verified = input.verified() != null ? input.verified() : current.verified();
        String note = input.note() != null ? cleanText(input.note(), 400, "") : current.note();
        String name = input.name() != null ? cleanText(input.name(), 40, current.name()) : current.name();

        List<InteractionLog> logs = prependLog(current.interactionLogs(), "admin_update",
                "Cập nhật bởi " + actor + " (tier=" + tier + ", ban=" + banStatus + ")", current.currentIp(), now);
        UnifiedUser updated = copyUserMetadata(current, current.email(), name, current.color(), verified,
                tier, vipExp, banStatus, banReason, banExp, note, current.lastSeenAt(), now, logs);
        List<UnifiedUser> next = new ArrayList<>(state.users());
        upsertUser(next, updated);
        persistAndSwap(state.withUsers(List.copyOf(next)));
        return toSummaryView(updated);
    }

    public synchronized UserSummaryView forceLogout(String shortId, String actor) {
        UnifiedUser current = requireUserByShortId(shortId);
        String now = Instant.now().toString();
        List<InteractionLog> logs = prependLog(current.interactionLogs(), "force_logout",
                "Thu hồi phiên bởi " + actor, current.currentIp(), now);
        UnifiedUser updated = current.withSessionEpoch(nextStrictEpoch(current), logs, now);
        List<UnifiedUser> next = new ArrayList<>(state.users());
        upsertUser(next, updated);
        persistAndSwap(state.withUsers(List.copyOf(next)));
        return toSummaryView(updated);
    }

    public UserSummaryView resetPassword(String shortId, String newPlainPassword, String actor) {
        if (newPlainPassword == null || newPlainPassword.trim().length() < 6 || newPlainPassword.trim().length() > 128) {
            throw new IllegalArgumentException("Mật khẩu mới phải từ 6 đến 128 ký tự.");
        }
        String userId;
        synchronized (this) {
            userId = requireUserByShortId(shortId).userId();
        }
        // Goi ra ngoai synchronized de tranh deadlock cheo voi ViewerAuthService
        viewerAuthService.adminSetPassword(userId, newPlainPassword.trim());

        synchronized (this) {
            UnifiedUser current = requireUserByShortId(shortId);
            String now = Instant.now().toString();
            List<InteractionLog> logs = prependLog(current.interactionLogs(), "reset_password",
                    "Đặt lại mật khẩu bởi " + actor, current.currentIp(), now);
            UnifiedUser updated = current.withSessionEpoch(nextStrictEpoch(current), logs, now);
            List<UnifiedUser> next = new ArrayList<>(state.users());
            upsertUser(next, updated);
            persistAndSwap(state.withUsers(List.copyOf(next)));
            return toSummaryView(updated);
        }
    }

    // ------------------------------------------------------------------ IP Bans, Warnings & Support (Admin)

    public synchronized List<IpBanEntry> listIpBans() {
        return List.copyOf(state.ipBans());
    }

    public synchronized IpBanEntry addIpBan(IpBanInput input, String actor) {
        List<IpBanEntry> next = AdminUsersModeration.buildNextIpBans(state.ipBans(), input, actor);
        persistAndSwap(state.withIpBans(next));
        return next.get(0);
    }

    public synchronized boolean removeIpBan(String id) {
        List<IpBanEntry> next = state.ipBans().stream().filter(b -> !b.id().equals(id)).toList();
        if (next.size() == state.ipBans().size()) return false;
        persistAndSwap(state.withIpBans(next));
        return true;
    }

    public synchronized DirectWarning sendWarning(String shortId, String title, String message, String severity, String actor) {
        String target = (shortId == null || shortId.isBlank() || "all".equalsIgnoreCase(shortId.trim()))
                ? "all" : requireUserByShortId(shortId).shortId();
        List<DirectWarning> next = AdminUsersModeration.buildNextWarnings(
                state.warnings(), target, title, message, severity, actor);
        persistAndSwap(state.withWarnings(next));
        return next.get(0);
    }

    public synchronized List<SupportTicket> listSupportTickets(String status, String q) {
        return AdminUsersModeration.filterTickets(state.supportTickets(), status, q);
    }

    public synchronized SupportTicket replySupportTicket(String shortId, AdminSupportReplyInput input, String actor) {
        UnifiedUser user = requireUserByShortId(shortId);
        PersistedUsersState next = AdminUsersModeration.appendAdminSupportReply(state, user, input, actor);
        persistAndSwap(next);
        return next.supportTickets().get(0);
    }

    // ------------------------------------------------------------------ khoi tao, luu dia & helpers

    private PersistedUsersState initializeState() {
        PersistedUsersState loaded = store.loadOrDefault();
        List<UnifiedUser> merged = new ArrayList<>(loaded.users());
        boolean changed = false;
        if (!loaded.legacyMembersMigrated()) {
            store.migrateLegacyMembers(merged);
            loaded = new PersistedUsersState(true, merged, loaded.ipBans(), loaded.warnings(), loaded.supportTickets());
            changed = true;
        }
        changed |= store.reconcileViewerAccounts(merged, viewerAuthService);
        PersistedUsersState finalState = loaded.withUsers(List.copyOf(merged));
        if (changed) {
            try {
                store.writeToDisk(finalState);
            } catch (IOException ex) {
                log.warn("[admin-users] Khong luu duoc trang thai khoi tao: {}", ex.getMessage());
            }
        }
        return finalState;
    }

    private void syncAccountsFromViewerAuthIfNeeded() {
        List<UnifiedUser> next = new ArrayList<>(state.users());
        if (store.reconcileViewerAccounts(next, viewerAuthService)) {
            persistAndSwap(state.withUsers(List.copyOf(next)));
        }
    }

    private void persistAndSwap(PersistedUsersState next) {
        try {
            store.writeToDisk(next);
            this.state = next;
        } catch (IOException ex) {
            throw new IllegalStateException("Không ghi được dữ liệu người dùng xuống ổ đĩa.", ex);
        }
    }

    private static UnifiedUser copyUserMetadata(UnifiedUser u, String email, String name, String color,
                                                boolean verified, String tier, String vipExp, String banStatus,
                                                String banReason, String banExp, String note, String lastSeenAt,
                                                String updatedAt, List<InteractionLog> logs) {
        return new UnifiedUser(u.shortId(), u.userId(), email, name, color, verified, tier, vipExp,
                banStatus, banReason, banExp, u.sessionMinEpoch(), u.lastTokenEpoch(), note,
                u.currentIp(), u.currentGeo(), u.currentDevice(), lastSeenAt, u.createdAt(), updatedAt,
                u.ipHistory(), logs);
    }

    private UnifiedUser mergeTracking(UnifiedUser u, String name, String color, ParsedClient client,
                                      String action, String detail, String now, long tokenEpoch) {
        List<IpHistoryEntry> history = new ArrayList<>(u.ipHistory());
        IpHistoryEntry entry = new IpHistoryEntry(client.ip(), client.geo(), client.device(),
                client.os(), client.browser(), client.userAgent(), now);
        if (!history.isEmpty() && history.get(0).ip().equals(client.ip()) && history.get(0).device().equals(client.device())) {
            history.set(0, entry);
        } else {
            history.add(0, entry);
            while (history.size() > AdminUsersModels.MAX_IP_HISTORY) history.remove(history.size() - 1);
        }
        List<InteractionLog> logs = action != null
                ? prependLog(u.interactionLogs(), action, detail, client.ip(), now) : u.interactionLogs();
        return new UnifiedUser(u.shortId(), u.userId(), u.email(), name, color, u.verified(), u.tier(), u.vipExpiresAt(),
                u.banStatus(), u.banReason(), u.banExpiresAt(), u.sessionMinEpoch(),
                Math.max(u.lastTokenEpoch(), tokenEpoch), u.note(), client.ip(), client.geo(), client.device(),
                now, u.createdAt(), now, List.copyOf(history), logs);
    }

    private UnifiedUser requireUserByShortId(String shortIdOrId) {
        if (shortIdOrId == null || shortIdOrId.isBlank()) {
            throw new ResourceNotFoundException("USER_NOT_FOUND", "Không tìm thấy người dùng.");
        }
        String key = shortIdOrId.trim();
        for (UnifiedUser u : state.users()) {
            if (u.shortId().equalsIgnoreCase(key) || u.userId().equals(key)) return u;
        }
        throw new ResourceNotFoundException("USER_NOT_FOUND", "Không tìm thấy người dùng '" + key + "'.");
    }

    private UnifiedUser requireUserByUserId(String userId) {
        UnifiedUser user = findByUserId(state.users(), userId);
        if (user == null) throw new UnauthorizedException("Tài khoản người dùng không tồn tại.");
        return user;
    }

    private UserSummaryView toSummaryView(UnifiedUser u) {
        return new UserSummaryView(u.shortId(), u.userId(), u.email(), u.name(), u.color(), u.verified(),
                u.tier(), isVipCurrentlyActive(u) && !isCurrentlyHardBanned(u), u.vipExpiresAt(),
                u.banStatus(), u.banReason(), u.banExpiresAt(), u.note(),
                u.currentIp(), u.currentGeo(), u.currentDevice(), u.lastSeenAt(), u.createdAt(), u.updatedAt());
    }
}
