package com.rapphim.warehouse.service;

import com.rapphim.warehouse.exception.ResourceNotFoundException;
import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import javax.crypto.Mac;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;
import javax.crypto.spec.SecretKeySpec;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicLong;

/**
 * Quan ly cac phong xem chung (Watch Together) trong bo nho:
 * trang thai phat dong bo, danh sach thanh vien, chat va kenh SSE thoi gian thuc.
 */
@Service
public class WatchRoomService {

    private static final Logger log = LoggerFactory.getLogger(WatchRoomService.class);

    public static final int MAX_ROOMS = 200;
    public static final long ROOM_IDLE_TTL_MS = TimeUnit.HOURS.toMillis(2);
    public static final int MAX_MEMBERS = 30;
    public static final int MAX_MESSAGES = 50;

    private static final long TOKEN_TTL_MS = TimeUnit.HOURS.toMillis(24);
    private static final long HEARTBEAT_INTERVAL_SEC = 25L;
    private static final int ROOM_ID_LENGTH = 6;
    private static final String ROOM_ID_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
    private static final int PBKDF2_ITERATIONS = 65_536;
    private static final int PBKDF2_KEY_LENGTH = 256;
    private static final int SALT_BYTES = 16;
    private static final int MAX_CHAT_LENGTH = 300;
    private static final String DEFAULT_COLOR = "#c9a45c";
    private static final Set<String> VALID_CONTROL_MODES = Set.of("host_only", "everyone");
    private static final Set<String> VALID_PLAYBACK_ACTIONS = Set.of("play", "pause", "seek");

    private final ConcurrentHashMap<String, Room> rooms = new ConcurrentHashMap<>();
    private final SecureRandom random = new SecureRandom();
    private final byte[] tokenHmacKey;
    private final ScheduledExecutorService scheduler;
    private final AtomicLong joinOrderCounter = new AtomicLong(0);

    public WatchRoomService() {
        byte[] key = new byte[32];
        this.random.nextBytes(key);
        this.tokenHmacKey = key;

        this.scheduler = Executors.newSingleThreadScheduledExecutor(runnable -> {
            Thread thread = new Thread(runnable, "watch-room-heartbeat");
            thread.setDaemon(true);
            return thread;
        });
        this.scheduler.scheduleAtFixedRate(
                this::runHeartbeatAndEviction,
                HEARTBEAT_INTERVAL_SEC,
                HEARTBEAT_INTERVAL_SEC,
                TimeUnit.SECONDS
        );
    }

    @PreDestroy
    public void shutdown() {
        scheduler.shutdownNow();
        for (Room room : rooms.values()) {
            closeAllEmitters(collectAllEmitters(room));
        }
        rooms.clear();
    }

    // ------------------------------------------------------------------ Nghiep vu phong xem chung

    /** Tao phong xem chung moi va tra ve token cho chu phong. */
    public JoinResult createRoom(CreateRoomInput input) {
        if (input == null) {
            throw new IllegalArgumentException("Thiếu thông tin tạo phòng.");
        }
        String movieSlug = requireNonBlank(input.movieSlug(), "Thiếu mã phim (movieSlug).");
        String provider = requireNonBlank(input.provider(), "Thiếu nguồn phim (provider).")
                .toLowerCase(Locale.ROOT);

        long now = System.currentTimeMillis();
        evictExpiredRooms(now);
        if (rooms.size() >= MAX_ROOMS) {
            throw new RoomCapacityException("Hệ thống phòng xem chung đang đầy, vui lòng thử lại sau.");
        }

        int serverIndex = normalizeNonNegativeInt(input.serverIndex());
        int episodeIndex = normalizeNonNegativeInt(input.episodeIndex());
        String movieName = cleanText(input.movieName(), 200, movieSlug);
        String posterUrl = cleanText(input.posterUrl(), 1000, "");
        String episodeName = cleanText(input.episodeName(), 100, "");
        String controlMode = normalizeControlMode(input.controlMode(), "host_only");
        PasswordHash passwordHash = hasText(input.password()) ? hashPassword(input.password()) : null;

        String hostMemberId = UUID.randomUUID().toString();
        String hostName = cleanText(input.hostName(), 40, "Chủ phòng");
        String hostColor = sanitizeColor(input.hostColor(), DEFAULT_COLOR);
        Member hostMember = new Member(hostMemberId, hostName, hostColor, joinOrderCounter.incrementAndGet());

        Room room = allocateRoom(
                movieSlug, provider, movieName, posterUrl,
                serverIndex, episodeIndex, episodeName,
                passwordHash, controlMode, hostMemberId, hostMember, now
        );

        String token = issueToken(room.roomId, hostMemberId, true, now + TOKEN_TTL_MS);
        RoomSnapshot snapshot;
        synchronized (room) {
            snapshot = toSnapshot(room, now);
        }
        return new JoinResult(snapshot, hostMemberId, true, token);
    }

