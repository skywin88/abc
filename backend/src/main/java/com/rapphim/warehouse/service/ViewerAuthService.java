package com.rapphim.warehouse.service;

import com.rapphim.warehouse.config.AdminProperties;
import com.rapphim.warehouse.exception.ResourceNotFoundException;
import com.rapphim.warehouse.exception.UnauthorizedException;
import com.rapphim.warehouse.service.admin.AdminUsersService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import tools.jackson.databind.ObjectMapper;

import javax.crypto.Mac;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;
import javax.crypto.spec.SecretKeySpec;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;

/**
 * Quan ly tai khoan nguoi xem va dong bo thu vien ca nhan (yeu thich, lich su,
 * tim kiem, vi tri dang xem) luu nguyen tu vao {@code viewer-state.json}.
 */
@Service
public class ViewerAuthService {

    private static final Logger log = LoggerFactory.getLogger(ViewerAuthService.class);

    public static final int MAX_FAVORITES = 200;
    public static final int MAX_HISTORY = 30;
    public static final int MAX_SEARCHES = 30;
    public static final int MAX_POSITIONS = 500;

    private static final int PBKDF2_ITERATIONS = 65_536;
    private static final int PBKDF2_KEY_BITS = 256;
    private static final int SALT_BYTES = 16;
    private static final String PBKDF2_ALGORITHM = "PBKDF2WithHmacSHA256";

    private static final long TOKEN_TTL_MS = TimeUnit.DAYS.toMillis(7);
    private static final int MAX_LOGIN_FAILS = 5;
    private static final long LOGIN_WINDOW_MS = TimeUnit.MINUTES.toMillis(15);

    private static final Pattern EMAIL_PATTERN =
            Pattern.compile("^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}$");
    private static final Set<String> VALID_COLORS =
            Set.of("brand", "blue", "green", "purple", "amber", "slate");

    private final AdminProperties adminProperties;
    private final ObjectMapper mapper;
    private final ObjectProvider<AdminUsersService> adminUsersProvider;
    private final SecureRandom random = new SecureRandom();
    private final byte[] hmacKey;
    private final ConcurrentHashMap<String, LoginAttempt> loginAttempts = new ConcurrentHashMap<>();

    private volatile PersistedViewerState state;

    public ViewerAuthService(AdminProperties adminProperties, ObjectMapper mapper) {
        this(adminProperties, mapper, null);
    }

    @Autowired
    public ViewerAuthService(AdminProperties adminProperties,
                             ObjectMapper mapper,
                             ObjectProvider<AdminUsersService> adminUsersProvider) {
        this.adminProperties = adminProperties;
        this.mapper = mapper;
        this.adminUsersProvider = adminUsersProvider;

        PersistedViewerState loaded = loadOrDefault();
        if (adminProperties.isConfigured()) {
            this.hmacKey = sha256Bytes("rapphim-viewer:" + adminProperties.token());
            this.state = loaded;
        } else {
            byte[] existingKey = decodeSecretKey(loaded.hmacSecretBase64());
            if (existingKey != null) {
                this.hmacKey = existingKey;
                this.state = loaded;
            } else {
                byte[] freshKey = new byte[32];
                this.random.nextBytes(freshKey);
                String secretBase64 = Base64.getEncoder().encodeToString(freshKey);
                PersistedViewerState initialized = new PersistedViewerState(
                        secretBase64, loaded.accounts(), loaded.libraries());
                persistAndSwap(initialized);
                this.hmacKey = freshKey;
            }
        }
    }

    // ------------------------------------------------------------------ dang ky & dang nhap

    /** Dang ky tai khoan nguoi xem moi va cap token dang nhap. */
    public AuthResult register(RegisterInput input) {
        return register(input, null, null, null);
    }

