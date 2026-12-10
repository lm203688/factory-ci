# -*- coding: utf-8 -*-
"""下载七款图标 → assets/icon.png（1024，无 alpha）"""
import os, sys, urllib.request

MAP = {
 "overtimeexact": "https://aka.doubaocdn.com/s/Yj4nJkiCM4",
 "gestacalc":    "https://aka.doubaocdn.com/s/OQEspvWFf7",
 "zoneexact":    "https://aka.doubaocdn.com/s/oYTYUEwxY7",
 "trayexact":    "https://aka.doubaocdn.com/s/suigQLLWfM",
 "vaxplan":      "https://aka.doubaocdn.com/s/zrUVmTS8Rw",
 "saltmath":     "https://aka.doubaocdn.com/s/X8jEqFXM65",
 "bakemath":     "https://aka.doubaocdn.com/s/CzUvjBYW8V",
}
ROOT = r"C:\Users\Administrator\Desktop\AppGallery\工厂\examples"

try:
    from PIL import Image
except ImportError:
    os.system(sys.executable + " -m pip install --quiet pillow")
    from PIL import Image

for slug, url in MAP.items():
    tmp = os.path.join(ROOT, slug, "_icon_src.png")
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=60) as r, open(tmp, "wb") as f:
        f.write(r.read())
    im = Image.open(tmp).convert("RGB").resize((1024, 1024), Image.LANCZOS)
    d = os.path.join(ROOT, slug, "assets")
    os.makedirs(d, exist_ok=True)
    out = os.path.join(d, "icon.png")
    im.save(out, "PNG")
    os.remove(tmp)
    print(slug, im.size, im.mode, os.path.getsize(out))
print("DONE")
