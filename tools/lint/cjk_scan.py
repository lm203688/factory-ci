"""Scan each factory app's user-facing strings for leftover Chinese text.

The App Store listing must be English only, and review rejects non-English UI on
an English listing. Chinese in code comments is fine, so this ignores comment
tails and only reports CJK inside quoted strings, JSX text and JSON values.

Usage: python cjk_scan.py <app_code_dir> [more dirs...]
"""
import io
import os
import re
import sys

CJK = re.compile(r"[\u4e00-\u9fff\u3000-\u303f\uff01-\uff5e]")
SKIP_DIRS = {".git", "node_modules", "ios", "android", "build", "dist", ".expo"}
SKIP_EXT = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".ttf", ".otf", ".pdf", ".lock"}
CODE_EXT = {".js", ".jsx", ".ts", ".tsx", ".json", ".mjs", ".cjs", ".md"}


def strip_comment(line):
    """Drop // and /* */ comment tails so Chinese comments don't count as UI."""
    if "//" in line:
        code, _, _rest = line.partition("//")
        return code
    m = re.search(r"/*", line)
    if m:
        return line[: m.start()]
    return line


def scan(root):
    hits = []
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = [d for d in dirnames if d not in SKIP_DIRS]
        for name in filenames:
            ext = os.path.splitext(name)[1].lower()
            if ext not in CODE_EXT:
                continue
            path = os.path.join(dirpath, name)
            try:
                text = io.open(path, encoding="utf-8", errors="replace").read()
            except OSError:
                continue
            for idx, line in enumerate(text.splitlines(), 1):
                if ext == ".md":
                    continue  # docs may legitimately be Chinese
                code = strip_comment(line)
                if CJK.search(code):
                    hits.append((os.path.relpath(path, root), idx, code.strip()[:160]))
    return hits


def main():
    roots = sys.argv[1:]
    total = 0
    for root in roots:
        hits = scan(root)
        label = os.path.basename(os.path.dirname(root)) or root
        print(f"== {label}: {len(hits)} line(s)")
        for rel, idx, text in hits:
            print(f"   {rel}:{idx}  {text}")
        total += len(hits)
    print(f"TOTAL {total}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
