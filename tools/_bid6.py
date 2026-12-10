import sys
sys.path.insert(0, "C:/Users/Administrator/AppData/Local/Doubao/User Data/Default/.doubao/agent_mode/workspace/.user_skills/appstore-release-pipeline/scripts")
import asc
apps = [("GestaCalc","com.lixing.gestacalc"),("ZoneExact","com.lixing.zoneexact"),
        ("TrayExact","com.lixing.trayexact"),("VaxPlan","com.lixing.vaxplan"),
        ("SaltMath","com.lixing.saltmath"),("BakeMath","com.lixing.bakemath")]
for name, bid in apps:
    st,r = asc.api("GET", f"/v1/bundleIds?filter[identifier]={bid}&limit=5")
    if st==200 and r.get("data"):
        print(name, "exists", r["data"][0]["id"]); continue
    st,r = asc.api("POST", "/v1/bundleIds", {"data":{"type":"bundleIds","attributes":{"identifier":bid,"name":name,"platform":"IOS"}}})
    print(name, st, (r.get("data") or {}).get("id") if st in (200,201) else str(r)[:200])
