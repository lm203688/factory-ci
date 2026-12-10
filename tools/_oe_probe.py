import sys, json
sys.path.insert(0, "C:/Users/Administrator/AppData/Local/Doubao/User Data/Default/.doubao/agent_mode/workspace/.user_skills/appstore-release-pipeline/scripts")
import asc
APP="6845392129"
st,r = asc.api("GET", f"/v1/apps/{APP}/appStoreVersions?limit=10")
print("versions", [(v["id"], v["attributes"].get("platform"), v["attributes"].get("versionString"), v["attributes"].get("appStoreState")) for v in r.get("data",[])])
st,r = asc.api("GET", f"/v1/apps/{APP}/appInfos?limit=10")
print("infos", [(i["id"], i["attributes"].get("state")) for i in r.get("data",[])])
st,r = asc.api("GET", f"/v1/apps/{APP}")
print("app", st, r["data"]["attributes"].get("name"), r["data"]["attributes"].get("sku"), r["data"]["attributes"].get("primaryLocale"))
