import sys
sys.path.insert(0, "C:/Users/Administrator/AppData/Local/Doubao/User Data/Default/.doubao/agent_mode/workspace/.user_skills/appstore-release-pipeline/scripts")
import asc
for iid,label in [("cfa2fb66-6d74-42cf-b443-f0571a2df347","MINE"),("90184309-1417-4bb8-a96d-6e228a84bcb2","REF")]:
    st,r = asc.api("GET", f"/v1/appInfos/{iid}/ageRatingDeclaration")
    a = r["data"]["attributes"]
    print(label, {k: v for k, v in a.items() if isinstance(v, str)})
