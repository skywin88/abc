package com.rapphim.warehouse.web;

import com.rapphim.warehouse.common.ApiError;
import com.rapphim.warehouse.common.ApiResponse;
import com.rapphim.warehouse.service.AdminStateService;
import com.rapphim.warehouse.service.ViewerAuthService;
import com.rapphim.warehouse.service.ViewerAuthService.AuthResult;
import com.rapphim.warehouse.service.ViewerAuthService.EmailExistsException;
import com.rapphim.warehouse.service.ViewerAuthService.LoginInput;
import com.rapphim.warehouse.service.ViewerAuthService.ProfileUpdateInput;
import com.rapphim.warehouse.service.ViewerAuthService.RateLimitException;
import com.rapphim.warehouse.service.ViewerAuthService.RegisterInput;
import com.rapphim.warehouse.service.ViewerAuthService.ViewerLibrary;
import com.rapphim.warehouse.service.ViewerAuthService.ViewerProfileView;
import com.rapphim.warehouse.service.admin.AdminUsersModels.IpBlockedException;
import com.rapphim.warehouse.service.admin.AdminUsersModels.PulseInput;
import com.rapphim.warehouse.service.admin.AdminUsersModels.PulseResponse;
import com.rapphim.warehouse.service.admin.AdminUsersModels.SupportTicket;
import com.rapphim.warehouse.service.admin.AdminUsersModels.ViewerBannedException;
import com.rapphim.warehouse.service.admin.AdminUsersModels.ViewerSupportInput;
import com.rapphim.warehouse.service.admin.AdminUsersService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.List;
import java.util.Map;

/**
 * REST API cho tai khoan nguoi xem, dong bo thu vien, Pulse va ho tro truc tuyen.
 */
@RestController
@RequestMapping("/api/v1/auth")
@Tag(name = "Nguoi xem", description = "Dang ky, dang nhap, ho so, pulse va dong bo thu vien ca nhan")
public class ViewerAuthController {

    private final ViewerAuthService viewerAuthService;
    private final ObjectProvider<AdminUsersService> adminUsersProvider;
    private final ObjectProvider<AdminStateService> adminStateProvider;

    public ViewerAuthController(ViewerAuthService viewerAuthService,
                                ObjectProvider<AdminUsersService> adminUsersProvider,
                                ObjectProvider<AdminStateService> adminStateProvider) {
        this.viewerAuthService = viewerAuthService;
        this.adminUsersProvider = adminUsersProvider;
        this.adminStateProvider = adminStateProvider;
    }

    @ExceptionHandler(EmailExistsException.class)
    public ResponseEntity<ApiError> handleEmailExists(EmailExistsException ex, HttpServletRequest request) {
        return ResponseEntity.status(HttpStatus.CONFLICT)
                .body(ApiError.of(409, "EMAIL_EXISTS", ex.getMessage(), request.getRequestURI()));
    }

    @ExceptionHandler(RateLimitException.class)
    public ResponseEntity<ApiError> handleRateLimit(RateLimitException ex, HttpServletRequest request) {
        return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                .body(ApiError.of(429, "TOO_MANY_ATTEMPTS", ex.getMessage(), request.getRequestURI()));
    }

    @ExceptionHandler(IpBlockedException.class)
    public ResponseEntity<ApiError> handleIpBlocked(IpBlockedException ex, HttpServletRequest request) {
        return ResponseEntity.status(HttpStatus.FORBIDDEN)
                .body(ApiError.of(403, "IP_BLOCKED", ex.getMessage(), request.getRequestURI()));
    }

    @ExceptionHandler(ViewerBannedException.class)
    public ResponseEntity<ApiError> handleViewerBanned(ViewerBannedException ex, HttpServletRequest request) {
        return ResponseEntity.status(HttpStatus.FORBIDDEN)
                .body(ApiError.of(403, "ACCOUNT_BANNED", ex.getMessage(), request.getRequestURI()));
    }

    @PostMapping("/register")
    @Operation(summary = "Dang ky tai khoan nguoi xem moi")
    public ResponseEntity<ApiResponse<AuthResult>> register(
            @RequestBody RegisterInput body,
            HttpServletRequest request) {
        return ResponseEntity.ok(ApiResponse.ok(viewerAuthService.register(
                body, extractClientIp(request), request.getHeader("User-Agent"), request.getHeader("CF-IPCountry"))));
    }

    @PostMapping("/login")
    @Operation(summary = "Dang nhap tai khoan nguoi xem")
    public ResponseEntity<ApiResponse<AuthResult>> login(
            @RequestBody LoginInput body,
            HttpServletRequest request) {
        return ResponseEntity.ok(ApiResponse.ok(viewerAuthService.login(
                body, extractClientIp(request), request.getHeader("User-Agent"), request.getHeader("CF-IPCountry"))));
    }

    @GetMapping("/me")
    @Operation(summary = "Lay thong tin nguoi xem hien tai tu X-Viewer-Token")
    public ResponseEntity<ApiResponse<ViewerProfileView>> me(
            @RequestHeader(value = "X-Viewer-Token", required = false) String token,
            HttpServletRequest request) {
        assertIpAllowed(request);
        return ResponseEntity.ok(ApiResponse.ok(viewerAuthService.me(token)));
    }

