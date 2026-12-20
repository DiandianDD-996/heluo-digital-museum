# 河洛数字博物馆：实时分厅 IR 脉冲响应说明

本目录包含 3 档立体声短脉冲响应（`corridor` 1.35s / `bronze-darkroom` 1.85s / `catalog-nearfield` 0.65s），合计 `54,871` 字节（预算上限 `180,000` 字节），供 `acousticSpaceBus.ts` 的双槽 `ConvolverNode` 实时交叉淡化使用。

- **来源与授权**：由 `scripts/audio-assets/build-foley-and-ir.py` 程序化声学参数生成，CC0 1.0 Universal，不含任何第三方受限脉冲录音。
- **校验散列**：见同目录 [manifest.json](./manifest.json)。
