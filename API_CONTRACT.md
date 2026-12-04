# GradShark API Contract

Hand-off document for the NestJS backend. **Source of truth: the TypeScript in `src/types/` and `src/services/api/`** (every function there is one endpoint below). Generated from the code at the end of Phase 1.1; when the frontend changes a type or endpoint, this file must change in the same commit.

- Audience: the backend developer.
- Frontend mode: `VITE_USE_MOCK=true` runs an in-memory mock; `VITE_USE_MOCK=false` calls this API.

## 1. Conventions

| Topic | Rule |
| --- | --- |
| Base URL | `VITE_API_URL`, default `http://localhost:3000/api` |
| Format | JSON request and response bodies. Dates are ISO-8601 strings (`2026-11-26T10:00:00.000Z`). IDs are opaque strings. |
| Auth | `Authorization: Bearer <token>`, token returned in the `token` field of the `POST /auth/otp/verify` response (`SessionUser & { token: string }`). Frontend keeps it in `sessionStorage` under `gradshark.token` and attaches it to every request. No refresh token yet (see section 6). |
| Role | **Always taken from the account on the server**, never from the request. `register` is the only call that carries a `role`, and only `student` or `company` are accepted. Doctors and admins are invited. |
| Query params | For `GET` and `DELETE` the frontend sends the function's argument object as query parameters. Everything else is a JSON body. |
| Empty responses | `void` means `204 No Content` (or `200` with an empty body); the frontend ignores the body. |
| Timeout | 15 s |

### 1.1 Errors

Every failed request returns the HTTP status and this JSON body (the frontend turns it into one `AppError` shape, `src/types/errors.ts`):

```json
{ "code": "INVALID_STATE", "message": "A defense can only be recorded after the final submission.", "details": { "field": "notes" } }
```

- `message` is shown to the user as-is: plain English, says what happened, and (for failures) that nothing was changed. No stack traces, no SQL.
- `details` is optional. Known keys: `field` (VALIDATION, names the form field to focus), `attemptsLeft` (OTP_INVALID).
- If `code` is missing the frontend falls back by status: 401 UNAUTHENTICATED, 403 FORBIDDEN, 404 NOT_FOUND, 409 CONFLICT, 422 VALIDATION.

| `code` | HTTP | Meaning |
| --- | --- | --- |
| `UNAUTHENTICATED` | 401 | Missing or expired token |
| `FORBIDDEN` | 403 | Signed in, but the role or privacy level does not allow it. Also: suspended account, unverified company |
| `NOT_FOUND` | 404 | Entity does not exist (or must be hidden, e.g. a pending challenge) |
| `VALIDATION` | 422 | Bad input; `details.field` names the field |
| `CONFLICT` | 409 | Duplicate (e-mail already registered, slot already taken, project already in event) |
| `INVALID_STATE` | 409 | Lifecycle violation (e.g. final submission twice) |
| `CODE_NOT_FOUND` | 404 | Team join code does not exist |
| `CODE_EXPIRED` | 409 | Join code older than 7 days |
| `CODE_DISABLED` | 409 | Leader disabled the join code |
| `TEAM_FULL` | 409 | Team already has `maxSize` active members |
| `ALREADY_IN_PROJECT` | 409 | Student already belongs to a team |
| `ALREADY_REQUESTED` | 409 | Duplicate join request, interest request or proposal |
| `OTP_INVALID` | 401 | Wrong code; `details.attemptsLeft` is required |
| `OTP_LOCKED` | 429 | Too many wrong codes (lock 5 minutes) |
| `NETWORK` | none | Client-side only (server unreachable). The backend never sends it. |

```ts
export type ErrorCode =
  | 'NOT_FOUND'
  | 'FORBIDDEN'
  | 'UNAUTHENTICATED'
  | 'VALIDATION'
  | 'CONFLICT'
  | 'CODE_NOT_FOUND'
  | 'CODE_EXPIRED'
  | 'CODE_DISABLED'
  | 'TEAM_FULL'
  | 'ALREADY_IN_PROJECT'
  | 'ALREADY_REQUESTED'
  | 'INVALID_STATE'
  | 'OTP_INVALID'
  | 'OTP_LOCKED'
  | 'NETWORK';
```

### 1.2 Pagination

Only `GET /projects` is paginated today. Request: `?q=&field=&readiness=&page=1&pageSize=6` (`page` starts at 1; the Home page uses `pageSize=6`). Response:

```json
{ "items": [], "total": 0, "page": 1, "pageSize": 6 }
```

All other list endpoints return a **plain array**. Admin lists (`/admin/users`, `/admin/projects`, `/admin/audit`) may need pagination once real data exists; if you add it, tell the frontend first and use the same `Page<T>` shape.

### 1.3 Privacy rules the backend must enforce

1. **Student e-mail and phone never appear** in any response served to a visitor, company, or QR scanner (`PublicProject.team` contains names only; `QrPreview` has no contact details). `TeamMemberView.email` is returned only to team members, the supervising doctor, and admins.
2. Who can see a project (mirrors `canViewProject` in `src/services/mock/ctx.ts`; apply the rules in this order):
   1. **Admin**: sees every project in every status.
   2. **A student on the project's team**: sees their own project in any status.
   3. **The project's supervising doctor**: sees the projects they supervise in any status.
   4. **Everyone else** sees only `published` projects, filtered by `privacy`:

| `privacy` | Visitor | Student (any) | Doctor (any) | Verified company | Unverified company |
| --- | --- | --- | --- | --- | --- |
| `public` | yes | yes | yes | yes | yes |
| `college_only` | no | yes | yes | no | no |
| `companies_after_approval` | no | yes | yes | yes | no |
| `private` | no | no | no | no | no |

   `GET /projects` returns only the projects the caller may see (hidden ones are simply absent, and `total` counts only visible ones). `GET /projects/:id` returns `403 FORBIDDEN` when the caller may not see it, `404 NOT_FOUND` when the id does not exist. Unpublished projects are never returned by `GET /projects`, even to admin or the team (that list is the public catalogue); they are reachable by id through the rules above.
3. Permissions are enforced on the server (leader-only, supervisor-only, admin-only, owner-only as noted per endpoint), not just hidden in the UI.
4. Lifecycle: `in_progress → submitted → defended → pending_approval → published | rejected`; `withdrawn` is allowed from `defended` onward; a rejected project may be resubmitted through the wizard. Any other transition returns `409 INVALID_STATE`.

### 1.4 Enums (must match exactly)

```ts
export type Role = 'visitor' | 'student' | 'doctor' | 'company' | 'admin';

export type ProjectStatus =
  | 'in_progress'
  | 'submitted'
  | 'defended'
  | 'pending_approval'
  | 'published'
  | 'rejected'
  | 'withdrawn';
export type PrivacyLevel = 'public' | 'college_only' | 'companies_after_approval' | 'private';
export type Readiness = 'idea' | 'prototype' | 'ready_to_try';
export type Field = 'AI' | 'Web' | 'Data' | 'IoT';
export type TaskStatus = 'todo' | 'in_progress' | 'done'; // plus isLate flag
export type Phase = 'Proposal' | 'SRS' | 'Design' | 'Implementation' | 'Testing' | 'Documentation';
export type ProgressHealth = 'on_track' | 'at_risk' | 'late';
export type MembershipState = 'pending' | 'active' | 'rejected' | 'removed';
export type CompanyStatus = 'unverified' | 'verified' | 'rejected';
export type ContactRequestStatus =
  'pending' | 'student_accepted' | 'student_declined' | 'approved' | 'declined';
export type ChallengeStatus = 'pending_review' | 'published' | 'rejected' | 'closed';
export type EventType = 'defense' | 'job_fair';
export type SupervisionRequestStatus = 'pending' | 'accepted' | 'declined';
export type ReviewDecision = 'pending' | 'approved' | 'rejected';

export const PHASES: Phase[] = [
  'Proposal',
  'SRS',
  'Design',
  'Implementation',
  'Testing',
  'Documentation',
];
export const FIELDS: Field[] = ['AI', 'Web', 'Data', 'IoT'];
export const READINESS: Readiness[] = ['idea', 'prototype', 'ready_to_try'];
export const PRIVACY_LEVELS: PrivacyLevel[] = [
  'public',
  'college_only',
  'companies_after_approval',
  'private',
];
export const DEPARTMENTS = [
  'Information Systems',
  'Information Technology',
  'Computer Science',
  'Artificial Intelligence',
] as const;
export type Department = (typeof DEPARTMENTS)[number];
```

## 2. Endpoints

### Authentication (`api/auth.ts`)

| Function     | Endpoint                 | Request                 | Response                                                                   | Rules / errors                                                                                                           |
| ------------ | ------------------------ | ----------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `requestOtp` | `POST /auth/otp/request` | body: `{ email }`       | `{ sentTo: string; expiresInSeconds: number; resendAfterSeconds: number }` | 404 NOT_FOUND unknown email · 403 suspended · 429 OTP_LOCKED                                                             |
| `verifyOtp`  | `POST /auth/otp/verify`  | body: `{ email, code }` | `SessionUser & { token: string }` (the user fields plus the bearer token)   | 401 OTP_INVALID (details.attemptsLeft) · 429 OTP_LOCKED. Role comes from the account.                                    |
| `register`   | `POST /auth/register`    | body: `input`           | `{ email: string }`                                                        | 409 CONFLICT existing email · 422 VALIDATION (details.field). Students need @fci.kfs.edu.eg; companies start unverified. |
| `logout`     | `POST /auth/logout`      | (none)                  | `void`                                                                     |                                                                                                                          |
| `getSession` | `GET /auth/me`           | (none)                  | `SessionUser`                                                              | 401 when the token is missing or expired                                                                                 |

### Projects and publishing (`api/projects.ts`)

