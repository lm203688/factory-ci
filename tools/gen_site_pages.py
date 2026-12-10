# -*- coding: utf-8 -*-
"""为工厂六款生成 support.html / privacy.html（与 OvertimeExact 版式一致）"""
import os

CSS = """  :root{--ink:#16213a;--sub:#5b6478;--line:#e6e9f0;--brand:#1e3a8a;--bg:#f6f8fc}
  *{box-sizing:border-box}
  body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text",Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:var(--ink);background:var(--bg);line-height:1.65}
  .wrap{max-width:720px;margin:0 auto;padding:0 20px}
  header{padding:40px 0 8px}
  header a{color:var(--sub);text-decoration:none;font-size:14px}
  h1{font-size:26px;margin:12px 0 4px;letter-spacing:-.01em}
  .meta{color:var(--sub);font-size:13px;margin:0 0 24px}
  main{padding-bottom:48px}
  section{background:#fff;border:1px solid var(--line);border-radius:14px;padding:22px 24px;margin:0 0 16px}
  h2{font-size:17px;margin:0 0 10px}
  .qa{margin:16px 0}.qa h3{font-size:15px;margin:0 0 6px}.qa p{margin:0;color:#2b3348}
  ul{margin:0;padding-left:20px}li{margin:7px 0}
  a{color:var(--brand)}
  .note{font-size:12px;color:var(--sub)}"""


