package com.rapphim.warehouse.service;

import com.rapphim.warehouse.config.AdminProperties;
import com.rapphim.warehouse.dto.MovieDetail;
import com.rapphim.warehouse.dto.MovieQuery;
import com.rapphim.warehouse.service.admin.AdminAuthModels.AdminPrincipal;
import com.rapphim.warehouse.service.admin.AdminAuthModels.StaffSaveInput;
import com.rapphim.warehouse.service.admin.AdminAuthService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.cache.Cache;
import org.springframework.cache.CacheManager;
import org.springframework.stereotype.Service;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicLong;

/**
 * Quan ly trang thai tap trung cho Trang Admin & He thong Quang cao trong mot tep JSON
 * duy nhat ({@code data/admin-state.json}), ke thua truc tiep mo hinh luu tep cua he thong
 * ma khong tao co so du lieu song song du thua.
 */
@Service
public class AdminStateService {

    private static final Logger log = LoggerFactory.getLogger(AdminStateService.class);

    public static final Set<String> VALID_ROLES = Set.of(
            "superadmin", "admin", "editor", "moderator",
            "super_admin", "content_admin", "ad_manager", "uploader"
    );
    private static final Map<String, Integer> ROLE_LEVEL = Map.of(
            "superadmin", 4, "super_admin", 4,
            "admin", 3, "content_admin", 3,
            "ad_manager", 2, "editor", 2, "uploader", 2,
            "moderator", 1
    );

    private static final Set<String> VALID_PLACEMENTS = Set.of(
            "header_banner", "sidebar_banner", "watch_below_player",
            "catfish_bottom", "floating_corner", "popup_overlay",
            "player_preroll", "popunder"
    );

    private static final Set<String> VALID_MEDIA_TYPES = Set.of(
            "image", "animated_image", "video", "vast_xml", "custom_html", "iframe"
    );

    private static final Set<String> VALID_ANIMATIONS = Set.of(
            "none", "glow_pulse", "shimmer", "shake", "hover_zoom"
    );

    private final AdminProperties adminProperties;
    private final ObjectMapper mapper;
    private final CacheManager cacheManager;
    private final MovieService movieService;
    private final AdminAuthService authService;

    private final AtomicLong configVersion = new AtomicLong(System.currentTimeMillis());

    private PersistedState state;

    public AdminStateService(AdminProperties adminProperties,
                             ObjectMapper mapper,
                             CacheManager cacheManager,
                             MovieService movieService) {
        this(adminProperties, mapper, cacheManager, movieService,
                new AdminAuthService(adminProperties, mapper));
    }

    @Autowired
    public AdminStateService(AdminProperties adminProperties,
                             ObjectMapper mapper,
                             CacheManager cacheManager,
                             MovieService movieService,
                             AdminAuthService authService) {
        this.adminProperties = adminProperties;
        this.mapper = mapper;
        this.cacheManager = cacheManager;
        this.movieService = movieService;
        this.authService = authService;
        this.state = loadOrDefault();
        if (!this.state.staffAccounts().isEmpty()) {
            List<com.rapphim.warehouse.service.admin.AdminAuthModels.StaffAccount> legacy =
                    this.state.staffAccounts().stream()
                            .map(s -> new com.rapphim.warehouse.service.admin.AdminAuthModels.StaffAccount(
                                    s.id(), s.username(), s.displayName(), s.role(),
                                    s.passwordHash(), s.enabled(), null, s.createdAt()))
                            .toList();
            this.authService.migrateLegacyStaffIfNeeded(legacy);
        }
    }

    // ------------------------------------------------------------------ xac thuc & RBAC

    public boolean needsInitialSetup() {
        return authService.needsInitialSetup();
    }

    /** Tao tai khoan superadmin dau tien khi may chu chua dat RAPPHIM_ADMIN_TOKEN. */
    public AuthPrincipal setupInitialSuperadmin(String username, String password, String displayName) {
        return toLegacyPrincipal(authService.setupInitialSuperadmin(username, password, displayName));
    }

    /** Xac thuc bang RAPPHIM_ADMIN_TOKEN hoac tai khoan nhan su. */
    public AuthPrincipal authenticate(String token, String username, String password, String clientIp) {
        return toLegacyPrincipal(authService.authenticate(token, username, password, clientIp));
    }

