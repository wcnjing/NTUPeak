# Plan C — Reviewer Console & Demo Panel Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The desktop console at `/console/*` where staff review flagged applications, decide with reasons, see the audit trail, **see why scans time out (Scan diagnostics)**, and admins tune rules and scanner settings; plus the `/demo` presenter panel.

> **Revision 2026-12-08 (timeout focus, spec §1a, §7.1b–d, §9):** C1 adds API methods and labels, C3 shows scan sessions, C5 adds Scanner settings, C6 adds fault injection, and new **Task C7** builds the Scan diagnostics page — the centrepiece of the pitch. If time is short, C7 comes before C5's watchlist/privacy pages.

**Architecture:** Routes inside the same React app as Plan B (`client/`). One typed `ConsoleApi` module; pages are thin over it. Rule descriptions and event labels live in lookup tables so new rules/events only need a table entry.

**Tech Stack:** React 19, TypeScript, React Router 7, Vitest + Testing Library. Types from `@ntupeak/shared`.

**Spec:** `docs/superpowers/specs/2026-12-07-ekyc-onboarding-design.md`
**API contract:** Plan A, Task A9 table. Before the server exists, use `client/src/console/mockConsoleApi.ts` (Task C1).

## Global Constraints

- Every console request sends `X-Staff-Id`; identity comes only from the mock login picker (seeded `rev1`, `rev2` Reviewers; `adm1` Admin).
- Lists show **masked** document numbers; full personal data only on the detail page (whose load the server audits).
- Decisions: Approve/Reject only, **reason code required** (`APPROVE_REASONS`/`REJECT_REASONS`), note required (1–500 chars) when reason = `OTHER`; confirm dialog; decision is final (no undo UI).
- Rules settings and Purge are Admin-only (hide for Reviewers; server also enforces 403).
- Threshold inputs constrained to [0,1]; `minAge` 16–25.
- Audit timeline is read-only; show chain status from `/api/console/audit/verify` as "Audit chain verified ✓ (n events)" or a red "Audit chain broken at event #id".
- Desktop-first layout, min width 1024 px; plain readable tables.
- Scanner settings are Admin-only (same guard as Rules). Scan diagnostics is visible to all staff.
- Diagnostics shows only aggregate, non-personal data; it never links a device class to an applicant.
- Sessions with an injected (demo) fault are excluded from diagnostics by default and labelled "demo" wherever shown.

## Review Focus

1. **Two reviewers open the same application; one decides first** — the second's submit gets `409`; show "Already decided by another reviewer" and reload the detail. → Task C4 test `stale decision shows already decided`.
2. **Application with OCR hand-off and missing values** — detail page renders `—` for null fields and shows all attempt images; no crash. → Task C3 test `renders null fields and handed-off attempts`.
3. **Reviewer opens an admin URL directly** (`/console/rules`) — "Admins only" page, no form. → Task C5 test `reviewer sees admins only on rules route`.
4. **Empty queue** — friendly empty state, not a blank table. → Task C2 test `empty queue shows empty state`.
5. **Invalid threshold typed** (`1.5`, empty) — Save disabled with inline error; nothing sent. → Task C5 test `invalid threshold blocks save`.
6. **No scan sessions yet** (fresh demo DB) — diagnostics shows an empty state explaining where the data comes from, no division by zero / `NaN%`. → Task C7 test `no sessions shows empty state`.
7. **Only one config version has data** — the before/after comparison shows the single version and the hint "Change scanner settings to compare", not an empty chart. → Task C7 test `single version shows compare hint`.

---

## File Structure

```
client/src/console/consoleApi.ts        ConsoleApi interface + fetch impl
client/src/console/mockConsoleApi.ts
client/src/console/staffSession.ts      current staff in sessionStorage
client/src/console/labels.ts            RULE_LABELS, EVENT_LABELS, REASON_LABELS
client/src/console/ConsoleLayout.tsx    nav, staff badge, chain status badge
client/src/console/pages/Login.tsx, Queue.tsx, Applications.tsx, Detail.tsx, Rules.tsx, Scanner.tsx, Diagnostics.tsx, Watchlist.tsx, Privacy.tsx, Funnel.tsx (stretch)
client/src/console/components/DecisionPanel.tsx, AttemptCard.tsx, AuditTimeline.tsx, ScanSessionList.tsx, BarList.tsx
client/src/demo/DemoPanel.tsx
client/test/console/**
```

