package com.heluo.museum.content;

import com.fasterxml.jackson.databind.JsonNode;
import com.heluo.museum.common.api.ApiResponse;
import com.heluo.museum.common.error.ContentPage;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.List;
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

/**
 * Curatorial management endpoints for categories, artifacts and articles.
 * SecurityConfiguration enforces the ADMIN / CURATOR authorization boundary.
 */
@RestController
@RequestMapping("/api/v1/admin")
public class AdminContentController {
    private final AdminContentService service;

    AdminContentController(AdminContentService service) {
        this.service = service;
    }

    @GetMapping("/categories")
    public ApiResponse<List<CategoryAdminView>> categories() {
        return ApiResponse.ok(service.categories(), "admin-categories");
    }

    @PostMapping("/categories")
    public ApiResponse<CategoryAdminView> createCategory(Authentication authentication, @Valid @RequestBody CategoryInput input) {
        return ApiResponse.ok(service.createCategory(actorId(authentication), input), "admin-category-create");
    }

    @PatchMapping("/categories/{id}")
    public ApiResponse<CategoryAdminView> updateCategory(Authentication authentication, @PathVariable long id, @Valid @RequestBody CategoryInput input) {
        return ApiResponse.ok(service.updateCategory(actorId(authentication), id, input), "admin-category-update");
    }

