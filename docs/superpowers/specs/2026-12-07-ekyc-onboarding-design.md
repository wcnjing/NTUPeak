# Digital Account Opening with eKYC — Design

Date: 2026-12-07 · Revised 2026-12-08 (timeout focus, see §1a) · Status: revision awaiting team review

## 1. Intent and why

PhillipBank (Cambodia) already has a "quick account" flow: verify phone → scan ID card / passport → selfie. The scan step uses Regula OCR, which regularly misreads letters when the photo is poor (dark, glare, blur). Bad reads cause wrong data, rejections and drop-off.

### 1a. What we learned (2026-12-08) and how it changes the prototype

- The bank's **main** scan problem is that **the scanner times out frequently without a successful scan**.
- The bank runs Regula SDK **9.5 (iOS) / 9.6 (Android), FullAuth package** — recent, Khmer-capable, top tier.
- **The same card on the same phone scans successfully in Regula's own demo app but times out in the bank app.** So Regula can read the card; the difference is the app's setup (timeout settings, quality thresholds, scenario, capture screen, document database).
- The bank's app receives Regula's completion callback with an action (e.g. timeout) but, as far as we know, does not use the partial results that explain *why* it timed out.

So our prototype now leads with **"what a well-configured scan flow does about timeouts"**:
1. a scan timer that starts when the card is first detected, not when the camera opens;
2. on timeout, a **specific reason** ("too much glare — tilt the card") instead of a bare failure, then retry;
3. after N timeouts, a **manual photo** option; if that still can't be read, hand-off to a human reviewer (existing §7.3);
4. every scan session **reports its outcome and reason** (no personal data), and the console has a **Scan diagnostics** page showing timeout rate by reason, side, device and scanner-settings version;
5. scanner settings (timeout length, timer start, manual-photo threshold, show reason) are **editable and versioned**, with an illustrative "legacy-style" preset, so the demo can show the same phone failing under one setting and succeeding under another.

The pitch: *Regula isn't the problem; the implementation is (Solution 1: keep Regula, fix the setup).* The prototype is the concrete picture of "fixed".

We are building a **working prototype** of the whole brief (3-week student project, team of 4–5, mentor from PhillipBank Integration Development):

1. a mobile-friendly customer application flow,
2. simulated verification (OCR, face match) with confidence scores,
3. a configurable rules engine giving approve / review / reject,
4. a back-office reviewer console with a complete audit trail.

Our headline improvement is **Step 2, the document scan**: coach the user to a good photo *before* capture, then let them confirm what was read or rescan — never type over it.

Team framing: *How might we let both tech-literate and less tech-literate customers aged 18–35 confidently open a PhillipBank account without human help?*

Evaluation criteria (from the brief): UX quality of the customer journey, soundness of decision logic, completeness of audit trail, awareness of compliance (KYC, data privacy).

## 2. Goals, non-goals, anti-goals

**Goals**
- A two-device live demo: customer applies on a real phone; the application appears in the reviewer console on a laptop.
- Live, real image-quality coaching during document capture (lighting, glare, blur, framing).
- No scan ever ends in a bare "timed out": every timeout names its reason and offers a next step (§7.1b).
- Measurable scanning: every scan session's outcome and reason is recorded and shown on a diagnostics page (§9).
- Real in-browser OCR so the system genuinely makes mistakes, which the confirm-or-rescan flow then handles.
- Decisions that are explainable: every outcome lists the rules that fired and the inputs they saw.
- Every event (customer step, system decision, reviewer action, rule change) recorded in an append-only audit trail.
- Simple UI: ~2 questions per page, icons alongside text, large touch targets.

**Non-goals**
- Production security, real identity verification, real face recognition, real SMS.
- Native iOS/Android apps (mobile web is the prototype).
- Integration with Regula, core banking or the real NBC/watchlist sources.

**Anti-goals (failure even if it "works")**
- **The user can edit OCR'd identity fields.** Only *confirm* or *rescan* are allowed. (Team decision — removes a fraud vector and keeps every identity value traceable to an image.)
- A user stuck in an endless rescan loop with no way forward.
- A timeout screen that doesn't say why or what to do next.
- Decisions made in the browser where the user could tamper with them.
- An audit trail that can be silently edited or has gaps.

## 3. Constraints

- 3 weeks, 4–5 students. Stack must be one the team can read and extend: **React + TypeScript**.
- No Regula SDK access → OCR and quality checks are built ourselves or mocked.
- Phone camera APIs require **HTTPS** → demo via HTTPS tunnel or a free host.
- Target users 18–35, Cambodian; English UI first, Khmer as stretch.
- Mock data only — no real personal data in the repo or demo.

