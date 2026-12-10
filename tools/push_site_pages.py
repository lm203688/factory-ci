# -*- coding: utf-8 -*-
"""把上架包里的 support/privacy 页推到 lm203688/followdeck-site"""
import base64, json, subprocess, os

ROOT = r"C:\Users\Administrator\Desktop\AppGallery\工厂\上架包"
REPO = "lm203688/followdeck-site"
SLUGS = ["gestacalc", "zoneexact", "trayexact", "vaxplan", "saltmath", "bakemath"]


def gh(*args):
    r = subprocess.run(["gh"] + list(args), capture_output=True, text=True, encoding="utf-8")
    return r.returncode, (r.stdout or "") + (r.stderr or "")


def existing(name):
    code, out = gh("api", f"repos/{REPO}/contents/{name}")
    if code == 0:
        try:
            return json.loads(out).get("sha")
        except Exception:
            return None
    return None


for slug in SLUGS:
    for kind in ("support", "privacy"):
        local = os.path.join(ROOT, slug, kind + ".html")
        remote = f"{slug}-{kind}.html"
        with open(local, "rb") as f:
            b64 = base64.b64encode(f.read()).decode()
        args = ["api", "--method", "PUT", f"repos/{REPO}/contents/{remote}",
                "-f", f"message=add {remote}", "-f", f"content={b64}"]
        sha = existing(remote)
        if sha:
            args += ["-f", f"sha={sha}"]
        code, out = gh(*args)
        print(("OK  " if code == 0 else "FAIL") + f" {remote}")
        if code != 0:
            print("    ", out[:300])
print("DONE")
