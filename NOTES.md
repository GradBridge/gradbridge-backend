# NOTES

## Setup (read first)
- `cp .env.example .env`, `npm i` (runs `prisma generate`), `npx prisma db push`, `npm run seed`, `npm run start:dev`.
- `npm run check:shapes` compares live responses with the frontend types (see "Frontend type comparison"). `npm test` runs the 172 tests.
- Swagger UI: http://localhost:3000/api/docs
- Offline fallback (no access to binaries.prisma.sh): `PRISMA_SCHEMA_ENGINE_BINARY=/bin/true npx prisma generate` and `npm run db:init`
  (builds the SQLite tables from the schema without the Prisma engine; the tests use the same script).
- The Prisma generator uses `importFileExtension = ""` so the generated client loads both under ts-jest and from compiled `dist/` (found by running the build; without it `node dist/main` fails).
- Prisma is pinned to **7.x**. `npm i prisma@latest` currently installs Prisma 8, which has a different workflow.
- Database: SQLite for development. For PostgreSQL later change `provider` in `prisma/schema.prisma`, swap the
  adapter in `src/prisma/prisma.service.ts` to `@prisma/adapter-pg`, and set `DATABASE_URL`. Enums are plain strings, so nothing else changes.

## Seed (the frontend demo story)
- `prisma/frontend/seed.ts` is the frontend's `src/services/mock/seed.ts`, **unchanged except two import lines** (`@/types` and `@/utils/constants` become relative paths).
  `prisma/frontend/types/` is the frontend `src/types/`. `prisma/seed.ts` runs the frontend's `buildSeed()` and writes the result to the database, so users, teams,
  projects, tasks, reports, events and notifications are the same as in the mock and cannot drift. When the frontend changes, run
  `scripts/sync-frontend-seed.sh <frontend>/src` and `npm run seed` again (the seed clears the tables first, so it can be re-run).
