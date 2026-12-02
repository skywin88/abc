package com.rapphim.warehouse.service;

import com.rapphim.warehouse.common.PageResponse;
import com.rapphim.warehouse.config.AdminProperties;
import com.rapphim.warehouse.dto.ListType;
import com.rapphim.warehouse.dto.MovieDetail;
import com.rapphim.warehouse.dto.MovieQuery;
import com.rapphim.warehouse.dto.MovieSummary;
import com.rapphim.warehouse.dto.TrendingMovieItem;
import com.rapphim.warehouse.service.AdminStateService.MovieOverride;
import com.rapphim.warehouse.service.AdminStateService.PublicSitePayload;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;

/**
 * Theo doi luot xem noi bo theo phim va tinh bang xep hang xem nhieu (trending),
 * luu nguyen tu vao {@code movie-views.json} canh tep cau hinh nguon phim.
 */
@Service
public class MovieViewService {

    private static final Logger log = LoggerFactory.getLogger(MovieViewService.class);

    public static final int MAX_TRACKED_MOVIES = 2000;
    public static final int DAILY_RETENTION_DAYS = 14;
    private static final int MAX_TRENDING_LIMIT = 48;
    private static final int MAX_RECENT_VIEWS_CACHE = 10_000;
    private static final long VIEW_COOLDOWN_MS = TimeUnit.MINUTES.toMillis(10);

    private final AdminProperties adminProperties;
    private final ObjectMapper mapper;
    private final MovieService movieService;
    private final AdminStateService adminStateService;
    private final ConcurrentHashMap<String, Long> recentViews = new ConcurrentHashMap<>();

    private volatile PersistedMovieViews state;

    public MovieViewService(AdminProperties adminProperties,
                            ObjectMapper mapper,
                            MovieService movieService,
                            AdminStateService adminStateService) {
        this.adminProperties = adminProperties;
        this.mapper = mapper;
        this.movieService = movieService;
        this.adminStateService = adminStateService;
        this.state = loadOrDefault();
    }

    /**
     * Ghi nhan mot luot xem cho phim, chong F5 trung lap trong 10 phut theo IP + nguon + slug.
     */
    public long recordView(String slug, String provider, MovieSummary snapshot, String clientIp) {
        if (slug == null || slug.isBlank()) {
            throw new IllegalArgumentException("Thiếu slug phim để ghi nhận lượt xem.");
        }
        String cleanSlug = slug.trim();
        String cleanProvider = normalizeProvider(provider);
        String cleanIp = normalizeClientIp(clientIp);
        String movieKey = cleanProvider + ":" + cleanSlug;
        String cooldownKey = cleanIp + ":" + movieKey;
        long now = System.currentTimeMillis();

        // Kiem tra nhanh cooldown truoc khi goi sang MovieService
        Long recentSeen = recentViews.get(cooldownKey);
        if (recentSeen != null && now - recentSeen < VIEW_COOLDOWN_MS) {
            TrackedMovie current = state.movies().get(movieKey);
            return current != null ? current.totalViews() : 0L;
        }

        MovieSummary resolvedMovie = snapshot;
        if (resolvedMovie == null) {
            TrackedMovie existing = state.movies().get(movieKey);
            if (existing != null && existing.movie() != null) {
                resolvedMovie = existing.movie();
            } else {
                resolvedMovie = fetchSummarySafely(cleanProvider, cleanSlug);
            }
        }

        synchronized (this) {
            Long lockedSeen = recentViews.get(cooldownKey);
            if (lockedSeen != null && now - lockedSeen < VIEW_COOLDOWN_MS) {
                TrackedMovie current = state.movies().get(movieKey);
                return current != null ? current.totalViews() : 0L;
            }

            if (recentViews.size() >= MAX_RECENT_VIEWS_CACHE) {
                recentViews.entrySet().removeIf(entry -> now - entry.getValue() >= VIEW_COOLDOWN_MS);
            }

            LocalDate today = LocalDate.now(ZoneOffset.UTC);
            String todayKey = today.toString();
            TrackedMovie existing = state.movies().get(movieKey);

            Map<String, Long> nextDaily = pruneDailyCounts(
                    existing != null ? existing.dailyCounts() : Map.of(), today);
            nextDaily.merge(todayKey, 1L, Long::sum);

            long nextTotal = (existing != null ? existing.totalViews() : 0L) + 1L;
            MovieSummary finalMovie = resolvedMovie != null
                    ? resolvedMovie
                    : (existing != null ? existing.movie() : null);

            TrackedMovie updated = new TrackedMovie(
                    movieKey,
                    cleanProvider,
                    cleanSlug,
                    finalMovie,
                    nextTotal,
                    Collections.unmodifiableMap(nextDaily),
                    now
            );

            Map<String, TrackedMovie> nextMovies = new LinkedHashMap<>(state.movies());
            nextMovies.put(movieKey, updated);
            pruneExcessMovies(nextMovies);

            persistAndSwap(new PersistedMovieViews(Collections.unmodifiableMap(nextMovies)));
            recentViews.put(cooldownKey, now);
            return nextTotal;
        }
    }

