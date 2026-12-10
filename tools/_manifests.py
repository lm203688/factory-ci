import json, glob, os
base = r"C:\Users\Administrator\Desktop\AppGallery\工厂\manifests"
for f in sorted(glob.glob(os.path.join(base, "*.json"))):
    d = json.load(open(f, encoding="utf-8"))
    print(os.path.basename(f), "|", d.get("displayName"), "|", d.get("bundleId"), "|", d.get("category"), "|", (d.get("price") or {}).get("usd"))
