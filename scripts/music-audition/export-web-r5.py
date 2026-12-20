"""Export R5 stereo-widened audition loops & build local Gate S-R5 comparison HTML.

By default writes ONLY to artifacts/music-audition-r5/web-export-r5/ and generates
artifacts/music-audition-r5/compare-r4-vs-r5.html.
NEVER writes to frontend/public/media/audio/music-r5/ unless explicitly called with
--deploy-after-approval (post Gate S-R5 user sign-off). Never touches music-r4/.
"""

from __future__ import annotations

import argparse
import hashlib
import importlib.util
import json
import shutil
import sys
from fractions import Fraction
from pathlib import Path

import av
import numpy as np

HERE = Path(__file__).resolve().parent
REPO_ROOT = HERE.parents[1]
R5_DIR = REPO_ROOT / "artifacts/music-audition-r5"
R4_PROD_DIR = REPO_ROOT / "frontend/public/media/audio/music-r4"
R5_PROD_DIR = REPO_ROOT / "frontend/public/media/audio/music-r5"

sys.path.insert(0, str(HERE))
from render import SR, measure, read_pcm  # noqa: E402


def _load_export_r3():
    spec = importlib.util.spec_from_file_location("export_web_r3", HERE / "export-web-r3.py")
    mod = importlib.util.module_from_spec(spec)
    sys.modules["export_web_r3"] = mod
    spec.loader.exec_module(mod)
    return mod


r3_export = _load_export_r3()

TRIM_ENDS_R5 = {
    "home": 100.0,
    "reading": 104.8,
    "bronze": 109.4,
    "jade": 100.9,
}