| Function                | Endpoint                                          | Request                                            | Response                | Rules / errors                                                                                                                                |
| ----------------------- | ------------------------------------------------- | -------------------------------------------------- | ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `listProjects`          | `GET /projects`                                   | query: `q: T.ProjectQuery`                         | `Page<PublicProject>`   | Only published projects at a privacy level the caller may see. Never contains student contact details.                                        |
| `getPublicProject`      | `GET /projects/:id`                               | path: `id`                                         | `PublicProject`         | 404 NOT_FOUND · 403 FORBIDDEN when privacy hides it from the caller                                                                           |
| `getProjectRecord`      | `GET /projects/:id/record`                        | path: `id`                                         | `Project`               | Team, supervisor, admin only                                                                                                                  |
| `getDraft`              | `GET /projects/:projectId/wizard-draft`           | path: `projectId`                                  | `WizardDraft \| null`   |                                                                                                                                               |
| `saveDraft`             | `PUT /projects/:projectId/wizard-draft`           | path: `projectId`; body: `draft`                   | `WizardDraft`           | Leader only                                                                                                                                   |
| `submitWizard`          | `POST /projects/:projectId/publish-request`       | path: `projectId`; body: `input`                   | `Project`               | Leader only · project must be defended (or rejected) · consent required · 409 INVALID_STATE · 422 VALIDATION. Result status: pending_approval |
| `submitFinal`           | `POST /projects/:projectId/final-submission`      | path: `projectId`; body: `input`                   | `Project`               | Leader only · status in_progress → submitted · 409 INVALID_STATE when there are no tasks                                                      |
| `getDefenseResult`      | `GET /projects/:projectId/defense`                | path: `projectId`                                  | `DefenseResult \| null` |                                                                                                                                               |
| `withdrawProject`       | `POST /projects/:projectId/withdraw`              | path: `projectId`                                  | `Project`               | Leader or admin · only from defended onward                                                                                                   |
| `setPrivacy`            | `PATCH /projects/:projectId/privacy`              | path: `projectId`; body: `{ privacy }`             | `Project`               | Leader only · applies immediately                                                                                                             |
| `setEvidenceVisibility` | `PATCH /projects/:projectId/evidence/:evidenceId` | path: `projectId, evidenceId`; body: `{ allowed }` | `Project`               | Leader only                                                                                                                                   |

### Teams and membership (`api/teams.ts`)

| Function                   | Endpoint                                      | Request                                  | Response                                                  | Rules / errors                                                                                                                            |
| -------------------------- | --------------------------------------------- | ---------------------------------------- | --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `getMyWorkspace`           | `GET /me/workspace`                           | (none)                                   | `Workspace`                                               | Student: membership none \| pending \| active, plus team and project                                                                      |
| `getTeam`                  | `GET /teams/:teamId`                          | path: `teamId`                           | `TeamDetail`                                              | Team members, supervisor and admin only                                                                                                   |
| `createProject`            | `POST /projects`                              | body: `input`                            | `{ project: Project; team: TeamDetail }`                  | Caller becomes leader · 409 ALREADY_IN_PROJECT · creates a pending supervision request                                                    |
| `joinTeam`                 | `POST /teams/join`                            | body: `{ code }`                         | `{ teamName: string }`                                    | 404 CODE_NOT_FOUND · 409 CODE_EXPIRED / CODE_DISABLED / TEAM_FULL / ALREADY_IN_PROJECT / ALREADY_REQUESTED. Creates a pending membership. |
| `decideJoinRequest`        | `POST /memberships/:membershipId/decision`    | path: `membershipId`; body: `{ accept }` | `TeamDetail`                                              | Leader only · 409 TEAM_FULL                                                                                                               |
| `removeMember`             | `DELETE /memberships/:membershipId`           | path: `membershipId`                     | `TeamDetail`                                              | Leader only · the member’s open tasks become unassigned                                                                                   |
| `makeLeader`               | `POST /memberships/:membershipId/make-leader` | path: `membershipId`                     | `TeamDetail`                                              | Leader only                                                                                                                               |
| `renewJoinCode`            | `POST /teams/:teamId/join-code/renew`         | path: `teamId`                           | `JoinCode`                                                | Leader only · new code, expires in 7 days                                                                                                 |
| `setJoinCodeDisabled`      | `PATCH /teams/:teamId/join-code`              | path: `teamId`; body: `{ disabled }`     | `JoinCode`                                                | Leader only                                                                                                                               |
| `leaveTeam`                | `POST /teams/leave`                           | (none)                                   | `void`                                                    | A leader must hand over leadership first                                                                                                  |
| `listAvailableSupervisors` | `GET /supervisors`                            | (none)                                   | `Array<{ id: ID; name: string; department: Department }>` |                                                                                                                                           |

### Tasks (`api/tasks.ts`)

| Function     | Endpoint                    | Request                       | Response | Rules / errors                                                                              |
| ------------ | --------------------------- | ----------------------------- | -------- | ------------------------------------------------------------------------------------------- |
| `listTasks`  | `GET /teams/:teamId/tasks`  | path: `teamId`                | `Task[]` |                                                                                             |
| `createTask` | `POST /teams/:teamId/tasks` | path: `teamId`; body: `input` | `Task`   | Leader only · project must be in_progress                                                   |
| `updateTask` | `PATCH /tasks/:taskId`      | path: `taskId`; body: `patch` | `Task`   | Leader or assignee · status done needs completionNote · finishing after dueDate sets isLate |
| `deleteTask` | `DELETE /tasks/:taskId`     | path: `taskId`                | `void`   | Leader only                                                                                 |

### Weekly reports and participation (`api/reports.ts`)

| Function            | Endpoint                              | Request                       | Response                                                          | Rules / errors                                                                   |
| ------------------- | ------------------------------------- | ----------------------------- | ----------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `listWeeklyReports` | `GET /teams/:teamId/weekly-reports`   | path: `teamId`                | `WeeklyReport[]`                                                  | Doctor reading marks them read                                                   |
| `sendWeeklyReport`  | `POST /teams/:teamId/weekly-reports`  | path: `teamId`; body: `input` | `WeeklyReport`                                                    | Leader only · at least one completed item and a plan                             |
| `listDoctorReports` | `GET /doctor/weekly-reports`          | (none)                        | `Array<WeeklyReport & { teamName: string; projectName: string }>` |                                                                                  |
| `markReportRead`    | `POST /weekly-reports/:reportId/read` | path: `reportId`              | `void`                                                            | Supervisor only                                                                  |
| `getParticipation`  | `GET /teams/:teamId/participation`    | path: `teamId`                | `ParticipationRow[]`                                              | Percentages sum to 100. score = 4/done task + 2/explained submission + 1/message |