    /** Lay thong tin cong khai cua phong de hien thi truoc khi nhap mat khau/tham gia. */
    public PublicRoomInfo getPublicInfo(String roomId) {
        Room room = findActiveRoom(roomId);
        synchronized (room) {
            return new PublicRoomInfo(
                    room.roomId,
                    room.passwordHash != null,
                    room.movieSlug,
                    room.provider,
                    room.movieName,
                    room.posterUrl,
                    room.serverIndex,
                    room.episodeIndex,
                    room.episodeName,
                    room.controlMode,
                    room.members.size(),
                    room.createdAtMs
            );
        }
    }

    /** Tham gia vao phong xem chung da ton tai. */
    public JoinResult joinRoom(String roomId, JoinRoomInput input) {
        Room room = findActiveRoom(roomId);
        JoinRoomInput safeInput = input == null ? new JoinRoomInput(null, null, null) : input;

        long now = System.currentTimeMillis();
        String memberId = UUID.randomUUID().toString();
        String name = cleanText(safeInput.name(), 40, "Khách");
        String color = sanitizeColor(safeInput.color(), DEFAULT_COLOR);

        RoomSnapshot snapshot;
        MembersEvent membersEvent;
        List<SseEmitter> targets;

        synchronized (room) {
            if (room.passwordHash != null && !verifyPassword(safeInput.password(), room.passwordHash)) {
                throw new InvalidPasswordException("Mật khẩu phòng không đúng.");
            }
            if (room.members.size() >= MAX_MEMBERS) {
                throw new RoomCapacityException("Phòng xem chung đã đạt giới hạn tối đa " + MAX_MEMBERS + " thành viên.");
            }

            Member member = new Member(memberId, name, color, joinOrderCounter.incrementAndGet());
            room.members.put(memberId, member);
            room.lastActiveAtMs = now;

            snapshot = toSnapshot(room, now);
            membersEvent = toMembersEvent(room);
            targets = collectOtherEmitters(room, memberId);
        }

        broadcastEvent(room, targets, "members", membersEvent);
        String token = issueToken(room.roomId, memberId, false, now + TOKEN_TTL_MS);
        return new JoinResult(snapshot, memberId, false, token);
    }

    /** Dang ky kenh SSE de nhan dong bo trang thai va chat thoi gian thuc. */
    public SseEmitter subscribe(String roomId, String token) {
        Room room = findActiveRoom(roomId);
        TokenClaims claims = verifyToken(token, room.roomId);

        SseEmitter emitter = new SseEmitter(0L);
        long now = System.currentTimeMillis();

        Member member;
        RoomSnapshot snapshot;
        MembersEvent membersEvent;
        List<SseEmitter> otherEmitters;

        synchronized (room) {
            member = room.members.computeIfAbsent(claims.memberId(), id -> {
                String fallbackName = id.equals(room.hostMemberId) ? "Chủ phòng" : "Khách";
                return new Member(id, fallbackName, DEFAULT_COLOR, joinOrderCounter.incrementAndGet());
            });
            member.emitters.add(emitter);
            room.lastActiveAtMs = now;

            snapshot = toSnapshot(room, now);
            membersEvent = toMembersEvent(room);
            otherEmitters = collectOtherEmittersExcluding(room, emitter);
        }

        AtomicBoolean cleaned = new AtomicBoolean(false);
        Runnable cleanup = () -> {
            if (cleaned.compareAndSet(false, true)) {
                handleEmitterClosed(room, member, emitter);
            }
        };
        emitter.onCompletion(cleanup);
        emitter.onTimeout(() -> {
            emitter.complete();
            cleanup.run();
        });
        emitter.onError(ex -> cleanup.run());

        try {
            emitter.send(SseEmitter.event()
                    .name("snapshot")
                    .data(snapshot, MediaType.APPLICATION_JSON));
        } catch (IOException | IllegalStateException ex) {
            cleanup.run();
            emitter.completeWithError(ex);
            return emitter;
        }

        broadcastEvent(room, otherEmitters, "members", membersEvent);
        return emitter;
    }

    /** Cap nhat trang thai phat (play/pause/seek/toc do) va phat su kien SSE cho ca phong. */
    public RoomSnapshot updatePlayback(String roomId, String token, PlaybackInput input) {
        if (input == null) {
            throw new IllegalArgumentException("Thiếu thông tin điều khiển phát.");
        }
        Room room = findActiveRoom(roomId);
        TokenClaims claims = verifyToken(token, room.roomId);

        String action = normalizePlaybackAction(input.action());
        double positionSec = validatePositionSec(input.positionSec());
        Double requestedRate = validatePlaybackRate(input.playbackRate());

        long now = System.currentTimeMillis();
        RoomSnapshot snapshot;
        PlaybackEvent event;
        List<SseEmitter> targets;

        synchronized (room) {
            Member actor = requireControlPermission(room, claims.memberId(),
                    "Chỉ chủ phòng mới có quyền điều khiển phát.");

            if ("play".equals(action)) {
                room.playing = true;
            } else if ("pause".equals(action)) {
                room.playing = false;
            }
            room.positionSec = positionSec;
            if (requestedRate != null) {
                room.playbackRate = requestedRate;
            }
            room.stateUpdatedAtMs = now;
            room.lastActiveAtMs = now;

            snapshot = toSnapshot(room, now);
            event = new PlaybackEvent(
                    room.playing,
                    room.positionSec,
                    room.playbackRate,
                    room.stateUpdatedAtMs,
                    actor.memberId,
                    actor.name,
                    action
            );
            targets = collectAllEmitters(room);
        }

        broadcastEvent(room, targets, "playback", event);
        return snapshot;
    }

