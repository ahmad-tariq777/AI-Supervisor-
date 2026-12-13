# AI Project Supervisor

An AI-powered platform that guides student teams from project idea discovery, through planning and execution, to progress monitoring and certification.

## Project status

Sprints 0 to 5 are complete. Sprint 5 delivered the administration consoles: the Super Admin can manage users, Sub Admins, the audit trail and platform oversight, and the Sub Admin can manage AI settings, platform settings and view system status. Sprint 6 (Idea discovery: conversation) is complete: a student with no idea answers the AI's questions in a chat, reviews and confirms the collected profile, and a student with an idea submits it directly. Sprint 7 (research and ranking) is next.

| Sprint | Goal | Tasks | Hours | Status |
| --- | --- | --- | --- | --- |
| 0 | Everyone can run the backend, AI service, frontend and Ollama on their own machine | 12 | 23 | Done |
| 1 | A student can register, log in and stay logged in | 15 | 36 | Done |
| 2 | Users have profiles and can create and open projects with correct access | 14 | 40 | Done |
| 3 | In-app notifications work and sensitive actions are logged | 9 | 22 | Done |
| 4 | The backend can start an AI job, the Python service runs it on Ollama, and the result comes back validated | 15 | 36 | Done |
| 5 | Super Admin and Sub Admin can manage users, AI settings and view system status | 13 | 39 | Done |
| 6 | A student with no idea answers AI questions; a student with an idea submits it directly | 10 | 31 | Done |

Done so far: 88 of 214 tasks (227 of 620 estimated hours). Per-task status is in [docs/backlog.csv](docs/backlog.csv).

The platform is three applications in one repository:

| Folder | What it is | Stack | Default port |
| --- | --- | --- | --- |
| `backend/` | REST API (modular monolith) | Node.js, Express, MongoDB, Mongoose | 5000 |
| `ai-service/` | Internal AI service | Python, FastAPI, Ollama (Llama 3.2 3B) | 8000 |
| `frontend/` | Single-page app | React, Vite | 5173 |

Ollama runs on port 11434 and MongoDB on 27017.

## Prerequisites

- Node.js 22 or newer
- Python 3.11 or newer
- MongoDB Community Server running locally (or a MongoDB Atlas connection string)
- Ollama

## Start-up order

1. MongoDB
2. Ollama (with the model pulled)
3. AI service
4. Backend
5. Frontend

## Backend

```bash
cd backend
cp .env.example .env
npm install
npm run dev
```

Open the API health endpoints:

- http://localhost:5000/api/v1/health/live
- http://localhost:5000/api/v1/health/ready (reports the database connection)

Edit `.env` before the first run. `JWT_SECRET` and `JWT_REFRESH_SECRET` must be different, and `AI_SERVICE_KEY` must match the value used by the AI service.

Run the tests:

```bash
npm test
```

### Authentication (Sprint 1)

Endpoints under `/api/v1/auth`: `POST /register`, `POST /login`, `POST /refresh`, `POST /logout`.

- Registration always creates a Student account.
- Login returns a short-lived access token and a longer-lived refresh token. Lifetimes come from `ACCESS_TOKEN_TTL_MINUTES` and `REFRESH_TOKEN_TTL_DAYS`.
- Each refresh rotates the refresh token. Reusing an old refresh token ends all sessions of that account.
- Deactivated accounts cannot log in, refresh, or use an existing access token.

Create the first Super Admin once per installation. Set `SUPER_ADMIN_NAME`, `SUPER_ADMIN_EMAIL` and `SUPER_ADMIN_PASSWORD` in `.env`, then run:

```bash
npm run seed:super-admin
```

The script does nothing if a Super Admin already exists. Remove the password from `.env` afterwards.

### Roles, profile and projects (Sprint 2)

All endpoints below need `Authorization: Bearer <accessToken>`.

| Endpoint | Roles | Purpose |
| --- | --- | --- |
| `GET /api/v1/users/me` | all human roles | View own profile |
| `PATCH /api/v1/users/me` | all human roles | Update `fullName`; students can also update `profile.skills` |
| `POST /api/v1/users/me/password` | all human roles | Change password with `currentPassword` and `newPassword`; returns 204 and ends all refresh sessions |
| `POST /api/v1/projects` | student | Create a project with `title`, `mode` (`individual` or `team`), optional `description` and `deadline` |
| `GET /api/v1/projects` | all human roles | List the projects the caller can access. Query: `page`, `limit` (max 100), `stage`, `mode` |
| `GET /api/v1/projects/:id` | all human roles | Open one project with the caller's access and the supervisor's name |

