package com.heluo.museum.media;

import org.springframework.web.multipart.MultipartFile;

/**
 * Storage abstraction for curatorial/admin uploaded images and 3D assets.
 * Defaults to local persistent volume storage; can be replaced by S3/MinIO later without API changes.
 */
public interface MediaStorageService {
    StoredMedia store(MultipartFile file, MediaKind kind);

    enum MediaKind {
        IMAGE,
        MODEL_3D;

        public static MediaKind parse(String raw) {
            if (raw == null || raw.isBlank()) {
                throw new IllegalArgumentException("媒体类型不能为空");
            }
            return switch (raw.trim().toUpperCase(java.util.Locale.ROOT)) {
                case "IMAGE" -> IMAGE;
                case "MODEL_3D" -> MODEL_3D;
                default -> throw new IllegalArgumentException("不支持的媒体类型：" + raw);
            };
        }
    }

    record StoredMedia(
            String url,
            String mediaKind,
            String mimeType,
            long sizeBytes,
            String originalFilename) {}
}
