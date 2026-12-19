# River Map Stone 离线光学贴图来源说明

本目录包含 `EXHIBIT 02`（河洛原创概念图纹石板）所需的离线预烘焙法线与高度/环境光遮蔽贴图：

- `river-map-stone-normal.webp`（`900×347 RGB`，切线空间法线，OpenGL `+Y up`）
- `river-map-stone-relief-ao.webp`（`900×347 RGBA`，`R=Height, G=AO, B=Valley, A=Mask`）
- 精确字节数、编码方式与 SHA-256 见同目录 [manifest.json](./manifest.json)。

派生源为项目原创概念石板图 `frontend/public/media/editorial/explore-river-map-stone-user-v2.webp`，复现脚本与算法说明见 `assets/exhibits/river-map-stone/SOURCE.md`。本展项为数字原创概念呈现，不宣称为出土文物三维扫描。
