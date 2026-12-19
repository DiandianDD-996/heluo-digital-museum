# 图纹石板（河洛原创概念展项）独立法线与高度/AO 贴图来源记录

- **原始底图**：`frontend/public/media/editorial/explore-river-map-stone-user-v2.webp`（`900×347 RGBA`，`56,316 B`），为河洛数字博物馆原创概念石刻插图，不代表任何真实出土考古文物实测扫描。
- **生成脚本**：`assets/exhibits/river-map-stone/generate_stone_relief_maps.py`（依赖 `Pillow`、`NumPy`、`SciPy`、`OpenCV`，完全离线运行）。
- **算法说明**：
  1. 在 CIE Lab 色彩空间分离石面高色度色斑，抑制 `a*/b*` 色偏对亮度估高的伪凹槽干扰；
  2. 以边缘腐蚀掩膜隔离透明轮廓外圈，经双边保边滤波与低频光照去趋势；
  3. 采用多尺度形态学黑帽（`5px` / `11px` / `19px`）提取纯净阴刻凹谷掩膜 `Valley` 与高度场 `H`；
  4. 按 OpenGL 切线空间 `+Y up` 约定输出 `river-map-stone-normal.webp`（RGB），并以 4 半径 8 方向地平线遮蔽算法计算 `AO`，打包输出 `river-map-stone-relief-ao.webp`（`R=Height, G=AO, B=Valley, A=StoneEdgeMask`）。
- **输出产物**（详见 `frontend/public/media/exhibits/stone/manifest.json`）：
  - `river-map-stone-normal.webp`：`900×347 RGB`，`lossless`，`358,248 B`
  - `river-map-stone-relief-ao.webp`：`900×347 RGBA`，`near-lossless-q96`，`95,340 B`
  - 合计：`453,588 B`（预算上限 `650,000 B`）
- **主观对比样张（Gate S-4，本地忽略目录）**：`artifacts/gate-s4-stone-compare/{compare-raking-12deg.png,compare-ink-rubbing.png,compare-loupe-2.4x.png}`。
- **边界声明**：本套贴图属数字展陈光学表现增强，不作为石刻原物深度测量、年代或材质结论。
