package com.rapphim.warehouse.web;

import com.rapphim.warehouse.common.ApiResponse;
import com.rapphim.warehouse.service.AdminStateService;
import com.rapphim.warehouse.service.AdminStateService.PublicPlacementsResponse;
import com.rapphim.warehouse.service.AdminStateService.PublicSitePayload;
import com.rapphim.warehouse.service.admin.AdminUsersService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Cac endpoint cong khai (ten trung tinh) tra cau hinh giao dien, thong bao va
 * vi tri quang cao da loc theo thiet bi/lich/VIP. Khong cache lau de thay doi trong
 * Admin phan anh ngay ra giao dien nguoi xem.
 */
@RestController
@RequestMapping("/api/v1")
@Tag(name = "Layout & Site Config", description = "Cau hinh giao dien va vi tri quang cao cong khai")
public class PublicLayoutController {

    private final AdminStateService adminState;
    private final ObjectProvider<AdminUsersService> adminUsersProvider;

    public PublicLayoutController(AdminStateService adminState,
                                ObjectProvider<AdminUsersService> adminUsersProvider) {
        this.adminState = adminState;
        this.adminUsersProvider = adminUsersProvider;
    }

    @GetMapping("/layout/placements")
    @Operation(summary = "Danh sach quang cao dang hoat dong da loc theo thiet bi, duong dan va VIP")
    public ResponseEntity<ApiResponse<PublicPlacementsResponse>> placements(
            @RequestParam(defaultValue = "desktop") String device,
            @RequestParam(defaultValue = "/") String path,
            @RequestParam(defaultValue = "false") boolean vip,
            @RequestHeader(value = "X-Viewer-Token", required = false) String viewerToken) {
        AdminUsersService users = adminUsersProvider.getIfAvailable();
        boolean effectiveVip = vip || (users != null && users.isViewerVipActive(viewerToken));
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(ApiResponse.ok(adminState.publicPlacements(device, path, effectiveVip)));
    }

    @PostMapping("/layout/telemetry")
    @Operation(summary = "Ghi nhan luot hien thi hoac bam quang cao")
    public ResponseEntity<ApiResponse<Void>> telemetry(@RequestBody TelemetryBody body) {
        if (body != null) {
            adminState.recordAdTelemetry(body.id(), body.t());
        }
        return ResponseEntity.ok(ApiResponse.ok(null));
    }

    @GetMapping("/site/config")
    @Operation(summary = "Cau hinh thuong hieu, logo, thong bao va bao tri cong khai")
    public ResponseEntity<ApiResponse<PublicSitePayload>> siteConfig() {
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(ApiResponse.ok(adminState.publicSitePayload()));
    }

    public record TelemetryBody(String id, String t) {}
}