## 4. Approaches considered

| | Approach | Trade-off | Verdict |
|---|---|---|---|
| A | Single React app, data in browser storage, no server | Fastest start; but phone and laptop can't share data (no two-device demo) and decisions run on the user's device | Rejected |
| **B** | **React (Vite) front end + small Node/Express TypeScript server + SQLite, one repo** | Plain, familiar layers; rules engine and audit trail on the server; easy to split across a team. Needs a tunnel/host for HTTPS on phone | **Chosen** |
| C | Next.js full-stack + hosted DB/storage (e.g. Vercel + Supabase) | One framework and easy deploy; but needs external DB + file storage and Next's server/client model is a learning curve | Rejected |

## 5. Architecture (decided)

```
NTUPeak/
  client/   React + TS (Vite). Routes: /apply/* (mobile), /console/* (desktop)
  server/   Node + Express + TS. REST API, rules engine, audit log, image storage
  shared/   TS types shared by both (Application, ScanResult, RuleResult, AuditEvent...)
```

- **Database:** SQLite (single file). Images stored on server disk, referenced by ID.
- **Rules engine:** pure TypeScript module in `server/`, no I/O, fully unit-tested. Rule thresholds stored in the DB and editable from the console.
- **OCR:** Tesseract.js runs **in the browser for an instant preview** (so the confirm screen appears fast) **and again on the server against the uploaded image; the server's read is the official one** used for decisions and stored in the record. The server also owns the attempt counter. The browser never sends values the server trusts. *(Claude's call: keeps the "no editing / no tampering" anti-goals true even if someone calls the API directly.)* If the two reads differ, the server's wins and the confirm screen re-renders from it.
- **Image quality checks:** computed in the browser on live camera frames (canvas pixel maths, no AI).
- **Face match:** mocked — server returns a score (see §7.3).

## 6. Customer journey (mobile web, `/apply`)

Visual style (revision 2026-12-08): iOS conventions (large titles, inset grouped lists, sheets, system keypad) in the current app's dark theme and blue; see `docs/mockups/timeout-flow.html`. Design rules for every screen: ≤2 inputs per page, an icon on every step and coaching message, one primary button at the bottom, progress indicator, plain short sentences.

1. **Welcome** — three steps (phone, scan, selfie) like the current app; "Let's start".
2. **Consent** — what data is collected, why, how long it's kept; must tick to continue (data-privacy evidence).
3. **Phone number** → **OTP** (mock; code shown on screen / fixed demo code).
4. **Choose document** — Cambodian ID card or passport.
4a. **Before you scan** (revision 2026-12-08) — four tips to set up good light and a plain background *before* the camera opens, and "we'll scan both sides". Cheapest timeout prevention.
5. **Scan document** (headline feature, §7).
6. **Confirm what we read** — shows extracted fields next to the cropped image. Low-confidence fields highlighted with "Please check this". Buttons: **"Yes, this is correct"** / **"Scan again"**. No editing.
7. **Selfie** — real camera capture with face-in-oval guide; brightness check reused. **Front flash** toggle: a bright white ring fills the screen around the oval to light the face (browsers cannot raise screen brightness, so the tip says "turn your screen brightness up").
8. **A few more details** — address, occupation, purpose of account (2 per page, dropdowns/icons where possible). Name, DOB, ID number come from the scan and are never asked again.
9. **Submit** → **Status** screen: Approved / Under review / Rejected (with plain-language reason). Status page is revisitable via a reference code.

## 7. Document scan (detail)

### 7.1 Live coaching
On each camera frame (throttled, e.g. ~5 fps) compute:
- **Too dark / too bright** — mean luminance outside a range.
- **Glare** — share of near-white saturated pixels inside the card frame above a threshold.
- **Blur** — variance of Laplacian below a threshold.
- **Card not in frame** — no strong rectangular edge content inside the guide box (simple heuristic is fine).

Show one message at a time, icon first (sun, tilt, shaking hand, frame), highest-priority problem first.

**Presentation (seamless, revision 2026-12-08; see `docs/mockups/timeout-flow.html`, "live coaching" tab):** nothing covers the camera view. Guidance lives on the frame: corner brackets coloured white (looking), amber (needs a change), green (good); a small translucent label pinned above the frame with an icon and a 3–5-word phrase ("Tilt to reduce glare", "Move somewhere brighter", "Hold still…"); while all checks pass, a green line traces round the frame over the 1-second hold, then a soft white flash, "Got it", and a 50 ms vibration where supported. A problem must persist 0.6 s before its message shows; a message stays at least 1.2 s; messages crossfade over 0.2 s. Colour never carries meaning alone. No seconds counter: a thin line at the bottom appears only in the last 10 s of the timer. `prefers-reduced-motion` turns off the trace and flash animations. When all checks pass for ~1 second, **auto-capture**. A manual "Take photo yourself" button appears after N timeouts (§7.1b); if the camera is unavailable or denied, a photo-upload fallback is shown straight away.

