"""Generate Gate S-3 interactive comparison HTML in artifacts/gate-s3-foley-compare/."""

from __future__ import annotations

import json
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
FOLEY_DIR = REPO_ROOT / "frontend/public/media/audio/foley"
IR_DIR = REPO_ROOT / "frontend/public/media/audio/ir"
AMB_DIR = REPO_ROOT / "frontend/public/media/audio/ambience"
OUT_DIR = REPO_ROOT / "artifacts/gate-s3-foley-compare"


def main() -> int:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    f_man = json.loads((FOLEY_DIR / "manifest.json").read_text(encoding="utf-8"))
    i_man = json.loads((IR_DIR / "manifest.json").read_text(encoding="utf-8"))
    a_man = json.loads((AMB_DIR / "manifest.json").read_text(encoding="utf-8"))

    foley_rows = "\n".join(
        f"<tr><td><code>{x['id']}</code></td><td>{x['title']}</td><td>{x['durationSeconds']}s</td><td>{x['bytes']:,} B</td>"
        f"<td><audio controls preload='metadata' src='../../frontend/public/media/audio/foley/{x['file']}'></audio></td></tr>"
        for x in f_man["items"]
    )
    pair_rows = "\n".join(
        f"<tr><td><code>{c}</code></td>"
        f"<td><audio controls preload='metadata' src='{c}-dry.wav'></audio></td>"
        f"<td><audio controls preload='metadata' src='{c}-darkroom-ir.wav'></audio></td></tr>"
        for c in ("click", "toggle", "awaken-bronze", "loupe-latch")
    )
    amb_rows = "\n".join(
        f"<tr><td><code>{x['id']}</code></td><td>{x['title']}</td><td>{x['integratedLufs']} LUFS</td><td>{x['bytes']:,} B</td>"
        f"<td><audio controls loop preload='metadata' src='../../frontend/public/media/audio/ambience/{x['file']}'></audio></td></tr>"
        for x in a_man["tracks"]
    )
    ir_rows = "\n".join(
        f"<tr><td><code>{x['id']}</code></td><td>{x['title']}</td><td>{x['durationSeconds']}s (RT60 {x['decaySeconds']}s)</td><td>{x['bytes']:,} B</td>"
        f"<td><audio controls preload='metadata' src='../../frontend/public/media/audio/ir/{x['file']}'></audio></td></tr>"
        for x in i_man["items"]
    )

    html = f"""<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>Gate S-3 试听台：CC0 Foley 干声 + 实时 IR + 无调性空气底噪</title>
<style>
  body {{ font-family: system-ui, -apple-system, "Segoe UI", sans-serif; background: #141311; color: #ece6da; max-width: 1080px; margin: 24px auto; padding: 0 20px; line-height: 1.5; }}
  h1, h2 {{ font-weight: 500; }}
  h1 {{ border-bottom: 1px solid #35302a; padding-bottom: 10px; }}
  .note {{ background: #1e1c18; border-left: 3px solid #c9a45c; padding: 12px 16px; margin-bottom: 18px; font-size: 14px; }}
  table {{ width: 100%; border-collapse: collapse; font-size: 13px; margin-bottom: 24px; background: #1b1a17; border: 1px solid #2e2a24; }}
  th, td {{ padding: 8px 10px; border-bottom: 1px solid #2a2620; text-align: left; vertical-align: middle; }}
  audio {{ width: 220px; height: 32px; }}
</style>
</head>
<body>
  <h1>Gate S-3 试听台：CC0 Foley + 分厅 IR + 空气底噪</h1>
  <div class="note">
    建议佩戴耳机试听。可先循环开启 <code>darkroom-air</code>（约 -40 LUFS）与线上《观器·温金》，再点击下方 Foley 干声 vs 暗房 IR 湿声对比质感。<br>
    线上背景参照：<audio controls loop preload="metadata" src="../../frontend/public/media/audio/music-r4/bronze-r4.m4a"></audio>
  </div>
  <h2>1. 核心音效对照（干声 vs 青铜暗房 IR 湿声）</h2>
  <table><tr><th>Cue</th><th>CC0 干声</th><th>叠加 bronze-darkroom IR</th></tr>{pair_rows}</table>
  <h2>2. 全部 13 条 Foley 干声（合计 {f_man['totalBytes']:,} / {f_man['byteBudget']:,} B）</h2>
  <table><tr><th>ID</th><th>说明</th><th>时长</th><th>体积</th><th>试听</th></tr>{foley_rows}</table>
  <h2>3. 3 段无调性展厅空气底噪（合计 {a_man['totalBytes']:,} / {a_man['byteBudget']:,} B）</h2>
  <table><tr><th>ID</th><th>说明</th><th>实测响度</th><th>体积</th><th>循环试听</th></tr>{amb_rows}</table>
  <h2>4. 3 档分厅脉冲响应 IR（合计 {i_man['totalBytes']:,} / {i_man['byteBudget']:,} B）</h2>
  <table><tr><th>ID</th><th>说明</th><th>参数</th><th>体积</th><th>试听</th></tr>{ir_rows}</table>
</body>
</html>
"""
    (OUT_DIR / "index.html").write_text(html, encoding="utf-8")
    print(f"Gate S-3 HTML saved: {OUT_DIR / 'index.html'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
