# Customer app: Figma look and flow

Date: 2026-12-11 · Branch: `feat/ekyc-prototype` · Area: `client/src/apply`, `client/src/scan`, `client/src/ui`, `client/src/styles.css`, `client/src/i18n`

## Why

The team's Figma Make prototype ("Cambodian Bank Onboarding Flow", built from `docs/mockups/redesign-v3.html`) is the design we pitch. The coded prototype is what we demo live. Today they look and flow differently (dark iOS-settings style, 15 screens, "n of 6"). The demo should look like the design, so the audience sees one product.

## Goals

- The customer app looks like the Figma: light theme, bank blue `#3a57b0`, round picture badges, pill buttons, Khmer above English, dark camera screens with green/amber corner brackets.
- The flow follows the Figma's 4 groups (Phone · ID · Face · Done) with a 4-dot progress bar.
- Every screen keeps working against the real server: same API calls, same data saved.

## Non-goals

- The reviewer console keeps its current look.
- No server or shared-schema changes.
- No new "more information needed" outcome (the server has no such status).
- Khmer is not checked for correctness here; a native speaker must review it before showing it to the bank.

## Anti-goals (would be a failure even if it works)

- Customers able to type over values read from the ID (rescan only, as today).
- Losing KYC steps the Figma skips: consent and the back-of-card scan stay.
- Real ID data anywhere in the app, tests or screenshots (mock IDs only).

## Approaches considered

1. **Look only:** restyle every existing screen, keep all 15 steps. Fast, low risk, but screens don't line up with the Figma.
2. **Look and flow (chosen by you):** restyle and regroup the journey to match the Figma, keeping the steps KYC needs.
3. **Rebuild from the Figma's own code:** Figma Make's export is a mock with no camera, OCR or API; wiring it up would mean redoing work that already exists. Rejected.

## Screen mapping

| Figma screen | App step(s) | Change |
|---|---|---|
| 1 Start | `welcome` | New look: bank badge, "បើកគណនី / Open an account", three rows (phone, ID card, face), Start button. Language toggle and read-aloud in the top bar. |
| 2 Phone + code | `phone` + `otp` | One screen: number field, then six code boxes appear under it once the code is sent. Adds a resend link with a 60-second countdown (the bank's data shows 47% drop at OTP). The `otp` URL redirects here. |
| — (not in Figma) | `consent` | Kept for KYC. Restyled as one picture screen: what we collect, why, how long, one "I agree" button. |
| 3 Choose ID | `docType` (+ `prepare` folded in) | Two picture tiles (ID card, passport) and two tips (daylight is good, no fingers over the card). The separate prepare screen goes. |
| 4 Scanning / 5 Problem | `scanFront`, `scanBack`, `scanPage` | Same camera logic. New look: dark screen, corner brackets green when good / amber on a problem, progress ring, cause-specific hint with a picture ("Too shiny", "Too dark", "Hold still"), "Take photo myself" pill. Back-of-card scan kept. |
| 6 Check | `confirm` | Card drawn with the read fields outlined; "Scan again" and "Yes, correct". No editing. |
| 7 Selfie | `selfie` | Dark screen, oval guide, three tips (no hat, no glasses, good light); the existing screen light stays. |
| 8 About you | `address` + `work` + `submit` | One screen: province picker, job tiles, purpose tiles, "Send" button. Saves details and submits in one go; the missing-steps list from today's submit screen moves here. |
| 9–12 Outcomes | `status` | Approved (green tick, reference code, "sent by SMS"), In review (clock, "we'll SMS you within 1 day"), Not approved (red cross, reason, "Try another ID" plus "Visit a branch"). |

Progress dots: 1 Phone = welcome, phone, consent · 2 ID = docType, scans, confirm · 3 Face = selfie · 4 Done = about you, status.

## Calls I made (check these)

- **Address becomes a province picker** (25 provinces, English names), saved into the existing `address` field, as in the Figma. The bank may want a full address; that would be a text field under the picker.
- **No summary screen before sending:** "About you" sends directly, as in the Figma.
- **Language toggle:** "ខ្មែរ · EN" switches between bilingual (Khmer large, English small) and English only. Khmer text is copied from the Figma for headings, buttons and tiles; anything without Khmer in the Figma stays English.
- **Read-aloud** uses the browser's speech feature (Khmer voice if the phone has one, otherwise English); the button hides where speech is unavailable.
- **Type:** system font with Noto Sans Khmer for Khmer, as the Figma uses.

## Left to the build

Exact spacing and sizes come from `docs/mockups/redesign-v3.html`, which the Figma follows. Existing tests are updated for the merged steps; new tests cover the merged phone/code screen, the About-you send, the language toggle and the progress mapping.