### 7.1b Scan sessions and timeouts (revision 2026-12-08)

A **scan session** = one camera attempt at one side, from camera open until auto-capture (SUCCESS), manual photo / upload (SUCCESS), timer expiry (TIMEOUT) or the user leaving (CANCELLED). Sessions are separate from the 3 OCR **attempts** per side (§7.3): a timeout uploads nothing and uses no attempt.

- **Timer:** `timeoutSeconds` (default 25). It starts at `FIRST_DETECT` — the first frame where the card is in frame — by default; the alternative `CAMERA_OPEN` exists to reproduce the legacy behaviour.
- **Counting:** each analysed frame records which check failed first (priority order of §7.1) or "all pass". `checkFailCounts` per check are kept for the session.
- **Timeout reason** (pure function): the check that failed in the most frames since the timer started; if every check passed in at least 30% of frames but never for the full 1-second hold → `UNSTEADY` ("Hold your phone still"). Ties use the §7.1 priority.
- **On timeout** (when `showTimeoutReason` is on): a sheet with the reason's icon, one sentence on what to change, and **Try again**. With it off (legacy preset): "Scan timed out. Try again." only.
- **Manual photo:** after `manualCaptureAfterTimeouts` timeouts on a side (default 2; `null` = never), a **Take photo yourself** button appears. The photo still goes through server OCR and the confirm-or-rescan flow; no editing, ever.
- **Report:** every session end posts a `ScanSessionReport` (side, action, capture mode, duration, time until card detected, frames analysed, fail counts, timeout reason, session number, camera resolution, scanner-config version, injected fault if any). The server adds a coarse `deviceClass` (OS + browser from the user agent, e.g. "Android · Chrome") and audits `SCAN_SESSION_ENDED`. No images, no OCR values, no personal data.
- **Server-side rescan reasons:** a captured image that OCR can't read well returns `rescanReason` (`MRZ_NOT_FOUND` → "Show the back with the 3 lines of letters", `CHECK_DIGIT_FAILED` / `LOW_CONFIDENCE` → "Some letters were unclear — avoid glare and hold still"), so the confirm screen is specific too.

**Scanner settings** (`ScannerConfig`, versioned and audited like rules, Admin-editable in the console):

| Setting | Recommended (default) | Legacy-style preset (illustrative — not the bank's real values, which we don't know) |
|---|---|---|
| `timeoutSeconds` | 25 | 15 |
| `timerStart` | `FIRST_DETECT` | `CAMERA_OPEN` |
| `manualCaptureAfterTimeouts` | 2 | `null` (never) |
| `showTimeoutReason` | true | false |

### 7.1c Regula mapping (for the bank's developers)

Our scanner is built behind a small interface shaped like Regula's completion callback, so the improvement maps onto their real SDK. Names below are indicative; check them against Regula's documentation for SDK 9.x.

| Prototype | Regula equivalent |
|---|---|
| `ScanAction` SUCCESS / TIMEOUT / CANCELLED | completion `action` (complete / timeout / cancel) |
| per-check fail counts, timeout reason | partial `results` on timeout: image-quality checks (glare, focus, resolution, perspective, bounds), document type recognised, MRZ status |
| `timeoutSeconds` + `timerStart: FIRST_DETECT` | `processParams.timeout` vs `timeoutFromFirstDetect` / `timeoutFromFirstDocType` |
| `rescanReason` | MRZ / text-field status in results |
| `ScanSessionReport` + diagnostics page | logging those partial results per timeout, which the bank app does not do today |

### 7.1d Fault injection (demo only)

The `/demo` panel can make the **next N scan sessions** (any phone) treat every frame as failing one chosen check (glare, too dark, blur, not in frame), so a timeout with that reason can be demonstrated on stage regardless of room lighting. The camera still shows live video; the session report records `forcedFault`, and the panel action is audited as `DEMO_OVERRIDE`. It never touches OCR or identity values.