    /** Giai ma va kiem tra session token noi bo hoac RAPPHIM_ADMIN_TOKEN. */
    public AuthPrincipal verifyRequest(String adminToken, String sessionToken, String minRole) {
        AdminPrincipal principal = authService.verifyTokenOrSession(adminToken, sessionToken, null, null, null);
        int required = ROLE_LEVEL.getOrDefault(minRole, 1);
        int actual = ROLE_LEVEL.getOrDefault(principal.role(), 0);
        if (actual < required) {
            throw new ForbiddenRoleException("Vai trò '" + principal.role() + "' không đủ quyền thực hiện thao tác này.");
        }
        return toLegacyPrincipal(principal);
    }

    public boolean isWritableConfigured() {
        return authService.isWritableConfigured();
    }

    private static AuthPrincipal toLegacyPrincipal(AdminPrincipal principal) {
        return new AuthPrincipal(
                principal.actor(),
                principal.displayName(),
                AdminAuthService.toLegacyRole(principal.role()),
                principal.sessionToken()
        );
    }



    // ------------------------------------------------------------------ SiteConfig & Appearance

    public synchronized SiteConfig siteConfig() {
        return state.siteConfig();
    }

    public synchronized SiteConfig updateSiteConfig(SiteConfig nextConfig) {
        SiteConfig clean = new SiteConfig(
                cleanText(nextConfig.siteName(), 60, "RapPhim"),
                cleanText(nextConfig.siteSlogan(), 140, "Rạp chiếu phim trực tuyến chất lượng cao"),
                sanitizeUrlOrPath(nextConfig.logoUrl(), ""),
                sanitizeUrlOrPath(nextConfig.faviconUrl(), ""),
                nextConfig.headerAnnouncementEnabled(),
                cleanText(nextConfig.headerAnnouncementText(), 240, ""),
                sanitizeUrlOrPath(nextConfig.headerAnnouncementLink(), ""),
                cleanText(nextConfig.playerNoticeText(), 280, ""),
                cleanText(nextConfig.footerText(), 280, "RapPhim — Xem phim điện ảnh trực tuyến chất lượng cao."),
                nextConfig.maintenanceMode(),
                cleanText(nextConfig.maintenanceMessage(), 280,
                        "Hệ thống đang bảo trì nâng cấp, vui lòng quay lại sau ít phút."),
                "light".equalsIgnoreCase(nextConfig.defaultTheme()) ? "light" : "dark",
                sanitizeColor(nextConfig.brandColor(), "#c9a45c")
        );
        persistAndSwap(state.withSiteConfig(clean));
        return clean;
    }

    // ------------------------------------------------------------------ He thong Quang cao (Ads Manager)

    public synchronized AdsBundle adminAdsBundle() {
        return new AdsBundle(state.adsConfig(), List.copyOf(state.ads()), configVersion.get());
    }

    public synchronized AdsConfig updateAdsConfig(AdsConfig next) {
        AdsConfig clean = new AdsConfig(
                next.masterEnabled(),
                next.hideForVip(),
                next.prerollEnabled(),
                next.popunderEnabled(),
                clamp(next.popunderCooldownSec(), 5, 3600)
        );
        persistAndSwap(state.withAdsConfig(clean));
        return clean;
    }

