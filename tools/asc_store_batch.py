# -*- coding: utf-8 -*-
"""工厂六款 · ASC 元数据批量装配（OvertimeExact 之后剩余六款）"""
import sys, json
sys.path.insert(0, r"C:\Users\Administrator\AppData\Local\Doubao\User Data\Default\.doubao\agent_mode\workspace\.user_skills\appstore-release-pipeline\scripts")
import asc

SITE = "https://lm203688.github.io/followdeck-site/"
CONTACT = {"contactFirstName": "Xing", "contactLastName": "Li", "contactPhone": "+8613738108983",
           "contactEmail": "463102527@qq.com", "demoAccountRequired": False}

APPS = [
{
 "name": "GestaCalc", "app": "6845400805", "slug": "gestacalc", "price": "4.99",
 "cat": ("MEDICAL", "HEALTH_AND_FITNESS"),
 "subtitle": "Due date & gestational age",
 "promo": "Four dating methods, one answer, and the ACOG week boundaries that follow from it - on device, one purchase, no account.",
 "keywords": "due date,gestational age,pregnancy,edd,lmp,ivf,ultrasound,acog,prenatal,week by week",
 "desc": """GestaCalc turns a last period date, an embryo transfer or an ultrasound measurement into one due date and the gestational age that follows from it, then keeps showing where you sit against the ACOG week boundaries.

WHY GESTACALC
- Four dating methods. Naegele with a cycle-length correction, conception plus 266 days, IVF transfer with day-3 or day-5 embryos, and ultrasound CRL using the Hadlock formula.
- One answer, or an honest conflict. The four methods are compared: within 3 days they agree, 4 to 7 days need a second look, beyond 7 days the early ultrasound wins and the app says so.
- Week boundaries that match the guidelines. Viability at 24 weeks, early term at 37w0d, full term at 39w0d, late term at 41w0d and post term at 42w0d are thresholds, not rounded labels, so a one-day slip moves the line and the app keeps it exact.
- Every number is visible. Each method shows the arithmetic behind its date, so you can put the phone on the table and check it with your clinician.
- Built into Apple. Shortcuts and App Intents for a due date, a gestational age on a given day or an IVF transfer date; a Lock Screen widget with the current week and days remaining; a Control Center control for today's week; share-sheet intake for a report screenshot.
- Private by design. Dates stay on your device; no account, no backend, no subscription.

HOW IT WORKS
Enter one anchor - the first day of your last period with your usual cycle length, a transfer date with the embryo day, or a CRL measurement with the ultrasound date - and GestaCalc returns the estimated due date, the current gestational age and the boundary you are in. A second anchor runs the conflict check and tells you which date it recommends and why.

WHAT IT DOES NOT DO
GestaCalc is a date calculator. It does not diagnose pregnancy, read fetal health, replace an ultrasound report or your clinician's dating decision, and it gives no medical advice. It stores the dates you type and nothing else.

PRIVACY
There is no account and no sync backend, and nothing leaves the app sandbox. Where Apple Intelligence is available, an on-device model may explain why two methods differ in words; it never creates or changes a date. The privacy policy is linked on this product page.""",
 "notes": """Purpose and target audience: GestaCalc is an on-device date calculator for people establishing and following a pregnancy timeline. It converts a last menstrual period, an IVF transfer date or an ultrasound CRL into an estimated due date and a gestational age, then maps that age onto the ACOG week boundaries. Target users: people in early pregnancy holding an LMP date, a transfer date or an ultrasound report.

How to access the main features: No sign-in, account or demo credentials are required. On first launch the app seeds a sample record. Typical flow: add a record with an anchor date and method, read the due date and current week, then add a second anchor to run the conflict check.

Methods and thresholds: Naegele with cycle correction, conception plus 266 days, IVF day-3 plus 263 and day-5 plus 261, and ultrasound CRL via Hadlock. Boundaries follow ACOG at 24w, 37w0d, 39w0d, 41w0d and 42w0d. All values come from a deterministic on-device engine with fixed test cases.

External services: No backend, no account system, no data provider, no payment processor. No in-app purchases, subscriptions or ads; one-time purchase. Feedback is composed as a system mail draft the user chooses to send. On supported devices an on-device Foundation Model may explain a difference already computed; nothing is sent to a remote AI service. The linked support and privacy pages are static pages that collect no data. Non-exempt encryption: no.

Medical scope: The app is a date calculator only. It does not diagnose, does not assess fetal health, does not replace ultrasound or clinical dating, and gives no medical advice. The interface states this on every screen.

Regional differences: Availability excludes mainland China; all other regions see the same feature set.

Review recording: No recording attached. The flows above are described; all data shown is fictional sample content seeded on first launch."""
},
{
 "name": "ZoneExact", "app": "6845401750", "slug": "zoneexact", "price": "3.99",
 "cat": ("PRODUCTIVITY", "UTILITIES"),
 "subtitle": "Meetings across time zones",
 "promo": "Recurring meetings that survive daylight saving, overlap windows for the whole team, and no guessing which CST you meant - on device, one purchase.",
 "keywords": "time zone,timezone converter,dst,daylight saving,world clock,meeting planner,overlap,utc,scheduler",
 "desc": """ZoneExact schedules meetings across time zones with a rule engine instead of a one-off conversion, so a recurring call still lands on the right local hour after a daylight saving switch.

WHY ZONEEXACT
- Recurring meetings keep their wall clock. Set a weekly 9:00 call and the engine pins your local time while the UTC offset moves with the season, instead of drifting an hour twice a year.
- DST edges are handled, not approximated. A wall clock that does not exist in spring is shifted forward to the first valid minute; an ambiguous hour in autumn resolves to the earlier occurrence. Half-hour and 45-minute offsets, including Lord Howe's 30-minute DST, are in the table.
- Abbreviations are never guessed. CST, IST, BST, AST, GST and PST each return their candidate zones and country codes, so the app asks instead of silently picking one.
- Overlap windows for real teams. Give the cities and the working hours and the app returns the shared window per day, with each participant's local time beside it.
- Built into Apple. Shortcuts and App Intents to convert a city and hour, find an overlap window or check a recurring meeting against the next DST change; a widget with the next recurring meeting countdown; a Control Center control that converts the current time; share-sheet output with every participant's local time and offset.
- Private by design. City lists and meetings stay on device; no account, no backend, no subscription.

HOW IT WORKS
Add the cities you work with. Convert a single moment, or define a meeting with a day, hour and recurrence. The engine returns each participant's local time with the offset in force on that date, warns when a switch falls between now and then, and produces a shareable block you can paste into a calendar invite or a chat.

WHAT IT DOES NOT DO
ZoneExact converts and schedules times. It does not send invites, does not read your colleagues' calendars, does not book rooms and does not decide your working hours for you. Offsets come from the IANA database bundled with the system; a government changing its rules at short notice is reflected on the next system update.

PRIVACY
There is no account and no sync backend. Where Apple Intelligence is available, an on-device model may phrase a conversion in words; it never computes an offset or rewrites a time. The privacy policy is linked on this product page.""",
 "notes": """Purpose and target audience: ZoneExact is a local scheduling calculator for people who coordinate across time zones. It converts moments, pins recurring meetings to local wall clock across daylight saving changes, resolves ambiguous abbreviations and returns shared working-hour windows. Target users: remote team organisers, freelancers with overseas clients, digital nomads and project managers running multi-city calls.

How to access the main features: No sign-in, account or demo credentials are required. On first launch the app seeds a few cities and a sample meeting. Typical flow: add cities, convert a moment, or define a recurring meeting and read each participant's local time and any DST warning.

Rules: offsets and transitions come from the IANA tzdata bundled with the system. The recurring-meeting engine holds local wall clock and moves UTC. Non-existent wall clocks shift forward; ambiguous ones resolve to the earlier occurrence.

External services: No backend, no account system, no calendar server, no payment processor. No in-app purchases, subscriptions or ads; one-time purchase. Feedback is composed as a system mail draft. On supported devices an on-device Foundation Model may phrase a conversion already computed; nothing is sent to a remote AI service. Support and privacy pages are static pages that collect no data. Non-exempt encryption: no.

Regional differences: Availability excludes mainland China; all other regions see the same feature set.

Review recording: No recording attached. All data shown is fictional sample content seeded on first launch."""
},
{
 "name": "TrayExact", "app": "6845402540", "slug": "trayexact", "price": "4.99",
 "cat": ("HEALTH_AND_FITNESS", "UTILITIES"),
 "subtitle": "Aligner wear time & tray plan",
 "promo": "Wear time that survives app kills and DST, a tray calendar that adds days not hours, and a plan that re-anchors when you switch early or late.",
 "keywords": "aligner,invisalign,clear aligner,wear timer,orthodontic,tray tracker,retainer,compliance,braces",
 "desc": """TrayExact records clear aligner wear time and keeps the tray calendar straight, so the hours you actually wore and the date you actually switch both stay correct.

WHY TRAYEXACT
- Wear time is a running total, not a background countdown. Each wear stretch is stored as a UTC interval and split by your local calendar day, so an app kill, a reboot or a flight does not lose or duplicate minutes.
- Daylight saving days are 23 and 25 hours. The day total uses the real boundary for your zone instead of assuming 24, which is where "I wore it all day and it says 19 hours" comes from.
- Tray dates use calendar arithmetic. Tray N is the start date plus (N-1) intervals in calendar days, so a 10-day plan on the 1st stays a 10-day plan across a 31-day month, a leap February or a year boundary.
- Plans re-anchor. Record the day you really switched and the remaining trays are re-scheduled from that day, rather than continuing to slide against a plan that no longer matches.
- Adherence estimate, labelled as an estimate. A completion date projected from your recent adherence is shown with its assumptions, never as a clinician's instruction.
- Built into Apple. Live Activity with the current tray timer and today's progress; a Control Center control to punch in or out without opening the app; an interactive widget to add a missed 15 minutes or start a stretch; local reminders the night before a switch and when a day falls short; Shortcuts and App Intents to log a stretch, check adherence or ask when tray 3 is due.
- Private by design. Logs stay on device; no account, no backend, no subscription.

HOW IT WORKS
Set the start date, the change interval and how many trays your plan has. Tap to start and stop each wear stretch, or add a stretch after the fact. The app shows today's total against your target, the current tray, the next switch date, and a projection of the finish date based on your recent adherence.

WHAT IT DOES NOT DO
TrayExact is a wear-time and schedule recorder. It does not treat, does not adjust your orthodontic plan, does not judge whether a tray fits, and does not replace your orthodontist. Photos are optional records and are not analysed.

PRIVACY
There is no account and no sync backend, and photos and logs never leave the app sandbox. Where Apple Intelligence is available, an on-device model may put the computed numbers into a sentence; it never generates wear advice. The privacy policy is linked on this product page.""",
 "notes": """Purpose and target audience: TrayExact records clear aligner wear time and computes the tray change calendar. Wear stretches are stored as UTC intervals and split by local calendar day; tray dates use calendar arithmetic with re-anchoring after an early or late switch. Target users: adults and teens currently in clear aligner treatment who want an accurate log without a subscription.

How to access the main features: No sign-in, account or demo credentials are required. On first launch the app seeds a sample plan and a few wear logs. Typical flow: create a plan with a start date, interval and tray count, log wear stretches, read today's total and the next switch date, then re-anchor when the real switch differs.

Disclaimer: The interface states that this is an adherence record, not medical advice, and that treatment decisions belong to the treating clinician. No health data is collected by us; everything is stored locally.

External services: No backend, no account system, no payment processor. No in-app purchases, subscriptions or ads; one-time purchase. Feedback is composed as a system mail draft. On supported devices an on-device Foundation Model may phrase numbers already computed; nothing is sent to a remote AI service. Support and privacy pages are static pages that collect no data. Non-exempt encryption: no.

Regional differences: Availability excludes mainland China; all other regions see the same feature set.

Review recording: No recording attached. All data shown is fictional sample content seeded on first launch."""
},
{
 "name": "VaxPlan", "app": "6845403185", "slug": "vaxplan", "price": "3.99",
 "cat": ("HEALTH_AND_FITNESS", "UTILITIES"),
 "subtitle": "Pet vaccine due dates",
 "promo": "AAHA, WSAVA and CAPC intervals as a rule table: the next shot, the next deworming, and the date each puppy series has to land on.",
 "keywords": "pet vaccine,dog vaccination,cat vaccine,deworming,booster,puppy shots,rabies,due date,pet health record",
 "desc": """VaxPlan keeps a dog or cat immunisation record and answers the question a record cannot: when is the next one due, and why that date.

WHY VAXPLAN
- The interval rules are the product. Dog DAP and rabies, cat FVRCP, FeLV and rabies each carry a start age, a series end age, a minimum and maximum interval, a one-year booster and the interval after that, sourced from AAHA 2022, WSAVA and local rabies statutes.
- Puppy and kitten series are scheduled, not guessed. Doses run from 6 weeks at the minimum interval and the final dose has to land at 16 weeks, so a series that started late gets merged rather than stretched into an extra shot.
- Deworming follows the CAPC programme. Every two weeks from 2 weeks of age until 12 weeks, then monthly to 6 months, then the adult schedule you choose.
- Calendar edges are exact. A month added to the 31st clamps to the 28th or 29th, 29 February plus a year clamps to the 28th, and one-year versus three-year rabies validity follows the statute branch.
- Export a list your vet can read. Every vaccine with its date, the calculated next due date and the days overdue, in one shareable sheet.
- Built into Apple. Shortcuts and App Intents for the next shot, logging a shot or listing what is due this month; a widget with the nearest due item; a Control Center control to log today's shot; a Lock Screen Live Activity counting down the last seven days; share-sheet export.
- Private by design. Records stay on device; no account, no backend, no subscription.

HOW IT WORKS
Add a pet with its birth date and species. Log each vaccine and deworming with the date it was given; the engine returns the next due date, the window it must fall in and the rule behind it. A due list shows everything landing in the next 30 days.

WHAT IT DOES NOT DO
VaxPlan is a reminder and record tool. It is not an immunisation certificate, does not replace your veterinarian, does not assess whether a pet is protected and does not store or transmit official documents.

PRIVACY
There is no account and no sync backend, and records and attachments never leave the app sandbox. Where Apple Intelligence is available, an on-device model may phrase a due date in words; it never derives a new interval. The privacy policy is linked on this product page.""",
 "notes": """Purpose and target audience: VaxPlan stores a dog or cat vaccination and deworming record and computes the next due dates from published interval rules. Target users: new puppy and kitten owners, multi-pet households, breeders, foster homes and owners who move between cities or clinics.

How to access the main features: No sign-in, account or demo credentials are required. On first launch the app seeds a sample pet with a partial record. Typical flow: add a pet with birth date, log vaccines, read the next due date and window, then open the due list.

Rules: interval tables from AAHA 2022, WSAVA and CAPC programmes, plus rabies validity branches. All dates come from a deterministic on-device engine with fixed test cases.

Scope limits: The app is a reminder and record tool. It is not an immunisation certificate, does not replace veterinary judgement, and the interface states that the owner should follow their veterinarian.

External services: No backend, no account system, no clinic integration, no payment processor. No in-app purchases, subscriptions or ads; one-time purchase. Feedback is composed as a system mail draft. On supported devices an on-device Foundation Model may phrase a date already computed; nothing is sent to a remote AI service. Support and privacy pages are static pages that collect no data. Non-exempt encryption: no.

Regional differences: Availability excludes mainland China; all other regions see the same feature set.

Review recording: No recording attached. All data shown is fictional sample content seeded on first launch."""
},
{
 "name": "SaltMath", "app": "6845403630", "slug": "saltmath", "price": "4.99",
 "cat": ("UTILITIES", "EDUCATION"),
 "subtitle": "Reef dosing & water change math",
 "promo": "Grams, not scoops: alkalinity, calcium, magnesium, water-change dilution and salinity correction from your tank volume and current reading.",
 "keywords": "reef tank,alkalinity,dkh,calcium,magnesium,dosing,aquarium,water change,salinity,saltwater",
 "desc": """SaltMath converts reef tank readings into grams. Give it the volume and the current number, and it returns the dose, the split and the reason, so a water change or a correction stops being a scoop and a guess.

WHY SALTMATH
- Dosing by equivalent, not by habit. Sodium bicarbonate 84.007 mg/meq, sodium carbonate 53.0, sodium hydroxide 40.0; calcium chloride dihydrate 147.01 per 40.08, anhydrous 110.98; magnesium chloride hexahydrate 203.30 per 24.305 and magnesium sulfate heptahydrate 246.47.
- Three alkalinity units, one answer. dKH, meq/L and ppm CaCO3 convert both ways, with 1 dKH equal to 0.35714 meq and 17.86 ppm.
- Water changes solved both directions. New = old x (1-f) + source x f, and the fraction needed to reach a target from a given reading, including the case where the replacement water is not zero.
- Salinity correction two ways. Too high drains by 1 minus current over target; too low adds salt at roughly 1 g per litre per ppt, with a water-change-first note attached.
- Fresh mix from the label. Enter the brand's grams per litre at 35 ppt and the app scales to your volume; split dosing is broken into capped steps so a single pour does not spike a corner of the tank.
- Built into Apple. Shortcuts and App Intents for an alkalinity dose, a water-change fraction or a salinity fix; a widget with the last reading and its distance from target; a Control Center control straight into the alkalinity calculator; share-sheet output for a partner or shop staff; a Live Activity for the next split step.
- Private by design. Volumes and readings stay on device; no account, no backend, no subscription, no record limit.

HOW IT WORKS
Save a tank with its volume. Pick a calculation, enter the current and target values, and read the grams, the millilitres and the split. Each result names the equivalent it used and the assumption behind it, so the arithmetic can be checked against a test kit's instructions.

WHAT IT DOES NOT DO
SaltMath is a calculator. It does not test water, does not replace reagent instructions, does not diagnose coral or fish health and does not decide a dosing schedule for you. Biological judgement stays with the keeper.

PRIVACY
There is no account and no sync backend. Where Apple Intelligence is available, an on-device model may turn a computed dose into a sentence; it never derives an equivalent or changes a number. The privacy policy is linked on this product page.""",
 "notes": """Purpose and target audience: SaltMath is a dosing calculator for saltwater and reef tanks. It converts a tank volume and a current reading into grams of a named compound, a water-change fraction, or a salinity correction, using stoichiometric equivalents. Target users: reef and coral keepers, small aquarium shops and hobbyists who dose alkalinity, calcium and magnesium.

How to access the main features: No sign-in, account or demo credentials are required. On first launch the app seeds a sample tank. Typical flow: create a tank with volume, choose a calculation, enter current and target values, read grams and split steps.

Formulas: equivalents as listed in the description; alkalinity conversions 1 dKH = 0.35714 meq = 17.86 ppm CaCO3; dilution model new = old x (1-f) + source x f; salinity correction by proportional drain or 1 g/L/ppt addition. All values come from a deterministic on-device engine with fixed test cases.

Scope limits: A calculator only. It does not test water, does not replace reagent instructions or a biologist's judgement, and the interface states this.

External services: No backend, no account system, no payment processor. No in-app purchases, subscriptions or ads, and no limit on calculations; one-time purchase. Feedback is composed as a system mail draft. On supported devices an on-device Foundation Model may phrase a computed dose; nothing is sent to a remote AI service. Support and privacy pages are static pages that collect no data. Non-exempt encryption: no.

Regional differences: Availability excludes mainland China; all other regions see the same feature set.

Review recording: No recording attached. All data shown is fictional sample content seeded on first launch."""
},
{
 "name": "BakeMath", "app": "6845403970", "slug": "bakemath", "price": "3.99",
 "cat": ("FOOD_AND_DRINK", "LIFESTYLE"),
 "subtitle": "Sourdough timing & dough math",
 "promo": "Dough temperature in, clock times out: bulk, cold retard, folds, starter peak, water temperature and grams for any target dough weight.",
 "keywords": "sourdough,bread baking,dough temperature,bulk fermentation,starter,proofing,baker percentage,dough calculator",
 "desc": """BakeMath turns dough temperature into clock times and a target weight into grams, so a bake is planned rather than watched.

WHY BAKEMATH
- Fermentation scales with temperature, predictably. The Q10 model doubles the rate per 10 degrees Celsius, anchored at 26 C for 5 hours, and runs both directions: 16 C becomes 10 hours, 36 C becomes 2.5.
- Cold retard is a real number, not a vibe. At 4 C the 5-hour reference stretches to about 23 hours, which is what makes "shape tonight, bake tomorrow morning" a plan instead of a hope.
- Water temperature is solved. Desired dough temperature times three, minus flour temperature, minus room temperature, minus the friction factor (0 for hand mixing, 13 C for a stand mixer). A negative result is rejected rather than silently used.
- Baker's percentages run both ways. Flour at 100 percent with water, salt and starter in proportion, and the reverse solve for any target dough weight: 1000 g gives 507.6 g flour, 380.7 g water, 10.2 g salt and 101.5 g starter.
- Built into Apple. Shortcuts and App Intents for a proof time, a starter peak or a water temperature; a widget with the current stage and the next fold; a Control Center control for the temperature conversion; a Lock Screen Live Activity counting down bulk fermentation; share-sheet output for the day's schedule.
- Private by design. Recipes and timings stay on device; no account, no backend, no subscription, no scan limit.

HOW IT WORKS
Enter your reference proof (time and temperature) and the temperature you actually have. The app returns the adjusted time and the clock moment it ends, then places the folds, the shape and the cold retard against that. Separately, enter a target dough weight to get every ingredient in grams at your percentages.

WHAT IT DOES NOT DO
BakeMath is arithmetic for timing and formulas. It does not judge whether a dough is proofed, does not photograph or score a starter, does not replace the poke test and does not invent a recipe. Timings assume a healthy, active starter and a stable dough temperature.

PRIVACY
There is no account and no sync backend. Where Apple Intelligence is available, an on-device model may phrase a computed time in words; it never estimates fermentation state. The privacy policy is linked on this product page.""",
 "notes": """Purpose and target audience: BakeMath plans sourdough timing and formula conversions. It converts a reference proof time across dough temperatures with a Q10 model, computes starter peak and cold-retard windows, solves desired dough temperature for water temperature, and converts baker's percentages to grams for a target dough weight. Target users: home sourdough bakers, small studios and hobbyists who already track temperature and time.

How to access the main features: No sign-in, account or demo credentials are required. On first launch the app seeds a sample recipe. Typical flow: enter reference time and temperature with the current dough temperature to get the adjusted proof and clock time, or enter a target dough weight to read ingredient grams.

Models: Q10 = 2 anchored at 26 C / 5 h; cold retard reference at 4 C; DDT formula with a friction factor of 0 for hand mixing and 13 C for a stand mixer; baker's percentages with flour at 100. All values come from a deterministic on-device engine with fixed test cases.

Scope limits: Arithmetic for timing and formulas only. No photo analysis, no proof-state judgement, no recipe generation. The interface states that the poke test and the baker's judgement remain decisive.

External services: No backend, no account system, no payment processor. No in-app purchases, subscriptions or ads, and no limit on calculations; one-time purchase. Feedback is composed as a system mail draft. On supported devices an on-device Foundation Model may phrase a time already computed; nothing is sent to a remote AI service. Support and privacy pages are static pages that collect no data. Non-exempt encryption: no.

Regional differences: Availability excludes mainland China; all other regions see the same feature set.

Review recording: No recording attached. All data shown is fictional sample content seeded on first launch."""
},
]