- `authorizeRole(...roles)` in `src/middleware/authorizeRole.js` guards a route by account role. It never treats the Super Admin as a wildcard.
- Skills are trimmed, de-duplicated without regard to case, and limited to 50 skills of 50 characters each.
- Project access: a student sees projects they created or belong to through a team, a supervisor sees projects assigned to them, and Sub Admins and Super Admins can inspect every project.
- `projectContext()` in `src/middleware/projectContext.js` loads the project, resolves the project-level role (Team Leader, Team Member, assigned supervisor, inspector) and sets `req.project` and `req.projectAccess`. Users outside a project get 404, so a project's existence is not revealed. Later routes can restrict by project role, for example `projectContext({ projectRoles: ['team_leader'], allowSupervisor: false })`.
- `src/modules/teams/team.model.js` holds the team record used to resolve project roles. Team routes and invitations arrive in Sprint 9.
- A new project starts in the Idea Discovery stage. The creator comes from the session, and `stage`, `methodology` and `supervisorId` cannot be set by the client.

Frontend pages added in Sprint 2: Profile (`/profile`, with the skills editor for students and password change), My projects (`/projects`), New project (`/projects/new`), Project overview (`/projects/:projectId`) and the Student dashboard (`/student`). The sidebar shows only the links the signed-in role may use. Changing the password signs the user out of every device, so the profile page sends the user back to the sign-in page afterwards.

### Notifications, audit log and request pipeline (Sprint 3)

All notification endpoints need `Authorization: Bearer <accessToken>` and are limited to the caller's own notifications.

| Endpoint | Roles | Purpose |
| --- | --- | --- |
| `GET /api/v1/notifications` | all human roles | List own notifications, newest first, with `unreadCount`. Query: `page`, `limit` (max 50), `status` (`all` or `unread`) |
| `GET /api/v1/notifications/unread-count` | all human roles | Cheap count used by the bell in the top bar |
| `PATCH /api/v1/notifications/:id/read` | all human roles | Mark one notification as read; safe to repeat |
| `PATCH /api/v1/notifications/read-all` | all human roles | Mark every unread notification as read |

- Other modules create notifications through `notificationsService.create({ userId, type, title, message, projectId, link })` in `src/modules/notifications/notifications.service.js`. `link` must be a path inside the app. Allowed types are in `src/shared/constants/notificationTypes.js`.
- To see the bell working before later sprints create real notifications: `npm run notify:test -- user@example.com "Hello"` from `backend/`.
- The audit log (`auditLogs`) is append-only: the model rejects updates and deletes. `auditLogger({ action, targetType, resolve })` in `src/middleware/auditLogger.js` records the actor, outcome, request ID and IP after the response is sent. Controllers add context with `setAuditContext(res, { actor, targetId, projectId, metadata })`. Passwords, tokens and secrets are redacted from metadata. Audited so far: register, login, password change, profile update, project creation, account activation and deactivation, role changes, AI configuration and system settings. Rejected requests that fail validation before the controller are not audited.
- Middleware order in `src/app.js`: request ID, security headers and CORS, global rate limit, body parser, routes, not-found handler, error handler. Per route: `authenticate`, `authorizeRole`, `projectContext`, `validate`, `auditLogger`, controller.
- Rate limits are in memory per server process. `RATE_LIMIT_MAX` per minute per IP applies to every route except the health checks; `RATE_LIMIT_AUTH_MAX` per 15 minutes per IP applies to register and login. `aiRateLimiter` and `verificationRateLimiter` are ready to attach to AI and verification routes in later sprints. Behind Nginx or another proxy, set `TRUST_PROXY=1` so the real client address is used.
- Errors never include stack traces, database messages or details of server-side failures. Every error response carries the `requestId` that appears in the server logs.

Frontend page added in Sprint 3: Notifications (`/notifications`) with unread filter, pagination and mark-as-read. The bell in the top bar shows the unread count, refreshes every 30 seconds while the tab is visible, and opens a panel with the latest notifications.


### AI gateway (Sprint 4)

