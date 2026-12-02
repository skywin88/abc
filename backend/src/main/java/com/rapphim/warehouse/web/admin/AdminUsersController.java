package com.rapphim.warehouse.web.admin;

import com.rapphim.warehouse.common.ApiError;
import com.rapphim.warehouse.common.ApiResponse;
import com.rapphim.warehouse.exception.ResourceNotFoundException;
import com.rapphim.warehouse.service.AdminStateService.ForbiddenRoleException;
import com.rapphim.warehouse.service.AuditService;
import com.rapphim.warehouse.service.admin.AdminAuthModels.AdminPrincipal;
import com.rapphim.warehouse.service.admin.AdminAuthModels.AdminRateLimitException;
import com.rapphim.warehouse.service.admin.AdminAuthModels.RbacSnapshot;
import com.rapphim.warehouse.service.admin.AdminAuthModels.RolePermissionsInput;
import com.rapphim.warehouse.service.admin.AdminAuthModels.SecurityConfig;
import com.rapphim.warehouse.service.admin.AdminAuthModels.SecurityConfigInput;
import com.rapphim.warehouse.service.admin.AdminAuthModels.StaffSaveInput;
import com.rapphim.warehouse.service.admin.AdminAuthModels.StaffView;
import com.rapphim.warehouse.service.admin.AdminAuthService;
import com.rapphim.warehouse.service.admin.AdminUsersModels.AdminSupportReplyInput;
import com.rapphim.warehouse.service.admin.AdminUsersModels.DirectWarning;
import com.rapphim.warehouse.service.admin.AdminUsersModels.IpBanEntry;
import com.rapphim.warehouse.service.admin.AdminUsersModels.IpBanInput;
import com.rapphim.warehouse.service.admin.AdminUsersModels.ResetPasswordInput;
import com.rapphim.warehouse.service.admin.AdminUsersModels.SupportTicket;
import com.rapphim.warehouse.service.admin.AdminUsersModels.UserDetailView;
import com.rapphim.warehouse.service.admin.AdminUsersModels.UserListPage;
import com.rapphim.warehouse.service.admin.AdminUsersModels.UserPatchInput;
import com.rapphim.warehouse.service.admin.AdminUsersModels.UserSummaryView;
import com.rapphim.warehouse.service.admin.AdminUsersModels.UsersSummaryStats;
import com.rapphim.warehouse.service.admin.AdminUsersModels.WarnInput;
import com.rapphim.warehouse.service.admin.AdminUsersService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

/**
 * REST API quan tri v2 cho danh ba nguoi dung hop nhat, theo doi IP/thiet bi,
 * chan IP/Subnet, canh bao, hop thoai ho tro va phan quyen RBAC chi tiet.
 */
@RestController
@RequestMapping("/api/v1/admin/v2")
@Tag(name = "Quan tri Nguoi dung & RBAC v2", description = "Danh ba nguoi dung, kiem duyet, chan IP, canh bao, ho tro va RBAC")
public class AdminUsersController {

    private final AdminAuthService adminAuth;
    private final AdminUsersService adminUsers;
    private final AuditService audit;

    public AdminUsersController(AdminAuthService adminAuth,
                                AdminUsersService adminUsers,
                                AuditService audit) {
        this.adminAuth = adminAuth;
        this.adminUsers = adminUsers;
        this.audit = audit;
    }

    @ExceptionHandler(ForbiddenRoleException.class)
    public ResponseEntity<ApiError> handleForbiddenRole(ForbiddenRoleException ex, HttpServletRequest request) {
        return ResponseEntity.status(HttpStatus.FORBIDDEN)
                .body(ApiError.of(403, "FORBIDDEN", ex.getMessage(), request.getRequestURI()));
    }

    @ExceptionHandler(AdminRateLimitException.class)
    public ResponseEntity<ApiError> handleAdminRateLimit(AdminRateLimitException ex, HttpServletRequest request) {
        return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                .body(ApiError.of(429, "TOO_MANY_ATTEMPTS", ex.getMessage(), request.getRequestURI()));
    }

    // ------------------------------------------------------------------ Danh ba nguoi dung

    @GetMapping("/users/summary")
    @Operation(summary = "Thong ke tong quan nguoi dung, VIP, ban, ho tro va IP chan")
    public ResponseEntity<ApiResponse<UsersSummaryStats>> summary(
            @RequestHeader(value = "X-Admin-Token", required = false) String token,
            @RequestHeader(value = "X-Admin-Session", required = false) String session,
            HttpServletRequest request) {
        authorise(token, session, "users", "view", request);
        return ResponseEntity.ok(ApiResponse.ok(adminUsers.summaryStats()));
    }

