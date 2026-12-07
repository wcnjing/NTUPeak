# Plan B — Customer Mobile App Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The mobile-web application journey at `/apply/*` — phone + OTP, consent, document choice, coached camera scan with confirm-or-rescan, selfie, details, submit and status.

**Architecture:** React SPA in `client/` (shared with Plan C's `/console`). Pure, unit-tested logic (`scan/quality.ts`, `scan/autoCapture.ts`) kept apart from camera/React glue. All server calls go through one typed API module; all copy goes through `t()`.

**Tech Stack:** React 19, TypeScript, Vite 6, React Router 7, Vitest + jsdom + @testing-library/react, tesseract.js 5 (browser preview only). Types from `@ntupeak/shared`.

**Spec:** `docs/superpowers/specs/2026-12-07-ekyc-onboarding-design.md`
**API contract:** Plan A, Task A8 table + `shared/src/types.ts`. Until Plan A's server exists, develop against a mock: `client/src/api/mock.ts` implementing the same `ApplyApi` interface (Task B1).

## Global Constraints

- **No editing of OCR'd identity values.** The confirm screen offers only "Yes, this is correct" and "Scan again" (and the hand-off continue). No text inputs for name, DOB, document number, expiry.
- ≤ **2 inputs per page**; every step and coaching message has an icon plus text; one primary button pinned to the bottom; progress indicator on every step.
- Touch targets ≥ **48 px**; base font ≥ **18 px**; layout works from **360 px** width.
- All user-visible strings via `t('key')` from `client/src/i18n/en.ts` (Khmer is a stretch goal; no hard-coded copy).
- Max **3 attempts per side**; the server decides `sideStatus` — the client never counts attempts itself.
- Coaching thresholds (tunable, in `scan/thresholds.ts`): luminance **70–210** (0–255 mean), glare ratio ≤ **0.03** (share of pixels with R,G,B > 245 inside the guide box), blur variance ≥ **120** (variance of Laplacian on grayscale at 640 px width), card-in-frame = edge density ≥ **0.25** along at least **3 of 4** guide-box borders.
- Auto-capture after **1000 ms** of continuous all-pass frames; analysis throttled to ~**5 fps**.
- Coaching priority (show one at a time): not in frame → too dark → too bright → glare → blur.
- Customer never sees watchlist/fraud reasons — only the server's `customerMessageKey`.
- Camera requires HTTPS on phones; dev uses Vite proxy `/api → http://localhost:3001`.

## Review Focus

1. **Camera permission denied or no camera** (desktop, in-app browsers) — show a clear message plus a "Take a photo / choose a photo" file input (`accept="image/*" capture="environment"`) that uploads through the same path. → Task B4 test `denied camera shows upload fallback`.
2. **Page reload or app switch mid-journey** — the user resumes at their current step from `sessionStorage` (`{id, token, reference, step}`), not from the start. → Task B1 test `resumes saved session`.
3. **Upload fails or is slow** (bad network) — "Sending…" state, retry button; a failed upload does not show as an attempt used. → Task B4 test `upload error offers retry and keeps attempts`.
4. **Server says `HANDED_OFF`** — user is never stuck: message "We'll check this for you" and a Continue button. → Task B5 test `handed off side shows continue`.
5. **Double-tap on primary buttons** (submit, confirm) — sends one request; button disabled while pending. → Task B6 test `submit sends once on double tap`.

---

## File Structure

```
client/package.json, vite.config.ts (proxy), index.html, tsconfig.json, vitest.config.ts
client/src/main.tsx, App.tsx                 router: /apply/*, /console/* (Plan C), /demo (Plan C)
client/src/i18n/en.ts, t.ts
client/src/api/applyApi.ts                   ApplyApi interface + fetch implementation
client/src/api/mock.ts                       in-memory ApplyApi for dev/tests
client/src/apply/session.ts                  sessionStorage resume
client/src/apply/StepLayout.tsx              progress, icon, title, body, primary button
client/src/apply/steps.ts                    ordered step list + routes
client/src/apply/pages/*.tsx                 one file per screen
client/src/scan/thresholds.ts, quality.ts, coaching.ts, autoCapture.ts
client/src/scan/useCamera.ts, ScanPage.tsx, ConfirmPage.tsx, previewOcr.ts
client/src/icons/*.svg
client/test/**
```

---

### Task B1: Client scaffold, i18n, API layer, session resume

**Files:**
- Create: everything under `client/` listed above except `pages/*`, `scan/*`
- Test: `client/test/t.test.ts`, `client/test/applyApi.test.ts`, `client/test/session.test.ts`

**Interfaces:**
- Produces:
  - `t(key: MessageKey, vars?: Record<string,string|number>): string` — `MessageKey = keyof typeof en`; `{name}` placeholders.
  - `interface ApplyApi { requestOtp(phone): Promise<{devCode:string}>; create(phone, otp): Promise<{id,reference,token}>; consent(); setDocumentType(t: DocumentType); scan(side: Side, image: Blob, quality: QualityMetrics): Promise<ScanResponse>; confirmSide(side: Side); selfie(image: Blob); saveDetails(d: {address,occupation,purpose}); stepEntered(step: StepId); submit(): Promise<{status: AppStatus; customerMessageKey: string}>; status(reference): Promise<{status; customerMessageKey; updatedAt}> }` — methods after `create` use the stored id/token.
  - `createFetchApi(session: Session): ApplyApi`, `createMockApi(): ApplyApi` (mock scan returns `NEEDS_RESCAN` on attempt 1, `OK` on attempt 2, so the rescan path is demoable without a server).
  - `ApiError { status: number; body: {error: string; missing?: string[]} }`
  - `session.ts`: `loadSession(): Session | null`, `saveSession(s: Session)`, `clearSession()`, `Session = {id, token, reference, step: StepId}`; all wrapped in try/catch (storage may be blocked).
  - `steps.ts`: `StepId = 'welcome'|'consent'|'phone'|'otp'|'docType'|'scanFront'|'scanBack'|'scanPage'|'confirm'|'selfie'|'address'|'work'|'submit'|'status'`; `stepsFor(docType: DocumentType | null): StepId[]`.

- [ ] **Step 1: Scaffold** Vite React-TS app in `client/`, add router, proxy, Vitest jsdom config, workspace dep on `@ntupeak/shared`.
- [ ] **Step 2: Write failing tests**: `t substitutes vars`; `t returns key when missing` (dev safety); `fetch api sends X-App-Token after create`; `fetch api raises ApiError with missing list on 409`; `resumes saved session`; `session survives storage throwing` (stub `sessionStorage.getItem` to throw → `loadSession()` returns null); `stepsFor ID_CARD includes scanFront and scanBack, PASSPORT includes scanPage`.
- [ ] **Step 3: Run** `npm test -w client` → FAIL. **Step 4: Implement.** **Step 5: Run** → PASS.
- [ ] **Step 6: Commit** `feat(client): scaffold, i18n, api layer, session resume`

### Task B2: StepLayout + entry screens (welcome → document type)

**Files:**
- Create: `client/src/apply/StepLayout.tsx`, `pages/Welcome.tsx`, `pages/Consent.tsx`, `pages/Phone.tsx`, `pages/Otp.tsx`, `pages/DocType.tsx`, icons
- Test: `client/test/entry.test.tsx`

**Interfaces:**
- Consumes: `ApplyApi`, `t`, `steps.ts`.
- Produces: `<StepLayout step={StepId} icon={ReactNode} title={string} primary={{label, onClick, disabled, pending}}>{children}</StepLayout>` — renders progress "Step n of N", calls `api.stepEntered(step)` once on mount (when a session exists), and saves `step` into the session.

Screens (copy keys in `en.ts`):
- Welcome: 3 illustrated steps (phone, scan, selfie) — mirrors current PhillipBank screen.
- Consent: what we collect (phone, ID images, selfie, details), why (KYC as required by law), retention ("rejected applications' images deleted after 30 days"), checkbox; button disabled until ticked.
- Phone: one input, `inputmode="tel"`, prefix `+855`; validate `^\d{8,9}$` after prefix; inline error with icon.
- OTP: 6-digit `inputmode="numeric"` `autocomplete="one-time-code"`; show "Demo code: 123456" banner from `requestOtp`.
- DocType: two large icon cards ("National ID card", "Passport").

- [ ] **Step 1: Write failing tests**: `consent button disabled until ticked`; `phone shows error for 7 digits`; `otp creates application and saves session`; `doc type choice posts and navigates to first scan step`; `StepLayout posts STEP_ENTERED once`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(client): entry screens through document type`

### Task B3: Image-quality measurement and coaching (pure)

**Files:**
- Create: `client/src/scan/thresholds.ts`, `client/src/scan/quality.ts`, `client/src/scan/coaching.ts`, `client/src/scan/autoCapture.ts`
- Test: `client/test/quality.test.ts`, `client/test/autoCapture.test.ts`

**Interfaces:**
- Produces:
  - `type Rect = {x:number;y:number;w:number;h:number}`
  - `measureQuality(img: ImageData, guide: Rect): QualityMetrics`
  - `type CoachingKey = 'coach.notInFrame'|'coach.tooDark'|'coach.tooBright'|'coach.glare'|'coach.blur'`
  - `coachingFor(m: QualityMetrics, th = DEFAULT_THRESHOLDS): CoachingKey | null` (priority from Global Constraints)
  - `createAutoCapture(holdMs = 1000): { update(pass: boolean, nowMs: number): 'WAIT' | 'CAPTURE'; reset(): void }` — CAPTURE once after `holdMs` of continuous passes, then stays WAIT until `reset()`.
- Test helper `makeImageData(w, h, fill: (x,y)=>[r,g,b])` in `client/test/helpers.ts`.

- [ ] **Step 1: Write failing tests**:
  - `dark image → tooDark` (fill 20,20,20 with a card-like rectangle border)
  - `blown-out patch inside guide → glare` (10% of guide pixels at 255)
  - `uniform grey (no edges) → notInFrame`
  - `box-blurred card → blur`; `sharp high-contrast card → null`
  - `priority: dark and blurry reports tooDark`
  - autoCapture: `captures after 1000ms continuous pass`; `a failing frame restarts the hold`; `captures only once until reset`
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** (grayscale downscale to 640 px width before Laplacian; glare and luminance measured inside `guide` only). **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(client): image quality metrics and coaching rules`

### Task B4: Camera scan screen

**Files:**
- Create: `client/src/scan/useCamera.ts`, `client/src/scan/ScanPage.tsx`
- Test: `client/test/scanPage.test.tsx`

**Interfaces:**
- Consumes: `measureQuality`, `coachingFor`, `createAutoCapture`, `ApplyApi.scan`.
- Produces:
  - `useCamera(facing: 'environment' | 'user'): { videoRef; state: 'starting'|'ready'|'denied'|'unavailable'; grabFrame(): ImageData | null; capture(): Promise<Blob> }` — stops tracks on unmount.
  - `<ScanPage side={Side} onResult={(r: ScanResponse) => void} />`: full-screen video, card-shaped guide box (ID-1 ratio 85.6:54 for ID, 125:88 for passport), side title ("Front of your ID card" / "Back of your ID card" / "Passport photo page"), one coaching banner with icon, green border when passing, manual "Take photo" button, attempts left ("Attempt 2 of 3") from the last `ScanResponse`.
  - Analysis loop via `requestAnimationFrame` throttled to 200 ms.

- [ ] **Step 1: Write failing tests** (mock `useCamera` and `measureQuality`): `shows coaching message for tooDark`; `auto-captures and uploads once when passing`; `denied camera shows upload fallback`; `upload error offers retry and keeps attempts` (api.scan rejects → retry button; attempts label unchanged); `shows attempt count from last response`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Manual check on a phone** over the HTTPS tunnel (Task B7) with printed card 01: coaching changes when covering a lamp, tilting into glare, shaking. Record the observed metric values in `scan/thresholds.ts` comments if thresholds are adjusted.
- [ ] **Step 6: Commit** `feat(client): coached camera scan with auto-capture`

### Task B5: Confirm-or-rescan screen (+ instant preview)

**Files:**
- Create: `client/src/scan/ConfirmPage.tsx`, `client/src/scan/previewOcr.ts`
- Test: `client/test/confirmPage.test.tsx`

**Interfaces:**
- Consumes: `ScanResponse`, `ApplyApi.confirmSide`.
- Produces:
  - `<ConfirmPage side={Side} response={ScanResponse} imageUrl={string} onRescan={() => void} onConfirmed={() => void} />`
  - `previewOcr(image: Blob, side: Side): Promise<FieldMap>` — browser tesseract.js, MRZ-only for back/page, used to render fields greyed with "Checking…" while the server request is in flight; replaced entirely by the server `merged` when it arrives. If preview fails, show a spinner instead (never block).
- Display: cropped photo on top; fields as label/value rows (formatted dates "14 Mar 1999"); rows in `response.lowConfidence` highlighted with a warning icon and "Please check this". Sex/nationality shown small.
- `sideStatus`:
  - `OK` → buttons **Yes, this is correct** (primary) / **Scan again**.
  - `NEEDS_RESCAN` → message "We couldn't read everything clearly" + coaching tip, **Scan again** primary; Confirm hidden.
  - `HANDED_OFF` → "We'll check this for you" + **Continue** (calls `confirmSide`).
- For ID cards the confirm step shows front and back together after both are scanned, each with its own "Scan again" button.

- [ ] **Step 1: Write failing tests**: `renders no text inputs` (`queryAllByRole('textbox')` is empty); `highlights low-confidence fields`; `needs-rescan hides confirm`; `handed off side shows continue`; `server result replaces preview values`; `confirm sends once on double tap`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(client): confirm-or-rescan screen with preview`

### Task B6: Selfie, details, submit, status

**Files:**
- Create: `pages/Selfie.tsx`, `pages/Address.tsx`, `pages/Work.tsx`, `pages/Submit.tsx`, `pages/Status.tsx`
- Test: `client/test/finish.test.tsx`

**Interfaces:**
- Consumes: `useCamera('user')`, `measureQuality` (luminance only), `ApplyApi.selfie/saveDetails/submit/status`, `OCCUPATIONS`, `PURPOSES`.
- Screens:
  - Selfie: front camera, oval guide, "Too dark" coaching reused, manual capture, retake/use photo.
  - Address: one textarea (1–200 chars).
  - Work: occupation + purpose as icon choice grids (2 inputs on the page).
  - Submit: summary of what will be sent (no identity values editable), consent reminder, **Submit application**. On `409` with `missing`, link to each missing step.
  - Status: icon + message for `customerMessageKey`, reference code in large text ("Save this code"), "Check status" button that calls `status(reference)`; also reachable at `/apply/status/:reference`.

- [ ] **Step 1: Write failing tests**: `work page has exactly two inputs`; `submit sends once on double tap`; `409 missing steps are linked`; `status page shows in-review message for watchlist case without mentioning watchlist`; `status lookup by reference route`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(client): selfie, details, submit and status`

### Task B7: Phone demo setup + end-to-end check

**Files:**
- Modify: root `package.json` (scripts `dev` = server + client concurrently, `build`, `start`), `README.md` (create)

- [ ] **Step 1:** Add scripts: `dev` (Vite on 5173 + server on 3001), `build` (client build into `client/dist`), `start` (server serving `client/dist`). Document HTTPS for phones: `npx cloudflared tunnel --url http://localhost:3001` after `npm run build && npm start`.
- [ ] **Step 2: End-to-end on a real phone** with printed test documents. For each of 01, 02, 04, 08 run the whole journey; expected final status: 01 → approved, 02 → rejected (under-age message), 04 → in review, 08 → approved. Record any mismatch as a bug before moving on.
- [ ] **Step 3: Commit** `chore: dev/demo scripts and phone setup docs`