The gateway lives in `src/modules/aiGateway/` and `src/integrations/aiServiceClient.js`. Feature modules never call the AI service directly. They call `aiGatewayService.createJob(...)`, which follows the flow in SDD Table 30.

| Endpoint | Roles | Purpose |
| --- | --- | --- |
| `GET /api/v1/ai-jobs/:id` | the requester only | Job status, queue position, attempts, a safe error, and the result with its reference once the job has succeeded. Anyone else gets 404. |

Starting a job from a module (for example the research endpoint in Sprint 7):

```js
const job = await aiGatewayService.createJob({
  taskType: AI_TASK_TYPE.RESEARCH_SYNTHESIS,
  user: req.user,
  projectId: req.project.id,
  input: { profile, keywords },
  requestId: req.id
});
res.status(202).json({ job });
```

Attach `aiRateLimiter` to the route that starts the job, not to `GET /ai-jobs/:id`, which the browser polls.

To store the validated result, register a handler once at start-up. The handler runs after validation and the interaction log write, and returns a reference such as `{ collection: 'ideas', id }`:

```js
aiGatewayService.registerTaskHandler(AI_TASK_TYPE.IDEA_GENERATION, {
  persist: async ({ projectId, requestedBy, result, sourceIds, mlVersions, promptVersion }) => { ... }
});
```

| File | Purpose |
| --- | --- |
| `integrations/aiServiceClient.js` | `call(path, envelope)` posts to the AI service with the `X-Service-Key` and request ID headers, a timeout, and only `/v1/...` paths. Temporary failures (network, timeout, 429, 5xx) throw a retryable `AiServiceError`; rejected requests and a wrong service key do not. `health({ probe })` reads `GET /health` and never throws. |
| `aiJob.model.js` | `aiJobs`: type, project, requester, status, attempts, the filtered context, result, result reference, error, timestamps. |
| `aiInteractionLog.model.js` | `aiInteractionLogs`, append-only: one row per AI call with job, project, requester, task type, prompt version, model and parameters, source IDs, ML versions, output, validation result and timings (AIS-003, FR-AUD-003). |
| `aiGateway.service.js` | Job lifecycle `queued`, `running`, `succeeded`, `failed`. Jobs wait in an in-process queue limited by `AI_JOB_MAX_CONCURRENT`. A job is claimed atomically, so it runs once. Retryable failures return the job to `queued` until `AI_JOB_MAX_ATTEMPTS`; then it fails with a safe message. A failed handler is not retried. On start-up, `recoverInterruptedJobs()` re-queues jobs that were queued or running when the server stopped. |
| `contextBuilder.js` | Re-checks project membership (never trusting the caller), keeps only the fields each task needs, adds a small project summary, strips account fields (email, role, password hash and similar), runs the secret filter, and refuses contexts over 60,000 characters. Only team members may start jobs by default. The per-task field lists are in `CONTEXT_POLICIES` and are the one place to change when a later sprint needs another field. |
| `secretFilter.js` | Removes tokens, keys, passwords, private keys, connection-string credentials and the app's own configured secrets from text and from sensitive object keys. Commit hashes and ordinary prose are left alone. |
| `resultValidator.js` | Checks the response envelope (same request ID, task and prompt version, `validated` true), rejects forbidden field names, rejects any `sourceId` or `sourceIds` that was not in the retrieved `sourceIds`, runs per-task business rules added with `registerRule(taskType, rule)`, and removes secrets from the result. |

Notes:

- The queue is in memory, so run one API instance, or accept that each instance has its own queue.
- A result that fails validation is retried like a temporary failure, up to the attempt limit.
- Every attempt, successful or not, writes an interaction log row. If that write fails the result is not stored.
- Task types, endpoints, prompt-version and size limits are in `src/shared/constants/aiTasks.js` and match `ai-service/app/core/envelope.py`; a test fails if the task lists drift apart.
- AI endpoints other than `/health` do not exist yet. Until the modules that own them are built, a job for those tasks fails with a safe error.

New variables (also in `.env.example`): `AI_SERVICE_TIMEOUT_MS` (default 300000), `AI_JOB_MAX_ATTEMPTS` (default 2), `AI_JOB_MAX_CONCURRENT` (default 1), `AI_JOB_RETRY_DELAY_MS` (default 3000).

Frontend: `useAiJob()` in `src/shared/hooks/` starts a job and polls it; `JobProgress` shows the state.

