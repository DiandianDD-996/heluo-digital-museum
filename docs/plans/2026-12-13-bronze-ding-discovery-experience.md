# 河洛青铜鼎：从观看到发现的 3D 策展体验升级 Goal 执行方案

> 日期：2026-12-13  
> 版本：v1.1（含本地验收记录）
> 状态：Track 0–4 本地实现与专项验收通过，未提交、未部署；证据与边界见 §10。
> 主目标：以前端体验和 Blender 创作为中心，将 EXHIBIT 01 青铜鼎升级为可自由探索、能亲手发现视角遮挡关系的短篇 3D 策展。  
> 关联需求：F-05（数字展厅）、A-02（3D 模型）、N-03（易用性与无障碍）、N-06（工程质量）。  
> 事实来源：[项目规则](../../AGENTS.md)、[项目状态](../../PROJECT_STATUS.md)、[需求追踪表](../01-requirements-traceability.md)、[Heluo Editorial 3.0](../../design.md)、[v5.5 资产来源](../../assets/models/bronze-ding/source/heluo-bronze-ding-v5.5-SOURCE.md)。

## 1. 目标与创作概念

完成一段游客可自行掌控的 60–90 秒互动观察体验：从青铜鼎侧视开始，游客自行旋转器物，注意有一只足被器腹遮挡，再转至背视角进行核对。镜头动作、静态观察图版和短解释共同服务这次发现。用户随时可以拖动/触摸、退出引导、跳过或重新开始；自由观察和实体/点云等原有功能仍由现有展项承载。

本体验以**空间遮挡是当前数字重制模型中可以直接观察到的现象**为叙事依据。解释只说明观察到的投影与遮挡，不推断原器断裂、铸造接缝、历史工艺、用途或寓意。来源仍明确标为 Cleveland Museum of Art 1962.281 的 CC0 网格参考与项目数字重制；数字渲染不能代表原器颜色或保存状况。

### 游客任务

1. **观察**：在可交互海报或展项首帧识别青铜鼎，看到“侧视能数到几只足？”的邀请。
2. **试一试**：主动启动体验后，以鼠标、触摸或键盘检查侧视角；用户不受计时、自动旋转或强制答题限制。
3. **找到背后视角**：自行旋转或请求一次轻提示，前往 `back` 参考视角观察全器；镜头到位即停。
4. **对照与解释**：查看现有侧视/背视静态图版及经馆藏审校的短说明，理解观察位置与器身遮挡的关系。
5. **带走**：自选将青铜鼎加入现有观展手札；不自动收藏、不创建账户或上传参观数据。

首要创意是“游客亲自把鼎转过去”的观察过程。沿用现有的暗房展陈、标题字级、纹理与底部导航；不重做全站品牌、不增加闪烁粒子/长动画作为视觉卖点。

## 2. 现状核对与设计约束

本方案编制时确认的代码与资产状态（工作区事实，实施时仍需重录基线）：

| 项目 | 当前观察 | 方案边界 |
| --- | --- | --- |
| 游客入口 | `HomeCuratedChapters.vue` 已从三处观察提示跳转到 `/exhibits/heluo-bronze-ding-3d?focus=...`；路由和焦点定位逻辑已存在 | 沿用首页→同一 EXHIBIT 01 的真实路径，不新建孤立的“试玩页”或改导航层级 |
| 3D 视图 | `ThreeExhibitViewer.vue` 已有 OrbitControls、自适应相机预设、实体/点云模式、质量分级、拖动时中断导览、低性能回退和资源释放 | 扩展现有观察/相机控制能力；不创建第二个 WebGL 引擎或另起模型查看器 |
| 引导与证据图版 | `useExhibitTourAndAudio.ts` 有三站微导览；`LuoshengPreset.vue` 已有青铜鼎侧/背视图版与“第三足被遮挡”的本地答复 | 优先衔接现有视角、文案、可降级图版；无须调用真实模型服务 |
| Blender 母版 | Blender 5.2 LTS 可读取 `v5.5.blend`。器物由 3 个网格对象组成，共 250,000 个面；四张内嵌 2K 贴图；当前场景有渲染相机、展台、三盏灯；动作列表为空 | 从 v5.5 派生新文件，保留旧版可回退；以审视、命名、层级、材质/灯光和观察轨迹为工作底座，不按未经核实的考古假说添几何 |
| GLB 资产 | 桌面 `5,213,372 B`；移动 `837,720 B`，已有桌面/移动独立导出 | 保留两档交付与按需加载。升级前后记录网格、贴图、GLB 体积、解码/首帧、细节可辨性；任何净增量都要写出画质收益和实测代价 |
| 体验保护 | 触屏竖向页面滑动、双指手势、`prefers-reduced-motion`、显式 WebGL 启动、静态失败回退已经纳入产品 | 手动输入优先；镜头动画不自动启动，不阻挡页面滚动、读屏或取消；无 WebGL 时仍能完成侧/背对照阅读 |

