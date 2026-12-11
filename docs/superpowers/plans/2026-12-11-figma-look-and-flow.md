# Figma Look and Flow Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the customer app (`/apply/*`) look and flow like the team's Figma Make prototype while keeping every API call, the consent step and the back-of-card scan.

**Architecture:** A new light theme in `client/src/styles.css` and a rewritten `StepLayout` (top bar with back, 4 progress dots, read-aloud, language toggle) carry most of the look. Copy becomes bilingual through a Khmer table (`km.ts`) and a `<Bi>` component, with English `t()` unchanged. The journey drops `otp`, `prepare`, `address`, `work` and `submit` as steps: their logic moves into `Phone`, `DocType` and a new `About` page.

**Tech Stack:** React 19, react-router 7, Vite, Vitest + Testing Library (jsdom), plain CSS.

**Spec:** `docs/superpowers/specs/2026-12-11-figma-look-and-flow-design.md`

## Global Constraints

- Colours (from `docs/mockups/redesign-v3.html`): `--blue #3a57b0`, `--blue-d #2d4592`, `--blue-s #eef2ff`, `--ink #14213d`, `--mute #6b7280`, `--line #e5e7eb`, `--soft #f4f5f8`, `--green #16a34a`, `--green-s #e8f7ee`, `--orange #d97706`, `--orange-s #fff4e5`; red for "not approved" `#dc2626` / `#fdecec`.
- Font stack: `-apple-system, system-ui, 'SF Pro Text', 'Noto Sans Khmer', sans-serif`. Root size stays 18px, tap targets ≥ 48px, primary buttons are pills (`border-radius: 999px`), 56px tall.
- Customer screens: picture first, minimal words, one main action per screen.
- Values read from the ID are never editable: the confirm screen offers only "Scan again" / "Yes, correct".
- Mock data only in tests and screenshots. No server or `shared/` changes. Reviewer console (`client/src/console`) untouched.
- Every commit message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never push.
- Test command: `npm test` from the repo root (Vitest, currently 231 passing).

## Review Focus

1. **A returning customer whose saved step no longer exists** (`otp`, `prepare`, `address`, `work`, `submit` in sessionStorage from an older build) should land on the nearest new step (`phone`, `docType` or `about`), not on welcome. Test in Task 2.
2. **The bank's OTP drop:** a customer who mistypes the number or never gets the code must be able to change the number and resend (after 60 s) without leaving the screen. Test in Task 3.
3. **No Khmer for a key** must show English alone, never the raw key and never an empty line. Test in Task 1.
4. **Phones without speech** (`speechSynthesis` missing) must not show a dead read-aloud button. Test in Task 1.
5. **About-you double tap or reload:** sending twice must call `submit` once. A 409 "missing steps" response must link to the right steps, with `details` linking to `about`. Test in Task 6.

---

### Task 1: Language, Khmer copy and read-aloud

**Files:**
- Create: `client/src/i18n/km.ts`, `client/src/i18n/lang.ts`, `client/src/ui/Bi.tsx`, `client/src/ui/useSpeak.ts`
- Test: `client/test/bilingual.test.tsx`

**Interfaces:**
- Produces:
  - `type Lang = 'km' | 'en'`
  - `getLang(): Lang` (sessionStorage key `ntupeak.lang`, default `'km'`)
  - `setLang(l: Lang): void`
  - `useLang(): [Lang, (l: Lang) => void]` (re-renders all users)
  - `km: Partial<Record<MessageKey, string>>`
  - `<Bi k={MessageKey} vars? as?='span'|'h1'|'p' />`: Khmer line (`.km`) above English (`.en`) when lang is `km` and a Khmer entry exists, otherwise English alone
  - `useSpeak(): { available: boolean; speak(text: string, lang: Lang): void }`