```jsx
const job = useAiJob({ onSucceeded: (result) => setIdeas(result.ideas) });

<button disabled={job.isBusy} onClick={() => job.start(() => startResearch(projectId))}>Start</button>
<JobProgress {...job} onRetry={job.retry} label="Researching" />
```

`start(starter)` calls your function, reads the job ID from `{ job: { id } }`, and polls `GET /ai-jobs/:id` every 1.5 seconds, slowing to 5 seconds. Use `track(jobId)` to resume a job after a page reload. Polling pauses while the tab is hidden, rides out short connection problems, and stops on the first final state. `usePolling()` is the generic hook underneath.

### Administration (Sprint 5, backend)

All endpoints need `Authorization: Bearer <accessToken>`. Roles are checked on the server for every request.

**User management** (Super Admin only; a Sub Admin gets 403 on all of these):

| Endpoint | Purpose |
| --- | --- |
| `GET /api/v1/users` | List users. Query: `search` (name or email), `role`, `isActive` (`true` or `false`), `page`, `limit` (max 100). Newest first. |
| `GET /api/v1/users/:id` | Open one user (no password hash or sessions). |
| `PATCH /api/v1/users/:id/status` | Body `{ "isActive": false, "reason": "..." }`. Deactivating ends the account's refresh sessions, and its access token stops working on the next request. Repeating the current state changes nothing. |
| `PATCH /api/v1/users/:id/role` | Body `{ "role": "supervisor", "reason": "..." }`. Assignable roles: `student`, `supervisor`, `sub_admin`. The change applies at the next request. |

- Giving a user `sub_admin` is recorded as a **promotion**, taking `sub_admin` away as a **demotion**, and any other change as a **role_change**.
- A Super Admin account cannot be deactivated or have its role changed, and nobody can change their own account here. `super_admin` can only be created with `npm run seed:super-admin`.
- If the account was changed by someone else between reading and saving, the request fails with 409 instead of overwriting.
- `reason` is optional (3 to 500 characters) and is stored in the audit log.

**AI configuration and system settings** (Sub Admin changes, Super Admin and Sub Admin view):

| Endpoint | Roles | Purpose |
| --- | --- | --- |
| `GET /api/v1/admin/ai-config` | SB, SA | Current Ollama address, model, model parameters, RAG settings and the on/off switch. Documented defaults are returned until the first save (`isDefault: true`). |
| `PUT /api/v1/admin/ai-config` | SB | Send any subset of the fields; the rest keep their value. |
| `GET /api/v1/admin/settings` | SB, SA | Platform settings. |
| `PUT /api/v1/admin/settings` | SB | Send any subset: `supervisorApprovalRequired` (default `false`), `notifications.emailEnabled` (default `false`). |

- AI configuration fields: `ollamaBaseUrl`, `modelName`, `isEnabled`, `parameters` (`numCtx` 512 to 8192, `temperatureStructured`, `temperatureConversation`, `keepAlive`, `maxConcurrentGenerations` 1 to 8) and `rag` (`enabled`, `embeddingModel`, `chunkSize` 200 to 2000, `chunkOverlapPercent` 0 to 50, `topK` 1 to 20, `minRelevanceScore` 0 to 1, `allowedDomains`, `deniedDomains`; at most 50 domains each, and a domain cannot be in both lists).
- When the Ollama address, the model, or the on/off switch (turned on) changes, the backend asks Ollama (`GET /api/tags`) whether it answers and the model is installed before saving (WF-26). A failure is a 400 with a field error on `ollamaBaseUrl` or `modelName` and nothing is saved. Turning AI off never needs Ollama to answer. The address must be a plain `http(s)` server address with no credentials, path or query.
- With `isEnabled: false`, `aiGatewayService.createJob()` refuses new jobs with `AI_SERVICE_UNAVAILABLE` (503) and the rest of the platform keeps working. Jobs already queued still run.
- The values are stored and validated here. The Python service still reads its own `.env` for the model and context window; applying these values inside it needs an AI-service endpoint that the design does not define yet.
- Every save writes an audit entry with `changedFields` and the `before` and `after` values of only the fields that changed. Saving identical values writes nothing.
- Modules read the approval switch with `adminService.isSupervisorApprovalRequired()` (used by Sprint 16).

**Status, statistics and logs** (SB, SA):