BOOL = ["datingAndRelationships", "messagingAndChat", "gambling", "parentalControls", "advertising",
        "healthOrWellnessTopics", "unrestrictedWebAccess", "sharedLocation", "lootBox", "socialMedia",
        "ageAssurance", "userGeneratedContent", "socialMediaAgeRestricted"]
SKIP = ("kidsAgeBand", "gracRatingClassificationNumber", "developerAgeRatingInfoUrl",
        "ageRatingOverride", "ageRatingOverrideV2", "koreaAgeRatingOverride")


def show(st, r, label):
    ok = st in (200, 201)
    print(("[OK] " if ok else "[FAIL] ") + f"{label} {st}")
    if not ok:
        print("   ", str(r)[:500].replace("\n", " "))
    return ok


def run(cfg):
    print("=" * 50, cfg["name"])
    APP = cfg["app"]
    SUPPORT = SITE + cfg["slug"] + "-support.html"
    PRIVACY = SITE + cfg["slug"] + "-privacy.html"

    st, r = asc.api("GET", f"/v1/apps/{APP}/appInfos?limit=10")
    infos = r.get("data", []) if st == 200 else []
    if not infos:
        print("no appInfo"); return
    INFO = infos[0]["id"]
    print("INFO", INFO)

    st, r = asc.api("GET", f"/v1/apps/{APP}/appStoreVersions?limit=10&filter[platform]=IOS")
    vers = r.get("data", []) if st == 200 else []
    if not vers:
        print("no IOS version"); return
    VER = vers[0]["id"]
    print("VER", VER, vers[0]["attributes"].get("versionString"), vers[0]["attributes"].get("appStoreState"))

    st, r = asc.api("GET", f"/v1/appStoreVersions/{VER}/appStoreVersionLocalizations?limit=10")
    locs = r.get("data", []) if st == 200 else []
    en = next((x for x in locs if x["attributes"].get("locale") == "en-US"), None)
    body = {"description": cfg["desc"], "keywords": cfg["keywords"], "supportUrl": SUPPORT,
            "promotionalText": cfg["promo"]}
    if en:
        show(*asc.api("PATCH", f"/v1/appStoreVersionLocalizations/{en['id']}",
                      {"data": {"type": "appStoreVersionLocalizations", "id": en["id"], "attributes": body}}),
             "version-loc")
    else:
        show(*asc.api("POST", "/v1/appStoreVersionLocalizations", {"data": {
            "type": "appStoreVersionLocalizations", "attributes": dict(body, locale="en-US"),
            "relationships": {"appStoreVersion": {"data": {"type": "appStoreVersions", "id": VER}}}}}),
             "version-loc")

    show(*asc.api("PATCH", f"/v1/appStoreVersions/{VER}", {"data": {
        "type": "appStoreVersions", "id": VER,
        "attributes": {"copyright": "2026 Xing Li", "releaseType": "AFTER_APPROVAL"}}}), "version attrs")

    st, r = asc.api("GET", f"/v1/appInfos/{INFO}/appInfoLocalizations?limit=10")
    il = next((x for x in r.get("data", []) if x["attributes"].get("locale") == "en-US"), None) if st == 200 else None
    body2 = {"subtitle": cfg["subtitle"], "privacyPolicyUrl": PRIVACY}
    if il:
        show(*asc.api("PATCH", f"/v1/appInfoLocalizations/{il['id']}",
                      {"data": {"type": "appInfoLocalizations", "id": il["id"], "attributes": body2}}), "appinfo-loc")
        oid = il["id"]
    else:
        show(*asc.api("POST", "/v1/appInfoLocalizations", {"data": {
            "type": "appInfoLocalizations", "attributes": dict(body2, locale="en-US", name=cfg["name"]),
            "relationships": {"appInfo": {"data": {"type": "appInfos", "id": INFO}}}}}), "appinfo-loc")
        oid = None

    # 名字单独兜底：新建的 appInfoLocalization 可能已带 name
    if oid:
        cur = asc.api("GET", f"/v1/appInfoLocalizations/{oid}")
        if cur[0] == 200 and cur[1]["data"]["attributes"].get("name") != cfg["name"]:
            asc.api("PATCH", f"/v1/appInfoLocalizations/{oid}", {"data": {
                "type": "appInfoLocalizations", "id": oid,
                "attributes": {"name": cfg["name"]}}})

    st, r = asc.api("GET", f"/v1/appInfos/{INFO}/ageRatingDeclaration")
    if st == 200 and r.get("data"):
        mine = r["data"]
        attrs = {k: (False if k in BOOL else "NONE") for k in mine["attributes"] if k not in SKIP}
        show(*asc.api("PATCH", f"/v1/ageRatingDeclarations/{mine['id']}",
                      {"data": {"type": "ageRatingDeclarations", "id": mine["id"], "attributes": attrs}}), "ageRating")
    else:
        print("[FAIL] ageRating fetch", st)

    show(*asc.api("PATCH", f"/v1/appInfos/{INFO}", {"data": {
        "type": "appInfos", "id": INFO,
        "relationships": {
            "primaryCategory": {"data": {"type": "appCategories", "id": cfg["cat"][0]}},
            "secondaryCategory": {"data": {"type": "appCategories", "id": cfg["cat"][1]}}}}}), "categories")

    pp, url = None, f"/v1/apps/{APP}/appPricePoints?filter[territory]=USA&limit=200&fields[appPricePoints]=customerPrice"
    while url and not pp:
        st, r = asc.api("GET", url)
        if st != 200:
            print("[FAIL] pricePoints", st); break
        for d in r.get("data", []):
            if d["attributes"].get("customerPrice") == cfg["price"]:
                pp = d; break
        url = r.get("links", {}).get("next")
    if pp:
        payload = {"data": {"type": "appPriceSchedules", "relationships": {
            "app": {"data": {"type": "apps", "id": APP}},
            "baseTerritory": {"data": {"type": "territories", "id": "USA"}},
            "manualPrices": {"data": [{"type": "appPrices", "id": "${p0}"}]}}},
            "included": [{"type": "appPrices", "id": "${p0}", "attributes": {"startDate": None},
                          "relationships": {"appPricePoint": {"data": {"type": "appPricePoints", "id": pp["id"]}}}}]}
        show(*asc.api("POST", "/v1/appPriceSchedules", payload), "price " + cfg["price"])
    else:
        print("[FAIL] price point", cfg["price"])

    st, r = asc.api("GET", f"/v1/appStoreVersions/{VER}/appStoreReviewDetail")
    rd = r["data"]["id"] if st == 200 and r.get("data") else None
    body3 = dict(CONTACT, notes=cfg["notes"])
    if rd:
        show(*asc.api("PATCH", f"/v1/appStoreReviewDetails/{rd}",
                      {"data": {"type": "appStoreReviewDetails", "id": rd, "attributes": body3}}), "review detail")
    else:
        show(*asc.api("POST", "/v1/appStoreReviewDetails", {"data": {
            "type": "appStoreReviewDetails", "attributes": body3,
            "relationships": {"appStoreVersion": {"data": {"type": "appStoreVersions", "id": VER}}}}}), "review detail")


if __name__ == "__main__":
    only = sys.argv[1] if len(sys.argv) > 1 else None
    for cfg in APPS:
        if only and only.lower() != cfg["slug"]:
            continue
        print(f"desc {len(cfg['desc'])} | kw {len(cfg['keywords'])} bytes | promo {len(cfg['promo'])} | sub {len(cfg['subtitle'])}")
        run(cfg)
