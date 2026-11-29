package com.heluo.museum.media;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.time.Clock;
import java.time.YearMonth;
import java.util.Locale;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

/**
 * Stores validated uploaded media inside UUID-partitioned YYYY/MM subdirectories on a local persistent directory.
 */
@Service
public class LocalMediaStorageService implements MediaStorageService {
    static final long MAX_IMAGE_BYTES = 10L * 1024 * 1024;
    static final long MAX_MODEL_3D_BYTES = 25L * 1024 * 1024;

    private final Path rootDir;
    private final Clock clock;

    @Autowired
    public LocalMediaStorageService(
            @Value("${museum.media.upload-dir:./var/uploads}") String uploadDir,
            Clock clock) {
        this.rootDir = Path.of(uploadDir).toAbsolutePath().normalize();
        this.clock = clock;
        try {
            Files.createDirectories(this.rootDir);
        } catch (IOException ex) {
            throw new IllegalStateException("无法初始化上传存储目录：" + this.rootDir, ex);
        }
    }

    @Override
    public StoredMedia store(MultipartFile file, MediaKind kind) {
        if (file == null || file.isEmpty()) {
            throw new IllegalArgumentException("请选择非空文件后再上传");
        }
        long size = file.getSize();
        if (kind == MediaKind.IMAGE && size > MAX_IMAGE_BYTES) {
            throw new IllegalArgumentException("图片大小不能超过 10 MB");
        }
        if (kind == MediaKind.MODEL_3D && size > MAX_MODEL_3D_BYTES) {
            throw new IllegalArgumentException("3D 模型大小不能超过 25 MB");
        }

        DetectedFormat detected = inspectMagicHeader(file, kind);
        YearMonth ym = YearMonth.now(clock);
        String dirSegment = String.format("%04d/%02d", ym.getYear(), ym.getMonthValue());
        String filename = UUID.randomUUID() + detected.extension();
        Path targetDir = rootDir.resolve(String.valueOf(ym.getYear()))
                .resolve(String.format("%02d", ym.getMonthValue()))
                .normalize();
        Path targetFile = targetDir.resolve(filename).normalize();
        if (!targetDir.startsWith(rootDir) || !targetFile.startsWith(rootDir)) {
            throw new IllegalArgumentException("非法存储路径");
        }

        try {
            Files.createDirectories(targetDir);
            try (InputStream in = file.getInputStream()) {
                Files.copy(in, targetFile, StandardCopyOption.REPLACE_EXISTING);
            }
        } catch (IOException ex) {
            throw new IllegalStateException("保存上传文件失败，请检查存储目录权限", ex);
        }

        String publicUrl = "/uploads/" + dirSegment + "/" + filename;
        return new StoredMedia(
                publicUrl,
                kind.name(),
                detected.mimeType(),
                size,
                sanitizeOriginalFilename(file.getOriginalFilename()));
    }

    private static DetectedFormat inspectMagicHeader(MultipartFile file, MediaKind kind) {
        byte[] header = new byte[64];
        int read;
        try (InputStream in = file.getInputStream()) {
            read = in.readNBytes(header, 0, header.length);
        } catch (IOException ex) {
            throw new IllegalArgumentException("无法读取上传文件内容");
        }
        if (read < 4) {
            throw new IllegalArgumentException("文件内容损坏或过短");
        }

        if (kind == MediaKind.IMAGE) {
            if (isSvgOrMarkup(header, read)) {
                throw new IllegalArgumentException("禁止上传 SVG 或 HTML 脚本文件，仅允许 WebP / PNG / JPG");
            }
            if (isPng(header, read)) {
                return new DetectedFormat(".png", "image/png");
            }
            if (isJpeg(header, read)) {
                return new DetectedFormat(".jpg", "image/jpeg");
            }
            if (isWebp(header, read)) {
                return new DetectedFormat(".webp", "image/webp");
            }
            throw new IllegalArgumentException("图片内容签名无效，仅支持 WebP / PNG / JPG 格式");
        }

        if (isGlb(header, read)) {
            return new DetectedFormat(".glb", "model/gltf-binary");
        }
        throw new IllegalArgumentException("3D 模型内容签名无效，仅支持二进制 .glb (glTF 2.0)");
    }

    private static boolean isSvgOrMarkup(byte[] header, int len) {
        String prefix = new String(header, 0, len, StandardCharsets.UTF_8)
                .stripLeading()
                .toLowerCase(Locale.ROOT);
        return prefix.startsWith("<svg")
                || prefix.startsWith("<?xml")
                || prefix.startsWith("<html")
                || prefix.startsWith("<!doctype")
                || prefix.startsWith("<script");
    }

    private static boolean isPng(byte[] h, int len) {
        return len >= 8
                && (h[0] & 0xFF) == 0x89
                && h[1] == 0x50
                && h[2] == 0x4E
                && h[3] == 0x47
                && h[4] == 0x0D
                && h[5] == 0x0A
                && h[6] == 0x1A
                && h[7] == 0x0A;
    }

    private static boolean isJpeg(byte[] h, int len) {
        return len >= 3
                && (h[0] & 0xFF) == 0xFF
                && (h[1] & 0xFF) == 0xD8
                && (h[2] & 0xFF) == 0xFF;
    }

    private static boolean isWebp(byte[] h, int len) {
        return len >= 12
                && h[0] == 'R' && h[1] == 'I' && h[2] == 'F' && h[3] == 'F'
                && h[8] == 'W' && h[9] == 'E' && h[10] == 'B' && h[11] == 'P';
    }

    private static boolean isGlb(byte[] h, int len) {
        return len >= 12
                && h[0] == 'g' && h[1] == 'l' && h[2] == 'T' && h[3] == 'F'
                && (h[4] & 0xFF) == 2 && h[5] == 0 && h[6] == 0 && h[7] == 0;
    }

    private static String sanitizeOriginalFilename(String raw) {
        if (raw == null || raw.isBlank()) {
            return "upload";
        }
        String normalized = raw.replace('\\', '/');
        int slash = normalized.lastIndexOf('/');
        String base = slash >= 0 ? normalized.substring(slash + 1) : normalized;
        String clean = base.replaceAll("[\\p{Cntrl}<>:\"|?*]", "").trim();
        if (clean.isEmpty() || ".".equals(clean) || "..".equals(clean)) {
            return "upload";
        }
        return clean.length() > 160 ? clean.substring(clean.length() - 160) : clean;
    }

    private record DetectedFormat(String extension, String mimeType) {}
}
