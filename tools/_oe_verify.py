import sys
sys.path.insert(0, "C:/Users/Administrator/AppData/Local/Doubao/User Data/Default/.doubao/agent_mode/workspace/.user_skills/appstore-release-pipeline/scripts")
import asc
APP="6845392129"; VER="73b4f0c3-cb3b-47b5-9d17-d4bb4cc32bb3"
st,r=asc.api("GET", f"/v1/appStoreVersions/{VER}/appStoreVersionLocalizations?limit=10")
for x in r.get("data",[]):
    a=x["attributes"]; print("loc", a.get("locale"), "desc", len(a.get("description") or ""), "kw", len(a.get("keywords") or ""), "support", a.get("supportUrl"))
st,r=asc.api("GET", f"/v1/appInfos/cfa2fb66-6d74-42cf-b443-f0571a2df347/appInfoLocalizations?limit=10")
for x in r.get("data",[]):
    a=x["attributes"]; print("info", a.get("locale"), a.get("name"), "|", a.get("subtitle"), "|", a.get("privacyPolicyUrl"))
st,r=asc.api("GET", f"/v1/appStoreVersions/{VER}/appStoreReviewDetail")
print("review detail:", st, (r.get("data") or {}).get("attributes",{}).get("contactEmail"))
st,r=asc.api("GET", f"/v1/apps/{APP}/appPriceSchedules?limit=5")
print("price schedules:", [(d["id"]) for d in r.get("data",[])])
