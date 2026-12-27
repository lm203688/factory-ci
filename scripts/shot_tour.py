#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Inject a screenshot tour into apps/<slug>/App.js.

The app cycles its bottom tabs on a timer so a headless simulator capture loop
can photograph every screen without tapping. Applied only on a throwaway CI
checkout, never in the shipped project.

Handles both styles used across the factory apps:
  * `const [tab, setTab] = React.useState('x')` / `useState('x')`
  * tab arrays keyed by `id:` (TABS) or by `key:` (tabs)
"""
import json
import re
import sys
from pathlib import Path

app = Path(sys.argv[1]) / "App.js"
src = app.read_text(encoding="utf-8")

# Optional per-app seed: scripts/shot_seeds/<slug>.json maps a state setter name
# to the value it should receive, so screenshots show populated (not empty) lists.
seed_path = Path(__file__).resolve().parent / "shot_seeds" / (Path(sys.argv[1]).name + ".json")
seeds = {}
if seed_path.is_file():
    try:
        seeds = json.loads(seed_path.read_text(encoding="utf-8"))
    except Exception as exc:  # 坏种子不阻断出图
        print("seed parse failed:", exc)
        seeds = {}

m = re.search(r"const \[tab, setTab\] = (?:React\.)?useState\('([^']+)'\);", src)
if not m:
    print("no tab state found in", app)
    sys.exit(1)

initial = m.group(1)

# 1) prefer the tab array defined by the app itself
ids = []
arr = re.search(r"const (?:TABS|tabs)\s*=\s*\[(.*?)\n\s*\];", src, re.S)
if arr:
    body = arr.group(1)
    for hit in re.finditer(r"(?:id|key)\s*:\s*'([^']+)'", body):
        if hit.group(1) not in ids:
            ids.append(hit.group(1))

# 2) fall back to ids declared after the tab state (screen tables, pickers)
if not ids:
    tail = src[m.end():]
    for hit in re.finditer(r"\{\s*id:\s*'([^']+)'", tail):
        if hit.group(1) not in ids:
            ids.append(hit.group(1))

# 3) inline tuple tab bars: {[['loads','Loads'],['system','System']].map(([key, label]) => (
if not ids:
    tail = src[m.end():]
    mt = re.search(r"\]\s*\.map\(\s*\(\s*\[\s*[A-Za-z_]+", tail)
    if mt:
        seg = tail[max(0, mt.start() - 600): mt.start()]
        for hit in re.finditer(r"\['([A-Za-z0-9_-]+)'\s*,", seg):
            if hit.group(1) not in ids:
                ids.append(hit.group(1))

# Optional per-app override: scripts/shot_tours/<slug>.json with {"tabs": [...], "seed": {...}}
# wins over the heuristics above, for apps whose tab bar is not a TABS array
# (e.g. a local `items` array inside a Tabs component, where the fallback would
# otherwise collect unrelated `{ id: '...' }` objects and land on non-tab ids).
tour_path = Path(__file__).resolve().parent / "shot_tours" / (Path(sys.argv[1]).name + ".json")
if tour_path.is_file():
    try:
        tour = json.loads(tour_path.read_text(encoding="utf-8"))
        if isinstance(tour.get("tabs"), list):
            ids = [t for t in tour["tabs"] if isinstance(t, str)]
        if isinstance(tour.get("seed"), dict):
            seeds.update(tour["seed"])
    except Exception as exc:
        print("tour override parse failed:", exc)

if initial in ids:
    ids.remove(initial)
ids = [initial] + ids[:7]

if len(ids) < 2:
    print("no tab ids to tour in", app)
    sys.exit(1)

helper = "useEffect" if re.search(r"import React,\s*\{[^}]*useEffect", src) else "React.useEffect"

seed_lines = ""
for setter, value in (seeds or {}).items():
    if re.search(r"const \[[^\]]*,\s*" + re.escape(setter) + r"\]\s*=", src):
        seed_lines += (
            "  setTimeout(() => { try { " + setter + "(" + json.dumps(value, ensure_ascii=False) + "); } catch (e) {} }, 1200);\n"
        )

block = (
    "\n" + helper + "(() => {\n"
    "  const __shotIds = " + json.dumps(ids) + ";\n"
    "  let __shotAt = 0;\n"
    + seed_lines +
    "  const __shotTimer = setInterval(() => {\n"
    "    __shotAt = (__shotAt + 1) % __shotIds.length;\n"
    "    setTab(__shotIds[__shotAt]);\n"
    "  }, 9000);\n"
    "  return () => clearInterval(__shotTimer);\n"
    "}, []);\n"
)

src = src[: m.end()] + block + src[m.end():]
app.write_text(src, encoding="utf-8")
print("tour injected into", app, "tabs:", ids, "seeds:", list((seeds or {}).keys()))