    /** Chuyen server hoac tap phim, dong thoi dat vi tri phat ve 0 va phat tiep. */
    public RoomSnapshot changeEpisode(String roomId, String token, EpisodeInput input) {
        if (input == null) {
            throw new IllegalArgumentException("Thiếu thông tin tập phim.");
        }
        Room room = findActiveRoom(roomId);
        TokenClaims claims = verifyToken(token, room.roomId);

        int serverIndex = normalizeNonNegativeInt(input.serverIndex());
        int episodeIndex = normalizeNonNegativeInt(input.episodeIndex());
        String episodeName = cleanText(input.episodeName(), 100, "");
        long now = System.currentTimeMillis();

        RoomSnapshot snapshot;
        EpisodeEvent event;
        List<SseEmitter> targets;

        synchronized (room) {
            Member actor = requireControlPermission(room, claims.memberId(),
                    "Chỉ chủ phòng mới có quyền đổi tập phim.");

            room.serverIndex = serverIndex;
            room.episodeIndex = episodeIndex;
            room.episodeName = episodeName;
            room.positionSec = 0.0;
            room.playing = true;
            room.stateUpdatedAtMs = now;
            room.lastActiveAtMs = now;

            snapshot = toSnapshot(room, now);
            event = new EpisodeEvent(
                    room.serverIndex,
                    room.episodeIndex,
                    room.episodeName,
                    room.playing,
                    room.positionSec,
                    room.stateUpdatedAtMs,
                    actor.memberId,
                    actor.name
            );
            targets = collectAllEmitters(room);
        }

        broadcastEvent(room, targets, "episode", event);
        return snapshot;
    }

    /** Doi phim dang xem cho ca phong, dat vi tri phat ve 0 va phat tiep. */
    public RoomSnapshot changeMovie(String roomId, String token, MovieInput input) {
        if (input == null) {
            throw new IllegalArgumentException("Thiếu thông tin phim mới.");
        }
        String movieSlug = requireNonBlank(input.movieSlug(), "Thiếu mã phim (movieSlug).");
        String provider = requireNonBlank(input.provider(), "Thiếu nguồn phim (provider).")
                .toLowerCase(Locale.ROOT);

        Room room = findActiveRoom(roomId);
        TokenClaims claims = verifyToken(token, room.roomId);

        String movieName = cleanText(input.movieName(), 200, movieSlug);
        String posterUrl = cleanText(input.posterUrl(), 1000, "");
        int serverIndex = normalizeNonNegativeInt(input.serverIndex());
        int episodeIndex = normalizeNonNegativeInt(input.episodeIndex());
        String episodeName = cleanText(input.episodeName(), 100, "");
        long now = System.currentTimeMillis();

        RoomSnapshot snapshot;
        MovieChangeEvent event;
        List<SseEmitter> targets;

        synchronized (room) {
            Member actor = requireControlPermission(room, claims.memberId(),
                    "Chỉ chủ phòng mới có quyền đổi phim.");

            room.movieSlug = movieSlug;
            room.provider = provider;
            room.movieName = movieName;
            room.posterUrl = posterUrl;
            room.serverIndex = serverIndex;
            room.episodeIndex = episodeIndex;
            room.episodeName = episodeName;
            room.positionSec = 0.0;
            room.playing = true;
            room.stateUpdatedAtMs = now;
            room.lastActiveAtMs = now;

            snapshot = toSnapshot(room, now);
            event = new MovieChangeEvent(
                    room.movieSlug,
                    room.provider,
                    room.movieName,
                    room.posterUrl,
                    room.serverIndex,
                    room.episodeIndex,
                    room.episodeName,
                    room.playing,
                    room.positionSec,
                    room.stateUpdatedAtMs,
                    actor.memberId,
                    actor.name
            );
            targets = collectAllEmitters(room);
        }

        broadcastEvent(room, targets, "movie", event);
        return snapshot;
    }

