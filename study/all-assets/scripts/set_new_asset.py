"""Mark the new/changed asset in the scale-comparison study and verify its deliverables.

Usage (from anywhere):  python study/all-assets/scripts/set_new_asset.py --new <slug>
1. Checks that assets/models/<slug>/ contains <slug>.blend, <slug>.glb (both non-empty)
   and at least one non-empty .py in scripts/. Exits with code 1 if anything is missing,
   so the model is not "done" until all three files are in its own folder.
2. Writes study/all-assets/new-asset.json. The Vite page picks up every
   assets/models/<slug>/<slug>.glb automatically and highlights <slug>.
Also lists other model folders that are incomplete (warning only).
View: cd study/all-assets && npm install && npm run dev
"""
import argparse
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
MODELS = ROOT / "assets" / "models"
STUDY = ROOT / "study" / "all-assets"


def missing(slug):
    d = MODELS / slug
    out = []
    for f in (d / f"{slug}.blend", d / f"{slug}.glb"):
        if not f.is_file() or f.stat().st_size == 0:
            out.append(str(f.relative_to(ROOT)))
    scripts = [p for p in (d / "scripts").glob("*.py") if p.stat().st_size > 0]
    if not scripts:
        out.append(f"assets/models/{slug}/scripts/*.py")
    return out


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--new", required=True, help="slug (folder name) of the new/changed model")
    new = p.parse_args().new
    for d in sorted(x for x in MODELS.iterdir() if x.is_dir() and x.name != new):
        m = missing(d.name)
        if m:
            print(f"warning: model '{d.name}' is incomplete, missing: {', '.join(m)}")
    m = missing(new)
    if m:
        print(f"ERROR: model '{new}' is incomplete. Missing: {', '.join(m)}", file=sys.stderr)
        print(f"Save the .blend and .glb inside assets/models/{new}/ and the script in its scripts/ folder.", file=sys.stderr)
        sys.exit(1)
    # the GLB is stored meshopt-compressed (spec/tech-stack.md, "Modellek tömörítése"); a fresh Blender export is not
    compress = ROOT / "game" / "scripts" / "compressModels.mjs"
    if not (ROOT / "game" / "node_modules" / "meshoptimizer").is_dir():
        print("ERROR: game/node_modules is missing: run 'npm --prefix game install', then this again", file=sys.stderr)
        sys.exit(1)
    r = subprocess.run(["node", str(compress), new], cwd=ROOT / "game", capture_output=True, text=True, encoding="utf-8")
    if r.returncode != 0:
        print(f"ERROR: compressing {new}.glb failed:\n{r.stderr}", file=sys.stderr)
        sys.exit(1)
    print(r.stdout.strip().splitlines()[-1] if r.stdout.strip() else "compressModels: no output")
    STUDY.mkdir(parents=True, exist_ok=True)
    (STUDY / "new-asset.json").write_text(json.dumps({"new": new}, indent=2) + "\n", encoding="utf-8")
    print(f"OK: {new} has .blend, .glb (compressed) and script; highlighted in study/all-assets/new-asset.json")


if __name__ == "__main__":
    main()
