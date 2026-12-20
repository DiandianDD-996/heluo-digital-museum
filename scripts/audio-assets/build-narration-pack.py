"""Build narration manifest.json (caption-only or full master-audio mode) + CREDITS.md.

Reads scripts/audio-assets/narration-scripts.json and writes:
  - frontend/public/media/audio/narration/manifest.json  (strict §5.1 schema)
  - frontend/public/media/audio/narration/CREDITS.md

Default mode is --caption-only (Gate S-2 decision: url="", bytes=0, sha256="",
no TTS audio generated). When pre-recorded master WAVs are supplied later under
--masters-dir, this script loudnorm-normalizes (-16.5 LUFS, -2 dBTP), encodes
48 kbps mono AAC-LC .m4a via FFmpeg, and hot-replaces the manifest entries.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
from pathlib import Path


REPO_ROOT = Path(__file__).resolve().parents[2]
SCRIPTS_PATH = REPO_ROOT / "scripts/audio-assets/narration-scripts.json"
OUT_DIR = REPO_ROOT / "frontend/public/media/audio/narration"
AUDIO_BYTE_BUDGET = 3_200_000

# Forbidden speculative/unverified archaeological assertion terms
FORBIDDEN_TERMS = (
    "商代晚期铸造", "西周早期铸造", "失蜡法铸造", "原器断裂", "原器残缺",
    "出土于洛阳", "出土于偃师", "墓葬随葬", "古代礼乐复原", "实录编钟", "古琴实录",
    "carbon-dated", "excavated from", "original fracture", "lost-wax casting",
)


def sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def validate_cues(clip_id: str, locale: str, duration_ms: int, cues: list[dict]) -> None:
    if not cues:
        raise ValueError(f"{clip_id}/{locale}: empty cues")
    prev_end = -1
    for idx, cue in enumerate(cues):
        start_ms = int(cue["startMs"])
        end_ms = int(cue["endMs"])
        text = str(cue["text"]).strip()
        if start_ms < 0 or end_ms <= start_ms:
            raise ValueError(f"{clip_id}/{locale} cue[{idx}]: invalid time range {start_ms}-{end_ms}")
        if start_ms < prev_end:
            raise ValueError(f"{clip_id}/{locale} cue[{idx}]: non-monotonic start {start_ms} < {prev_end}")
        if end_ms > duration_ms + 150:
            raise ValueError(f"{clip_id}/{locale} cue[{idx}]: exceeds duration {end_ms} > {duration_ms + 150}")
        if not text:
            raise ValueError(f"{clip_id}/{locale} cue[{idx}]: empty text")
        for term in FORBIDDEN_TERMS:
            if term in text:
                raise ValueError(f"{clip_id}/{locale} cue[{idx}]: forbidden term '{term}'")
        prev_end = end_ms


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--caption-only", action="store_true", default=True)
    parser.add_argument("--masters-dir", type=Path, default=None, help="Optional directory of <id>-<locale>.wav masters for future hot-swap.")
    args = parser.parse_args()

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    data = json.loads(SCRIPTS_PATH.read_text(encoding="utf-8"))
    tracks = []
    total_bytes = 0

    for clip in data["clips"]:
        clip_id = clip["id"]
        target_key = clip["targetKey"]
        for locale in ("zh-CN", "en-US"):
            loc = clip[locale]
            duration_ms = int(loc["durationMs"])
            cues = loc["cues"]
            validate_cues(clip_id, locale, duration_ms, cues)

            url = ""
            n_bytes = 0
            sha = ""
            lufs = -16.5
            peak = -2.0

            if args.masters_dir is not None:
                master_wav = args.masters_dir / f"{clip_id}-{locale}.wav"
                if master_wav.exists():
                    out_m4a = OUT_DIR / f"{clip_id}-{locale}.m4a"
                    cmd = [
                        "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
                        "-i", str(master_wav),
                        "-af", "loudnorm=I=-16.5:TP=-2.0:LRA=7",
                        "-ac", "1", "-ar", "44100",
                        "-c:a", "aac", "-b:a", "48k", "-movflags", "+faststart",
                        str(out_m4a),
                    ]
                    subprocess.run(cmd, check=True)
                    url = f"/media/audio/narration/{out_m4a.name}"
                    n_bytes = out_m4a.stat().st_size
                    sha = sha256_file(out_m4a)
                    total_bytes += n_bytes

            tracks.append({
                "id": clip_id,
                "locale": locale,
                "targetKey": target_key,
                "title": loc["title"],
                "url": url,
                "mimeType": "audio/mp4",
                "bytes": n_bytes,
                "sha256": sha,
                "durationMs": duration_ms,
                "integratedLufs": lufs,
                "truePeakDbtp": peak,
                "editorialBoundaryNote": loc["editorialBoundaryNote"],
                "cues": cues,
            })

    if total_bytes > AUDIO_BYTE_BUDGET:
        raise RuntimeError(f"Narration audio exceeds budget: {total_bytes} > {AUDIO_BYTE_BUDGET}")

    manifest = {
        "schemaVersion": 1,
        "revision": data["revision"] if args.masters_dir is None else "narration-master-v1",
        "voiceSourceDeclaration": data["voiceSourceDeclaration"] if args.masters_dir is None else "Pre-recorded master WAVs normalized with FFmpeg loudnorm (-16.5 LUFS, -2 dBTP) to 48 kbps mono AAC-LC.",
        "totalAudioBytes": total_bytes,
        "audioByteBudget": AUDIO_BYTE_BUDGET,
        "tracks": tracks,
    }
    (OUT_DIR / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )

    credits_md = """# 河洛数字博物馆：策展语音导览来源与边界说明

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
"""
    (OUT_DIR / "CREDITS.md").write_text(credits_md, encoding="utf-8")
    print(json.dumps({
        "tracks": len(tracks),
        "mode": "caption-only" if args.masters_dir is None else "with-masters",
        "totalAudioBytes": total_bytes,
        "manifestPath": str(OUT_DIR / "manifest.json"),
    }, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