    /** Cap nhat cai dat phong (chi chu phong): che do dieu khien va mat khau. */
    public RoomSnapshot updateSettings(String roomId, String token, SettingsInput input) {
        if (input == null) {
            throw new IllegalArgumentException("Thiếu thông tin cài đặt phòng.");
        }
        Room room = findActiveRoom(roomId);
        TokenClaims claims = verifyToken(token, room.roomId);
        long now = System.currentTimeMillis();

        RoomSnapshot snapshot;
        SettingsEvent event;
        List<SseEmitter> targets;

        synchronized (room) {
            requireMember(room, claims.memberId());
            if (!claims.memberId().equals(room.hostMemberId)) {
                throw new RoomForbiddenException("Chỉ chủ phòng mới có quyền thay đổi cài đặt phòng.");
            }

            if (hasText(input.controlMode())) {
                String cleanMode = input.controlMode().trim().toLowerCase(Locale.ROOT);
                if (!VALID_CONTROL_MODES.contains(cleanMode)) {
                    throw new IllegalArgumentException("Chế độ điều khiển không hợp lệ.");
                }
                room.controlMode = cleanMode;
            }

            if (Boolean.TRUE.equals(input.clearPassword())) {
                room.passwordHash = null;
            } else if (hasText(input.password())) {
                room.passwordHash = hashPassword(input.password());
            }

            room.lastActiveAtMs = now;
            snapshot = toSnapshot(room, now);
            event = new SettingsEvent(room.controlMode, room.passwordHash != null);
            targets = collectAllEmitters(room);
        }

        broadcastEvent(room, targets, "settings", event);
        return snapshot;
    }

    /** Gui tin nhan chat trong phong (gioi han lich su toi da 50 tin). */
    public ChatMessage sendChat(String roomId, String token, ChatInput input) {
        if (input == null || !hasText(input.text())) {
            throw new IllegalArgumentException("Nội dung tin nhắn không được để trống.");
        }
        Room room = findActiveRoom(roomId);
        TokenClaims claims = verifyToken(token, room.roomId);
        String text = cleanText(input.text(), MAX_CHAT_LENGTH, "");
        long now = System.currentTimeMillis();

        ChatMessage message;
        List<SseEmitter> targets;

        synchronized (room) {
            Member member = requireMember(room, claims.memberId());
            boolean isHost = member.memberId.equals(room.hostMemberId);
            message = new ChatMessage(
                    UUID.randomUUID().toString(),
                    member.memberId,
                    member.name,
                    member.color,
                    isHost,
                    text,
                    now
            );
            room.messages.addLast(message);
            while (room.messages.size() > MAX_MESSAGES) {
                room.messages.removeFirst();
            }
            room.lastActiveAtMs = now;
            targets = collectAllEmitters(room);
        }

        broadcastEvent(room, targets, "chat", message);
        return message;
    }

    /** Roi phong, dong cac SSE emitter cua thanh vien va chuyen quyen chu phong neu can. */
    public void leaveRoom(String roomId, String token) {
        Room room = findActiveRoom(roomId);
        TokenClaims claims = verifyToken(token, room.roomId);
        long now = System.currentTimeMillis();

        List<SseEmitter> removedEmitters = List.of();
        MembersEvent membersEvent = null;
        List<SseEmitter> remainingTargets = List.of();

        synchronized (room) {
            Member removed = room.members.remove(claims.memberId());
            if (removed != null) {
                removedEmitters = new ArrayList<>(removed.emitters);
                removed.emitters.clear();
            }

            if (claims.memberId().equals(room.hostMemberId) && !room.members.isEmpty()) {
                Member nextHost = room.members.values().stream()
                        .min(Comparator.comparingLong(m -> m.joinOrder))
                        .orElse(null);
                if (nextHost != null) {
                    room.hostMemberId = nextHost.memberId;
                }
            }

            room.lastActiveAtMs = now;
            if (!room.members.isEmpty()) {
                membersEvent = toMembersEvent(room);
                remainingTargets = collectAllEmitters(room);
            }
        }

        closeAllEmitters(removedEmitters);
        if (membersEvent != null && !remainingTargets.isEmpty()) {
            broadcastEvent(room, remainingTargets, "members", membersEvent);
        }
    }

    // ------------------------------------------------------------------ Heartbeat & don dep phong het han

    private void runHeartbeatAndEviction() {
        try {
            long now = System.currentTimeMillis();
            evictExpiredRooms(now);
            PingEvent ping = new PingEvent(now);
            for (Room room : rooms.values()) {
                List<SseEmitter> targets;
                synchronized (room) {
                    targets = collectAllEmitters(room);
                }
                if (!targets.isEmpty()) {
                    broadcastEvent(room, targets, "ping", ping);
                }
            }
        } catch (Throwable ex) {
            log.warn("[watch-room] Loi khi gui heartbeat hoac don phong het han: {}", ex.getMessage());
        }
    }

    private void evictExpiredRooms(long now) {
        for (var entry : rooms.entrySet()) {
            Room room = entry.getValue();
            boolean expired;
            List<SseEmitter> emittersToClose = List.of();
            synchronized (room) {
                expired = isExpired(room, now);
                if (expired) {
                    emittersToClose = collectAllEmitters(room);
                    clearAllEmitters(room);
                }
            }
            if (expired && rooms.remove(entry.getKey(), room)) {
                closeAllEmitters(emittersToClose);
            }
        }
    }

    // ------------------------------------------------------------------ Helpers quan ly phong va SSE