路径引用：[HomeCuratedChapters.vue](../../frontend/src/components/home/HomeCuratedChapters.vue)、[路由表](../../frontend/src/router/index.ts)、[ExhibitDetailView.vue](../../frontend/src/views/ExhibitDetailView.vue)、[ThreeExhibitViewer.vue](../../frontend/src/components/ThreeExhibitViewer.vue)、[导览逻辑](../../frontend/src/composables/useExhibitTourAndAudio.ts)、[静态视图图版](../../frontend/public/media/exhibits/views/)、[v5.5 Blender 母版](../../assets/models/bronze-ding/source/heluo-bronze-ding-v5.5.blend)。

## 3. 完成定义与不可破坏的体验契约

1. 新访客从首页现有策展入口能抵达互动展项；无中途新注册、模型自动下载或 AI 服务要求。
2. 用户明确启动后才出现镜头演示；引导提示始终可跳过。不开启模型/动画时已有封面、文物资料、静态侧/背图版和低性能设备降级仍能解释观察现象。
3. 任意拖动/触摸、滚轮、方向键或离开页面都能**立即且无跳帧地**打断镜头插值；控制权不出现双重所有者，也不把视角弹回动画起点。完成与打断均保留返回自由探索、重播和手动选择侧/背视角的入口。
4. 侧/背状态判定基于模型所在的局部方向，并通过实体与经 Blender 样张核对；角度边界有测试，不能拿屏幕坐标或视口尺寸直接猜视角。未到达背视角不显示“已发现”；对用户选择的图版才更新其相应状态。
5. Blender 路径、浏览器相机曲线和静态图版共用已核对的关键观察视角。动画只控制相机，不让器物自动形变/自转；没有历史依据的器物组件不拆分、不摆动。
6. 中文与英文路径语义一致；控件有可读名称、键盘焦点及至少 44 px 触控面积；进度/状态通过节制的语义播报传达，不将每帧角度塞入 live region。`prefers-reduced-motion` 下改为直接切换观察视角或最短过渡。
7. 保持 `/exhibits/:slug` 与馆藏/管理 API 契约，默认入口 chunk 不同步引入 Three/Blender 处理包，不增加大型第三方依赖；模型和点云原有清理、WebGL context 丢失恢复/降级不回退。
8. 只有真实 UI 桌面与窄屏流程、前端门禁和 Blender 导出/浏览器载入核对后才更新 F-05 增量状态。容器没启动、公网、实体真机或读屏无法完成时逐项列出，不以已存在的其他历史测试替代本次证据。
9. 不自动提交、推送、部署或覆盖任何资产。收尾审查本 Goal diff，并与用户现有 `codex/feat-frontend-style-upgrade-v4` 工作区未提交改动分清；仅增加本 Goal 所需文件。

## 4. 工作拓扑与依赖

```mermaid
flowchart LR
  T0[冻结当前基线与事实] --> T1[Blender 模型与摄影机轨迹]
  T1 --> T2[可中断相机轨迹适配器]
  T2 --> T3[游客观察流程与手册联动]
  T3 --> T4[三端回归、性能与文档签收]
```

每个 Track 完成自己的验收后再进入后续 Track。尽可能先复用现有微导览和静态图版；不得为追求新颖而把有效的实体/点云/斜射光路径一起重做。