| Endpoint | Purpose |
| --- | --- |
| `GET /api/v1/admin/health` | Backend (uptime, memory), database and AI service. Overall `status` is `down` when the database is down, `degraded` when the AI service is enabled but not healthy, otherwise `ok`. The AI service being down never takes the platform down (ARC-012). Always answers 200 so the monitoring page can draw it. |
| `GET /api/v1/admin/ai-status` | AI service and Ollama state, configuration summary, queued and running jobs, usage in a window (`windowHours`, default 24, max 720: totals, failure rate, average and 95th percentile duration, per task type) and the 10 most recent errors. `?probe=true` also runs a short test generation. |
| `GET /api/v1/admin/stats` | Users (total, active, students, by role, new), projects (active, completed, completion rate, by stage and mode), teams, AI jobs by status and AI interactions. Query: `windowDays` (default 30, max 365). Tasks and certificates join the statistics when their modules exist. |
| `GET /api/v1/admin/logs` | AI interaction log (FR-AUD-003): model, parameters, prompt version, source IDs, ML versions, validation result and timings. Filters: `taskType`, `outcome`, `projectId`, `jobId`, `from`, `to`, `page`, `limit`. The model output is never returned, because it holds project content. |

Statistics and the AI usage figures use up to the 2,000 most recent interactions in the window for timing and per-task counts (`sampleSize` and `sampleTruncated` say when it was capped); counts and failure rates are exact.

**Oversight and audit** (read-only):

| Endpoint | Roles | Purpose |
| --- | --- | --- |
| `GET /api/v1/admin/audit` | SA | Audit trail with the actor's name. Filters: `actorId`, `actorRole` (use `sub_admin` to review Sub Admin actions), `action`, `outcome`, `targetType`, `targetId`, `projectId`, `from`, `to`, `page`, `limit` (max 100, default 50). |
| `GET /api/v1/admin/role-changes` | SA | Promotion, demotion and role-change history: actor, target, previous and new role, reason, time. Filters: `category`, `targetId`, `actorId`, `from`, `to`. Only successful changes are listed. |
| `GET /api/v1/admin/oversight/projects` | SB, SA | All projects with creator, supervisor and team size. Filters: `stage`, `mode`, `search` (title). |
| `GET /api/v1/admin/oversight/projects/:id` | SB, SA | One project with its team leader and members. |
| `GET /api/v1/admin/oversight/teams` | SB, SA | All teams with their project, leader and members. |

- The oversight routes are a proposal under `/admin`: the design lists the screens but no endpoints for them (module 0 notes, point 4). They give the Sub Admin the project and team views of FR-ADM-008 and FR-ADM-009 and the Super Admin the read-only inspection of FR-ADM-006. Tasks, evidence, verification reports and certificates are added when those modules exist. Actions that change project or team records are not part of Sprint 5.
- Oversight responses carry names and IDs only, never email addresses.

| File | Purpose |
| --- | --- |
| `modules/admin/aiConfiguration.model.js`, `systemSettings.model.js` | `aiConfigurations` and `systemSettings`: one document each, found by `key: "default"`. |
| `modules/admin/admin.service.js` | AI configuration, settings, audit and role-change reading, AI logs and oversight. |
| `modules/admin/health.service.js` | Backend, database and AI-service checks, and the Ollama connection check. |
| `modules/admin/stats.service.js` | Usage and completion statistics. |
| `modules/admin/admin.validators.js` | Request schemas. Unknown fields and operator-style keys are rejected. |
| `shared/utils/pagination.js` | `paginationFields()` for list queries and `escapeRegex()` for searches. |

### Administration (Sprint 5, frontend)

Pages live in `src/features/platform/admin/pages/` and call the endpoints above through `admin/api/adminApi.js`. The sidebar and the route guards show each role only its own pages.