- [ ] **Step 1: Write failing tests** in `client/test/bilingual.test.tsx`:
  - `Bi shows Khmer above English by default`: `render(<Bi k="welcome.title" />)` contains `km['welcome.title']` and `t('welcome.title')`, Khmer first in DOM order.
  - `Bi shows English only after setLang('en')`.
  - `Bi with no Khmer entry shows English once and no empty .km`: pick a key not in `km`, then assert `container.querySelector('.km')` is null.
  - `useSpeak reports unavailable without speechSynthesis`: delete `window.speechSynthesis` and assert `available === false`.
  - `speak picks a km voice when present`: stub `speechSynthesis.getVoices` to return `[{lang:'km-KH'}]` and assert the utterance's `lang` is `km-KH`. With no km voice, `speak(x,'km')` uses `en-US`.
- [ ] **Step 2: Run** `npm test -- bilingual`. Expected: FAIL (modules missing).
- [ ] **Step 3: Implement the four files.**
  - `km.ts` holds exactly these entries (copied from the Figma and v3), plus new English keys added to `en.ts` where the key does not exist yet:
    - `welcome.title` បើកគណនី ("Open an account")
    - `welcome.step1` ទូរស័ព្ទ ("Your phone")
    - `welcome.step2` អត្តសញ្ញាណប័ណ្ណ ("ID card")
    - `welcome.step3` មុខរបស់អ្នក ("Your face")
    - `welcome.start` ចាប់ផ្តើម ("Start")
    - `phone.title` លេខទូរស័ព្ទ
    - `docType.idCard` អត្តសញ្ញាណប័ណ្ណ
    - `docType.passport` លិខិតឆ្លងដែន
    - `common.continue` បន្ត ("Next")
    - `confirm.title` ត្រឹមត្រូវទេ ("Is this correct?")
    - `confirm.rescan` ថតម្តងទៀត ("Scan again")
    - `scan.holdStill` កុំកម្រើក
    - `scan.glare` ពន្លឺចាំង ("Too shiny")
    - `scan.manual` ថតខ្លួនឯង ("Take photo myself")
    - `selfie.title` មើលកាមេរ៉ា ("Look at the camera")
    - `about.province` ខេត្ត
    - `about.job` ការងារ
    - `about.purpose` ប្រើសម្រាប់
    - `status.inReview.title` កំពុងពិនិត្យ ("We're checking")
    - `status.rejected.title` មិនអាចបើកបាន ("Account not opened")
    - `status.tryAnother` ប្រើប័ណ្ណផ្សេង ("Try another ID")
    - `status.approved.title` រួចរាល់ ("Done")
    - `common.gotIt` យល់ហើយ
  - File header comment: "Unchecked Khmer copied from the Figma; a native speaker must review before showing the bank."
  - `useSpeak` uses `window.speechSynthesis` / `SpeechSynthesisUtterance`.
