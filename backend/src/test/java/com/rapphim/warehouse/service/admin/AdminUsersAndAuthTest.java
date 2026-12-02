package com.rapphim.warehouse.service.admin;

import com.rapphim.warehouse.config.AdminProperties;
import com.rapphim.warehouse.exception.UnauthorizedException;
import com.rapphim.warehouse.service.AdminStateService.ForbiddenRoleException;
import com.rapphim.warehouse.service.ViewerAuthService;
import com.rapphim.warehouse.service.ViewerAuthService.LoginInput;
import com.rapphim.warehouse.service.ViewerAuthService.RegisterInput;
import com.rapphim.warehouse.service.admin.AdminAuthModels.AdminPrincipal;
import com.rapphim.warehouse.service.admin.AdminAuthModels.AdminRateLimitException;
import com.rapphim.warehouse.service.admin.AdminAuthModels.SecurityConfigInput;
import com.rapphim.warehouse.service.admin.AdminAuthModels.StaffSaveInput;
import com.rapphim.warehouse.service.admin.AdminUsersModels.IpBanInput;
import com.rapphim.warehouse.service.admin.AdminUsersModels.IpBlockedException;
import com.rapphim.warehouse.service.admin.AdminUsersModels.PulseInput;
import com.rapphim.warehouse.service.admin.AdminUsersModels.UserPatchInput;
import com.rapphim.warehouse.service.admin.AdminUsersModels.ViewerBannedException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import tools.jackson.databind.ObjectMapper;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.time.Duration;
import java.time.Instant;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;

import static org.hamcrest.Matchers.matchesPattern;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Kiem thu day du Pha 1A: RBAC 5 vai tro x 8x4 quyen, PBKDF2 + nang cap SHA-256 cu,
 * luu ben vung khoa HMAC, IP whitelist, danh ba nguoi dung hop nhat, IP/CIDR ban,
 * canh bao, ho tro, Pulse, forceLogout, resetPassword va dong bo VIP voi quang cao.
 */
@SpringBootTest
@AutoConfigureMockMvc
class AdminUsersAndAuthTest {

    @TempDir
    static Path webTempDir;

    @DynamicPropertySource
    static void overrideProps(DynamicPropertyRegistry registry) {
        registry.add("rapphim.admin.sources-file", () -> webTempDir.resolve("custom-sources.json").toString());
        registry.add("rapphim.admin.token", () -> "");
    }

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    private static AdminProperties propsFor(Path dir, String token) {
        return new AdminProperties(
                token,
                dir.resolve("custom-sources.json").toString(),
                Duration.ofSeconds(5),
                Duration.ofSeconds(10)
        );
    }

    // ------------------------------------------------------------------ Unit tests co lap theo thu muc tam