    public synchronized AdItem saveAd(AdInput input) {
        String title = cleanText(input.title(), 120, "");
        if (title.isEmpty()) {
            throw new IllegalArgumentException("Tiêu đề quảng cáo không được để trống.");
        }
        String placement = normalizeChoice(input.placement(), VALID_PLACEMENTS, "header_banner");
        String mediaType = normalizeChoice(input.mediaType(), VALID_MEDIA_TYPES, "image");
        String anim = normalizeChoice(input.animationPreset(), VALID_ANIMATIONS, "none");
        String device = switch ((input.deviceTarget() == null ? "all" : input.deviceTarget()).toLowerCase(Locale.ROOT)) {
            case "desktop", "mobile" -> input.deviceTarget().toLowerCase(Locale.ROOT);
            default -> "all";
        };

        String startAt = cleanIsoOrNull(input.startAt());
        String endAt = cleanIsoOrNull(input.endAt());
        if (startAt != null && endAt != null && Instant.parse(endAt).isBefore(Instant.parse(startAt))) {
            throw new IllegalArgumentException("Thời gian kết thúc phải sau thời gian bắt đầu.");
        }

        String id = (input.id() != null && !input.id().isBlank())
                ? input.id().trim()
                : UUID.randomUUID().toString();

        AdItem existing = state.ads().stream().filter(a -> a.id().equals(id)).findFirst().orElse(null);

        AdItem item = new AdItem(
                id,
                title,
                placement,
                mediaType,
                sanitizeUrlOrPath(input.mediaUrl(), ""),
                sanitizeUrlOrPath(input.mobileMediaUrl(), ""),
                sanitizeUrlOrPath(input.targetUrl(), ""),
                input.htmlContent() == null ? "" : input.htmlContent(),
                sanitizeUrlOrPath(input.vastUrl(), ""),
                anim,
                device,
                input.isActive() == null ? true : input.isActive(),
                clamp(input.priority() == null ? 50 : input.priority(), 1, 999),
                input.allowClose() == null ? true : input.allowClose(),
                input.openInNewTab() == null ? true : input.openInNewTab(),
                clamp(input.skipDelaySeconds() == null ? 5 : input.skipDelaySeconds(), 0, 60),
                clamp(input.cooldownMinutes() == null ? 0 : input.cooldownMinutes(), 0, 1440),
                startAt,
                endAt,
                cleanText(input.excludePaths(), 300, "/admin,/cms"),
                cleanText(input.ctaText(), 60, ""),
                cleanText(input.badgeLabel(), 40, "Tài trợ"),
                clampNullable(input.widthPx(), 40, 2000),
                clampNullable(input.heightPx(), 30, 1200),
                existing != null ? existing.impressions() : 0L,
                existing != null ? existing.clicks() : 0L,
                existing != null ? existing.createdAt() : Instant.now().toString()
        );

        List<AdItem> nextAds = new ArrayList<>();
        boolean replaced = false;
        for (AdItem ad : state.ads()) {
            if (ad.id().equals(id)) {
                nextAds.add(item);
                replaced = true;
            } else {
                nextAds.add(ad);
            }
        }
        if (!replaced) {
            nextAds.add(0, item);
        }
        persistAndSwap(state.withAds(nextAds));
        return item;
    }

    public synchronized boolean deleteAd(String id) {
        List<AdItem> nextAds = state.ads().stream().filter(a -> !a.id().equals(id)).toList();
        if (nextAds.size() == state.ads().size()) return false;
        persistAndSwap(state.withAds(nextAds));
        return true;
    }

    /** Loc danh sach quang cao hop le hien thi cho giao dien nguoi xem (tranh ro ri thong tin noi bo). */
    public synchronized PublicPlacementsResponse publicPlacements(String device, String currentPath, boolean isVip) {
        AdsConfig cfg = state.adsConfig();
        if (!cfg.masterEnabled() || (isVip && cfg.hideForVip())) {
            return new PublicPlacementsResponse(false, cfg, List.of(), configVersion.get());
        }

        String normDevice = "mobile".equalsIgnoreCase(device) ? "mobile" : "desktop";
        String normPath = (currentPath == null || currentPath.isBlank()) ? "/" : currentPath.trim();
        Instant now = Instant.now();

        List<AdItem> active = state.ads().stream()
                .filter(AdItem::isActive)
                .filter(ad -> {
                    if ("player_preroll".equals(ad.placement()) && !cfg.prerollEnabled()) return false;
                    if ("popunder".equals(ad.placement()) && !cfg.popunderEnabled()) return false;
                    if (!"all".equals(ad.deviceTarget()) && !normDevice.equals(ad.deviceTarget())) return false;
                    if (ad.startAt() != null && now.isBefore(Instant.parse(ad.startAt()))) return false;
                    if (ad.endAt() != null && now.isAfter(Instant.parse(ad.endAt()))) return false;
                    return !matchesExcludedPath(normPath, ad.excludePaths());
                })
                .sorted(Comparator.comparingInt(AdItem::priority).reversed()
                        .thenComparing(AdItem::createdAt, Comparator.reverseOrder()))
                .toList();

        return new PublicPlacementsResponse(true, cfg, active, configVersion.get());
    }

