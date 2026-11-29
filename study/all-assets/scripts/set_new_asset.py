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
    STUDY.mkdir(parents=True, exist_ok=True)
    (STUDY / "new-asset.json").write_text(json.dumps({"new": new}, indent=2) + "\n", encoding="utf-8")
    print(f"OK: {new} has .blend, .glb and script; highlighted in study/all-assets/new-asset.json")


if __name__ == "__main__":
    main()
