#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Inject a scripted demo sequence into apps/<slug>/App.js for video capture.

Plan file: scripts/demo_seeds/<slug>.json
{
  "seed":  [{"setter": "setSfm", "value": "400"}],
  "steps": [[ms, tab, scrollY], ...]
}

Applied only on the throwaway CI checkout, never in the shipped project.
"""
import json
import re
import sys
from pathlib import Path

app_dir = Path(sys.argv[1])
slug = app_dir.name
plan_path = Path(__file__).resolve().parent / "demo_seeds" / (slug + ".json")
if not plan_path.is_file():
    print("no demo plan for", slug, "- skipping")
    sys.exit(0)

plan = json.loads(plan_path.read_text(encoding="utf-8"))
seeds = plan.get("seed") or []
steps = plan.get("steps") or []
if not steps:
    print("empty demo plan for", slug)
    sys.exit(0)

app = app_dir / "App.js"
src = app.read_text(encoding="utf-8")

m = re.search(r"const \[tab, setTab\] = (?:React\.)?useState\('([^']+)'\);", src)
if not m:
    print("no tab state found in", app)
    sys.exit(1)

seed_code = ""
for s in seeds:
    setter = s.get("setter")
    if not setter:
        continue
    if not re.search(r"const \[[^\]]*,\s*" + re.escape(setter) + r"\]\s*=", src):
        print("skip unknown setter", setter)
        continue
    seed_code += "  __demoT.push(setTimeout(() => { try { %s(%s); } catch (e) {} }, 900));\n" % (
        setter, json.dumps(s.get("value", "")))

step_code = ""
for item in steps:
    ms, target, y = item[0], item[1], item[2] if len(item) > 2 else 0
    step_code += (
        "  __demoT.push(setTimeout(() => { try { setTab(%s);"
        " if (__demoScroll.current) __demoScroll.current.scrollTo({ y: %s, animated: true });"
        " } catch (e) {} }, %d));\n" % (json.dumps(target), y, ms)
    )

block = (
    "const __demoScroll = React.useRef(null);\n"
    "const __demoT = [];\n"
    "React.useEffect(() => {\n"
    + seed_code
    + step_code
    + "  return () => { __demoT.forEach(clearTimeout); };\n"
    "}, []);\n"
)

src = src[: m.end()] + "\n" + block + src[m.end():]

if "<ScrollView " in src:
    src = src.replace("<ScrollView ", "<ScrollView ref={__demoScroll} ", 1)
else:
    print("no ScrollView found in", app)
    sys.exit(1)

app.write_text(src, encoding="utf-8")
print("demo sequence injected into", app, "steps:", len(steps), "seeds:", len(seeds))