    public synchronized void recordAdTelemetry(String adId, String eventType) {
        if (adId == null || adId.isBlank()) return;
        boolean isClick = "click".equalsIgnoreCase(eventType) || "c".equalsIgnoreCase(eventType);
        boolean changed = false;
        List<AdItem> nextAds = new ArrayList<>(state.ads().size());
        for (AdItem ad : state.ads()) {
            if (ad.id().equals(adId.trim())) {
                changed = true;
                nextAds.add(new AdItem(
                        ad.id(), ad.title(), ad.placement(), ad.mediaType(),
                        ad.mediaUrl(), ad.mobileMediaUrl(), ad.targetUrl(), ad.htmlContent(),
                        ad.vastUrl(), ad.animationPreset(), ad.deviceTarget(), ad.isActive(),
                        ad.priority(), ad.allowClose(), ad.openInNewTab(), ad.skipDelaySeconds(),
                        ad.cooldownMinutes(), ad.startAt(), ad.endAt(), ad.excludePaths(),
                        ad.ctaText(), ad.badgeLabel(), ad.widthPx(), ad.heightPx(),
                        isClick ? ad.impressions() : ad.impressions() + 1,
                        isClick ? ad.clicks() + 1 : ad.clicks(),
                        ad.createdAt()
                ));
            } else {
                nextAds.add(ad);
            }
        }
        if (changed) {
            state = state.withAds(nextAds);
            try {
                writeToDisk(state);
            } catch (IOException ex) {
                log.warn("[ads-telemetry] Ghi dem quang cao loi: {}", ex.getMessage());
            }
        }
    }

    // ------------------------------------------------------------------ Quan ly nguoi dung, RBAC & Thong bao

    public synchronized UsersPayload usersPayload() {
        List<StaffView> staff = authService.staffList().stream()
                .map(s -> new StaffView(s.id(), s.username(), s.displayName(), s.legacyRole(), s.enabled(), s.createdAt()))
                .toList();
        return new UsersPayload(staff, List.copyOf(state.members()), List.copyOf(state.notices()));
    }

    public StaffView saveStaff(StaffInput input) {
        var saved = authService.saveStaff(new StaffSaveInput(
                null, input.username(), input.displayName(), input.role(), input.password(), input.enabled(), null));
        return new StaffView(saved.id(), saved.username(), saved.displayName(),
                saved.legacyRole(), saved.enabled(), saved.createdAt());
    }

    public boolean deleteStaff(String id) {
        return authService.deleteStaff(id);
    }

    public synchronized UserRecord saveMember(UserRecord input) {
        String name = cleanText(input.name(), 50, "");
        if (name.isEmpty()) {
            throw new IllegalArgumentException("Tên thành viên không được để trống.");
        }
        String id = (input.id() != null && !input.id().isBlank()) ? input.id().trim() : UUID.randomUUID().toString();
        String tier = "vip".equalsIgnoreCase(input.tier()) ? "vip" : "free";
        UserRecord saved = new UserRecord(
                id,
                name,
                tier,
                cleanIsoOrNull(input.vipExpiresAt()),
                input.banned(),
                cleanText(input.banReason(), 160, ""),
                cleanText(input.note(), 160, ""),
                Instant.now().toString()
        );

        List<UserRecord> next = new ArrayList<>();
        boolean replaced = false;
        for (UserRecord u : state.members()) {
            if (u.id().equals(id)) {
                next.add(saved);
                replaced = true;
            } else {
                next.add(u);
            }
        }
        if (!replaced) next.add(0, saved);
        persistAndSwap(state.withMembers(next));
        return saved;
    }

    public synchronized boolean deleteMember(String id) {
        List<UserRecord> next = state.members().stream().filter(u -> !u.id().equals(id)).toList();
        if (next.size() == state.members().size()) return false;
        persistAndSwap(state.withMembers(next));
        return true;
    }

    public synchronized SystemNotice addNotice(String title, String message, String target) {
        String cleanTitle = cleanText(title, 100, "Thông báo hệ thống");
        String cleanMsg = cleanText(message, 400, "");
        if (cleanMsg.isEmpty()) {
            throw new IllegalArgumentException("Nội dung thông báo không được để trống.");
        }
        SystemNotice notice = new SystemNotice(
                UUID.randomUUID().toString(),
                cleanTitle,
                cleanMsg,
                "vip".equalsIgnoreCase(target) ? "vip" : "all",
                Instant.now().toString()
        );
        List<SystemNotice> next = new ArrayList<>();
        next.add(notice);
        state.notices().stream().limit(19).forEach(next::add);
        persistAndSwap(state.withNotices(next));
        return notice;
    }

