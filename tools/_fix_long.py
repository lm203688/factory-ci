# -*- coding: utf-8 -*-
"""补跑三款超长字段（keywords / subtitle）"""
import sys
sys.path.insert(0, r"C:\Users\Administrator\AppData\Local\Doubao\User Data\Default\.doubao\agent_mode\workspace\.user_skills\appstore-release-pipeline\scripts")
import asc

FIX = [
    # app, info, ver, field, value
    ("6845403185", "9f6c67e8-2fd0-4e7f-b341-41dd994a1f07", "857c1973-81de-40b8-9d42-eddd7b2ffa0f",
     "keywords", "pet vaccine,dog vaccine,cat vaccine,deworming,booster,rabies,due date,pet health record"),
    ("6845403630", "626e29b5-6cc1-4e5f-890e-3b7c4e0a5a48", "e869d616-95fe-414b-b50c-5794d0dc5d3b",
     "subtitle", "Reef dosing & water change"),
    ("6845403970", "0d5470bb-0069-44bd-ba13-9fee3324edc2", "0b16dc98-c9ef-4935-9fbb-6057d01ba2a4",
     "keywords", "sourdough,bread baking,dough temperature,bulk fermentation,starter,proofing,baker percentage"),
]

for app, info, ver, field, val in FIX:
    print(f"--- {app} {field} len={len(val)}")
    if field == "keywords":
        st, r = asc.api("GET", f"/v1/appStoreVersions/{ver}/appStoreVersionLocalizations?limit=10")
        en = next((x for x in r.get("data", []) if x["attributes"].get("locale") == "en-US"), None)
        st2, r2 = asc.api("PATCH", f"/v1/appStoreVersionLocalizations/{en['id']}", {"data": {
            "type": "appStoreVersionLocalizations", "id": en["id"], "attributes": {"keywords": val}}})
        print("   patch", st2, "" if st2 == 200 else str(r2)[:300])
    else:
        st, r = asc.api("GET", f"/v1/appInfos/{info}/appInfoLocalizations?limit=10")
        en = next((x for x in r.get("data", []) if x["attributes"].get("locale") == "en-US"), None)
        st2, r2 = asc.api("PATCH", f"/v1/appInfoLocalizations/{en['id']}", {"data": {
            "type": "appInfoLocalizations", "id": en["id"], "attributes": {"subtitle": val}}})
        print("   patch", st2, "" if st2 == 200 else str(r2)[:300])
print("DONE")
