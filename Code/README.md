# AI Project Supervisor

An AI-powered platform that guides student teams from project idea discovery, through planning and execution, to progress monitoring and certification.

## Project status

Sprints 0 to 4 are complete. Sprint 4 delivered the AI service core and the AI gateway: the backend can start an AI job, the Python service runs it on Ollama, and the result comes back validated.

| Sprint | Goal | Tasks | Hours | Status |
| --- | --- | --- | --- | --- |
| 0 | Everyone can run the backend, AI service, frontend and Ollama on their own machine | 12 | 23 | Done |
| 1 | A student can register, log in and stay logged in | 15 | 36 | Done |
| 2 | Users have profiles and can create and open projects with correct access | 14 | 40 | Done |
| 3 | In-app notifications work and sensitive actions are logged | 9 | 22 | Done |
| 4 | The backend can start an AI job, the Python service runs it on Ollama, and the result comes back validated | 15 | 36 | Done |

Done so far: 65 of 214 tasks (157 of 620 estimated hours). Per-task status is in [docs/backlog.csv](docs/backlog.csv).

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
- The audit log (`auditLogs`) is append-only: the model rejects updates and deletes. `auditLogger({ action, targetType, resolve })` in `src/middleware/auditLogger.js` records the actor, outcome, request ID and IP after the response is sent. Controllers add context with `setAuditContext(res, { actor, targetId, projectId, metadata })`. Passwords, tokens and secrets are redacted from metadata. Audited so far: register, login, password change, profile update, project creation. Rejected requests that fail validation before the controller are not audited.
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