---

### Task C1: Console shell, login picker, API layer, labels

**Files:**
- Create: `consoleApi.ts`, `mockConsoleApi.ts`, `staffSession.ts`, `labels.ts`, `ConsoleLayout.tsx`, `pages/Login.tsx`; register `/console/*` routes in `App.tsx`
- Test: `client/test/console/shell.test.tsx`

**Interfaces:**
- Produces:
  - `interface ConsoleApi { staff(): Promise<Staff[]>; queue(rule?: RuleId): Promise<QueueItem[]>; applications(status?: AppStatus): Promise<QueueItem[]>; detail(id): Promise<ApplicationDetail>; audit(id): Promise<AuditEvent[]>; decide(id, d: {outcome:'APPROVE'|'REJECT'; reasonCode: string; note?: string}): Promise<void>; rules(): Promise<RulesConfig>; saveRules(c: Omit<RulesConfig,'version'>): Promise<RulesConfig>; watchlist(): Promise<WatchlistEntry[]>; verifyChain(): Promise<{ok:boolean; count?:number; brokenAtId?:number}>; retention(): Promise<{rejectedImageRetentionDays:number}>; purge(): Promise<{purgedApplications:number; purgedImages:number}>; funnel(): Promise<{step:string; entered:number}[]> }`
  - Uses `QueueItem`, `ApplicationDetail`, `WatchlistEntry` from `@ntupeak/shared` (defined in Plan A).
  - `RULE_LABELS: Record<RuleId, {title: string; explain: string}>` (e.g. `WATCHLIST_HIT`: "Possible watchlist match" / "Name and date of birth closely match a watchlist entry. Fuzzy matches can be false positives — compare carefully.")
  - `EVENT_LABELS: Record<AuditEventType, string>`
  - `REASON_LABELS: Record<(typeof APPROVE_REASONS)[number] | (typeof REJECT_REASONS)[number], string>`
  - `<RequireStaff role?: 'ADMIN'>` route guard → Login when no staff, "Admins only" when role mismatch.
  - Revision 2026-12-08 — `ConsoleApi` also has `scannerConfig(): Promise<ScannerConfig>`, `saveScannerConfig(c: Omit<ScannerConfig,'version'>): Promise<ScannerConfig>`, `diagnostics(opts?: {includeForced?: boolean}): Promise<DiagnosticsSummary>`; labels add `TIMEOUT_REASON_LABELS: Record<TimeoutReason, string>` (e.g. GLARE "Glare", UNSTEADY "Never steady") and `CAPTURE_MODE_LABELS`; nav adds "Scan diagnostics" (all staff) and "Scanner settings" (Admin). Mock API returns a canned `DiagnosticsSummary` with two config versions.

- [ ] **Step 1: Write failing tests**: `login lists seeded staff and stores choice`; `requests carry X-Staff-Id`; `no staff redirects to login`; `layout shows chain verified badge`; `layout shows chain broken badge`; `every RuleId and AuditEventType has a label` (iterate the unions via exported arrays `ALL_RULE_IDS`, `ALL_EVENT_TYPES` from shared); `every TimeoutReason has a label` (`ALL_TIMEOUT_REASONS`); `reviewer nav hides scanner settings`.
- [ ] **Step 2: Run** `npm test -w client -- console` → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(console): shell, login, api layer, labels`

### Task C2: Review queue and all-applications list

**Files:**
- Create: `pages/Queue.tsx`, `pages/Applications.tsx`
- Test: `client/test/console/queue.test.tsx`

**Interfaces:**
- Consumes: `ConsoleApi.queue/applications`, `RULE_LABELS`.
- Queue: table (Reference, Document type, Masked doc no., Submitted — relative time, Flags as rule chips); filter dropdown by rule; row click → detail; auto-refresh every 15 s.
- Applications: same table with status filter (all statuses) and outcome badge.

- [ ] **Step 1: Write failing tests**: `queue rows show rule chips`; `filter by rule calls api with rule`; `empty queue shows empty state`; `row click opens detail`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(console): review queue and applications list`

