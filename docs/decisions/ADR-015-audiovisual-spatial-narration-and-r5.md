# ADR-015：全量视听跃升——离线空间声学总线、字幕优先策展导览与 R5 立体声展宽签核边界

- **日期**：2026-12-20
- **状态**：已采纳（实现落地于分支 `codex/feat-audiovisual-upgrade`）
- **关联规划**：[2026-12-19 全量视听跃升可执行契约型执行计划](../plans/2026-12-19-audiovisual-upgrade-goal.md)
- **前置关联**：[ADR-011：R4 东方音色点缀与 AAC-LC 交付](ADR-011-music-r4-eastern-accents-and-aac-delivery.md)

## 背景

河洛数字博物馆第一版已完成主体前后端、Heluo Editorial 3.0 视觉系统与 R4 配乐，但在 3D 光影质感（原 `NoToneMapping` + 通用 `RoomEnvironment` + 单色点云）、光学石板刻痕分离（原单图 Sobel 受色斑干扰）以及听觉空间与导览层次（电子正弦波交互音、静态离线卷积、全站无策展导览字幕轨、R4《温润·玉石》`monoCorrelation = 0.9814` 立体声场偏窄）方面仍有明显跃升空间。

同时，项目第一版有明确约束：
1. 不改动后端 API / 数据库结构 / Flyway 迁移；
2. 不接入未经批准的在线云服务、在线 TTS API 或第三方商业音源；
3. 首屏移动预算红线（`initialJsGzipBytes <= 81,638 B`、WOFF2 `<= 120,000 B`、R4 `<= 6,000,000 B`）不可松绑；
4. 已由用户亲耳签核的 R4 配乐（ADR-011）不得在未经本人试听签核前覆盖替换。

## 决策

1. **零首屏膨胀的懒加载空间音频总线架构**：
   - 将全部新增听觉子引擎（`foleyBank.ts`、`acousticSpaceBus.ts`、`roomTonePlayer.ts`、`narrationPlayer.ts`、`audioEnergyBus.ts`、`openingCeremony.ts`）以及 `mediaSession.ts` 置于 `audioSystem.ts` / `stores/audio.ts` 的动态 `import()` 边界之后，保持首屏 JS gzip `80,621 / 81,638 B`（保留 `> 1 KB` 余量）。
   - 交互音效离线切片自 VSCO 2 CE / VCSL CC0 1.0 锁定 commit 母库（13 条单声道 AAC-LC `.m4a`，总计 `73,103 B`），全站交互与空间提示音实时接入双槽 0.9s 交叉淡化分厅 `ConvolverNode`（`corridor` / `bronze-darkroom` / `catalog-nearfield` 3 档立体声 IR，`54,871 B`）与 3D 视角方位/距离滤波；受限设备或缺失卷积能力的运行环境自动降级为干声直通。
   - 新增独立可开关的无调性展厅空气底噪（`-40 LUFS`，3 段无缝循环 `.m4a`，`337,779 B`），并采用四级闪避优先级仲裁（人声导览 `0.24` > 洛笙聚焦 `0.72` > 提示钟 `0.42` > 基线 `1.0`）。
2. **离线字幕优先（`caption-only`）策展导览与热替换协议**：
   - 为避免引入在线 TTS API 或机械感 Windows SAPI 合成音，本轮按 Gate S-2 采纳 `caption-only` 双语同步字幕轨（8 个主题 × 中/英共 16 轨，覆盖青铜鼎 6 秒发现 + 3 步微导览、图纹石板及 3 件重点文物），严守“仅描述当前数字模型与展陈构图、零考古年代/损伤臆断”边界。
   - `narrationPlayer.ts` 与 `NarrationCaptionBar.vue` 已完整实现语音+字幕双模状态机（`playing` / `caption-only` / `paused` / `ended` / `seek` / 四级闪避 / `MediaSession` 联动），后续录好真人配音 `.m4a` 后仅需填入 `narration/manifest.json` 对应 `url`/`bytes`/`sha256` 即可零代码改动热替换。
3. **3D 电影级渲染与离线烘焙石板法线**：
   - 3D 展厅启用 `THREE.AgXToneMapping`、零字节程序化博物馆暗房穹顶 `PMREM`、玄武岩微纹理 + 三足 Contact AO 接地阴影、基于 GLB 反照率贴图与法线曲率的 22K 错金点云，并正式开放「天光素读 / 暗室聚光 / 斜掠刻痕」3 档策展打光预设（联动 3D 光棚、石板光源与音频亮度滤波器）。
   - 图纹石板采用 CIE Lab 色度抑制 + 双边滤波离线预烘焙 `900×347` 独立法线与 `R=Height / G=AO / B=Valley / A=Mask` 通道图（`453,588 B`），彻底解耦石面色斑与真实阴刻，缺失或加载失败时无感回退原单图 Sobel。
4. **R5 立体声展宽正式签核上线、R4 封存可秒级回滚**：
   - 基于全量真信号解码 DSP 客观体检（对比 R4 四首曲目 `monoCorrelation ∈ [0.9814, 0.9938]` 几近单声道，R5 在保持响度差 `<= 0.08 dB`、0 削波、0 DC 偏移与 1.8s 无缝循环的基础上，将 4 首立体声宽度精准展宽至 **`0.7499–0.7829`**，单声道折叠损耗仅 **`0.577–0.773 dB`** 且循环接缝进一步平滑，总字节 `4,984,489 B` 较 R4 的 `5,001,307 B` 再降 `16.8 KB`），经用户全权授权决策正式批准 Gate S-R5 并切换线上配乐至 `frontend/public/media/audio/music-r5/`（`audioScenes.ts` + `music-assets-budget.mjs` 同步新增立体声 `monoCorrelation ∈ [0.62, 0.84]` 与 `monoFoldLossDb <= 1.2` 硬门禁）。
   - 移除 `frontend/public/media/audio/music-r4/` 避免生产构建携带 `5 MB` 冗余死文件；R4 全量基线永久保留于备份分支 `codex/backup-2026-12-19-pre-av-upgrade` 及本地忽略目录 `artifacts/music-audition-r5/r4-baseline/`，随时可一键回滚或离线盲测对比。
   - 同步完成全站 13 条 Foley、3 档立体声 IR 与 3 段无调性空气底噪（局部窄带峰值 `<= 1.55 dB`）的客观 DSP 信号质检并全部签核放行。
5. **独立按需媒体预算门禁**：
   - 新增 `frontend/scripts/audiovisual-budget.json` 与 `frontend/scripts/audiovisual-assets-budget.mjs` 并接入 `frontend/package.json` 的 `build` 校验链尾部，独立校验 7 大类新增视听资产体积、白名单、SHA-256、字幕时间轴单调性与 CC0 署名文档，不挤占原有首屏或 R4 预算口径。

## 后果与演进

- **正面**：全站视听完成从 2D/通用渲染 + 合成音效向博物馆电影级光影、物理浮雕、CC0 真实空间声学与双语策展字幕的整体跃升，且零后端改动、零外部在线依赖、零首屏预算突破。
- **待外部签核项**：物理扬声器/耳机下的人耳体验微调；如后续决定为字幕导览配真人配音，按本 ADR 热替换 `.m4a` 并运行 `npm run budget:audiovisual` 校验即可；实体移动真机、系统读屏与 Docker 容器重建仍独立跟踪。
