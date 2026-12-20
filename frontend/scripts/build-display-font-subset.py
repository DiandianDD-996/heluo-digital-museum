#!/usr/bin/env python3
"""
构建河洛数字博物馆展示衬线字体子集 (Heluo Display Subset, SemiBold wght=600)
源字体：系统开源字体 Noto Serif SC Variable Font (SIL Open Font License 1.1)
目标文件：frontend/src/assets/fonts/heluo-display-semibold-subset.woff2
硬门禁：输出体积 <= 120,000 B (目标 80,000 - 115,000 B)，全站已知标题零缺字。

用法：
  python frontend/scripts/build-display-font-subset.py --dry-run
  python frontend/scripts/build-display-font-subset.py
"""

from __future__ import annotations

import argparse
import io
import re
import sys
from pathlib import Path

from fontTools.subset import Options, Subsetter
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

REPO_ROOT = Path(__file__).resolve().parents[2]
FONT_SOURCE = Path(r"C:\Windows\Fonts\NotoSerifSC-VF.ttf")
TARGET_WOFF2 = REPO_ROOT / "frontend" / "src" / "assets" / "fonts" / "heluo-display-semibold-subset.woff2"
HARD_BUDGET_BYTES = 120_000
TARGET_SAFE_BYTES = 115_000

# 仅保留 01-tokens.css unicode-range 覆盖范围内的字形，彻底剔除被屏蔽的冗余 ASCII
UNICODE_RANGES = (
    (0x00B7, 0x00B7),  # ·
    (0x2014, 0x2014),  # —
    (0x2018, 0x201D),  # ‘’“”
    (0x2026, 0x2026),  # …
    (0x3000, 0x303F),  # CJK 标点符号
    (0x4E00, 0x9FFF),  # CJK 统一表意文字
    (0xFF00, 0xFFEF),  # 全角字符
)

TITLE_KEY_RE = re.compile(
    r"(?:title|heading|subtitle|sub|name|seal|chop|quote|brand|story|stories|board|themes|"
    r"bag|visit|note|dateTitle|timeTitle|summary|submitted|emptyTitle|loadFailed|"
    r"unavailable|failure|closeTitle|booking|next|lead|exhibit|chapter|label|caption|poetic)"
    r"\w*\s*:\s*['\"`]([^'\"`\n]+)['\"`]",
    re.I,
)


def in_unicode_range(cp: int) -> bool:
    return any(low <= cp <= high for low, high in UNICODE_RANGES)


def strip_code_comments(text: str) -> str:
    text = re.sub(r"<!--.*?-->", "", text, flags=re.S)
    text = re.sub(r"/\*.*?\*/", "", text, flags=re.S)
    text = re.sub(r"(?m)^\s*//.*$", "", text)
    return text


def add_filtered(target: set[str], text: str) -> None:
    for ch in text:
        if in_unicode_range(ord(ch)):
            target.add(ch)


def collect_existing_cjk(font_path: Path) -> set[str]:
    chars: set[str] = set()
    if not font_path.exists():
        return chars
    tt = TTFont(str(font_path))
    for cp in tt.getBestCmap() or {}:
        if in_unicode_range(cp):
            chars.add(chr(cp))
    return chars


def collect_frontend_display_chars() -> set[str]:
    """抽取前台与共享组件内实际用于 h1/h2/.font-display 渲染的文本常量及标题键."""
    chars: set[str] = set()
    src_dir = REPO_ROOT / "frontend" / "src"
    candidates = [REPO_ROOT / "frontend" / "index.html"]
    for pattern in ("*.vue", "*.ts", "*.tsx"):
        for path in src_dir.rglob(pattern):
            if ".spec." in path.name or ".test." in path.name or "e2e" in path.parts:
                continue
            if "Admin" in path.name or "admin" in path.parts:
                continue
            candidates.append(path)

    for path in candidates:
        content = strip_code_comments(path.read_text(encoding="utf-8"))
        # 显式 h1/h2 或 font-display 节点内静态汉字
        for m in re.finditer(r"<h[12][^>]*>([\s\S]*?)</h[12]>", content):
            add_filtered(chars, m.group(1))
        for m in re.finditer(r'class="[^"]*font-display[^"]*"[^>]*>([\s\S]*?)</', content):
            add_filtered(chars, m.group(1))
        for m in re.finditer(r"<(?:blockquote|figcaption|title)[^>]*>([\s\S]*?)</", content):
            add_filtered(chars, m.group(1))
        # 脚本中用于标题/章题/印签/空状态的字典值
        for m in TITLE_KEY_RE.finditer(content):
            if len(m.group(1)) <= 40:
                add_filtered(chars, m.group(1))
    return chars


