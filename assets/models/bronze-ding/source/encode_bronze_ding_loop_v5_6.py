"""Encode rendered 144 PNG frames into a seamless, silent H.264 MP4 poster loop."""

from __future__ import annotations

import hashlib
import json
import subprocess
from pathlib import Path


REPO_ROOT = Path(__file__).resolve().parents[4]
FRAMES_DIR = REPO_ROOT / "artifacts/bronze-ding-loop-frames"
OUT_DIR = REPO_ROOT / "frontend/public/media/exhibits/loops"
OUT_MP4 = OUT_DIR / "bronze-ding-poster-loop.mp4"
MAX_BYTES = 1_200_000


def sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main() -> int:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    frames = sorted(FRAMES_DIR.glob("frame_*.png"))
    if len(frames) != 144:
        raise RuntimeError(f"Expected 144 frames, found {len(frames)} in {FRAMES_DIR}")

    cmd = [
        "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
        "-framerate", "24",
        "-i", str(FRAMES_DIR / "frame_%04d.png"),
        "-an",
        "-c:v", "libx264",
        "-preset", "slow",
        "-crf", "24",
        "-pix_fmt", "yuv420p",
        "-profile:v", "high",
        "-level:v", "3.1",
        "-movflags", "+faststart",
        str(OUT_MP4),
    ]
    subprocess.run(cmd, check=True)

    probe = subprocess.run(
        [
            "ffprobe", "-v", "error",
            "-show_entries", "stream=codec_type,codec_name,width,height,r_frame_rate,duration,nb_frames,pix_fmt",
            "-of", "json",
            str(OUT_MP4),
        ],
        check=True,
        capture_output=True,
        text=True,
    )
    info = json.loads(probe.stdout)
    streams = info.get("streams", [])
    has_audio = any(s.get("codec_type") == "audio" for s in streams)
    if has_audio:
        raise RuntimeError("Output poster loop unexpectedly contains an audio track!")
    video = next((s for s in streams if s.get("codec_type") == "video"), None)
    if not video:
        raise RuntimeError("No video stream found in output poster loop!")

    size = OUT_MP4.stat().st_size
    if size > MAX_BYTES:
        raise RuntimeError(f"Poster loop exceeds {MAX_BYTES} B budget: {size}")

    digest = sha256_file(OUT_MP4)
    manifest = {
        "schemaVersion": 1,
        "revision": "bronze-ding-poster-loop-v1",
        "sourceMaster": "assets/models/bronze-ding/source/heluo-bronze-ding-v5.6.blend",
        "sourceMasterSha256": "df0828a8d0d1031510bb4ec480afcd28d3d3d7d88cf1b7dd281537c37e3e4be8",
        "totalBytes": size,
        "byteBudget": MAX_BYTES,
        "files": [
            {
                "id": "bronze-ding-poster-loop",
                "file": OUT_MP4.name,
                "url": f"/media/exhibits/loops/{OUT_MP4.name}",
                "mimeType": "video/mp4",
                "width": int(video["width"]),
                "height": int(video["height"]),
                "fps": 24,
                "durationSeconds": 6.0,
                "frames": 144,
                "codec": video["codec_name"],
                "pixFmt": video["pix_fmt"],
                "hasAudio": False,
                "bytes": size,
                "sha256": digest,
            }
        ],
    }
    (OUT_DIR / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )

    sources_md = f"""# 河洛青铜鼎桌面海报微循环短片来源记录

- **文件**：`bronze-ding-poster-loop.mp4`（`{size:,}` 字节，预算上限 `1,200,000` 字节）
- **规格**：`960×540`、`24 fps`、`6.0s`（144 帧）、`H.264 High@L3.1`、`yuv420p`、无音轨（`-an`）、`+faststart`
- **SHA-256**：`{digest}`
- **母版来源**：以只读方式渲染自 `assets/models/bronze-ding/source/heluo-bronze-ding-v5.6.blend`（派生自 CMA `1962.281` CC0 网格），器物本身静止不动，仅暗房聚光灯做正弦周期轻微扫掠并无缝归位。
- **加载策略**：仅限桌面端 `>= 1024px`、`performanceTier='full'`、非省流模式、非减弱动效且首屏静态海报解码完成后按需挂载；失败或受限设备静默保留静态海报图。
"""
    (OUT_DIR / "SOURCES.md").write_text(sources_md, encoding="utf-8")
    print(json.dumps(manifest, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
