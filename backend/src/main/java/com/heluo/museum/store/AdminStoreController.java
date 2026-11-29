package com.heluo.museum.store;

import com.heluo.museum.common.api.ApiResponse;
import com.heluo.museum.common.error.ContentPage;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/admin")
public class AdminStoreController {
    private final AdminStoreService service;

    public AdminStoreController(AdminStoreService service) {
        this.service = service;
    }

    @GetMapping("/products")
    public ApiResponse<ContentPage<ProductAdminView>> products(
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(defaultValue = "all") String deleted,
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) Boolean lowStock) {
        return ApiResponse.ok(service.products(page, size, deleted, status, keyword, lowStock), "admin-products");
    }

    @PostMapping("/products")
    public ApiResponse<ProductAdminView> create(Authentication authentication, @Valid @RequestBody ProductInput body) {
        return ApiResponse.ok(service.create(actorId(authentication), body), "admin-product-create");
    }

    @PatchMapping("/products/{id}")
    public ApiResponse<ProductAdminView> update(Authentication authentication, @PathVariable long id,
                                                @Valid @RequestBody ProductInput body) {
        return ApiResponse.ok(service.update(actorId(authentication), id, body), "admin-product-update");
    }

    @PatchMapping("/products/{id}/stock")
    public ApiResponse<ProductAdminView> updateStock(Authentication authentication, @PathVariable long id,
                                                     @Valid @RequestBody StockInput body) {
        return ApiResponse.ok(service.updateStock(actorId(authentication), id, body), "admin-product-stock-update");
    }

    @PostMapping("/products/{id}/on-shelf")
    public ApiResponse<ProductAdminView> onShelf(Authentication authentication, @PathVariable long id) {
        return ApiResponse.ok(service.onShelf(actorId(authentication), id), "admin-product-on-shelf");
    }

    @PostMapping("/products/{id}/off-shelf")
    public ApiResponse<ProductAdminView> offShelf(Authentication authentication, @PathVariable long id) {
        return ApiResponse.ok(service.offShelf(actorId(authentication), id), "admin-product-off-shelf");
    }

    @DeleteMapping("/products/{id}")
    public ApiResponse<ProductAdminView> delete(Authentication authentication, @PathVariable long id) {
        return ApiResponse.ok(service.delete(actorId(authentication), id), "admin-product-delete");
    }

    @PostMapping("/products/{id}/restore")
    public ApiResponse<ProductAdminView> restore(Authentication authentication, @PathVariable long id) {
        return ApiResponse.ok(service.restore(actorId(authentication), id), "admin-product-restore");
    }

    @GetMapping("/orders")
    public ApiResponse<ContentPage<OrderAdminView>> orders(
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) LocalDate dateFrom,
            @RequestParam(required = false) LocalDate dateTo) {
        return ApiResponse.ok(service.orders(page, size, status, keyword, dateFrom, dateTo), "admin-orders");
    }

    @GetMapping("/orders/{id}")
    public ApiResponse<OrderDetailView> orderDetail(@PathVariable long id) {
        return ApiResponse.ok(service.orderDetail(id), "admin-order-detail");
    }

    @GetMapping("/orders/export")
    public ResponseEntity<byte[]> exportOrdersCsv(
            Authentication authentication,
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) LocalDate dateFrom,
            @RequestParam(required = false) LocalDate dateTo) {
        return service.exportOrdersCsv(actorId(authentication), status, keyword, dateFrom, dateTo);
    }

    @PostMapping("/orders/{id}/complete")
    public ApiResponse<OrderAdminView> complete(Authentication authentication, @PathVariable long id) {
        return ApiResponse.ok(service.complete(actorId(authentication), id), "admin-order-complete");
    }

    private static long actorId(Authentication authentication) {
        return (Long) authentication.getPrincipal();
    }

    public record ProductAdminView(long id, String sku, String name, String slug, String summary, String description,
                                   String price, int stockQuantity, int lockedStock, String coverImageUrl, String status,
                                   boolean deleted, String nameEn, String summaryEn, String descriptionEn,
                                   String categoryCode, String inspirationArtifactSlug) {}
    public record OrderAdminView(long id, String orderNo, long userId, String status, String payableAmount,
                                 String notificationEmail, String createdAt) {}
    public record OrderItemDetail(long productId, String sku, String name, String coverImageUrl,
                                  String unitPrice, int quantity, String subtotalAmount) {}
    public record OrderDetailView(long id, String orderNo, long userId, String username, String userNickname,
                                  String status, String payableAmount, String notificationEmail, String cancelReason,
                                  String paymentNo, String createdAt, String expiresAt, String paidAt,
                                  String completedAt, String cancelledAt, List<OrderItemDetail> items) {}
    public record ProductInput(@NotBlank @Size(max = 64) String sku, @NotBlank @Size(max = 150) String name,
                               @NotBlank @Pattern(regexp = "[a-z0-9-]{3,180}") String slug, @Size(max = 500) String summary,
                               String description, @NotNull @DecimalMin("0.01") BigDecimal price, @Min(0) int stockQuantity,
                               @Size(max = 500) String coverImageUrl, @Size(max = 300) String nameEn,
                               @Size(max = 1000) String summaryEn, @Size(max = 16000) String descriptionEn,
                               @Pattern(regexp = "[A-Z0-9_]{0,40}") String categoryCode,
                               @Pattern(regexp = "[a-z0-9-]{0,120}") String inspirationArtifactSlug) {}
    public record StockInput(@Min(0) int stockQuantity) {}
}
