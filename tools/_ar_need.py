import sys, json
sys.path.insert(0, "C:/Users/Administrator/AppData/Local/Doubao/User Data/Default/.doubao/agent_mode/workspace/.user_skills/appstore-release-pipeline/scripts")
import asc
INFO="cfa2fb66-6d74-42cf-b443-f0571a2df347"
st,r = asc.api("GET", f"/v1/appInfos/{INFO}/ageRatingDeclaration")
mine = r["data"]
st,r = asc.api("PATCH", f"/v1/ageRatingDeclarations/{mine['id']}", {"data":{"type":"ageRatingDeclarations","id":mine["id"],"attributes":{}}})
for e in r.get("errors",[]):
    print(e.get("detail"), "|", e.get("source",{}).get("pointer"))