    @GetMapping("/artifacts")
    public ApiResponse<ContentPage<ArtifactAdminView>> artifacts(
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(defaultValue = "false") boolean deleted,
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) String status) {
        return ApiResponse.ok(service.artifacts(page, size, deleted, keyword, status), "admin-artifacts");
    }

    @GetMapping("/artifacts/{id}")
    public ApiResponse<ArtifactAdminView> artifact(@PathVariable long id) {
        return ApiResponse.ok(service.findArtifact(id), "admin-artifact");
    }

    @PostMapping("/artifacts")
    public ApiResponse<ArtifactAdminView> createArtifact(Authentication authentication, @Valid @RequestBody ArtifactInput input) {
        return ApiResponse.ok(service.createArtifact(actorId(authentication), input), "admin-artifact-create");
    }

    @PatchMapping("/artifacts/{id}")
    public ApiResponse<ArtifactAdminView> updateArtifact(Authentication authentication, @PathVariable long id,
                                                          @RequestBody JsonNode input) {
        return ApiResponse.ok(service.updateArtifact(actorId(authentication), id, input), "admin-artifact-update");
    }

    @PostMapping("/artifacts/{id}/publish")
    public ApiResponse<ArtifactAdminView> publishArtifact(Authentication authentication, @PathVariable long id) {
        return ApiResponse.ok(service.publishArtifact(actorId(authentication), id), "admin-artifact-publish");
    }

    @PostMapping("/artifacts/{id}/withdraw")
    public ApiResponse<ArtifactAdminView> withdrawArtifact(Authentication authentication, @PathVariable long id) {
        return ApiResponse.ok(service.withdrawArtifact(actorId(authentication), id), "admin-artifact-withdraw");
    }

    @DeleteMapping("/artifacts/{id}")
    public ApiResponse<ArtifactAdminView> deleteArtifact(Authentication authentication, @PathVariable long id) {
        return ApiResponse.ok(service.deleteArtifact(actorId(authentication), id), "admin-artifact-delete");
    }

    @PostMapping("/artifacts/{id}/restore")
    public ApiResponse<ArtifactAdminView> restoreArtifact(Authentication authentication, @PathVariable long id) {
        return ApiResponse.ok(service.restoreArtifact(actorId(authentication), id), "admin-artifact-restore");
    }

    @GetMapping("/articles")
    public ApiResponse<ContentPage<ArticleAdminView>> articles(
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(defaultValue = "false") boolean deleted,
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) String status) {
        return ApiResponse.ok(service.articles(page, size, deleted, keyword, status), "admin-articles");
    }

    @GetMapping("/articles/{id}")
    public ApiResponse<ArticleAdminView> article(@PathVariable long id) {
        return ApiResponse.ok(service.findArticle(id), "admin-article");
    }

    @PostMapping("/articles")
    public ApiResponse<ArticleAdminView> createArticle(Authentication authentication, @Valid @RequestBody ArticleInput input) {
        return ApiResponse.ok(service.createArticle(actorId(authentication), input), "admin-article-create");
    }

    @PatchMapping("/articles/{id}")
    public ApiResponse<ArticleAdminView> updateArticle(Authentication authentication, @PathVariable long id,
                                                        @RequestBody JsonNode input) {
        return ApiResponse.ok(service.updateArticle(actorId(authentication), id, input), "admin-article-update");
    }

    @PostMapping("/articles/{id}/publish")
    public ApiResponse<ArticleAdminView> publishArticle(Authentication authentication, @PathVariable long id) {
        return ApiResponse.ok(service.publishArticle(actorId(authentication), id), "admin-article-publish");
    }

    @PostMapping("/articles/{id}/withdraw")
    public ApiResponse<ArticleAdminView> withdrawArticle(Authentication authentication, @PathVariable long id) {
        return ApiResponse.ok(service.withdrawArticle(actorId(authentication), id), "admin-article-withdraw");
    }

    @DeleteMapping("/articles/{id}")
    public ApiResponse<ArticleAdminView> deleteArticle(Authentication authentication, @PathVariable long id) {
        return ApiResponse.ok(service.deleteArticle(actorId(authentication), id), "admin-article-delete");
    }

    @PostMapping("/articles/{id}/restore")
    public ApiResponse<ArticleAdminView> restoreArticle(Authentication authentication, @PathVariable long id) {
        return ApiResponse.ok(service.restoreArticle(actorId(authentication), id), "admin-article-restore");
    }

    private static long actorId(Authentication authentication) {
        return (Long) authentication.getPrincipal();
    }

    public record CategoryAdminView(long id, String code, String name, String description, int sortOrder, boolean enabled,
                                    String nameEn, String descriptionZh, String descriptionEn) {
    }

    public record ArtifactAdminView(long id, long categoryId, String categoryCode, String categoryName,
                                    String accessionNo, String title, String slug, String period, String material,
                                    String dimensions, String collectionLocation, String coverImageUrl, String coverAssetRef,
                                    String summary, String content, String status, boolean deleted, String updatedAt, String titleEn, String summaryEn,
                                    String contentEn, String periodEn, String materialEn) {
    }

    public record ArticleAdminView(long id, long categoryId, String categoryCode, String categoryName,
                                   String title, String slug, String coverImageUrl, String coverAssetRef,
                                   String summary, String content, String authorDisplay, String status, boolean deleted, String updatedAt, String titleEn, String summaryEn,
                                   String contentEn) {
    }

    public record CategoryInput(
            @NotBlank @Pattern(regexp = "[A-Z0-9_]{2,32}") String code,
            @NotBlank @Size(max = 64) String name,
            @Size(max = 255) String description,
            @NotNull Integer sortOrder,
            @NotNull Boolean enabled,
            @Size(max = 100) String nameEn, @Size(max = 300) String descriptionZh, @Size(max = 300) String descriptionEn) {
    }

    public record ArtifactInput(
            @NotNull Long categoryId,
            @Size(max = 64) String accessionNo,
            @NotBlank @Size(max = 150) String title,
            @NotBlank @Pattern(regexp = "[a-z0-9-]{3,180}") String slug,
            @Size(max = 100) String period,
            @Size(max = 100) String material,
            @Size(max = 150) String dimensions,
            @Size(max = 150) String collectionLocation,
            @Size(max = 500) String coverImageUrl,
            @Size(max = 128) String coverAssetRef,
            @Size(max = 500) String summary,
            @NotBlank String content,
            @Size(max = 300) String titleEn,
            @Size(max = 1000) String summaryEn, @Size(max = 16000) String contentEn,
            @Size(max = 100) String periodEn, @Size(max = 100) String materialEn) {
    }

    public record ArticleInput(
            @NotNull Long categoryId,
            @NotBlank @Size(max = 200) String title,
            @NotBlank @Pattern(regexp = "[a-z0-9-]{3,220}") String slug,
            @Size(max = 500) String coverImageUrl,
            @Size(max = 128) String coverAssetRef,
            @NotBlank @Size(max = 500) String summary,
            @NotBlank String content,
            @Size(max = 100) String authorDisplay,
            @Size(max = 300) String titleEn,
            @Size(max = 1000) String summaryEn, @Size(max = 16000) String contentEn) {
    }
}
