# 河洛青铜鼎模型精度与金属光泽 10 轮自迭代优化计划

- **日期**：2026-12-20
- **关联需求 ID**：`F-04`（3D 展项体验升级）、`N-02`（资源预算与性能护栏）、`N-05`（版权与溯源透明）
- **基线分支**：`codex/feat-audiovisual-upgrade`（当前 HEAD `92da9cb`）
- **目标**：彻底解决实机观察暴露出的两大短板——**模型精度不够**与**材质金属光泽感不足**，通过严格闭环的 10 轮「实机审图 → 诊断定策 → 资产/渲染改造 → 5 机位实机重拍与量化体检」自迭代，使河洛青铜鼎达到博物馆级真金属雕琢质感与高精轮廓锐度。

## 1. 现状根因诊断（基于源码与二进制资产实测）

1. **几何面数腰斩且无压缩**：原始 Cleveland CC0 实扫高模（`1962.281_tripod_ding.glb`）拥有 `142,534` 顶点 / `250,000` 三角面，且完整保存在 `heluo-bronze-ding-v5.6.blend` 中；但旧导出脚本强行叠加 `DECIMATE ratio=0.52` 砍至 `136,214` 面，且未开启 `EXT_meshopt_compression`，导致体积反达 `5.21 MB`。
2. **伪 2K 贴图与低质压缩**：`create_heluo_bronze_ding_v5_4.py` 使用 `np.repeat` 将 1K 贴图以最近邻块放大至 2K，并以 WebP `quality=52` 压缩（法线图仅 `94 KB`，ORM 仅 `33 KB`），且完全丢弃了原扫描自带的 `specularGlossinessTexture`。
3. **无真实几何 AO / 曲率烘焙**：实测 `v5.5.glb` 的 AO 通道均值 `0.996`（99.6% 为纯白），浮雕凹槽缺少立体深度。
4. **物理金属 F0 与粗糙度被压死**：
   - `BaseColor` 均值 `(0.228, 0.214, 0.165)`，对应线性导体反射率 $F_0 \approx 0.036$（低于普通玻璃的 `0.04`）；
   - `Roughness` 被挤压在平坦泥感区间 `0.584–0.686`，`Metallic` 死板均匀 `0.851–0.871`，缺乏「凸棱磨光强金属 vs 凹槽氧化哑光」物理双相分域；
   - `ThreeExhibitViewer.vue` 硬编码钳制 `roughness ∈ [0.46, 0.72]`、`metalness ∈ [0.74, 0.88]`、`normalScale = 0.58`。
5. **IBL 穹顶反射缺乏高动态锐利高光带**：`museumDomeEnvironment.ts` 使用全局 `blurSigma = 0.035–0.04` 且最高亮度仅 `4.8–6.0`，未给金属曲面提供锐利展柜灯带与吸光负补光对比。

## 2. 边界与安全约束

- 严禁修改只读上游源文件 `assets/models/bronze-ding/source/third-party/cleveland-1962.281/1962.281_tripod_ding.glb` 及历史母版 `v5.5`/`v5.6`；全部新母版与产出以 `v6.0` 独立命名（`heluo-bronze-ding-v6.0.blend`、`v6.0.glb`、`v6.0-mobile.glb`），并在 `heluo-bronze-ding-v6.0-SOURCE.md` 完整标注 CC0 来源、数字重制声明与 SHA-256。
- 不臆造原器不存在的新纹样，所有精修限于忠实还原与锐化原扫描浮雕、消除低通圆钝与提升金属物理表现。
- 体积与预算红线：`v6.0.glb <= 4.8 MB`、`v6.0-mobile.glb <= 1.4 MB`，首屏 JS `<= 81,638 B`、CSS `<= 80,000 B`、WOFF2 `<= 120,000 B`、R5 配乐 `<= 6,000,000 B`、视听 7 大门禁全绿。
- 不执行 `git commit` 或 `git push`，全部验收后交用户实机审阅确认再提交。

## 3. 10 轮递进自迭代设计

