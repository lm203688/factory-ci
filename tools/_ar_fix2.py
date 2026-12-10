import sys, json
sys.path.insert(0, "C:/Users/Administrator/AppData/Local/Doubao/User Data/Default/.doubao/agent_mode/workspace/.user_skills/appstore-release-pipeline/scripts")
import asc
INFO="cfa2fb66-6d74-42cf-b443-f0571a2df347"
BOOL=["datingAndRelationships","messagingAndChat","gambling","parentalControls","advertising",
 "healthOrWellnessTopics","unrestrictedWebAccess","sharedLocation","lootBox","socialMedia",
 "ageAssurance","userGeneratedContent","socialMediaAgeRestricted"]
SKIP=("kidsAgeBand","gracRatingClassificationNumber","developerAgeRatingInfoUrl",
      "ageRatingOverride","ageRatingOverrideV2","koreaAgeRatingOverride")
st,r=asc.api("GET", f"/v1/appInfos/{INFO}/ageRatingDeclaration")
decl=r["data"]; rid=decl["id"]
attrs={}
for k,v in decl["attributes"].items():
    if k in SKIP: continue
    attrs[k] = False if k in BOOL else "NONE"
st,r=asc.api("PATCH", f"/v1/ageRatingDeclarations/{rid}", {"data":{"type":"ageRatingDeclarations","id":rid,"attributes":attrs}})
print("ageRating:", st)
if st not in (200,201): print(str(r)[:900].replace("\n"," "))
