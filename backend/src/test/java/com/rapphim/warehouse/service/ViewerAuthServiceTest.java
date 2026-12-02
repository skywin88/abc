package com.rapphim.warehouse.service;

import com.rapphim.warehouse.config.AdminProperties;
import com.rapphim.warehouse.exception.UnauthorizedException;
import com.rapphim.warehouse.service.ViewerAuthService.AuthResult;
import com.rapphim.warehouse.service.ViewerAuthService.EmailExistsException;
import com.rapphim.warehouse.service.ViewerAuthService.LoginInput;
import com.rapphim.warehouse.service.ViewerAuthService.ProfileUpdateInput;
import com.rapphim.warehouse.service.ViewerAuthService.RateLimitException;
import com.rapphim.warehouse.service.ViewerAuthService.RegisterInput;
import com.rapphim.warehouse.service.ViewerAuthService.ViewerLibrary;
import com.rapphim.warehouse.service.ViewerAuthService.ViewerProfileView;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import tools.jackson.databind.ObjectMapper;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

/**
 * Kiem tra nghiep vu xac thuc nguoi xem, bam mat khau, gioi han dang nhap sai,
 * dong bo thu vien co gioi han va luu tru ben vung qua nhieu lan khoi tao.
 */
class ViewerAuthServiceTest {

    @TempDir
    Path tempDir;

    private ViewerAuthService newService(String adminToken) {
        AdminProperties props = new AdminProperties(
                adminToken,
                tempDir.resolve("custom-sources.json").toString(),
                Duration.ofSeconds(5),
                Duration.ofSeconds(10)
        );
        return new ViewerAuthService(props, new ObjectMapper());
    }

    @Test
    void dangKyTrungEmailVaKiemTraDauVao() {
        ViewerAuthService service = newService(null);

        AuthResult created = service.register(new RegisterInput("  Viewer.One@Example.COM ", "secret123", "", "invalid-color"));
        assertEquals("viewer.one@example.com", created.user().email());
        assertEquals("viewer.one", created.user().name());
        assertEquals("brand", created.user().color());
        assertNotNull(created.user().id());
        assertNotNull(created.user().createdAt());
        assertTrue(created.token().matches("^[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+$"));

        assertThrows(EmailExistsException.class, () ->
                service.register(new RegisterInput("viewer.one@example.com", "anotherPass", "Ten Khac", "blue")));

        assertThrows(IllegalArgumentException.class, () ->
                service.register(new RegisterInput("khong-phai-email", "secret123", "Ten", "blue")));
        assertThrows(IllegalArgumentException.class, () ->
                service.register(new RegisterInput("valid@example.com", "12345", "Ten", "blue")));
    }

    @Test
    void dangNhapSaiMatKhauVaGioiHanSauNamLanThatBai() {
        ViewerAuthService service = newService(null);
        service.register(new RegisterInput("user@example.com", "pass1234", "Nguoi Xem", "purple"));

        AuthResult ok = service.login(new LoginInput("USER@example.com", "pass1234"), "10.0.0.1");
        assertEquals("Nguoi Xem", ok.user().name());
        assertEquals("purple", ok.user().color());

        for (int i = 0; i < 5; i++) {
            assertThrows(UnauthorizedException.class, () ->
                    service.login(new LoginInput("user@example.com", "wrong-pass"), "10.0.0.1"));
        }

        // Lan thu 6 tu cung IP + email phai bi chan 429 du gui dung mat khau
        assertThrows(RateLimitException.class, () ->
                service.login(new LoginInput("user@example.com", "pass1234"), "10.0.0.1"));

        // IP khac van dang nhap duoc binh thuong
        AuthResult otherIp = service.login(new LoginInput("user@example.com", "pass1234"), "10.0.0.2");
        assertEquals("user@example.com", otherIp.user().email());
    }