### 7.1a Sides to capture (team decision)
- **Cambodian ID card: both sides.** Front first, then back, each a separate capture with its own coaching, its own attempt count (3 each) and its own best-of-attempts merge. Back → MRZ (name, DOB, document number, expiry, sex, nationality + check digits). Front → printed name (Khmer, and Latin if printed) and DOB, read with Tesseract's Khmer (`khm`) + English models.
- **Passport: one capture** (photo page) → MRZ + printed Latin name.
- The confirm screen shows both sides' reads together; "Scan again" lets the user pick which side to redo.
- The builder should verify the real Cambodian ID layout (what is printed on each side, Khmer vs Latin) early in week 1, since it sets the front-side OCR work.

### 7.2 Reading and confirming
- OCR runs on the captured image. For passports and ID cards, read the **MRZ** (machine-readable lines) and validate its **check digits** — a failed check digit means a misread and counts as a low-confidence field.
- Fields: full name, date of birth, document number, expiry date, sex, nationality.
- **Best-of-attempts merge:** across rescans, keep the highest-confidence value for each field.
- Every attempt (image, raw OCR text, per-field values and confidences, quality metrics) is saved and audited.

### 7.3 Escape hatch
After **3 attempts** with any required field still below threshold: stop asking. Show "We'll check this for you", continue the application, and mark it `OCR_UNREADABLE` so it goes to manual review with all attempt images.

### 7.4 Mock face match
Score is generated by the server (random within a "good" band by default).