def head(title, css):
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title}</title>
<style>
{css}
</style>
</head>
<body>
<div class="wrap">
"""


APPS = {
"gestacalc": dict(
  name="GestaCalc", price="$4.99", tagline="Due date and gestational age across four dating methods",
  bullets=["Four dating methods: Naegele with cycle correction, conception +266, IVF day-3/day-5, ultrasound CRL.",
           "ACOG boundaries at 24w, 37w0d, 39w0d, 41w0d and 42w0d, kept exact.",
           "A conflict rule: within 3 days agree, 4-7 days review, over 7 days the early ultrasound wins.",
           "Lock Screen widget, Control Center control, Shortcuts and App Intents."],
  faqs=[("Which dating methods are supported?",
         "Naegele with a cycle-length correction, conception date plus 266 days, IVF transfer with a day-3 or day-5 embryo, and ultrasound CRL using Hadlock. Each method shows its own arithmetic, so the result can be checked line by line."),
        ("What happens when two methods disagree?",
         "The app compares them: within 3 days they are treated as consistent, 4 to 7 days are flagged for review, and beyond 7 days the early ultrasound is recommended as the dating anchor. It names the date it recommends and why, rather than picking silently."),
        ("Why do the week boundaries matter?",
         "Because ACOG defines viability at 24 weeks, early term at 37w0d, full term at 39w0d, late term at 41w0d and post term at 42w0d. A single day moves every line, so the app keeps dates exact instead of rounding to weeks."),
        ("Is this medical advice?",
         "No. It is a date calculator. It does not diagnose pregnancy, does not read fetal health and does not replace an ultrasound report or your clinician's dating decision. The interface says so on every screen."),
        ("Where are my dates stored?",
         "On your device only. There is no account, no sync backend and no analytics SDK. Deleting the app deletes its data.")],
  data_items=["<strong>Record anchors:</strong> the LMP date and cycle length, a transfer date with embryo day, or a CRL measurement with ultrasound date.",
              "<strong>Derived values:</strong> the calculated due date, current gestational age and the ACOG boundary in force.",
              "<strong>Feedback:</strong> a message you compose in the system mail app, with app and OS version filled in."],
  does_not="does not read your contacts, photos, calendar or location. A report image is only opened if you pick it yourself through the system share sheet, and it is not uploaded anywhere.",
  ai="Explanations only: where the device supports Apple Intelligence, an on-device Foundation Model may word why two methods differ. It never creates, shifts or rounds a date.",
  disclaimer="GestaCalc is a date calculator, not a medical device and not medical advice. Dating decisions belong to your clinician."),

"zoneexact": dict(
  name="ZoneExact", price="$3.99", tagline="Recurring meetings across time zones, through daylight saving",
  bullets=["Recurring meetings hold local wall clock while UTC moves with the season.",
           "DST gaps shift forward, ambiguous hours resolve to the earlier occurrence.",
           "Abbreviations (CST/IST/BST/AST/GST/PST) return candidates instead of guessing.",
           "Overlap windows per day, a widget, a Control Center control, share-sheet output."],
  faqs=[("How is this different from a time zone converter?",
         "A converter answers one moment. ZoneExact keeps a recurring meeting on your local wall clock and moves UTC underneath it, so a weekly 9:00 call does not slip an hour after a daylight saving switch."),
        ("What happens at a daylight saving edge?",
         "A wall clock that does not exist in spring is shifted forward to the first valid minute. An hour that occurs twice in autumn resolves to the earlier occurrence. Both choices are stated in the result instead of applied invisibly."),
        ("Why does it ask about abbreviations?",
         "Because CST can be China Standard Time, Central Standard Time or Cuba Standard Time, and IST can be India, Israel or Ireland. The app lists the candidates with country codes and asks you to pick, rather than assuming one."),
        ("Can I share the result?",
         "Yes. The share sheet produces a block with each participant's local time and the UTC offset in force that day, which you can paste into an invite or a chat. It does not send invites or read anyone's calendar."),
        ("Does it need an account?",
         "No. Cities and meetings are stored on device; there is no sync backend, no subscription and no analytics.")],
  data_items=["<strong>Cities:</strong> the zones you add, your home zone and working hours.",
              "<strong>Meetings:</strong> title, weekday, local hour, recurrence and participants.",
              "<strong>Feedback:</strong> a message you compose in the system mail app."],
  does_not="does not read your calendar, contacts or location. Calendar export happens only through the share sheet when you choose it.",
  ai="Explanations only: an on-device model may phrase a conversion in words. It never computes an offset or rewrites a time.",
  disclaimer="Offsets come from the IANA database bundled with the system. A government changing its rules at short notice appears on the next system update."),

"trayexact": dict(
  name="TrayExact", price="$4.99", tagline="Aligner wear time and tray change dates that stay exact",
  bullets=["Wear time stored as UTC intervals and split by local calendar day.",
           "DST days counted as 23 or 25 hours, not a flat 24.",
           "Tray dates by calendar arithmetic, with re-anchoring after an early or late switch.",
           "Live Activity, Control Center control, interactive widget, Shortcuts."],
  faqs=[("Why does wear time survive closing the app?",
         "Because each stretch is an interval with a start and an end, not a running countdown. Closing the app, rebooting or changing time zone cannot lose or double-count minutes; the day total is recomputed from the stored intervals."),
        ("Why did other apps show 12 hours when I wore it all day?",
         "Usually a flat 24-hour day assumption plus a background timer that stops when the app is killed. TrayExact splits intervals by the real local day boundary, so a daylight saving day is 23 or 25 hours and the total matches the clock."),
        ("My plan says 10 days but another app showed 17. Which is right?",
         "Tray N is the start date plus (N-1) intervals in calendar days. If you switched late, the remaining trays are re-scheduled from the day you actually switched, instead of continuing against a plan that no longer matches reality."),
        ("Can it predict when I finish?",
         "It can show a projection based on your recent adherence rate, labelled as an estimate with its assumption visible. It is not an orthodontist's estimate and the app says so."),
        ("Is this medical advice?",
         "No. It records wear time and computes dates. It does not assess fit, does not change your plan and does not replace your orthodontist.")],
  data_items=["<strong>Plan:</strong> start date, change interval, tray count and the current tray.",
              "<strong>Wear logs:</strong> start and end timestamps, tray number, optional note.",
              "<strong>Optional photos:</strong> images you attach to a tray, kept inside the app sandbox.",
              "<strong>Feedback:</strong> a message you compose in the system mail app."],
  does_not="does not analyse photos, does not read your camera roll without a picker action, and does not upload images anywhere.",
  ai="Explanations only: an on-device model may put computed hours and dates into a sentence. It never generates wear advice.",
  disclaimer="TrayExact is an adherence record and reminder tool, not medical advice. Treatment decisions belong to your orthodontist."),

"vaxplan": dict(
  name="VaxPlan", price="$3.99", tagline="Dog and cat vaccine due dates from published interval rules",
  bullets=["AAHA 2022 / WSAVA / CAPC interval tables for DAP, FVRCP, FeLV, rabies and deworming.",
           "Puppy and kitten series scheduled so the last dose lands at 16 weeks.",
           "Calendar edges: month-end clamping and leap-day handling.",
           "Widget, Control Center control, Lock Screen countdown, share-sheet export."],
  faqs=[("Where do the intervals come from?",
         "From published schedules: AAHA 2022 canine and feline guidelines, WSAVA vaccination guidance and the CAPC deworming programme, plus the rabies validity branch that applies where you are. Each result names the rule it used."),
        ("How is a puppy series scheduled?",
         "Doses start at 6 weeks and run at the minimum interval, with the final dose required to land at 16 weeks of age. If the series started late, doses merge rather than stretching into an extra shot."),
        ("What about month-end and leap days?",
         "A month added to the 31st clamps to the 28th or 29th, and 29 February plus a year clamps to the 28th. One-year and three-year rabies validity follow the statute branch rather than a fixed day count."),
        ("Is this an official certificate?",
         "No. It is a reminder and record tool. It is not an immunisation certificate, it does not prove protection, and it does not replace your veterinarian's record."),
        ("Is my record uploaded?",
         "No. Pets, shots and dates stay on device; there is no account, no clinic integration and no analytics.")],
  data_items=["<strong>Pets:</strong> name, species, birth date.",
              "<strong>Records:</strong> vaccine or deworming product, date given, and any note.",
              "<strong>Feedback:</strong> a message you compose in the system mail app."],
  does_not="does not read your photos, contacts or location. A record image is stored only if you attach one through the picker.",
  ai="Explanations only: an on-device model may phrase a due date in words. It never derives an interval.",
  disclaimer="VaxPlan is a reminder and record tool. It is not an immunisation certificate and does not replace veterinary judgement."),

"saltmath": dict(
  name="SaltMath", price="$4.99", tagline="Reef dosing, water change and salinity math in grams",
  bullets=["Stoichiometric equivalents for bicarbonate, carbonate, calcium chloride and magnesium salts.",
           "dKH, meq/L and ppm CaCO3 convert both ways.",
           "Water-change dilution solved in both directions.",
           "Salinity correction by proportional drain or salt addition, with split dosing."],
  faqs=[("How is a dose calculated?",
         "From the compound's equivalent weight and your tank volume: sodium bicarbonate 84.007 mg per meq, sodium carbonate 53.0, calcium chloride dihydrate 147.01 per 40.08 of calcium, magnesium chloride hexahydrate 203.30 per 24.305 of magnesium. The result names the equivalent it used."),
        ("Can it tell me how much water to change?",
         "Yes. Enter the current and target reading and it returns the fraction to replace, using new = old x (1-f) + source x f so a non-zero replacement value is handled rather than ignored."),
        ("How does salinity correction work?",
         "Too high: drain a fraction equal to 1 minus current over target. Too low: add salt at roughly 1 g per litre per ppt. Both carry a note to prefer a water change first when the gap is large."),
        ("Why does it split the dose?",
         "A single large addition can spike concentration locally. The app breaks a dose into capped steps and can put the next step on a Live Activity, so you do not pour it all at once."),
        ("Does it store my tank readings?",
         "Only if you save them, and only on device. There is no account, no backend, no record limit and no subscription.")],
  data_items=["<strong>Tanks:</strong> volume in litres or gallons, label, target ranges.",
              "<strong>Readings:</strong> alkalinity, calcium, magnesium, salinity or nitrate values you enter with a date.",
              "<strong>Feedback:</strong> a message you compose in the system mail app."],
  does_not="does not test water, does not connect to probes, and does not read your camera or photos.",
  ai="Explanations only: an on-device model may turn a computed dose into a sentence. It never derives an equivalent or changes a number.",
  disclaimer="SaltMath is a calculator. It does not replace reagent instructions or a biologist's judgement."),

"bakemath": dict(
  name="BakeMath", price="$3.99", tagline="Sourdough timing from dough temperature and grams from any target weight",
  bullets=["Q10 model: rate doubles per 10 C, anchored at 26 C for 5 hours.",
           "Cold retard and starter peak windows computed, not estimated.",
           "Desired dough temperature solved for water temperature, friction included.",
           "Baker's percentages converted to grams for any target dough weight."],
  faqs=[("How does temperature change the time?",
         "The Q10 model doubles the fermentation rate for every 10 C rise, anchored at 26 C for 5 hours: 16 C becomes about 10 hours, 36 C about 2.5. The app returns both the duration and the clock time it ends."),
        ("What about cold retard overnight?",
         "At 4 C the 5-hour reference stretches to roughly 23 hours, which is how shape-tonight-bake-tomorrow becomes a schedule rather than a guess. Folds and the shape are placed against that window."),
        ("How is water temperature calculated?",
         "Desired dough temperature times three, minus flour temperature, minus room temperature, minus the friction factor: 0 for hand mixing and 13 C for a stand mixer. A negative result is reported as an error instead of being used."),
        ("Can it scale a recipe to a target weight?",
         "Yes. Flour is 100 percent with water, salt and starter in proportion, and the reverse solve gives grams for a target dough weight: 1000 g yields 507.6 g flour, 380.7 g water, 10.2 g salt and 101.5 g starter."),
        ("Does it check whether my dough is ready?",
         "No. It does not photograph or score a starter and does not replace the poke test. It computes timing and formulas; the judgement stays with you.")],
  data_items=["<strong>Recipes:</strong> hydration, salt and starter percentages, reference time and temperature.",
              "<strong>Bakes:</strong> planned stages, dough temperature readings, and the fold schedule you accept.",
              "<strong>Feedback:</strong> a message you compose in the system mail app."],
  does_not="does not use the camera, does not analyse photos of dough or starter, and does not read your calendar or contacts.",
  ai="Explanations only: an on-device model may phrase a computed time in words. It never estimates fermentation state.",
  disclaimer="BakeMath is arithmetic for timing and formulas. It assumes an active starter and a stable dough temperature."),
}


def support_html(a):
    bullets = "\n".join(f"<li>{b}</li>" for b in a["bullets"])
    qas = "\n".join(f'<div class="qa">\n<h3>{q}</h3>\n<p>{ans}</p>\n</div>' for q, ans in a["faqs"])
    return head(f"Support &amp; FAQ — {a['name']}", CSS) + f"""<header>
