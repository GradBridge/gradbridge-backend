# PROGRESS

| Module | Status |
| --- | --- |
| Round 1 (MVP): scaffold, schema, common layer, auth, projects, teams, tasks, reports, communication, notifications, users, public challenges | DONE |
| Seed (frontend demo story, vendored `prisma/frontend/`) | DONE |
| Frontend type comparison (`npm run check:shapes`) | DONE, kept clean after every module |
| **Round 2, module 1: doctor** (supervision requests, progress/summaries, meetings, reviews, defense, doctor report inbox) | **DONE** (35 tests in `test/doctor.spec.ts`) |
| **Round 2, module 2: company** (verification, saved projects, interest requests, challenges, proposals) | **DONE** (25 tests in `test/company.spec.ts`) |
| **Round 2, module 3: events and QR** | **DONE** (19 tests in `test/events.spec.ts`) |
| **Round 2, module 4: admin** (users, doctor invites, companies, projects, audit, challenge review, `GET /stats`) | **DONE** (21 tests in `test/admin.spec.ts`) |

Tests: 272 passing (8 suites). Shape check: 131 responses, no differences. Route audit: all 95 contract endpoints implemented.

## Resume here
**All contract endpoints are implemented; round 2 (doctor, company, events/QR, admin) is complete.** Nothing is half-done. Suggested next steps, in this order:
1. Take the updated frontend `seed.ts` (with `rejected` and `withdrawn` projects): `scripts/sync-frontend-seed.sh <frontend>/src`, `npm run seed`, `npm run check:shapes`, `npm test`.
2. Run the frontend against this API (`VITE_USE_MOCK=false`) and fix whatever differs; the decisions that most need the frontend's eyes are NOTES.md #32-33 (QR previews and hidden tokens), #16 and #40 (health and stats formulas), #18 (declined supervisors lose access), #24 (reasons).
3. Production hardening (not started): real mail sender for OTP, PostgreSQL (see NOTES.md setup), rate limiting and request logging, pagination of the admin lists once the frontend wants it.
Before any change: `npm test` and `npm run check:shapes`; add new response types to `scripts/shape-types.ts`.

## Other open items
- NOTES.md "Contract questions" #16-46 are the round-2 decisions (doctor 16-23, company 24-31, events/QR 32-39, admin 40-46). #9 INTERNAL_ERROR stays as agreed.
- The frontend seed has no `rejected`/`withdrawn` projects; waiting for the updated `seed.ts` (run `scripts/sync-frontend-seed.sh`, `npm run seed`, `npm run check:shapes`).
- Replace the OTP log line with a real mail sender (`AuthService.requestOtp`).

## Integration log
- Step 1 (integration session): installed with the offline workaround in INTEGRATION.md; 272 tests and `check:shapes` green.
- Steps 3-5 (integration session): `company.service.createContactRequest` now allows an empty message and only blocks a new request while one is open (declined does not block); test and contract/NOTES #25 updated. Contract copied to the frontend. 272 tests, check:shapes green.
