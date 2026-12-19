# 河洛展厅空气底噪（Room Tone）：来源与制作说明

本目录包含 3 段 `18.0s` 严格无调性的展厅空气底噪循环（`hall-air` / `darkroom-air` / `reading-air`），合计 `337,779` 字节（预算上限 `360,000` 字节）。

## 来源与授权

- **生成方式**：使用 `scripts/audio-assets/build-room-tone.py` 基于确定性伪随机粉红/褐噪经 FFT 频谱整形与巴特沃斯带通滤波生成，再经 `1.8s` 互补余弦折叠实现无缝循环。
- **许可协议**：CC0 1.0 Universal（项目原创程序化声学底噪，不含任何外部录音或受版权保护素材）。
- **编码参数**：44.1 kHz 双声道、48 kbps AAC-LC（`.m4a`，`+faststart`），响度标定 `-40 ± 2 LUFS`。
