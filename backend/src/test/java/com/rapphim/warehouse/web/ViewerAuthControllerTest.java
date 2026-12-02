package com.rapphim.warehouse.web;

import com.rapphim.warehouse.config.AdminProperties;
import com.rapphim.warehouse.service.ViewerAuthService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.nio.file.Path;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Kiem tra tang web xac thuc nguoi xem va dong bo thu vien qua MockMvc.
 */
@WebMvcTest(ViewerAuthController.class)
@AutoConfigureMockMvc
@EnableConfigurationProperties(AdminProperties.class)
@Import(ViewerAuthService.class)
class ViewerAuthControllerTest {

    @TempDir
    static Path tempDir;

    @DynamicPropertySource
    static void overrideSourcesFile(DynamicPropertyRegistry registry) {
        registry.add("rapphim.admin.sources-file", () -> tempDir.resolve("custom-sources.json").toString());
        registry.add("rapphim.admin.token", () -> "");
    }

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Test
    void luongDangKyDangNhapHoSoVaDongBoThuVien() throws Exception {
        // 1. Dang ky thanh cong
        MvcResult regResult = mockMvc.perform(post("/api/v1/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"viewer@example.com","password":"password123","name":"Khan Gia","color":"blue"}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.user.email").value("viewer@example.com"))
                .andExpect(jsonPath("$.data.user.name").value("Khan Gia"))
                .andExpect(jsonPath("$.data.user.color").value("blue"))
                .andExpect(jsonPath("$.data.token").isString())
                .andReturn();

        JsonNode regJson = objectMapper.readTree(regResult.getResponse().getContentAsString());
        String token = regJson.path("data").path("token").asText();

        // 2. Dang ky trung email -> 409 EMAIL_EXISTS
        mockMvc.perform(post("/api/v1/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"VIEWER@example.com","password":"password123","name":"Trung","color":"green"}
                                """))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("EMAIL_EXISTS"));

        // 3. GET /me khong token -> 401 UNAUTHORIZED
        mockMvc.perform(get("/api/v1/auth/me"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));

        // GET /me co token -> 200
        mockMvc.perform(get("/api/v1/auth/me")
                        .header("X-Viewer-Token", token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.email").value("viewer@example.com"))
                .andExpect(jsonPath("$.data.name").value("Khan Gia"));

        // 4. PUT /profile cap nhat ten va mau
        mockMvc.perform(put("/api/v1/auth/profile")
                        .header("X-Viewer-Token", token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"Khan Gia Pro","color":"purple"}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.name").value("Khan Gia Pro"))
                .andExpect(jsonPath("$.data.color").value("purple"));

        // 5. GET /library ban dau rong -> PUT /library -> GET /library
        mockMvc.perform(get("/api/v1/auth/library")
                        .header("X-Viewer-Token", token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.favorites.length()").value(0))
                .andExpect(jsonPath("$.data.history.length()").value(0))
                .andExpect(jsonPath("$.data.searches.length()").value(0));

        mockMvc.perform(put("/api/v1/auth/library")
                        .header("X-Viewer-Token", token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "favorites": [{"slug":"mai-2024"}],
                                  "history": [{"slug":"dao-pho"}],
                                  "searches": ["hanh dong"],
                                  "positions": {"kkphim:mai-2024:0:0": 180, "invalid": 0}
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.favorites.length()").value(1))
                .andExpect(jsonPath("$.data.positions['kkphim:mai-2024:0:0']").value(180))
                .andExpect(jsonPath("$.data.positions.invalid").doesNotExist())
                .andExpect(jsonPath("$.data.updatedAt").isString());

        mockMvc.perform(get("/api/v1/auth/library")
                        .header("X-Viewer-Token", token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.favorites[0].slug").value("mai-2024"))
                .andExpect(jsonPath("$.data.searches[0]").value("hanh dong"))
                .andExpect(jsonPath("$.data.positions['kkphim:mai-2024:0:0']").value(180));

        // 6. Dang nhap thanh cong, roi thu sai 5 lan -> lan 6 tra 429 TOO_MANY_ATTEMPTS
        mockMvc.perform(post("/api/v1/auth/login")
                        .header("X-Forwarded-For", "203.0.113.9")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"viewer@example.com","password":"password123"}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.user.name").value("Khan Gia Pro"));

        for (int i = 0; i < 5; i++) {
            mockMvc.perform(post("/api/v1/auth/login")
                            .header("X-Forwarded-For", "203.0.113.9")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"email":"viewer@example.com","password":"sai-mat-khau"}
                                    """))
                    .andExpect(status().isUnauthorized())
                    .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));
        }

        mockMvc.perform(post("/api/v1/auth/login")
                        .header("X-Forwarded-For", "203.0.113.9")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"viewer@example.com","password":"password123"}
                                """))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.code").value("TOO_MANY_ATTEMPTS"));
    }
}