## 5. 分 Track 执行步骤

### Track 0 — 建基线、锁定事实与手势模型

**目标**：确认此次验收对象是当前工作区的实际源码/资产，重录可重复的视觉及性能基线。

1. 读取 `AGENTS.md`、`PROJECT_STATUS.md`、需求表、`design.md`、现有计划及 v5.5 溯源记录；记录 `git status -sb`，不切换、清理或重置用户已有改动。
2. 复核 CMA 1962.281 CC0 出处、当前 Blender 网格对象、纹理、材质、单位/枢轴及模型正侧背方向；与静态图版和正在使用的 GLB 建立角度对应表。具体工艺及出土地等数据不作为本项目建模输入。
3. 在目前可启动的正式应用候选上录制 `/`→策展细节→EXHIBIT 01→显式启动→侧视→背视→返回自由操作的基线，覆盖 `1440×900` 与 `390×844`、浅/深主题、实体/静态回退。记录 GLB 大小、首个可交互帧、错位/遮挡、控制台错误和横向溢出。
4. 确认当前动画入口是手动创建还是已有微导览状态；对焦点面、控件焦点、滚轮与触摸 scroll 策略作一页基线。验证历史行为但不改变 API、编排或真外部服务。

**验收**：当前文件/资产清单、两种视口基线、模型方位映射与引用出处保存到本计划对应 Track 结果。服务不可用时不宣称浏览器已验收；继续做不依赖服务的 Blender 和源码静态工作，在最终交付标出待重试项。

### Track 1 — Blender v5.6 看模、灯光、动画摄影机与可追溯导出

**目标**：制作一个工程可维护、能够复现浏览器观察镜头的 Blender 母版，提供紧凑可验证的相机轨迹。

1. 从 `assets/models/bronze-ding/source/heluo-bronze-ding-v5.5.blend` **另存** `heluo-bronze-ding-v5.6.blend`；计算原/新文件及导出的 SHA-256。不得在原文件上操作或覆盖 v5.5、第三方 CC0 原始 GLB 与历史导出。
2. 整理层级和命名：把参考模型、展台、灯光、渲染机位/观察 Rig 分组，模型原点与尺寸可复查；材质/网格按可见器形结构有意义地命名。不对仍无法区分的组成部分臆造历史用途。
3. 对比现有正/侧/背/顶图与原始 CC0 模型。若证据显示当前网格有能被游客看到的明显偏移、法线、遮挡或细节可读性问题，仅作最小、可复核的修正并输出前后对比与顶点/网格统计；没有证据就保留几何。禁止新增装饰凸纹、虚构缺损/铸接件、增加隐含内部结构。
4. 校准一套浅暗房背景通用的主光、轮廓光和填充光以及基色/粗糙度；让腹部纹带、立耳、三足的体积与遮挡在窄屏和大屏均可读，控制高光不吞纹理。把数字铜绿明确标为 PBR 数字表现，不等同原器实测材质/颜色。
5. 建立 Blender 相机 Rig `Observation_Reveal`：至少涵盖可复现侧视、过渡停顿位、背视三个**相机**关键帧；轨迹在开始/结束留稳态，按距离/时长使用易停下的平滑缓动，无无限循环、摇晃、器物旋转或相机穿模。用 Blender 视口/渲染确认初始侧视仍可自主观察，背视能清楚看出当前模型形态。
6. 加一个只从命名 Rig/action/frame 读取状态的 Blender 导出脚本，产出带 schema 版本、坐标系（GLTF Y-up）、局部观察中心、帧率、归一化时间和 `camera/target/fov` 的小型 JSON 关键帧配置。导出前/后对比侧背视方向、单位、镜头目标和焦距；前端实现使用同一个版本化关键帧源，而不手抄第二套角度常数。动画仅输出小 JSON，不把 `.blend` 摄影机或 Blender runtime 混进用户下载。
7. 对 GLB 作实体模型子集独立导出（桌面/移动，不含渲染摄影机/灯光/展台）；在 Blender 新开空白文件或生产导入器验证确实能独立开箱，检查顶点、法线、贴图、边界、可见缺失和大小。将其与 v5.5 摆在一起逐角度盲看，确定是否真的有模型改进后再更新运行时模型。
8. 提交 `v5.6-SOURCE.md`：原始 CMA 1962.281 项目引用、CC0 状态、源 SHA、派生/修改内容、Blender 版本、两种导出体积/hash、关键帧定义和回退步骤；更新或新增受控预览图只收录必要角度，不导出非必要视频。