**Demo control panel** (hidden route `/demo`) *(Claude's call)*: it **never overrides OCR'd identity values** — those always come from a scanned image. Identity-based scenarios (under-age, expired, watchlist, duplicate) come from **which printed test document is scanned**. The panel only:
- sets the face-match score for the **next submission** (good / low / very low), since face match is mocked anyway;
- adds or removes mock watchlist entries;
- resets the demo database.
Every panel action is recorded as a `DEMO_OVERRIDE` audit event and shown with a badge in the console.

## 8. Rules engine

Input: the submitted application (merged OCR fields + confidences, attempt count, face score, form answers, document flags). Output: `{ outcome: APPROVE | REVIEW | REJECT, firedRules: [{id, outcome, reason, inputs}] }`. Final outcome = most severe fired rule (REJECT > REVIEW > APPROVE); no rules fired = APPROVE.

Default rules (thresholds editable in console):

| Rule | Condition | Outcome |
|---|---|---|
| Under-age | Age from DOB < 18 | REJECT |
| Document expired | Expiry date in the past | REJECT |
| Missing document | No ID image or no selfie | REJECT |
| OCR unreadable | Escape hatch used | REVIEW |
| Low OCR confidence | Any required field below threshold (default 0.80) | REVIEW |
| MRZ check failed | Any check digit invalid in final read | REVIEW |
| Name mismatch | Printed name (ID front / passport photo page) vs MRZ name differ beyond fuzzy threshold (Latin compared to Latin; if only a Khmer name is printed, transliterate or skip the rule and note it) | REVIEW |
| DOB mismatch | ID-card front DOB vs back MRZ DOB differ | REVIEW |
| Low face match | Face score < 0.85 | REVIEW |
| Very low face match | Face score < 0.50 | REJECT |
| Watchlist hit | Name (fuzzy) + DOB matches mock watchlist entry | REVIEW |
| Duplicate applicant | Same document number already has an open/approved application | REVIEW |

**Trusted inputs only for automatic REJECT** *(Claude's call)*: each OCR'd value carries its confidence and whether its MRZ check digit passed. A REJECT rule that depends on an OCR'd field (Under-age, Document expired) only rejects if that field is *trusted* (confidence ≥ threshold and check digit valid); otherwise it fires as REVIEW with reason "could not verify <field>". So a misread or unreadable document always reaches a human, never an automatic rejection.

**Required fields** (for the confidence threshold and the escape hatch): full name, date of birth, document number, expiry date. Sex and nationality are captured but informational.

Watchlist hits go to REVIEW, not REJECT: fuzzy matches produce false positives and a human must decide (explain this in the demo). Mock watchlist is a seeded table, viewable in the console.

Stretch: a simple weighted **risk score** (0–100) computed alongside the rules and shown to reviewers; rules remain the decision-maker.

## 9. Reviewer console (desktop web, `/console`)

- **Login** — mock sign-in by picking a seeded staff user (roles: Reviewer, Admin). Identity recorded on every action.
- **Queue** — applications in REVIEW, oldest first; filters by rule fired. ID numbers masked in the list.
- **Application detail** — applicant data, all scan attempts (images, OCR values, confidences, quality metrics), selfie + face score, fired rules with reasons, full audit timeline.
- **Decide** — Approve or Reject; **reason required** (pick from a list + free-text). Decision is final and audited.
- **Rules settings** (Admin) — view/edit thresholds and toggle rules; every change audited with before/after values. Applications record which rules-config version decided them.
- **Watchlist** (Admin) — view the mock list.
- **Scanner settings** (Admin) — edit `ScannerConfig` (§7.1b), apply the Recommended or Legacy-style preset; before/after diff, versioned, audited as `SCANNER_CONFIG_CHANGED`.
- **Scan diagnostics** (all staff) — the page the bank lacks today: sessions, success vs timeout rate, median seconds to capture, timeouts by reason, by side, by device class, capture modes (auto / manual / upload), OCR hand-offs, and a **comparison by scanner-config version** (the before/after view). Built only from scan-session reports — no personal data.
- **Application detail** also lists that application's scan sessions per side (outcome, reason, duration).
- **Stretch:** step-by-step drop-off funnel chart built from customer audit events.

## 10. Audit trail

- One append-only `audit_events` table: `id, timestamp, actor (customer ref / system / staff id), application_id, event_type, payload JSON, prev_hash, hash`.
- **Hash chain:** each event stores the hash of the previous one, so any edit or deletion is detectable. Console shows a "chain verified" indicator.
- Events cover: each customer step entered/completed, consent given, every scan session end (`SCAN_SESSION_ENDED`), every scan attempt, submission, rules evaluation (with config version and fired rules), reviewer viewed application, reviewer decision + reason, rule and scanner config changes.
- No update or delete endpoints for audit data exist.
- **No personal data in audit payloads** *(Claude's call)*: payloads hold IDs, outcomes, rule IDs, confidences, thresholds and SHA-256 hashes of personal values/images — never names, DOBs, ID numbers or raw OCR text. Personal data lives in normal tables (`applications`, `scan_attempts`, `images`) that the retention purge can delete. The purge itself is an audit event. The chain stays intact, and the hashes still prove what was seen at the time.

## 11. Compliance and privacy (to demonstrate)

- Explicit consent screen with purpose and retention period.
- Data minimisation: only fields needed for KYC are collected.
- ID numbers masked in lists; full data only in detail view, and viewing is audited.
- Role-based access (Reviewer vs Admin).
- Retention setting shown in console (e.g. rejected applications' images purged after N days — a manual "run purge" button is enough).
- Mock data only; explain in the deck what production would add (encryption at rest, real liveness, NBC requirements).

### Test documents (team decision)
- **Scenarios and live demo:** printed synthetic SPECIMEN documents from `test-documents/` (generator `generate.mjs`, outputs in `test-documents/out/`). 9 documents: clean ID, under-age, expired, watchlist, name mismatch, DOB mismatch, bad MRZ check digit, clean passport, under-age passport. Generic layout (not a replica of any real ID), issuing state `UTO` (ICAO's fictional specimen code), SPECIMEN banner and watermark, silhouette photos. `manifest.json` holds the ground truth for OCR tests; `watchlist-seed.json` seeds the mock watchlist.
- **Teammates' own real IDs:** allowed *only* to tune camera coaching/OCR on real card material — with the owner's consent, kept in the git-ignored `local-real-ids/` folder, never committed, never uploaded to the hosted demo, deleted after use.
- Known limit: the MRZ is printed in Courier New bold, not OCR-B. If MRZ OCR accuracy is poor, install an OCR-B font and regenerate.

### Demo storyline (revision 2026-12-08)
1. Admin applies the **Legacy-style preset**. Presenter injects a glare fault for 2 sessions. Phone scans card 01 → "Scan timed out. Try again." twice, no way forward — the bank's current experience.
2. Admin applies **Recommended**. Same fault → timeout sheet says "Too much glare — tilt the card"; after 2 timeouts "Take photo yourself" appears → photo → confirm screen → journey completes.
3. Console **Scan diagnostics** shows timeout rate and reasons per config version: the before/after the bank can't see today.

## 12. Stretch goals (only after the core works end to end)

1. Khmer/English language toggle (structure strings for i18n from day one so this is cheap). Timeout and coaching messages are the first strings to translate.
2. Application status notifications (in-app status page updates; mock SMS log).
3. Risk score alongside rules (§8).
4. Drop-off funnel (§9).

## 13. Left to the builder

- Exact thresholds for quality checks (tune on real phones).
- UI component library and styling approach.
- API route shapes and DB schema details beyond §10.
- How to split work across the team.
- Hosting choice for the demo (HTTPS tunnel vs free host).
- Fuzzy-matching algorithm for names.