    /**
     * Tra ve danh sach phim xep hang theo luot xem noi bo, bo sung phim moi neu chua du so luong.
     */
    public List<TrendingMovieItem> trending(String type, String window, int limit) {
        int safeLimit = Math.min(MAX_TRENDING_LIMIT, Math.max(1, limit));
        String normType = normalizeType(type);
        String normWindow = normalizeWindow(window);
        LocalDate today = LocalDate.now(ZoneOffset.UTC);
        Map<String, MovieOverride> overrides = loadOverridesSafely();

        List<TrackedRanked> tracked = new ArrayList<>();
        for (TrackedMovie entry : state.movies().values()) {
            if (entry.movie() == null) {
                continue;
            }
            if (isHidden(overrides, entry.key())) {
                continue;
            }
            if (!matchesType(entry.movie().type(), normType)) {
                continue;
            }
            long periodViews = computePeriodViews(entry, normWindow, today);
            tracked.add(new TrackedRanked(entry, periodViews));
        }

        tracked.sort(Comparator
                .comparingLong(TrackedRanked::periodViews).reversed()
                .thenComparing(Comparator.comparingLong((TrackedRanked r) -> r.entry().totalViews()).reversed())
                .thenComparing(Comparator.comparingLong((TrackedRanked r) -> r.entry().lastViewedAtMs()).reversed()));

        List<RankedCandidate> combined = new ArrayList<>(safeLimit);
        Set<String> includedKeys = new HashSet<>();
        for (TrackedRanked item : tracked) {
            if (combined.size() >= safeLimit) {
                break;
            }
            TrackedMovie entry = item.entry();
            combined.add(new RankedCandidate(
                    entry.totalViews(),
                    item.periodViews(),
                    isFeatured(overrides, entry.key()),
                    entry.movie()
            ));
            includedKeys.add(entry.key());
        }

        if (combined.size() < safeLimit) {
            appendFallbackCandidates(normType, safeLimit, overrides, includedKeys, combined);
        }

        List<TrendingMovieItem> result = new ArrayList<>(combined.size());
        for (int i = 0; i < combined.size(); i++) {
            RankedCandidate candidate = combined.get(i);
            result.add(new TrendingMovieItem(
                    i + 1,
                    candidate.views(),
                    candidate.periodViews(),
                    candidate.featured(),
                    candidate.movie()
            ));
        }
        return List.copyOf(result);
    }

    // ------------------------------------------------------------------ fallback & xep hang

    private void appendFallbackCandidates(String normType,
                                          int limit,
                                          Map<String, MovieOverride> overrides,
                                          Set<String> includedKeys,
                                          List<RankedCandidate> combined) {
        PageResponse<MovieSummary> fallbackPage = fetchFallbackSafely(normType, limit);
        if (fallbackPage == null || fallbackPage.items() == null || fallbackPage.items().isEmpty()) {
            return;
        }

        List<MovieSummary> candidates = new ArrayList<>();
        for (MovieSummary item : fallbackPage.items()) {
            if (item == null || item.slug() == null || item.slug().isBlank()) {
                continue;
            }
            String key = normalizeProvider(item.provider()) + ":" + item.slug().trim();
            if (includedKeys.contains(key) || isHidden(overrides, key)) {
                continue;
            }
            if (!matchesType(item.type(), normType)) {
                continue;
            }
            candidates.add(item);
        }

        candidates.sort((a, b) -> {
            String keyA = normalizeProvider(a.provider()) + ":" + a.slug().trim();
            String keyB = normalizeProvider(b.provider()) + ":" + b.slug().trim();
            int featCmp = Boolean.compare(isFeatured(overrides, keyB), isFeatured(overrides, keyA));
            if (featCmp != 0) {
                return featCmp;
            }
            double scoreA = a.tmdb() != null && a.tmdb().voteAverage() != null ? a.tmdb().voteAverage() : -1.0;
            double scoreB = b.tmdb() != null && b.tmdb().voteAverage() != null ? b.tmdb().voteAverage() : -1.0;
            return Double.compare(scoreB, scoreA);
        });

        for (MovieSummary item : candidates) {
            if (combined.size() >= limit) {
                break;
            }
            String key = normalizeProvider(item.provider()) + ":" + item.slug().trim();
            if (includedKeys.add(key)) {
                combined.add(new RankedCandidate(0L, 0L, isFeatured(overrides, key), item));
            }
        }
    }