    @Test
    void rbacLucian184KhoaHmacBenVungVaNangCapSha256Cu(@TempDir Path dir) throws Exception {
        String salt = "00112233445566778899aabb";
        byte[] digest = MessageDigest.getInstance("SHA-256")
                .digest((salt + ":legacyPass99").getBytes(StandardCharsets.UTF_8));
        String legacyHash = salt + ":" + HexFormat.of().formatHex(digest);
        String legacyJson = """
                {
                  "staffAccounts": [
                    {
                      "id": "legacy-staff-1",
                      "username": "olduploader",
                      "displayName": "Uploader Cu",
                      "role": "editor",
                      "passwordHash": "%s",
                      "enabled": true,
                      "createdAt": "2025-01-01T00:00:00Z"
                    }
                  ]
                }
                """.formatted(legacyHash);
        Files.writeString(dir.resolve("admin-state.json"), legacyJson);

        ObjectMapper mapper = new ObjectMapper();
        AdminProperties props = propsFor(dir, null);

        AdminAuthService boot1 = new AdminAuthService(props, mapper);
        assertFalse(boot1.needsInitialSetup());

        AdminPrincipal legacyLogin = boot1.authenticate(null, "olduploader", "legacyPass99", "127.0.0.1");
        assertEquals("uploader", legacyLogin.role());
        assertTrue(legacyLogin.can("movies", "edit"));
        assertFalse(legacyLogin.can("system", "edit"));

        String rbacRaw = Files.readString(dir.resolve("admin-rbac.json"));
        assertTrue(rbacRaw.contains("pbkdf2$"));
        assertFalse(rbacRaw.contains(legacyHash));
        assertFalse(rbacRaw.contains("legacyPass99"));

        // Khoi dong lai lan 2: sessionToken cu van hop le nho hmacSecretBase64 trong admin-rbac.json
        AdminAuthService boot2 = new AdminAuthService(props, mapper);
        AdminPrincipal resumed = boot2.verifyTokenOrSession(null, legacyLogin.sessionToken(), "movies", "view", "127.0.0.1");
        assertEquals("olduploader", resumed.actor());

        // Tao super_admin va kiem tra Lucian #184 + custom overrides + IP whitelist + rate limit
        boot2.saveStaff(new StaffSaveInput(null, "boss", "Boss", "superadmin", "BossPass123", true, null));
        boot2.updateRolePermissions("super_admin", Map.of(
                "users", Map.of("view", false, "create", false, "edit", false, "delete", false),
                "system", Map.of("view", false, "create", false, "edit", false, "delete", false)
        ));
        AdminPrincipal boss = boot2.authenticate(null, "boss", "BossPass123", "127.0.0.1");
        assertTrue(boss.can("users", "delete"));
        assertTrue(boss.can("system", "edit"));

        boot2.saveStaff(new StaffSaveInput(null, "admod", "Ad Mod", "ad_manager", "AdPass123", true,
                Map.of("movies", Map.of("view", true))));
        AdminPrincipal adMod = boot2.authenticate(null, "admod", "AdPass123", "127.0.0.1");
        assertTrue(adMod.can("ads", "create"));
        assertTrue(adMod.can("movies", "view"));
        assertFalse(adMod.can("users", "view"));

        var sec = boot2.updateSecurityConfig(new SecurityConfigInput("cua-sau-admin", List.of("10.20.0.0/24"), 24));
        assertEquals("cua-sau-admin", sec.adminSlug());
        assertEquals(24, sec.sessionTtlHours());
        assertDoesNotThrow(() -> boot2.verifyTokenOrSession(null, boss.sessionToken(), "system", "view", "10.20.0.55"));
        assertThrows(ForbiddenRoleException.class,
                () -> boot2.verifyTokenOrSession(null, boss.sessionToken(), "system", "view", "192.168.1.9"));

        for (int i = 0; i < 5; i++) {
            assertThrows(UnauthorizedException.class,
                    () -> boot2.authenticate(null, "boss", "wrong-pw", "10.20.0.55"));
        }
        assertThrows(AdminRateLimitException.class,
                () -> boot2.authenticate(null, "boss", "BossPass123", "10.20.0.55"));
    }

