# -*- coding: utf-8 -*-
"""OvertimeExact · ASC 元数据装配（可复制到其余六款，改常量与文案即可）"""
import sys
sys.path.insert(0, r"C:\Users\Administrator\AppData\Local\Doubao\User Data\Default\.doubao\agent_mode\workspace\.user_skills\appstore-release-pipeline\scripts")
import asc

APP  = "6845392129"
INFO = "cfa2fb66-6d74-42cf-b443-f0571a2df347"
VER  = "73b4f0c3-cb3b-47b5-9d17-d4bb4cc32bb3"
REF_INFO = "90184309-1417-4bb8-a96d-6e228a84bcb2"   # PilotCalc 4+
SUPPORT = "https://lm203688.github.io/followdeck-site/overtimeexact-support.html"
PRIVACY = "https://lm203688.github.io/followdeck-site/overtimeexact-privacy.html"

SUBTITLE = "Shift pay & paycheck audit"
PROMO = "Log the shift, see the expected pay, and check the stub line by line - on device, one purchase, no account."
KEYWORDS = "overtime,payslip,shift tracker,paycheck,wage,hourly,night differential,weighted rate,time card,audit"
DESC = """OvertimeExact works out what a shift should pay and shows you where a paycheck falls short. Built for nurses on 8/80 schedules, warehouse and plant crews, and anyone paid hourly with night or weekend differentials.

WHY OVERTIMEEXACT
- Log a shift in seconds. Start, end and unpaid break, plus the hours that carry a differential.
- See the expected amount, not just hours. Straight time up to the threshold, overtime beyond it, and a blended regular rate when a week mixes rates, shift pay or bonuses.
- Audit the stub. Enter the gross amount you were paid and get the difference per shift, per line.
- Choose the rule set. Federal 40-hour, California daily and seventh-day, the 8/80 hospital schedule, Nevada, Alaska, Colorado over 12 hours, or your own daily and weekly thresholds.
- Built into Apple. Shortcuts and App Intents to log a shift, check a period or audit a paycheck; a widget for the next payday total; a Control Center control; a Live Activity that fires at the overtime threshold; and share-sheet intake for a paycheck screenshot or PDF.
- Private by design. Every amount is computed on device by a fixed rule engine; no account, no backend, no subscription.

FOR WHO
Nurses and hospital staff on 8/80 or 12-hour rotations, warehouse, plant and logistics crews on differentials, gig and contract workers paid hourly, and anyone who has opened a stub and suspected the overtime line was short.

HOW IT WORKS
Open the app and add a job with its hourly rate. Each shift records start, end, unpaid break and any differential hours. The engine returns the expected gross for the shift and for the period, including overtime at the right threshold and a weighted regular rate where premium hours apply. When a paycheck arrives, enter the gross paid for the period; the audit lists the gap shift by shift with the hours and rate that produced each line.

WHAT IT DOES NOT DO
OvertimeExact is a calculator and record keeper for your own hours. It does not run payroll, file taxes, move money, contact an employer, manage a team or decide whether a gap is a legal violation. The rule sets are calculation presets, not legal advice.

PRIVACY
Shifts, rates and paycheck records stay on your device. There is no account and no sync backend, and attachments never leave the app sandbox. Where Apple Intelligence is available, an on-device model may explain a difference in words; it never creates or changes an amount. The privacy policy is linked on this product page."""

NOTES = """Purpose and target audience: OvertimeExact is a local-first calculator for hourly and shift workers. It computes what a shift and a pay period should pay under a chosen rule set, then compares that figure with a recorded paycheck gross and shows the difference line by line. Target users: nurses and hospital staff on 8/80 or 12-hour rotations, warehouse, plant and logistics crews on shift differentials, hourly contractors and gig workers.

How to access the main features: No sign-in, password, account or demo credentials are required. On first launch the app seeds a sample job and a few shifts. Typical flow: add a job and hourly rate, log a shift (start, end, unpaid break, differential hours), open the period total, then audit a paycheck by entering the gross amount paid for the period to see the gap per shift.

Rule sets: federal 40-hour overtime, California daily overtime and seventh-day rules, the 8/80 hospital schedule, Nevada daily overtime, Alaska daily overtime, Colorado daily overtime over 12 hours, plus a custom rule set with user-entered thresholds. All amounts come from a deterministic on-device engine with fixed test cases; no model generates money.

External services: The app has no backend, no account system, no data provider and no payment processor. There are no in-app purchases, subscriptions or ads; it is a one-time purchase. Feedback is composed as a system mail draft the user chooses to send. On supported devices with Apple Intelligence, an on-device Foundation Model may write an explanation of a difference already computed; nothing is sent to a remote or third-party AI service and no API key is used. The linked support and privacy pages are static GitHub Pages sites that collect no data. Non-exempt encryption: no.

Regional differences: Availability excludes mainland China; all other regions see the same feature set, with no region-specific paywall or content.

Regulated industries: The app provides calculation and record keeping only. It is not payroll software, does not file taxes, does not move money and does not provide legal or tax advice.

Review recording: No recording is attached to this submission. Automation cannot drive taps or the keyboard in this build's capture environment, so the flows above are described rather than filmed. All data shown is the fictional sample content seeded on first launch."""


def show(st, r, label):
    print(f"[{label}] {st}")
    if st not in (200, 201):
        print("   ", str(r)[:600].replace("\n", " "))
    return r


