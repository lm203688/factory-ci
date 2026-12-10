import sys, json
sys.path.insert(0, "C:/Users/Administrator/AppData/Local/Doubao/User Data/Default/.doubao/agent_mode/workspace/.user_skills/appstore-release-pipeline/scripts")
import asc
for app in ["6838540197","6840349401"]:
    st,r = asc.api("GET", f"/v1/apps/{app}/appInfos?limit=10")
    for i in r.get("data",[]):
        st2,r2 = asc.api("GET", f"/v1/appInfos/{i['id']}/ageRatingDeclaration")
        if st2==200:
            a = r2["data"]["attributes"]
            print(app, i["id"], "STR_FIELDS:", {k:v for k,v in a.items() if isinstance(v,str) and k not in ("ageRatingOverride","ageRatingOverrideV2","koreaAgeRatingOverride","developerAgeRatingInfoUrl")})