**目标产物**（以步骤 3 的证据为准）：

| 文件 | 预期用途 |
| --- | --- |
| `assets/models/bronze-ding/source/heluo-bronze-ding-v5.6.blend` | 新的非破坏式 Blender 母版及动画 Rig |
| `assets/models/bronze-ding/source/heluo-bronze-ding-v5.6-SOURCE.md` | 来源、改动、模型对照与复现说明 |
| `assets/models/bronze-ding/source/export_heluo_ding_observation_path.py` | 从 Blender 动作/帧导出已校验摄影机关键帧 |
| `assets/models/bronze-ding/export/heluo-bronze-ding-v5.6(.mobile).glb` | 仅当审定需新版运行时网格/材质时更新的版本化 GLB；保留 v5.5 回退 |
| `frontend/src/lib/exhibit-data/heluoDingObservationPath.json` | 浏览器以 lazy route 数据读取的同源摄影机路径；不加入首页入口 bundle |

当 GLB 内容无需改动而只交付摄影机轨迹时，不假增 GLB 版本或更换数据库指针。若确实发布新 GLB，新增向前兼容的 Flyway 数据更新和对应后端 API/迁移测试，只更新 EXHIBIT 01 对应资源引用/来源/字节数；不得改 API schema、表结构、其它展项或生产数据库。

**验收**：v5.5 与原始下载件 hash 不变；Blender v5.6 文件独立打开；3 个摄影机姿态与浏览器内预设方向对应；导出的关键帧 JSON 可由 TypeScript schema 检验；GLB（若有）能够单独加载并与原图/参考网格比较，尺寸及纹理量有明确审阅记录。

### Track 2 — 动画数据适配、轨道控制交接与降级

**目标**：相机 Rig 可驱动现有 OrbitControls 相机，且用户输入优先、不丢姿态。

1. 在 `frontend/src/lib/` 添增最小的轨迹取样/插值函数：校验 schema 与有限数值、钳制时间范围、用平滑曲线在三个关键位之间插值，坐标按约定将 GLTF Y-up 映射到 Three 场景 Y-up；无效或超范围的轨迹回退现有 `setView('left'|'back')`，页面不白屏。
2. 在 `ThreeExhibitViewer.vue` 为摄像机使用现有相机/target/control 引用；同一时刻只允许一个自动 tween。新 tween 从当前相机状态开始，可被任何用户输入、取消按钮、焦点切换、页面切换、`visibilitychange` 和 `prefers-reduced-motion` 同步中断/处置；输入后直接继续 OrbitControls，不重设目标或重播动画。
3. 路径仅由体验内的“提示角度 / 播放慢镜头”这种显式操作开启；完成时停在路标姿态。起动、等待、完成、跳过、失败各状态有明确视图并可重复触发；正在导览时只有相应 stop 的用户输入才触发原中断逻辑，不屏蔽退出、静音、模式切换等操作。
4. 定位判断用 `OrbitControls.getAzimuthalAngle()` / 现有 model frame 映射，处理 `-π/π` 跨界；避免每帧状态存储、强制 Vue 重绘或每帧 aria-live。视角进入已核对的背视容差时只发一次 `back` 状态事件，离开再进入可再触发；在页面隐藏、WebGL context 丢失/恢复及动画减少模式下清干净 pending RAF/tween/listener。
5. 移动端按现有 `pan-y` / `DOLLY_ROTATE` 契约，保证先上下滑出暗房再进行双指模型操作；中途触摸即打断镜头。桌面鼠标、Tab/Enter/Space、方向键和触控无需另装动画依赖。