    @GetMapping("/users")
    @Operation(summary = "Danh sach nguoi dung hop nhat co tim kiem, loc va phan trang")
    public ResponseEntity<ApiResponse<UserListPage>> listUsers(
            @RequestHeader(value = "X-Admin-Token", required = false) String token,
            @RequestHeader(value = "X-Admin-Session", required = false) String session,
            @RequestParam(required = false) String q,
            @RequestParam(required = false) String tier,
            @RequestParam(required = false) String banStatus,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int size,
            HttpServletRequest request) {
        authorise(token, session, "users", "view", request);
        return ResponseEntity.ok(ApiResponse.ok(adminUsers.listUsers(q, tier, banStatus, page, size)));
    }

    @GetMapping("/users/{shortId}")
    @Operation(summary = "Chi tiet nguoi dung: IP history, lich su xem/tim/yeu thich, tuong tac va ho tro")
    public ResponseEntity<ApiResponse<UserDetailView>> userDetail(
            @RequestHeader(value = "X-Admin-Token", required = false) String token,
            @RequestHeader(value = "X-Admin-Session", required = false) String session,
            @PathVariable String shortId,
            HttpServletRequest request) {
        authorise(token, session, "users", "view", request);
        return ResponseEntity.ok(ApiResponse.ok(adminUsers.getUserDetail(shortId)));
    }

    @PatchMapping("/users/{shortId}")
    @Operation(summary = "Cap nhat xac minh, goi VIP, trang thai ban va ghi chu nguoi dung")
    public ResponseEntity<ApiResponse<UserSummaryView>> patchUser(
            @RequestHeader(value = "X-Admin-Token", required = false) String token,
            @RequestHeader(value = "X-Admin-Session", required = false) String session,
            @PathVariable String shortId,
            @RequestBody UserPatchInput body,
            HttpServletRequest request) {
        AdminPrincipal actor = authorise(token, session, "users", "edit", request);
        UserSummaryView updated = adminUsers.updateUser(shortId, body, actor.actor());
        audit.record(request, "user.update", updated.shortId(), true,
                actor.actor() + ": tier=" + updated.tier() + ", ban=" + updated.banStatus());
        return ResponseEntity.ok(ApiResponse.ok(updated));
    }

    @PostMapping("/users/{shortId}/force-logout")
    @Operation(summary = "Thu hoi tat ca phien dang nhap cu cua nguoi dung")
    public ResponseEntity<ApiResponse<UserSummaryView>> forceLogout(
            @RequestHeader(value = "X-Admin-Token", required = false) String token,
            @RequestHeader(value = "X-Admin-Session", required = false) String session,
            @PathVariable String shortId,
            HttpServletRequest request) {
        AdminPrincipal actor = authorise(token, session, "users", "edit", request);
        UserSummaryView updated = adminUsers.forceLogout(shortId, actor.actor());
        audit.record(request, "user.force_logout", updated.shortId(), true, actor.actor());
        return ResponseEntity.ok(ApiResponse.ok(updated));
    }

    @PostMapping("/users/{shortId}/reset-password")
    @Operation(summary = "Dat lai mat khau nguoi dung va thu hoi phien cu")
    public ResponseEntity<ApiResponse<UserSummaryView>> resetPassword(
            @RequestHeader(value = "X-Admin-Token", required = false) String token,
            @RequestHeader(value = "X-Admin-Session", required = false) String session,
            @PathVariable String shortId,
            @RequestBody ResetPasswordInput body,
            HttpServletRequest request) {
        AdminPrincipal actor = authorise(token, session, "users", "edit", request);
        String newPassword = body != null ? body.resolvedPassword() : null;
        UserSummaryView updated = adminUsers.resetPassword(shortId, newPassword, actor.actor());
        // Khong bao gio ghi gia tri mat khau vao audit log
        audit.record(request, "user.reset_password", updated.shortId(), true, actor.actor());
        return ResponseEntity.ok(ApiResponse.ok(updated));
    }