    private MovieSummary fetchSummarySafely(String provider, String slug) {
        try {
            MovieDetail detail = movieService.findBySlug(provider, slug);
            return detail != null ? MovieSummary.from(detail) : null;
        } catch (RuntimeException ex) {
            log.debug("[movie-views] Khong lay duoc chi tiet {}:{} ({})", provider, slug, ex.getMessage());
            return null;
        }
    }

    private PageResponse<MovieSummary> fetchFallbackSafely(String normType, int limit) {
        try {
            if ("all".equals(normType)) {
                return movieService.latest("kkphim", MovieQuery.of(1, limit));
            }
            return movieService.listByType("kkphim", ListType.from(normType), MovieQuery.of(1, limit));
        } catch (RuntimeException ex) {
            log.warn("[movie-views] Loi goi nguon du phong cho trending ({}): {}", normType, ex.getMessage());
            return null;
        }
    }

    private Map<String, MovieOverride> loadOverridesSafely() {
        try {
            PublicSitePayload payload = adminStateService.publicSitePayload();
            return payload != null && payload.movieOverrides() != null ? payload.movieOverrides() : Map.of();
        } catch (RuntimeException ex) {
            log.debug("[movie-views] Khong doc duoc movieOverrides: {}", ex.getMessage());
            return Map.of();
        }
    }

    // ------------------------------------------------------------------ luu tru nguyen tu

    private Path stateFile() {
        Path sourcesPath = Path.of(adminProperties.sourcesFile()).toAbsolutePath();
        Path parent = sourcesPath.getParent();
        return (parent != null ? parent : Path.of("data").toAbsolutePath()).resolve("movie-views.json");
    }

    private PersistedMovieViews loadOrDefault() {
        Path path = stateFile();
        if (!Files.exists(path)) {
            return PersistedMovieViews.defaults();
        }
        try {
            PersistedMovieViews loaded = mapper.readValue(path.toFile(), PersistedMovieViews.class);
            return loaded == null ? PersistedMovieViews.defaults() : loaded.normalized();
        } catch (RuntimeException ex) {
            log.warn("[movie-views] Tep {} hong ({}), dung trang thai rong.", path, ex.getMessage());
            return PersistedMovieViews.defaults();
        }
    }

    private void persistAndSwap(PersistedMovieViews next) {
        try {
            writeToDisk(next);
            this.state = next;
        } catch (IOException ex) {
            log.warn("[movie-views] Khong ghi duoc tep luot xem: {}", ex.getMessage());
        }
    }

