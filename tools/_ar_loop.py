import sys, json, re
sys.path.insert(0, "C:/Users/Administrator/AppData/Local/Doubao/User Data/Default/.doubao/agent_mode/workspace/.user_skills/appstore-release-pipeline/scripts")
import asc
INFO="cfa2fb66-6d74-42cf-b443-f0571a2df347"
SKIP=("kidsAgeBand","gracRatingClassificationNumber","developerAgeRatingInfoUrl",
      "ageRatingOverride","ageRatingOverrideV2","koreaAgeRatingOverride")
st,r=asc.api("GET", f"/v1/appInfos/{INFO}/ageRatingDeclaration")
decl=r["data"]; rid=decl["id"]
attrs={k:v for k,v in decl["attributes"].items() if k not in SKIP}
# 已知新版枚举一律先置 NONE，布尔保持
for k,v in list(attrs.items()):
    if isinstance(v,bool): attrs[k]=v
    else: attrs[k]="NONE"
for attempt in range(6):
    st=r=None
    st,resp=asc.api("PATCH", f"/v1/ageRatingDeclarations/{rid}", {"data":{"type":"ageRatingDeclarations","id":rid,"attributes":attrs}})
    print("attempt",attempt,"status",st)
    if st in (200,201):
        print("OK"); break
    body = resp if isinstance(resp,dict) else json.loads(resp)
    errs = body.get("errors",[])
    changed=False
    for e in errs:
        ptr=e.get("source",{}).get("pointer","")
        name=ptr.split("/")[-1]
        code=e.get("code","")
        if code=="ENTITY_ERROR.ATTRIBUTE.REQUIRED" and name:
            attrs[name]="NONE"; changed=True
        else:
            print("  unhandled:", code, "|", e.get("detail"))
    if not changed: break
print("final attrs:", len(attrs))