**可能文件**：`frontend/src/lib/exhibitCameraPath.ts` 及其测试、`frontend/src/components/ThreeExhibitViewer.vue`、`frontend/src/lib/exhibitInteraction.ts`、现有展项生命周期/资源清理逻辑、该路由的组件测试。实施时按实际差异再调整，不批量重构共享控件。

**验收**：同一夹帧交互连续两次打断均无相机跳变；鼠标/触摸/键盘每种至少一次验证；无效相机 JSON 和 reduced-motion 有确定性测试；画布卸载或 context loss 后不残留动画帧。原 `resetView`、模式切换、焦点缩放、旋转按钮与用户导览行为继续工作。

### Track 3 — 首页进入、双视角观察挑战与个人手札

**目标**：把“亲自旋转”和“对照图版”的核心价值放在游客实际经过的路径，避免变成另一块内容长文。

1. 首页保持现有主 CTA 和三处细节链接；必要时仅为“先自己旋转青铜鼎”调整一个 CTA 标签/语义，不添加第二个横向导航入口或新首屏广告组件。页面保持访客入口首屏轻量。
2. 青铜鼎详情页首次到达时沿用 poster/manual WebGL activation。模型首帧准备好后显示一条一次性、能键盘关闭的简短问题和明确的“开始观察”动作；不因页面加载即旋转/播放声景/焦点抢占。初始相机可由 query `focus` 决定，但挑战有可见回到侧视按钮。
3. 观察步骤的引导文字不要求用户答题；用一句话提示“从侧面数一数，再试试转到背面”。自由探索阶段不加倒计时或强制单次模式。明确写出拖动/触摸可自由旋转；按钮能辅助“看侧面 / 看背面”，并能直接跳到常规 3D 展厅自由模式。
4. 提示时用 Blender Rig 中已核验的短相机演示；任意手势可抢回。当用户到背视时立即停下、显示通过项目馆藏资料审校的解释和“对照图版”快捷入口，不叠加烟花/粒子或自动朗读。无 WebGL/模型载入失败时以现有 `bronze-ding-side/back` 图和相同文案完成观察任务。
5. 用已有侧/背图版与 `LuoshengPreset` 信息，不对模型每帧截图或单独加一个近似、无法溯源的三足示意。洛笙若开关关闭，体验仍全功能；若启用，只增加对上述既有可见现象的本地说明链接，不能以动态 LLM 输出替换确定性事实。
6. 完成后给出可见的“留在观展手札”轻量动作，写入现有 `useCuratorialBookmarks` / 手札记录时必须响应点击；记录只包含已有的展项 slug、用户可选笔记等现有字段，不悄悄写入新个人遥测、不自动分享到第三方。
7. 新旧中文/英文文案、视图名称、aria 名称、焦点返回、关闭与回退状态一起审阅；沿用 `design.md` tokens、CSS `@layer views` 及暗房壳层约定。

**可能文件**：`frontend/src/views/ExhibitDetailView.vue`、`frontend/src/views/ExhibitDetailView.spec.ts`、`frontend/src/components/exhibit/ExhibitMicroTourBar.vue` 或路由级小型现有引导组件、`frontend/src/composables/useExhibitTourAndAudio.ts`（仅当共享状态真实需要）、`frontend/src/styles/routes/exhibit-detail.css`、必要的 home copy/现有 HomeView 测试与翻译资源。

**验收**：公开访客完整路径通过；侧到背可阅读且不挤占模型视窗；窄屏底部预约导航/按钮无遮挡；明确跳过后标准展项控件都可用；视图焦点和手札打开关闭可用键盘完成；主题与语言切换无空文案或旧状态泄漏。

### Track 4 — 回归、创作证据与需求/状态收尾

