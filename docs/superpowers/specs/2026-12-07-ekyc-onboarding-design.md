# Digital Account Opening with eKYC — Design

Date: 2026-12-07 · Status: draft, awaiting team approval

## 1. Intent and why

PhillipBank (Cambodia) already has a "quick account" flow: verify phone → scan ID card / passport → selfie. The scan step uses Regula OCR, which regularly misreads letters when the photo is poor (dark, glare, blur). Bad reads cause wrong data, rejections and drop-off.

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

Design rules for every screen: ≤2 inputs per page, an icon on every step and coaching message, one primary button at the bottom, progress indicator, plain short sentences.

1. **Welcome** — three steps (phone, scan, selfie) like the current app; "Let's start".
2. **Consent** — what data is collected, why, how long it's kept; must tick to continue (data-privacy evidence).
3. **Phone number** → **OTP** (mock; code shown on screen / fixed demo code).
4. **Choose document** — Cambodian ID card or passport (big icon buttons).
5. **Scan document** (headline feature, §7).
6. **Confirm what we read** — shows extracted fields next to the cropped image. Low-confidence fields highlighted with "Please check this". Buttons: **"Yes, this is correct"** / **"Scan again"**. No editing.
7. **Selfie** — real camera capture with face-in-oval guide; brightness check reused.
8. **A few more details** — address, occupation, purpose of account (2 per page, dropdowns/icons where possible). Name, DOB, ID number come from the scan and are never asked again.
9. **Submit** → **Status** screen: Approved / Under review / Rejected (with plain-language reason). Status page is revisitable via a reference code.

## 7. Document scan (detail)

### 7.1 Live coaching
On each camera frame (throttled, e.g. ~5 fps) compute:
- **Too dark / too bright** — mean luminance outside a range.
- **Glare** — share of near-white saturated pixels inside the card frame above a threshold.
- **Blur** — variance of Laplacian below a threshold.
- **Card not in frame** — no strong rectangular edge content inside the guide box (simple heuristic is fine).

Show one message at a time, icon first (sun, tilt, shaking hand, frame), highest-priority problem first. When all checks pass for ~1 second, **auto-capture**. A manual capture button is also available.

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
- **Stretch:** step-by-step drop-off funnel chart built from customer audit events.

## 10. Audit trail

- One append-only `audit_events` table: `id, timestamp, actor (customer ref / system / staff id), application_id, event_type, payload JSON, prev_hash, hash`.
- **Hash chain:** each event stores the hash of the previous one, so any edit or deletion is detectable. Console shows a "chain verified" indicator.
- Events cover: each customer step entered/completed, consent given, every scan attempt, submission, rules evaluation (with config version and fired rules), reviewer viewed application, reviewer decision + reason, rule config changes.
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

## 12. Stretch goals (only after the core works end to end)

1. Khmer/English language toggle (structure strings for i18n from day one so this is cheap).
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