def main():
    print("desc", len(DESC), "| kw", len(KEYWORDS), "| promo", len(PROMO), "| subtitle", len(SUBTITLE))

    # 1. version localization
    st, r = asc.api("GET", f"/v1/appStoreVersions/{VER}/appStoreVersionLocalizations?limit=10")
    locs = r.get("data", []) if st == 200 else []
    en = next((x for x in locs if x["attributes"].get("locale") == "en-US"), None)
    body = {"description": DESC, "keywords": KEYWORDS, "supportUrl": SUPPORT, "promotionalText": PROMO}
    if en:
        show(*asc.api("PATCH", f"/v1/appStoreVersionLocalizations/{en['id']}",
                      {"data": {"type": "appStoreVersionLocalizations", "id": en["id"], "attributes": body}}),
             "version-loc patch")
    else:
        show(*asc.api("POST", "/v1/appStoreVersionLocalizations", {"data": {
            "type": "appStoreVersionLocalizations", "attributes": dict(body, locale="en-US"),
            "relationships": {"appStoreVersion": {"data": {"type": "appStoreVersions", "id": VER}}}}}),
             "version-loc create")

    # 2. version attrs
    show(*asc.api("PATCH", f"/v1/appStoreVersions/{VER}", {"data": {
        "type": "appStoreVersions", "id": VER,
        "attributes": {"copyright": "2026 Xing Li", "releaseType": "AFTER_APPROVAL"}}}), "version attrs")

    # 3. app info localization
    st, r = asc.api("GET", f"/v1/appInfos/{INFO}/appInfoLocalizations?limit=10")
    info_en = next((x for x in r.get("data", []) if x["attributes"].get("locale") == "en-US"), None) if st == 200 else None
    body2 = {"subtitle": SUBTITLE, "privacyPolicyUrl": PRIVACY}
    if info_en:
        show(*asc.api("PATCH", f"/v1/appInfoLocalizations/{info_en['id']}",
                      {"data": {"type": "appInfoLocalizations", "id": info_en["id"], "attributes": body2}}),
             "appinfo-loc patch")
    else:
        show(*asc.api("POST", "/v1/appInfoLocalizations", {"data": {
            "type": "appInfoLocalizations", "attributes": dict(body2, locale="en-US", name="OvertimeExact"),
            "relationships": {"appInfo": {"data": {"type": "appInfos", "id": INFO}}}}}), "appinfo-loc create")

    # 4. age rating -> 4+（新版 schema：13 个布尔 + 13 个枚举 NONE）
    BOOL = ["datingAndRelationships", "messagingAndChat", "gambling", "parentalControls", "advertising",
            "healthOrWellnessTopics", "unrestrictedWebAccess", "sharedLocation", "lootBox", "socialMedia",
            "ageAssurance", "userGeneratedContent", "socialMediaAgeRestricted"]
    SKIP = ("kidsAgeBand", "gracRatingClassificationNumber", "developerAgeRatingInfoUrl",
            "ageRatingOverride", "ageRatingOverrideV2", "koreaAgeRatingOverride")
    st, r = asc.api("GET", f"/v1/appInfos/{INFO}/ageRatingDeclaration")
    mine = r["data"]
    attrs = {k: (False if k in BOOL else "NONE") for k in mine["attributes"] if k not in SKIP}
    show(*asc.api("PATCH", f"/v1/ageRatingDeclarations/{mine['id']}",
                  {"data": {"type": "ageRatingDeclarations", "id": mine["id"], "attributes": attrs}}), "ageRating")

    # 5. categories
    show(*asc.api("PATCH", f"/v1/appInfos/{INFO}", {"data": {
        "type": "appInfos", "id": INFO,
        "relationships": {
            "primaryCategory": {"data": {"type": "appCategories", "id": "BUSINESS"}},
            "secondaryCategory": {"data": {"type": "appCategories", "id": "FINANCE"}}}}}), "categories")

    # 6. price 6.99 USA base
    pp = None
    url = f"/v1/apps/{APP}/appPricePoints?filter[territory]=USA&limit=200&fields[appPricePoints]=customerPrice"
    while url and not pp:
        st, r = asc.api("GET", url)
        if st != 200:
            print("[pricePoints]", st, str(r)[:300]); break
        for d in r.get("data", []):
            if d["attributes"].get("customerPrice") == "6.99":
                pp = d; break
        url = r.get("links", {}).get("next")
    print("[price 6.99]", pp["id"] if pp else "NOT FOUND")
    if pp:
        payload = {"data": {"type": "appPriceSchedules", "relationships": {
            "app": {"data": {"type": "apps", "id": APP}},
            "baseTerritory": {"data": {"type": "territories", "id": "USA"}},
            "manualPrices": {"data": [{"type": "appPrices", "id": "${p0}"}]}}},
            "included": [{"type": "appPrices", "id": "${p0}", "attributes": {"startDate": None},
                          "relationships": {"appPricePoint": {"data": {"type": "appPricePoints", "id": pp["id"]}}}}]}
        show(*asc.api("POST", "/v1/appPriceSchedules", payload), "price schedule")

    # 7. review detail
    st, r = asc.api("GET", f"/v1/appStoreVersions/{VER}/appStoreReviewDetail")
    rd = r["data"]["id"] if st == 200 and r.get("data") else None
    body3 = {"contactFirstName": "Xing", "contactLastName": "Li", "contactPhone": "+8613738108983",
             "contactEmail": "463102527@qq.com", "demoAccountRequired": False, "notes": NOTES}
    if rd:
        show(*asc.api("PATCH", f"/v1/appStoreReviewDetails/{rd}",
                      {"data": {"type": "appStoreReviewDetails", "id": rd, "attributes": body3}}), "review detail patch")
    else:
        show(*asc.api("POST", "/v1/appStoreReviewDetails", {"data": {
            "type": "appStoreReviewDetails", "attributes": body3,
            "relationships": {"appStoreVersion": {"data": {"type": "appStoreVersions", "id": VER}}}}}),
             "review detail create")
    print("DONE")


if __name__ == "__main__":
    main()