### Chat and Q&A (`api/communication.ts`)

| Function         | Endpoint                              | Request                              | Response        | Rules / errors                                |
| ---------------- | ------------------------------------- | ------------------------------------ | --------------- | --------------------------------------------- |
| `listChat`       | `GET /teams/:teamId/chat`             | path: `teamId`                       | `ChatMessage[]` |                                               |
| `sendChat`       | `POST /teams/:teamId/chat`            | path: `teamId`; body: `{ body }`     | `ChatMessage`   |                                               |
| `listQuestions`  | `GET /teams/:teamId/questions`        | path: `teamId`                       | `Question[]`    |                                               |
| `askQuestion`    | `POST /teams/:teamId/questions`       | path: `teamId`; body: `input`        | `Question`      | Student only                                  |
| `answerQuestion` | `POST /questions/:questionId/answers` | path: `questionId`; body: `{ body }` | `Question`      | A doctor’s answer marks the question answered |

### Doctor: supervision, meetings, reviews, defense (`api/doctor.ts`)

| Function                  | Endpoint                                         | Request                                         | Response                                                                                                                        | Rules / errors                                                                                 |
| ------------------------- | ------------------------------------------------ | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `listSupervisionRequests` | `GET /doctor/supervision-requests`               | (none)                                          | `Array<SupervisionRequest & { projectName: string; teamName: string; leaderName: string; field: Field; description?: string }>` |                                                                                                |
| `decideSupervision`       | `POST /supervision-requests/:requestId/decision` | path: `requestId`; body: `{ accept, reason }`   | `SupervisionRequest`                                                                                                            | Declining needs a reason                                                                       |
| `requestSupervisor`       | `POST /projects/:projectId/supervision-requests` | path: `projectId`; body: `{ doctorId }`         | `SupervisionRequest`                                                                                                            | Leader only · e.g. after a decline                                                             |
| `listTeamSummaries`       | `GET /doctor/teams`                              | (none)                                          | `TeamSummary[]`                                                                                                                 | Doctor: own accepted teams. Admin: all. Includes progress, health, overdue, unread reports     |
| `getTeamSummary`          | `GET /teams/:teamId/summary`                     | path: `teamId`                                  | `TeamSummary`                                                                                                                   |                                                                                                |
| `listMeetings`            | `GET /meetings`                                  | query: `teamId?: T.ID`                          | `Array<Meeting & { teamName: string; projectName: string }>`                                                                    |                                                                                                |
| `saveMeeting`             | `PUT /teams/:teamId/meeting`                     | path: `teamId`; body: `input`                   | `Meeting`                                                                                                                       | Supervisor only                                                                                |
| `listReviews`             | `GET /reviews`                                   | (none)                                          | `ReviewItem[]`                                                                                                                  |                                                                                                |
| `decideReview`            | `POST /projects/:projectId/review`               | path: `projectId`; body: `{ decision, reason }` | `Project`                                                                                                                       | Supervisor only · pending_approval → published \| rejected · rejection needs reason ≥ 10 chars |
| `recordDefense`           | `POST /projects/:projectId/defense`              | path: `projectId`; body: `input`                | `DefenseResult`                                                                                                                 | Supervisor or admin · 409 INVALID_STATE unless submitted · submitted → defended                |
| `listDefenseResults`      | `GET /defense-results`                           | (none)                                          | `Array<DefenseResult & { projectName: string; teamName: string }>`                                                              |                                                                                                |

### Company: interest, saved projects, verification (`api/companies.ts`)

| Function                | Endpoint                                      | Request                         | Response                                         | Rules / errors                                                    |
| ----------------------- | --------------------------------------------- | ------------------------------- | ------------------------------------------------ | ----------------------------------------------------------------- |
| `listContactRequests`   | `GET /contact-requests`                       | (none)                          | `ContactRequestView[]`                           | Company: own · Student: for their project · Admin: all            |
| `createContactRequest`  | `POST /contact-requests`                      | body: `{ projectId, message }`  | `ContactRequestView`                             | Verified companies only (403) · 409 ALREADY_REQUESTED while a request is open; `message` may be empty |
| `respondContactRequest` | `POST /contact-requests/:id/student-response` | path: `id`; body: `{ accept }`  | `ContactRequestView`                             | Team leader only · pending → student_accepted \| student_declined |
| `decideContactRequest`  | `POST /contact-requests/:id/decision`         | path: `id`; body: `{ approve }` | `ContactRequestView`                             | Admin only · student_accepted → approved \| declined              |
| `listSavedProjectIds`   | `GET /company/saved-projects`                 | (none)                          | `ID[]`                                           |                                                                   |
| `toggleSavedProject`    | `PUT /company/saved-projects/:projectId`      | path: `projectId`               | `{ saved: boolean }`                             |                                                                   |
| `getVerification`       | `GET /company/verification`                   | (none)                          | `{ company: Company; canShowInterest: boolean }` |                                                                   |
| `submitVerification`    | `PUT /company/verification`                   | body: `input`                   | `Company`                                        |                                                                   |

### Challenges and proposals (`api/challenges.ts`)

