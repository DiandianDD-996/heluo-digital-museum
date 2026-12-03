# ADR-013：后台媒体与 3D 模型上传流水线与持久化存储

- 状态：采纳（2026-11-28）
- 范围：后端资源上传与静态回读、Nginx/Compose 持久卷、后台内容/3D 展项/文创表单上传控件；遵循 `AGENTS.md`（不私自引入未批准第三方云对象存储）。

## 决策

1. **统一抽象存储边界与本地持久卷优先**：
   - 后端定义 `MediaStorageService` 接口与本地文件系统实现 `LocalMediaStorageService`（目录可经 `MUSEUM_UPLOAD_DIR` / `museum.media.upload-dir` 注入：本地默认 `./var/uploads`，Compose 挂载命名卷 `museum-uploads:/var/uploads`，PocketBay 环境挂载 `/data/uploads`），同时预留未来接入 S3/MinIO 的替换口，零新增大型外部 SDK。
2. **严格魔数头与大小双重硬校验（拒绝后缀伪造与 SVG XSS）**：
   - 上传接口 `POST /api/v1/admin/media/upload`（参数 `file` 与 `kind=IMAGE|MODEL_3D`）：
     - `IMAGE`：`<= 10 MB`，读取前导字节魔数严格校验仅放行 WebP（`RIFF....WEBP`）、PNG（`89 50 4E 47 0D 0A 1A 0A`）、JPEG（`FF D8 FF`）；**禁止上传 `.svg` / HTML / 脚本等可执行文档类型，彻底杜绝存储型 XSS**；
     - `MODEL_3D`：`<= 25 MB`，严格校验 GLB 二进制魔数头（`0x67 0x6C 0x54 0x46` `"glTF"` + version `2`），不依赖不可信客户端 `Content-Type` 或扩展名；
   - Spring Boot 放开 `spring.servlet.multipart.max-file-size=30MB`、`max-request-size=32MB`，Nginx `client_max_body_size 30m`。
3. **UUID 目录隔离落盘与静态回读防嗅探**：
   - 落盘路径按 `YYYY/MM/<UUID>.<ext>` 强制重置文件名，免疫原文件名路径穿越（`..`）、中文编码与覆盖碰撞；
   - 经由 Spring ResourceHandler（`/uploads/**` -> `file:<uploadDir>/`）与 Compose/Caddy 反代提供只读回读，对 `/uploads/**` 响应强制加 `X-Content-Type-Options: nosniff` 与合适缓存策略（`public, max-age=31536000, immutable`）；
   - 上传返回 `{ url, mediaKind, mimeType, sizeBytes, originalFilename }`，前端保留“手工填写既有 `/media/...` URL”的完全兼容能力，所有成功上传操作写入 `OperationLogService` 审计日志（`module="MEDIA", action="UPLOAD"`）。

## 影响与边界

- **向后兼容**：既有飞书/Seed 资产和手动 `/media/**` URL 100% 保持正常读取与保存。
- **扩展路径**：多副本水平扩容时，仅需为 `MediaStorageService` 提供对象存储实现或将 `museum-uploads` 切换至共享只读多写卷（如 NFS/OSS），无需改前端与控制器契约。