    public synchronized boolean deleteNotice(String id) {
        List<SystemNotice> next = state.notices().stream().filter(n -> !n.id().equals(id)).toList();
        if (next.size() == state.notices().size()) return false;
        persistAndSwap(state.withNotices(next));
        return true;
    }

    // ------------------------------------------------------------------ Quan ly Phim & Crawl / Sync

    public synchronized List<MovieOverride> movieOverrides() {
        return List.copyOf(state.movieOverrides());
    }

    public synchronized MovieOverride saveMovieOverride(MovieOverrideInput input) {
        String provider = cleanText(input.provider(), 32, "kkphim").toLowerCase(Locale.ROOT);
        String slug = cleanText(input.slug(), 180, "");
        if (slug.isEmpty()) {
            throw new IllegalArgumentException("Thiếu slug phim cần cập nhật.");
        }
        String key = provider + ":" + slug;
        MovieOverride saved = new MovieOverride(
                key,
                provider,
                slug,
                Boolean.TRUE.equals(input.hidden()),
                Boolean.TRUE.equals(input.featured()),
                cleanText(input.badge(), 40, ""),
                cleanText(input.customTitle(), 180, ""),
                sanitizeUrlOrPath(input.customPoster(), ""),
                cleanText(input.notice(), 240, ""),
                Instant.now().toString()
        );

        List<MovieOverride> next = new ArrayList<>();
        boolean replaced = false;
        for (MovieOverride ov : state.movieOverrides()) {
            if (ov.key().equals(key)) {
                next.add(saved);
                replaced = true;
            } else {
                next.add(ov);
            }
        }
        if (!replaced) next.add(0, saved);
        persistAndSwap(state.withMovieOverrides(next));
        return saved;
    }

    public synchronized boolean deleteMovieOverride(String key) {
        List<MovieOverride> next = state.movieOverrides().stream().filter(o -> !o.key().equals(key)).toList();
        if (next.size() == state.movieOverrides().size()) return false;
        persistAndSwap(state.withMovieOverrides(next));
        return true;
    }

    public synchronized CrawlConfig crawlConfig() {
        return state.crawlConfig();
    }

    public synchronized CrawlConfig updateCrawlConfig(CrawlConfigInput input) {
        CrawlConfig next = new CrawlConfig(
                input.autoSyncEnabled() == null ? state.crawlConfig().autoSyncEnabled() : input.autoSyncEnabled(),
                clamp(input.intervalMinutes() == null ? state.crawlConfig().intervalMinutes() : input.intervalMinutes(), 5, 1440),
                clamp(input.pagesPerRun() == null ? state.crawlConfig().pagesPerRun() : input.pagesPerRun(), 1, 10),
                state.crawlConfig().lastRunAt(),
                state.crawlConfig().lastStatus(),
                state.crawlConfig().lastSummary()
        );
        persistAndSwap(state.withCrawlConfig(next));
        return next;
    }

    /** Kich hoat dong bo / nap truoc cache tu nguon phim hoac lam sach cache Caffeine. */
    public CrawlConfig runCrawlSync(String provider, int pages, String singleSlug, boolean clearCacheFirst) {
        if (clearCacheFirst) {
            purgeCache("all");
        }
        String targetProvider = cleanText(provider, 32, "kkphim").toLowerCase(Locale.ROOT);
        int safePages = clamp(pages, 1, 5);
        int syncedMovies = 0;
        String summary;

        if (singleSlug != null && !singleSlug.isBlank()) {
            MovieDetail detail = movieService.findBySlug(targetProvider, singleSlug.trim());
            syncedMovies = detail != null ? 1 : 0;
            summary = "Đồng bộ 1 phim '" + singleSlug.trim() + "' từ máy chủ " + targetProvider;
        } else {
            for (int page = 1; page <= safePages; page++) {
                var pageRes = movieService.latest(targetProvider, MovieQuery.of(page, 24));
                syncedMovies += pageRes.items().size();
                if (pageRes.items().isEmpty()) break;
            }
            summary = "Nạp/đồng bộ " + syncedMovies + " phim (" + safePages + " trang) từ máy chủ " + targetProvider;
        }

        synchronized (this) {
            CrawlConfig updated = new CrawlConfig(
                    state.crawlConfig().autoSyncEnabled(),
                    state.crawlConfig().intervalMinutes(),
                    state.crawlConfig().pagesPerRun(),
                    Instant.now().toString(),
                    "ok",
                    summary
            );
            persistAndSwap(state.withCrawlConfig(updated));
            return updated;
        }
    }

