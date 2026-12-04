# INTEGRATION (frontend + backend)

## Where we stopped
Work was stopped on request in the middle of step 8. Both repos are committed (frontend `wip: phase 6 and step 7 fixes`).

### DONE
- Steps 1 to 5: backend installed and running, seed synced, real HTTP layer matches `docs/API_CONTRACT.md`, all 6 demo accounts and every page checked against the real backend (0 failures), Playwright journey `e2e/main-journey.spec.ts` passing (about 40 s).
- Step 6 (Phase 6): `scripts/audit-ui.mjs` run before and after on 60 routes x 4 widths. After: 0 overflow, 0 controls under 44 px, 0 text under 12 px, 0 axe violations, 1 h1 per page. Reports: `docs/audits/6.1` to `6.4` plus the raw JSON. Fixes: table scroll wrapper (overflow at 768), `.link-target` for 5 small links, toast region renamed "Messages" (landmark clash), CSS that used non-existent tokens now uses the real ones, "e-mail" spelling. New generic test `src/test/states.test.tsx` (error state with Try again on 41 data pages) passes.
- Step 7: `WorkspaceGate` is now one shared component (`src/components/workspace`); the mock `getMyWorkspace()` / `membershipOf` now keep a published or withdrawn project (like the real backend, which already did); sidebar **Chat** item shows the unread count (`useChatUnread`, `src/utils/chatUnread.ts`); tests added for both.
- Step 8, partly: `docs/DEMO_SCRIPT.md` and `docs/RELEASE_CHECKLIST.md` are written.
- Backend: interest message may be empty and a declined request no longer blocks a new one (service, test, contract and NOTES #25).

### NOT VERIFIED
- **The last full `scripts/check.sh` run did NOT pass**: it stopped at lint (21 errors, all in `scripts/audit-ui.mjs`, which uses browser globals inside `page.evaluate`). I then added a browser-globals block for that file in `eslint.config.js`, but I did not re-run the whole gate, so lint, the full test suite and the build have not been confirmed after the step 6 and step 7 changes.
- What WAS run after those changes and passed: typecheck; `src/services`, `src/features/student`, `src/layouts` (36 tests), Toast, Table and shared tests; `src/test/states.test.tsx` (41 tests). Before the step 7 changes the full gate was green (see the step 3-5 entries).
- Backend: the full `npm test` (272 tests) was NOT re-run after the interest-rule change. `npm test -- test/company.spec.ts` passes (25 tests) and `npm run check:shapes` reported no differences.
- The end-to-end journey was last run before the step 6 and 7 changes.

### REMAINS (step 8 and closing)
1. Run `./scripts/check.sh` in the frontend and fix whatever fails (lint first). Run `npm test` and `npm run check:shapes` in the backend. Re-run the Playwright journey (`docs/E2E.md`).
2. `docs/RELEASE_CHECKLIST.md` mentions `npm run check:size`, but **that script does not exist yet**: add `scripts/check-size.mjs` (gzip budgets are in the checklist) and the `check:size` entry in `package.json`, or remove the line.
3. Write the README section "running frontend + backend together" (frontend `README.md`, plus a backend `README.md`). The offline install steps are in the Status list below (step 1).
4. Tick the release checklist after the runs above, update both `PROGRESS.md` files, and refresh `docs/API_CONTRACT.md` from the backend if the backend changed again.

---
Running log of the integration work. Newest step last. Repos: `gradshark` (frontend) and `gradshark-api` (backend).
This file is kept identical in both repos.

## Status
- [x] 1. Backend setup. `npm i` needs two workarounds here (no internet except the npm registry):
  `npm i --ignore-scripts`, then `npm_config_nodedir=/usr npm rebuild better-sqlite3` (builds the native module from local Node headers),
  then `PRISMA_SCHEMA_ENGINE_BINARY=/bin/true npx prisma generate`, `npm run db:init`, `npm run seed`.
  Result: 272 backend tests pass, `check:shapes` reports no differences (131 shapes, 11 enums, 0 leaked e-mails).
- [x] 2. Seed sync. `scripts/sync-frontend-seed.sh ../gradshark/src` produced no diff (the vendored seed already equals the frontend seed). Re-seeded: 70 users, 18 projects, 87 tasks. Tests and `check:shapes` still green.
- [x] 3. Task 7.1 / 7.2. `docs/API_CONTRACT.md` copied from the backend (all 95 endpoints already matched the frontend functions by method and path). Frontend HTTP layer now: stores the bearer `token` from `verifyOtp` and returns the plain user; `login()` no longer overwrites the real token with the user id; a 401 (not on `/auth/otp/*`) logs the user out; `INTERNAL_ERROR` added to `ErrorCode`; unknown server codes fall back to a code chosen by HTTP status; the OTP step shows the server's expiry (5 min). Contract questions that needed action: #9 (INTERNAL_ERROR), #14 (no refresh: 401 logs out), #25 (changed in the BACKEND: only an open request blocks a new interest request, and the message may be empty, because the frontend dialog says it is optional). #33 checked: the company QR helper takes a typed token, so hidden tokens do not break it. All other questions need no frontend change.
- [x] 4. Task 7.3. Backend on :3000 and frontend with `VITE_USE_MOCK=false`. Logged in with all 6 demo accounts through the real login page (OTP 123456) and opened every page of every role (about 110 page loads): 0 failed API calls, 0 error alerts, 0 "Coming soon", 0 JS errors. The only non-200 is company opening a college-only project (correct 403 page). "No ... yet" empty states seen are legitimate for the seed (for example Team 04 has no company interest before it is published).
- [x] 5. Task 7.4. `e2e/main-journey.spec.ts` (Playwright, real backend): visitor search, student creates a project, new student registers and joins, tasks, weekly report, doctor accepts supervision, final submission, doctor records the defense, publishing wizard, doctor approves, public search finds it, company shows interest, student accepts, admin approves, company sees Approved with no student e-mail. Passes in about 40 s. Run: see docs/E2E.md. It found one real mismatch (backend required an interest message; fixed in the backend).
