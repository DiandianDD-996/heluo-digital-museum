# 需求追踪表

> 本文件只维护当前需求与验收状态总览（硬上限 150 行）。完整历史验收流水账已归档至 [docs/archive/traceability-2026.md](docs/archive/traceability-2026.md)。

## 1. 功能需求（第一版核心）

F-05/A-02/N-03/N-06 增量：[青铜鼎观察体验与验收记录](plans/2026-12-13-bronze-ding-discovery-experience.md) 本地通过。v5.6 母版与 3 个关键机位复验、v5.5 双档 GLB 不变；首页看点手动启动、侧背观察与打断、双语图版、主动保存及 WebGL 恢复通过 4 项隔离浏览器专项。前端 485 项单测、类型与生产构建通过。原 F-05 范围不变，N-03 真机、读屏和正式入口不关闭。

F-05 可选扩展：[本地洛笙启用记录](plans/2026-11-26-enable-local-luosheng.md)已在 8088 验收签核馆藏资料问答；外部模型保持关闭，不代表模型接入或线上启用。

F-05 / 洛笙可选扩展：[点云三步微导览与向导同屏](showcase/SOURCES.md#点云与洛笙亮点)已验证三个停靠点、馆藏资料直出及展开证据卡；非外部模型或公网验收。

2026-11-25 展示证据：[本地 Docker 与仓库首页实拍](plans/2026-11-25-docker-readme-refresh.md)覆盖馆藏、双语双主题、预约日历、商城、3D 与只读后台；不替代业务闭环、移动真机或公网验收，不变更下表状态。

F-03/F-04/F-05 关联回归：[迁移保留人工编辑、图版语言降级与材质验证](plans/2026-11-23-review-repairs.md)。本次不改变原需求状态。

| ID | 优先级 | 需求与范围 | 状态 |
| --- | --- | --- | --- |
| F-01 | P0 | 游客分页浏览已发布文物与文章，支持分类筛选 | 已完成 |
| F-02 | P0 | 游客按关键词搜索文物与文章 | 已完成 |
| F-03 | P0 | 游客查看文物与文章详情 | 已完成 |
| F-04 | P0 | 管理员内容 CRUD、发布/撤回、软删除/恢复（ADR-003） | 已完成 |
| F-05 | P1 | 游客进入数字展厅查看已发布展项（`EXHIBIT 01` 青铜鼎 3D/点云/空间标尺/手势打断微导览 + `EXHIBIT 02` 图纹石板 WebGL 斜射光/放大镜/墨拓及无 WebGL 降级） | 已完成 |
| F-06 | P0 | 登录用户提交并查看预约，支持公开时段查询与状态通知 | 隔离环境正常预约及幂等回归通过，V31 专项验证文案迁移不改时段和预约；2026-11-26 后台页访问自动拉起应用后，外层/内层 ready 均为 200/UP，未来 7 天公开预约 GET 均为 200 且 `data: []`。聚合 SQL 已在隔离 [H2](testing/appointment-availability-diagnostics-h2.sql) 和 [MySQL](testing/appointment-availability-diagnostics.sql) 验证；隔离 H2 后台手动开放到匿名移动端选中连续两次通过。线上实际 H2 聚合、管理员排班和访客预约闭环仍待验，M01 未关闭 |
| F-07 | P0 | 管理员管理预约状态并可追溯 | 已完成 |
| F-08 | P0 | 用户注册、登录、退出、找回密码与个人中心 | 已完成 |
| F-09 | P0 | 商城浏览、购物车维护、库存/价格校验与下单 | 已完成；溯源抽屉的键盘滚动、焦点循环和关闭回焦复验通过，新候选隔离浏览器业务回归通过 |
| F-10 | P0 | 模拟支付、30 分钟超时取消、幂等防重与订单查看 | 已完成 |
| F-11 | P1 | 管理员维护商品上下架、库存与订单状态 | 已完成 |
| F-12 | P1 | 前台核心界面中英文切换 | 已完成 |
| F-13 | P1 | 后台基础运营统计仪表盘与管理工作台 2.0（阶段 1：5 分组 12 独立路由、网站 PV/UV 采集、`7/30/90` 天多维图表看板及 Apple Design 视觉重构、分类与洛笙治理专页；阶段 2：自然月排班日历、90 天批量排班/开关、前厅扫码快核与防注入 BOM CSV 导出；阶段 3：`Ctrl+K` 全局快捷指令栏与 3D 展项/文创商品（快捷补货+双语溯源）/商城订单（明细时间轴抽屉+BOM CSV 导出）/审计日志/观众账号 5 大独立专页及全服务端检索，后端 `116/116`、前端 `86/86（464/464）`、首屏 JS `77,146 / 81,638 B`） | 阶段 1–3 已完成 |
| F-14 | P1 | 前后台浅/深双主题切换与持久化（2026-12-20 调整为全站默认深色启动、保留手动切浅色持久化，[计划与 PocketBay #329 上线记录](plans/2026-12-20-default-dark-theme-and-pocketbay-deploy.md)，前端 `104/104 (533/533)`、首屏 JS `80,625 B`、`heluo` `release 18203` 实测通过） | 已完成 |

## 2. 自创数字资产与非功能需求

| ID | 优先级 | 需求 | 状态 |
| --- | --- | --- | --- |
| A-01 | P0 | 前台与商城核心图片自主创作与溯源 | 已完成 |
| A-02 | P1 | 3D 展厅模型（河洛青铜鼎）重建、导出与来源许可记录 | 已完成 |
| N-01 | P0 | 认证与授权（后端校验 `ADMIN`、个人数据隔离、401/403） | 已完成 |
| N-02 | P0 | 输入校验与数据安全（无明文密码/堆栈/密钥泄露） | 已完成 |
| N-03 | P1 | 响应式与易用性（桌面/移动无关键溢出、44px 控件、无障碍、WCAG AA 古铜色对比度校准） | 应用内候选定点修复；WebGL 降级和恢复、320px 石板触点与首页返回滚动通过；补齐两处 36px 入口，39 个触屏状态抽样复扫通过。英文品牌、底栏与章节的 200% 根字号压力在 Chromium 与 Windows WebKit 通过；暗房的应用内返回/前进、焦点循环与背景滚动锁在 Chromium 通过。移动首页不再请求桌面光标、共享图标及入场纹样；本地 Lighthouse 两组三次 LCP 中位 2.490 / 2.485s、六次 CLS 均 0、TBT 中位 40.5 / 45ms，达到应用内门槛。站内刷新、分享、历史往返在 Vite 与本地 Spring 打包入口各 3/3。PocketBay 浮层/外层路由（M03/M08）、正式入口性能、真机和读屏未验，不关闭 |
| N-04 | P1 | 公开读压测达标（10 并发 P95 ≤ 500ms） | 已完成 |
| N-05 | P1 | Docker Compose 部署、Flyway 迁移、备份与隔离恢复 | 已完成（公网正式化另行立项） |
| N-06 | P1 | 类型检查、前后端自动测试（前端 80 文件 / 447 用例、后端 106 用例、浏览器 E2E 18/18）、`impeccable detect` 0 违规、构建与文档可维护性（含首屏 JS `73,017 / 81,638 B`、CSS `14,393 / 80,000 B`、`woff2=0`、R4 AAC 音乐门禁 `5,001,307 / 6,000,000 B` 及 [ADR-011](decisions/ADR-011-music-r4-eastern-accents-and-aac-delivery.md)） | 已完成 |

N-03 最新候选补验：[登录图片对比度、声景披露、44 状态 axe 及三次冷启动](plans/2026-11-25-production-mobile-audit-and-remediation.md#820-阶段-d图片对比度与声景展开语义)，[溯源键盘焦点和滚动](plans/2026-11-25-production-mobile-audit-and-remediation.md#819-阶段-d文创溯源抽屉键盘复验)。本地 LCP 中位 2.490s、TBT 中位 58ms、CLS 三次均 0；不替代真机、正式入口或读屏门禁。

2026-11-26 后台页访问后复核：[§8.44](plans/2026-11-25-production-mobile-audit-and-remediation.md#844-后台页拉起后的公网预约复核)。外层与内层 ready 均为 `200/UP`，两入口未来 7 天时段均为 `200 / data: []`；后台重定向到管理员登录。未点显式唤醒、未登录或创建排班；实际 H2 聚合与 M01 闭环仍待验。

2026-11-26 公开入口冷启动及只读状态复查：[M01、M03/M08 与正式入口未关闭](plans/2026-11-25-production-mobile-audit-and-remediation.md#821-公开入口冷启动及外层路由诊断)。稍早 HEAD 曾为 `204 / sleeping`；后续 GET 为首页 `200`、ready `200/UP`，但匿名预约 7/30/365 天查询均 `200 / data: []`，见[§8.23](plans/2026-11-25-production-mobile-audit-and-remediation.md#823-公网就绪与预约可用性复核)。未触发显式唤醒、登录、生产写入或发布；预约数据根因与外层路由仍待验证。

N-03 手势取消增量：[隔离图纹石板罗盘专项](plans/2026-11-25-production-mobile-audit-and-remediation.md#822-手势取消后的合成触控恢复专项)合成 pointercancel 后无残留拖动，下一次手势可用（1/1）；不替代实体设备触摸验收。

N-03 / M08 公网复查：[外层路径、查询、锚点未同步，刷新丢位置](plans/2026-11-25-production-mobile-audit-and-remediation.md#824-m08在正式入口复现外层地址与刷新丢失)；[青铜鼎详情分享落回首页，商城登录路由的单次后退与前进正常](plans/2026-11-25-production-mobile-audit-and-remediation.md#827-m08器物详情分享与浏览器历史往返)。线上入口构建与本地候选不同；宿主支持能力、其他历史往返、实际登录回跳与真机仍待验，不关闭。

N-03 / M08 外层直达：[完整外层器物和分类锚点地址可直达、刷新；站内跳转后地址仍旧](plans/2026-11-25-production-mobile-audit-and-remediation.md#829-m08完整外层深链接可直达站内跳转仍不更新)。仅证明外层到内层传递，不代表内层能同步外层。

N-03 / M03 公网复查：[反馈收起按钮 18×18px，外层覆盖高清暗房图片](plans/2026-11-25-production-mobile-audit-and-remediation.md#825-m03正式入口反馈热区与高清暗房命中)。宿主热区不计入应用内测试的通过项，平台配置能力、表单、购物袋及真机未验，不关闭。

N-03 / M04 公网冷缓存基线：[三次均复现应用页脚 CLS 0.874848](plans/2026-11-25-production-mobile-audit-and-remediation.md#826-m04当前线上版本三次独立冷缓存基线)。外层 LCP 中位 2.738s，实际测到宿主启动标识，不能代表馆首页封面；当前线上版本与本地候选不同，候选正式入口和真机门禁不关闭。

F-06 / F-09 / N-03 [生产 Dockerfile 隔离候选](plans/2026-11-25-production-mobile-audit-and-remediation.md#831-根目录-dockerfile-候选镜像验收)：ready、公开夹具可约、缓存/Range/深链接通过；移动、业务、触控取消、双语、权限/统计、订单并发和预约展示共 54 个不同用例有通过记录，其中 3 个是更新过期断言后单独复验。未发布，公网预约、宿主及真机状态不变。

F-06 [移动预约余量竞争](plans/2026-11-25-production-mobile-audit-and-remediation.md#832-m01移动预约余量竞争与改选)：隔离环境真实 API 返回 409，拒绝预约且保留表单，改选后只创建一条记录；连同续填确认及幂等恢复 3/3。生产预约根因仍待授权聚合。

N-03 / M03 [登录表单与访客空袋命中](plans/2026-11-25-production-mobile-audit-and-remediation.md#833-m03正式入口购物袋与登录表单命中)：现网 390×844 登录页滚动后，展开和折叠反馈都拦截用户名框右缘；中心可用。访客空袋的关闭与登录入口采样未被拦截。登录态、预约表单、真机和宿主修复仍未验，不关闭。

N-03 / M02 [洛笙多行草稿和合成输入法组合键](plans/2026-11-25-production-mobile-audit-and-remediation.md#834-m02合成中文输入法按键与多行草稿)：旧候选组合态 Escape 误关已复现，定点修复后短屏专项 2/2；Enter 不发送，Escape 不误关，横竖切换后草稿与热区保持。真实系统输入法和软键盘未验，不作为正式入口通过。

F-06 / F-09 / N-03 [最新同镜像回归](plans/2026-11-25-production-mobile-audit-and-remediation.md#835-同一-docker-候选的全量回归与冷启动)：`index-C55jEvYj.js` 的隔离浏览器/API 同次 **56/56**，包含移动预约余量竞争、模拟支付与洛笙组合键。三次馆首页封面 LCP 中位 **2.469s**、TBT 中位 **37ms**、CLS **0/0/0**，达到本地门槛；公网预约、宿主、正式入口性能与真机结论不变。

F-09 / N-03 [移动购物袋登录续加与拖动](plans/2026-11-25-production-mobile-audit-and-remediation.md#836-移动购物袋登录续加与触屏拖动)：同镜像 390×844 Chromium 实际登录恢复指定商品，只有一次加入请求和 1 件产品；触屏上拖展开、下拖关闭，重开和刷新不丢件、不重复加购。业务套件 **9/9**，宿主浮层、外层地址和真机未关闭。

N-03 / M09 [共享底部抽屉](plans/2026-11-25-production-mobile-audit-and-remediation.md#837-m09共享底部抽屉的背景焦点与滚动)：旧镜像复现背景可聚焦，最终原生模态阻止背景焦点，保留购物袋拖动、回焦、路由返回及滚动恢复。最终候选 Chromium/API 同次 **58/58**，另有 Windows WebKit 样本；同镜像首页封面 LCP 中位 **2.489s**、TBT **51ms**、CLS 三次 0。公网四项与真机保持开放。

F-06 / M01 [公网休眠态复查](plans/2026-11-25-production-mobile-audit-and-remediation.md#838-m01公网休眠响应不能替代就绪态诊断)：匿名 GET 复查的 ready、指南和 7/30/365 天预约查询均为 204，ready 标记 sleeping；本次没有应用数据，不替代先前 200/UP 时公开列表为空的证据。生产聚合和验收仍开放。

N-03 / M09 [最终原生抽屉的展开态无障碍](plans/2026-11-25-production-mobile-audit-and-remediation.md#839-阶段-d最终原生抽屉的展开态无障碍检查)：同镜像购物袋、预约、展项抽屉共 12 个中英双主题展开状态未发现所选 axe A/AA 规则违规，访客购物袋说明的人工像素复核过 4.5:1；6 个浏览器强制颜色状态确认焦点、触控关闭热区与回焦。未替代系统级高对比度、真机、读屏及公网宿主复验。

F-06 / N-03 [电子票根焦点交接](plans/2026-11-25-production-mobile-audit-and-remediation.md#840-阶段-d预约成功后电子票根的焦点交接)：隔离环境真实登录→预约→票根→个人记录，初始焦点、背景隔离、焦点循环、Escape/遮罩关闭、回焦和滚动恢复通过。最终同镜像 Chromium/API **58/58**、Windows WebKit 专项 **1/1**；本地冷启动 LCP 中位 **2.472s**、TBT **40.5ms**、CLS 三次 0。未发布、未关闭公网预约、宿主、真机、微信和读屏门禁。

N-03 / N-06 [本地源码交付包复建](plans/2026-11-25-production-mobile-audit-and-remediation.md#841-发布准备可校验的本地源码包)：ZIP **446** 文件，独立解包构建与候选 JAR **698/698** 内容条目匹配；重建镜像通过 ready、入口指纹、洛笙开关、三段隔离预约查询及 Chromium 专项 **2/2**。未上传、未部署，PocketBay 远端产物、正式入口风险及 F-06 的生产根因未验证。

N-03 / N-06 [PocketBay 默认构建参数复核](plans/2026-11-25-production-mobile-audit-and-remediation.md#842-发布准备缺省构建参数与洛笙运行时开关)：本地三实例、三条路由确认洛笙运行开关行为；只开入口时签核卡为 0，配置容器内证据路径后中英各 9，移动输入 **2/2**。该入口不同于主候选，独立门禁如下，远端未验。

N-03 / N-06 [移动端首页无边框全出血与降噪精修](plans/2026-11-26-mobile-home-curatorial-refinement.md)：无痕重制 `483×941` 竖屏主视觉并缩小青铜鼎占比、精简移动端首屏与下屏文案（桌面 `> 760px` 不变）；`vue-tsc`、Vitest `81/81（449/449）`、`test:e2e:types`、构建双预算、`impeccable detect` `[]`、本地预览 `mobile-remediation.e2e.ts` 首页/壳层 `9/9` 及 `320/375/390/1440` 实机演示通过；待发布 PocketBay 后复验真机。

N-03 / N-06 [默认构建产物独立门禁](plans/2026-11-25-production-mobile-audit-and-remediation.md#843-发布准备默认构建产物的独立回归门禁)：同一默认构建镜像通过 Chromium/API **58/58**、Windows WebKit 票根 **1/1**，本地冷启动 LCP 中位 **2.472s**、TBT **35ms**、三次 CLS **0**。未发布，公网 M01/M03/M04/M08 和实体设备待验；不能用本地数据关闭。

## 3. 可选扩展：洛笙 AI 向导 v2（ADR-010）

> 唯一活文档：[docs/luosheng/README.md](luosheng/README.md)；架构决策：[ADR-010](decisions/ADR-010-luosheng-v2-museum-agent.md)；改造方案：[2026-11-23-luosheng-v2-architecture.md](plans/2026-11-23-luosheng-v2-architecture.md)；真模型评测报告：[v2-eval.md](luosheng/eval/v2-eval.md)。

| ID | 需求范围 | 当前状态 | 验收结果 |
| --- | --- | --- | --- |
| LS-01～LS-04 | 全馆实时知识（6 藏品 + 4 专题 + 3D + 文创 + 14 天预约）、3 只读工具、双语签核证据与引用边界 | **已完成** | [同镜像真模型双路径](luosheng/eval/v2.2-eval.md)：非红队 `60/60`、红队 `12/12`、动作 `72/72`；回环测试核对英文签核卡 |
| LS-05～LS-06 | 中英双语、SSE 真流式 + JSON 兜底、多轮历史、3D 展柜动作与静态图版降级 | **已完成** | JSON/SSE 各 `36/36`，回环用例验证 `delta` 句级清洗/红线中止；前端不变、类型/单测/构建通过 |
| LS-07～LS-08 | 并发/日额度、代理信任与隔离幂等、文件暂停与管理员治理、关闭态严格隔离 | **已完成（隔离验收）** | 后端覆盖降级/限流/暂停/异参冲突及模式变更重放；两拓扑关闭态 API `404`、MySQL 后台治理/权限冒烟通过；公网反代 SSE 待发布验收 |

## 4. 后端 Gate 0–2 增量验收（2026-11-24）

| 关联需求 | 增量与证据 |
| --- | --- |
| F-08、N-01/N-02/N-05 | 回环 Mailpit、可信代理链、密码重置双层限频与统一受理；独立 Compose 实测默认无 Mailpit，`dev-mail` 仅绑定回环；现网未变更。 |
| F-01～F-05、F-09/F-11/F-12 | V28 双语与文创溯源、四类加权搜索、动态 SEO；H2 全量及 MySQL 8.4 专项通过，两拓扑验证已发布详情与未知条目 404。 |
| F-06/F-07/F-13 | V29 凭证核销、一次性扣状态、审计、运营仪表盘；MySQL Compose 实际核销后当日计数增加，重复核销 409。旧完成路由保持原语义。 |

详细验证、选择器复验和未验证项见[后端实施计划](plans/2026-11-24-backend-security-and-platform-upgrade.md)。

## 5. 前端审美跃迁与多模态策展体验 3.0 增量验收（2026-11-25）

> [严格移动端审查与修复方案](plans/2026-11-25-production-mobile-audit-and-remediation.md) 保留 54 个基础状态、12 次历史 axe 和两次公开入口 Lighthouse；第 8 节另列应用内候选与本地隔离浏览器证据。F-06、N-03 的公网结论未改变。下表为历史记录，不能替代本次公开入口、洛笙真实回复或实体手机验收。

| 关联需求 | 增量与证据 |
| --- | --- |
| F-01～F-03、F-05、F-12、F-14、A-01、N-03 | Heluo Editorial 3.0 色彩重调（冷夜玄青 + 清透宣白 + 后台 Archivist Neutral）、低开销动态环境背景、去 AI 味首页 Hero 与 3 件文创微距主副图、6 馆藏 2.4px 羽化去底暗房无痕融合、3D 铜绿×错金点云与落尘光池、矿物色谱铭牌、跨路由 View Transitions + 2.5× 放大镜 + 68ch 图录排印、`contentLocale.ts` 英文清零（详情 `cjk=[]`）。 |
| F-04、F-06、F-08～F-11、F-13、N-06 | 预约宣纸活字副券与朱砂钤印/周一闭馆、文创模拟收藏出库笺、个人手账画册轨、404 待考残简、Linear 级后台满宽表格 + 宽幅滑出抽屉与 68ch 实时预览；前端 `80/80`（`447` 用例）、E2E `18/18`、`impeccable detect` 0 违规、首屏 JS `73,021 / 81,638 B`。详见证据 [2026-11-25 升级计划](plans/2026-11-25-curatorial-masterpiece-v3-upgrade.md)。 |
| F-08、F-09、F-12、F-13、N-01 | 全站切换馆舍实景图 `login-pavilion-{light|dark}-v3` 与透明去底青铜鼎封面；前后端打通未来 365 天全年开放预约日历；洛笙 AI 向导抽屉升级快捷意图与多轮体验；后端 `106/106`、`vitest` `80/80`（`448`）。 |

## 6. 生产级加固、性能与体系收敛增量验收（2026-11-28）

> 执行依据：[v2 完整执行方案](plans/2026-11-28-production-hardening-and-architecture-goal.md)。F-06 公网预约（M01）与 N-03 宿主/真机/盲测仅能外部签核，本表保持挂起不虚标关闭。

| 关联需求 | 增量与证据 |
| --- | --- |
| F-13、N-01、N-02、N-05、N-06 | **Track 1（P0 安全、UV 口径、MySQL 时区实测、审计与 CSP）已通过**：匿名埋点防篡改与热门榜 JOIN 权威表并修复 `ONLY_FULL_GROUP_BY`、周期 UV 口径修正、Compose/JDBC/Java `Clock` 时区统一消除 `+28,800s` 漂移、登录/注册限流 `429`、`JwtService` TTL 生效、禁用用户吊销旧会话、修正异常误映射与邮件失败退避审计、`AdminContentController` 14 项及商品审计、Nginx+Spring 安全头与外链 `boot-theme-*.js` 零内联严格 CSP 实测零违例。后端 `124/124`、前端 `87/87（466/466）`、首屏 JS `77,774 / 81,638 B`、隔离 MySQL 全量 E2E **57/57 通过**（2 skip）。 |
| F-07、F-09、F-10、F-13、N-04、N-06 | **Track 2（P0/P1 性能治理、排班预警与表清理）已通过**：`V33` 预约核验码持久化与唯一索引直查（解耦密钥轮换）、订单分页 3 SQL 批查与认证单 SQL、固定 `product_id ASC` 单行逐锁消除交叉下单死锁与 `OrderExpiryJob` 分批释库存及 `EXPIRE` 审计、`rolling-slots-enabled=false` + 未来 30 天未放号预警 + `MuseumHousekeepingScheduler` 分批清理旧明细且永久保留汇总。后端 `128/128`、前端 `87/87（467/467）`、首屏 JS `77,752 / 81,638 B`、真实 MySQL 8.4 含 V33 全量 E2E **57/57 通过**（2 skip）。 |
| F-04、F-05、F-11、F-13、N-01、N-02、N-06 | **Track 3（P1 微导览聚焦、媒体上传、四角色 RBAC 与后台 E2E）已通过**：3D 微导览 `.is-tour-active` 聚焦模式修复 `Ø 200 mm` 与声景尺遮挡并保底非导览态 `>= 16px` 净距；落地 [ADR-013](decisions/ADR-013-media-upload-and-persistent-storage.md) WebP/PNG/JPG 与 GLB 魔数检验落盘 `/uploads/**`（含 `nosniff` 与审计）；落地 [ADR-014](decisions/ADR-014-fine-grained-staff-rbac.md) 与 `V34` 四角色岗位矩阵、多管理员生命期、改权/禁用吊销会话及防最后 `ADMIN` 自锁；[admin-workspace-v2.e2e.ts](../frontend/e2e/admin-workspace-v2.e2e.ts) 接入 CI 并修复跨月日历测试。后端 `131/131`、前端 `89/89（472/472）`、首屏 JS `78,497 / 81,638 B`、CSS `15,348 / 80,000 B`、真实 MySQL 8.4 含 V34 全量 E2E **60/60 通过**（2 skip）。 |
| N-01、N-02、N-05、N-06 | **Track 5.1（独立生产编排加固与轻量可观测性）已通过**：[compose.yaml](../deploy/compose.yaml) 与 [backend/Dockerfile](../backend/Dockerfile) 补齐重启策略、`/actuator/health` 与 `/healthz` 健康检查、`/var/uploads` 非 root 权属、CPU/内存限额与 `TZ`；新增 [Caddyfile.example](../deploy/Caddyfile.example)；接入 `micrometer-registry-prometheus`（仅内网无代理直采或 `ADMIN` 可访问，Nginx/Caddy 全阻断 `/actuator/`）及默认关闭且受 `ADMIN` 保护的 `springdoc-openapi:2.8.8`（`v3`/`swagger-ui`/`uploads` 已从 SPA 公开放行正则剔除）。终局门禁：后端 `134/134`、`compose config` `0` 错、前端 `89/89（472/472）`、首屏 JS `78,497 / 81,638 B`、隔离 MySQL 全量 E2E **60/60 通过**（2 skip）。T5.2 外部/人工签核项保持挂起（不关闭 `F-06` 与 `N-03`）。 |
| F-06、F-13、N-06 | **Track 4（P2 去 JPA、清重依赖与大文件拆分）已通过**：后端去除零使用 JPA 改用 `spring-boot-starter-jdbc`（[OrderController.java](../backend/src/main/java/com/heluo/museum/store/OrderController.java) 配置 `noRollbackFor = PaymentExpiredException.class`），抽离 [CsvExportSupport.java](../backend/src/main/java/com/heluo/museum/common/web/CsvExportSupport.java) 与三大后台 Service，JAR 由 `74,703,908 B` 降至 **`45,733,628 B`**（**-38.8%**），冷启动实测 `11.218s`；前端清零 `element-plus`/`@element-plus/icons-vue`/`motion-v`，落地 [MuseumIcon.vue](../frontend/src/components/MuseumIcon.vue)、[AdminSelect.vue](../frontend/src/components/AdminSelect.vue) 与原生拖拽 [BottomSheet.vue](../frontend/src/components/BottomSheet.vue)；[07-admin.css](../frontend/src/styles/07-admin.css) 拆为 `styles/admin/*.css` 6 模块（零 `#hex`/零 `!important`/零 `--el-`），[AppointmentView.vue](../frontend/src/views/AppointmentView.vue)（`2,846→870`）、[ExhibitDetailView.vue](../frontend/src/views/ExhibitDetailView.vue)（`2,609→899`）、[HomeView.vue](../frontend/src/views/HomeView.vue)（`1,973→387`）、[LuoshengSiteGuide.vue](../frontend/src/components/LuoshengSiteGuide.vue)（`1,926→263`）完成拆解，[AdminOperationsView.vue](../frontend/src/views/AdminOperationsView.vue)（`754→390`）新增按权限过滤的后台 2.0 工作台直达条。终局门禁：后端 `136/136`、前端 `90/90（474/474）`、首屏 JS **`78,245 / 81,638 B`**、全量 JS **`757,341 B`**（**-10.1%**）、CSS **`15,483 / 80,000 B`**（全量 `77,928 B`）、隔离 MySQL 8.4 全量 E2E **60/60 通过**（2 skip）。 |
| F-07、F-13、N-05、N-06 | **提交前审查阻塞修复（2 P1 + 1 P2，2026-11-29）已验收**：全库 `LIKE` 检索统一采用 [CsvExportSupport.escapeLike](../backend/src/main/java/com/heluo/museum/common/web/CsvExportSupport.java) + `escape '!'`；Flyway [V35](../backend/src/main/resources/db/migration/V35__add_appointment_verification_code_conflict.sql) 与 [AppointmentVerificationBackfill.java](../backend/src/main/java/com/heluo/museum/appointment/AppointmentVerificationBackfill.java) 对碰撞码双标冲突并审计留痕，[AdminAppointmentService.java](../backend/src/main/java/com/heluo/museum/appointment/AdminAppointmentService.java) 歧义按码核销返 `409` 防误核并由 [AdminAppointmentsView.vue](../frontend/src/views/AdminAppointmentsView.vue) 区分按单 ID 核销与直核；[compose.yaml](../deploy/compose.yaml) 固定 `MUSEUM_UPLOAD_DIR: /var/uploads` 对齐 `museum-uploads`。修复后实测：后端 `139/139`、前端 `90/90（474/474）`、首屏 JS `78,228 / 81,638 B`、`compose config` `0` 错、隔离真实 MySQL 8.4 全量 E2E **60 passed, 2 skipped**（含姓名/`%`/`_` 搜索）及真实 MySQL 同码双票碰撞 `409` 拦截与 `AP` 精确核销 `200` 实测通过（容器实机重建持久化待运行 Docker 引擎签收；不关闭 `F-06`/`N-03`）。 |

## 7. 前端样式深度升级与体验精修（Track 0–6，2026-12-06～12-07）

> 执行依据：[前端样式升级执行方案](plans/2026-12-06-frontend-style-upgrade-goal.md)。本增量仅收敛本地应用与隔离 QA 体验，不改变上表 `F-06`（M01）与 `N-03`（宿主/真机/盲测）的外部挂起结论。

| 关联需求 | 增量与证据 |
| --- | --- |
| F-01～F-05、F-07～F-14、N-06 | **Track 0–6 全链路闭环通过**：完成 `heluo-display-semibold-subset.woff2` 扩字子集（`639` 字形 / `114,304 B`，缺字清零）、全站 `<12px` 与未定义 CSS 变量清零、`4` 份路由 CSS 纳入 `@layer views` 与 `AdminShell.css` 按需拆包、后台看板方向 B+D3 与表头对齐及去空洞 `^ 新增`、暗房 3D 顶底栏黑曜接管（D2）与移动端海报适配、首页三脉 `1.35fr : 1fr : 1fr` 与 `gsap.matchMedia()` 叙事、探索页无实框陈列与 `320px` 类目全显、`design.md` 同步更新并归档 `design-qa-2026-08-15-tactile-ui.md`（D1）；经 `oil-ui` 视觉初审、真实浏览器 UX 走查与二轮无源码复核确认 **`0 P0 / 0 P1`** 准予发布（同步统一 `StatusBadge` 为 `待确认` 并修复跨零点单测）。终版验证：`vue-tsc` 0 错、`vitest` **91/91（479/479）**、`test:e2e:types` 0 错、构建首屏 JS **`78,881 / 81,638 B`**、CSS **`16,163 / 80,000 B`**（全量 JS `759,411 B`、CSS `82,628 B`）、R4 `5,001,307 / 6,000,000 B`、纯净库 `57/57` 全站实拍及 18 组拼图 `issues=[] lint=[]`、独享隔离 MySQL 8.4 全量 E2E **60 passed, 2 skipped (1.9m)**。 |

## 8. 全量视听跃升增量验收（P0+P1+P2，2026-12-20）

> 执行依据：[视听跃升方案](plans/2026-12-19-audiovisual-upgrade-goal.md)与 [ADR-015](decisions/ADR-015-audiovisual-spatial-narration-and-r5.md)。零后端改动；正式签核上线 R5 宽声场配乐（R4 封存备份分支）；不关闭 `F-06`（M01）与 `N-03`（真机/读屏/公网宿主）。

| 关联需求 | 增量与证据 |
| --- | --- |
| F-03、F-05、F-12、F-14、A-02、N-06 | **P0+P1+P2 全量闭环与独立复审 `PASS`（0 P0 / 0 P1）**：3D 升级 `AgXToneMapping` + 程序化暗房穹顶 PMREM + 玄武岩底座/三足 Contact AO + 反照率与曲率 22K 错金点云 + Blender v5.6 8 张高清对照图版；石板落地离线法线/AO 图与声学反馈；音频上线 **R5 宽声场配乐（`4,984,489 / 6,000,000 B`，`monoCorrelation 0.75–0.78`，折叠损耗 `<= 0.773 dB`）** + VSCO 2 CE/VCSL CC0 真采样 Foley + 实时 3 厅 IR + `-40 LUFS` 独立底噪（窄带峰 `<= 1.55 dB`）+ 16 轨双语 `caption-only` 策展字幕（支持热替换 `.m4a`）+ 合法手势开馆锚点；正式开放 3 档打光、低频微呼吸、桌面海报微循环与首页丁达尔光束、24 等分黄铜微距镜与长文 Scrollytelling。终态实测：`vue-tsc` 0 错、`vitest` **104/104（532/532）**、`test:e2e:types` 0 错、首屏 JS **`80,621 / 81,638 B`**、CSS `16,159 / 80,000 B`、WOFF2 `114,304 B`、R5 立体声门禁与 `audiovisual-assets-budget.mjs` 7 大项全绿、隔离 MySQL E2E **46 passed, 2 skipped** + R5 专项 **6/6 passed**；3 轮实拍与独立复审通过（真人实耳、手机真机、读屏、容器重建与公网保持挂起）。 |
| F-05、A-02、N-02、N-05、N-06 | **河洛青铜鼎 `v6.0` 几何精度与金属光泽 10 轮自迭代（2026-12-20，待提交）**：按[10 轮计划](plans/2026-12-20-bronze-ding-geometry-metal-10-rounds.md)与 [v6.0 溯源](assets/models/bronze-ding/source/heluo-bronze-ding-v6.0-SOURCE.md)完成 250k 满血网格解放 + 边界锁死拉普拉斯微雕（`67,829` 顶点）、Cycles 2K 真实 AO/曲率烘焙、90%+ 双相古青铜物理 PBR + RNM 显微法线、HDR 穹顶 IBL + `16×` 各向异性 + 2048 柔影 + 展台与拉丝铜环升级；Meshopt 桌面 **`4,128,416 B`**（`-20.8%`）、移动 **`1,407,184 B`**（`76,950` 面）；新增 Flyway `V36`。实测后端 `139/139`、前端 `104/104（532/532）`、首屏 JS **`80,603 / 81,638 B`**、三大预算门禁与 MySQL 实机 E2E 通过（实体手机真机、读屏与公网仍挂起）。 |
