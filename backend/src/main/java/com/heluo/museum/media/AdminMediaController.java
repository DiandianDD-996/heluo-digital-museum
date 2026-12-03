package com.heluo.museum.media;

import com.heluo.museum.common.api.ApiResponse;
import com.heluo.museum.common.audit.OperationLogService;
import org.springframework.http.MediaType;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/v1/admin/media")
public class AdminMediaController {
    private final MediaStorageService storage;
    private final OperationLogService audit;

    public AdminMediaController(MediaStorageService storage, OperationLogService audit) {
        this.storage = storage;
        this.audit = audit;
    }

    @PostMapping(value = "/upload", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ApiResponse<MediaStorageService.StoredMedia> upload(
            Authentication authentication,
            @RequestParam("file") MultipartFile file,
            @RequestParam(value = "kind", defaultValue = "IMAGE") String kind) {
        long actorId = (Long) authentication.getPrincipal();
        MediaStorageService.MediaKind parsedKind = MediaStorageService.MediaKind.parse(kind);
        MediaStorageService.StoredMedia stored = storage.store(file, parsedKind);
        String targetId = stored.url().length() > 64
                ? stored.url().substring(stored.url().length() - 64)
                : stored.url();
        audit.record(actorId, "MEDIA", "UPLOAD", stored.mediaKind(), targetId);
        return ApiResponse.ok(stored, "admin-media-upload");
    }
}
