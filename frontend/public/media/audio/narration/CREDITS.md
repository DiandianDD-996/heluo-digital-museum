# 河洛数字博物馆：策展语音导览来源与边界说明

> **本版为纯字幕模式（`caption-only`），待母带语音热替换。**

## 当前状态（Gate S-2 决策）

- 本版本依据 Gate S-2 拍板决策，**暂不生成、不调用任何本地或在线 TTS 合成 `.m4a` 音频**。
- `manifest.json` 完整交付 8 段中英双语共 16 条目（`url: ""`、`bytes: 0`、`sha256: ""`），均附带毫秒级单调递增 `cues` 同步字幕时间轴与 `editorialBoundaryNote` 事实边界摘要。
- 前端 `narrationPlayer.ts` 检测到空 `url` 时自动进入 `caption-only` 优雅降级模式，按时间轴推进双语同步字幕卡供访客静读。

## 后续母带热替换方式

待真人配音员录音或经用户签核的离线神经 TTS 母带 WAV（命名 `<clipId>-<locale>.wav`）就绪后，运行：

```powershell
python scripts/audio-assets/build-narration-pack.py --masters-dir <母带目录>
```

脚本将统一执行 FFmpeg `loudnorm`（`-16.5 LUFS`、`-2 dBTP`）、编码为单声道 `48 kbps` AAC-LC `.m4a`（全量预算上限 `3,200,000 B`）并自动更新 `manifest.json` 与 SHA-256 哈希，前端代码无需改动。

## 历史与考古事实边界

- 青铜鼎相关字幕仅描述当前数字重制模型（派生自 CMA `1962.281` CC0 网格）中可见的器形与视角遮挡现象，**不臆造原器断裂、铸造工艺或年代结论，不宣称色泽代表原器**。
- 图纹石板、河图概念玉璧、水鸟青铜意象明确标注为原创概念数字展项。
- 展厅配乐与 Foley 均声明为现代 CC0 采样编排，不宣称古代礼乐复原。