1. Blender：使用安装的 Blender 5.2 LTS 以 background/open 验证新 `.blend` 和路径导出脚本；校验关键帧数量、坐标有限值、输入/输出 hash、两个 GLB 顶点/面/材质/纹理/体积，以及与相同相机姿态截图并列的侧/背视审阅。工具缺少背景 render/OpenGL 时用 UI/浏览器作为视觉事实源并如实记录。
2. 前端：改动涉及文件的目标 Vitest 单测、`corepack pnpm typecheck`、`corepack pnpm test`、`corepack pnpm test:e2e:types`、`corepack pnpm build`，并按当前环境选择 `corepack pnpm test:e2e` 的真实核心流程；保留当前资源/首屏门禁阈值，不因加入交互改变既有门槛。
3. 浏览器实际路径：用隔离本地 QA 服务（不可用生产库）依次走首页 1440px 与 390px、暗房主题、WebGL 成功、慢网/低性能手动启动、禁用/失败图版回退；记录视图状态、路径完整/打断、键鼠/触控、控制台、模型请求/大小及 320px 横溢出。若环境工具不支持触控/硬件加速，列出实测覆盖和未实测设备。
4. 比较升级前/后相同主题/镜头的实拍图、两个 GLB 的下载量与到首可交互帧、Three route 加载分包与首页首屏 JS。前端新增路径数据不得把 Three 加回首页 entry；模型体积如有上涨，列出清晰细节改善、移动 load 测量与恢复建议。
5. 双语审校：把“数字重制”、“CMA 1962.281”、“侧/背视角可见形态”和“观测不代表原器断裂/损伤或证明铸造工艺”按中文英文逐项核对；保留 `design.md` 设计与动画行为约定。
6. 更新 [PROJECT_STATUS.md](../../PROJECT_STATUS.md) 与 [需求追踪表](../01-requirements-traceability.md)，将新增的升级计划/完成结果记入一个增量验收条目；不覆盖/夸大原 F-05 完成范围。真机、公网或无障碍读屏若本 Goal 未完成仍单独挂起。
7. 收尾执行 `git diff --check`、限定目标文件的 diff/状态审查，列出输出 Blender/GLB 哈希、实际跑过的门禁、未跑的验证和残留风险；停在提交前，由用户确认后再考虑 Git 写操作。

## 6. 验收矩阵

| 验收层 | 通过条件 | 证据 |
| --- | --- | --- |
| 事实 | 全部可见说明与 CMA 参考来源、项目重制边界、俯/侧/背图像相符；不推测器物实测工艺 | 来源文档审校表、溯源 URI/hash、双语文案表 |
| Blender | v5.6 master 与 v5.5 物理分离；Blender 路径至少有侧/停/背三关键帧；导出脚本在 Blender 5.2 重复执行；GLB 不含测试场景/外部丢失贴图 | Blender background 日志、JSON 校验结果、文件/hash/统计表、截图 |
| 操作连续性 | 初始不播；手动动作即时接管；暂停/取消/重播/返回三种取样均连续；模式焦点/重置正常 | 新增单测、浏览器录制、访问日志/控制台结果 |
| 可达性 | 键盘全程可完成；焦点环/名称/提示可读；reduced-motion 直接到同一状态；不要求声效或指针 | 单测/axe（如环境支持）、键盘步骤记录、reduce-motion 浏览器结果 |
| 响应式/性能 | 320/390/1440 无关键溢出/遮挡；首屏不下载/载入 GLB 和 Three chunk；启动时间/模型字节相对基线可解释；移动滑动与双指缩放正常 | Playwright screenshots、Network、bundle/build 报告、录制视频或截图 |
| 回退 | 无 WebGL、模型加载失败、路径 JSON 错误和模型失败的短文案能落到可读静态侧/背对照 | 故障注入的 Playwright 结果与截图 |
| 项目卫生 | 未改架构以外的全站主题；唯一增量来源是本计划；无原件/密钥/临时 build/log；无 Git 破坏性操作 | `git status --short`、`git diff --check`、目标 diff 审阅 |

## 7. 文件所有权与变更范围

**主修改区**：`assets/models/bronze-ding/source/`、`assets/models/bronze-ding/export/`、`frontend/public/media/models/`（若有新 GLB）、`frontend/src/components/ThreeExhibitViewer.vue`、`frontend/src/lib/` 展项交互、`frontend/src/views/ExhibitDetailView.vue`、对应 `frontend/src/styles/routes/exhibit-detail.css` 和定点测试/Playwright 场景。