    private Room allocateRoom(String movieSlug, String provider, String movieName, String posterUrl,
                              int serverIndex, int episodeIndex, String episodeName,
                              PasswordHash passwordHash, String controlMode,
                              String hostMemberId, Member hostMember, long now) {
        for (int attempt = 0; attempt < 25; attempt++) {
            String candidateId = generateRoomId();
            Room candidate = new Room(
                    candidateId, movieSlug, provider, movieName, posterUrl,
                    serverIndex, episodeIndex, episodeName,
                    passwordHash, controlMode, hostMemberId, now
            );
            candidate.members.put(hostMemberId, hostMember);
            if (rooms.putIfAbsent(candidateId, candidate) == null) {
                return candidate;
            }
        }
        throw new RoomCapacityException("Không thể cấp mã phòng xem chung lúc này, vui lòng thử lại.");
    }

    private Room findActiveRoom(String rawRoomId) {
        String normalized = normalizeRoomId(rawRoomId);
        if (normalized.isEmpty()) {
            throw new ResourceNotFoundException("ROOM_NOT_FOUND",
                    "Không tìm thấy phòng xem chung hoặc phòng đã hết hạn.");
        }
        Room room = rooms.get(normalized);
        if (room == null) {
            throw new ResourceNotFoundException("ROOM_NOT_FOUND",
                    "Không tìm thấy phòng xem chung hoặc phòng đã hết hạn.");
        }
        long now = System.currentTimeMillis();
        boolean expired;
        List<SseEmitter> emittersToClose = List.of();
        synchronized (room) {
            expired = isExpired(room, now);
            if (expired) {
                emittersToClose = collectAllEmitters(room);
                clearAllEmitters(room);
            }
        }
        if (expired) {
            rooms.remove(normalized, room);
            closeAllEmitters(emittersToClose);
            throw new ResourceNotFoundException("ROOM_NOT_FOUND",
                    "Không tìm thấy phòng xem chung hoặc phòng đã hết hạn.");
        }
        return room;
    }

    private static boolean isExpired(Room room, long now) {
        return now - room.lastActiveAtMs >= ROOM_IDLE_TTL_MS;
    }

    private static Member requireMember(Room room, String memberId) {
        Member member = room.members.get(memberId);
        if (member == null) {
            throw new RoomTokenException("Thành viên không còn trong phòng xem chung.");
        }
        return member;
    }

    private static Member requireControlPermission(Room room, String memberId, String deniedMessage) {
        Member member = requireMember(room, memberId);
        boolean isHost = memberId.equals(room.hostMemberId);
        if (!isHost && !"everyone".equals(room.controlMode)) {
            throw new RoomForbiddenException(deniedMessage);
        }
        return member;
    }

    private void handleEmitterClosed(Room room, Member member, SseEmitter emitter) {
        boolean removed = member.emitters.remove(emitter);
        if (!removed) {
            return;
        }
        MembersEvent event = null;
        List<SseEmitter> targets = List.of();
        synchronized (room) {
            if (member.emitters.isEmpty() && room.members.containsKey(member.memberId)) {
                event = toMembersEvent(room);
                targets = collectAllEmitters(room);
            }
        }
        if (event != null && !targets.isEmpty()) {
            broadcastEvent(room, targets, "members", event);
        }
    }

    private void broadcastEvent(Room room, List<SseEmitter> targets, String eventName, Object payload) {
        if (targets.isEmpty()) {
            return;
        }
        for (SseEmitter emitter : targets) {
            try {
                emitter.send(SseEmitter.event()
                        .name(eventName)
                        .data(payload, MediaType.APPLICATION_JSON));
            } catch (IOException | IllegalStateException ex) {
                removeDeadEmitter(room, emitter);
                try {
                    emitter.complete();
                } catch (RuntimeException ignored) {
                    // Bo qua loi khi dong emitter da ngat ket noi
                }
            }
        }
    }

    private void removeDeadEmitter(Room room, SseEmitter dead) {
        MembersEvent event = null;
        List<SseEmitter> targets = List.of();
        synchronized (room) {
            boolean wentOffline = false;
            for (Member member : room.members.values()) {
                if (member.emitters.remove(dead) && member.emitters.isEmpty()) {
                    wentOffline = true;
                }
            }
            if (wentOffline) {
                event = toMembersEvent(room);
                targets = collectAllEmitters(room);
            }
        }
        if (event != null && !targets.isEmpty()) {
            for (SseEmitter target : targets) {
                try {
                    target.send(SseEmitter.event()
                            .name("members")
                            .data(event, MediaType.APPLICATION_JSON));
                } catch (IOException | IllegalStateException ignored) {
                    // Tranh de quy vo han neu emitter khac cung da ngat
                }
            }
        }
    }

    private static List<SseEmitter> collectAllEmitters(Room room) {
        List<SseEmitter> result = new ArrayList<>();
        for (Member member : room.members.values()) {
            result.addAll(member.emitters);
        }
        return result;
    }

