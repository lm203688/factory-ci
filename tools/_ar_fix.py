import sys, json
sys.path.insert(0, "C:/Users/Administrator/AppData/Local/Doubao/User Data/Default/.doubao/agent_mode/workspace/.user_skills/appstore-release-pipeline/scripts")
import asc
INFO="cfa2fb66-6d74-42cf-b443-f0571a2df347"
ENUM_NONE = ["alcoholTobaccoOrDrugUseOrReferences","contests","gamblingSimulated","gunsOrOtherWeapons",
 "medicalOrTreatmentInformation","profanityOrCrudeHumor","sexualContentGraphicAndNudity","sexualContentOrNudity",
 "horrorOrFearThemes","matureOrSuggestiveThemes","violenceCartoonOrFantasy",
 "violenceRealisticProlongedGraphicOrSadistic","violenceRealistic"]
SKIP = ("kidsAgeBand","gracRatingClassificationNumber","developerAgeRatingInfoUrl",
        "ageRatingOverride","ageRatingOverrideV2","koreaAgeRatingOverride")
st,r = asc.api("GET", f"/v1/appInfos/{INFO}/ageRatingDeclaration")
mine = r["data"]
attrs = {}
for k,v in mine["attributes"].items():
    if k in SKIP: continue
    if k in ENUM_NONE: attrs[k] = "NONE"
    elif isinstance(v,(bool,int)): attrs[k] = v
print("payload keys:", sorted(attrs.keys()))
st,r = asc.api("PATCH", f"/v1/ageRatingDeclarations/{mine['id']}", {"data":{"type":"ageRatingDeclarations","id":mine["id"],"attributes":attrs}})
print("ageRating patch:", st)
if st not in (200,201): print(str(r)[:800].replace("\n"," "))