**条件涉及**：更换运行中模型 URL 时才编辑 Bootstrap 初始数据/迁移 `V36`/相应后端 migration/API tests；只在需新文案或首页按钮时编辑 `HomeCuratedChapters.vue`/locale/HomeView 测试；仅当完成证据确认时更新设计/需求和状态。

**明确不做**：全站改版/后台改造；预约/商城；洛笙接真模型或改变 AI runtime；新版数据库表/API；第三方 SDK/CDN/远程 Blender 服务；把未受审视频上传；删除 v5.5/CMA 原始参考文件；模型自动开跑；强制注册/收藏/分享/遥测；公网部署、Docker 持久化签收、硬件实机认证；Git commit/push/merge。

## 8. 风险与处理

| 风险 | 处理 |
| --- | --- |
| 三足在模型几何上的实际可见度/相机方向与图版不一致 | Track 0 与 1 按现有模型和资产逐角核对。先改相机路径/展示/叙事；只有有明确模型证据时修几何，修正与第三方参考差异入来源记录。 |
| Blender 与 Three/glTF 的 Y-up、透视/FOV、camera target 不一致 | 导出器写显式 schema/坐标系/单位；建立正、侧、背金样本和取样测试；无效数据回退固定 view preset。 |
| 动画和 OrbitControls 同时写相机或手势切换位置跳变 | 唯一 camera path controller、输入前从同一帧快照相机位置/target、同步 kill tween；手势永不等 tween 完成。 |
| 新 GLB 占用或首帧延迟上升 | 默认为保留当前质量与两档分包；不首页预载；升级单独做哈希、体积、net time 和首可交互帧对比，只有可说明的质量收益才纳入。 |
| 模型动作/纹理外部依赖在换机后丢失 | 所有 Blender 纹理 packed；source 文档记 Blender 版本；导出文件独立测试且旧版始终可回退。 |
| 游戏化影响无障碍、动晕或展馆静谧气氛 | 用户主动启动、暂停/跳过/不参加仍完整；短、低加速、无摇晃镜头；reduce-motion 关闭插值；说明/静态图版语气平静。 |
| 当前工作区有 Track 0–6 大量未提交改动 | 执行过程中使用定点文件 diff，不还原或重写他人更改；最小变更完成后提供交付清单，先停在提交前。 |

## 9. 编制时限制与停止点

- 目前离线 3D 母版与主线代码已核对，Blender 5.2 LTS 可启动；应用运行/正式 API、公网和真实触控设备尚未在本次方案编制中做浏览器验收。
- 用户要求以 Goal 推进后，本方案用于 Track 0–4 的连续执行；任何新增的商业服务、线上发布、数据库结构、原始大资产替换或提交动作超出当前授权时应停下说明。
- 只有所有 Track 的完成定义达到并同步状态/追踪表后，才将 Goal 标记完成。否则保留活跃状态和清晰的剩余验收项。

## 10. 2026-12-13 本地交付及验收记录

### Track 0：基线与事实

- 在已有大量前端改动的 `codex/feat-frontend-style-upgrade-v4` 上增量实施。首页保留“一鼎之间”三处 `?focus=ear|motif|feet` 看点链接；原桌面高性能路径可直接初始化，移动/受限设备先显示海报。既有三步微导览与洛笙不是本体验的运行条件。
- [CMA 1962.281 参考与许可](../../assets/models/bronze-ding/source/third-party/cleveland-1962.281/SOURCE.md) 的原 GLB：12,911,616 B，3 网格，142,534 个位置，250,000 个三角面。第三足在本模型侧视被遮挡，不归因于缺损、接缝或技术史。对照 [侧视图版](../../frontend/public/media/exhibits/views/bronze-ding-side.webp) 与 [背视图版](../../frontend/public/media/exhibits/views/bronze-ding-back.webp)，仅解释视角；图版与实时光照不等同。
- 同机迭代基线为本地 `artifacts/sitewide-quality/bronze-ding-discovery-run-20261213-final2/`：1440×900 深色中文约 2355.5 ms，390×844 浅色英文约 1869.5 ms（从文档时间原点计；已含初版体验）。390 英文展签底边约 y=302，挡住鼎耳；终版缩到约 y=225，鼎耳从约 y=274 开始完整可见。320 全页截图中固定导航与跳转链接不用于判断遮挡，改用实际视口与焦点断言。
- 无首次改动前、相同浏览器缓存与机位的实测计时或完整录像，不能由历史数值推导相机功能的耗时增减。资源对照采用两个版本相同的 GLB 和上次前端升级记录的首屏预算。