| Function               | Endpoint                                  | Request                                 | Response                                       | Rules / errors                                     |
| ---------------------- | ----------------------------------------- | --------------------------------------- | ---------------------------------------------- | -------------------------------------------------- |
| `listPublicChallenges` | `GET /challenges`                         | (none)                                  | `ChallengeView[]`                              | Public. Published and open only                    |
| `getPublicChallenge`   | `GET /challenges/:id`                     | path: `id`                              | `ChallengeView`                                | 404 for pending, rejected or closed                |
| `listMyChallenges`     | `GET /company/challenges`                 | (none)                                  | `ChallengeView[]`                              | Company: own, any status · Admin: all              |
| `createChallenge`      | `POST /challenges`                        | body: `input`                           | `ChallengeView`                                | Verified companies only · starts pending_review    |
| `reviewChallenge`      | `POST /challenges/:id/review`             | path: `id`; body: `{ approve, reason }` | `ChallengeView`                                | Admin only                                         |
| `closeChallenge`       | `POST /challenges/:id/close`              | path: `id`                              | `ChallengeView`                                |                                                    |
| `submitProposal`       | `POST /challenges/:challengeId/proposals` | path: `challengeId`; body: `input`      | `Proposal`                                     | Team leader only · 409 when closed or already sent |
| `listProposals`        | `GET /challenges/:challengeId/proposals`  | path: `challengeId`                     | `Proposal[]`                                   | Owner company or admin                             |
| `listMyProposals`      | `GET /student/proposals`                  | (none)                                  | `Array<Proposal & { challengeTitle: string }>` |                                                    |

### Events, job fairs and QR (`api/events.ts`)

| Function            | Endpoint                                              | Request                                          | Response     | Rules / errors                                                              |
| ------------------- | ----------------------------------------------------- | ------------------------------------------------ | ------------ | --------------------------------------------------------------------------- |
| `listEvents`        | `GET /events`                                         | (none)                                           | `AppEvent[]` | Companies only see events open to companies                                 |
| `getEvent`          | `GET /events/:id`                                     | path: `id`                                       | `AppEvent`   |                                                                             |
| `createEvent`       | `POST /events`                                        | body: `input`                                    | `AppEvent`   | Admin only                                                                  |
| `updateEvent`       | `PATCH /events/:id`                                   | path: `id`; body: `patch`                        | `AppEvent`   | Admin only                                                                  |
| `addProjectToEvent` | `POST /events/:eventId/projects`                      | path: `eventId`; body: `{ projectId }`           | `AppEvent`   | Admin only · generates the QR token                                         |
| `markAttendance`    | `PUT /events/:eventId/projects/:projectId/attendance` | path: `eventId, projectId`; body: `{ attended }` | `AppEvent`   | Supervisor of that project                                                  |
| `reserveSlot`       | `POST /events/:eventId/slots/:slotId/reservation`     | path: `eventId, slotId`                          | `AppEvent`   | Verified companies · 409 CONFLICT when taken                                |
| `releaseSlot`       | `DELETE /events/:eventId/slots/:slotId/reservation`   | path: `eventId, slotId`                          | `AppEvent`   |                                                                             |
| `getQrPreview`      | `GET /qr/:token`                                      | path: `token`                                    | `QrPreview`  | Companies. Limited info only: never code, report or student contact details |

### Notifications (`api/notifications.ts`)

| Function                   | Endpoint                          | Request                      | Response              | Rules / errors |
| -------------------------- | --------------------------------- | ---------------------------- | --------------------- | -------------- |
| `listNotifications`        | `GET /notifications`              | (none)                       | `Notification[]`      |                |
| `getUnreadCount`           | `GET /notifications/unread-count` | (none)                       | `number`              |                |
| `markNotificationRead`     | `PATCH /notifications/:id`        | path: `id`; body: `{ read }` | `Notification`        |                |
| `markAllNotificationsRead` | `POST /notifications/read-all`    | (none)                       | `{ updated: number }` |                |

### Profile and preferences (`api/users.ts`)

| Function            | Endpoint                | Request       | Response      | Rules / errors |
| ------------------- | ----------------------- | ------------- | ------------- | -------------- |
| `getProfile`        | `GET /me/profile`       | (none)        | `Profile`     |                |
| `updateProfile`     | `PATCH /me/profile`     | body: `patch` | `Profile`     |                |
| `getPreferences`    | `GET /me/preferences`   | (none)        | `Preferences` |                |
| `updatePreferences` | `PATCH /me/preferences` | body: `patch` | `Preferences` |                |

### Admin (`api/admin.ts`)

| Function               | Endpoint                             | Request                                                    | Response            | Rules / errors           |
| ---------------------- | ------------------------------------ | ---------------------------------------------------------- | ------------------- | ------------------------ |
| `listUsers`            | `GET /admin/users`                   | query: `q: { role?: string; status?: string; q?: string }` | `UserRow[]`         |                          |
| `setUserStatus`        | `PATCH /admin/users/:id/status`      | path: `id`; body: `{ status }`                             | `UserRow`           | Cannot suspend yourself  |
| `inviteDoctor`         | `POST /admin/doctors`                | body: `input`                                              | `UserRow`           | College email only       |
| `listCompanies`        | `GET /admin/companies`               | query: `status?: T.CompanyStatus`                          | `CompanyRow[]`      |                          |
| `decideCompany`        | `POST /admin/companies/:id/decision` | path: `id`; body: `{ verify, reason }`                     | `CompanyRow`        | Rejecting needs a reason |
| `listAllProjects`      | `GET /admin/projects`                | (none)                                                     | `AdminProjectRow[]` |                          |
| `adminWithdrawProject` | `POST /admin/projects/:id/withdraw`  | path: `id`                                                 | `Project`           |                          |
| `listAudit`            | `GET /admin/audit`                   | (none)                                                     | `AuditEntry[]`      |                          |
| `getStats`             | `GET /stats`                         | (none)                                                     | `StatsSummary`      | Admin and doctor         |