    @PostMapping("/users/{shortId}/warn")
    @Operation(summary = "Gui canh bao truc tiep toi nguoi dung hoac toan he thong (all)")
    public ResponseEntity<ApiResponse<DirectWarning>> warnUser(
            @RequestHeader(value = "X-Admin-Token", required = false) String token,
            @RequestHeader(value = "X-Admin-Session", required = false) String session,
            @PathVariable String shortId,
            @RequestBody WarnInput body,
            HttpServletRequest request) {
        AdminPrincipal actor = authorise(token, session, "users", "create", request);
        DirectWarning warning = adminUsers.sendWarning(
                shortId,
                body != null ? body.title() : null,
                body != null ? body.message() : null,
                body != null ? body.severity() : null,
                actor.actor()
        );
        audit.record(request, "user.warn", warning.targetShortId(), true, warning.title());
        return ResponseEntity.ok(ApiResponse.ok(warning));
    }

    @PostMapping("/users/{shortId}/support")
    @Operation(summary = "Phan hoi hop thoai ho tro cho nguoi dung")
    public ResponseEntity<ApiResponse<SupportTicket>> replySupport(
            @RequestHeader(value = "X-Admin-Token", required = false) String token,
            @RequestHeader(value = "X-Admin-Session", required = false) String session,
            @PathVariable String shortId,
            @RequestBody AdminSupportReplyInput body,
            HttpServletRequest request) {
        AdminPrincipal actor = authorise(token, session, "users", "create", request);
        SupportTicket ticket = adminUsers.replySupportTicket(shortId, body, actor.actor());
        audit.record(request, "user.support.reply", ticket.shortId(), true, ticket.status());
        return ResponseEntity.ok(ApiResponse.ok(ticket));
    }

    // ------------------------------------------------------------------ Chan IP/Subnet & Ho tro

    @GetMapping("/users/ip-bans")
    @Operation(summary = "Danh sach IP va dai IPv4 CIDR dang bi chan")
    public ResponseEntity<ApiResponse<List<IpBanEntry>>> listIpBans(
            @RequestHeader(value = "X-Admin-Token", required = false) String token,
            @RequestHeader(value = "X-Admin-Session", required = false) String session,
            HttpServletRequest request) {
        authorise(token, session, "users", "view", request);
        return ResponseEntity.ok(ApiResponse.ok(adminUsers.listIpBans()));
    }

    @PostMapping("/users/ip-bans")
    @Operation(summary = "Them IP hoac dai CIDR vao danh sach chan")
    public ResponseEntity<ApiResponse<IpBanEntry>> addIpBan(
            @RequestHeader(value = "X-Admin-Token", required = false) String token,
            @RequestHeader(value = "X-Admin-Session", required = false) String session,
            @RequestBody IpBanInput body,
            HttpServletRequest request) {
        AdminPrincipal actor = authorise(token, session, "users", "create", request);
        IpBanEntry saved = adminUsers.addIpBan(body, actor.actor());
        audit.record(request, "ipban.add", saved.target(), true, saved.reason());
        return ResponseEntity.ok(ApiResponse.ok(saved));
    }

    @DeleteMapping("/users/ip-bans/{id}")
    @Operation(summary = "Go mot IP/CIDR khoi danh sach chan")
    public ResponseEntity<ApiResponse<Void>> deleteIpBan(
            @RequestHeader(value = "X-Admin-Token", required = false) String token,
            @RequestHeader(value = "X-Admin-Session", required = false) String session,
            @PathVariable String id,
            HttpServletRequest request) {
        authorise(token, session, "users", "delete", request);
        if (!adminUsers.removeIpBan(id)) {
            throw new ResourceNotFoundException("IP_BAN_NOT_FOUND", "Không tìm thấy lệnh chặn IP.");
        }
        audit.record(request, "ipban.remove", id, true, null);
        return ResponseEntity.ok(ApiResponse.ok(null));
    }

    @GetMapping("/users/support-tickets")
    @Operation(summary = "Hop thu cac phien ho tro tu nguoi xem")
    public ResponseEntity<ApiResponse<List<SupportTicket>>> supportTickets(
            @RequestHeader(value = "X-Admin-Token", required = false) String token,
            @RequestHeader(value = "X-Admin-Session", required = false) String session,
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String q,
            HttpServletRequest request) {
        authorise(token, session, "users", "view", request);
        return ResponseEntity.ok(ApiResponse.ok(adminUsers.listSupportTickets(status, q)));
    }

    // ------------------------------------------------------------------ RBAC & Bao mat quan tri

