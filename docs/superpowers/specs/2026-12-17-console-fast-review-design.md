# Reviewer console: one-click review — design

Approved by the user on 2026-12-17 from mockup `docs/mockups/console-fast-review-v2.html` ("Yes, build v2").

## Why
Reviewers at Phillip Bank must clear the queue fast. Today the decision form sits at the bottom of a long page, a decision costs about six actions (radio, reason, Confirm, modal, Submit), and the reviewer then goes back to the list by hand.

## Goals
- The Review queue page (`/console/queue`) becomes a workspace: queue on the left, the selected application on the right.
- The flag is explained at the top ("Why flagged", with what to check).
- The evidence a reviewer needs comes first: card photo and selfie side by side with the face score, the fields we read (weak ones highlighted), and the customer's details. Scan attempts and the audit log are folded away.
- Approve and Reject always sit in a bar at the bottom. Each has a reason menu with a suggested reason already picked. An optional note sits next to them; "Other" requires one.
- One press (button, or the A / R key) decides and opens the next application.
- 5-second Undo (button or U) replaces the confirm pop-up. The decision is sent to the server only when the 5 seconds end.

## Non-goals
- The duplicate side-by-side and the watchlist-entry comparison from the mockup: they need new server data. Not in this change.
- Server or API changes of any kind.
- The full application page (`/console/applications/:id`) and its decision form stay as they are, reached from "All applications" and from an "Open full page" link.

## Anti-goals
- A decision saved that the reviewer did not mean: a press must be undoable, and keys must not fire while typing in the note or a menu.
- A decision silently lost while the reviewer stays in the app.

## Decisions (my calls, from the approved mockup)
- Suggested reasons come from the fired rules, in this priority: watchlist hit → "Watchlist false positive" / "Watchlist match confirmed"; face match rules → "Face verified manually" / "Identity not verified"; duplicate applicant → "Document verified manually" / "Fraud suspected"; expired, MRZ check, under age, missing document → "Document verified manually" / "Document invalid"; anything else or no rules → "Document verified manually" / "Identity not verified".
- One decision waits at a time. Deciding a second application while one is waiting sends the first right away.
- Leaving the review page while a decision waits sends it right away. Closing or reloading the tab while one waits triggers the browser's "Leave site?" warning; if the reviewer leaves anyway, that decision is not saved and the application stays in the queue.
- Save failures: if another reviewer already decided it (409), show "PB-… was already decided by another reviewer". Any other failure shows "Could not save the decision for PB-…. It is back in the queue." and puts it back.
- Decided applications drop out of the queue list at once.
- Keys: A approve, R reject, U undo, N note, J next, K previous. Ignored while typing in a field or with Ctrl / Cmd / Alt held.
- Weak fields are those named by the low-confidence rule's inputs. The face score is shown red when a face match rule fired.
- The card photo is the latest front attempt (or the passport page).

## Plan
1. `client/src/console/suggestReasons.ts`: `suggestReasons(ruleIds: RuleId[]): { approve: ApproveReason; reject: RejectReason }`. Tests in `client/test/console/suggestReasons.test.ts`.
2. `client/src/console/useDelayedDecision.ts`: `useDelayedDecision(api, { delayMs = 5000, onSettled })` returns `{ pending, submit(item, decision), undo() }`. It sends when the timer ends, sends any waiting decision first, sends on unmount, and warns before the page unloads.
3. `client/src/console/pages/ReviewWorkspace.tsx` (+ `components/QueueRail.tsx`, `components/ReviewPane.tsx`, `components/DecisionBar.tsx`). `/console/queue` and `/console/queue/:id` render it. The rule filter stays in the rail.
4. Update `client/test/console/queue.test.tsx` for the new layout. Add `client/test/console/workspace.test.tsx`: one-click approve goes to the next application, decide is called after 5 s with the suggested reason, Undo cancels, keys work but not in the note, Other needs a note, 409 notice, unmount sends at once, queue clear state.