Request bodies named `input`, `patch` or `draft` are defined in section 3. Response types are defined in section 4.

## 3. Request bodies

```ts
// POST /auth/register
interface RegisterInput {
  role: 'student' | 'company';
  name: string;
  email: string;                 // students: must end with @fci.kfs.edu.eg
  department?: Department;       // students
  companyName?: string;          // companies (starts "unverified")
  workEmail?: string;
  registrationNumber?: string;
  website?: string;
}

// POST /projects  (caller becomes leader; creates a pending supervision request)
interface CreateProjectInput {
  name: string; field: Field; supervisorId: ID; description?: string; department?: Department;
}

// PUT /projects/:projectId/wizard-draft (autosave, any subset)
type WizardDraftInput = Partial<Omit<WizardDraft, 'projectId' | 'savedAt'>>;

// POST /projects/:projectId/publish-request  (consent must be true)
interface WizardInput {
  problem: string; solution: string; results: ResultMetric[]; technologies: string[];
  field: Field; readiness: Readiness; evidence: EvidenceLink[]; privacy: PrivacyLevel; consent: boolean;
}

// POST /projects/:projectId/final-submission
interface FinalSubmissionInput { summary?: string; confirmOpenTasks?: boolean }

// POST /teams/:teamId/tasks
interface TaskInput {
  phase: Phase; title: string; description?: string; startDate?: string; dueDate: string; assigneeId?: ID | null;
}
// PATCH /tasks/:taskId  (status "done" requires completionNote)
interface TaskPatch {
  title?: string; description?: string; phase?: Phase; dueDate?: string;
  assigneeId?: ID | null; status?: TaskStatus; completionNote?: string;
}

// POST /teams/:teamId/weekly-reports  (>= 1 completed item and a non-empty "next")
interface WeeklyReportInput { weekOf?: string; completed: string[]; next: string; blockers: string }

// POST /teams/:teamId/questions
interface QuestionInput { title: string; body: string }

// PUT /teams/:teamId/meeting
interface MeetingInput { day: number; time: string; location: string; repeatWeekly: boolean; reminder: 'scheduled' | 'not_set' }

// POST /projects/:projectId/defense  (notes required)
interface DefenseInput { result: 'passed' | 'passed_with_notes' | 'failed'; notes: string; date?: string }

// POST /challenges
interface ChallengeInput { title: string; description: string; deadline: string }
// POST /challenges/:challengeId/proposals
interface ProposalInput { text: string; projectId?: ID }

// PUT /company/verification
interface VerificationInput {
  name: string; workEmail: string; registrationNumber: string; website: string; jobFairs: string[];
}

// POST /events
interface EventInput {
  type: 'defense' | 'job_fair'; title: string; date: string; location: string;
  openToCompanies: boolean; slotTimes?: string[];
}
// PATCH /events/:id
type EventPatch = Partial<Pick<AppEvent, 'title' | 'date' | 'location' | 'openToCompanies' | 'active'>>;

// POST /admin/doctors
interface DoctorInvite { name: string; email: string; department: Department }   // college e-mail only

// PATCH /me/profile
interface ProfilePatch { name?: string; department?: Department }
// PATCH /me/preferences
type PreferencesPatch = Partial<Preferences>;

// GET /admin/users?role=&status=&q=
interface UserQuery { role?: string; status?: string; q?: string }
```

Decision bodies used with `POST .../decision`, `.../review`, `.../student-response`:
`{ accept: boolean; reason?: string }`, `{ approve: boolean; reason?: string }`, `{ verify: boolean; reason?: string }`, `{ decision: 'approved' | 'rejected'; reason?: string }`. A rejection or decline **requires `reason`** (project review rejection: at least 10 characters).

## 4. Response types