    private static List<SseEmitter> collectOtherEmitters(Room room, String excludedMemberId) {
        List<SseEmitter> result = new ArrayList<>();
        for (Member member : room.members.values()) {
            if (!member.memberId.equals(excludedMemberId)) {
                result.addAll(member.emitters);
            }
        }
        return result;
    }

    private static List<SseEmitter> collectOtherEmittersExcluding(Room room, SseEmitter excluded) {
        List<SseEmitter> result = new ArrayList<>();
        for (Member member : room.members.values()) {
            for (SseEmitter emitter : member.emitters) {
                if (emitter != excluded) {
                    result.add(emitter);
                }
            }
        }
        return result;
    }

    private static void clearAllEmitters(Room room) {
        for (Member member : room.members.values()) {
            member.emitters.clear();
        }
    }

    private static void closeAllEmitters(List<SseEmitter> emitters) {
        for (SseEmitter emitter : emitters) {
            try {
                emitter.complete();
            } catch (RuntimeException ignored) {
                // Bo qua loi khi don dep emitter
            }
        }
    }

    private static RoomSnapshot toSnapshot(Room room, long now) {
        return new RoomSnapshot(
                room.roomId,
                room.passwordHash != null,
                room.movieSlug,
                room.provider,
                room.movieName,
                room.posterUrl,
                room.serverIndex,
                room.episodeIndex,
                room.episodeName,
                room.playing,
                room.positionSec,
                room.playbackRate,
                room.stateUpdatedAtMs,
                room.controlMode,
                room.hostMemberId,
                toMemberViews(room),
                List.copyOf(room.messages),
                now
        );
    }

    private static MembersEvent toMembersEvent(Room room) {
        return new MembersEvent(room.hostMemberId, toMemberViews(room));
    }

    private static List<MemberView> toMemberViews(Room room) {
        return room.members.values().stream()
                .sorted(Comparator.comparingLong(m -> m.joinOrder))
                .map(m -> new MemberView(
                        m.memberId,
                        m.name,
                        m.color,
                        m.memberId.equals(room.hostMemberId),
                        !m.emitters.isEmpty()
                ))
                .toList();
    }

    // ------------------------------------------------------------------ Bao mat: Ma phong, PBKDF2 & HMAC Token

    private String generateRoomId() {
        StringBuilder sb = new StringBuilder(ROOM_ID_LENGTH);
        for (int i = 0; i < ROOM_ID_LENGTH; i++) {
            sb.append(ROOM_ID_ALPHABET.charAt(random.nextInt(ROOM_ID_ALPHABET.length())));
        }
        return sb.toString();
    }

    private static String normalizeRoomId(String raw) {
        return raw == null ? "" : raw.trim().toUpperCase(Locale.ROOT);
    }

    private PasswordHash hashPassword(String password) {
        byte[] salt = new byte[SALT_BYTES];
        random.nextBytes(salt);
        byte[] hash = pbkdf2(password, salt);
        return new PasswordHash(salt, hash);
    }

    private static boolean verifyPassword(String candidate, PasswordHash stored) {
        if (!hasText(candidate) || stored == null) {
            return false;
        }
        byte[] actual = pbkdf2(candidate, stored.salt());
        return MessageDigest.isEqual(stored.hash(), actual);
    }

    private static byte[] pbkdf2(String password, byte[] salt) {
        try {
            SecretKeyFactory factory = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256");
            PBEKeySpec spec = new PBEKeySpec(password.toCharArray(), salt, PBKDF2_ITERATIONS, PBKDF2_KEY_LENGTH);
            try {
                return factory.generateSecret(spec).getEncoded();
            } finally {
                spec.clearPassword();
            }
        } catch (GeneralSecurityException ex) {
            throw new IllegalStateException("Không thể băm mật khẩu phòng.", ex);
        }
    }

    private String issueToken(String roomId, String memberId, boolean host, long expMs) {
        String payload = roomId + "|" + memberId + "|" + (host ? "1" : "0") + "|" + expMs;
        String encodedPayload = Base64.getUrlEncoder().withoutPadding()
                .encodeToString(payload.getBytes(StandardCharsets.UTF_8));
        byte[] signature = hmacSha256(encodedPayload.getBytes(StandardCharsets.UTF_8));
        String encodedSig = Base64.getUrlEncoder().withoutPadding().encodeToString(signature);
        return encodedPayload + "." + encodedSig;
    }

