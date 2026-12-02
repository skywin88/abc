package com.rapphim.warehouse.web;

import com.rapphim.warehouse.service.WatchRoomService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import static org.hamcrest.Matchers.matchesPattern;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Kiem tra tang web Watch Together: endpoint REST, kenh SSE va ma loi HTTP.
 */
@WebMvcTest(WatchRoomController.class)
@AutoConfigureMockMvc
@Import(WatchRoomService.class)
class WatchRoomControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    private JsonNode postJson(String url, String token, String bodyJson) throws Exception {
        var req = post(url)
                .contentType(MediaType.APPLICATION_JSON)
                .content(bodyJson);
        if (token != null) {
            req.header("X-Room-Token", token);
        }
        MvcResult result = mockMvc.perform(req)
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readTree(result.getResponse().getContentAsString());
    }

    @Test
    void luongTaoPhongThamGiaDieuKhienDoiTapCaiDatChatVaRoiPhong() throws Exception {
        // 1. Tao phong co mat khau -> ma 6 ky tu
        JsonNode created = postJson("/api/v1/rooms", null, """
                {
                  "movieSlug": "mai-2024",
                  "provider": "KKPhim",
                  "movieName": "Mai",
                  "posterUrl": "https://img.example/mai.webp",
                  "serverIndex": 0,
                  "episodeIndex": 0,
                  "episodeName": "Full",
                  "password": "secret",
                  "controlMode": "host_only",
                  "hostName": "Chu phong",
                  "hostColor": "#c9a45c"
                }
                """);

        String roomId = created.path("data").path("room").path("roomId").asText();
        String hostToken = created.path("data").path("token").asText();
        assertTrue(roomId.matches("^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$"));

        // 2. Lay thong tin cong khai
        mockMvc.perform(get("/api/v1/rooms/{roomId}", roomId.toLowerCase()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.roomId").value(matchesPattern("^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$")))
                .andExpect(jsonPath("$.data.hasPassword").value(true))
                .andExpect(jsonPath("$.data.memberCount").value(1));

        // 3. Tham gia sai mat khau -> 401 INVALID_ROOM_PASSWORD
        mockMvc.perform(post("/api/v1/rooms/{roomId}/join", roomId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"password":"wrong","name":"Khach","color":"#38bdf8"}
                                """))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("INVALID_ROOM_PASSWORD"));

        // Tham gia dung mat khau -> 200
        JsonNode joined = postJson("/api/v1/rooms/" + roomId + "/join", null, """
                {"password":"secret","name":"Khach","color":"#38bdf8"}
                """);
        String guestToken = joined.path("data").path("token").asText();

        // 4. Khach bi chan playback khi host_only -> 403 ROOM_FORBIDDEN
        mockMvc.perform(post("/api/v1/rooms/{roomId}/playback", roomId)
                        .header("X-Room-Token", guestToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"action":"play","positionSec":15.0}
                                """))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("ROOM_FORBIDDEN"));

        // Thieu token -> 401 ROOM_TOKEN_INVALID
        mockMvc.perform(post("/api/v1/rooms/{roomId}/playback", roomId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"action":"play","positionSec":15.0}
                                """))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("ROOM_TOKEN_INVALID"));

        // Chu phong phat tai vi tri 120s
        mockMvc.perform(post("/api/v1/rooms/{roomId}/playback", roomId)
                        .header("X-Room-Token", hostToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"action":"play","positionSec":120.0,"playbackRate":1.5}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.playing").value(true))
                .andExpect(jsonPath("$.data.positionSec").value(120.0))
                .andExpect(jsonPath("$.data.playbackRate").value(1.5));

        // 5. Doi server/tap reset positionSec ve 0
        mockMvc.perform(post("/api/v1/rooms/{roomId}/episode", roomId)
                        .header("X-Room-Token", hostToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"serverIndex":1,"episodeIndex":2,"episodeName":"Tap 3"}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.serverIndex").value(1))
                .andExpect(jsonPath("$.data.episodeIndex").value(2))
                .andExpect(jsonPath("$.data.episodeName").value("Tap 3"))
                .andExpect(jsonPath("$.data.positionSec").value(0.0))
                .andExpect(jsonPath("$.data.playing").value(true));

        // 6. Cap nhat cai dat: mo quyen everyone & xoa mat khau
        mockMvc.perform(post("/api/v1/rooms/{roomId}/settings", roomId)
                        .header("X-Room-Token", hostToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"controlMode":"everyone","clearPassword":true}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.controlMode").value("everyone"))
                .andExpect(jsonPath("$.data.hasPassword").value(false));

        // Khach bay gio dieu khien duoc playback
        mockMvc.perform(post("/api/v1/rooms/{roomId}/playback", roomId)
                        .header("X-Room-Token", guestToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"action":"pause","positionSec":45.0}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.playing").value(false))
                .andExpect(jsonPath("$.data.positionSec").value(45.0));

        // 7. Gui 55 tin nhan chat -> lich su giu toi da 50 tin
        for (int i = 1; i <= 55; i++) {
            mockMvc.perform(post("/api/v1/rooms/{roomId}/chat", roomId)
                            .header("X-Room-Token", guestToken)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"text\":\"Chat " + i + "\"}"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.text").value("Chat " + i));
        }

        JsonNode observer = postJson("/api/v1/rooms/" + roomId + "/join", null, """
                {"name":"Nguoi xem"}
                """);
        JsonNode messages = observer.path("data").path("room").path("messages");
        assertEquals(50, messages.size());
        assertEquals("Chat 6", messages.get(0).path("text").asText());
        assertEquals("Chat 55", messages.get(49).path("text").asText());

        // 8. Roi phong
        mockMvc.perform(post("/api/v1/rooms/{roomId}/leave", roomId)
                        .header("X-Room-Token", guestToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true));
    }

    @Test
    void kenhSseTraSnapshotVaXuLyLoiPhongDayPhongKhongTonTai() throws Exception {
        // Phong khong ton tai -> 404 ROOM_NOT_FOUND
        mockMvc.perform(get("/api/v1/rooms/ZZZZZZ"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("ROOM_NOT_FOUND"));

        JsonNode created = postJson("/api/v1/rooms", null, """
                {"movieSlug":"test-sse","provider":"kkphim"}
                """);
        String roomId = created.path("data").path("room").path("roomId").asText();
        String hostToken = created.path("data").path("token").asText();

        // SSE thieu token -> 401 ROOM_TOKEN_INVALID
        mockMvc.perform(get("/api/v1/rooms/{roomId}/events", roomId))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("ROOM_TOKEN_INVALID"));

        // SSE hop le nhan event snapshot ban dau
        MvcResult sseResult = mockMvc.perform(get("/api/v1/rooms/{roomId}/events", roomId)
                        .param("token", hostToken))
                .andExpect(request().asyncStarted())
                .andExpect(status().isOk())
                .andReturn();
        String body = sseResult.getResponse().getContentAsString();
        assertTrue(body.contains("event:snapshot"));
        assertTrue(body.contains(roomId));

        // Lap day 30 thanh vien -> nguoi thu 31 bi 409 ROOM_FULL
        for (int i = 0; i < WatchRoomService.MAX_MEMBERS - 1; i++) {
            postJson("/api/v1/rooms/" + roomId + "/join", null, "{\"name\":\"Guest " + i + "\"}");
        }
        mockMvc.perform(post("/api/v1/rooms/{roomId}/join", roomId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Over\"}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("ROOM_FULL"));
    }

    @Test
    void doiPhimTrongPhongTheoQuyenDieuKhien() throws Exception {
        JsonNode created = postJson("/api/v1/rooms", null, """
                {"movieSlug":"phim-dau","provider":"kkphim","movieName":"Phim Dau","controlMode":"host_only"}
                """);
        String roomId = created.path("data").path("room").path("roomId").asText();
        String hostToken = created.path("data").path("token").asText();

        JsonNode joined = postJson("/api/v1/rooms/" + roomId + "/join", null, """
                {"name":"Khach"}
                """);
        String guestToken = joined.path("data").path("token").asText();

        // host_only chan khach -> 403 ROOM_FORBIDDEN
        mockMvc.perform(post("/api/v1/rooms/{roomId}/movie", roomId)
                        .header("X-Room-Token", guestToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"movieSlug":"phim-hai","provider":"nguonc","movieName":"Phim Hai"}
                                """))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("ROOM_FORBIDDEN"));

        // Chu phong doi phim -> 200 va reset positionSec ve 0
        mockMvc.perform(post("/api/v1/rooms/{roomId}/movie", roomId)
                        .header("X-Room-Token", hostToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "movieSlug": "phim-hai",
                                  "provider": "NguonC",
                                  "movieName": "Phim Hai",
                                  "posterUrl": "https://img.example/hai.webp",
                                  "serverIndex": 1,
                                  "episodeIndex": 2,
                                  "episodeName": "Tap 3"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.roomId").value(roomId))
                .andExpect(jsonPath("$.data.movieSlug").value("phim-hai"))
                .andExpect(jsonPath("$.data.provider").value("nguonc"))
                .andExpect(jsonPath("$.data.movieName").value("Phim Hai"))
                .andExpect(jsonPath("$.data.serverIndex").value(1))
                .andExpect(jsonPath("$.data.episodeIndex").value(2))
                .andExpect(jsonPath("$.data.episodeName").value("Tap 3"))
                .andExpect(jsonPath("$.data.positionSec").value(0.0))
                .andExpect(jsonPath("$.data.playing").value(true))
                .andExpect(jsonPath("$.data.members.length()").value(2));

        // Mo quyen everyone -> khach doi phim thanh cong
        postJson("/api/v1/rooms/" + roomId + "/settings", hostToken, """
                {"controlMode":"everyone"}
                """);
        mockMvc.perform(post("/api/v1/rooms/{roomId}/movie", roomId)
                        .header("X-Room-Token", guestToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"movieSlug":"phim-ba","provider":"kkphim","movieName":"Phim Ba"}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.movieSlug").value("phim-ba"))
                .andExpect(jsonPath("$.data.provider").value("kkphim"))
                .andExpect(jsonPath("$.data.positionSec").value(0.0));
    }
}
