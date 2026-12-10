#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Inject a screenshot tour into apps/<slug>/App.js.

The app cycles its bottom tabs on a timer so a headless simulator capture
loop can photograph every screen without tapping. Guarded by the presence of
the CI marker file `--shot-tour` argument? No: the patch is applied only in CI
on a throwaway checkout, never in the shipped project.
"""
import json
import re
import sys
from pathlib import Path

app = Path(sys.argv[1]) / "App.js"
src = app.read_text(encoding="utf-8")

m = re.search(r"const \[tab, setTab\] = React\.useState\('([^']+)'\);", src)
if not m:
    print("no tab state found in", app)
    sys.exit(1)

initial = m.group(1)
ids = []
for hit in re.finditer(r"\{\s*id:\s*'([^']+)'", src):
    v = hit.group(1)
    if v not in ids:
        ids.append(v)
if initial not in ids:
    ids.insert(0, initial)
ids = ids[:8]

block = (
    "\nReact.useEffect(() => {\n"
    "  const __shotIds = " + json.dumps(ids) + ";\n"
    f"  let __shotAt = __shotIds.indexOf('{initial}');\n"
    "  const __shotTimer = setInterval(() => {\n"
    "    __shotAt = (__shotAt + 1) % __shotIds.length;\n"
    "    setTab(__shotIds[__shotAt]);\n"
    "  }, 9000);\n"
    "  return () => clearInterval(__shotTimer);\n"
    "}, []);\n"
)

src = src[: m.end()] + block + src[m.end():]
app.write_text(src, encoding="utf-8")
print("tour injected into", app, "tabs:", ids)