<a href="index.html">← {a['name']}</a>
<h1>Support &amp; FAQ</h1>
<p class="meta">{a['tagline']}</p>
</header>
<main>
<section>
<h2>Contact</h2>
<p>Email: <a href="mailto:463102527@qq.com">463102527@qq.com</a></p>
<p>In the app, open <strong>Settings → Feedback</strong> to compose a message in your system mail app. The app writes a draft and uploads nothing until you send it yourself.</p>
</section>

<section>
<h2>Quick facts</h2>
<ul>
<li><strong>Platform:</strong> iPhone and iPad; Apple ecosystem only. Not on Android or web.</li>
<li><strong>Language:</strong> English only.</li>
<li><strong>Regions:</strong> all overseas App Store regions except mainland China.</li>
<li><strong>Data posture:</strong> local-first; no account, no backend, no analytics SDK.</li>
<li><strong>Pricing:</strong> one-time purchase at {a['price']}. No subscription, no in-app purchase.</li>
</ul>
</section>

<section>
<h2>What it does</h2>
<ul>
{bullets}
</ul>
</section>

<section>
<h2>Frequently asked questions</h2>
{qas}
</section>

<section>
<h2>Known limits</h2>
<p>{a['disclaimer']}</p>
<p class="note">Last updated: December 10, 2026</p>
</section>
</main>
</div>
</body>
</html>
"""


def privacy_html(a):
    items = "\n".join(f"<li>{i}</li>" for i in a["data_items"])
    return head(f"Privacy Policy — {a['name']}", CSS) + f"""<header>
