package com.rapphim.warehouse.web;

import com.rapphim.warehouse.common.ApiError;
import com.rapphim.warehouse.common.ApiResponse;
import com.rapphim.warehouse.service.WatchRoomService;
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
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

/**
 * REST API va kenh SSE cho tinh nang Xem chung (Watch Together).
 */
@RestController
@RequestMapping("/api/v1/rooms")
@Tag(name = "Watch Together", description = "Tao phong, tham gia, dong bo phat va chat thoi gian thuc")
public class WatchRoomController {

    private final WatchRoomService watchRoomService;

    public WatchRoomController(WatchRoomService watchRoomService) {
        this.watchRoomService = watchRoomService;
    }

    @ExceptionHandler(InvalidPasswordException.class)
    public ResponseEntity<ApiError> handleInvalidPassword(InvalidPasswordException ex, HttpServletRequest request) {
        return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                .body(ApiError.of(401, "INVALID_ROOM_PASSWORD", ex.getMessage(), request.getRequestURI()));
    }

    @ExceptionHandler(RoomForbiddenException.class)
    public ResponseEntity<ApiError> handleForbidden(RoomForbiddenException ex, HttpServletRequest request) {
        return ResponseEntity.status(HttpStatus.FORBIDDEN)
                .body(ApiError.of(403, "ROOM_FORBIDDEN", ex.getMessage(), request.getRequestURI()));
    }

    @ExceptionHandler(RoomTokenException.class)
    public ResponseEntity<ApiError> handleTokenInvalid(RoomTokenException ex, HttpServletRequest request) {
        return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                .body(ApiError.of(401, "ROOM_TOKEN_INVALID", ex.getMessage(), request.getRequestURI()));
    }

    @ExceptionHandler(RoomCapacityException.class)
    public ResponseEntity<ApiError> handleRoomFull(RoomCapacityException ex, HttpServletRequest request) {
        return ResponseEntity.status(HttpStatus.CONFLICT)
                .body(ApiError.of(409, "ROOM_FULL", ex.getMessage(), request.getRequestURI()));
    }

    @PostMapping("")
    @Operation(summary = "Tao phong xem chung moi")
    public ResponseEntity<ApiResponse<JoinResult>> createRoom(@RequestBody CreateRoomInput body) {
        return ResponseEntity.ok(ApiResponse.ok(watchRoomService.createRoom(body)));
    }

    @GetMapping("/{roomId}")
    @Operation(summary = "Lay thong tin cong khai cua phong xem chung")
    public ResponseEntity<ApiResponse<PublicRoomInfo>> getPublicInfo(@PathVariable String roomId) {
        return ResponseEntity.ok(ApiResponse.ok(watchRoomService.getPublicInfo(roomId)));
    }

    @PostMapping("/{roomId}/join")
    @Operation(summary = "Tham gia phong xem chung")
    public ResponseEntity<ApiResponse<JoinResult>> joinRoom(
            @PathVariable String roomId,
            @RequestBody(required = false) JoinRoomInput body) {
        return ResponseEntity.ok(ApiResponse.ok(watchRoomService.joinRoom(roomId, body)));
    }

    @GetMapping(value = "/{roomId}/events", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    @Operation(summary = "Dang ky luong SSE nhan trang thai phat, thanh vien va chat")
    public SseEmitter events(
            @PathVariable String roomId,
            @RequestParam(required = false) String token,
            @RequestHeader(value = "X-Room-Token", required = false) String headerToken,
            HttpServletResponse response) {
        response.setHeader("Cache-Control", "no-cache");
        response.setHeader("X-Accel-Buffering", "no");
        String resolvedToken = (token != null && !token.isBlank()) ? token : headerToken;
        return watchRoomService.subscribe(roomId, resolvedToken);
    }

    @PostMapping("/{roomId}/playback")
    @Operation(summary = "Dieu khien trang thai phat (play, pause, seek, toc do)")
    public ResponseEntity<ApiResponse<RoomSnapshot>> updatePlayback(
            @PathVariable String roomId,
            @RequestHeader(value = "X-Room-Token", required = false) String token,
            @RequestBody PlaybackInput body) {
        return ResponseEntity.ok(ApiResponse.ok(watchRoomService.updatePlayback(roomId, token, body)));
    }

    @PostMapping("/{roomId}/episode")
    @Operation(summary = "Chuyen server hoac tap phim trong phong")
    public ResponseEntity<ApiResponse<RoomSnapshot>> changeEpisode(
            @PathVariable String roomId,
            @RequestHeader(value = "X-Room-Token", required = false) String token,
            @RequestBody EpisodeInput body) {
        return ResponseEntity.ok(ApiResponse.ok(watchRoomService.changeEpisode(roomId, token, body)));
    }

    @PostMapping("/{roomId}/movie")
    @Operation(summary = "Doi phim dang xem cho ca phong")
    public ResponseEntity<ApiResponse<RoomSnapshot>> changeMovie(
            @PathVariable String roomId,
            @RequestHeader(value = "X-Room-Token", required = false) String token,
            @RequestBody MovieInput body) {
        return ResponseEntity.ok(ApiResponse.ok(watchRoomService.changeMovie(roomId, token, body)));
    }

    @PostMapping("/{roomId}/settings")
    @Operation(summary = "Cap nhat cai dat phong (chi chu phong)")
    public ResponseEntity<ApiResponse<RoomSnapshot>> updateSettings(
            @PathVariable String roomId,
            @RequestHeader(value = "X-Room-Token", required = false) String token,
            @RequestBody SettingsInput body) {
        return ResponseEntity.ok(ApiResponse.ok(watchRoomService.updateSettings(roomId, token, body)));
    }

    @PostMapping("/{roomId}/chat")
    @Operation(summary = "Gui tin nhan chat trong phong")
    public ResponseEntity<ApiResponse<ChatMessage>> sendChat(
            @PathVariable String roomId,
            @RequestHeader(value = "X-Room-Token", required = false) String token,
            @RequestBody ChatInput body) {
        return ResponseEntity.ok(ApiResponse.ok(watchRoomService.sendChat(roomId, token, body)));
    }

    @PostMapping("/{roomId}/leave")
    @Operation(summary = "Roi phong xem chung")
    public ResponseEntity<ApiResponse<Void>> leaveRoom(
            @PathVariable String roomId,
            @RequestHeader(value = "X-Room-Token", required = false) String token) {
        watchRoomService.leaveRoom(roomId, token);
        return ResponseEntity.ok(ApiResponse.ok(null));
    }
}