    private TokenClaims verifyToken(String rawToken, String expectedRoomId) {
        if (!hasText(rawToken)) {
            throw new RoomTokenException("Thiếu token xác thực phòng xem chung.");
        }
        String trimmed = rawToken.trim();
        String[] segments = trimmed.split("\\.", -1);
        if (segments.length != 2 || segments[0].isEmpty() || segments[1].isEmpty()) {
            throw new RoomTokenException("Token phòng xem chung không hợp lệ.");
        }

        byte[] actualSig;
        byte[] payloadBytes;
        try {
            actualSig = Base64.getUrlDecoder().decode(segments[1]);
            payloadBytes = Base64.getUrlDecoder().decode(segments[0]);
        } catch (IllegalArgumentException ex) {
            throw new RoomTokenException("Token phòng xem chung không hợp lệ.");
        }

        byte[] expectedSig = hmacSha256(segments[0].getBytes(StandardCharsets.UTF_8));
        if (!MessageDigest.isEqual(expectedSig, actualSig)) {
            throw new RoomTokenException("Token phòng xem chung không hợp lệ.");
        }

        String payload = new String(payloadBytes, StandardCharsets.UTF_8);
        String[] parts = payload.split("\\|", -1);
        if (parts.length != 4) {
            throw new RoomTokenException("Token phòng xem chung không hợp lệ.");
        }

        String tokenRoomId = parts[0];
        String memberId = parts[1];
        String hostFlag = parts[2];
        long expMs;
        try {
            expMs = Long.parseLong(parts[3]);
        } catch (NumberFormatException ex) {
            throw new RoomTokenException("Token phòng xem chung không hợp lệ.");
        }

        if (!MessageDigest.isEqual(
                tokenRoomId.getBytes(StandardCharsets.UTF_8),
                expectedRoomId.getBytes(StandardCharsets.UTF_8))) {
            throw new RoomTokenException("Token không khớp với phòng xem chung này.");
        }
        if (System.currentTimeMillis() > expMs) {
            throw new RoomTokenException("Phiên phòng xem chung đã hết hạn.");
        }
        if (!hasText(memberId) || (!"1".equals(hostFlag) && !"0".equals(hostFlag))) {
            throw new RoomTokenException("Token phòng xem chung không hợp lệ.");
        }

        return new TokenClaims(tokenRoomId, memberId, "1".equals(hostFlag), expMs);
    }