- [ ] **Step 4: Run** `npm test -- bilingual`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(client): bilingual Khmer/English copy and read-aloud`.

### Task 2: Light theme, top bar and 4-step journey

**Files:**
- Modify: `client/src/styles.css` (replace `:root`, body, `.nb`, titles, `.grp`, `.btn`, `.bt` rules with the light theme; leave camera/selfie classes for Tasks 4–5)
- Modify: `client/src/apply/StepLayout.tsx`, `client/src/apply/steps.ts`, `client/src/apply/ApplyRoutes.tsx`, `client/src/apply/missing.ts`, `client/src/ui/Button.tsx`
- Delete: `client/src/apply/pages/Otp.tsx`, `Prepare.tsx`, `Address.tsx`, `Work.tsx`, `Submit.tsx` (their logic moves in Tasks 3, 4 and 6; delete each in the task that replaces it, and keep the route compiling with a temporary `<Navigate>` until then)
- Test: `client/test/entry.test.tsx` (update), `client/test/journey.test.ts` (new)

**Interfaces:**
- Produces:
  - `StepId = 'welcome'|'phone'|'consent'|'docType'|'scanFront'|'scanBack'|'scanPage'|'confirm'|'selfie'|'about'|'status'`
  - `progressOf(step): { n: 1|2|3|4; of: 4 }`, with groups: 1 = welcome, phone, consent · 2 = docType, scans, confirm · 3 = selfie · 4 = about, status
  - `LEGACY_STEP: Record<string, StepId> = { otp:'phone', prepare:'docType', address:'about', work:'about', submit:'about' }`, used by `Resume`
  - `STEP_PATH.about = '/apply/about'`
  - Old URLs `/apply/otp|prepare|address|work|submit` redirect to the mapped step.
  - `StepLayout` props: `step`, `badge?: ReactNode` (round picture badge above the title), `title: MessageKey`, `subtitle?: MessageKey`, `primary`, `secondary?`, `back?`, `children`.
    - The title renders through `<Bi as="h1">`.
    - The top bar holds: a back circle button; 4 dots (done = green tick, current = blue, rest = grey, `aria-label` "Step n of 4"); a speaker button (hidden when `!available`, speaks the title); and a `ខ្មែរ · EN` toggle.
  - `Button` gains `variant: 'filled'|'plain'|'outline'|'success'`.
- [ ] **Step 1: Write failing tests:**
  - `journey.test.ts`:
    - `progressOf` returns the groups above for every `StepId`.
    - `stepsFor('ID_CARD')` equals `['welcome','phone','consent','docType','scanFront','scanBack','confirm','selfie','about','status']`.
    - `stepsFor('PASSPORT')` uses `scanPage`.
  - `entry.test.tsx`:
    - Change the progress assertion to `getByLabelText('Step 2 of 4')` for `docType`.
    - New: `resume maps a saved legacy step` (saved `address` → heading of the About page; saved `otp` → phone heading).
    - New: `language toggle switches the title to English only`.
- [ ] **Step 2: Run** `npm test -- journey entry`. Expected: FAIL.
- [ ] **Step 3: Implement** the theme and components. The look follows `docs/mockups/redesign-v3.html` (badge 88px circle in `--blue-s` with a 40px icon in `--blue`; Khmer title 1.6rem bold, English 0.9rem `--mute`; cards `--soft` with 16px radius).
- [ ] **Step 4: Run** `npm test`. Expected: PASS (pages not yet migrated keep passing via the temporary redirects).
- [ ] **Step 5: Commit** `feat(client): light theme, 4-step progress bar and bilingual top bar`.

### Task 3: Start and phone-with-code screens

**Files:**
- Modify: `client/src/apply/pages/Welcome.tsx`, `client/src/apply/pages/Phone.tsx`; delete `Otp.tsx`
- Test: `client/test/entry.test.tsx`

**Interfaces:**
- Consumes: `StepLayout`, `Bi` (Tasks 1–2).
- Produces: `Phone` owns both stages.
  - `stage: 'number'|'code'`.
  - After `requestOtp` it shows six code boxes under the number, a "Change number" link (back to stage `number`), the demo-code pill, and "Resend code" disabled with a countdown `0:59 … 0:00` (60 s) and then enabled.
  - On a correct code it saves the session with `step:'consent'` and navigates to consent (`replace`).
- [ ] **Step 1: Write failing tests** (replace the old otp tests):
  - `phone sends code then verifies on the same screen`: `requestOtp` called once; code boxes appear; `create` called with `('12345678','123456')`; consent heading shown.
  - `resend is locked for 60 seconds`: fake timers. The resend button is disabled at 0 s, and enabled after `vi.advanceTimersByTime(60_000)`. Clicking it calls `requestOtp` a second time.
  - `change number returns to the number field with the digits kept`.
  - Keep `phone shows error for 7 digits`.
  - `welcome shows three picture rows and Start`: rows for phone, ID card and face.
- [ ] **Step 2: Run** `npm test -- entry`. Expected: FAIL.
- [ ] **Step 3: Implement.** Welcome: bank badge, `<Bi k="welcome.title">`, the three rows as icon + `<Bi>` with a green tick, and a Start pill. Drop the old Segmented language control: the top bar has the toggle now.
- [ ] **Step 4: Run** `npm test -- entry`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(client): Figma start screen; phone and code on one screen with resend timer`.

### Task 4: Consent, choose-ID and the scan screens