    /** Dang ky tai khoan nguoi xem moi kem thong tin IP/thiet bi va dong bo AdminUsersService. */
    public AuthResult register(RegisterInput input, String clientIp, String userAgent, String cfCountry) {
        AdminUsersService users = adminUsers();
        if (users != null) {
            users.assertIpNotBlocked(clientIp);
        }
        if (input == null) {
            throw new IllegalArgumentException("Thiếu thông tin đăng ký.");
        }
        String email = normalizeEmail(input.email());
        if (email.isEmpty() || email.length() > 160 || !EMAIL_PATTERN.matcher(email).matches()) {
            throw new IllegalArgumentException("Email không hợp lệ.");
        }
        String password = input.password();
        if (password == null || password.isBlank() || password.length() < 6 || password.length() > 128) {
            throw new IllegalArgumentException("Mật khẩu phải từ 6 đến 128 ký tự.");
        }

        String localPart = email.substring(0, email.indexOf('@'));
        String defaultName = localPart.length() > 40 ? localPart.substring(0, 40) : localPart;
        String displayName = cleanText(input.name(), 40, defaultName);
        String color = normalizeColor(input.color(), "brand");
        String passwordHash = hashPassword(password);

        ViewerAccount created;
        synchronized (this) {
            for (ViewerAccount existing : state.accounts()) {
                if (existing.email().equals(email)) {
                    throw new EmailExistsException("Email này đã được đăng ký.");
                }
            }
            created = new ViewerAccount(
                    UUID.randomUUID().toString(),
                    email,
                    displayName,
                    color,
                    passwordHash,
                    Instant.now().toString()
            );
            List<ViewerAccount> nextAccounts = new ArrayList<>(state.accounts().size() + 1);
            nextAccounts.addAll(state.accounts());
            nextAccounts.add(created);
            persistAndSwap(state.withAccounts(List.copyOf(nextAccounts)));
        }

        IssuedToken issued = issueToken(created, 0L);
        if (users != null) {
            users.onViewerRegistered(created, clientIp, userAgent, cfCountry);
            users.onViewerLoggedIn(created, issued.iatMs(), clientIp, userAgent, cfCountry);
        }
        return new AuthResult(toProfileView(created), issued.token());
    }

    /** Dang nhap bang email va mat khau, co gioi han so lan thu sai theo IP + email. */
    public AuthResult login(LoginInput input, String clientIp) {
        return login(input, clientIp, null, null);
    }

    /** Dang nhap nguoi xem kem kiem tra IP ban, ban tai khoan va cap nhat tracking. */
    public AuthResult login(LoginInput input, String clientIp, String userAgent, String cfCountry) {
        AdminUsersService users = adminUsers();
        if (users != null) {
            users.assertIpNotBlocked(clientIp);
        }
        String email = input == null ? "" : normalizeEmail(input.email());
        String password = input == null ? null : input.password();
        String throttleKey = normalizeClientIp(clientIp) + ":" + email;
        long now = System.currentTimeMillis();

        LoginAttempt attempt = loginAttempts.get(throttleKey);
        if (attempt != null && now - attempt.windowStart() < LOGIN_WINDOW_MS && attempt.failures() >= MAX_LOGIN_FAILS) {
            throw new RateLimitException("Thử đăng nhập sai quá nhiều lần. Vui lòng đợi 15 phút.");
        }

        if (email.isEmpty() || password == null || password.isEmpty()) {
            recordLoginFailure(throttleKey, now);
            throw new UnauthorizedException("Email hoặc mật khẩu không đúng.");
        }

        ViewerAccount matched = findAccountByEmail(email);
        if (matched == null || !verifyPassword(password, matched.passwordHash())) {
            recordLoginFailure(throttleKey, now);
            throw new UnauthorizedException("Email hoặc mật khẩu không đúng.");
        }

        loginAttempts.remove(throttleKey);
        long minEpoch = 0L;
        if (users != null) {
            users.assertAccountNotBanned(matched.id());
            minEpoch = users.sessionMinEpochForUser(matched.id());
        }
        IssuedToken issued = issueToken(matched, minEpoch);
        if (users != null) {
            users.onViewerLoggedIn(matched, issued.iatMs(), clientIp, userAgent, cfCountry);
        }
        return new AuthResult(toProfileView(matched), issued.token());
    }

    // ------------------------------------------------------------------ ho so & thu vien

    /** Tra ve thong tin ho so cua nguoi xem dang dang nhap. */
    public ViewerProfileView me(String token) {
        return toProfileView(requireAuthenticatedAccount(token));
    }

