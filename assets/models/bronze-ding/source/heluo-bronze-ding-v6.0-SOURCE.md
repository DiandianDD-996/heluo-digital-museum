# 河洛青铜鼎 v6.0 高精几何与物理金属 PBR 资产来源与复现记录

## 来源与边界

- 派生母版：`assets/models/bronze-ding/source/heluo-bronze-ding-v5.6.blend`（只读加载，未修改，SHA-256：`df0828a8d0d1031510bb4ec480afcd28d3d3d7d88cf1b7dd281537c37e3e4be8`）。
- 原始上游器物参考：Cleveland Museum of Art `1962.281 Tripod (Ding)`，CC0 Public Domain，原始只读文件 `assets/models/bronze-ding/source/third-party/cleveland-1962.281/1962.281_tripod_ding.glb`（SHA-256：`af0d55ea617c38a62595bb5dbe6c48c56fe76103037c1b5d2ffdfb37e674f8db`）。
- 边界声明：本项目母版与 PBR 材质是基于该 CC0 网格进行的数字重制与视听表现优化，不代表馆藏原器的原始色彩、保存状态或考古工艺结论。
- 历史回退：`v5.5` / `v5.6` 母版与导出 GLB 均完整保留，未覆盖或删除任何旧版文件。

## v6.0 核心工程演进（10 轮自迭代定版）

1. **完整 250,000 面原始扫描几何解放**：移除 `v5.4` 时期施加的 `DECIMATE (0.52)` 减面修改器，恢复全部 `250,000` 三角面（`143,028` 导出顶点），并在保留开放/接缝边界锁死（零裂缝）前提下执行离散拉普拉斯法向高通微雕锐化（`strength=0.42`，修正 `67,829` 个浮雕折边顶点，最大位移 `0.00164` Blender 单位，约 `0.16 mm`），还原被扫描低通滤波磨圆的饕餮纹与扉棱刀锋轮廓。
2. **Blender 5.2 Cycles 光追真实 3D 几何烘焙**：对 250k 完整网格一次性烘焙 2048×2048 真实空间 `AO`（`distance=0.22`）、微凹槽 `Cavity`（`distance=0.032`）与几何曲率 `Pointiness` 掩膜，替代此前 `99.6%` 纯白的伪 AO。
3. **重拾实扫 `specularGlossiness` + Lanczos 2K 去马赛克 + 双相古青铜物理 PBR**：废弃 `np.repeat` 最近邻块放大，改用 Lanczos 高阶上采样并融合原扫描镜面光泽通道；构建 `90%+` 真实商周黑漆古/熟坑古青铜强导体（中位 `metalness=0.905`，中位 `roughness=0.314`，磨光凸棱 `roughness=0.187`）与 `6%` 几何深纹槽哑光玄青铜绿矿层（`metalness=0.08–0.25`，`roughness=0.68–0.88`）的双相物理质感。
4. **多频 Reoriented Normal Mapping（RNM）显微法线**：融合实扫切线法线、Cycles 浮雕壁梯度法线与克制的商周陶范铸铜细微肌理，配 `KHR_materials_clearcoat`（`0.22 / 0.21`）模拟传世包浆膜。
5. **Blender 5.2 原生 `EXT_meshopt_compression` 压缩交付**：满血 250k 面桌面版反较 136k 面旧版 `v5.5.glb`（`5,213,372 B`）瘦身 `1.08 MB`（`-20.8%`）。

## 交付清单与散列

| 文件 | 顶点数 | 三角面 | 字节 | SHA-256 |
| --- | ---: | ---: | ---: | --- |
| `heluo-bronze-ding-v6.0.blend` | `142,534` | `250,000` | `33,965,904` | `04d303ef061b57dcb41fa3cd1c29bba1dd7a6cfc956f23279679b3e99c3e7f8b` |
| `heluo-bronze-ding-v6.0.glb` | `143,028` | `250,000` | `4,128,416` | `0e5e65115fc6b901a4bcede798e631d5b3aceaf829fe78c0731ea07aa8495dd8` |
| `heluo-bronze-ding-v6.0-mobile.glb` | `56,257` | `76,950` | `1,407,184` | `253aab23fd30f96735b936f398b7edc36f10e532a5c3465637d18df9111f63d8` |

## 确定性复现命令

```powershell
& 'C:\Program Files\Blender Foundation\Blender 5.2\blender.exe' --background --python-exit-code 1 --python assets/models/bronze-ding/source/bake_v6_geometry_maps.py
python assets/models/bronze-ding/source/prepare_v6_textures.py --stage r8
& 'C:\Program Files\Blender Foundation\Blender 5.2\blender.exe' --background --python-exit-code 1 --python assets/models/bronze-ding/source/build_heluo_bronze_ding_v6.py -- --mesh-sharpen 0.42 --normal-strength 1.12 --clearcoat 0.22 --clearcoat-roughness 0.21 --webp-quality 88 --mobile --mobile-decimate 0.27 --mobile-webp-quality 70
```