    @Test
    void diTruThanhVienCuShortIdGioiHanBoNhoIpBanVaCidr(@TempDir Path dir) throws Exception {
        String legacyUsersJson = """
                {
                  "members": [
                    {
                      "id": "legacy-member-1",
                      "name": "Khach VIP Cu",
                      "tier": "vip",
                      "vipExpiresAt": "%s",
                      "banned": false,
                      "banReason": "",
                      "note": "Di tru tu ban cu",
                      "updatedAt": "2025-12-01T00:00:00Z"
                    }
                  ]
                }
                """.formatted(Instant.now().plusSeconds(3600).toString());
        Files.writeString(dir.resolve("admin-state.json"), legacyUsersJson);

        ObjectMapper mapper = new ObjectMapper();
        AdminProperties props = propsFor(dir, null);
        AtomicReference<AdminUsersService> usersRef = new AtomicReference<>();
        ViewerAuthService viewerAuth = new ViewerAuthService(props, mapper,
                new SimpleProvider<>(usersRef::get));
        AdminUsersService users = new AdminUsersService(props, mapper, viewerAuth);
        usersRef.set(users);

        var page = users.listUsers("Khach VIP Cu", null, null, 1, 20);
        assertEquals(1, page.items().size());
        assertTrue(page.items().get(0).shortId().matches("^USR-[A-Z0-9]{6}$"));
        assertTrue(page.items().get(0).vipActive());

        var reg = viewerAuth.register(
                new RegisterInput("tracker@example.com", "secret123", "Tracker", "blue"),
                "203.0.113.10", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0.0.0", "VN");
        var found = users.listUsers("tracker@example.com", null, null, 1, 20).items().get(0);
        String shortId = found.shortId();
        assertEquals("VN", found.currentGeo());
        assertEquals("Windows • Chrome", found.currentDevice());

        for (int i = 1; i <= 35; i++) {
            users.pulse(reg.user().id(), new PulseInput("/xem", "watch_tick", "Tap " + i),
                    "198.51.100." + i,
                    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Safari/604.1",
                    null);
        }
        var detail = users.getUserDetail(shortId);
        assertEquals(AdminUsersModels.MAX_IP_HISTORY, detail.ipHistory().size());
        assertEquals(AdminUsersModels.MAX_INTERACTIONS, detail.interactionLogs().size());
        assertEquals("Không rõ", detail.user().currentGeo());
        assertEquals("iOS • Safari", detail.user().currentDevice());

        for (int i = 0; i < 110; i++) {
            users.sendWarning(shortId, "Canh bao " + i, "Noi dung " + i, "info", "mod");
        }
        assertEquals(AdminUsersModels.MAX_WARNINGS, users.getUserDetail(shortId).warnings().size());

        // Routine heartbeat (khong action, cung IP/UA/geo, < 5 phut) khong ghi de admin-users.json
        Path usersJsonPath = dir.resolve("admin-users.json");
        int logsBeforeThrottle = users.getUserDetail(shortId).interactionLogs().size();
        String rawBeforeThrottle = Files.readString(usersJsonPath);
        var throttledPulse = users.pulse(reg.user().id(), new PulseInput("/phim/mai", null, null),
                "198.51.100.35",
                "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Safari/604.1",
                null);
        assertEquals(0L, throttledPulse.configVersion());
        assertEquals(rawBeforeThrottle, Files.readString(usersJsonPath));
        assertEquals(logsBeforeThrottle, users.getUserDetail(shortId).interactionLogs().size());

        // Explicit action="watch_tick" van phai ghi xuong dia ngay lap tuc
        users.pulse(reg.user().id(), new PulseInput("/phim/mai", "watch_tick", "Tap cuoi"),
                "198.51.100.35",
                "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Safari/604.1",
                null);
        assertNotEquals(rawBeforeThrottle, Files.readString(usersJsonPath));
        assertEquals("Tap cuoi", users.getUserDetail(shortId).interactionLogs().get(0).detail());

        for (int i = 0; i < 45; i++) {
            users.sendViewerSupportMessage(reg.user().id(), "Ho tro", "Tin " + i);
        }
        assertEquals(AdminUsersModels.MAX_MESSAGES, users.listSupportTickets(null, shortId).get(0).messages().size());

        var cidrBan = users.addIpBan(new IpBanInput("192.168.77.0/24", "Spam subnet", null), "admin");
        var v6Ban = users.addIpBan(new IpBanInput("2001:db8::1", "Spam v6", null), "admin");
        assertTrue(users.isIpBlocked("192.168.77.42"));
        assertFalse(users.isIpBlocked("192.168.78.42"));
        assertTrue(users.isIpBlocked("2001:db8:0:0:0:0:0:1"));
        assertThrows(IpBlockedException.class, () ->
                viewerAuth.login(new LoginInput("tracker@example.com", "secret123"), "192.168.77.9"));
        assertTrue(users.removeIpBan(cidrBan.id()));
        assertTrue(users.removeIpBan(v6Ban.id()));
        assertFalse(users.isIpBlocked("192.168.77.42"));

        users.updateUser(shortId, new UserPatchInput(null, null, null, null, "temporary",
                "Het han", Instant.now().minusSeconds(60).toString(), null, null), "mod");
        assertDoesNotThrow(() -> viewerAuth.me(reg.token()));

        users.updateUser(shortId, new UserPatchInput(null, null, null, null, "shadowban",
                "An danh", null, null, null), "mod");
        assertDoesNotThrow(() -> viewerAuth.me(reg.token()));

        users.updateUser(shortId, new UserPatchInput(null, null, null, null, "permanent",
                "Vi pham nghiem trong", null, null, null), "mod");
        assertThrows(ViewerBannedException.class, () -> viewerAuth.me(reg.token()));
        assertThrows(ViewerBannedException.class,
                () -> viewerAuth.login(new LoginInput("tracker@example.com", "secret123"), "127.0.0.1"));
    }

    // ------------------------------------------------------------------ End-to-End HTTP Integration (MockMvc)

    @Test
    void luongTichHopHttpDayDuRbacUsersPulseCanhBaoHoTroVaVipSync() throws Exception {
        mockMvc.perform(get("/api/v1/admin/auth/status"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.needsSetup").value(true))
                .andExpect(jsonPath("$.data.adminSlug").value("admin"));

        MvcResult setupRes = mockMvc.perform(post("/api/v1/admin/auth/setup")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"username":"rootadmin","password":"RootPassword123","displayName":"Root Admin"}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.role").value("superadmin"))
                .andExpect(jsonPath("$.data.canonicalRole").value("super_admin"))
                .andExpect(jsonPath("$.data.permissions.users.delete").value(true))
                .andExpect(jsonPath("$.data.adminSlug").value("admin"))
                .andReturn();

        String rootSession = objectMapper.readTree(setupRes.getResponse().getContentAsString())
                .path("data").path("sessionToken").asText();

        mockMvc.perform(post("/api/v1/admin/v2/rbac/staff")
                        .header("X-Admin-Session", rootSession)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"username":"mod01","displayName":"Mod Mot","role":"moderator","password":"ModPass123"}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.role").value("moderator"));

        MvcResult modLogin = mockMvc.perform(post("/api/v1/admin/auth/verify")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"username":"mod01","password":"ModPass123"}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.permissions.users.edit").value(true))
                .andExpect(jsonPath("$.data.permissions.system.view").value(false))
                .andReturn();
        String modSession = objectMapper.readTree(modLogin.getResponse().getContentAsString())
                .path("data").path("sessionToken").asText();

        mockMvc.perform(get("/api/v1/admin/v2/rbac")
                        .header("X-Admin-Session", modSession))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));

        mockMvc.perform(get("/api/v1/admin/v2/users/summary")
                        .header("X-Admin-Session", modSession))
                .andExpect(status().isOk());

        mockMvc.perform(post("/api/v1/admin/ads")
                        .header("X-Admin-Session", rootSession)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "title": "Banner Kiem Thu VIP",
                                  "placement": "header_banner",
                                  "mediaType": "image",
                                  "mediaUrl": "https://cdn.example/ad.webp",
                                  "targetUrl": "https://example.com",
                                  "deviceTarget": "all",
                                  "isActive": true
                                }
                                """))
                .andExpect(status().isOk());

        MvcResult viewerReg = mockMvc.perform(post("/api/v1/auth/register")
                        .header("X-Forwarded-For", "198.51.100.25")
                        .header("CF-IPCountry", "VN")
                        .header("User-Agent", "Mozilla/5.0 (Windows NT 10.0) Firefox/122.0")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"vip.viewer@example.com","password":"ViewerPass123","name":"Khan Gia VIP","color":"amber"}
                                """))
                .andExpect(status().isOk())
                .andReturn();
        String viewerToken = objectMapper.readTree(viewerReg.getResponse().getContentAsString())
                .path("data").path("token").asText();