```ts
export type ID = string;
/** ISO-8601 date-time string. */
export type ISODate = string;

// ---------- Accounts ----------
export interface User {
  id: ID;
  name: string;
  email: string;
  role: Role;
  status: 'active' | 'invited' | 'suspended';
  createdAt: ISODate;
}
export interface Student extends User {
  role: 'student';
  department: Department;
}
export interface Doctor extends User {
  role: 'doctor';
  department: Department;
}
export interface CompanyUser extends User {
  role: 'company';
  companyId: ID;
}
export interface Company {
  id: ID;
  name: string;
  domain: string;
  workEmail: string;
  registrationNumber: string;
  website: string;
  status: CompanyStatus;
  /** Job fairs the company says it attended (checked by the admin). */
  jobFairs: string[];
  about: string;
  verifiedAt?: ISODate;
}
export interface Preferences {
  textSize: 'normal' | 'large';
  highContrast: boolean;
  notifyEmail: boolean;
  notifyDigest: boolean;
  notifyDefense: boolean;
}
export interface SessionUser {
  id: ID;
  name: string;
  email: string;
  role: Exclude<Role, 'visitor'>;
  companyId?: ID;
  companyStatus?: CompanyStatus;
}

// ---------- Projects ----------
export interface ResultMetric {
  label: string;
  value: string;
}
export interface EvidenceLink {
  id: ID;
  kind: 'github' | 'report' | 'slides';
  label: string;
  url: string;
  /** The student allows this link to be shown publicly. */
  allowed: boolean;
}
export interface ReviewRecord {
  decision: ReviewDecision;
  reason?: string;
  decidedAt?: ISODate;
  decidedById?: ID;
  consentGiven: boolean;
  consentAt?: ISODate;
}
export interface Project {
  id: ID;
  name: string;
  field: Field;
  readiness: Readiness;
  status: ProjectStatus;
  privacy: PrivacyLevel;
  department: Department;
  description?: string;
  problem: string;
  solution: string;
  results: ResultMetric[];
  technologies: string[];
  supervisorId: ID;
  teamId: ID;
  evidence: EvidenceLink[];
  academicYear: string;
  createdAt: ISODate;
  finalSubmittedAt?: ISODate;
  defendedAt?: ISODate;
  publishedAt?: ISODate;
  review?: ReviewRecord;
}
/** What visitors and companies are allowed to see. Never contains student contact details. */
export interface PublicTeamMember {
  name: string;
  isLeader: boolean;
}
export interface PublicProject extends Omit<Project, 'evidence' | 'review' | 'teamId'> {
  evidence: EvidenceLink[]; // only `allowed` links
  supervisorName: string;
  team: PublicTeamMember[];
  verifiedBySupervisor: boolean;
}
export interface WizardDraft {
  projectId: ID;
  step: 1 | 2 | 3 | 4;
  savedAt: ISODate;
  problem: string;
  solution: string;
  results: ResultMetric[];
  technologies: string[];
  field: Field;
  readiness: Readiness;
  evidence: EvidenceLink[];
  privacy: PrivacyLevel | null;
  consent: boolean;
}

// ---------- Teams ----------
export interface JoinCode {
  code: string;
  expiresAt: ISODate;
  disabled: boolean;
  maxSize: number;
}
export interface Membership {
  id: ID;
  teamId: ID;
  studentId: ID;
  state: MembershipState;
  isLeader: boolean;
  joinedAt: ISODate;
}
export interface Team {
  id: ID;
  name: string;
  projectId: ID;
  joinCode: JoinCode;
  startDate: ISODate;
  endDate: ISODate;
}
export interface TeamMemberView extends Membership {
  name: string;
  email: string; // visible to the team and doctor only
}
export interface TeamDetail extends Team {
  members: TeamMemberView[];
  projectName: string;
  supervisorId: ID;
  supervisorName: string;
}

// ---------- Workspace ----------
export interface Task {
  id: ID;
  teamId: ID;
  phase: Phase;
  title: string;
  description: string;
  startDate: ISODate;
  dueDate: ISODate;
  status: TaskStatus;
  isLate: boolean;
  assigneeId: ID | null;
  completionNote?: string;
  completedAt?: ISODate;
}
export interface WeeklyReport {
  id: ID;
  teamId: ID;
  authorId: ID;
  weekOf: ISODate;
  completed: string[];
  next: string;
  blockers: string;
  sentAt: ISODate;
  readByDoctor: boolean;
}
export interface Meeting {
  id: ID;
  teamId: ID;
  doctorId: ID;
  /** 0 = Sunday … 6 = Saturday */
  day: number;
  time: string; // "11:00"
  location: string;
  repeatWeekly: boolean;
  reminder: 'scheduled' | 'not_set';
}
export interface DefenseResult {
  id: ID;
  projectId: ID;
  date: ISODate;
  result: 'passed' | 'passed_with_notes' | 'failed';
  notes: string;
  recordedById: ID;
}
export interface ChatMessage {
  id: ID;
  teamId: ID;
  authorId: ID;
  authorName: string;
  body: string;
  sentAt: ISODate;
}
export interface Answer {
  id: ID;
  authorId: ID;
  authorName: string;
  body: string;
  at: ISODate;
}
export interface Question {
  id: ID;
  teamId: ID;
  authorId: ID;
  authorName: string;
  title: string;
  body: string;
  status: 'open' | 'answered';
  createdAt: ISODate;
  answers: Answer[];
}
export interface ParticipationRow {
  studentId: ID;
  name: string;
  percent: number;
  tasksDone: number;
  explainedSubmissions: number;
  messages: number;
}
export interface SupervisionRequest {
  id: ID;
  projectId: ID;
  teamId: ID;
  doctorId: ID;
  status: SupervisionRequestStatus;
  createdAt: ISODate;
}

// ---------- Companies, challenges, events ----------
export interface ContactRequest {
  id: ID;
  companyId: ID;
  projectId: ID;
  message: string;
  status: ContactRequestStatus;
  createdAt: ISODate;
  studentRespondedAt?: ISODate;
  decidedAt?: ISODate;
}
export interface Challenge {
  id: ID;
  companyId: ID;
  title: string;
  description: string;
  deadline: ISODate;
  status: ChallengeStatus;
  createdAt: ISODate;
}
export interface Proposal {
  id: ID;
  challengeId: ID;
  teamId: ID;
  studentId: ID;
  teamName: string;
  text: string;
  projectId?: ID;
  createdAt: ISODate;
}
export interface JobFairSlot {
  id: ID;
  time: string;
  companyId: ID | null;
}
export interface EventProject {
  projectId: ID;
  qrToken: string;
  attended: boolean;
}
export interface AppEvent {
  id: ID;
  type: EventType;
  title: string;
  date: ISODate;
  location: string;
  openToCompanies: boolean;
  active: boolean;
  slots: JobFairSlot[];
  projects: EventProject[];
}
export interface QrPreview {
  token: string;
  eventTitle: string;
  sessionActive: boolean;
  /** Limited info only: no code, no report, no contact details. */
  projectId: ID;
  title: string;
  problem: string;
  teamName: string;
  doctorName: string;
}

// ---------- Platform ----------
export interface Notification {
  id: ID;
  userId: ID;
  type: 'project' | 'team' | 'request' | 'report' | 'review' | 'event' | 'system';
  title: string;
  body: string;
  link: string;
  read: boolean;
  createdAt: ISODate;
}
export interface AuditEntry {
  id: ID;
  actorId: ID;
  actorName: string;
  action: string;
  target: string;
  at: ISODate;
}
export interface StatsSummary {
  projectsByDepartment: Array<{ department: Department; count: number }>;
  topTechnologies: Array<{ name: string; count: number }>;
  projectsByStatus: Record<ProjectStatus, number>;
  eventResults: Array<{ event: string; attended: number; interested: number }>;
  counts: {
    users: number;
    pendingCompanies: number;
    pendingContactRequests: number;
    pendingChallenges: number;
    pendingProjects: number;
  };
}

// Extra view types
interface Profile {
  id: ID; name: string; email: string; role: SessionUser['role'];
  department?: Department; companyName?: string;
}
type ChallengeView = Challenge & {
  companyName: string; companyVerified: boolean; proposalCount: number;
};

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ProjectQuery {
  q?: string;
  field?: Field;
  readiness?: Readiness;
  page?: number;
  pageSize?: number;
}

export interface ContactRequestView extends ContactRequest {
  projectName: string;
  companyName: string;
  companyVerified: boolean;
  teamName: string;
}

export interface TeamSummary {
  teamId: ID;
  teamName: string;
  projectId: ID;
  projectName: string;
  projectStatus: ProjectStatus;
  supervisorId: ID;
  supervisorName: string;
  memberCount: number;
  progress: number;
  health: ProgressHealth;
  overdue: number;
  currentPhase: Phase;
  lastReportAt: string | null;
  unreadReports: number;
}

/** What a student sees about "my project". `team` is null when the student has none. */
export interface Workspace {
  membership: 'none' | 'pending' | 'active';
  isLeader: boolean;
  team: TeamDetail | null;
  project: Project | null;
  pendingTeamName?: string;
}

export interface ReviewItem {
  projectId: ID;
  projectName: string;
  teamName: string;
  field: Field;
  department: Department;
  status: ProjectStatus;
  submittedAt?: string;
  reviewDecision: 'pending' | 'approved' | 'rejected';
  reason?: string;
}

export interface AdminProjectRow {
  id: ID;
  name: string;
  teamName: string;
  supervisorName: string;
  department: Department;
  status: ProjectStatus;
  privacy: Project['privacy'];
  field: Field;
}

export interface CompanyRow extends Company {
  contactName: string;
}

export interface UserRow extends User {
  department?: Department;
  companyName?: string;
}

export interface TaskInput {
  phase: Phase;
  title: string;
  description?: string;
  startDate?: string;
  dueDate: string;
  assigneeId?: ID | null;
}

export interface MeetingInput {
  day: number;
  time: string;
  location: string;
  repeatWeekly: boolean;
  reminder: Meeting['reminder'];
}

export interface AuthResult {
  user: SessionUser;
}
```