| Page | Route | Roles | What it does |
| --- | --- | --- | --- |
| Users | `/admin/users` | SA | Search by name or email, filter by role and status, activate or deactivate, change a role. Each action asks for an optional reason and a confirmation. The Super Admin account and your own account are protected. |
| Sub Admins | `/admin/sub-admins` | SA | List Sub Admins, demote one to Student or Supervisor, promote a registered user, and see what a Sub Admin can and cannot do. Links open a user's audit activity and role history. |
| Role changes | `/admin/role-changes` | SA | Promotion, demotion and role-change records, filtered by type and date. |
| Audit log | `/admin/audit` | SA | Audit trail filtered by action, actor role, outcome and date. `?actorId=` shows one account's activity. Each row opens the recorded details. |
| Oversight | `/admin/oversight` | SA | Read-only projects and teams, with a project detail panel. |
| All projects | `/admin/projects` | SB | The same project list and detail panel for the Sub Admin. |
| AI configuration | `/admin/ai-config` | SB edits, SA views | Ollama address, model, parameters and RAG settings. Only changed fields are sent, and server checks show next to the field. |
| AI service status | `/admin/ai-status` | SB, SA | Service and Ollama state, queue, usage for a chosen period, recent errors. "Run test generation" sends `probe=true`. |
| System settings | `/admin/settings` | SB edits, SA views | Supervisor approval and email notification switches. |
| Logs and health | `/admin/logs-health` | SB, SA | Backend, database and AI service health, and the filterable AI interaction log. |
| Statistics | `/admin/statistics` | SB, SA | User, project and AI usage figures with distributions. |

Dashboards: the Supervisor dashboard (`/supervisor`) shows assigned projects and how many are in execution or waiting for completion review. The Sub Admin dashboard (`/sub-admin`) shows platform health, usage figures and links to the operations pages. The Super Admin dashboard (`/super-admin`) shows people and project figures, recent role changes, recent activity and links to the consoles.

Shared pieces added: `ConfirmDialog` and `Pagination` in `src/shared/components/common/`, `useDebouncedValue()` in `src/shared/hooks/`, and number formatters in `src/shared/utils/format.js`. The Team administration page (`TeamAdminPage`) is not part of Sprint 5; the Oversight page already lists all teams read-only.

### Idea discovery: conversation (Sprint 6, S6-01 to S6-10)

Routes under `/api/v1/projects/:id/discovery`. They are for the project's Team Leader (the creator of an individual project); other roles and other students get 403 or 404.

| Endpoint | Purpose |
| --- | --- |
| `POST /start` with `{ "path": "ai_discovery" \| "existing_idea" }` | The start choice (WF-03). Creates the discovery record. For `ai_discovery` the conversation opens with a fixed greeting and the first question, so it works even when the AI is down. Choosing the same path again changes nothing. The path can be switched until an idea is selected. 201 when created, 200 otherwise. |
| `GET /profile` | The record: collected profile, skipped fields, `missingFields`, `missingRequired`, `readyForResearch`, `complete`, the stored conversation and `activeJobId`. 404 until a path is chosen. This endpoint is a proposed addition (module 1 notes, point 1). |
| `POST /messages` with `{ "content": "..." }` | One student answer. It is stored, an AI job is started and the answer is 202 with `{ job, discovery }`. Poll `GET /ai-jobs/:id`; when the job succeeds, read `GET /profile` for the updated profile and the next question. Limited by the AI rate limiter. |

How a turn works:

1. The service checks the project is in Idea Discovery, the path is `ai_discovery`, the conversation is not full (80 messages) and no earlier answer is still being processed (409 otherwise).
2. The answer is cleaned by the secret filter, stored, and a `discovery_chat` job is queued with only the last 10 messages, the missing fields and the profile. If the job cannot be created (for example AI is turned off) the answer is not kept and the error is returned.
3. When the AI result arrives, the profile is merged and the rule check runs again. A result that belongs to an older turn is ignored.

Rule check (`profileRules.js`, S6-05): the required fields are domain, target users, skills and budget; interests, region, resources and constraints are optional and can be skipped. Placeholder values such as `unknown`, `n/a` or `null` do not count as answers. `missingFields` lists required fields first, then optional ones. The AI phrases the next question, but the code decides whether it is acceptable: if the AI asks about a field that is already filled, returns an empty message, or wraps up too early, the stored question comes from `FIELD_QUESTIONS` instead. Profile values are merged, never dropped: scalar fields take the newest non-empty value, lists are combined without duplicates.

Profile review (S6-08, FR-DIS-004) and idea submission (S6-06, FR-DIS-005) add three more endpoints, also for the Team Leader only:

| Endpoint | Purpose |
| --- | --- |
| `PUT /discovery/profile` with all eight profile fields and optional `confirm` | Replaces the profile with what the student edited (unlike chat answers, values can be removed). Text is cleaned the same way and secrets are redacted. Optional fields left empty are stored as skipped, so the AI does not ask about them again. With `confirm: true` the four required fields must be filled (400 with the field names otherwise) and `confirmedAt` is set. Changing a confirmed profile, by hand or through a later AI answer, clears the confirmation (FR-DIS-020). 409 on the existing-idea path, outside Idea Discovery, or while the AI is still answering. |
| `POST /ideas` with `title`, `problemStatement`, `targetUsers`, `proposedSolution` | Saves the student's own idea (WF-05). It is stored in `ideas` with `source: student`, marked `isSelected`, and its id is written to `projects.selectedIdeaId`, which is how Module 2 receives it. A project has one student idea: submitting again updates it (200) instead of adding another (201 on first save). Any other selected idea is deselected. No questionnaire or earlier path choice is needed, and it works when the AI is off (UC-02 A3). The project stays in Idea Discovery; moving to the next stage belongs to Sprint 8. 409 outside Idea Discovery. Audited as `ideas.submit`. |
| `GET /ideas` | The ideas of the project (oldest first) and `selectedIdeaId`. Ranking and AI ideas extend this in Sprint 7 (S7-09). |

`idea.model.js` already holds all twelve idea fields of FR-DIS-016, `rank`, the six score slots and `references`, so Sprint 7 only fills them. A submitted idea uses the first four fields and leaves the rest empty.

Frontend (`src/features/idea-discovery/`), student Team Leader only:

| Route | Page |
| --- | --- |
| `/projects/:projectId/discovery` | Start choice: find an idea with AI, or continue with an existing idea. Linked from the project overview. |
| `/projects/:projectId/discovery/chat` | Discovery chat (S6-07). Sends an answer, shows the AI job progress with `useAiJob`, then reloads the conversation. A page reload during a turn resumes polling. A side panel shows which required items are collected. If the AI is unavailable the page offers direct idea submission. |
| `/projects/:projectId/discovery/profile` | Profile review and edit (S6-08) with save and confirm. |
| `/projects/:projectId/discovery/idea` | Existing idea form (S6-09): title, problem, target users, proposed solution. Pre-filled when an idea was submitted before. |

Pages become read-only once the project leaves the Idea Discovery stage.

Tests: `tests/idea-discovery/` (`profileRules.test.js`, `discovery.test.js`, `discovery.http.test.js`, `ideaRules.test.js`, `ideas.test.js`, `profileReview.test.js`, `discoveryFlow.http.test.js`). The last file runs both paths end to end over HTTP: answer, review and confirm, and direct idea submission, including access control, validation, audit and the AI-off fallback.

## AI service

```bash
cd ai-service
python -m venv .venv
```

Activate the virtual environment:

```bash
source .venv/bin/activate
```

On Windows PowerShell:

```powershell
.venv\Scripts\Activate.ps1
```

Then install and run:

```bash
pip install -r requirements.txt
cp .env.example .env
uvicorn app.main:app --reload --port 8000
```

Check http://localhost:8000/health. It returns `ok` only when Ollama is reachable and the configured model is installed, and lists the installed models. Add `?probe=true` to also run a short test generation; a busy model is reported as `busy` and is not treated as a failure.

### AI service core (Sprint 4)

| File | Purpose |
| --- | --- |
| `app/core/security.py` | `require_service_key` dependency: checks the `X-Service-Key` header in constant time and answers 401 `SERVICE_KEY_INVALID`. Attach it to every router except `/health`. |
| `app/core/ollama_client.py` | The only caller of Ollama. `generate()` sets the context window on every request (default `OLLAMA_NUM_CTX`, allowed 512 to 8192), a low temperature (0.2 structured, 0.6 conversation), an optional `system` prompt, and JSON output (`"json"` or a JSON schema). It returns a `GenerationResult` with the model, parameters, timings and token counts. Simultaneous generations are limited by `OLLAMA_MAX_CONCURRENT_GENERATIONS`. |
| `app/core/envelope.py` | `RequestEnvelope` and `ResponseEnvelope` (SDD 6.6) with camelCase JSON. The request carries `requestId`, `projectId`, `requesterRole`, `taskType`, `promptVersion` and `context`; the response adds `result`, `model`, `parameters`, `mlVersions`, `sourceIds`, `validated`, `attempts` and `timings`. Unknown fields are rejected. |
| `app/core/prompt_loader.py` | Loads `app/modules/<module>/prompts/<name>_<version>.txt` (for example `discovery_chat_v1.txt`). Placeholders are written `{{name}}`; rendering fails on missing or unexpected values, and JSON braces in prompts are left alone. |
| `app/core/output_validation.py` | `validate_output(raw, SchemaModel)` accepts only one JSON object that matches the task schema and raises `OutputValidationError` otherwise. `corrective_message()` gives the text for the single retry required by AIR-005. `output_schema(SchemaModel)` produces the JSON schema to send to Ollama. |
| `app/api/health.py` | `GET /health`, described above. |

