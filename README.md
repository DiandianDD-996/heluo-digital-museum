<div align="center">

<sub>HELUO DIGITAL MUSEUM · 河洛数字博物馆</sub>

# 河洛数字博物馆

**把一件器物的纹理、尺度与故事，变成可以被重新发现的数字展览。**

<p>
  <a href="https://heluo.pocketbay.app/"><strong>线上展厅</strong></a>
  &nbsp;·&nbsp;
  <a href="#核心体验">核心体验</a>
  &nbsp;·&nbsp;
  <a href="#展馆声景-r5">展馆声景</a>
  &nbsp;·&nbsp;
  <a href="#页面掠影">页面掠影</a>
  &nbsp;·&nbsp;
  <a href="#本地启动">本地启动</a>
</p>

<p>
  <img src="https://img.shields.io/badge/Live-heluo.pocketbay.app-b88a44?style=flat-square" alt="线上地址" />
  <img src="https://img.shields.io/badge/Frontend-Vue%203%20%2B%20TypeScript-42b883?style=flat-square" alt="前端技术" />
  <img src="https://img.shields.io/badge/Backend-Spring%20Boot%203.5%20%2B%20Java%2017-6db33f?style=flat-square" alt="后端技术" />
  <img src="https://img.shields.io/badge/3D%20%26%20Audio-Three.js%20%2B%20R5%20AAC-1c1b19?style=flat-square" alt="3D 与声景" />
  <img src="https://img.shields.io/badge/Bilingual-中文%20%2B%20English-7d6b52?style=flat-square" alt="双语支持" />
</p>

</div>

---

**河洛数字博物馆**是一座面向当代文化探索者的双语（`zh-CN` / `en-US`）数字博物馆系统。它从「浏览器物」出发，把馆藏检索、策展式长文阅读、可交互 3D 青铜展厅、R5 展馆声景、AI 策展向导「洛笙」，以及线下预约、文创商城（模拟支付）与后台运营工作台串联成一条完整体验路径。