    /** Cap nhat ten hien thi va mau dai dien cho nguoi xem. */
    public ViewerProfileView updateProfile(String token, ProfileUpdateInput input) {
        ViewerAccount updated;
        synchronized (this) {
            ViewerAccount current = requireAuthenticatedAccount(token);
            if (input == null) {
                return toProfileView(current);
            }

            String nextName = cleanText(input.name(), 40, current.displayName());
            String nextColor = (input.color() == null || input.color().isBlank())
                    ? current.color()
                    : normalizeColor(input.color(), current.color());

            updated = new ViewerAccount(
                    current.id(),
                    current.email(),
                    nextName,
                    nextColor,
                    current.passwordHash(),
                    current.createdAt()
            );

            List<ViewerAccount> nextAccounts = new ArrayList<>(state.accounts().size());
            for (ViewerAccount account : state.accounts()) {
                nextAccounts.add(account.id().equals(current.id()) ? updated : account);
            }
            persistAndSwap(state.withAccounts(List.copyOf(nextAccounts)));
        }
        AdminUsersService users = adminUsers();
        if (users != null) {
            users.onViewerProfileUpdated(updated);
        }
        return toProfileView(updated);
    }

    /** Doc thu vien ca nhan cua nguoi xem, tra ve rong neu chua tung luu. */
    public ViewerLibrary getLibrary(String token) {
        ViewerAccount account = requireAuthenticatedAccount(token);
        ViewerLibrary saved = state.libraries().get(account.id());
        return saved != null ? saved : ViewerLibrary.empty();
    }

    /** Luu thu vien ca nhan sau khi lam sach va gioi han kich thuoc cac danh sach. */
    public ViewerLibrary saveLibrary(String token, ViewerLibrary input) {
        return saveLibrary(token, input, null);
    }

    /** Luu thu vien ca nhan kem ghi nhan hoat dong ve AdminUsersService. */
    public ViewerLibrary saveLibrary(String token, ViewerLibrary input, String clientIp) {
        ViewerAccount account;
        ViewerLibrary sanitized;
        synchronized (this) {
            account = requireAuthenticatedAccount(token);
            sanitized = sanitizeLibrary(input);

            Map<String, ViewerLibrary> nextLibraries = new LinkedHashMap<>(state.libraries());
            nextLibraries.put(account.id(), sanitized);
            persistAndSwap(state.withLibraries(Collections.unmodifiableMap(nextLibraries)));
        }
        AdminUsersService users = adminUsers();
        if (users != null) {
            users.recordLibrarySync(account.id(), clientIp);
        }
        return sanitized;
    }

    // ------------------------------------------------------------------ tich hop AdminUsersService

    /** Tra ve ban sao danh sach tai khoan nguoi xem cho AdminUsersService dong bo. */
    public List<ViewerAccount> snapshotAccounts() {
        return List.copyOf(state.accounts());
    }

    /** Doc thu vien da luu cua mot nguoi xem cho ngan chi tiet Admin. */
    public ViewerLibrary librarySnapshot(String userId) {
        if (userId == null || userId.isBlank()) {
            return ViewerLibrary.empty();
        }
        return state.libraries().getOrDefault(userId, ViewerLibrary.empty());
    }

    /** Dat lai mat khau nguoi xem tu trang quan tri va luu ngay xuong dia. */
    public synchronized void adminSetPassword(String userId, String newPlainPassword) {
        if (newPlainPassword == null || newPlainPassword.isBlank()
                || newPlainPassword.length() < 6 || newPlainPassword.length() > 128) {
            throw new IllegalArgumentException("Mật khẩu phải từ 6 đến 128 ký tự.");
        }
        String newHash = hashPassword(newPlainPassword);
        List<ViewerAccount> nextAccounts = new ArrayList<>(state.accounts().size());
        boolean found = false;
        for (ViewerAccount acc : state.accounts()) {
            if (acc.id().equals(userId)) {
                found = true;
                nextAccounts.add(new ViewerAccount(
                        acc.id(), acc.email(), acc.displayName(), acc.color(), newHash, acc.createdAt()));
            } else {
                nextAccounts.add(acc);
            }
        }
        if (!found) {
            throw new ResourceNotFoundException("USER_NOT_FOUND", "Không tìm thấy tài khoản người xem.");
        }
        persistAndSwap(state.withAccounts(List.copyOf(nextAccounts)));
    }

    /** Giai ma an toan X-Viewer-Token (tra ve null neu sai/het han/bi thu hoi/bi khoa). */
    public String resolveUserIdIfValid(String token) {
        try {
            return requireAuthenticatedAccount(token).id();
        } catch (RuntimeException ex) {
            return null;
        }
    }

    /** Xac thuc X-Viewer-Token cho Pulse/Support/Ack va tra ve userId. */
    public String authenticateTokenUserId(String token) {
        return requireAuthenticatedAccount(token).id();
    }

