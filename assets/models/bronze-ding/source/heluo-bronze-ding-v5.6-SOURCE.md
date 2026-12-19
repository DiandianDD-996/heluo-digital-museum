# 河洛青铜鼎 v5.6 Blender 母版来源与复现记录

## 来源与边界

- 派生输入：heluo-bronze-ding-v5.5.blend，SHA-256：808580e139d7396108a6360e2f2479a50d2a8caddbdd0d79a28dd00dcbef320f。
- 上游器物参考：Cleveland Museum of Art 1962.281 Tripod (Ding)，馆藏页 <https://www.clevelandart.org/art/1962.281>，CC0 Public Domain；原始下载、许可及 SHA-256 见 third-party/cleveland-1962.281/SOURCE.md。
- 项目母版是基于该 CC0 网格的数字重制，不代表馆藏原器的颜色、保存状态或考古工艺结论。
- v5.6 SHA-256：DF0828A8D0D1031510BB4EC480AFCD28D3D3D7D88CF1B7DD281537C37E3E4BE8。
- 通过 Blender 5.2.0 LTS 从 v5.5 另存；没有覆盖 v5.5 或第三方 CC0 下载文件。

## 本版本改动

- 保留 3 个参考网格、142,534 个顶点、250,000 个面和 4 张打包的 2048×2048 贴图；未改网格拓扑、UV 或纹理。
- 为参考网格、展示台、灯光和相机 Rig 建立分组；将来源网格以 CMA_CC0_Reference_Mesh_* 命名，并保留未归类子网格的中性说明。
- 仅微调原有冷补光能量（420→475）和轮廓光能量（520→565），帮助背光面和三足在展览暗背景中辨认；保持现有暖主光、材质节点和纹理不变。预览仅供本项目数字表现审阅。
- 新建命名相机 Rig Observation_Reveal_Rig、相机 Observation_Reveal_Camera 与目标 Observation_Reveal_Target，关键帧依次为侧视、四分之一过渡位和背视；器物本身没有动画。
- 三个验证角度由同一 37° 透视相机渲染。侧视图中可辨认两只足，背视图中当前模型的三只足均进入视野。

## 摄影机关键帧与浏览器坐标

Blender 相机位置以浏览器使用的归一化 Three.js Y-up 单位转换并导出；浏览器把移动端相机偏移绕 target 放大 1.28 倍，原始轨迹与目标不变。

| 标记 | 帧 | 时间 | Three.js 相机 | target | FOV |
| --- | ---: | ---: | --- | --- | ---: |
| OBSERVATION_SIDE | 1 | 0 ms | [-10.5, 1.75, 0] | [0, 1.75, 0] | 37° |
| OBSERVATION_REVEAL | 73 | 3000 ms | [-7.424621, 1.75, -7.424621] | [0, 1.75, 0] | 37° |
| OBSERVATION_BACK | 145 | 6000 ms | [0, 1.75, -10.5] | [0, 1.75, 0] | 37° |

Web 端数据由 export_heluo_ding_observation_path.py 从命名场景标记与两组 Blender Action 读取，并原子写入 frontend/src/lib/exhibit-data/heluoDingObservationPath.json。JSON SHA-256：D7A48A06881DCE21E97B03C82E480115EC75FA8FF59B485C99846A90938F3BD5。导出器校验场景、动作、坐标有限值、镜头距离和 FOV；浏览器另有 schema 校验。

## 复现

使用 Blender 5.2 LTS，在项目根目录执行。已有 v5.6 时只需执行第二条。要从头重建，第一条中的输入应指向临时目录中单独复制的 v5.5；新母版在其旁生成，预览输出到相邻的 ../preview/。不要在已有母版或预览目录强制覆盖。

    & 'C:\Program Files\Blender Foundation\Blender 5.2\blender.exe' --background assets/models/bronze-ding/source/heluo-bronze-ding-v5.5.blend --python-exit-code 1 --python assets/models/bronze-ding/source/create_heluo_bronze_ding_v5_6.py -- --render-preview
    & 'C:\Program Files\Blender Foundation\Blender 5.2\blender.exe' --background assets/models/bronze-ding/source/heluo-bronze-ding-v5.6.blend --python-exit-code 1 --python assets/models/bronze-ding/source/export_heluo_ding_observation_path.py

母版预览以 640×760 PNG 输出到 assets/models/bronze-ding/preview/。v5.6 master 与三个预览的 SHA-256 已记录在本 Goal 执行方案中。

导出只接受 JSON；同内容复验不改写，内容不同则拒绝覆盖。可在第二条命令末尾追加 `-- --output artifacts/sitewide-quality/new-observation.json` 写入新文件，再核对散列。Blender 保存元数据可因机器而异，复现核对几何与 JSON，不要求重建的 blend 字节相同。

本次没有更新运行时 GLB。以下均为 v5.5 实体子集，export 与 frontend/public/media/models 中的同名文件散列一致。两档均有法线、1 个材质、3 张嵌入图，无外部 URI、摄影机或灯光。新的相机轨迹是独立 JSON；不修改 Flyway、数据种子、公开 API 或数据库。

| 文件 | 字节 | SHA-256 |
| --- | ---: | --- |
| heluo-bronze-ding-v5.5.glb | 5,213,372 | 1d59ddd7b40a27737180869d25e5da51d3b530a32de91c251a29d064808b7299 |
| heluo-bronze-ding-v5.5-mobile.glb | 837,720 | 1ee1598adf5f719b70dc3889a9d057e693702f9426bc18aaa4e270a80c92ab29 |

## 回退

将 Three.js 体验路径的数据导入恢复为 v5.5 时代实现即可回退本次前端相机路径；运行时仍使用原 v5.5 GLB。Blender 场景需回退时打开 heluo-bronze-ding-v5.5.blend。两者均为保留文件，本变更没有覆盖或删除旧版。