### Discovery conversation (Sprint 6, S6-03)

`POST /v1/discovery/chat` (task L1, service key required). The envelope context holds `conversation`, `missingFields`, `profile` and `project.mode`.

| File | Purpose |
| --- | --- |
| `app/modules/discovery/prompts/discovery_chat_v1.txt` | Versioned prompt: role, profile fields, rules, output format, one example, and the quoted conversation. |
| `app/modules/discovery/schemas.py` | The context accepted from the backend and the validated result: `message`, `askedField`, `profile` (the eight fields) and `skippedFields`. The same schema is sent to Ollama as constrained JSON output. |
| `app/modules/discovery/service.py` | Builds the prompt, calls Ollama at the conversation temperature (0.6), validates the output, checks the conversation rules and retries once with a corrective message (AIR-005). |
| `app/modules/discovery/router.py` | The endpoint. Errors: 400 `TASK_MISMATCH` or `PROMPT_NOT_FOUND`, 422 `CONTEXT_INVALID`, 502 `AI_OUTPUT_INVALID`, 503 `AI_MODEL_UNAVAILABLE`, 504 `AI_MODEL_TIMEOUT`. |

Conversation rules checked before a result is accepted: the question must be about a field that is still missing after the latest answer, it must contain a question, `none` is used only when nothing is missing, and only missing optional fields can be skipped.

Run the tests:

```bash
pytest
```

## Ollama (task S0-06)

1. Install Ollama from https://ollama.com/download
2. Pull the model:

```bash
ollama pull llama3.2:3b
```

3. Try a prompt in the terminal:

```bash
ollama run llama3.2:3b "Reply with one short sentence confirming you are ready."
```

4. Run the same check through the AI service code, from the `ai-service` folder:

```bash
python -m scripts.ollama_smoke_test
```

The default model needs about 2 GB of disk. About 16 GB of RAM is comfortable for the model, MongoDB and the three apps together; less works with slower responses.

## Frontend

```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```

Open http://localhost:5173. You are sent to the sign-in page, or to your dashboard when already signed in. http://localhost:5173/status shows whether the backend and database are reachable.

## Environment files

Each app has its own `.env.example`. Copy it to `.env` and fill in the values. Never commit `.env` files.

| App | Variables |
| --- | --- |
| backend | `NODE_ENV`, `PORT`, `FRONTEND_ORIGIN`, `LOG_LEVEL`, `MONGODB_URI`, `JWT_SECRET`, `JWT_REFRESH_SECRET`, `AI_SERVICE_URL`, `AI_SERVICE_KEY`, `GITHUB_TOKEN`, `CERT_BASE_URL`, and optional `AI_SERVICE_TIMEOUT_MS`, `AI_JOB_MAX_ATTEMPTS`, `AI_JOB_MAX_CONCURRENT`, `AI_JOB_RETRY_DELAY_MS` |
| ai-service | `ENVIRONMENT`, `LOG_LEVEL`, `AI_SERVICE_KEY`, `OLLAMA_BASE_URL`, `OLLAMA_MODEL`, `EMBEDDING_MODEL`, `VECTOR_STORE_PATH`, and optional `OLLAMA_NUM_CTX` (default 4096), `OLLAMA_KEEP_ALIVE` (default 30m), `OLLAMA_MAX_CONCURRENT_GENERATIONS` (default 1) |
| frontend | `VITE_API_BASE_URL` |

## Team workflow

- Branch rules and pull requests: [docs/branching.md](docs/branching.md)
- Task board and backlog: [docs/task-board.md](docs/task-board.md) and [docs/backlog.csv](docs/backlog.csv)
- Questions to confirm with the supervisor: [docs/open-decisions.md](docs/open-decisions.md)