    private AdminUsersService adminUsers() {
        return adminUsersProvider != null ? adminUsersProvider.getIfAvailable() : null;
    }

    // ------------------------------------------------------------------ xac thuc token & mat khau

    private ViewerAccount requireAuthenticatedAccount(String token) {
        if (token == null || token.isBlank()) {
            throw new UnauthorizedException("Phiên đăng nhập không hợp lệ hoặc đã hết hạn.");
        }
        String trimmed = token.trim();
        int dot = trimmed.indexOf('.');
        if (dot <= 0 || dot == trimmed.length() - 1) {
            throw new UnauthorizedException("Phiên đăng nhập không hợp lệ hoặc đã hết hạn.");
        }

        String payloadB64 = trimmed.substring(0, dot);
        String sigB64 = trimmed.substring(dot + 1);

        byte[] providedSig;
        try {
            providedSig = Base64.getUrlDecoder().decode(sigB64);
        } catch (IllegalArgumentException ex) {
            throw new UnauthorizedException("Phiên đăng nhập không hợp lệ hoặc đã hết hạn.");
        }

        byte[] expectedSig = hmacSha256(payloadB64.getBytes(StandardCharsets.UTF_8));
        if (!MessageDigest.isEqual(providedSig, expectedSig)) {
            throw new UnauthorizedException("Phiên đăng nhập không hợp lệ hoặc đã hết hạn.");
        }

        String[] parts;
        long expMs;
        long iatMs;
        try {
            String decoded = new String(Base64.getUrlDecoder().decode(payloadB64), StandardCharsets.UTF_8);
            parts = decoded.split("\\|", 4);
            if (parts.length != 3 && parts.length != 4) {
                throw new UnauthorizedException("Phiên đăng nhập không hợp lệ hoặc đã hết hạn.");
            }
            expMs = Long.parseLong(parts[2]);
            iatMs = parts.length == 4 ? Long.parseLong(parts[3]) : (expMs - TOKEN_TTL_MS);
        } catch (RuntimeException ex) {
            throw new UnauthorizedException("Phiên đăng nhập không hợp lệ hoặc đã hết hạn.");
        }

        if (System.currentTimeMillis() > expMs) {
            throw new UnauthorizedException("Phiên đăng nhập không hợp lệ hoặc đã hết hạn.");
        }

        String userId = parts[0];
        String email = parts[1];
        for (ViewerAccount account : state.accounts()) {
            if (account.id().equals(userId) && account.email().equals(email)) {
                AdminUsersService users = adminUsers();
                if (users != null) {
                    users.assertViewerSessionValid(account.id(), iatMs);
                }
                return account;
            }
        }
        throw new UnauthorizedException("Phiên đăng nhập không hợp lệ hoặc đã hết hạn.");
    }

    private IssuedToken issueToken(ViewerAccount account, long minEpoch) {
        long now = System.currentTimeMillis();
        long iatMs = Math.max(now, minEpoch + 1);
        long expMs = now + TOKEN_TTL_MS;
        String payload = Base64.getUrlEncoder().withoutPadding().encodeToString(
                (account.id() + "|" + account.email() + "|" + expMs + "|" + iatMs).getBytes(StandardCharsets.UTF_8));
        String sig = Base64.getUrlEncoder().withoutPadding().encodeToString(
                hmacSha256(payload.getBytes(StandardCharsets.UTF_8)));
        return new IssuedToken(payload + "." + sig, iatMs);
    }

    private record IssuedToken(String token, long iatMs) {}