### Task C3: Application detail with attempts and audit timeline

**Files:**
- Create: `pages/Detail.tsx`, `components/AttemptCard.tsx`, `components/AuditTimeline.tsx`
- Test: `client/test/console/detail.test.tsx`

**Interfaces:**
- Consumes: `ConsoleApi.detail/audit`, `RULE_LABELS`, `EVENT_LABELS`.
- Layout (two columns):
  - Left: **Why flagged** (fired rules: title, explain, outcome, key inputs like "confidence 0.62 < 0.80", "similarity 0.93"); **Identity read** (merged fields with confidence bars and ✓/✗ check-digit marks; printed vs MRZ name side by side when NAME_MISMATCH fired); **Selfie** with face score; **Details** (address, occupation, purpose).
  - Right: **Scan attempts** grouped by side — `AttemptCard` per attempt: image (click to zoom), attempt no., quality metrics, per-field values + confidence; badge "Handed off" on the side if applicable. Above the attempts of each side, `ScanSessionList` (revision 2026-12-08): one compact row per session — outcome chip (Success / Timeout / Cancelled), reason label for timeouts, capture mode, duration in seconds, "demo" tag when forced — e.g. "Front: 2 timeouts (glare, glare) → manual photo after 61 s". **Audit timeline**: chronological, actor, label, payload summary, short hash.
- Null values render `—`.

- [ ] **Step 1: Write failing tests**: `shows fired rules with explanations`; `shows printed and MRZ names side by side for name mismatch`; `renders null fields and handed-off attempts`; `timeline lists events in order with actor`; `scan sessions summarised per side with timeout reasons`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(console): application detail and audit timeline`

### Task C4: Decision panel

**Files:**
- Create: `components/DecisionPanel.tsx`; mount in `Detail.tsx` when status is `IN_REVIEW`
- Test: `client/test/console/decision.test.tsx`

**Interfaces:**
- Consumes: `ConsoleApi.decide`, `APPROVE_REASONS`, `REJECT_REASONS`, `REASON_LABELS`.
- Approve / Reject toggle → reason select (list depends on outcome) → note textarea (required when `OTHER`, else optional) → **Confirm decision** opens a dialog restating outcome + reason → submit. After success: panel replaced by "Decided by {staff} — {outcome}, {reason}" and timeline reloads.

- [ ] **Step 1: Write failing tests**: `confirm disabled until reason chosen`; `OTHER requires note`; `reject reasons differ from approve reasons`; `successful decision reloads timeline`; `stale decision shows already decided` (api rejects 409).
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(console): decision panel with required reasons`

### Task C5: Admin — rules settings, scanner settings, watchlist, privacy & retention

**Files:**
- Create: `pages/Rules.tsx`, `pages/Scanner.tsx`, `pages/Watchlist.tsx`, `pages/Privacy.tsx`
- Test: `client/test/console/admin.test.tsx`

**Interfaces:**
- Consumes: `ConsoleApi.rules/saveRules/scannerConfig/saveScannerConfig/watchlist/retention/purge`, `SCANNER_PRESETS`.
- Rules: one row per `RuleId` (toggle + label + explain) and numeric fields for each threshold; "Current version: n"; Save shows a diff dialog (before → after) then calls `saveRules`.
- Scanner (revision 2026-12-08): fields `timeoutSeconds` (5–120), `timerStart` (radio: "When the card is first seen" / "When the camera opens"), `manualCaptureAfterTimeouts` (select 1–5 or "Never"), `showTimeoutReason` (toggle); two preset buttons **Recommended** and **Legacy-style (illustrative)** that fill the form (not save); each field has a one-line explanation and its Regula equivalent from spec §7.1c; Save → same diff dialog → `saveScannerConfig`; "Current version: n".
- Watchlist: read-only table (name, DOB, reason) with note "Mock list for testing".
- Privacy: retention days, "Run purge now" (Admin) with confirm and result counts; a static panel listing the data-protection measures (consent, masking, audit without personal data, role-based access, retention).