**Files:**
- Modify: `client/src/apply/pages/Consent.tsx`, `client/src/apply/pages/DocType.tsx`, `client/src/scan/ScanPage.tsx`, `client/src/scan/CoachPill.tsx`, `client/src/scan/ConfirmPage.tsx`, `client/src/scan/FieldRows.tsx`, the camera rules in `client/src/styles.css`; delete `Prepare.tsx`
- Test: `client/test/entry.test.tsx`, `client/test/scanPage.test.tsx`, `client/test/confirmPage.test.tsx`

**Interfaces:**
- Consumes: `firstScanStep(docType)` (unchanged); `scan.view.visual` (existing; `'ok'`-type states draw green corners, problem states amber).
- Produces:
  - `DocType` navigates straight to `firstScanStep(choice)` after `setDocumentType`.
  - The confirm screen's buttons are `confirm.rescan` (outline) and `confirm.yes` (success), with no edit control.
- [ ] **Step 1: Write failing tests:**
  - `doc type choice posts and opens the first scan` (replaces "navigates to prepare").
  - `choose ID shows the two tips` (`docType.tipLight`, `docType.tipFingers`).
  - `consent agree is one button` (no switch; a single `consent.agree` pill posts `consent` once).
  - In `confirmPage.test.tsx`: `confirm offers only Scan again and Yes, correct` (two buttons, no `input`/`textarea` in the page).
  - In `scanPage.test.tsx`: update the `prepare` session fixture to `docType`; the existing coaching assertions stay.
- [ ] **Step 2: Run** `npm test -- entry scanPage confirmPage`. Expected: FAIL.
- [ ] **Step 3: Implement the screens.**
  - **Consent:** one picture screen with three icon rows (what, why, how long) and one "I agree" pill. Dropping the switch is acceptable because the pill text is the agreement.
  - **DocType:** two large picture tiles side by side (ID card, passport) with a selected ring, and two tip chips under them (sun "Daylight is good", hand "Keep fingers off the card").
  - **Scan:** dark full screen with a top bar of back circle and dots. The frame uses corner brackets (green `#22c55e` when the state is good, amber `#f59e0b` on a problem). Show a progress ring around the coach icon when auto-capture is counting. The coach message is a pill with an icon and `<Bi>` text. Show "Take photo myself" as a pill when `scan.manualAvailable`.
  - **Confirm:** the photo of the card with the read fields listed under it in outlined boxes.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(client): Figma consent, choose-ID, scan and check screens`.

### Task 5: Selfie screen

**Files:**
- Modify: `client/src/apply/pages/Selfie.tsx`, selfie rules in `client/src/styles.css`
- Test: `client/test/finish.test.tsx` (selfie block)

**Interfaces:**
- Consumes: the existing `useSelfieLight` and flash toggle (kept, restyled).
- Produces: after upload, navigates to `pathOf('about')`.
- [ ] **Step 1: Write failing tests:**
  - `selfie shows three tips` (`selfie.tipHat`, `selfie.tipGlasses`, `selfie.tipLight`).
  - Update `captures, previews, retakes, and uploads once` to expect the About heading after upload.
- [ ] **Step 2: Run** `npm test -- finish`. Expected: FAIL.
- [ ] **Step 3: Implement.** Dark screen; green oval guide; "Look at the camera" via `<Bi>`; three round tip icons in a row; a white round shutter button; the screen-light toggle as a pill.
- [ ] **Step 4: Run** `npm test -- finish`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(client): Figma selfie screen`.

### Task 6: About-you screen (province, job, purpose, send)

**Files:**
- Create: `client/src/apply/pages/About.tsx`, `client/src/apply/provinces.ts`
- Delete: `Address.tsx`, `Work.tsx`, `Submit.tsx`, `detailsDraft.ts` (and its uses in `resetJourney.ts`, `Status.tsx`)
- Modify: `client/src/apply/missing.ts` (`details: 'about'`)
- Test: `client/test/finish.test.tsx` (details and submit blocks rewritten)

