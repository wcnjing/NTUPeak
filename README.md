# NTUPeak eKYC prototype

A prototype electronic-KYC onboarding flow: a mobile web app where a customer verifies a phone number, scans an ID card or passport with the camera, takes a selfie and submits an application, plus a reviewer console and a demo presenter panel. A rules engine approves, rejects or sends each application to manual review. npm workspaces: `shared/` (types), `server/` (Express + SQLite), `client/` (React + Vite).

## Prerequisites

Node 22. Google Chrome is only needed to regenerate the test documents.

## Commands

```bash
npm install
npm run dev      # server on :3001 + Vite on :5173 (proxies /api to :3001)
npm test         # all workspaces
npm run build    # client build into client/dist
npm start        # server on :3001, serves the API and client/dist (PORT to override)
```

## Using a phone (HTTPS)

Phone cameras need HTTPS. Build, start, then tunnel:

```bash
npm run build && npm start
npx cloudflared tunnel --url http://localhost:3001   # in a second terminal; open the printed https URL on the phone
```

### Before exposing via a public tunnel

The demo routes (`/api/demo/*`: forced scanner faults, face-match band, watchlist edits, **reset all data**) and the console staff picker are unauthenticated, and the demo routes are on by default. Anyone with the tunnel URL can use them. To turn the demo routes off, start the server with `DEMO=off` (`DEMO=off npm start`); the /demo panel then reports that demo controls are disabled. Only tunnel mock data, and stop the tunnel when you are done.

## Deploying (Render + Vercel)

The server runs on **Render** as one always-on Node process (API + built client, one SQLite file). **Vercel** serves the pages and forwards `/api/*` to Render, so the Vercel link keeps working. The API can't run on Vercel itself: Vercel starts several server copies, each with its own database, so an application made on one copy was "not found" on the next and the app jumped back to Welcome.

1. **Render:** on render.com, **New → Blueprint**, connect this GitHub repo. `render.yaml` creates the `ntupeak-api` web service (free plan, Singapore, `npm ci && npm run build`, then `npm start`). Note the address it gets, e.g. `https://ntupeak-api.onrender.com`; that alone is a complete working copy of the app.
2. **Vercel:** `vercel.json` runs `npm run build:vercel`, which builds the client and writes `.vercel/output` (static pages + a route sending `/api/*` to Render). If Render gave a different address, set `API_ORIGIN` to it in the Vercel project's environment variables and redeploy. New project: **Add New → Project**, import the repo, framework "Other".
3. The app is at `/apply/welcome`, the console at `/console`, the demo panel at `/demo`.

Limits of the free Render plan:

- **It sleeps after about 15 minutes idle.** The next request wakes it in about 30 seconds (during that, pages load but the first step waits). Open the link a minute before presenting.
- **Data is temporary.** The disk is wiped on each deploy or restart. Reseed with `API=https://ntupeak-api.onrender.com node scripts/seed-review-demos.mjs`.
- **The first ID scan after a restart is slow** (up to about a minute) while the OCR language files download.
- **It is public.** The demo routes and staff picker have no login (see above). Only use mock data; set `DEMO=off` in the Render service's environment to turn off the demo routes.

## Demo credentials

- One-time code: `123456` (any Cambodian number, `+855…`).
- Staff (console login is a picker; API calls send `X-Staff-Id`): `rev1` (Dara, reviewer), `rev2` (Sophea, reviewer), `adm1` (admin).

## Test documents

`test-documents/` holds synthetic SPECIMEN ID cards and passports (see its README). Generate with `node test-documents/generate.mjs`, then print `test-documents/out/test-documents.pdf` at 100% / actual size and cut the cards out.

**Privacy:** mock data only. Never commit or upload real IDs; teammates' own IDs (with consent) for local OCR tuning go in `local-real-ids/`, which is git-ignored.

## Phone checklist (to run on a real phone with printed documents)

Start with `npm run build && npm start`, tunnel as above, and open the https URL on the phone.

### 1. End-to-end journeys

Run the whole journey with each document. Record any mismatch as a bug.

| Card | Expected final status |
|---|---|
| 01 (clean adult ID) | approved |
| 02 (age 16) | rejected, with the under-age message |
| 04 (watchlist hit) | in review (customer sees no watchlist reason) |
| 08 (clean adult passport) | approved |

### 2. Timeout before/after check

Use card 01. Set the scanner config and force a fault, either from the console/demo panel or with `curl` (replace `$B` with `http://localhost:3001`; the config routes are admin-only).

```bash
B=http://localhost:3001

# Legacy-style preset (15 s, timer from camera open, no manual photo, no reason)
curl -X PUT $B/api/console/scanner-config -H 'X-Staff-Id: adm1' -H 'Content-Type: application/json' \
  -d '{"timeoutSeconds":15,"timerStart":"CAMERA_OPEN","manualCaptureAfterTimeouts":null,"showTimeoutReason":false}'

# Recommended preset (25 s, timer from first detection, manual photo after 2 timeouts, show reason)
curl -X PUT $B/api/console/scanner-config -H 'X-Staff-Id: adm1' -H 'Content-Type: application/json' \
  -d '{"timeoutSeconds":25,"timerStart":"FIRST_DETECT","manualCaptureAfterTimeouts":2,"showTimeoutReason":true}'

# Force GLARE on the next 2 scan sessions (no auth; clear with {"fault":null})
curl -X POST $B/api/demo/scanner-fault -H 'Content-Type: application/json' -d '{"fault":"GLARE","count":2}'
curl -X POST $B/api/demo/scanner-fault -H 'Content-Type: application/json' -d '{"fault":null}'

# After the runs: both config versions should show up
curl "$B/api/console/diagnostics?includeForced=true" -H 'X-Staff-Id: adm1'
```

Expected:

- Legacy-style + GLARE x2: two bare "Scan timed out" screens, no manual photo option.
- Recommended + GLARE x2: two "Too much glare" sheets, then "Take photo yourself", which leads to the confirm screen.
- Console diagnostics shows both config versions. These runs are forced, so open `/console/diagnostics?includeForced=1` (or tick "Include demo (forced) sessions"; the /demo script links there) or use the curl above.
- Scanner settings and forced faults are fetched again for every scan attempt, so a change applies from the phone's next attempt (Try again or a new scan) without reloading the page.

### 3. Device checks flagged by earlier tasks

- Live coaching under real light (lamp, glare, hand shake); tune the numbers in `client/src/scan/thresholds.ts` (luminance, glare ratio, blur variance, edge density).
- iOS offers the one-time code from Messages on the code field.
- Switch to another app mid-scan and come back: the scan screen recovers (or the journey resumes at the right step).
- Selfie: front-camera flash and the "Too dark" message; Retake works.