- Two frontend modules were not provided, so small stand-ins exist: `prisma/frontend/db.ts` (`Db` type, `daysFrom`, no-op `registerSeeder`) and
  `prisma/frontend/constants.ts` (`ACADEMIC_YEAR`, computed as "YYYY/YY" from today's date; the real constant may differ).
- Seeded: 70 users (60 students, 3 active doctors + 1 invited, 5 company users, 1 admin), 5 companies, 18 projects, 18 teams, 87 tasks, 3 weekly reports, 3 events, 17 notifications.
- **Gap in the frontend seed:** it has projects in `in_progress`, `submitted`, `defended`, `pending_approval` and `published`, but **none in `rejected` or `withdrawn`**,
  and all memberships are `active` (no pending/removed). Nothing was invented to fill this; add them to the frontend seed if the demo needs them.
- Demo logins (OTP is `123456` while `DEV_FIXED_OTP=true`): student leader `student@fci.kfs.edu.eg` (Nour, Team 04), student without a team `student2@fci.kfs.edu.eg`,
  doctor `doctor@fci.kfs.edu.eg`, admin `admin@fci.kfs.edu.eg`, verified company `company@nilehealth.example`, unverified company `newco@example.com`.
  Team leaders for the other states: Team 05 `eman.shafik.t50@` (submitted), Team 06 `lobna.emad.t60@` (defended), Team 07 `marwa.lotfy.t70@` (pending_approval), all `@fci.kfs.edu.eg`.

## Decisions from the frontend team
- `ACADEMIC_YEAR = '2026/27'` is a fixed constant (`src/common/enums.ts`, `prisma/frontend/constants.ts`); change both with the frontend's `src/utils/constants.ts` when the year changes.
- Notification links: `/student/chat`, `/student/qa`, `/student/team`; doctor notifications use `/doctor/projects/:teamId` when a team is known, else `/doctor/projects`.
- `INTERNAL_ERROR` stays; the frontend will learn the code later.
- No `rejected`/`withdrawn` projects are invented in the seed; the frontend will send an updated `seed.ts`.

## Contract questions
(Followed literally; listed so the frontend/contract owner can decide.)
1. ~~`POST /auth/otp/verify` has no token field~~ RESOLVED: the updated contract says `SessionUser & { token: string }`, which is what is implemented.
2. `final-submission`: the contract says 409 INVALID_STATE when there are no tasks, and the input has `confirmOpenTasks`, but does not say what
   happens with open tasks. Implemented: open tasks and `confirmOpenTasks !== true` → 409 INVALID_STATE with `details.field = "confirmOpenTasks"`.
3. `getParticipation`: "explained submission" is not defined. Implemented as: weekly reports the student authored.
4. `Team.name` is not specified for `POST /projects`. Implemented as the project name followed by " Team". `maxSize` defaults to 5. New projects start with `privacy = "private"`.
5. `verifiedBySupervisor` is not defined. Implemented as: status is `published` and the review decision is `approved`.
6. `PATCH /teams/:teamId/join-code` / renew: renewing keeps the existing `disabled` flag (literal reading of "new code, expires in 7 days").
7. `PATCH /tasks/:taskId`: an assignee who is not the leader may only change `status` and `completionNote` (403 otherwise). The contract says "Leader or assignee" only.
8. `isLate` is set when a task is finished after its due date (a date-only due date counts until the end of that day). Open overdue tasks keep `isLate = false`.
9. Server errors that are not in the contract's table use `code: "INTERNAL_ERROR"` with status 500 (plain English, no stack). **This code is not in the frontend's `ErrorCode` union**; the frontend should treat any unknown code as a generic failure, or the contract should name a code for 500.
10. `GET /projects/:id/wizard-draft`, `GET /projects/:id/defense` return the JSON literal `null` (not an empty body) when there is nothing.
11. The privacy section mentions student phone numbers, but no phone field exists in any contract type. None is stored or returned.
12. ~~Notification `link` placeholders~~ RESOLVED (see Decisions): links now use the frontend routes seen in the seed (`/student/tasks`, `/student/overview`, `/student/dashboard`, `/student/projects/join`, `/doctor/requests`, `/doctor/reports`, `/doctor/reviews`, `/doctor/projects`).
13. Pending join requests count as "in a project" for `POST /projects` (409 ALREADY_REQUESTED), to avoid being in two teams.
14. Contract section 6 item 1 (token refresh) is an open decision. Implemented: one long-lived bearer token, valid `SESSION_TTL_HOURS` (default 168 = 7 days);
    an expired or unknown token gives 401 UNAUTHENTICATED (on public routes it is treated as a visitor). `POST /auth/refresh` is NOT built.
    If the frontend wants refresh later, it is a small addition to the Session table.
15. Contract section 6 item 3: `GET /meetings` and `GET /contact-requests` must return role-dependent data on one URL each. Planned for the doctor/company round.

16. Doctor round. `TeamSummary.health` is not defined in the contract. Implemented from overdue open tasks: 0 → `on_track`, 1-2 → `at_risk`, 3+ → `late`.
    `progress` = done tasks / all tasks (0 with no tasks); `currentPhase` = phase of the earliest-due open task (else the last task's phase, else `Proposal`).
17. `GET /doctor/teams` lists a doctor's teams whose supervision request was **accepted** (teams with only a pending request are not listed); admin gets every team.
18. **Declined supervisors lose access (privacy decision).** When a doctor declines, `Project.supervisorId` still names them until the leader's next request is accepted, so
    an internal flag `Project.supervisorDeclined` removes their access under visibility rule 3 right away (project by id, record, team, chat, lists). Accepting sets
    `supervisorId` to the accepting doctor and clears the flag. Until a doctor answers, the named doctor can see the project (needed to decide).
19. `POST /projects/:id/supervision-requests`: 409 ALREADY_REQUESTED if a request is pending; 409 INVALID_STATE if an accepted supervisor exists (and has not declined); 422 for an unknown doctor.
20. `GET /reviews` returns decided items too (the `ReviewItem` type has a decision): pending first, then newest; `submittedAt` is the time the team gave consent. Doctor sees own, admin sees all.
21. Role-dependent lists: `GET /meetings` and `GET /defense-results` return the doctor's teams, all (admin) or the student's own team; companies get 403. `GET /doctor/weekly-reports` is doctor-only.
22. Status codes: decisions and the review return 200; creating a defense result or a supervision request returns 201; `POST /weekly-reports/:id/read` returns 204.
23. A failed defense result still moves the project to `defended` (the contract says submitted → defended without exceptions).
24. Company round. Reasons: the endpoint tables give `student-response` the body `{ accept }` and `contact-requests/:id/decision` the body `{ approve }` (no reason), while section 3's
    blanket rule says declines need a reason. The frontend cannot send what the table does not list, so for these two the `reason` is **optional**. It stays required where the table lists it
    (supervision decision, project review, company decision, challenge review).
25. ~~Duplicate interest request~~ CHANGED in the integration session: only an OPEN request (pending, student_accepted, approved) gives 409 ALREADY_REQUESTED; a declined one does not block a new request (this is what the frontend dialog and mock do). The `message` may be an empty string (the frontend says it is optional).
26. Interest in a project needs the project to be visible to that company under the privacy table (published, `public` or `companies_after_approval`), otherwise 403; unknown project 404.
27. Saved projects: the list leaves out projects that have become hidden since saving; saving needs visibility (403 otherwise); un-saving always works. Unverified companies can save (the contract restricts only interest requests and challenges).
28. `PUT /company/verification`: a verified company that only edits website or job fairs stays verified; changing name, work e-mail or registration number sets it back to `unverified` (clears `verifiedAt`) and notifies admins.
    A rejected or unverified company stays/becomes `unverified` (resubmission). The status is read fresh from the database on every request, so the change takes effect immediately.
29. Challenges: the deadline of a new challenge must be in the future (422, field `deadline`). Close: owner company or admin, only from `published`. Proposals: pending/rejected challenges are 404, a closed challenge or one past its deadline is 409 INVALID_STATE,
    one proposal per team and challenge (409 ALREADY_REQUESTED), `projectId` must be the team's own project (422). New challenges do not notify admins (no admin route for challenge review is known). `POST /challenges/:id/review` comes with the admin module.
30. `GET /student/proposals` returns the proposals of the student's active team (members as well as the leader).
31. Company/admin notification links: `/company/requests`, `/company/challenges`, `/admin/requests`, `/admin/companies` (routes taken from the seed).
32. **QR preview and privacy (please confirm).** The seed's defense session is open to companies yet contains `private`, unpublished projects, so `GET /qr/:token` cannot apply the catalogue privacy table
    (it would 403 every defense QR). Implemented literally: any company role may open a preview, for events open to companies, with limited fields only (token, eventTitle, sessionActive, projectId, title,
    problem, teamName, doctorName: no e-mail, no student names, no evidence, no review). The token is treated as a capability (item 33). Unverified companies are **allowed**, because the contract says "Companies"
    (it says "Verified companies" for slot reservation). If unverified companies should not preview private projects, it is a one-line change.
33. **QR tokens are hidden in listings.** `AppEvent.projects[].qrToken` is the real token only for admins, the project's team and its supervising doctor; for everyone else (other students, other doctors, companies) it is an empty string
    so the shape stays valid. Otherwise any company could read every token and preview private projects without being at the event. If the company UI needs tokens (for example a demo scanner), tell me.
34. Job fair and QR retraction: a project that is withdrawn, or (in a job fair) no longer published or set to `private`, disappears from the company-facing event listing and its QR preview returns 404; admins still see it.
35. Events can be read by students, doctors, companies and admins (visitors get 401). Companies only see events with `openToCompanies`; for them a closed event is 404.
36. Adding a project to an event (admin): duplicate → 409 CONFLICT; withdrawn → 409 INVALID_STATE; **job fairs accept only published, non-private projects** (409 INVALID_STATE); defense sessions accept any non-withdrawn project (the seed has in-progress ones).
    The QR token is random (96 bits). `EventProject.position` (internal) keeps the project order stable: seed order, then the order added.
37. `PUT .../attendance` is for the supervising doctor of that project only, as the contract says (admin gets 403).
38. Slots: reserving needs a verified company (403), an event open to companies (else 404) and a date in the future (409 INVALID_STATE); it is one atomic update, so two simultaneous clicks give one 2xx and one 409 CONFLICT.
    The `active` flag does not block reservations (the seeded future fair is inactive with taken slots). A company may hold several slots (no limit in the contract). Release: the owner or an admin; an unreserved slot is 409 INVALID_STATE.
39. Event notifications go to the team (`/student/dashboard`) and the supervisor (`/doctor/projects/:teamId`) when a project is added to an event; no notification is sent for new events.
40. Admin round, `GET /stats` (admin and doctor get the same data): `projectsByDepartment` lists all four departments (zeros included) and counts every project in any status; `projectsByStatus` has all seven statuses;
    `topTechnologies` is the top 10 over all projects (case-insensitive merge, first spelling kept); `eventResults[].attended` = projects marked attended, `interested` = interest requests on that event's projects;
    `counts`: `users` = all accounts, `pendingCompanies` = `unverified`, `pendingContactRequests` = `student_accepted` (what the admin must decide), `pendingChallenges` = `pending_review`, `pendingProjects` = `pending_approval`.
    The contract does not define these, so please check the dashboard numbers.
41. `PATCH /admin/users/:id/status`: suspending yourself is 409 INVALID_STATE (the contract gives no code); only `active` or `suspended` are accepted (422 `status` otherwise). Suspending deletes the user's sessions and any pending
    sign-in code at once (a live token then gets 401, a new sign-in 403).
42. `POST /admin/doctors`: the e-mail must end with `@fci.kfs.edu.eg` (422 `email`); a duplicate is 409 CONFLICT (`details.field = "email"`). The doctor is `invited` and becomes `active` at the first successful sign-in; only then do they appear in `GET /supervisors`.
43. `POST /admin/companies/:id/decision`: rejecting needs a reason (422 `reason`); deciding the status a company already has is 409 INVALID_STATE; verifying a rejected company and rejecting a verified one (revoking) are allowed. `Company` has no reason field, so the reason travels in the notification only.
44. `GET /admin/users` filters: `role`, `status`, `q` (name or e-mail, case-insensitive); unknown role or status values give an empty list. Admin lists are not paginated (contract section 6, open point 2); `GET /admin/audit` returns the 1000 newest entries.
45. `POST /challenges/:id/review`: pending_review → published | rejected; the rejection reason is stored with the challenge (internal) and sent to the company.
46. `POST /admin/projects/:id/withdraw` uses the same rule as the project withdraw (from `defended` onward, once), so the lifecycle logic exists in one place.

## Verification done
- Route audit (repeated after round 2): all 95 contract endpoints are implemented and nothing extra is exposed. The only unmatched contract mention, `POST /auth/refresh`, is the open question in section 6, not an endpoint.
- Field audit: response fields of Project, PublicProject, TeamDetail, TeamMemberView, Workspace, SessionUser, JoinCode, WizardDraft, Task, WeeklyReport,
  ChatMessage, Question/Answer, Notification, DefenseResult, ChallengeView, Profile, Preferences and Page<T> were compared with the contract's section 4 types.

## Frontend type comparison (step 2)
Compared the Prisma schema, DTOs, enums and live responses with `src/types/` (and `src/services/mock/seed.ts`). `npm run check:shapes` repeats it: it reads the
frontend's TypeScript interfaces with the compiler API and validates 70 real responses (seeded data, several roles) for required keys, unexpected keys, primitive
types, enum values and nested objects, compares 11 enum lists, scans visitor/company responses for any of the 60 seeded student e-mails, and checks that participation sums to 100.
Result after the fixes: **no differences**. The checker was also fed deliberately wrong values to confirm it fails when it should.

Fixes made:
1. **`academicYear` format.** The backend produced "2026/2027" for new projects; the frontend and its seed use "YYYY/YY" ("2025/26"). Now "2026/27".
2. **Notification `link`.** Placeholder routes replaced by the frontend's real routes (see contract question 12).
3. **`ERROR_CODES` list exported** (`src/common/errors.ts`) so the enum check can compare it with the frontend `ErrorCode` (minus `NETWORK`, which the backend never sends).

Checked, no change needed:
- All 11 enum lists (ProjectStatus, PrivacyLevel, Readiness, Field, TaskStatus, Phase, Department, Role, evidence kind, text size, ErrorCode) are identical.
- Request DTOs match `TaskInput`, `MeetingInput` (types) and the contract's section 3 bodies. DTOs accept a superset only where harmless (`blockers` and `evidence[].id` optional).
- Schema fields the frontend types do not have, kept on purpose: `SupervisionRequest.reason` and `Challenge.reason` (the contract's decline/reject bodies carry a `reason`),
  `Project.finalSummary` (from `FinalSubmissionInput.summary`), `EventProject.eventId` and `JobFairSlot.eventId` (the frontend nests them inside `AppEvent`), session and OTP tables.
  None of these appear in a response.
- `Profile` and `ChallengeView` are in the contract ("Extra view types") but not exported from `src/types/`; they were checked against the contract text.