    @PutMapping("/profile")
    @Operation(summary = "Cap nhat ten hien thi va mau dai dien nguoi xem")
    public ResponseEntity<ApiResponse<ViewerProfileView>> updateProfile(
            @RequestHeader(value = "X-Viewer-Token", required = false) String token,
            @RequestBody ProfileUpdateInput body,
            HttpServletRequest request) {
        assertIpAllowed(request);
        return ResponseEntity.ok(ApiResponse.ok(viewerAuthService.updateProfile(token, body)));
    }

    @GetMapping("/library")
    @Operation(summary = "Tai thu vien ca nhan da dong bo cua nguoi xem")
    public ResponseEntity<ApiResponse<ViewerLibrary>> getLibrary(
            @RequestHeader(value = "X-Viewer-Token", required = false) String token,
            HttpServletRequest request) {
        assertIpAllowed(request);
        return ResponseEntity.ok(ApiResponse.ok(viewerAuthService.getLibrary(token)));
    }

    @PutMapping("/library")
    @Operation(summary = "Luu va dong bo thu vien ca nhan cua nguoi xem")
    public ResponseEntity<ApiResponse<ViewerLibrary>> saveLibrary(
            @RequestHeader(value = "X-Viewer-Token", required = false) String token,
            @RequestBody ViewerLibrary body,
            HttpServletRequest request) {
        assertIpAllowed(request);
        return ResponseEntity.ok(ApiResponse.ok(viewerAuthService.saveLibrary(token, body, extractClientIp(request))));
    }

    @PostMapping("/pulse")
    @Operation(summary = "Dong bo trang thai VIP/ban/canh bao va ghi nhan IP/thiet bi")
    public ResponseEntity<ApiResponse<PulseResponse>> pulse(
            @RequestHeader(value = "X-Viewer-Token", required = false) String token,
            @RequestBody(required = false) PulseInput body,
            HttpServletRequest request) {
        String ip = extractClientIp(request);
        AdminUsersService users = adminUsersProvider.getIfAvailable();
        if (users == null) {
            AdminStateService adminState = adminStateProvider != null ? adminStateProvider.getIfAvailable() : null;
            long cfgVersion = adminState != null ? adminState.configVersion() : 0L;
            return ResponseEntity.ok(ApiResponse.ok(new PulseResponse(
                    false, null, "free", false, null, "none", false, List.of(), 0, cfgVersion, Instant.now().toString())));
        }
        String userId = (token != null && !token.isBlank())
                ? viewerAuthService.authenticateTokenUserId(token)
                : null;
        return ResponseEntity.ok(ApiResponse.ok(users.pulse(
                userId, body, ip, request.getHeader("User-Agent"), request.getHeader("CF-IPCountry"))));
    }

    @PostMapping("/warnings/{id}/ack")
    @Operation(summary = "Danh dau da doc mot canh bao tu quan tri")
    public ResponseEntity<ApiResponse<Map<String, Object>>> ackWarning(
            @RequestHeader(value = "X-Viewer-Token", required = false) String token,
            @PathVariable String id,
            HttpServletRequest request) {
        assertIpAllowed(request);
        String userId = viewerAuthService.authenticateTokenUserId(token);
        AdminUsersService users = adminUsersProvider.getIfAvailable();
        boolean acked = users != null && users.ackWarning(id, userId);
        return ResponseEntity.ok(ApiResponse.ok(Map.of("acked", acked)));
    }

    @GetMapping("/support")
    @Operation(summary = "Lay danh sach phien ho tro cua nguoi xem")
    public ResponseEntity<ApiResponse<List<SupportTicket>>> supportThreads(
            @RequestHeader(value = "X-Viewer-Token", required = false) String token,
            HttpServletRequest request) {
        assertIpAllowed(request);
        String userId = viewerAuthService.authenticateTokenUserId(token);
        AdminUsersService users = adminUsersProvider.getIfAvailable();
        return ResponseEntity.ok(ApiResponse.ok(users != null ? users.viewerSupportThreads(userId) : List.of()));
    }

    @PostMapping("/support")
    @Operation(summary = "Gui tin nhan ho tro toi doi ngu quan tri")
    public ResponseEntity<ApiResponse<SupportTicket>> sendSupport(
            @RequestHeader(value = "X-Viewer-Token", required = false) String token,
            @RequestBody ViewerSupportInput body,
            HttpServletRequest request) {
        assertIpAllowed(request);
        String userId = viewerAuthService.authenticateTokenUserId(token);
        AdminUsersService users = adminUsersProvider.getIfAvailable();
        if (users == null) {
            throw new IllegalStateException("Dịch vụ hỗ trợ chưa sẵn sàng.");
        }
        String subject = body != null ? body.subject() : null;
        String message = body != null ? body.message() : null;
        return ResponseEntity.ok(ApiResponse.ok(users.sendViewerSupportMessage(userId, subject, message)));
    }

    private void assertIpAllowed(HttpServletRequest request) {
        AdminUsersService users = adminUsersProvider.getIfAvailable();
        if (users != null) {
            users.assertIpNotBlocked(extractClientIp(request));
        }
    }

    private static String extractClientIp(HttpServletRequest request) {
        String forwarded = request.getHeader("X-Forwarded-For");
        if (forwarded != null && !forwarded.isBlank()) {
            return forwarded.split(",")[0].trim();
        }
        String remote = request.getRemoteAddr();
        return (remote == null || remote.isBlank()) ? "local" : remote;
    }
}