    @GetMapping("/rbac")
    @Operation(summary = "Ma tran quyen RBAC, danh sach nhan su va cau hinh bao mat")
    public ResponseEntity<ApiResponse<RbacSnapshot>> rbac(
            @RequestHeader(value = "X-Admin-Token", required = false) String token,
            @RequestHeader(value = "X-Admin-Session", required = false) String session,
            HttpServletRequest request) {
        AdminPrincipal actor = authorise(token, session, "system", "view", request);
        return ResponseEntity.ok(ApiResponse.ok(adminAuth.rbacSnapshot(actor)));
    }

    @PostMapping("/rbac/roles")
    @Operation(summary = "Cap nhat ma tran quyen mac dinh cho mot nhom vai tro")
    public ResponseEntity<ApiResponse<Map<String, Map<String, Boolean>>>> saveRolePermissions(
            @RequestHeader(value = "X-Admin-Token", required = false) String token,
            @RequestHeader(value = "X-Admin-Session", required = false) String session,
            @RequestBody RolePermissionsInput body,
            HttpServletRequest request) {
        authorise(token, session, "system", "edit", request);
        if (body == null) throw new IllegalArgumentException("Thiếu dữ liệu phân quyền vai trò.");
        Map<String, Map<String, Boolean>> saved = adminAuth.updateRolePermissions(body.role(), body.permissions());
        audit.record(request, "rbac.role.save", body.role(), true, null);
        return ResponseEntity.ok(ApiResponse.ok(saved));
    }

    @PostMapping("/rbac/staff")
    @Operation(summary = "Tao hoac cap nhat nhan su RBAC kem quyen ghi de tuy chon")
    public ResponseEntity<ApiResponse<StaffView>> saveStaff(
            @RequestHeader(value = "X-Admin-Token", required = false) String token,
            @RequestHeader(value = "X-Admin-Session", required = false) String session,
            @RequestBody StaffSaveInput body,
            HttpServletRequest request) {
        String action = (body == null || body.id() == null || body.id().isBlank()) ? "create" : "edit";
        authorise(token, session, "system", action, request);
        StaffView saved = adminAuth.saveStaff(body);
        // Khong bao gio ghi mat khau nhan su vao audit log
        audit.record(request, "rbac.staff.save", saved.username(), true, saved.role());
        return ResponseEntity.ok(ApiResponse.ok(saved));
    }

    @DeleteMapping("/rbac/staff/{id}")
    @Operation(summary = "Xoa tai khoan nhan su RBAC")
    public ResponseEntity<ApiResponse<Void>> deleteStaff(
            @RequestHeader(value = "X-Admin-Token", required = false) String token,
            @RequestHeader(value = "X-Admin-Session", required = false) String session,
            @PathVariable String id,
            HttpServletRequest request) {
        authorise(token, session, "system", "delete", request);
        if (!adminAuth.deleteStaff(id)) {
            throw new ResourceNotFoundException("STAFF_NOT_FOUND", "Không tìm thấy nhân sự.");
        }
        audit.record(request, "rbac.staff.delete", id, true, null);
        return ResponseEntity.ok(ApiResponse.ok(null));
    }

    @PostMapping("/rbac/security")
    @Operation(summary = "Cap nhat duong dan quan tri (slug), IP whitelist va thoi han phien")
    public ResponseEntity<ApiResponse<SecurityConfig>> saveSecurity(
            @RequestHeader(value = "X-Admin-Token", required = false) String token,
            @RequestHeader(value = "X-Admin-Session", required = false) String session,
            @RequestBody SecurityConfigInput body,
            HttpServletRequest request) {
        authorise(token, session, "system", "edit", request);
        SecurityConfig saved = adminAuth.updateSecurityConfig(body);
        audit.record(request, "rbac.security.save", saved.adminSlug(), true,
                "ttl=" + saved.sessionTtlHours() + "h, whitelist=" + saved.ipWhitelist().size());
        return ResponseEntity.ok(ApiResponse.ok(saved));
    }

    private AdminPrincipal authorise(String token, String session, String module, String action, HttpServletRequest request) {
        return adminAuth.verifyTokenOrSession(token, session, module, action, clientIp(request));
    }

    private static String clientIp(HttpServletRequest request) {
        String forwarded = request.getHeader("X-Forwarded-For");
        if (forwarded != null && !forwarded.isBlank()) {
            return forwarded.split(",")[0].trim();
        }
        return request.getRemoteAddr();
    }
}