- [ ] **Step 1: Write failing tests**: `reviewer sees admins only on rules route`; `invalid threshold blocks save`; `save shows diff then posts`; `purge shows counts`; `legacy preset fills form without saving`; `scanner timeout out of range blocks save`; `never option saves null`; `reviewer sees admins only on scanner route`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(console): rules and scanner settings, watchlist, privacy`

### Task C6: Demo presenter panel

**Files:**
- Create: `client/src/demo/DemoPanel.tsx`, `client/src/demo/demoApi.ts`; route `/demo`
- Test: `client/test/demo.test.tsx`

**Interfaces:**
- Consumes: Plan A demo routes.
- UI: "Next face match" (Good / Low / Very low) buttons showing the current selection; watchlist add (name + DOB) / remove; **Reset demo data** with confirm; a cheat-sheet table of the 9 printed test documents and their expected outcome (import `test-documents/out/manifest.json` at build time).
- Revision 2026-12-08 — **Force scan timeouts**: pick a fault (Glare / Too dark / Blurry / Card not in frame) and a count (1–10, default 2) → `POST /api/demo/scanner-fault`; shows "Next 2 scans will time out with: Glare" and a **Clear** button (`fault: null`). Plus a **Demo script** box with the 3-step storyline from spec "Demo storyline", each step linking to the right console page.

- [ ] **Step 1: Write failing tests**: `face band buttons post band`; `reset requires confirm`; `cheat sheet lists all manifest documents`; `force timeout posts fault and count`; `clear posts null fault`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: End-to-end two-device check**: phone applies with card 04 → appears in queue within 15 s with `WATCHLIST_HIT` → reviewer approves with `WATCHLIST_FALSE_POSITIVE` → phone "Check status" shows approved → audit chain badge still verified.
- [ ] **Step 6: Commit** `feat(demo): presenter panel`

### Task C7: Scan diagnostics page (revision 2026-12-08)

**Files:**
- Create: `pages/Diagnostics.tsx`, `components/BarList.tsx`; route `/console/diagnostics`
- Test: `client/test/console/diagnostics.test.tsx`

**Interfaces:**
- Consumes: `ConsoleApi.diagnostics`, `TIMEOUT_REASON_LABELS`, `CAPTURE_MODE_LABELS`.
- Produces: `<BarList rows={{label: string; value: number; note?: string}[]} format?: (n) => string />` — plain horizontal CSS bars (no chart library), largest first, value printed at the bar end; accessible as a `<table>` with visually hidden headers.
- Layout, top to bottom:
  1. **Headline tiles:** Scan sessions · Success rate · **Timeout rate** · Median seconds to capture · OCR hand-offs.
  2. **Before / after by scanner settings:** one row per config version — "v1 (Legacy-style): 80% timeouts of 5 sessions" vs "v2 (Recommended): 20% …" — rendered with `BarList` on `timeoutRate`. Version names come from matching the stored config to `SCANNER_PRESETS` (else "Custom"); fetch configs lazily only if needed — otherwise show "v{n}".
  3. **Why scans time out:** `BarList` of `timeoutsByReason`, with a one-line "what fixes this" per reason (e.g. GLARE → "Coaching to tilt the card; glare check in capture").
  4. **Where:** two small `BarList`s — timeout rate by side; by device class (top 8).
  5. **How photos were finally taken:** auto / manual / upload counts.
  6. Toggle **Include demo (forced) sessions** — refetches with `includeForced=true`; the "forcedSessions" count is always shown as a footnote.
  7. Footer note: "Built from scan-session reports. No images, names or ID numbers are used."
- Percentages formatted as whole percent; `—` when the denominator is 0.

- [ ] **Step 1: Write failing tests**: `shows headline tiles from summary`; `timeout rate shows dash when no sessions`; `no sessions shows empty state`; `before/after rows per config version`; `single version shows compare hint`; `reasons sorted largest first with labels`; `include demo toggle refetches with includeForced`.
- [ ] **Step 2: Run** `npm test -w client -- diagnostics` → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Manual check** after the B7 before/after run: both config versions visible, reasons show GLARE.
- [ ] **Step 6: Commit** `feat(console): scan diagnostics page`