    public List<String> purgeCache(String cacheName) {
        List<String> cleared = new ArrayList<>();
        if (cacheName == null || cacheName.isBlank() || "all".equalsIgnoreCase(cacheName)) {
            for (String name : cacheManager.getCacheNames()) {
                Cache cache = cacheManager.getCache(name);
                if (cache != null) {
                    cache.clear();
                    cleared.add(name);
                }
            }
        } else {
            Cache cache = cacheManager.getCache(cacheName.trim());
            if (cache != null) {
                cache.clear();
                cleared.add(cacheName.trim());
            }
        }
        configVersion.incrementAndGet();
        return cleared;
    }

    public synchronized PublicSitePayload publicSitePayload() {
        Map<String, MovieOverride> overridesMap = new LinkedHashMap<>();
        for (MovieOverride ov : state.movieOverrides()) {
            overridesMap.put(ov.key(), ov);
        }
        return new PublicSitePayload(
                state.siteConfig(),
                state.adsConfig(),
                List.copyOf(state.notices()),
                overridesMap,
                configVersion.get()
        );
    }

    public long configVersion() {
        return configVersion.get();
    }

    // ------------------------------------------------------------------ luu tru JSON nguyen tu

    private Path stateFile() {
        Path sourcesPath = Path.of(adminProperties.sourcesFile()).toAbsolutePath();
        Path parent = sourcesPath.getParent();
        return (parent != null ? parent : Path.of("data").toAbsolutePath()).resolve("admin-state.json");
    }

    private PersistedState loadOrDefault() {
        Path path = stateFile();
        if (!Files.exists(path)) {
            return PersistedState.defaults();
        }
        try {
            PersistedState loaded = mapper.readValue(path.toFile(), PersistedState.class);
            return loaded.normalized();
        } catch (RuntimeException ex) {
            log.warn("[admin-state] Tep {} hong ({}), dung cau hinh mac dinh.", path, ex.getMessage());
            return PersistedState.defaults();
        }
    }

    private void persistAndSwap(PersistedState next) {
        try {
            writeToDisk(next);
            this.state = next;
            this.configVersion.incrementAndGet();
        } catch (IOException ex) {
            throw new IllegalStateException("Không ghi được cấu hình xuống ổ đĩa.", ex);
        }
    }

    private void writeToDisk(PersistedState target) throws IOException {
        Path file = stateFile();
        Path dir = file.getParent();
        if (dir != null) {
            Files.createDirectories(dir);
        }
        Path temp = Files.createTempFile(dir, "admin-state", ".tmp");
        mapper.writerWithDefaultPrettyPrinter().writeValue(temp.toFile(), target);
        Files.move(temp, file, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
    }

    // ------------------------------------------------------------------ helpers

    private static boolean matchesExcludedPath(String currentPath, String excludePaths) {
        if (excludePaths == null || excludePaths.isBlank()) return false;
        for (String raw : excludePaths.split(",")) {
            String p = raw.trim();
            if (!p.isEmpty() && currentPath.startsWith(p)) return true;
        }
        return false;
    }

    private static String normalizeChoice(String value, Set<String> allowed, String fallback) {
        if (value == null) return fallback;
        String clean = value.trim().toLowerCase(Locale.ROOT);
        return allowed.contains(clean) ? clean : fallback;
    }

    private static String cleanIsoOrNull(String raw) {
        if (raw == null || raw.isBlank()) return null;
        try {
            return Instant.parse(raw.trim()).toString();
        } catch (RuntimeException ex) {
            throw new IllegalArgumentException("Định dạng thời gian ISO không hợp lệ: " + raw);
        }
    }

    private static String cleanUsername(String raw) {
        if (raw == null) return "";
        return raw.trim().toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9_.-]", "");
    }

    private static String cleanText(String raw, int maxLen, String fallback) {
        if (raw == null) return fallback;
        String trimmed = raw.trim();
        if (trimmed.isEmpty()) return fallback;
        return trimmed.length() > maxLen ? trimmed.substring(0, maxLen) : trimmed;
    }