## 5. Seed data and demo behaviour (mock only, not part of the contract)

- OTP in mock mode is always `123456`; the real backend must send a random 6-digit code that expires (the frontend shows the expiry and a 30 s resend cooldown from `expiresInSeconds` / `resendAfterSeconds`).
- `?fail=1` on the page URL makes the mock fail randomly; it has no backend equivalent.
- Demo-accounts helper on the login page is shown only in mock mode.

## 6. Open points to agree with the frontend before Task 7.3

1. **Token refresh.** The frontend sends one bearer token, no refresh flow yet. Decide: long-lived token, or refresh endpoint (`POST /auth/refresh`). Task 7.2 will add the 401 redirect-to-login.
2. **Pagination of admin lists** (section 1.2).
3. **`GET /meetings` and `GET /contact-requests`** return different data depending on the caller's role (documented per endpoint). Keep one URL per resource; do not split by role.
4. **`getStats` (`GET /stats`)** is allowed for admin and doctor; the doctor should receive the same shape (frontend does not filter).
5. **Notifications** are plain polling (`GET /notifications/unread-count`); no websocket is planned.
6. **Uploads.** There are no file uploads in the current frontend: evidence is URLs (`EvidenceLink.url`). If real uploads are wanted, that is a new endpoint family.
7. **`GET /projects/:id/record` is looser in the mock than in this contract.** Contract: team members, the supervising doctor and admin only (it returns `Project` with non-public evidence links and the review record). The mock reuses the public visibility rule, so any viewer who can see a published project could fetch the full record. The backend must implement the stricter contract; the frontend will be fixed in the mock so tests catch the difference.
8. **Names on views** such as `teamName`, `projectName`, `companyName` are denormalised by the server so the UI never needs a second request.
