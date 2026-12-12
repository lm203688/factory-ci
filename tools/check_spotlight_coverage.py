#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
G201 · Spotlight 非空壳检查（提审前必跑）

规则来源：rules/立项闸门-v2.md 第四节。
manifest 里声明了 AppEntity 不等于系统能搜到：实体必须有「落盘来源 + 索引同步」两件套，
否则 Spotlight 面永远是空的。

判定（逐个 app 目录）：
  1. aiSurfaces.entities 为空 → PASS（动作层），不要求 Spotlight
  2. aiSurfaces.spotlight === false → PASS（豁免：纯计算器不落盘，走动作层）
  3. 有实体且 spotlight 为 true → 必须同时满足：
     a. src/spotlight.js 存在且含 syncSpotlight
     b. App.js 里有 syncSpotlight( 调用点
     c. 代码里有落盘写入（AsyncStorage.setItem 或 saveState）
  4. 有实体但缺上述任一 → FAIL(G201)：提审前必须补齐，或把 spotlight 置 false

用法：python tools/check_spotlight_coverage.py [--src <apps 目录>]
"""
import argparse
import json
import re
from pathlib import Path

SRC_DEFAULT = Path(__file__).resolve().parents[1] / "apps"


def read(p: Path) -> str:
    try:
        return p.read_text(encoding="utf-8", errors="ignore")
    except FileNotFoundError:
        return ""


def check_app(app: Path) -> tuple[str, str]:
    manifest = app / "src" / "manifest.json"
    if not manifest.exists():
        return "SKIP", "无 src/manifest.json"
    try:
        data = json.loads(read(manifest))
    except json.JSONDecodeError:
        return "FAIL", "manifest.json 不是合法 JSON"

    surfaces = data.get("aiSurfaces") or {}
    entities = surfaces.get("entities") or []
    intents = surfaces.get("intents") or []
    if not entities:
        return "PASS", f"实体 0，走动作层（Intent {len(intents)} 条），不要求 Spotlight"
    if surfaces.get("spotlight") is False:
        return "PASS", f"豁免（aiSurfaces.spotlight=false）：实体 {len(entities)} 个不进索引，走动作层"

    app_js = read(app / "App.js")
    spot_js = read(app / "src" / "spotlight.js")
    persist = bool(re.search(r"AsyncStorage\.setItem|saveState\(", app_js))
    if not persist:
        for extra in (app / "src").glob("*.js"):
            if re.search(r"AsyncStorage\.setItem", read(extra)):
                persist = True
                break

    problems = []
    if "syncSpotlight" not in spot_js:
        problems.append("缺 src/spotlight.js 或其中没有 syncSpotlight")
    if "syncSpotlight(" not in app_js:
        problems.append("App.js 没有调用 syncSpotlight")
    if not persist:
        problems.append("全 App 没有落盘写入（宁可不声明实体，也不要挂空壳）")

    if problems:
        return "FAIL", f"实体 {len(entities)} 个但 " + "；".join(problems)
    return "PASS", f"实体 {len(entities)} 个，已接线（落盘 + 同步）"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", default=str(SRC_DEFAULT))
    args = ap.parse_args()
    root = Path(args.src)
    rows = [(*[app.name], *check_app(app)) for app in sorted(p for p in root.iterdir() if p.is_dir())] if root.is_dir() else []

    width = max(len(r[0]) for r in rows) if rows else 8
    fails = 0
    for name, status, note in rows:
        if status == "FAIL":
            fails += 1
        print(f"{name.ljust(width)}  {status:5}  {note}")
    print(
        f"\n合计 {len(rows)} 款：PASS {sum(1 for r in rows if r[1] == 'PASS')} / "
        f"FAIL {fails} / SKIP {sum(1 for r in rows if r[1] == 'SKIP')}"
    )
    raise SystemExit(1 if fails else 0)


if __name__ == "__main__":
    main()