**Interfaces:**
- Produces: `PROVINCES: readonly string[]`, the 25 names in this order:
  Phnom Penh, Banteay Meanchey, Battambang, Kampong Cham, Kampong Chhnang, Kampong Speu, Kampong Thom, Kampot, Kandal, Kep, Koh Kong, Kratie, Mondulkiri, Oddar Meanchey, Pailin, Preah Sihanouk, Preah Vihear, Prey Veng, Pursat, Ratanakiri, Siem Reap, Stung Treng, Svay Rieng, Takeo, Tbong Khmum.
  - `About` behaviour:
    - It is a province `<select>` styled as a card with a pin icon, with `aria-label` from `about.province`.
    - Job uses the `OCCUPATIONS` tiles; purpose uses the `PURPOSES` tiles (3-column grid, icon over label).
    - The Send pill is disabled until all three are chosen.
    - On send it runs `api.saveDetails({ address: province, occupation, purpose })`, then `api.submit()`, inside one `useAction` (single-flight). It clears scan results and images, then navigates to status with `{ state: { result } }`.
    - It keeps today's two 409 paths: `missing` list → linked rows; "application is no longer editable" → status.
- [ ] **Step 1: Write failing tests** (replace the details and submit blocks):
  - `about saves details then submits once on double tap`: pick Phnom Penh, Employee and Savings. Two clicks on Send: `saveDetails` is called once with `{address:'Phnom Penh',occupation:'EMPLOYEE',purpose:'SAVINGS'}`, `submit` is called once, and the status page shows.
  - `send is disabled until province, job and purpose are chosen`.
  - `409 missing steps are linked` (expects `details` to link to `/apply/about`).
  - Keep the `empty missing list`, `already submitted` and `drops stored scan results` cases, pointed at `/apply/about`.
  - `provinces has 25 unique entries`.
- [ ] **Step 2: Run** `npm test -- finish`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(client): one About-you screen that saves and sends`.

### Task 7: Outcome screens

**Files:**
- Modify: `client/src/apply/pages/Status.tsx`, status rules in `client/src/styles.css`
- Test: `client/test/finish.test.tsx` (status block), `client/test/sessionRecovery.test.tsx`

**Interfaces:**
- Consumes: `customerMessageKey` from the server (unchanged keys: `status.approved`, `status.inReview`, `status.rejected.*`).
- Produces three layouts keyed by tone:
  - **Approved:** a big green tick badge and "Done / Account open". The reference in a soft card labelled "Account number". The line "Sent to you by SMS". An "Open my account" pill, which calls `startNew` in this prototype.
  - **In review:** an orange clock badge, "We're checking", and the card "We'll SMS you / within 1 day". The reference code appears small. A "Check again" pill and an "OK" plain button (`startNew`).
  - **Not approved:** a red cross badge, "Account not opened", and a card with the server's reason (`t(key)`). A "Try another ID" pill (`startNew`) and a "Visit a branch" plain button that opens the help sheet with branch text.
- [ ] **Step 1: Write failing tests:**
  - `approved shows the account number and SMS line`.
  - `rejected offers try another ID and visit a branch`.
  - Keep the watchlist test (in-review copy, no mention of the watchlist), the lookup-by-reference test and `sessionRecovery` "start new" (button now named `status.tryAnother` / `common.ok` per tone; update the selectors).
- [ ] **Step 2: Run** `npm test -- finish sessionRecovery`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(client): Figma outcome screens`.

### Task 8: Check it in the browser

**Files:** none, unless fixes are needed.

- [ ] **Step 1:** Start the dev servers (`npm run dev` from the repo root) and open `/apply` in the built-in browser at the mobile preset (375×812).
- [ ] **Step 2:** Walk the whole journey with the mock ID card (demo panel): Start → phone and code → consent → choose ID → scan front and back → check → selfie (file fallback) → About → outcome. Screenshot each screen beside its Figma counterpart. Fix anything off the theme, and anything that overflows at 375px or hides the primary button.
- [ ] **Step 3:** Toggle EN, and confirm every screen shows English only. Then run `npm test` and `npm run build`. Expected: all pass, build succeeds.
- [ ] **Step 4: Commit** any fixes as `fix(client): polish Figma screens at 375px`.