> [!NOTE]
> 首屏、双主题首页、数字展厅及移动端实机截图均实拍自线上部署站（[heluo.pocketbay.app](https://heluo.pocketbay.app/)），3D 点云微导览、洛笙向导与部分后台长页来自本地 Docker / 隔离预览实例。要完整本地运行，请参见下方[本地启动](#本地启动)。

<div align="center">
  <a href="docs/showcase/home-light-en.png">
    <img src="docs/showcase/hero-light-preview.png" alt="英文浅色首页：顶光照亮青铜鼎，展厅入口位于首屏" width="100%" />
  </a>
  <br />
  <sub>入馆第一眼：宣白展墙上的青铜鼎。点击首屏可查看完整首页。</sub>
</div>

---

## 核心体验

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>Heluo Editorial 3.0 视觉系统</h3>
      <p>以当代亚洲博物馆画册与静谧展厅为蓝本，建立 8 层 <code>@layer</code> CSS 架构与 OKLCH 双色令牌：</p>
      <ul>
        <li><strong>两种展厅光线</strong>：前台可在宣白展墙与冷夜玄青之间切换；后台采用独立的中性白灰与深色工作台。</li>
        <li><strong>浑仪磁阵光点场</strong>：首屏 <code>PointerDotField</code> 结合空间避让遮罩、弹簧阻尼彗尾与星轨连线。</li>
        <li><strong>器物档案</strong>：用系统衬线字排印长文；打开器物图版，可用放大镜查看纹饰细节。</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>可交互 3D 数字展厅</h3>
      <p>基于 <strong>Three.js</strong> 打造《河洛青铜鼎 · 3D 数字重制展项》（编号 <code>01</code>）：</p>
      <ul>
        <li><strong>多维观察</strong>：支持自由旋转缩放、点云模式切换与耳 / 足 / 纹饰局部平滑聚焦（<code>focusPart</code>）。</li>
        <li><strong>声画联动</strong>：进入暗房展柜或切换点云模式时，触发低频滤波与轻量立体声微音效。</li>
        <li><strong>温和降级</strong>：在 WebGL 不可用或受限移动端环境自动切换至静态「三看点」图版，不阻断核心阅读。</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>洛笙 · AI 策展向导 v2（可选扩展）</h3>
      <p>全馆实时知识 Grounded 的双语策展讲解员与 3D 展柜交互副驾（详见 <a href="docs/luosheng/README.md">洛笙 v2 文档</a>）：</p>
      <ul>
        <li><strong>可控可追溯</strong>：支持中英自适应、SSE 真流式多轮对话与 3 个只读馆藏检索工具，每条回答附「依据与边界」抽屉。</li>
        <li><strong>证据防线</strong>：青铜鼎 Tier-1 签名证据卡（v6 双语 9 卡）启用 SHA-256 校验、防回滚与 ADR-006 冲突拦截。</li>
        <li><strong>诚实降级</strong>：默认通过开关关闭；无模型或触发运维暂停时自动切换为确定性「馆藏资料直出」。</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>双语策展与运营闭环</h3>
      <p>从前台文化发现到后台内容治理，覆盖数字博物馆第一版完整业务链路：</p>
      <ul>
        <li><strong>双语发现</strong>：藏品、文化专题（含《参观与数字导览须知》）与文创商品统一接入中英搜索链路。</li>
        <li><strong>到访与文创</strong>：可查询从今天起 365 天内的开放时段；实际能否预约以余量为准。商城提供购物袋和模拟结算，不发生真实扣款。</li>
        <li><strong>后台工作台</strong>：内容、3D 展项、商品、预约时段与订单、用户、基础统计与操作日志统一管理。</li>
      </ul>
    </td>
  </tr>
</table>

---

## 展馆声景 R5

走进展厅、俯身读一段展签、绕着青铜器近观，是三种不同的观看节奏。项目为不同空间编排了 **R5 四乐章立体声展宽原创声景**，并配套**「十二律吕 · 青铜游标刻度」（`AcousticRuler`）**磨砂玻璃操控台与古琴丝弦包络动效（停帧零 `rAF` 消耗）。

首次进入默认静音；开启声音后可独立控制配乐或交互音效，跨页沿用同一曲目时连续播放，换曲时等功率交叉淡化。

| 序号 | 曲目 | 对应场景 | 时长 | 试听（AAC 96 kbps） |
| :---: | --- | --- | :---: | --- |
| `01` | **入馆 · 河洛晨光** | 首页与馆藏漫游 | `1:38` | [home-r5.m4a](https://raw.githubusercontent.com/DiandianDD-996/heluo-digital-museum/main/frontend/public/media/audio/music-r5/home-r5.m4a) |
| `02` | **水岸 · 静读** | 水鸟铜器展签与专题长文 | `1:43` | [reading-r5.m4a](https://raw.githubusercontent.com/DiandianDD-996/heluo-digital-museum/main/frontend/public/media/audio/music-r5/reading-r5.m4a) |
| `03` | **观器 · 温金** | 青铜鼎 3D 近观 | `1:48` | [bronze-r5.m4a](https://raw.githubusercontent.com/DiandianDD-996/heluo-digital-museum/main/frontend/public/media/audio/music-r5/bronze-r5.m4a) |
| `04` | **温润 · 玉石** | 河图玉璧、彩陶与纹石展品 | `1:39` | [jade-r5.m4a](https://raw.githubusercontent.com/DiandianDD-996/heluo-digital-museum/main/frontend/public/media/audio/music-r5/jade-r5.m4a) |

> 诚实声明：R5 曲目基于 **VSCO 2 CE** 与 **VCSL**（全部 `CC0 1.0 Universal`）声学采样进行当代编排，不宣称古代礼乐复原。详细采样来源、SHA-256 与许可全文见 [R5 声源与署名说明](frontend/public/media/audio/music-r5/CREDITS.md)。

---

## 页面掠影

以下是本地展厅的桌面浏览器截图。前台以访客身份浏览，后台使用本地管理员登录。点击图片可查看大图；各批次的运行环境、页面路径和实测尺寸见[截图来源说明](docs/showcase/SOURCES.md)。

### 同一座展馆，两种光线

<div align="center">
  <a href="docs/showcase/gif-01-theme-switch-dotfield.gif">
    <img src="docs/showcase/gif-01-theme-switch-dotfield.gif" alt="浅色宣白与深色冷夜玄青切换，以及首屏浑仪磁阵光标联动演示" width="100%" />
  </a>
  <br />
  <sub>宣白展墙 ↔ 冷夜玄青一键切换，同步触发首屏「浑仪磁阵」光点响应。</sub>
</div>

<br />

<table>
  <tr>
    <td width="50%" align="center"><strong>首页 · 中文浅色</strong></td>
    <td width="50%" align="center"><strong>首页 · 中文深色</strong></td>
  </tr>
  <tr>
    <td width="50%"><a href="docs/showcase/home-light-zh.png"><img src="docs/showcase/home-light-zh.png" alt="中文浅色首页：宣白展墙、青铜鼎与主题入口" /></a></td>
    <td width="50%"><a href="docs/showcase/home-dark-zh.png"><img src="docs/showcase/home-dark-zh.png" alt="中文深色首页：冷夜玄青展厅、青铜鼎与主题入口" /></a></td>
  </tr>
</table>

### 移动端实机体验（390 × 844 · 2x Retina）

针对小屏重构无边框全出血构图与双主题 `v5` 竖屏青铜鼎（深/浅切换 `0px` 亚像素对齐），精简文字密度并优化触控热区与展厅徽标避让。

<table>
  <tr>
    <td width="25%" align="center"><strong>首页 · 浅色</strong></td>
    <td width="25%" align="center"><strong>首页 · 深色</strong></td>
    <td width="25%" align="center"><strong>数字展厅 · 暗房</strong></td>
    <td width="25%" align="center"><strong>探索馆藏 · 图录</strong></td>
  </tr>
  <tr>
    <td width="25%" align="center"><a href="docs/showcase/mobile-home-light-zh.png"><img src="docs/showcase/mobile-home-light-zh.png" alt="移动端浅色首页：无边框全出血青铜鼎与居中标题" /></a></td>
    <td width="25%" align="center"><a href="docs/showcase/mobile-home-dark-zh.png"><img src="docs/showcase/mobile-home-dark-zh.png" alt="移动端深色首页：与浅色版像素级对齐的青铜鼎" /></a></td>
    <td width="25%" align="center"><a href="docs/showcase/mobile-exhibits-dark-zh.png"><img src="docs/showcase/mobile-exhibits-dark-zh.png" alt="移动端数字展厅：EXHIBIT 01 徽标与展品零遮挡" /></a></td>
    <td width="25%" align="center"><a href="docs/showcase/mobile-explore-light-zh.png"><img src="docs/showcase/mobile-explore-light-zh.png" alt="移动端探索馆藏：搜索与分类筛选" /></a></td>
  </tr>
</table>

### 全链路文化体验（浅色主视觉 · 2×2 矩阵）

四张首屏分别通往馆藏、展厅、预约和文创商城。点击预览可查看对应的完整页面。

<table>
  <tr>
    <td width="50%" align="center"><strong>Explore · 探索馆藏与双语检索</strong></td>
    <td width="50%" align="center"><strong>3D Gallery · 数字展厅入口</strong></td>
  </tr>
  <tr>
    <td><a href="docs/showcase/explore-light-en.png"><img src="docs/showcase/explore-light-preview.png" alt="英文浅色 Explore 页面预览：馆藏检索与双栏画册" /></a></td>
    <td><a href="docs/showcase/gallery-light-en.png"><img src="docs/showcase/gallery-light-preview.png" alt="英文浅色数字展厅入口：展项列表" /></a></td>
  </tr>
  <tr>
    <td width="50%" align="center"><strong>Visit Booking · 365 天预约日历</strong></td>
    <td width="50%" align="center"><strong>Museum Store · 河洛文创商城（模拟结算）</strong></td>
  </tr>
  <tr>
    <td><a href="docs/showcase/booking-light-en.png"><img src="docs/showcase/booking-light-preview.png" alt="英文浅色预约页面：按月选择参观日期和开放时段" /></a></td>
    <td><a href="docs/showcase/shop-light-en.png"><img src="docs/showcase/shop-light-preview.png" alt="英文浅色文创商城页面预览：商品展示与购物袋" /></a></td>
  </tr>
</table>

### 跟着点云看一件鼎：三步微导览 × 洛笙

鼎口两侧的立耳是什么样的？下面动图完整演示了两种观察方式在同一个展柜里的联动：先沿「01 立耳 → 02 兽面纹带 → 03 三足」三步点云微导览漫游，再唤起右侧「洛笙」提问鼎耳并展开 `LS-DING-EARS · v3` 证据卡，点击「在 3D 展柜俯视双耳」即可由观众决定切回俯视。

<div align="center">
  <a href="docs/showcase/gif-03-pointcloud-tour-luosheng.gif">
    <img src="docs/showcase/gif-03-pointcloud-tour-luosheng.gif" alt="点云三步微导览与洛笙同屏联动演示：依次漫游双耳、兽面纹带与三足，唤起洛笙展开证据卡并点击按钮俯视双耳" width="100%" />
  </a>
  <br />
  <sub>点云三步微导览 × 洛笙同屏联动：读完「馆藏资料直出」与证据卡后，点击「在 3D 展柜俯视双耳」平滑切镜。</sub>
</div>

> 上述演示基于本地预览实例开启向导开关录制；画面里的「馆藏资料直出」读取自项目签核档案 `LS-DING-EARS · v3`，**不是外部模型生成**。原全尺寸静态对比截图仍保留于 [docs/showcase/](docs/showcase/SOURCES.md#点云与洛笙亮点)。

### 亮点特写 · 3D 展厅多模态观察与器物档案

支持 **实体 PBR 渲染** 与 **鎏金粒子点云重构** 一键切换（同步触发暗房低频声景滤波与底部「十二律吕」游标刻度），并与器物档案详情页无缝联动。

<div align="center">
  <a href="docs/showcase/gif-02-3d-solid-to-pointcloud.gif">
    <img src="docs/showcase/gif-02-3d-solid-to-pointcloud.gif" alt="EXHIBIT 01 河洛青铜鼎从 3D 实体 PBR 渲染一键重构为青铜粉绿锈与错金点云" width="100%" />
  </a>
  <br />
  <sub>EXHIBIT 01 河洛青铜鼎：3D 实体渲染一键汇聚为青铜粉绿锈 × 22K 错金点云。</sub>
</div>

<br />

<table>
  <tr>
    <td width="50%" align="center"><strong>3D 实体渲染（浅色展柜）</strong></td>
    <td width="50%" align="center"><strong>3D 鎏金点云重构（暗房声景联动）</strong></td>
  </tr>
  <tr>
    <td><a href="docs/showcase/digital-exhibit-light-en.png"><img src="docs/showcase/digital-exhibit-light-en.png" alt="英文浅色 3D 展厅：已加载实体模型与控制面板" /></a></td>
    <td><a href="docs/showcase/digital-exhibit-pointcloud.png"><img src="docs/showcase/digital-exhibit-pointcloud.png" alt="英文深色展柜：青铜鼎已从实体模型切换为点云" /></a></td>
  </tr>
  <tr>
    <td width="50%" align="center"><strong>器物档案与策展详情（点击看长卷）</strong></td>
    <td width="50%" align="center"><strong>3D 实体渲染（深色暗房展柜）</strong></td>
  </tr>
  <tr>
    <td><a href="docs/showcase/artifact-detail-light-en.png"><img src="docs/showcase/artifact-detail-light-preview.png" alt="英文浅色器物档案详情页：馆藏元数据与 3D 直达入口" /></a></td>
    <td><a href="docs/showcase/digital-exhibit-dark-en.png"><img src="docs/showcase/digital-exhibit-dark-en.png" alt="英文深色 3D 展厅：已加载实体模型与控制面板" /></a></td>
  </tr>
</table>

<details>
<summary>展开查看：后台管理工作台与深色预约/展厅截图</summary>

<br />

<table>
  <tr>
    <td width="50%" align="center"><strong>数字展厅入口（英文深色）</strong></td>
    <td width="50%" align="center"><strong>预约参观（英文深色）</strong></td>
  </tr>
  <tr>
    <td><a href="docs/showcase/gallery-dark-en.png"><img src="docs/showcase/gallery-dark-en.png" alt="英文深色数字展厅入口" /></a></td>
    <td><a href="docs/showcase/booking-dark-en.png"><img src="docs/showcase/booking-dark-en.png" alt="英文深色预约参观完整页面" /></a></td>
  </tr>
  <tr>
    <td width="50%" align="center"><strong>后台内容管理（中文深色）</strong></td>
    <td width="50%" align="center"><strong>后台内容管理（中文浅色）</strong></td>
  </tr>
  <tr>
    <td><a href="docs/showcase/admin-content-dark-zh.png"><img src="docs/showcase/admin-content-dark-zh.png" alt="深色内容管理完整工作台" /></a></td>
    <td><a href="docs/showcase/admin-content-light-zh.png"><img src="docs/showcase/admin-content-light-zh.png" alt="浅色内容管理完整工作台" /></a></td>
  </tr>
  <tr>
    <td width="50%" align="center"><strong>商品运营（中文深色）</strong></td>
    <td width="50%" align="center"><strong>3D 展项管理（中文深色）</strong></td>
  </tr>
  <tr>
    <td><a href="docs/showcase/admin-products-dark-zh.png"><img src="docs/showcase/admin-products-dark-zh.png" alt="深色商品管理工作台" /></a></td>
    <td><a href="docs/showcase/admin-exhibits-dark-zh.png"><img src="docs/showcase/admin-exhibits-dark-zh.png" alt="深色 3D 展项管理工作台" /></a></td>
  </tr>
</table>

</details>

更多英文深色全页：[入馆首页](docs/showcase/home-dark-en.png) · [探索馆藏](docs/showcase/explore-dark-en.png) · [文创商城](docs/showcase/shop-dark-en.png)。

---

## 技术栈与架构边界

| 维度 | 选型与实现 |
| --- | --- |
| **前端** | Vue 3 (`3.5`) + TypeScript + Vite (`7`) + Pinia + Vue Router + Three.js (`0.185`) + GSAP + Element Plus（后台按需） |
| **后端** | Java 17 + Spring Boot `3.5.0`（Web / Security / Validation / Spring JDBC）+ Flyway + MySQL 8.4 |
| **工程质量** | Vitest 单元测试、Playwright 端到端与视觉巡检、首屏 JS/CSS 包体与音频资源预算门禁 |
| **部署** | Docker Compose（`deploy/compose.yaml`）+ Nginx（已为 `/api/v1/guide/chat/stream` 关闭 SSE 代理缓冲） |
| **项目边界** | 课程与工程演示项目；商城仅支持**模拟支付**；管理员不可公开注册；邮件在本地通过 Mailpit 调试 |

> 部分 3D 模型与展馆声学采样基于 Cleveland Museum of Art、VSCO 2 CE 与 VCSL 的 `CC0` 开放资源，具体来源与授权以资产台账及展项说明为准。

---

## 本地启动

### 方式一：Docker Compose（推荐）

前提：已安装并启动 Docker Desktop。

```bash
git clone https://github.com/DiandianDD-996/heluo-digital-museum.git
cd heluo-digital-museum
cp deploy/.env.example deploy/.env
docker compose --env-file deploy/.env -f deploy/compose.yaml up --build -d
docker compose --env-file deploy/.env -f deploy/compose.yaml ps
```

<details>
<summary>Windows PowerShell 命令</summary>

```powershell
git clone https://github.com/DiandianDD-996/heluo-digital-museum.git
Set-Location heluo-digital-museum
Copy-Item "deploy\.env.example" "deploy\.env"
docker compose --env-file deploy\.env -f deploy\compose.yaml up --build -d
docker compose --env-file deploy\.env -f deploy\compose.yaml ps
```

</details>

服务启动后访问：

- **前台展厅**：<http://localhost:8088>
- **健康检查**：<http://localhost:8088/api/v1/health>
- **数据库就绪**：<http://localhost:8088/api/v1/ready>（与健康检查均应返回 HTTP 200、`data.status=UP`）

已有部署更新代码后，保留 `deploy/.env`，在仓库根目录运行以下命令即可更新应用镜像并沿用 MySQL 数据卷：

```bash
docker compose --env-file deploy/.env -f deploy/compose.yaml build frontend backend
docker compose --env-file deploy/.env -f deploy/compose.yaml up -d --no-deps backend frontend
```

管理员初始账号由本机 `deploy/.env` 中的 `MUSEUM_BOOTSTRAP_ADMIN_*` 变量决定（`deploy/.env` 已被 Git 忽略，切勿提交）。

本地启用洛笙时，仓库已提供签核馆藏资料。设置 `VITE_GUIDE_ENABLED=true`、`MUSEUM_GUIDE_ENABLED=true`、`MUSEUM_GUIDE_MODEL_ENABLED=false` 并按[本地向导部署说明](deploy/README.md#洛笙-ai-向导)重建即可启用馆藏资料回答，无需接入外部模型。

停止服务：

```bash
docker compose --env-file deploy/.env -f deploy/compose.yaml down
```

### 方式二：本地开发与校验

```bash
# 前端：类型检查、单元测试与生产构建（含包体与音频预算门禁）
cd frontend
pnpm install
pnpm typecheck
pnpm test
pnpm build

# 后端：Maven 测试套件
cd ../backend
mvn test
```

---

## 项目文档

- [项目当前状态与下一步](PROJECT_STATUS.md)
- [设计系统规范（Heluo Editorial 3.0）](design.md)
- [洛笙 AI 向导 v2（唯一事实入口）](docs/luosheng/README.md)
- [需求追踪表](docs/01-requirements-traceability.md)
- [数据模型与权限边界](docs/04-data-and-permissions.md)
- [API 接口契约](docs/05-api-design.md)
- [测试与验收计划](docs/06-test-plan.md)
- [展馆声景 R5 来源与许可](frontend/public/media/audio/music-r5/CREDITS.md)