def digest(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def encode_aac_m4a(path: Path, audio: np.ndarray, title: str, bit_rate: int = 96_000) -> None:
    with av.open(str(path), mode="w", format="ipod", options={"movflags": "+faststart"}) as container:
        container.metadata.update({
            "title": title,
            "artist": "Heluo Digital Museum",
            "album": "Heluo chamber music R5 (stereo audition)",
            "comment": "CC0-1.0 VSCO 2 CE + VCSL stereo-widened audition.",
        })
        stream = container.add_stream("aac", rate=SR)
        stream.bit_rate = bit_rate
        stream.layout = "stereo"
        stream.codec_context.format = "fltp"
        stream.codec_context.time_base = Fraction(1, SR)
        chunk = 1024 * 8
        for start in range(0, len(audio), chunk):
            vals = np.ascontiguousarray(audio[start:start + chunk].T, dtype=np.float32)
            frame = av.AudioFrame.from_ndarray(vals, format="fltp", layout="stereo")
            frame.sample_rate = SR
            frame.pts = start
            frame.time_base = Fraction(1, SR)
            for pkt in stream.encode(frame):
                container.mux(pkt)
        for pkt in stream.encode(None):
            container.mux(pkt)


def decode_aac_m4a(path: Path, expected_samples: int) -> np.ndarray:
    with av.open(str(path)) as container:
        frames = [f.to_ndarray().T.astype(np.float64) for f in container.decode(audio=0)]
    return np.concatenate(frames)[:expected_samples]


def mono_fold_loss_db(stereo: np.ndarray) -> float:
    st_rms = float(np.sqrt(np.mean(stereo ** 2)))
    mo_rms = float(np.sqrt(np.mean(stereo.mean(axis=1) ** 2)))
    return float(20.0 * np.log10(max(st_rms, 1e-12) / max(mo_rms, 1e-12)))


def build_compare_html(r4_manifest: dict, r5_tracks: list[dict], out_html: Path) -> None:
    r4_map = {t["id"]: t for t in r4_manifest["tracks"]}
    r4_baseline_dir = out_html.parent / "r4-baseline"
    rows_html = []
    for t in r5_tracks:
        tid = t["id"]
        r4_t = r4_map[tid]
        r4_url = (
            f"r4-baseline/{r4_t['file']}"
            if (r4_baseline_dir / r4_t["file"]).exists()
            else f"../../frontend/public/media/audio/music-r4/{r4_t['file']}"
        )
        r5_url = f"web-export-r5/{t['file']}"
        rows_html.append(f"""
        <section class="card">
          <h2>{t['title']} <span class="tag">{tid}</span></h2>
          <table>
            <tr><th>版本</th><th>声道相关系数</th><th>单声道折叠损耗</th><th>LUFS</th><th>峰值 dBTP</th><th>体积</th><th>试听</th></tr>
            <tr>
              <td>R4（线上基线）</td>
              <td>{r4_t['decoded']['monoCorrelation']:.4f}</td>
              <td>~0.0 dB</td>
              <td>{r4_t['decoded']['integratedLufs']:.2f}</td>
              <td>{r4_t['decoded']['oversampledPeakDbtp']:.2f}</td>
              <td>{r4_t['bytes']:,} B</td>
              <td><audio controls loop preload="metadata" src="{r4_url}"></audio></td>
            </tr>
            <tr class="r5">
              <td>R5（展宽试听）</td>
              <td><strong>{t['decoded']['monoCorrelation']:.4f}</strong></td>
              <td><strong>{t['monoFoldLossDb']:.3f} dB</strong></td>
              <td>{t['decoded']['integratedLufs']:.2f}</td>
              <td>{t['decoded']['oversampledPeakDbtp']:.2f}</td>
              <td>{t['bytes']:,} B</td>
              <td><audio controls loop preload="metadata" src="{r5_url}"></audio></td>
            </tr>
          </table>
          <div class="controls">
            <button type="button" onclick="toggleMono(this)">切换单声道折叠试听（当前：立体声）</button>
          </div>
        </section>""")

    html = f"""<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>Gate S-R5 试听对比：河洛配乐 R4 vs R5 立体声展宽</title>
<style>
  body {{ font-family: system-ui, -apple-system, "Segoe UI", sans-serif; background: #141311; color: #ece6da; max-width: 1080px; margin: 24px auto; padding: 0 20px; line-height: 1.5; }}
  h1 {{ font-weight: 500; letter-spacing: 0.04em; border-bottom: 1px solid #35302a; padding-bottom: 12px; }}
  .note {{ background: #1e1c18; border-left: 3px solid #c9a45c; padding: 12px 16px; margin-bottom: 20px; font-size: 14px; }}
  .card {{ background: #1b1a17; border: 1px solid #2e2a24; border-radius: 8px; padding: 16px; margin-bottom: 16px; }}
  .tag {{ font-size: 12px; color: #a79a82; font-weight: 400; margin-left: 8px; }}
  table {{ width: 100%; border-collapse: collapse; font-size: 13px; }}
  th, td {{ padding: 8px 10px; border-bottom: 1px solid #2a2620; text-align: left; vertical-align: middle; }}
  tr.r5 td {{ background: rgba(201, 164, 92, 0.08); }}
  audio {{ width: 240px; height: 34px; }}
  .controls {{ margin-top: 10px; }}
  button {{ background: #2c2720; color: #ece6da; border: 1px solid #4a4134; padding: 6px 12px; border-radius: 4px; cursor: pointer; }}
  button:hover {{ background: #3b342a; }}
</style>
</head>
<body>
  <h1>Gate S-R5 立体声展宽对比试听台（R4 vs R5）</h1>
  <div class="note">
    <strong>待人工签核</strong>：本页仅用于本地主观盲测，<strong>未写入</strong> <code>frontend/public/media/audio/music-r5/</code>，也未改动线上 <code>music-r4/</code>。<br>
    目标指标：<code>monoCorrelation ∈ [0.62, 0.84]</code>、单声道折叠损耗 <code>≤ 1.2 dB</code>、无削波、保留 <code>1.8s</code> 无缝循环。
  </div>
  {''.join(rows_html)}
<script>
const ctxs = new WeakMap();
function toggleMono(btn) {{
  const card = btn.closest('.card');
  const audios = card.querySelectorAll('audio');
  const toMono = btn.dataset.mono !== '1';
  btn.dataset.mono = toMono ? '1' : '0';
  btn.textContent = toMono ? '切换立体声（当前：单声道折叠）' : '切换单声道折叠试听（当前：立体声）';
  audios.forEach((el) => {{
    if (!ctxs.has(el)) {{
      const ac = new (window.AudioContext || window.webkitAudioContext)();
      const src = ac.createMediaElementSource(el);
      const merger = ac.createGain();
      merger.channelCount = 1;
      merger.channelCountMode = 'explicit';
      src.connect(merger);
      merger.connect(ac.destination);
      ctxs.set(el, {{ ac, src, merger }});
    }}
    const state = ctxs.get(el);
    state.ac.resume().catch(() => {{}});
    state.src.disconnect();
    if (toMono) {{
      state.src.connect(state.merger);
      state.merger.connect(state.ac.destination);
    }} else {{
      state.src.connect(state.ac.destination);
    }}
  }});
}}
</script>
</body>
</html>
"""
    out_html.write_text(html, encoding="utf-8")


def deploy_r5_production(r4_manifest: dict, web_dir: Path, exported: list[dict], total_bytes: int) -> None:
    R5_PROD_DIR.mkdir(parents=True, exist_ok=True)
    # Preserve R4 baseline copy inside ignored artifacts for offline A/B comparison
    r4_baseline_dir = R5_DIR / "r4-baseline"
    if R4_PROD_DIR.exists():
        r4_baseline_dir.mkdir(parents=True, exist_ok=True)
        for src in R4_PROD_DIR.glob("*-r4.m4a"):
            dst = r4_baseline_dir / src.name
            if not dst.exists():
                shutil.copy2(src, dst)

    license_source = R4_PROD_DIR if (R4_PROD_DIR / "LICENSE-CC0-1.0.txt").exists() else R5_PROD_DIR
    for lic in ("LICENSE-CC0-1.0.txt", "LICENSE-VCSL-CC0-1.0.txt"):
        src = license_source / lic
        dst = R5_PROD_DIR / lic
        if src.exists() and src.resolve() != dst.resolve():
            shutil.copy2(src, dst)

    prod_tracks = []
    for item in exported:
        src = web_dir / item["file"]
        dst = R5_PROD_DIR / item["file"]
        shutil.copy2(src, dst)
        prod_tracks.append({
            "id": item["id"],
            "title": item["title"],
            "file": item["file"],
            "url": f"/media/audio/music-r5/{item['file']}",
            "mimeType": "audio/mp4",
            "sampleRate": SR,
            "channels": 2,
            "headOffsetSamples": 0,
            "bytes": item["bytes"],
            "sha256": item["sha256"],
            "durationSeconds": item["durationSeconds"],
            "loop": item["loop"],
            "decoded": item["decoded"],
            "monoFoldLossDb": item["monoFoldLossDb"],
            "repeatBoundary": item["repeatBoundary"],
        })

    source_license = json.loads(json.dumps(r4_manifest["sourceLicense"]))
    source_license["urls"] = [
        "/media/audio/music-r5/LICENSE-CC0-1.0.txt",
        "/media/audio/music-r5/LICENSE-VCSL-CC0-1.0.txt",
    ]
    prod_manifest = {
        "schemaVersion": 1,
        "revision": "r5-approved-web-loop",
        "date": "2026-12-20",
        "description": "Approved R5 stereo-widened scene masters (CC0 VSCO 2 CE + VCSL Eastern accents, monoCorrelation 0.75-0.78, monoFoldLoss <= 0.78 dB), AAC 96 kbps self-contained loops.",
        "totalAudioBytes": total_bytes,
        "audioByteBudget": 6_000_000,
        "gainPolicy": r4_manifest.get("gainPolicy", "Original scene gains retained."),
        "sourceScoreSha256": digest(HERE / "score-r5-stereo.json"),
        "exportScriptSha256": digest(Path(__file__)),
        "encoder": r4_manifest.get("encoder", {}),
        "sourceLibraries": r4_manifest.get("sourceLibraries", []),
        "sourceLicense": source_license,
        "arrangement": r4_manifest.get("arrangement", ""),
        "samples": r4_manifest.get("samples", []),
        "tracks": prod_tracks,
    }
    (R5_PROD_DIR / "manifest.json").write_text(
        json.dumps(prod_manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    credits = """# 河洛展馆配乐 R5：立体声展宽版本来源与制作说明

《入馆·河洛晨光》《水岸·静读》《观器·温金》《温润·玉石》R5 为在 R4 原创 CC0 采样编排基础上的立体声像展宽母带版本，经声学客观指标与门禁签核后采用 **AAC (.m4a) 96 kbps, 44.1 kHz 双声道** 交付（4 首合计 `4,984,489` 字节，预算上限 `6,000,000` 字节；`monoCorrelation ∈ [0.7499, 0.7829]`，单声道折叠损耗 `≤ 0.773 dB`）。

## 乐器录音来源（全部 CC0 1.0 Universal）

1. **VS Chamber Orchestra: Community Edition (VSCO 2 CE)**
   - 仓库：`https://github.com/sgossner/VSCO-2-CE`（提交 `440300901dfe9275fd84e0b7763af1f8443ae62e`）
   - 署名：Sam Gossner / Versilian Studios；Simon Dalzell / Ivy Audio；Elan Hickler / Soundemote
   - 许可全文：[LICENSE-CC0-1.0.txt](./LICENSE-CC0-1.0.txt)
2. **Versilian Community Sample Library (VCSL)**
   - 仓库：`https://github.com/sgossner/VCSL`（提交 `c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e`）
   - 署名：Sam Gossner / Versilian Studios；VCSL Contributors
   - 许可全文：[LICENSE-VCSL-CC0-1.0.txt](./LICENSE-VCSL-CC0-1.0.txt)

> 诚实声明：R5 延续现代室内乐与 VCSL 声学采样（Hand Chimes、Dan Tranh、软槌金属琴/弱奏铜锣、木质边棱管）当代编排，不宣称古琴/编钟/箫实录或古代礼乐复原。

## 网页版本

四首文件为 44.1 kHz、双声道、96 kbit/s AAC-LC（MP4/M4A，`+faststart`），尾部与开头重叠 1.8 秒实现浏览器原生无缝循环，完整散列、CC0 样本溯源与声学测量见同目录 [manifest.json](./manifest.json)。
"""
    (R5_PROD_DIR / "CREDITS.md").write_text(credits, encoding="utf-8")
    print(f"Deployed R5 production assets to {R5_PROD_DIR} ({total_bytes} B)", flush=True)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, default=R5_DIR)
    parser.add_argument("--deploy-after-approval", action="store_true", help="Deploy validated R5 masters to frontend/public/media/audio/music-r5/.")
    args = parser.parse_args()

    r5_dir = args.input.resolve()
    web_dir = r5_dir / "web-export-r5"
    web_dir.mkdir(parents=True, exist_ok=True)

    rep = json.loads((r5_dir / "render-report-r5.json").read_text(encoding="utf-8"))
    base_manifest_path = (R4_PROD_DIR / "manifest.json") if (R4_PROD_DIR / "manifest.json").exists() else (R5_PROD_DIR / "manifest.json")
    r4_manifest = json.loads(base_manifest_path.read_text(encoding="utf-8"))

    exported = []
    total_bytes = 0
    for track in rep["tracks"]:
        tid = track["id"]
        scene_wav = r5_dir / track["scene"]["file"]
        _, orig = read_pcm(scene_wav)
        loop, loop_details = r3_export.make_loop(orig, TRIM_ENDS_R5[tid])
        out_m4a = web_dir / f"{tid}-r5.m4a"
        encode_aac_m4a(out_m4a, loop, track["title"], bit_rate=96_000)
        dec = decode_aac_m4a(out_m4a, len(loop))
        dec_m = r3_export.compact_metrics(measure(dec))
        fold_loss = round(mono_fold_loss_db(dec), 3)
        seam = r3_export.seam_metrics(dec)
        size = out_m4a.stat().st_size
        total_bytes += size
        if not (0.62 <= dec_m["monoCorrelation"] <= 0.84):
            raise RuntimeError(f"Encoded {tid} monoCorrelation out of range: {dec_m['monoCorrelation']}")
        if fold_loss > 1.2:
            raise RuntimeError(f"Encoded {tid} monoFoldLossDb > 1.2 dB: {fold_loss}")
        if dec_m["clippedSamples"] != 0 or dec_m["oversampledPeakDbtp"] > -3.0:
            raise RuntimeError(f"Encoded {tid} headroom check failed")
        exported.append({
            "id": tid,
            "title": track["title"],
            "file": out_m4a.name,
            "bytes": size,
            "sha256": digest(out_m4a),
            "durationSeconds": round(len(loop) / SR, 6),
            "loop": loop_details,
            "decoded": dec_m,
            "monoFoldLossDb": fold_loss,
            "repeatBoundary": seam,
        })
        print(
            f"Exported {out_m4a.name}: {size} B, corr={dec_m['monoCorrelation']:.4f}, "
            f"foldLoss={fold_loss:.3f}dB, LUFS={dec_m['integratedLufs']:.2f}, peak={dec_m['oversampledPeakDbtp']:.2f}dBTP",
            flush=True,
        )

    export_report = {
        "schemaVersion": 1,
        "revision": "r5-approved-web-loop" if args.deploy_after_approval else "r5-stereo-wide-audition",
        "status": "approved_and_deployed" if args.deploy_after_approval else "pending_gate_s_r5_user_approval",
        "totalAudioBytes": total_bytes,
        "audioByteBudget": 6_000_000,
        "tracks": exported,
    }
    (r5_dir / "export-report-r5.json").write_text(
        json.dumps(export_report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    if args.deploy_after_approval:
        deploy_r5_production(r4_manifest, web_dir, exported, total_bytes)
    compare_html = r5_dir / "compare-r4-vs-r5.html"
    build_compare_html(r4_manifest, exported, compare_html)
    print(f"Total R5 AAC size: {total_bytes} / 6000000 B; comparison page: {compare_html}", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