    private static String sanitizeUrlOrPath(String raw, String fallback) {
        if (raw == null) return fallback;
        String trimmed = raw.trim();
        if (trimmed.isEmpty()) return fallback;
        if (trimmed.startsWith("/") || trimmed.startsWith("https://") || trimmed.startsWith("http://")) {
            return trimmed.length() > 1000 ? trimmed.substring(0, 1000) : trimmed;
        }
        return fallback;
    }

    private static String sanitizeColor(String raw, String fallback) {
        if (raw == null) return fallback;
        String trimmed = raw.trim();
        return trimmed.matches("^#[0-9a-fA-F]{3,8}$") ? trimmed : fallback;
    }

    private static int clamp(int value, int min, int max) {
        return Math.min(max, Math.max(min, value));
    }

    private static Integer clampNullable(Integer value, int min, int max) {
        if (value == null || value <= 0) return null;
        return clamp(value, min, max);
    }

    // ------------------------------------------------------------------ Exception & Records

    public static class ForbiddenRoleException extends RuntimeException {
        public ForbiddenRoleException(String message) {
            super(message);
        }
    }

    public record AuthPrincipal(String actor, String displayName, String role, String sessionToken) {}

    public record SiteConfig(
            String siteName,
            String siteSlogan,
            String logoUrl,
            String faviconUrl,
            boolean headerAnnouncementEnabled,
            String headerAnnouncementText,
            String headerAnnouncementLink,
            String playerNoticeText,
            String footerText,
            boolean maintenanceMode,
            String maintenanceMessage,
            String defaultTheme,
            String brandColor
    ) {
        public static SiteConfig defaults() {
            return new SiteConfig(
                    "RapPhim",
                    "Rạp chiếu phim trực tuyến chất lượng cao",
                    "",
                    "",
                    false,
                    "",
                    "",
                    "",
                    "RapPhim — Xem phim điện ảnh trực tuyến chất lượng cao.",
                    false,
                    "Hệ thống đang bảo trì nâng cấp, vui lòng quay lại sau ít phút.",
                    "dark",
                    "#c9a45c"
            );
        }
    }

    public record AdsConfig(
            boolean masterEnabled,
            boolean hideForVip,
            boolean prerollEnabled,
            boolean popunderEnabled,
            int popunderCooldownSec
    ) {
        public static AdsConfig defaults() {
            return new AdsConfig(true, true, true, false, 90);
        }
    }

    public record AdItem(
            String id,
            String title,
            String placement,
            String mediaType,
            String mediaUrl,
            String mobileMediaUrl,
            String targetUrl,
            String htmlContent,
            String vastUrl,
            String animationPreset,
            String deviceTarget,
            boolean isActive,
            int priority,
            boolean allowClose,
            boolean openInNewTab,
            int skipDelaySeconds,
            int cooldownMinutes,
            String startAt,
            String endAt,
            String excludePaths,
            String ctaText,
            String badgeLabel,
            Integer widthPx,
            Integer heightPx,
            long impressions,
            long clicks,
            String createdAt
    ) {}

    public record AdInput(
            String id,
            String title,
            String placement,
            String mediaType,
            String mediaUrl,
            String mobileMediaUrl,
            String targetUrl,
            String htmlContent,
            String vastUrl,
            String animationPreset,
            String deviceTarget,
            Boolean isActive,
            Integer priority,
            Boolean allowClose,
            Boolean openInNewTab,
            Integer skipDelaySeconds,
            Integer cooldownMinutes,
            String startAt,
            String endAt,
            String excludePaths,
            String ctaText,
            String badgeLabel,
            Integer widthPx,
            Integer heightPx
    ) {}

    public record StaffAccount(
            String id,
            String username,
            String displayName,
            String role,
            String passwordHash,
            boolean enabled,
            String createdAt
    ) {}

    public record StaffView(
            String id,
            String username,
            String displayName,
            String role,
            boolean enabled,
            String createdAt
    ) {}

    public record StaffInput(
            String username,
            String displayName,
            String role,
            String password,
            Boolean enabled
    ) {}

    public record UserRecord(
            String id,
            String name,
            String tier,
            String vipExpiresAt,
            boolean banned,
            String banReason,
            String note,
            String updatedAt
    ) {}

