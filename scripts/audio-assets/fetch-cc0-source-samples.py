"""Fetch and SHA-256 verify the 51 pinned CC0 WAV source samples from music-r4/manifest.json.

Downloads into the git-ignored local directory artifacts/music-audition-2026-09-27/
preserving the exact folder split expected by scripts/music-audition/render-r4.py:
  - source-samples/      (VSCO 2 CE, 20 files + manifest.json + LICENSE-CC0-1.0.txt)
  - source-samples-r4/   (VCSL,       31 files + manifest.json + LICENSE-CC0-1.0.txt)

Never bypasses SHA-256 verification. If any sample fails due to network issues,
reports the exact failure and exits non-zero.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
import urllib.error
import urllib.request
from pathlib import Path


REPO_ROOT = Path(__file__).resolve().parents[2]
MANIFEST_PATH = REPO_ROOT / "frontend/public/media/audio/music-r4/manifest.json"
VSCO_LIC_SRC = REPO_ROOT / "frontend/public/media/audio/music-r4/LICENSE-CC0-1.0.txt"
VCSL_LIC_SRC = REPO_ROOT / "frontend/public/media/audio/music-r4/LICENSE-VCSL-CC0-1.0.txt"
DEFAULT_OUT = REPO_ROOT / "artifacts/music-audition-2026-09-27"
VSCO_COMMIT = "440300901dfe9275fd84e0b7763af1f8443ae62e"
VCSL_COMMIT = "c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e"


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest().lower()


def sha256_file(path: Path) -> str:
    return sha256_bytes(path.read_bytes())


def download(url: str, timeout: float = 45.0) -> bytes:
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "Heluo-Digital-Museum-CC0-Sample-Fetcher/1.0"},
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUT)
    parser.add_argument("--verify-only", action="store_true")
    parser.add_argument("--timeout", type=float, default=45.0)
    args = parser.parse_args()

    out_dir = args.output.resolve()
    vsco_dir = out_dir / "source-samples"
    vcsl_dir = out_dir / "source-samples-r4"
    vsco_dir.mkdir(parents=True, exist_ok=True)
    vcsl_dir.mkdir(parents=True, exist_ok=True)

    r4_manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    samples = r4_manifest["samples"]
    source_libs = {lib["sampleCommit"]: lib for lib in r4_manifest["sourceLibraries"]}

    # Copy CC0 license texts into local cache folders
    (vsco_dir / "LICENSE-CC0-1.0.txt").write_bytes(VSCO_LIC_SRC.read_bytes())
    (vcsl_dir / "LICENSE-CC0-1.0.txt").write_bytes(VCSL_LIC_SRC.read_bytes())

    vsco_entries = []
    vcsl_entries = []
    failed = []
    downloaded = 0
    reused = 0

    for idx, sample in enumerate(samples, 1):
        commit = sample["sourceCommit"]
        if commit == VSCO_COMMIT:
            target_root = vsco_dir
            bucket = vsco_entries
        elif commit == VCSL_COMMIT:
            target_root = vcsl_dir
            bucket = vcsl_entries
        else:
            failed.append({"index": idx, "sourcePath": sample["sourcePath"], "error": f"Unknown commit {commit}"})
            continue

        rel_path = sample["sourcePath"]
        dest = (target_root / rel_path).resolve()
        if not dest.is_relative_to(target_root.resolve()):
            failed.append({"index": idx, "sourcePath": rel_path, "error": "Path escapes target root"})
            continue

        expected_sha = sample["sha256"].lower()
        ok = False
        if dest.exists():
            actual = sha256_file(dest)
            if actual == expected_sha:
                reused += 1
                ok = True
            elif args.verify_only:
                failed.append({"index": idx, "sourcePath": rel_path, "error": f"SHA-256 mismatch: {actual}"})
                continue

        if not ok:
            if args.verify_only:
                failed.append({"index": idx, "sourcePath": rel_path, "error": "Missing local file"})
                continue
            try:
                data = download(sample["sourceUrl"], timeout=args.timeout)
                actual = sha256_bytes(data)
                if actual != expected_sha:
                    failed.append({
                        "index": idx,
                        "sourcePath": rel_path,
                        "url": sample["sourceUrl"],
                        "error": f"SHA-256 mismatch (expected {expected_sha}, got {actual})",
                    })
                    print(f"[{idx:02d}/{len(samples)}] FAIL hash {rel_path}", flush=True)
                    continue
                dest.parent.mkdir(parents=True, exist_ok=True)
                dest.write_bytes(data)
                downloaded += 1
                print(f"[{idx:02d}/{len(samples)}] OK   {len(data):>9} B  {rel_path}", flush=True)
            except (urllib.error.URLError, TimeoutError, OSError) as exc:
                failed.append({
                    "index": idx,
                    "sourcePath": rel_path,
                    "url": sample["sourceUrl"],
                    "error": str(exc),
                })
                print(f"[{idx:02d}/{len(samples)}] FAIL net  {rel_path}: {exc}", flush=True)
                continue

        entry = dict(sample)
        entry["relativePath"] = rel_path
        entry["bytes"] = dest.stat().st_size
        bucket.append(entry)

    # Write local manifests matching render-r4.py Sampler expectations
    (vsco_dir / "manifest.json").write_text(
        json.dumps({"library": source_libs[VSCO_COMMIT], "samples": vsco_entries}, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    (vcsl_dir / "manifest.json").write_text(
        json.dumps({"library": source_libs[VCSL_COMMIT], "samples": vcsl_entries}, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )

    report = {
        "totalExpected": len(samples),
        "verified": len(vsco_entries) + len(vcsl_entries),
        "downloaded": downloaded,
        "reused": reused,
        "vscoCount": len(vsco_entries),
        "vcslCount": len(vcsl_entries),
        "failedCount": len(failed),
        "failed": failed,
    }
    (out_dir / "fetch-report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False, indent=2), flush=True)
    return 0 if not failed else 1


if __name__ == "__main__":
    raise SystemExit(main())