    private void writeToDisk(PersistedMovieViews target) throws IOException {
        Path file = stateFile();
        Path dir = file.getParent();
        if (dir != null) {
            Files.createDirectories(dir);
        }
        Path temp = Files.createTempFile(dir, "movie-views", ".tmp");
        try {
            mapper.writerWithDefaultPrettyPrinter().writeValue(temp.toFile(), target);
            try {
                Files.move(temp, file, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
            } catch (AtomicMoveNotSupportedException ex) {
                Files.move(temp, file, StandardCopyOption.REPLACE_EXISTING);
            }
        } finally {
            Files.deleteIfExists(temp);
        }
    }

    // ------------------------------------------------------------------ helpers

    private static Map<String, Long> pruneDailyCounts(Map<String, Long> existing, LocalDate today) {
        LocalDate cutoff = today.minusDays(DAILY_RETENTION_DAYS - 1L);
        Map<String, Long> cleaned = new LinkedHashMap<>();
        if (existing != null) {
            for (Map.Entry<String, Long> entry : existing.entrySet()) {
                if (entry.getKey() == null || entry.getValue() == null || entry.getValue() <= 0) {
                    continue;
                }
                try {
                    LocalDate date = LocalDate.parse(entry.getKey());
                    if (!date.isBefore(cutoff)) {
                        cleaned.put(entry.getKey(), entry.getValue());
                    }
                } catch (RuntimeException ignored) {
                    // Bo qua khoa ngay hong dinh dang
                }
            }
        }
        return cleaned;
    }

    private static void pruneExcessMovies(Map<String, TrackedMovie> movies) {
        if (movies.size() <= MAX_TRACKED_MOVIES) {
            return;
        }
        List<TrackedMovie> sorted = new ArrayList<>(movies.values());
        sorted.sort(Comparator
                .comparingLong(TrackedMovie::totalViews)
                .thenComparingLong(TrackedMovie::lastViewedAtMs));
        int toRemove = movies.size() - MAX_TRACKED_MOVIES;
        for (int i = 0; i < toRemove; i++) {
            movies.remove(sorted.get(i).key());
        }
    }

    private static long computePeriodViews(TrackedMovie entry, String window, LocalDate today) {
        if ("all".equals(window)) {
            return entry.totalViews();
        }
        if ("today".equals(window)) {
            return entry.dailyCounts().getOrDefault(today.toString(), 0L);
        }
        // "week": 7 ngay gan nhat tinh ca hom nay (UTC)
        LocalDate weekStart = today.minusDays(6);
        long sum = 0L;
        for (Map.Entry<String, Long> day : entry.dailyCounts().entrySet()) {
            if (day.getValue() == null || day.getValue() <= 0) {
                continue;
            }
            try {
                LocalDate date = LocalDate.parse(day.getKey());
                if (!date.isBefore(weekStart) && !date.isAfter(today)) {
                    sum += day.getValue();
                }
            } catch (RuntimeException ignored) {
                // Bo qua khoa ngay hong dinh dang
            }
        }
        return sum;
    }

    private static boolean matchesType(String movieType, String requestedType) {
        if ("all".equals(requestedType)) {
            return true;
        }
        if (movieType == null || movieType.isBlank()) {
            return false;
        }
        String norm = movieType.trim().toLowerCase(Locale.ROOT);
        return switch (requestedType) {
            case "phim-bo" -> "series".equals(norm) || "phim-bo".equals(norm);
            case "phim-le" -> "single".equals(norm) || "phim-le".equals(norm);
            case "hoat-hinh" -> "hoathinh".equals(norm) || "hoat-hinh".equals(norm);
            case "tv-shows" -> "tvshows".equals(norm) || "tv-shows".equals(norm);
            default -> true;
        };
    }

    private static boolean isHidden(Map<String, MovieOverride> overrides, String key) {
        MovieOverride ov = overrides.get(key);
        return ov != null && ov.hidden();
    }

    private static boolean isFeatured(Map<String, MovieOverride> overrides, String key) {
        MovieOverride ov = overrides.get(key);
        return ov != null && ov.featured();
    }

    private static String normalizeProvider(String raw) {
        return (raw == null || raw.isBlank()) ? "kkphim" : raw.trim().toLowerCase(Locale.ROOT);
    }

    private static String normalizeClientIp(String raw) {
        return (raw == null || raw.isBlank()) ? "local" : raw.trim();
    }

    private static String normalizeType(String raw) {
        if (raw == null || raw.isBlank()) {
            return "all";
        }
        String norm = raw.trim().toLowerCase(Locale.ROOT);
        return switch (norm) {
            case "phim-bo", "series" -> "phim-bo";
            case "phim-le", "single" -> "phim-le";
            case "hoat-hinh", "hoathinh" -> "hoat-hinh";
            case "tv-shows", "tvshows" -> "tv-shows";
            default -> "all";
        };
    }

    private static String normalizeWindow(String raw) {
        if (raw == null || raw.isBlank()) {
            return "all";
        }
        return switch (raw.trim().toLowerCase(Locale.ROOT)) {
            case "today" -> "today";
            case "week" -> "week";
            default -> "all";
        };
    }

    // ------------------------------------------------------------------ records

    private record TrackedRanked(TrackedMovie entry, long periodViews) {}

    private record RankedCandidate(long views, long periodViews, boolean featured, MovieSummary movie) {}

    public record TrackedMovie(
            String key,
            String provider,
            String slug,
            MovieSummary movie,
            long totalViews,
            Map<String, Long> dailyCounts,
            long lastViewedAtMs
    ) {
        TrackedMovie normalized() {
            Map<String, Long> cleanDaily = new LinkedHashMap<>();
            if (dailyCounts != null) {
                for (Map.Entry<String, Long> entry : dailyCounts.entrySet()) {
                    if (entry.getKey() != null && entry.getValue() != null && entry.getValue() > 0) {
                        cleanDaily.put(entry.getKey(), entry.getValue());
                    }
                }
            }
            String cleanProvider = normalizeProvider(provider);
            String cleanSlug = slug == null ? "" : slug.trim();
            String cleanKey = (key == null || key.isBlank()) ? (cleanProvider + ":" + cleanSlug) : key;
            return new TrackedMovie(
                    cleanKey,
                    cleanProvider,
                    cleanSlug,
                    movie,
                    Math.max(0L, totalViews),
                    Collections.unmodifiableMap(cleanDaily),
                    Math.max(0L, lastViewedAtMs)
            );
        }
    }

    public record PersistedMovieViews(Map<String, TrackedMovie> movies) {
        static PersistedMovieViews defaults() {
            return new PersistedMovieViews(Map.of());
        }

        PersistedMovieViews normalized() {
            Map<String, TrackedMovie> clean = new LinkedHashMap<>();
            if (movies != null) {
                for (Map.Entry<String, TrackedMovie> entry : movies.entrySet()) {
                    if (entry.getKey() != null && entry.getValue() != null) {
                        TrackedMovie normalized = entry.getValue().normalized();
                        if (!normalized.slug().isBlank()) {
                            clean.put(normalized.key(), normalized);
                        }
                    }
                }
            }
            return new PersistedMovieViews(Collections.unmodifiableMap(clean));
        }
    }
}