    public record SystemNotice(
            String id,
            String title,
            String message,
            String target,
            String createdAt
    ) {}

    public record MovieOverride(
            String key,
            String provider,
            String slug,
            boolean hidden,
            boolean featured,
            String badge,
            String customTitle,
            String customPoster,
            String notice,
            String updatedAt
    ) {}

    public record MovieOverrideInput(
            String provider,
            String slug,
            Boolean hidden,
            Boolean featured,
            String badge,
            String customTitle,
            String customPoster,
            String notice
    ) {}

    public record CrawlConfig(
            boolean autoSyncEnabled,
            int intervalMinutes,
            int pagesPerRun,
            String lastRunAt,
            String lastStatus,
            String lastSummary
    ) {
        public static CrawlConfig defaults() {
            return new CrawlConfig(false, 60, 2, null, "idle", "Chưa chạy đồng bộ thủ công.");
        }
    }

    public record CrawlConfigInput(
            Boolean autoSyncEnabled,
            Integer intervalMinutes,
            Integer pagesPerRun
    ) {}

    public record AdsBundle(AdsConfig config, List<AdItem> items, long configVersion) {}

    public record PublicPlacementsResponse(
            boolean enabled,
            AdsConfig config,
            List<AdItem> placements,
            long configVersion
    ) {}

    public record PublicSitePayload(
            SiteConfig site,
            AdsConfig ads,
            List<SystemNotice> notices,
            Map<String, MovieOverride> movieOverrides,
            long configVersion
    ) {}

    public record UsersPayload(
            List<StaffView> staff,
            List<UserRecord> members,
            List<SystemNotice> notices
    ) {}

    public record PersistedState(
            SiteConfig siteConfig,
            AdsConfig adsConfig,
            List<AdItem> ads,
            List<StaffAccount> staffAccounts,
            List<UserRecord> members,
            List<SystemNotice> notices,
            List<MovieOverride> movieOverrides,
            CrawlConfig crawlConfig
    ) {
        static PersistedState defaults() {
            return new PersistedState(
                    SiteConfig.defaults(),
                    AdsConfig.defaults(),
                    List.of(),
                    List.of(),
                    List.of(),
                    List.of(),
                    List.of(),
                    CrawlConfig.defaults()
            );
        }

        PersistedState normalized() {
            return new PersistedState(
                    siteConfig == null ? SiteConfig.defaults() : siteConfig,
                    adsConfig == null ? AdsConfig.defaults() : adsConfig,
                    ads == null ? List.of() : ads,
                    staffAccounts == null ? List.of() : staffAccounts,
                    members == null ? List.of() : members,
                    notices == null ? List.of() : notices,
                    movieOverrides == null ? List.of() : movieOverrides,
                    crawlConfig == null ? CrawlConfig.defaults() : crawlConfig
            );
        }

        PersistedState withSiteConfig(SiteConfig next) {
            return new PersistedState(next, adsConfig, ads, staffAccounts, members, notices, movieOverrides, crawlConfig);
        }

        PersistedState withAdsConfig(AdsConfig next) {
            return new PersistedState(siteConfig, next, ads, staffAccounts, members, notices, movieOverrides, crawlConfig);
        }

        PersistedState withAds(List<AdItem> next) {
            return new PersistedState(siteConfig, adsConfig, next, staffAccounts, members, notices, movieOverrides, crawlConfig);
        }

        PersistedState withStaffAccounts(List<StaffAccount> next) {
            return new PersistedState(siteConfig, adsConfig, ads, next, members, notices, movieOverrides, crawlConfig);
        }

        PersistedState withMembers(List<UserRecord> next) {
            return new PersistedState(siteConfig, adsConfig, ads, staffAccounts, next, notices, movieOverrides, crawlConfig);
        }

        PersistedState withNotices(List<SystemNotice> next) {
            return new PersistedState(siteConfig, adsConfig, ads, staffAccounts, members, next, movieOverrides, crawlConfig);
        }

        PersistedState withMovieOverrides(List<MovieOverride> next) {
            return new PersistedState(siteConfig, adsConfig, ads, staffAccounts, members, notices, next, crawlConfig);
        }

        PersistedState withCrawlConfig(CrawlConfig next) {
            return new PersistedState(siteConfig, adsConfig, ads, staffAccounts, members, notices, movieOverrides, next);
        }
    }
}