<a href="index.html">← {a['name']}</a>
<h1>Privacy Policy</h1>
<p class="meta">Last updated: December 10, 2026 · Effective date: December 10, 2026</p>
</header>
<main>

<section>
<h2>1. Who we are</h2>
<p>{a['name']} ("the app") — {a['tagline'].lower()}. The data controller is the developer account listed on the App Store product page. Contact: <a href="mailto:463102527@qq.com">463102527@qq.com</a>.</p>
</section>

<section>
<h2>2. What the app processes</h2>
<p>The app is local-first: no account, no cross-device sync, no analytics or advertising SDK. It processes only what you enter:</p>
<ul>
{items}
</ul>
<p>The app {a['does_not']}</p>
</section>

<section>
<h2>3. Where data is stored</h2>
<ul>
<li><strong>Local-first:</strong> everything you enter lives in the app's on-device store.</li>
<li><strong>No sync in this build:</strong> there is no server, no account and no backup service. Removing the app removes its local data.</li>
<li><strong>Attachments:</strong> anything you attach stays inside the app sandbox and is never uploaded.</li>
</ul>
</section>

<section>
<h2>4. How the data is used</h2>
<ul>
<li>To run the calculation you asked for and show the result with its inputs.</li>
<li>To keep your record list and history on device between launches.</li>
<li>To respond to feedback you send by email.</li>
</ul>
<p>We do <strong>not</strong> sell this data, use it for advertising, or build profiles from it.</p>
</section>