def collect_sql_display_chars() -> set[str]:
    """抽取后端 SQL、Java 初始化种子及文创编辑副本中馆藏文物、专题、3D 展项、商品与分类显示字符."""
    chars: set[str] = set()
    mig_dir = REPO_ROOT / "backend" / "src" / "main" / "resources" / "db" / "migration"
    seed_sources = [
        *sorted(mig_dir.glob("V*.sql")),
        REPO_ROOT / "backend" / "src" / "main" / "java" / "com" / "heluo" / "museum" / "config" / "BootstrapDataInitializer.java",
        REPO_ROOT / "backend" / "src" / "main" / "java" / "db" / "migration" / "V24__Separate_ding_from_jue.java",
        REPO_ROOT / "backend" / "src" / "main" / "resources" / "content" / "seed-editorial-copy.json",
    ]
    for source_file in seed_sources:
        if not source_file.exists():
            continue
        txt = source_file.read_text(encoding="utf-8")
        quote_pat = r"'((?:[^']|'')*)'" if source_file.suffix == ".sql" else r'["\']([^"\'\n]*)["\']'
        for m in re.finditer(quote_pat, txt):
            lit = m.group(1).replace("''", "'")
            if len(lit) <= 45:
                add_filtered(chars, lit)
            else:
                for line in lit.splitlines():
                    stripped = line.lstrip()
                    if stripped.startswith("#"):
                        add_filtered(chars, stripped)
    return chars


def build_subset_woff2(
    source_ttf: Path, chars: set[str], weight: float = 600.0
) -> tuple[bytes, int, list[str]]:
    vf = TTFont(str(source_ttf))
    cmap = vf.getBestCmap() or {}
    missing = sorted(ch for ch in chars if ord(ch) not in cmap)
    present_text = "".join(sorted(ch for ch in chars if ord(ch) in cmap))

    static_tt = instantiateVariableFont(vf, {"wght": weight})
    opts = Options(
        layout_features=["kern", "liga", "clig"],
        hinting=False,
        desubroutinize=True,
        drop_tables=["DSIG", "LTSH", "PCLT", "VDMX", "hdmx"],
    )
    subsetter = Subsetter(opts)
    subsetter.populate(text=present_text)
    subsetter.subset(static_tt)
    static_tt.flavor = "woff2"

    buf = io.BytesIO()
    static_tt.save(buf)
    return buf.getvalue(), len(static_tt.getBestCmap() or {}), missing


def main() -> int:
    parser = argparse.ArgumentParser(description="Build Heluo Display Subset WOFF2")
    parser.add_argument("--dry-run", action="store_true", help="Report size without writing target file")
    parser.add_argument("--print-chars", action="store_true", help="Print sorted character list")
    args = parser.parse_args()

    if not FONT_SOURCE.exists():
        print(f"ERROR: Source font not found: {FONT_SOURCE}", file=sys.stderr)
        return 2

    old_chars = collect_existing_cjk(TARGET_WOFF2)
    pub_chars = collect_frontend_display_chars()
    sql_chars = collect_sql_display_chars()
    extra_chars = set(
        "河洛数字博物馆洛阳东方考古与礼乐文明数字馆藏图录探索馆藏数字展厅三维文物展陈与斜射光检视"
        "预约参观线下入馆预约河洛文创博物文创与伴手礼观展手账观展通行档案编号未录·待考残简"
        "页面未找到未找到该页面返回首页一鼎之间微距观纹鼎耳云雷纹饕餮纹扉棱兽面纹典藏脉络三脉叙事"
        "青铜礼器玉石意象史前彩陶河图洛书参观须知文化专题推荐阅读已约时段我的订单我的观展手账画册"
        "入馆凭证核销码电子票据观展印记暂未登录注册账号创建账号忘记密码找回密码欢迎入馆青铜鼎处看点图版"
        "河图洛书之源商周青铜礼制中原文明数字档案洛笙智慧导览、。·—‘’“”…（）《》【】：；？！"
        "水鸟青铜雕塑概念展品为什么留白让一件展品更容易被看见把河流看成一条时间线河洛文化的年轻化阅读"
        "河流纹茶杯套装青铜意象数字材质图纹石板彩陶水纹罐河图玉璧河洛纹饰铜爵"
    )
    extra_chars = {c for c in extra_chars if in_unicode_range(ord(c))}
    selected = old_chars | pub_chars | sql_chars | extra_chars

    data, glyphs, missing = build_subset_woff2(FONT_SOURCE, selected)
    size_bytes = len(data)
    print(
        f"chars={len(selected)} (old={len(old_chars)}, pub_display={len(pub_chars)}, sql_display={len(sql_chars)}) | "
        f"glyphs={glyphs} | missing={len(missing)} | size={size_bytes:,} B"
    )
    if missing:
        print(f"WARNING missing in source: {''.join(missing)}")
    if args.print_chars:
        print("CHARS:", "".join(sorted(selected)))

    if args.dry_run:
        return 0

    if size_bytes > TARGET_SAFE_BYTES:
        print(
            f"ERROR: WOFF2 size {size_bytes} B exceeds safe budget {TARGET_SAFE_BYTES} B (hard cap {HARD_BUDGET_BYTES} B).",
            file=sys.stderr,
        )
        return 1

    TARGET_WOFF2.write_bytes(data)
    print(f"Wrote {TARGET_WOFF2} ({size_bytes:,} B)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