| 轮次 | 核心主题 | 关键改造重点 | 验收焦点 |
| --- | --- | --- | --- |
| R0 | 基线建档 | 固定 5 机位实机拍摄现网 `v5.5` 并记录客观指标 | 锁定视觉与量化基线 |
| R1 | 满血几何与 Meshopt | 移除 `DECIMATE 0.52` 恢复完整 250k 三角面、加权法线精修、`EXT_meshopt_compression`、解除前端材质强钳制 | 轮廓细腻度跃升且体积低于 5.21 MB |
| R2 | Cycles 真实几何烘焙 | 2K 真实几何 AO + 几何曲率（Pointiness）烘焙；重拾原扫描 `specularGlossiness` 并改 Bicubic/Lanczos 上采样 | 饕餮纹凹槽出现真实立体影调、消除最近邻锯齿 |
| R3 | 物理级古青铜 PBR 分域 | 校正导体 F0 亮铜色域；拉开凸棱磨光金属（`roughness 0.16–0.28, metal 0.94–0.99`）与深槽铜绿哑光（`roughness 0.68–0.88, metal 0.08–0.28`） | 金属材质第一性跃变，告别泥巴感 |
| R4 | 多频显微法线与纹饰锐化 | RNM 融合实扫法线 + 曲率边缘法线 + 陶范铸造微粒；高质 WebP（`q=92`）与 `normalScale` 物理标定 | 近景特写饕餮纹与扉棱如刀刻锐利 |
| R5 | HDR 博物馆穹顶 IBL | 重构 `museumDomeEnvironment.ts`：高动态灯带（`12–28`）+ 吸光黑卡 + 精细 `blurSigma (0.012–0.018)` | 器腹弧面与立耳出现流动高光带 |
| R6 | 物理清漆包浆膜与各向异性 | 启用 `MeshPhysicalMaterial` 温润包浆膜、`aoMapIntensity` 校准与最大纹理各向异性过滤 | 斜视角零模糊、高光呈玉润古铜包浆质感 |
| R7 | 高精柔和阴影与三档光雕 | 2048 柔影贴图、精密三档策展灯位/色温/轮廓光联动 | 暗室聚光/天光素读/斜掠刻痕三档皆具高级雕塑感 |
| R8 | 几何微雕锐化与边缘精修 | 基于几何曲率对原扫描低通磨圆的扉棱、饕餮脊、口沿做受控微位移锐化（保忠实度） | 极端近景特写下轮廓与纹饰立体感再上台阶 |
| R9 | 双主题、展台与移动高精版 | 深浅双主题曝光/色温平衡、玄武岩展台与金镶边质感统一、导出并实测 `v6.0-mobile.glb` | 全场景一体融合、移动端同享金属光泽 |
| R10 | 终极质检与闭环发布 | 最终微调、重渲 `v6.0` 高清对照图版、`V36` Flyway 升级与前后端全量测试/门禁/E2E 验收 | 全绿通过、实机交付与 10 轮对比报告 |

## 4. 固定 5 机位实机验收矩阵（每轮必拍必审）

1. `01-dark-spotlight-front.png`：深色「暗室聚光」正面全器（与用户反馈图同构）
2. `02-dark-motif-closeup.png`：深色「暗室聚光」器腹饕餮纹与扉棱超近景特写
3. `03-dark-raking-45deg.png`：深色「斜掠刻痕」45° 侧斜掠光近景
4. `04-light-daylight-front.png`：浅色「天光素读」正面全器
5. `05-dark-rim-ear-top.png`：深色「暗室聚光」双耳立廓与器口内壁斜俯特写

## 5. 影响范围与风险

- **影响文件**：`assets/models/bronze-ding/source/*v6_0*`、`assets/models/bronze-ding/export/heluo-bronze-ding-v6.0*.glb`、`frontend/public/media/models/heluo-bronze-ding-v6.0*.glb`、`frontend/public/media/exhibits/views/bronze-ding-*.webp`、`frontend/src/lib/museumDomeEnvironment.ts`、`frontend/src/components/ThreeExhibitViewer.vue`、`frontend/src/lib/exhibitInteraction.ts`、相关单元测试与 `backend/src/main/resources/db/migration/V36__upgrade_heluo_bronze_ding_to_v6_0.sql`。
- **主要风险与对策**：
  - 过度提高金属反光易变成廉价「新刷金漆」→ 每轮严审实机特写，坚持商周熟坑古青铜「沉稳暗铜底 + 局部磨光暖铜高光 + 凹槽苍绿氧化哑光」美学；
  - 250k 网格 + 高质 2K 贴图体积超标 → 借助 Blender 5.2 原生 Meshopt 与分级 WebP 质量将桌面版严控在 `<= 4.8 MB`、移动版 `<= 1.4 MB`；
  - 单元测试兼容性 → 保持 `ThreeExhibitViewer.vue`、`museumDomeEnvironment.ts` 全部对外契约与可访问性/降级路径完全向后兼容，R10 跑全量前后端测试与 E2E。