### Track 1：Blender 5.2.0 LTS

从 [v5.5](../../assets/models/bronze-ding/source/heluo-bronze-ding-v5.5.blend) 派生 [v5.6](../../assets/models/bronze-ding/source/heluo-bronze-ding-v5.6.blend)。[创建脚本](../../assets/models/bronze-ding/source/create_heluo_bronze_ding_v5_6.py) 分组、调整补光及轮廓光，保留 3 网格、142,534 顶点、250,000 面及 4 张 2K 内嵌图片。隔离副本重建并渲染 [侧面](../../assets/models/bronze-ding/preview/heluo-bronze-ding-v5.6-side.png)、[过渡](../../assets/models/bronze-ding/preview/heluo-bronze-ding-v5.6-reveal.png)、[背面](../../assets/models/bronze-ding/preview/heluo-bronze-ding-v5.6-back.png)。未发现必须改网格的依据，不生成同内容 v5.6 GLB。网页继续使用原有实时光照，不把 Blender 灯具打包给游客。

[导出脚本](../../assets/models/bronze-ding/source/export_heluo_ding_observation_path.py) 读取命名 Rig、Action、时间标记，按 Blender Z-up → glTF/Three Y-up 转换，归一化器身最大尺寸 3.35、底偏移 0.51。正面 +Z，侧面 −X，过渡 −X/−Z，背面 −Z。目标 (0,1.75,0)，FOV 37°，24 fps，帧 1/73/145 对应 0/3/6 秒。后台重开母版另导一份并与 [网页 JSON](../../frontend/src/lib/exhibit-data/heluoDingObservationPath.json) 验证完全一致（994 B）；同内容不重写，不同内容不覆盖。[复现、相机坐标与回退](../../assets/models/bronze-ding/source/heluo-bronze-ding-v5.6-SOURCE.md)。

| 文件 | SHA-256 |
| --- | --- |
| CMA 原始下载 | af0d55ea617c38a62595bb5dbe6c48c56fe76103037c1b5d2ffdfb37e674f8db |
| v5.5 母版 | 808580e139d7396108a6360e2f2479a50d2a8caddbdd0d79a28dd00dcbef320f |
| v5.6 母版 | df0828a8d0d1031510bb4ec480afcd28d3d3d7d88cf1b7dd281537c37e3e4be8 |
| v5.6 侧视 PNG | c1670f47a056ba66d37bc7df566832efcc28ffbb3f7bd7dbde1bbbaf3cbc2348 |
| v5.6 过渡 PNG | 87d406c89e73180ac503547b26ae51dad39c06280d846fb97887b77521482fb8 |
| v5.6 背视 PNG | edf66dda33ed9b1ad4a5587dd11980e26c129eb585d25e2c7d73b9de66db3d39 |
| 相机路径 | d7a48a06881dce21e97b03c82e480115ec75fa8ff59b485c99846a90938f3bd5 |
| 桌面 GLB | 1d59ddd7b40a27737180869d25e5da51d3b530a32de91c251a29d064808b7299 |
| 移动 GLB | 1ee1598adf5f719b70dc3889a9d057e693702f9426bc18aaa4e270a80c92ab29 |

GLB 直接检查 POSITION / indices：桌面 3 网格、86,216 个位置、136,214 三角面；移动 1 网格、54,655 个位置、74,916 三角面。均有法线、1 材质、3 内嵌图片，无外部 URI、相机和灯光。导出目录和前端公开副本两两同散列，浏览器均实载。故不变更 Flyway、API 或表结构。