    private byte[] hmacSha256(byte[] data) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(hmacKey, "HmacSHA256"));
            return mac.doFinal(data);
        } catch (GeneralSecurityException ex) {
            throw new IllegalStateException("Không thể ký token xác thực.", ex);
        }
    }

    private String hashPassword(String plain) {
        byte[] salt = new byte[SALT_BYTES];
        random.nextBytes(salt);
        byte[] derived = pbkdf2(plain.toCharArray(), salt, PBKDF2_ITERATIONS, PBKDF2_KEY_BITS);
        return Base64.getEncoder().encodeToString(salt) + ":" + Base64.getEncoder().encodeToString(derived);
    }

    private static boolean verifyPassword(String plain, String stored) {
        if (plain == null || stored == null) {
            return false;
        }
        int sep = stored.indexOf(':');
        if (sep <= 0 || sep == stored.length() - 1) {
            return false;
        }
        try {
            byte[] salt = Base64.getDecoder().decode(stored.substring(0, sep));
            byte[] expected = Base64.getDecoder().decode(stored.substring(sep + 1));
            if (salt.length == 0 || expected.length == 0) {
                return false;
            }
            byte[] actual = pbkdf2(plain.toCharArray(), salt, PBKDF2_ITERATIONS, expected.length * 8);
            return MessageDigest.isEqual(actual, expected);
        } catch (IllegalArgumentException ex) {
            return false;
        }
    }

    private static byte[] pbkdf2(char[] password, byte[] salt, int iterations, int keyBits) {
        PBEKeySpec spec = new PBEKeySpec(password, salt, iterations, keyBits);
        try {
            SecretKeyFactory factory = SecretKeyFactory.getInstance(PBKDF2_ALGORITHM);
            return factory.generateSecret(spec).getEncoded();
        } catch (GeneralSecurityException ex) {
            throw new IllegalStateException("Không thể băm mật khẩu.", ex);
        } finally {
            spec.clearPassword();
        }
    }

    // ------------------------------------------------------------------ luu tru nguyen tu

    private Path stateFile() {
        Path sourcesPath = Path.of(adminProperties.sourcesFile()).toAbsolutePath();
        Path parent = sourcesPath.getParent();
        return (parent != null ? parent : Path.of("data").toAbsolutePath()).resolve("viewer-state.json");
    }

    private PersistedViewerState loadOrDefault() {
        Path path = stateFile();
        if (!Files.exists(path)) {
            return PersistedViewerState.defaults();
        }
        try {
            PersistedViewerState loaded = mapper.readValue(path.toFile(), PersistedViewerState.class);
            return loaded == null ? PersistedViewerState.defaults() : loaded.normalized();
        } catch (RuntimeException ex) {
            log.warn("[viewer-state] Tep {} hong ({}), dung trang thai mac dinh.", path, ex.getMessage());
            return PersistedViewerState.defaults();
        }
    }

    private void persistAndSwap(PersistedViewerState next) {
        try {
            writeToDisk(next);
            this.state = next;
        } catch (IOException ex) {
            throw new IllegalStateException("Không ghi được dữ liệu người xem xuống ổ đĩa.", ex);
        }
    }

    private void writeToDisk(PersistedViewerState target) throws IOException {
        Path file = stateFile();
        Path dir = file.getParent();
        if (dir != null) {
            Files.createDirectories(dir);
        }
        Path temp = Files.createTempFile(dir, "viewer-state", ".tmp");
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

    private ViewerAccount findAccountByEmail(String email) {
        for (ViewerAccount account : state.accounts()) {
            if (account.email().equals(email)) {
                return account;
            }
        }
        return null;
    }

    private void recordLoginFailure(String key, long now) {
        if (loginAttempts.size() > 10_000) {
            loginAttempts.entrySet().removeIf(entry -> now - entry.getValue().windowStart() >= LOGIN_WINDOW_MS);
        }
        loginAttempts.compute(key, (k, existing) -> {
            if (existing == null || now - existing.windowStart() >= LOGIN_WINDOW_MS) {
                return new LoginAttempt(now, 1);
            }
            return new LoginAttempt(existing.windowStart(), existing.failures() + 1);
        });
    }

    private static ViewerProfileView toProfileView(ViewerAccount account) {
        return new ViewerProfileView(
                account.id(),
                account.email(),
                account.displayName(),
                account.color(),
                account.createdAt()
        );
    }

    private static ViewerLibrary sanitizeLibrary(ViewerLibrary input) {
        if (input == null) {
            return new ViewerLibrary(List.of(), List.of(), List.of(), Map.of(), Instant.now().toString());
        }
        return new ViewerLibrary(
                capList(input.favorites(), MAX_FAVORITES),
                capList(input.history(), MAX_HISTORY),
                capList(input.searches(), MAX_SEARCHES),
                sanitizePositions(input.positions()),
                Instant.now().toString()
        );
    }

    private static List<Object> capList(List<Object> raw, int limit) {
        if (raw == null || raw.isEmpty()) {
            return List.of();
        }
        List<Object> result = new ArrayList<>(Math.min(raw.size(), limit));
        for (Object item : raw) {
            if (item == null) {
                continue;
            }
            result.add(item);
            if (result.size() >= limit) {
                break;
            }
        }
        return List.copyOf(result);
    }

    private static Map<String, Integer> sanitizePositions(Map<String, Integer> raw) {
        if (raw == null || raw.isEmpty()) {
            return Map.of();
        }
        Map<String, Integer> result = new LinkedHashMap<>();
        for (Map.Entry<String, Integer> entry : raw.entrySet()) {
            String key = entry.getKey();
            Integer val = entry.getValue();
            if (key == null || key.isBlank() || val == null || val <= 0) {
                continue;
            }
            String cleanKey = key.trim();
            if (cleanKey.length() > 200) {
                cleanKey = cleanKey.substring(0, 200);
            }
            result.put(cleanKey, val);
            if (result.size() >= MAX_POSITIONS) {
                break;
            }
        }
        return Collections.unmodifiableMap(result);
    }

    private static byte[] decodeSecretKey(String base64) {
        if (base64 == null || base64.isBlank()) {
            return null;
        }
        try {
            byte[] decoded = Base64.getDecoder().decode(base64.trim());
            return decoded.length >= 16 ? decoded : null;
        } catch (IllegalArgumentException ex) {
            return null;
        }
    }

    private static byte[] sha256Bytes(String value) {
        try {
            return MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException(ex);
        }
    }

    private static String normalizeEmail(String raw) {
        return raw == null ? "" : raw.trim().toLowerCase(Locale.ROOT);
    }

    private static String normalizeClientIp(String raw) {
        return (raw == null || raw.isBlank()) ? "local" : raw.trim();
    }

    private static String normalizeColor(String raw, String fallback) {
        if (raw == null) {
            return fallback;
        }
        String clean = raw.trim().toLowerCase(Locale.ROOT);
        return VALID_COLORS.contains(clean) ? clean : fallback;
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

    // ------------------------------------------------------------------ Exceptions & Records

    public static class EmailExistsException extends RuntimeException {
        public EmailExistsException(String message) {
            super(message);
        }
    }

    public static class RateLimitException extends RuntimeException {
        public RateLimitException(String message) {
            super(message);
        }
    }

    record LoginAttempt(long windowStart, int failures) {}

    public record ViewerAccount(
            String id,
            String email,
            String displayName,
            String color,
            String passwordHash,
            String createdAt
    ) {}

    public record ViewerProfileView(
            String id,
            String email,
            String name,
            String color,
            String createdAt
    ) {}

    public record AuthResult(
            ViewerProfileView user,
            String token
    ) {}

    public record ViewerLibrary(
            List<Object> favorites,
            List<Object> history,
            List<Object> searches,
            Map<String, Integer> positions,
            String updatedAt
    ) {
        public static ViewerLibrary empty() {
            return new ViewerLibrary(List.of(), List.of(), List.of(), Map.of(), null);
        }
    }

    public record RegisterInput(
            String email,
            String password,
            String name,
            String color
    ) {}

    public record LoginInput(
            String email,
            String password
    ) {}

    public record ProfileUpdateInput(
            String name,
            String color
    ) {}

    public record PersistedViewerState(
            String hmacSecretBase64,
            List<ViewerAccount> accounts,
            Map<String, ViewerLibrary> libraries
    ) {
        static PersistedViewerState defaults() {
            return new PersistedViewerState("", List.of(), Map.of());
        }

        PersistedViewerState normalized() {
            List<ViewerAccount> cleanAccounts = accounts == null
                    ? List.of()
                    : accounts.stream().filter(a -> a != null).toList();
            Map<String, ViewerLibrary> cleanLibraries = new LinkedHashMap<>();
            if (libraries != null) {
                for (Map.Entry<String, ViewerLibrary> entry : libraries.entrySet()) {
                    if (entry.getKey() != null && entry.getValue() != null) {
                        cleanLibraries.put(entry.getKey(), entry.getValue());
                    }
                }
            }
            return new PersistedViewerState(
                    hmacSecretBase64 == null ? "" : hmacSecretBase64.trim(),
                    List.copyOf(cleanAccounts),
                    Collections.unmodifiableMap(cleanLibraries)
            );
        }

        PersistedViewerState withAccounts(List<ViewerAccount> next) {
            return new PersistedViewerState(hmacSecretBase64, next, libraries);
        }

        PersistedViewerState withLibraries(Map<String, ViewerLibrary> next) {
            return new PersistedViewerState(hmacSecretBase64, accounts, next);
        }
    }
}