    private byte[] hmacSha256(byte[] data) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(tokenHmacKey, "HmacSHA256"));
            return mac.doFinal(data);
        } catch (GeneralSecurityException ex) {
            throw new IllegalStateException("Không thể ký token phòng.", ex);
        }
    }

    // ------------------------------------------------------------------ Helpers validate du lieu

    private static boolean hasText(String value) {
        return value != null && !value.isBlank();
    }

    private static String requireNonBlank(String value, String message) {
        if (!hasText(value)) {
            throw new IllegalArgumentException(message);
        }
        return value.trim();
    }

    private static String cleanText(String raw, int maxLen, String fallback) {
        if (raw == null) {
            return fallback;
        }
        String trimmed = raw.trim();
        if (trimmed.isEmpty()) {
            return fallback;
        }
        return trimmed.length() > maxLen ? trimmed.substring(0, maxLen) : trimmed;
    }

    private static String sanitizeColor(String raw, String fallback) {
        if (raw == null) {
            return fallback;
        }
        String trimmed = raw.trim();
        return trimmed.matches("^#[0-9a-fA-F]{3,8}$") ? trimmed : fallback;
    }

    private static int normalizeNonNegativeInt(Integer value) {
        return value == null ? 0 : Math.max(0, value);
    }

    private static String normalizeControlMode(String raw, String fallback) {
        if (!hasText(raw)) {
            return fallback;
        }
        String normalized = raw.trim().toLowerCase(Locale.ROOT);
        return VALID_CONTROL_MODES.contains(normalized) ? normalized : fallback;
    }

    private static String normalizePlaybackAction(String raw) {
        if (!hasText(raw)) {
            throw new IllegalArgumentException("Thiếu hành động điều khiển phát (play, pause, seek).");
        }
        String normalized = raw.trim().toLowerCase(Locale.ROOT);
        if (!VALID_PLAYBACK_ACTIONS.contains(normalized)) {
            throw new IllegalArgumentException("Hành động phát không hợp lệ (chỉ hỗ trợ play, pause, seek).");
        }
        return normalized;
    }

    private static double validatePositionSec(double positionSec) {
        if (Double.isNaN(positionSec) || Double.isInfinite(positionSec)) {
            throw new IllegalArgumentException("Vị trí phát không hợp lệ.");
        }
        return Math.max(0.0, positionSec);
    }

    private static Double validatePlaybackRate(Double rate) {
        if (rate == null) {
            return null;
        }
        if (Double.isNaN(rate) || Double.isInfinite(rate)) {
            throw new IllegalArgumentException("Tốc độ phát không hợp lệ.");
        }
        return Math.min(2.0, Math.max(0.25, rate));
    }

    // ------------------------------------------------------------------ Internal State

    private static final class Room {
        final String roomId;
        String movieSlug;
        String provider;
        String movieName;
        String posterUrl;
        int serverIndex;
        int episodeIndex;
        String episodeName;
        boolean playing;
        double positionSec;
        double playbackRate = 1.0;
        long stateUpdatedAtMs;
        PasswordHash passwordHash;
        String controlMode;
        String hostMemberId;
        final long createdAtMs;
        long lastActiveAtMs;
        final ConcurrentHashMap<String, Member> members = new ConcurrentHashMap<>();
        final ArrayDeque<ChatMessage> messages = new ArrayDeque<>();

        Room(String roomId, String movieSlug, String provider, String movieName, String posterUrl,
             int serverIndex, int episodeIndex, String episodeName,
             PasswordHash passwordHash, String controlMode, String hostMemberId, long now) {
            this.roomId = roomId;
            this.movieSlug = movieSlug;
            this.provider = provider;
            this.movieName = movieName;
            this.posterUrl = posterUrl;
            this.serverIndex = serverIndex;
            this.episodeIndex = episodeIndex;
            this.episodeName = episodeName;
            this.playing = false;
            this.positionSec = 0.0;
            this.stateUpdatedAtMs = now;
            this.passwordHash = passwordHash;
            this.controlMode = controlMode;
            this.hostMemberId = hostMemberId;
            this.createdAtMs = now;
            this.lastActiveAtMs = now;
        }
    }

    private static final class Member {
        final String memberId;
        final String name;
        final String color;
        final long joinOrder;
        final CopyOnWriteArrayList<SseEmitter> emitters = new CopyOnWriteArrayList<>();

        Member(String memberId, String name, String color, long joinOrder) {
            this.memberId = memberId;
            this.name = name;
            this.color = color;
            this.joinOrder = joinOrder;
        }
    }

    private record PasswordHash(byte[] salt, byte[] hash) {}

    private record TokenClaims(String roomId, String memberId, boolean host, long expMs) {}

    // ------------------------------------------------------------------ Exceptions & Public DTOs

    public static class InvalidPasswordException extends RuntimeException {
        public InvalidPasswordException(String message) {
            super(message);
        }
    }

    public static class RoomForbiddenException extends RuntimeException {
        public RoomForbiddenException(String message) {
            super(message);
        }
    }

    public static class RoomTokenException extends RuntimeException {
        public RoomTokenException(String message) {
            super(message);
        }
    }

    public static class RoomCapacityException extends IllegalStateException {
        public RoomCapacityException(String message) {
            super(message);
        }
    }

    public record CreateRoomInput(
            String movieSlug,
            String provider,
            String movieName,
            String posterUrl,
            Integer serverIndex,
            Integer episodeIndex,
            String episodeName,
            String password,
            String controlMode,
            String hostName,
            String hostColor
    ) {}

    public record JoinRoomInput(
            String password,
            String name,
            String color
    ) {}

    public record PlaybackInput(
            String action,
            double positionSec,
            Double playbackRate
    ) {}

    public record EpisodeInput(
            Integer serverIndex,
            Integer episodeIndex,
            String episodeName
    ) {}

    public record MovieInput(
            String movieSlug,
            String provider,
            String movieName,
            String posterUrl,
            Integer serverIndex,
            Integer episodeIndex,
            String episodeName
    ) {}

    public record SettingsInput(
            String controlMode,
            String password,
            Boolean clearPassword
    ) {}

    public record ChatInput(
            String text
    ) {}

    public record JoinResult(
            RoomSnapshot room,
            String memberId,
            boolean host,
            String token
    ) {}

    public record PublicRoomInfo(
            String roomId,
            boolean hasPassword,
            String movieSlug,
            String provider,
            String movieName,
            String posterUrl,
            int serverIndex,
            int episodeIndex,
            String episodeName,
            String controlMode,
            int memberCount,
            long createdAtMs
    ) {}

    public record MemberView(
            String memberId,
            String name,
            String color,
            boolean host,
            boolean online
    ) {}

    public record ChatMessage(
            String id,
            String memberId,
            String name,
            String color,
            boolean host,
            String text,
            long createdAtMs
    ) {}

    public record RoomSnapshot(
            String roomId,
            boolean hasPassword,
            String movieSlug,
            String provider,
            String movieName,
            String posterUrl,
            int serverIndex,
            int episodeIndex,
            String episodeName,
            boolean playing,
            double positionSec,
            double playbackRate,
            long stateUpdatedAtMs,
            String controlMode,
            String hostMemberId,
            List<MemberView> members,
            List<ChatMessage> messages,
            long serverNowMs
    ) {}

    public record PlaybackEvent(
            boolean playing,
            double positionSec,
            double playbackRate,
            long stateUpdatedAtMs,
            String actorId,
            String actorName,
            String action
    ) {}

    public record EpisodeEvent(
            int serverIndex,
            int episodeIndex,
            String episodeName,
            boolean playing,
            double positionSec,
            long stateUpdatedAtMs,
            String actorId,
            String actorName
    ) {}

    public record MovieChangeEvent(
            String movieSlug,
            String provider,
            String movieName,
            String posterUrl,
            int serverIndex,
            int episodeIndex,
            String episodeName,
            boolean playing,
            double positionSec,
            long stateUpdatedAtMs,
            String actorId,
            String actorName
    ) {}

    public record SettingsEvent(
            String controlMode,
            boolean hasPassword
    ) {}

    public record MembersEvent(
            String hostMemberId,
            List<MemberView> members
    ) {}

    public record PingEvent(long serverNowMs) {}
}
