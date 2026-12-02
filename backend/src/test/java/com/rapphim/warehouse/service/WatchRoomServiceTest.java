package com.rapphim.warehouse.service;

import com.rapphim.warehouse.exception.ResourceNotFoundException;
import com.rapphim.warehouse.service.WatchRoomService.ChatInput;
import com.rapphim.warehouse.service.WatchRoomService.ChatMessage;
import com.rapphim.warehouse.service.WatchRoomService.CreateRoomInput;
import com.rapphim.warehouse.service.WatchRoomService.EpisodeInput;
import com.rapphim.warehouse.service.WatchRoomService.InvalidPasswordException;
import com.rapphim.warehouse.service.WatchRoomService.JoinResult;
import com.rapphim.warehouse.service.WatchRoomService.JoinRoomInput;
import com.rapphim.warehouse.service.WatchRoomService.MovieInput;
import com.rapphim.warehouse.service.WatchRoomService.PlaybackInput;
import com.rapphim.warehouse.service.WatchRoomService.PublicRoomInfo;
import com.rapphim.warehouse.service.WatchRoomService.RoomCapacityException;
import com.rapphim.warehouse.service.WatchRoomService.RoomForbiddenException;
import com.rapphim.warehouse.service.WatchRoomService.RoomSnapshot;
import com.rapphim.warehouse.service.WatchRoomService.RoomTokenException;
import com.rapphim.warehouse.service.WatchRoomService.SettingsInput;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class WatchRoomServiceTest {

    private final WatchRoomService service = new WatchRoomService();

    @AfterEach
    void tearDown() {
        service.shutdown();
    }

    @Test
    void taoPhongCoVaKhongMatKhauDungDinhDangMa6KyTu() {
        JoinResult openRoom = service.createRoom(new CreateRoomInput(
                "mai-2024", "KKPhim", "Mai", "https://cdn.example/mai.jpg",
                0, 0, "Full", null, null, "Minh", "#f59e0b"
        ));

        assertNotNull(openRoom.token());
        assertTrue(openRoom.host());
        assertEquals(openRoom.memberId(), openRoom.room().hostMemberId());
        assertFalse(openRoom.room().hasPassword());
        assertEquals("kkphim", openRoom.room().provider());
        assertEquals("host_only", openRoom.room().controlMode());
        assertEquals(1.0, openRoom.room().playbackRate());
        assertTrue(openRoom.room().serverNowMs() > 0);
        assertTrue(openRoom.room().roomId().matches("^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$"));

        PublicRoomInfo publicInfo = service.getPublicInfo("  " + openRoom.room().roomId().toLowerCase() + " ");
        assertFalse(publicInfo.hasPassword());
        assertEquals(1, publicInfo.memberCount());
        assertEquals(openRoom.room().roomId(), publicInfo.roomId());

        JoinResult lockedRoom = service.createRoom(new CreateRoomInput(
                "dao-pho-va-piano", "nguonc", "Dao Pho", "",
                1, 2, "Tap 3", "matkhau123", "everyone", "Lan", "#38bdf8"
        ));

        assertTrue(lockedRoom.room().hasPassword());
        assertEquals("everyone", lockedRoom.room().controlMode());
        assertTrue(lockedRoom.room().roomId().matches("^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$"));
        assertNotEquals(openRoom.room().roomId(), lockedRoom.room().roomId());
    }

    @Test
    void thamGiaPhongVoiMatKhauDungVaSai() {
        JoinResult created = service.createRoom(new CreateRoomInput(
                "phim-test", "kkphim", "Phim Test", "",
                0, 0, "Tap 1", "bi-mat-99", "host_only", "Chu phong", "#c9a45c"
        ));
        String roomId = created.room().roomId();

        assertThrows(InvalidPasswordException.class, () ->
                service.joinRoom(roomId, new JoinRoomInput("sai-roi", "Khach", "#10b981")));
        assertThrows(InvalidPasswordException.class, () ->
                service.joinRoom(roomId, new JoinRoomInput(null, "Khach", "#10b981")));

        JoinResult joined = service.joinRoom(roomId, new JoinRoomInput("bi-mat-99", "Khach A", "#10b981"));
        assertFalse(joined.host());
        assertEquals(2, joined.room().members().size());
        assertEquals(2, service.getPublicInfo(roomId).memberCount());
    }

    @Test
    void phanQuyenDieuKhienPhatVaGioiHanTocDo() {
        JoinResult host = service.createRoom(new CreateRoomInput(
                "phim-sync", "kkphim", "Phim Sync", "",
                0, 0, "Tap 1", null, "host_only", "Host", "#c9a45c"
        ));
        String roomId = host.room().roomId();
        JoinResult guest = service.joinRoom(roomId, new JoinRoomInput(null, "Khach", "#22c55e"));

        // Che do host_only chan khach dieu khien phat
        assertThrows(RoomForbiddenException.class, () ->
                service.updatePlayback(roomId, guest.token(), new PlaybackInput("play", 15.0, null)));

        // Chu phong phat va tua voi toc do vuot nguong duoc kep ve [0.25, 2.0]
        RoomSnapshot playing = service.updatePlayback(roomId, host.token(), new PlaybackInput("play", 42.5, 3.0));
        assertTrue(playing.playing());
        assertEquals(42.5, playing.positionSec());
        assertEquals(2.0, playing.playbackRate());

        RoomSnapshot paused = service.updatePlayback(roomId, host.token(), new PlaybackInput("pause", 50.0, 0.1));
        assertFalse(paused.playing());
        assertEquals(50.0, paused.positionSec());
        assertEquals(0.25, paused.playbackRate());

        // Seek giu nguyen trang thai tam dung
        RoomSnapshot seeked = service.updatePlayback(roomId, host.token(), new PlaybackInput("seek", 120.0, null));
        assertFalse(seeked.playing());
        assertEquals(120.0, seeked.positionSec());

        // Chuyen sang everyone cho phep khach dieu khien
        service.updateSettings(roomId, host.token(), new SettingsInput("everyone", null, false));
        RoomSnapshot guestControlled = service.updatePlayback(
                roomId, guest.token(), new PlaybackInput("play", 130.0, 1.25));
        assertTrue(guestControlled.playing());
        assertEquals(130.0, guestControlled.positionSec());
        assertEquals(1.25, guestControlled.playbackRate());
    }

    @Test
    void doiTapHoacServerDatViTriVeKhong() {
        JoinResult host = service.createRoom(new CreateRoomInput(
                "phim-bo", "nguonc", "Phim Bo", "",
                0, 0, "Tap 1", null, "host_only", "Host", "#c9a45c"
        ));
        String roomId = host.room().roomId();
        JoinResult guest = service.joinRoom(roomId, new JoinRoomInput(null, "Khach", "#38bdf8"));

        service.updatePlayback(roomId, host.token(), new PlaybackInput("play", 315.5, 1.0));

        assertThrows(RoomForbiddenException.class, () ->
                service.changeEpisode(roomId, guest.token(), new EpisodeInput(1, 4, "Tap 5")));

        RoomSnapshot switched = service.changeEpisode(roomId, host.token(), new EpisodeInput(1, 4, "Tap 5"));
        assertEquals(1, switched.serverIndex());
        assertEquals(4, switched.episodeIndex());
        assertEquals("Tap 5", switched.episodeName());
        assertEquals(0.0, switched.positionSec());
        assertTrue(switched.playing());
    }

    @Test
    void doiPhimGiuNguyenPhongVaThanhVienTheoQuyenDieuKhien() {
        JoinResult host = service.createRoom(new CreateRoomInput(
                "phim-cu", "kkphim", "Phim Cu", "https://img.example/cu.jpg",
                0, 0, "Tap 1", null, "host_only", "Host", "#c9a45c"
        ));
        String roomId = host.room().roomId();
        JoinResult guest = service.joinRoom(roomId, new JoinRoomInput(null, "Khach", "#38bdf8"));

        service.updatePlayback(roomId, host.token(), new PlaybackInput("play", 240.0, 1.0));

        // host_only chan thanh vien thuong doi phim
        assertThrows(RoomForbiddenException.class, () ->
                service.changeMovie(roomId, guest.token(), new MovieInput(
                        "phim-moi", "NguonC", "Phim Moi", "https://img.example/moi.jpg", 1, 2, "Tap 3"
                )));

        // Chu phong doi phim -> giu nguyen roomId va danh sach thanh vien, reset positionSec ve 0
        RoomSnapshot hostSwitched = service.changeMovie(roomId, host.token(), new MovieInput(
                "phim-moi", "NguonC", "Phim Moi", "https://img.example/moi.jpg", 1, 2, "Tap 3"
        ));
        assertEquals(roomId, hostSwitched.roomId());
        assertEquals(2, hostSwitched.members().size());
        assertEquals("phim-moi", hostSwitched.movieSlug());
        assertEquals("nguonc", hostSwitched.provider());
        assertEquals("Phim Moi", hostSwitched.movieName());
        assertEquals("https://img.example/moi.jpg", hostSwitched.posterUrl());
        assertEquals(1, hostSwitched.serverIndex());
        assertEquals(2, hostSwitched.episodeIndex());
        assertEquals("Tap 3", hostSwitched.episodeName());
        assertEquals(0.0, hostSwitched.positionSec());
        assertTrue(hostSwitched.playing());

        // everyone cho phep thanh vien thuong doi phim
        service.updateSettings(roomId, host.token(), new SettingsInput("everyone", null, false));
        RoomSnapshot guestSwitched = service.changeMovie(roomId, guest.token(), new MovieInput(
                "phim-thu-ba", "KKPhim", null, null, null, null, null
        ));
        assertEquals("phim-thu-ba", guestSwitched.movieSlug());
        assertEquals("kkphim", guestSwitched.provider());
        assertEquals("phim-thu-ba", guestSwitched.movieName());
        assertEquals(0, guestSwitched.serverIndex());
        assertEquals(0, guestSwitched.episodeIndex());
        assertEquals(0.0, guestSwitched.positionSec());
        assertEquals(roomId, guestSwitched.roomId());
        assertEquals(2, guestSwitched.members().size());
    }

    @Test
    void capNhatCaiDatPhongDoiQuyenVaMatKhau() {
        JoinResult host = service.createRoom(new CreateRoomInput(
                "phim-setting", "kkphim", "Phim Setting", "",
                0, 0, "Tap 1", null, "host_only", "Host", "#c9a45c"
        ));
        String roomId = host.room().roomId();
        JoinResult guest = service.joinRoom(roomId, new JoinRoomInput(null, "Khach", "#38bdf8"));

        assertThrows(RoomForbiddenException.class, () ->
                service.updateSettings(roomId, guest.token(), new SettingsInput("everyone", null, false)));

        // Dat mat khau va doi che do dieu khien
        RoomSnapshot withPass = service.updateSettings(
                roomId, host.token(), new SettingsInput("everyone", "pass-moi", false));
        assertTrue(withPass.hasPassword());
        assertEquals("everyone", withPass.controlMode());
        assertThrows(InvalidPasswordException.class, () ->
                service.joinRoom(roomId, new JoinRoomInput("sai", "Khach 2", "#fff")));

        // Xoa mat khau
        RoomSnapshot cleared = service.updateSettings(
                roomId, host.token(), new SettingsInput("host_only", null, true));
        assertFalse(cleared.hasPassword());
        assertEquals("host_only", cleared.controlMode());
        assertDoesNotThrow(() -> service.joinRoom(roomId, new JoinRoomInput(null, "Khach 2", "#fff")));
    }

    @Test
    void lichSuChatGioiHan50TinNhan() {
        JoinResult host = service.createRoom(new CreateRoomInput(
                "phim-chat", "kkphim", "Phim Chat", "",
                0, 0, "Tap 1", null, "host_only", "Host", "#c9a45c"
        ));
        String roomId = host.room().roomId();

        assertThrows(IllegalArgumentException.class, () ->
                service.sendChat(roomId, host.token(), new ChatInput("   ")));

        for (int i = 1; i <= 60; i++) {
            ChatMessage msg = service.sendChat(roomId, host.token(), new ChatInput("Tin nhan " + i));
            assertTrue(msg.host());
        }

        // Lay snapshot thong qua mot khach moi tham gia
        JoinResult observer = service.joinRoom(roomId, new JoinRoomInput(null, "Observer", "#8b5cf6"));
        List<ChatMessage> history = observer.room().messages();
        assertEquals(WatchRoomService.MAX_MESSAGES, history.size());
        assertEquals("Tin nhan 11", history.get(0).text());
        assertEquals("Tin nhan 60", history.get(49).text());
    }

    @Test
    void roiPhongChuyenQuyenChuPhongVaKiemTraTokenGioiHanThanhVien() {
        JoinResult host = service.createRoom(new CreateRoomInput(
                "phim-leave", "kkphim", "Phim Leave", "",
                0, 0, "Tap 1", null, "host_only", "Host", "#c9a45c"
        ));
        String roomId = host.room().roomId();
        JoinResult secondRoom = service.createRoom(new CreateRoomInput(
                "phim-khac", "kkphim", "Phim Khac", "",
                0, 0, "Tap 1", null, "host_only", "Host 2", "#c9a45c"
        ));

        // Token gia mao hoac dung nham phong bi tu choi
        assertThrows(RoomTokenException.class, () ->
                service.updatePlayback(roomId, host.token() + "tampered", new PlaybackInput("play", 0, null)));
        assertThrows(RoomTokenException.class, () ->
                service.updatePlayback(roomId, secondRoom.token(), new PlaybackInput("play", 0, null)));

        // Dang ky SSE danh dau thanh vien online
        SseEmitter hostEmitter = service.subscribe(roomId, host.token());
        assertNotNull(hostEmitter);

        JoinResult guest = service.joinRoom(roomId, new JoinRoomInput(null, "Guest 1", "#10b981"));
        assertTrue(guest.room().members().stream()
                .filter(m -> m.memberId().equals(host.memberId()))
                .findFirst().orElseThrow().online());

        // Chu phong roi phong -> quyen chu phong chuyen cho Guest 1
        service.leaveRoom(roomId, host.token());
        RoomSnapshot afterLeave = service.updatePlayback(
                roomId, guest.token(), new PlaybackInput("play", 10.0, null));
        assertEquals(guest.memberId(), afterLeave.hostMemberId());
        assertEquals(1, afterLeave.members().size());

        // Kiem tra gioi han 30 thanh vien (hien co 1, them 29 thanh vien nua se day)
        for (int i = 0; i < WatchRoomService.MAX_MEMBERS - 1; i++) {
            service.joinRoom(roomId, new JoinRoomInput(null, "Member " + i, "#38bdf8"));
        }
        assertThrows(RoomCapacityException.class, () ->
                service.joinRoom(roomId, new JoinRoomInput(null, "Vuot gioi han", "#38bdf8")));

        // Phong khong ton tai tra ResourceNotFoundException
        assertThrows(ResourceNotFoundException.class, () -> service.getPublicInfo("ZZZZZZ"));
    }
}