<section>
<h2>5. AI features</h2>
<p>{a['ai']}</p>
<p>The current build sends no text to any third-party or remote AI service and uses no API key or hosted model.</p>
</section>

<section>
<h2>6. Sharing</h2>
<p>We share nothing by default. Data leaves the app only when you export or share a result, or send a feedback email yourself. Legal disclosure happens only where required by law or valid process.</p>
</section>

<section>
<h2>7. Your rights and choices</h2>
<ul>
<li><strong>Export</strong> your records locally at any time.</li>
<li><strong>Delete</strong> individual records or erase all app data in Settings.</li>
<li><strong>Decline permissions;</strong> core calculation works without them.</li>
</ul>
</section>

<section>
<h2>8. Children</h2>
<p>The app is not directed at children under 13 and collects no personal data from anyone, so no verifiable parental consent flow is required.</p>
</section>

<section>
<h2>9. Changes and contact</h2>
<p>Material changes to this policy are posted on this page with a new date. Questions: <a href="mailto:463102527@qq.com">463102527@qq.com</a>.</p>
<p class="note">{a['disclaimer']}</p>
</section>
</main>
</div>
</body>
</html>
"""


ROOT = r"C:\Users\Administrator\Desktop\AppGallery\工厂\上架包"
for slug, a in APPS.items():
    d = os.path.join(ROOT, slug)
    os.makedirs(d, exist_ok=True)
    with open(os.path.join(d, "support.html"), "w", encoding="utf-8") as f:
        f.write(support_html(a))
    with open(os.path.join(d, "privacy.html"), "w", encoding="utf-8") as f:
        f.write(privacy_html(a))
    print(slug, "ok")
print("DONE")
