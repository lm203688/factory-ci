import sys
sys.path.insert(0, "C:/Users/Administrator/AppData/Local/Doubao/User Data/Default/.doubao/agent_mode/workspace/.user_skills/appstore-release-pipeline/scripts")
import asc
st,r = asc.api("GET", "/v1/apps?limit=30&fields[apps]=name,bundleId,sku")
for d in r.get("data",[]):
    print(d["id"], d["attributes"].get("name"), d["attributes"].get("sku"))