    @Test
    void xacThucTokenCapNhatHoSoVaGioiHanThuVien() {
        ViewerAuthService service = newService("configured-admin-secret");
        AuthResult created = service.register(new RegisterInput("lib@example.com", "secret99", "Ban Dau", "amber"));
        String token = created.token();

        assertEquals("Ban Dau", service.me(token).name());
        assertThrows(UnauthorizedException.class, () -> service.me(null));
        assertThrows(UnauthorizedException.class, () -> service.me("bad-token"));
        assertThrows(UnauthorizedException.class, () -> service.me(token + "x"));

        ViewerProfileView updated = service.updateProfile(token, new ProfileUpdateInput("Ten Da Doi", "green"));
        assertEquals("Ten Da Doi", updated.name());
        assertEquals("green", updated.color());
        assertEquals("Ten Da Doi", service.me(token).name());

        ViewerLibrary initial = service.getLibrary(token);
        assertTrue(initial.favorites().isEmpty());
        assertTrue(initial.history().isEmpty());
        assertTrue(initial.searches().isEmpty());
        assertTrue(initial.positions().isEmpty());

        List<Object> favorites = new ArrayList<>();
        for (int i = 0; i < 250; i++) {
            favorites.add(Map.of("slug", "phim-" + i));
        }
        List<Object> history = new ArrayList<>();
        for (int i = 0; i < 45; i++) {
            history.add(Map.of("slug", "lich-su-" + i));
        }
        List<Object> searches = new ArrayList<>();
        for (int i = 0; i < 45; i++) {
            searches.add("tu khoa " + i);
        }
        Map<String, Integer> positions = new LinkedHashMap<>();
        positions.put("bo-qua-am", -5);
        positions.put("bo-qua-khong", 0);
        positions.put("   ", 120);
        for (int i = 1; i <= 550; i++) {
            positions.put("kkphim:slug-" + i + ":0:0", i);
        }

        ViewerLibrary saved = service.saveLibrary(token, new ViewerLibrary(favorites, history, searches, positions, null));
        assertEquals(ViewerAuthService.MAX_FAVORITES, saved.favorites().size());
        assertEquals(ViewerAuthService.MAX_HISTORY, saved.history().size());
        assertEquals(ViewerAuthService.MAX_SEARCHES, saved.searches().size());
        assertEquals(ViewerAuthService.MAX_POSITIONS, saved.positions().size());
        assertFalse(saved.positions().containsKey("bo-qua-am"));
        assertFalse(saved.positions().containsKey("bo-qua-khong"));
        assertNotNull(saved.updatedAt());
    }

    @Test
    void duLieuVaKhoaHmacBenVungQuaLanKhoiTaoMoi() throws Exception {
        ViewerAuthService first = newService(null);
        AuthResult created = first.register(new RegisterInput("persist@example.com", "matkhau123", "Luu Ben", "slate"));
        first.updateProfile(created.token(), new ProfileUpdateInput("Luu Ben V2", "blue"));
        first.saveLibrary(created.token(), new ViewerLibrary(
                List.of(Map.of("slug", "mai-2024")),
                List.of(Map.of("slug", "dao-pho")),
                List.of("kinh di"),
                Map.of("kkphim:mai-2024:0:0", 321),
                null
        ));

        Path statePath = tempDir.resolve("viewer-state.json");
        assertTrue(Files.exists(statePath));
        String rawJson = Files.readString(statePath);
        assertFalse(rawJson.contains("matkhau123"));

        // Khoi tao instance moi doc cung thu muc tam: token cu van hop le nho hmacSecretBase64
        ViewerAuthService second = newService(null);
        ViewerProfileView profile = second.me(created.token());
        assertEquals("Luu Ben V2", profile.name());
        assertEquals("blue", profile.color());

        ViewerLibrary loadedLib = second.getLibrary(created.token());
        assertEquals(1, loadedLib.favorites().size());
        assertEquals(321, loadedLib.positions().get("kkphim:mai-2024:0:0"));

        AuthResult relogin = second.login(new LoginInput("persist@example.com", "matkhau123"), "127.0.0.1");
        assertEquals(created.user().id(), relogin.user().id());
    }
}