        mockMvc.perform(put("/api/v1/auth/library")
                        .header("X-Viewer-Token", viewerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"favorites":[{"slug":"mai-2024"}],"history":[{"slug":"dao-pho"}],"searches":["co trang"],"positions":{"kkphim:mai-2024:0:0":95}}
                                """))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/v1/layout/placements")
                        .header("X-Viewer-Token", viewerToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.placements.length()").value(1));

        MvcResult usersRes = mockMvc.perform(get("/api/v1/admin/v2/users")
                        .header("X-Admin-Session", modSession)
                        .param("q", "vip.viewer@example.com"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items[0].shortId").value(matchesPattern("^USR-[A-Z0-9]{6}$")))
                .andReturn();
        String shortId = objectMapper.readTree(usersRes.getResponse().getContentAsString())
                .path("data").path("items").get(0).path("shortId").asText();

        mockMvc.perform(patch("/api/v1/admin/v2/users/" + shortId)
                        .header("X-Admin-Session", modSession)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"verified":true,"tier":"vip","vipExpiresAt":"%s","note":"VIP test"}
                                """.formatted(Instant.now().plusSeconds(3600).toString())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.vipActive").value(true))
                .andExpect(jsonPath("$.data.verified").value(true));

        mockMvc.perform(get("/api/v1/layout/placements")
                        .header("X-Viewer-Token", viewerToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.enabled").value(false))
                .andExpect(jsonPath("$.data.placements.length()").value(0));

        MvcResult warnRes = mockMvc.perform(post("/api/v1/admin/v2/users/" + shortId + "/warn")
                        .header("X-Admin-Session", modSession)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"title":"Nhac nho","message":"Vui long giu lich su","severity":"warning"}
                                """))
                .andExpect(status().isOk())
                .andReturn();
        String warningId = objectMapper.readTree(warnRes.getResponse().getContentAsString())
                .path("data").path("id").asText();

        mockMvc.perform(post("/api/v1/auth/support")
                        .header("X-Viewer-Token", viewerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"subject":"Loi phu de","message":"Tap 3 bi lech phu de"}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.unreadByAdmin").value(true));

        mockMvc.perform(get("/api/v1/admin/v2/users/support-tickets")
                        .header("X-Admin-Session", modSession))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[0].shortId").value(shortId));

        mockMvc.perform(post("/api/v1/admin/v2/users/" + shortId + "/support")
                        .header("X-Admin-Session", modSession)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"message":"Da sua phu de tap 3 cho ban roi nhe!","status":"replied"}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.unreadByUser").value(true));

        mockMvc.perform(post("/api/v1/auth/pulse")
                        .header("X-Viewer-Token", viewerToken)
                        .header("X-Forwarded-For", "198.51.100.99")
                        .header("CF-IPCountry", "JP")
                        .header("User-Agent", "Mozilla/5.0 (Linux; Android 14) Chrome/121.0.0.0")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"path":"/xem/mai-2024","action":"watch_tick"}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.vipActive").value(true))
                .andExpect(jsonPath("$.data.warnings.length()").value(1))
                .andExpect(jsonPath("$.data.unreadSupportCount").value(1))
                .andExpect(jsonPath("$.data.configVersion").isNumber());

        mockMvc.perform(post("/api/v1/auth/warnings/" + warningId + "/ack")
                        .header("X-Viewer-Token", viewerToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.acked").value(true));

        mockMvc.perform(get("/api/v1/auth/support")
                        .header("X-Viewer-Token", viewerToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[0].messages.length()").value(2));

        mockMvc.perform(get("/api/v1/admin/v2/users/" + shortId)
                        .header("X-Admin-Session", modSession))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.library.favorites[0].slug").value("mai-2024"))
                .andExpect(jsonPath("$.data.ipHistory.length()").value(2))
                .andExpect(jsonPath("$.data.ipHistory[0].ip").value("198.51.100.99"))
                .andExpect(jsonPath("$.data.ipHistory[0].geo").value("JP"))
                .andExpect(jsonPath("$.data.ipHistory[0].device").value("Android • Chrome"))
                .andExpect(jsonPath("$.data.ipHistory[1].ip").value("198.51.100.25"));

        // 7. RBAC matrix, security slug & IP/CIDR ban qua HTTP
        mockMvc.perform(get("/api/v1/admin/v2/rbac")
                        .header("X-Admin-Session", rootSession))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.roles.length()").value(5))
                .andExpect(jsonPath("$.data.modules.length()").value(8));

        mockMvc.perform(post("/api/v1/admin/v2/rbac/roles")
                        .header("X-Admin-Session", rootSession)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"role":"super_admin","permissions":{"system":{"view":false,"create":false,"edit":false,"delete":false}}}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.system.edit").value(true))
                .andExpect(jsonPath("$.data.users.delete").value(true));

        mockMvc.perform(post("/api/v1/admin/v2/rbac/security")
                        .header("X-Admin-Session", rootSession)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"adminSlug":"quantri-rieng","sessionTtlHours":24}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.adminSlug").value("quantri-rieng"))
                .andExpect(jsonPath("$.data.sessionTtlHours").value(24));

        mockMvc.perform(get("/api/v1/admin/auth/status"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.adminSlug").value("quantri-rieng"));

        MvcResult ipBanRes = mockMvc.perform(post("/api/v1/admin/v2/users/ip-bans")
                        .header("X-Admin-Session", rootSession)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"target":"203.0.113.0/24","reason":"Chan subnet test"}
                                """))
                .andExpect(status().isOk())
                .andReturn();
        String ipBanId = objectMapper.readTree(ipBanRes.getResponse().getContentAsString())
                .path("data").path("id").asText();

        mockMvc.perform(get("/api/v1/admin/v2/users/ip-bans")
                        .header("X-Admin-Session", modSession))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[0].target").value("203.0.113.0/24"));

        mockMvc.perform(post("/api/v1/auth/pulse")
                        .header("X-Forwarded-For", "203.0.113.88"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("IP_BLOCKED"));

        mockMvc.perform(delete("/api/v1/admin/v2/users/ip-bans/" + ipBanId)
                        .header("X-Admin-Session", rootSession))
                .andExpect(status().isOk());

        mockMvc.perform(post("/api/v1/auth/pulse")
                        .header("X-Forwarded-For", "203.0.113.88"))
                .andExpect(status().isOk());

        mockMvc.perform(post("/api/v1/admin/v2/users/" + shortId + "/force-logout")
                        .header("X-Admin-Session", modSession))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/v1/auth/me")
                        .header("X-Viewer-Token", viewerToken))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(post("/api/v1/admin/v2/users/" + shortId + "/reset-password")
                        .header("X-Admin-Session", modSession)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"newPassword":"NewSecretPassword99"}
                                """))
                .andExpect(status().isOk());

        mockMvc.perform(post("/api/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"vip.viewer@example.com","password":"ViewerPass123"}
                                """))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(post("/api/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"vip.viewer@example.com","password":"NewSecretPassword99"}
                                """))
                .andExpect(status().isOk());

        MvcResult auditRes = mockMvc.perform(get("/api/v1/admin/audit")
                        .header("X-Admin-Session", rootSession))
                .andExpect(status().isOk())
                .andReturn();
        assertFalse(auditRes.getResponse().getContentAsString().contains("NewSecretPassword99"));
    }

    private static final class SimpleProvider<T> implements org.springframework.beans.factory.ObjectProvider<T> {
        private final java.util.function.Supplier<T> supplier;

        SimpleProvider(java.util.function.Supplier<T> supplier) {
            this.supplier = supplier;
        }

        @Override public T getObject() { return supplier.get(); }
        @Override public T getObject(Object... args) { return supplier.get(); }
        @Override public T getIfAvailable() { return supplier.get(); }
        @Override public T getIfUnique() { return supplier.get(); }
    }
}
