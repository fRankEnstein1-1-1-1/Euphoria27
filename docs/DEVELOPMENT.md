# Euphoria backend: development notes

Last updated: 20 Dec 2026. Backend only (Node.js, Express 5, MongoDB, plain JavaScript with ES modules).

## Status

| Step | What | State |
| --- | --- | --- |
| 1 | Project setup, `/health` route | Done and tested |
| 2 | MongoDB Atlas connection | Done and tested |
| 3 | Error handler, Department model and routes | Done and tested |
| 4 | User model, Google token check, `POST /auth/google`, `createUser` script | Done and tested |
| 5 | Password step, session cookie, `/auth/me`, logout, login rate limit, role middleware | Next |
| 6+ | Events, teams, matches, scoring, points ledger, leaderboard, notifications, admin | Not started |

## Requirements

- Node.js 20 or newer (`node -v`)
- A MongoDB Atlas free (M0) cluster, or a local MongoDB
- A Google OAuth Client ID (Google Cloud Console, Credentials, Web application)

## First run

```bash
npm install
```

Create a `.env` file in the project root (never commit it):

```
NODE_ENV=development
PORT=4000
CLIENT_ORIGIN=http://localhost:3000
MONGODB_URI=mongodb+srv://USER:PASSWORD@cluster0.xxxxx.mongodb.net/euphoria?retryWrites=true&w=majority
GOOGLE_CLIENT_ID=YOUR_CLIENT_ID.apps.googleusercontent.com
```

Special characters in the database password must be URL-encoded (`@` becomes `%40`).

```bash
npm run dev
```

Expected output:

```
MongoDB connected
Euphoria API running on http://localhost:4000
```

`npm run dev` restarts when code changes, but **not** when `.env` changes. Restart it by hand after editing `.env`.

## Project structure

```
src/
  app.js                  builds the Express app
  server.js               connects to the database, then starts listening
  config/
    db.js                 connectDb(), dbState()
    constants.js          ROLES, ROLE_LIST, PRIVILEGED_ROLES
  middleware/
    errorHandler.js       notFound, errorHandler
  models/
    plugins/cleanJson.js  _id becomes id, hides __v and passwordHash
    Department.js
    User.js
  routes/
    index.js              mounts everything under /api/v1
    health.js
    departments.js
    auth.js
    devGoogleTest.js      development only, remove before deploy
  utils/
    AppError.js
    googleAuth.js         verifyGoogleToken()
scripts/
  createUser.js           creates admin, scorer or captain accounts
```

## Conventions (the frontend team can rely on these)

- Base path: `/api/v1`. `/health` is also available without the prefix.
- Field names are camelCase. IDs are strings exposed as `id`.
- Dates are ISO 8601 strings in UTC.
- Successful responses return the data directly, with no wrapper.
- Every error has this shape:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid request data",
    "details": [{ "path": "name", "message": "Required" }]
  }
}
```

`details` appears only when there is something to list.

| Status | When | Example codes |
| --- | --- | --- |
| 400 | Bad input | `VALIDATION_ERROR`, `INVALID_ID`, `INVALID_JSON` |
| 401 | Not signed in or bad credentials | `INVALID_GOOGLE_TOKEN` |
| 403 | Signed in but not allowed | `EMAIL_NOT_VERIFIED`, `ACCOUNT_MISMATCH`, `ACCOUNT_DISABLED` |
| 404 | Not found | `NOT_FOUND`, `DEPARTMENT_NOT_FOUND` |
| 409 | Conflict | `DUPLICATE_ENTRY` |
| 413 | Body too large | `PAYLOAD_TOO_LARGE` |
| 500 | Server bug | `INTERNAL_ERROR` |

## Roles

`admin`, `scorer`, `captain`, `viewer`. Anyone who signs in with Google for the first time becomes a `viewer`. Admin, scorer and captain accounts are created in advance with `scripts/createUser.js`. Those three roles must also enter the password we give them (step 5). A captain must have a department.

## Endpoints built so far

| Method and path | Who | Body | Success | Notes |
| --- | --- | --- | --- | --- |
| `GET /health` | Anyone | none | `{ status, db, uptimeSeconds }` | `db` is `connected` or `disconnected` |
| `GET /api/v1/departments` | Anyone | none | Array of departments, sorted by name | |
| `GET /api/v1/departments/:id` | Anyone | none | A department | 404 `DEPARTMENT_NOT_FOUND`, 400 `INVALID_ID` |
| `POST /api/v1/departments` | **Open for now, will become admin only** | `{ name, code }` | 201 and the department | `code` is stored uppercase. 409 if the name or code exists |
| `POST /api/v1/auth/google` | Anyone | `{ idToken }` | `{ user, requiresPassword }` | No cookie yet. Finds or creates the user, links the Google ID on first login |
| `GET /dev/google-test` | Development only | none | HTML test page | Mounted only when `NODE_ENV` is not `production` |

User object returned by the API:

```json
{
  "id": "...",
  "googleId": "...",
  "email": "name@gmail.com",
  "name": "Name",
  "picture": "https://...",
  "role": "viewer",
  "departmentId": null,
  "isActive": true,
  "lastSeenNotificationAt": "2026-12-20T10:00:00.000Z",
  "createdAt": "...",
  "updatedAt": "..."
}
```

`passwordHash` is never returned.

## How sign-in works at the moment

1. The browser gets a Google ID token (Google Identity Services button).
2. `POST /api/v1/auth/google` verifies the token on the server, including that it was issued for our Client ID and that the email is verified.
3. Known Google ID: that user. Known email with no Google ID (a pre-created account): link the Google ID. Unknown email: create a viewer.
4. `requiresPassword` is `true` for admin, scorer and captain. **The password check and the session cookie don't exist yet.**

## Creating accounts

```bash
npm run seed:departments
```

(not added yet, use `POST /api/v1/departments` for now)

```bash
node scripts/createUser.js --email a@gmail.com --name "Asha" --role admin --password "a-long-password"
node scripts/createUser.js --email b@gmail.com --name "Ben" --role captain --department CSE --password "another-long-password"
```

Passwords need at least 10 characters and stay in your shell history, so use a throwaway one and change it later.

## Testing so far (all passed)

- Health route and database state, including a deliberately wrong password at startup.
- Departments: create, duplicate, empty body, invalid JSON, list, bad id, missing id, unknown route.
- Auth: first login creates a viewer, repeat login reuses it, admin account returns `requiresPassword: true`, bad token and empty body are rejected, wrong Client ID is rejected, disabled account is rejected, captain needs a department.

## Known gaps and to do before deploying

- [ ] Add the password check, session cookie, `GET /auth/me`, logout (step 5)
- [ ] Add the role middleware and make `POST /departments` admin only
- [ ] Add a strict rate limit on login attempts
- [ ] Add a general rate limit. Keep it generous, because many students share one college Wi-Fi IP
- [ ] Remove `devGoogleTest.js` and its import in `app.js`
- [ ] Add a `start` script (`node src/server.js`) to `package.json`
- [ ] Replace the throwaway admin passwords
- [ ] Restrict Atlas Network Access (remove `0.0.0.0/0` if used)
- [ ] Move the Google consent screen out of Testing mode so every student can sign in
- [ ] Set `CLIENT_ORIGIN` to the real frontend URL and `NODE_ENV=production` on the host
- [ ] Decide how the frontend calls the API: proxy `/api` through Next.js (recommended) or a cross-site cookie
- [ ] Export or back up the database before the event

## Common problems

| Problem | Likely cause |
| --- | --- |
| `Cannot find package` | `npm install` not run, or wrong folder |
| `ERR_MODULE_NOT_FOUND` | Missing `.js` extension in a relative import |
| `Authentication failed` | Wrong Atlas user or password, or unencoded special character |
| Connection timeout | Your IP is not in Atlas Network Access, or the network blocks it (try a phone hotspot) |
| Requests hang with no response | Express 4 installed. Run `npm install express@5` |
| `req.body` is undefined | Missing `Content-Type: application/json` header |
| No Google button on the test page | `GOOGLE_CLIENT_ID` empty, or server not restarted after editing `.env` |
| `origin_mismatch` from Google | Add `http://localhost:4000` to Authorized JavaScript origins and wait a few minutes |
| `Access blocked` from Google | Add the account as a test user on the consent screen |
| Duplicate checks not working on a fresh database | Unique indexes are still building. Wait a few seconds and restart |

## Next session

Step 5: password verification, JWT in an HttpOnly cookie, `GET /auth/me`, `POST /auth/logout`, a login rate limit, and the `requireLogin` and `requireRole` middleware, tested with one account of each role.


iam adding my .env .It contains my personal credentials . 

Euphoria backend: development notes

Last updated: 21 Dec 2026. Backend only (Node.js, Express 5, MongoDB, plain JavaScript with ES modules). No code comments, to keep the style consistent.

Status


Step	What	State
1
	Project setup, /health route	Done and tested
2
	MongoDB Atlas connection	Done and tested
3
	Error handler, Department model and routes	Done and tested
4
	User model, Google token check, createUser script	Done and tested
5
	Password step, session cookie, /auth/me, logout, login rate limit, role middleware	Done and tested
6a
	Event and Team models, team registration routes, race-safe capacity check	Done and tested
6b
	Events routes (create, list, edit, status, delete)	Assigned to Tushita, see her task doc
7+
	Matches, scoring, points ledger, leaderboard, notifications, admin tools	Not started

StatusExport to Sheets

Requirements

• Node.js 20 or newer (node -v)
• A MongoDB Atlas cluster (transactions need Atlas or a replica set, a plain local MongoDB will not work)
• A Google OAuth Client ID (Google Cloud Console, Credentials, Web application, with http://localhost:4000 as an authorized JavaScript origin)

First run

bash
npm install
Use code with caution.
Create a .env file in the project root (never commit it):
NODE_ENV=development
PORT=4000
CLIENT_ORIGIN=http://localhost:3000
MONGODB_URI=mongodb+srv://USER:PASSWORD@cluster0.xxxxx.mongodb.net/euphoria?retryWrites=true&w=majority
GOOGLE_CLIENT_ID=YOUR_CLIENT_ID.apps.googleusercontent.com
JWT_SECRET=A_RANDOM_STRING_OF_AT_LEAST_32_CHARACTERS
COOKIE_SAME_SITE=lax
Generate a secret with node -p "require('crypto').randomBytes(48).toString('hex')". Special characters in the database password must be URL-encoded (@ becomes %40). Each developer should use their own database name at the end of the URI (for example /euphoria_tushita) so test data does not mix.
bash
npm run dev
Use code with caution.
Expected output:
MongoDB connected
Euphoria API running on http://localhost:4000
npm run dev restarts when code changes, but not when .env changes. Restart it by hand after editing .env. The server refuses to start if JWT_SECRET is missing or shorter than 32 characters.

Project structure

src/
  app.js                    builds the Express app
  server.js                 checks JWT_SECRET, connects to the database, starts listening
  config/
    db.js                   connectDb(), dbState()
    constants.js            ROLES, ROLE_LIST, PRIVILEGED_ROLES, EVENT_STATUS, EVENT_STATUS_LIST, SCORE_MODES, SCORE_MODE_LIST
  middleware/
    errorHandler.js         notFound, errorHandler
    auth.js                 requireLogin, requireRole
    rateLimiters.js         passwordLimiter
  models/
    plugins/cleanJson.js    _id becomes id, hides __v and passwordHash
    Department.js
    User.js
    Event.js
    Team.js
  routes/
    index.js                mounts everything under /api/v1
    health.js
    departments.js
    auth.js
    teams.js                mounted at /events/:eventId/teams
    devGoogleTest.js        development only, remove before deploy
  services/
    teamService.js          registerTeam(), removeTeam()
  utils/
    AppError.js
    googleAuth.js           verifyGoogleToken()
    session.js              issueSession(), clearSession(), COOKIE_NAME
scripts/
  createUser.js             creates admin, scorer or captain accounts
  createTestEvent.js        creates an event for testing
  raceTest.js               proves two teams cannot take the same last slot

Conventions (the frontend team can rely on these)

• Base path: /api/v1. /health is also available without the prefix.
• Field names are camelCase. IDs are strings exposed as id.
• Dates are ISO 8601 strings in UTC.
• Successful responses return the data directly, with no wrapper.
• The login cookie is euphoria_token, HttpOnly, valid for 8 hours. The frontend never reads it. It only needs to send requests with credentials included.
• Every error has this shape:
json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid request data",
    "details": [{ "path": "name", "message": "Required" }]
  }
}
Use code with caution.
details appears only when there is something to list.

Status	When	Codes in use
400
	Bad input	VALIDATION_ERROR, INVALID_ID, INVALID_JSON, DEPARTMENT_REQUIRED, PASSWORD_NOT_REQUIRED
401
	Not signed in or bad credentials	INVALID_GOOGLE_TOKEN, NOT_LOGGED_IN, SESSION_EXPIRED, PASSWORD_REQUIRED, INVALID_PASSWORD
403
	Signed in but not allowed	FORBIDDEN, EMAIL_NOT_VERIFIED, ACCOUNT_MISMATCH, ACCOUNT_DISABLED
404
	Not found	NOT_FOUND, DEPARTMENT_NOT_FOUND, EVENT_NOT_FOUND, TEAM_NOT_FOUND
409
	Conflict	DUPLICATE_ENTRY, ALREADY_REGISTERED, REGISTRATION_CLOSED, EVENT_FULL
413
	Body too large	PAYLOAD_TOO_LARGE
429
	Too many password attempts	TOO_MANY_ATTEMPTS
500
	Server bug	INTERNAL_ERROR

Conventions (the frontend team can rely on these)Export to Sheets

Roles


Role	What they can do
admin
	Everything: manage departments, events, teams, matches, scores and accounts
captain
	Register, edit and remove their own department's team, only while the event is open
scorer
	Enter scores for matches assigned to them (not built yet)
viewer
	Read only

RolesExport to Sheets
The role always comes from the database. The client can never choose it. Anyone who signs in with Google for the first time becomes a viewer. Admin, scorer and captain accounts are created in advance with scripts/createUser.js using the exact Google email the person will sign in with. Those three roles must also enter the password we gave them. A captain must have a department.

Sign-in flow

1. The browser gets a Google ID token (Google Identity Services button). There is one sign-in screen and no role toggle.
2. POST /api/v1/auth/google verifies the token on the server (issued for our Client ID, email verified).
3. Known Google ID: that user. Known email with no Google ID (a pre-created account): link the Google ID. Unknown email: create a viewer.
4. Viewer: the cookie is set immediately and the response is { user, requiresPassword: false }.
5. Admin, scorer or captain: the response is { user: null, requiresPassword: true } and no cookie is set. The frontend shows a password field and calls POST /api/v1/auth/password with the same idToken and the password. Only a correct password sets the cookie.
6. GET /api/v1/auth/me returns the current user. The frontend uses user.role to decide which controls to show.
Google ID tokens last about an hour. If the user takes longer on the password screen, they get INVALID_GOOGLE_TOKEN and sign in with Google again.
Every protected request reloads the user from the database, so a disabled account or a changed role takes effect immediately. A session issued before a promotion cannot skip the password, because the cookie records whether the password step was passed.

Endpoints built so far


Method and path	Who	Body	Success	Notes
GET /health
	Anyone	none	{ status, db, uptimeSeconds }	db is connected or disconnected
POST /api/v1/auth/google
	Anyone	{ idToken }	{ user, requiresPassword }	Sets the cookie for viewers only
POST /api/v1/auth/password
	Anyone	{ idToken, password }	{ user }	Sets the cookie. 10 failed attempts per 15 minutes per IP, then 429
GET /api/v1/auth/me
	Signed in	none	{ user }	401 if not signed in
POST /api/v1/auth/logout
	Anyone	none	204	Clears the cookie
GET /api/v1/departments
	Anyone	none	Array, sorted by name	
GET /api/v1/departments/:id
	Anyone	none	A department	404 DEPARTMENT_NOT_FOUND
POST /api/v1/departments
	Admin	{ name, code }	201 and the department	code is stored uppercase. 409 on a duplicate
GET /api/v1/events/:eventId/teams
	Anyone	none	Array of teams, each with departmentId populated as { id, name, code }	404 EVENT_NOT_FOUND
GET /api/v1/events/:eventId/teams/:teamId
	Anyone	none	A team	404 TEAM_NOT_FOUND
POST /api/v1/events/:eventId/teams
	Captain or admin	{ name, members?: [{ name }], departmentId? }	201 and the team	A captain's department comes from their account and any departmentId they send is ignored. An admin must send departmentId
PATCH /api/v1/events/:eventId/teams/:teamId
	Captain (own team) or admin	{ name?, members? }	200 and the team	A captain can only edit while the event is open
DELETE /api/v1/events/:eventId/teams/:teamId
	Captain (own team) or admin	none	204	Frees the slot
GET /dev/google-test
	Development only	none	HTML test page	Not mounted when NODE_ENV is production

Endpoints built so farExport to Sheets
Still to be built by Tushita: GET /events, GET /events/:id, POST /events, PATCH /events/:id, PATCH /events/:id/status, DELETE /events/:id.
User object returned by the API:
json
{
  "id": "...",
  "googleId": "...",
  "email": "name@gmail.com",
  "name": "Name",
  "picture": "https://...",
  "role": "viewer",
  "departmentId": null,
  "isActive": true,
  "lastSeenNotificationAt": "2026-12-21T10:00:00.000Z",
  "createdAt": "...",
  "updatedAt": "..."
}
Use code with caution.
passwordHash is never returned.

How team registration stays safe

• The Team collection has a unique index on (eventId, departmentId), so a department can never have two teams in one event, even if the code has a bug.
• Each event has a teamCount. Registering a team claims a slot with one atomic update (teamCount must be below maxTeams and the status must be open) and inserts the team in the same transaction. Two captains competing for the last slot cannot both win.
• Removing a team returns the slot in the same transaction.


# Euphoria backend: development notes

Last updated: 23 Dec 2026. Backend only (Node.js, Express 5, MongoDB, plain JavaScript with ES modules). No code comments, to keep the style consistent.

## Scope (changed on 23 Dec)

The site does **not** take registrations. The organizers will hand over the fixtures (which team plays which, in which sport, when). The main goals are **scorers entering results** and a **department leaderboard**.

- Roles in use: `admin`, `scorer`, `viewer`. The `captain` role is no longer needed.
- Events, teams, captain registration and their routes are **kept in the project but unused**. Do not delete them. They still work and are tested.
- A match carries its own side details (team name, department code, score), so it does not depend on Event or Team records.
- The system should run itself: the admin only verifies and edits, and creates a match only in an emergency.

## Status

| Step | What | State |
| --- | --- | --- |
| 1 | Project setup, `/health` route | Done and tested |
| 2 | MongoDB Atlas connection | Done and tested |
| 3 | Error handler, Department model and routes | Done and tested |
| 4 | User model, Google token check, `createUser` script | Done and tested |
| 5 | Password step, session cookie, `/auth/me`, logout, login rate limit, role middleware | Done and tested |
| 6a | Event and Team models, team registration routes, race-safe capacity check | Done and tested, now unused |
| 6b | Events routes | Paused. Tushita has an unpushed branch, do not delete it |
| 7a | Department `totalPoints` field | Done and tested |
| 7b | New Match model | Done and tested (21 offline checks pass) |
| 7c | Match routes | Not built. Match routes drafted earlier on 23 Dec were never used and are obsolete because the model was redesigned |
| 8+ | Fixture import, bracket progression, scoring, points, leaderboard, notifications, admin tools | Not started |

## Requirements

- Node.js 20 or newer (`node -v`)
- A MongoDB Atlas cluster (transactions need Atlas or a replica set, a plain local MongoDB will not work)
- A Google OAuth Client ID (Google Cloud Console, Credentials, Web application, with `http://localhost:4000` as an authorized JavaScript origin)

## First run

```bash
npm install
```

Create a `.env` file in the project root (never commit it):

```
NODE_ENV=development
PORT=4000
CLIENT_ORIGIN=http://localhost:3000
MONGODB_URI=mongodb+srv://USER:PASSWORD@cluster0.xxxxx.mongodb.net/euphoria?retryWrites=true&w=majority
GOOGLE_CLIENT_ID=YOUR_CLIENT_ID.apps.googleusercontent.com
JWT_SECRET=A_RANDOM_STRING_OF_AT_LEAST_32_CHARACTERS
COOKIE_SAME_SITE=lax
```

Generate a secret with `node -p "require('crypto').randomBytes(48).toString('hex')"`. Special characters in the database password must be URL-encoded (`@` becomes `%40`). Each developer should use their own database name at the end of the URI (for example `/euphoria_tushita`) so test data does not mix.

```bash
npm run dev
```

Expected output:

```
MongoDB connected
Euphoria API running on http://localhost:4000
```

`npm run dev` restarts when code changes, but not when `.env` changes. Restart it by hand after editing `.env`. The server refuses to start if `JWT_SECRET` is missing or shorter than 32 characters.

## Project structure

```
src/
  app.js                    builds the Express app
  server.js                 checks JWT_SECRET, connects to the database, starts listening
  config/
    db.js                   connectDb(), dbState()
    constants.js            ROLES, ROLE_LIST, PRIVILEGED_ROLES,
                            EVENT_STATUS, EVENT_STATUS_LIST, SCORE_MODES, SCORE_MODE_LIST,
                            MATCH_STATUS, MATCH_STATUS_LIST, SIDES, SIDE_LIST,
                            SCORING_STATUS, SCORING_STATUS_LIST, RESULT_METHOD, RESULT_METHOD_LIST
  middleware/
    errorHandler.js         notFound, errorHandler
    auth.js                 requireLogin, requireRole
    rateLimiters.js         passwordLimiter
  models/
    plugins/cleanJson.js    _id becomes id, hides __v and passwordHash
    Department.js           name, code, totalPoints
    User.js
    Match.js                the new match model (see below)
    Event.js                unused
    Team.js                 unused
  routes/
    index.js                mounts everything under /api/v1
    health.js
    departments.js
    auth.js
    teams.js                unused, mounted at /events/:eventId/teams
    devGoogleTest.js        development only, remove before deploy
    devLogin.js             development only, optional, remove before deploy
  services/
    teamService.js          unused (registerTeam, removeTeam)
  utils/
    AppError.js
    googleAuth.js           verifyGoogleToken()
    session.js              issueSession(), clearSession(), COOKIE_NAME
scripts/
  createUser.js             creates admin or scorer accounts
  backfillDepartmentPoints.js   sets totalPoints to 0 on older departments
  checkModels.js            offline checks for Department and Match (no database needed)
  createTestEvent.js        unused
  raceTest.js               unused
```

## Conventions (the frontend team can rely on these)

- Base path: `/api/v1`. `/health` is also available without the prefix.
- Field names are camelCase. IDs are strings exposed as `id`.
- Dates are ISO 8601 strings in UTC.
- Successful responses return the data directly, with no wrapper.
- The login cookie is `euphoria_token`, HttpOnly, valid for 8 hours. The frontend never reads it. It only needs to send requests with credentials included.
- Every error has this shape:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid request data",
    "details": [{ "path": "name", "message": "Required" }]
  }
}
```

`details` appears only when there is something to list.

| Status | When | Codes in use |
| --- | --- | --- |
| 400 | Bad input | `VALIDATION_ERROR`, `INVALID_ID`, `INVALID_JSON`, `DEPARTMENT_REQUIRED`, `PASSWORD_NOT_REQUIRED` |
| 401 | Not signed in or bad credentials | `INVALID_GOOGLE_TOKEN`, `NOT_LOGGED_IN`, `SESSION_EXPIRED`, `PASSWORD_REQUIRED`, `INVALID_PASSWORD`, `INVALID_LOGIN` |
| 403 | Signed in but not allowed | `FORBIDDEN`, `EMAIL_NOT_VERIFIED`, `ACCOUNT_MISMATCH`, `ACCOUNT_DISABLED` |
| 404 | Not found | `NOT_FOUND`, `DEPARTMENT_NOT_FOUND`, `EVENT_NOT_FOUND`, `TEAM_NOT_FOUND` |
| 409 | Conflict | `DUPLICATE_ENTRY`, `ALREADY_REGISTERED`, `REGISTRATION_CLOSED`, `EVENT_FULL` |
| 413 | Body too large | `PAYLOAD_TOO_LARGE` |
| 429 | Too many password attempts | `TOO_MANY_ATTEMPTS` |
| 500 | Server bug | `INTERNAL_ERROR` |

## Roles

| Role | What they can do |
| --- | --- |
| `admin` | Everything: manage departments, matches, scores, accounts, and corrections |
| `scorer` | Enter scores and finish matches assigned to them (not built yet) |
| `viewer` | Read only |
| `captain` | Unused. Kept in the code from the registration design |

The role always comes from the database. The client can never choose it. Anyone who signs in with Google for the first time becomes a `viewer`. Admin and scorer accounts are created in advance with `scripts/createUser.js` using the exact Google email the person will sign in with. They must also enter the password we gave them. There is one sign-in screen and no role toggle.

## Sign-in flow

1. The browser gets a Google ID token (Google Identity Services button).
2. `POST /api/v1/auth/google` verifies the token on the server (issued for our Client ID, email verified).
3. Known Google ID: that user. Known email with no Google ID (a pre-created account): link the Google ID. Unknown email: create a viewer.
4. Viewer: the cookie is set immediately and the response is `{ user, requiresPassword: false }`.
5. Admin or scorer: the response is `{ user: null, requiresPassword: true }` and no cookie is set. The frontend shows a password field and calls `POST /api/v1/auth/password` with the same `idToken` and the password. Only a correct password sets the cookie.
6. `GET /api/v1/auth/me` returns the current user. The frontend uses `user.role` to decide which controls to show.

Google ID tokens last about an hour. If the user takes longer on the password screen, they get `INVALID_GOOGLE_TOKEN` and sign in with Google again.

Every protected request reloads the user from the database, so a disabled account or a changed role takes effect immediately. A session issued before a promotion cannot skip the password, because the cookie records whether the password step was passed.

## Dev login for Postman (development only, optional)

The Google token only comes from the browser, so Postman cannot sign in by itself. `POST /dev/login` with `{ "email": "...", "password": "..." }` issues the same cookie for an existing account (the password is needed for admin and scorer accounts only). It is mounted only when `NODE_ENV` is not `production` and also returns 404 in production. **It bypasses Google, so delete `src/routes/devLogin.js` and its two lines in `app.js` before deploying.** Use `localhost`, not `127.0.0.1`, in every URL so Postman keeps the cookie.

## Models

### Department

`name` (unique), `code` (unique, uppercase), `totalPoints` (default 0, indexed for sorting). The leaderboard will rank departments by `totalPoints`. Departments created before this field existed need `node scripts/backfillDepartmentPoints.js` once.

### Match

| Field | Purpose |
| --- | --- |
| `category` | Free string for now, for filtering (for example fine arts). Normalize once the real list of 6 or 7 categories is fixed |
| `sport`, `round`, `matchNumber`, `venue` | From the organizers' sheet. `matchNumber` is the order within a sport and will drive the bracket |
| `startsAt`, `endsAt` | Real dates. `startsAt` is required and `endsAt` must be after it |
| `day` | Filled in automatically in Indian time (like `2026-12-28`), so "today" filters work around midnight |
| `status` | `scheduled`, `live`, `completed` |
| `scorerId` | The person assigned to score it (optional) |
| `sideA`, `sideB` | Each has `teamName` (display), `departmentCode` (used for points and the leaderboard), `departmentId` (link), `label` (like "Winner of Match 5" while the side is empty) and `score` |
| `winnerSide` | `A` or `B`, the highest score wins |
| `winnerDecidedBy` | `score`, or `manual` when the scorer or admin broke a tie |
| `scoringStatus` | `pending` or `scored`, guards against awarding points twice |
| `nextMatchId`, `nextSlot` | Which match the winner moves into, and as side `A` or `B` |
| `history` | Log of score changes with who made them |

Rules the model enforces: sport and start time are required, scores cannot be negative, a completed match needs a winner, a match cannot go live or have a winner until both sides have a department code, and `nextMatchId` and `nextSlot` are set together. Department codes are trimmed and uppercased. A department playing itself is **not** blocked. Concurrent edits are rejected (optimistic concurrency).

## Planned design (decided, not built yet)

- **Import.** The organizers' sheet (one row per match, including future rounds with their dates) is imported by the admin. An import preview reports unknown department codes, missing dates, rounds that do not add up and a department playing itself before anything is saved. Department codes must exist in the department list.
- **Bracket.** The import creates every round at once and links matches in order (match 1 and 2 feed semi-final 1, and so on). Later-round sides start empty with a label.
- **Progression.** When a scorer finishes a match, the system writes the winner into the next match automatically. A match with an empty side cannot be scored. If the organizers decide semi-final pairings by a draw, the admin sets that link once.
- **Finishing a match** (one all-or-nothing step): save the winner and mark the match completed and scored, write the points record, increase the department's `totalPoints`, add a notification, and fill the next match. A second finish does nothing.
- **Ties.** The scorer picks the winner by hand (or the admin does). A rematch is created manually by the admin.
- **Corrections.** The admin can change a finished match only while the next match has not started. Points are reversed and re-awarded, never edited in place.
- **Leaderboard.** Departments ranked by `totalPoints`, served from an in-memory cache.
- **Live updates.** The page asks for a small snapshot every 10 seconds. No constant connection, because free hosting sleeps.
- **Notifications.** One shared inbox with an unread count.
- **Admin tools.** Create scorers, change roles, disable accounts, reset passwords, audit log.

## Endpoints built so far

| Method and path | Who | Body | Success | Notes |
| --- | --- | --- | --- | --- |
| `GET /health` | Anyone | none | `{ status, db, uptimeSeconds }` | `db` is `connected` or `disconnected` |
| `POST /api/v1/auth/google` | Anyone | `{ idToken }` | `{ user, requiresPassword }` | Sets the cookie for viewers only |
| `POST /api/v1/auth/password` | Anyone | `{ idToken, password }` | `{ user }` | Sets the cookie. 10 failed attempts per 15 minutes per IP, then 429 |
| `GET /api/v1/auth/me` | Signed in | none | `{ user }` | 401 if not signed in |
| `POST /api/v1/auth/logout` | Anyone | none | 204 | Clears the cookie |
| `GET /api/v1/departments` | Anyone | none | Array, sorted by name | Each includes `totalPoints` |
| `GET /api/v1/departments/:id` | Anyone | none | A department | 404 `DEPARTMENT_NOT_FOUND` |
| `POST /api/v1/departments` | Admin | `{ name, code }` | 201 and the department | `code` is stored uppercase. `totalPoints` cannot be set. 409 on a duplicate |
| `GET /dev/google-test` | Development only | none | HTML test page | Not mounted when `NODE_ENV` is `production` |
| `POST /dev/login` | Development only, optional | `{ email, password? }` | `{ user }` | For Postman. Remove before deploy |

Unused but still working (from the registration design): `GET/POST/PATCH/DELETE /api/v1/events/:eventId/teams`. No match routes exist yet.

User object returned by the API:

```json
{
  "id": "...",
  "googleId": "...",
  "email": "name@gmail.com",
  "name": "Name",
  "picture": "https://...",
  "role": "viewer",
  "departmentId": null,
  "isActive": true,
  "lastSeenNotificationAt": "2026-12-23T10:00:00.000Z",
  "createdAt": "...",
  "updatedAt": "..."
}
```

`passwordHash` is never returned.

## Creating accounts and checking models

```bash
node scripts/createUser.js --email a@gmail.com --name "Asha" --role admin --password "a-long-password"
node scripts/createUser.js --email s@gmail.com --name "Sam" --role scorer --password "another-long-password"
node scripts/backfillDepartmentPoints.js
node scripts/checkModels.js
```

Passwords need at least 10 characters and stay in your shell history, so use a throwaway one and change it later. Create departments with `POST /api/v1/departments` while signed in as admin. To test as a different role, change the `role` field in Atlas (or run `createUser` again) and sign in again.

## Testing so far (all passed)

- Health route and database state, including a deliberately wrong database password at startup.
- Departments: create, duplicate, empty body, invalid JSON, list, bad id, missing id, unknown route.
- Auth: viewer sign-in, repeat sign-in, privileged account needs password, wrong password, right password, logout, tampered cookie, disabled account, role check on a protected route, session issued before promotion cannot skip the password, password rate limit.
- Team registration (now unused): race test, admin and captain rules, closed and full events.
- Department and Match models: `node scripts/checkModels.js` runs 21 checks offline (defaults, uppercasing, Indian-time `day`, empty later-round sides, winner and status rules, bracket link rule, bad input).

## Open questions (waiting on the organizers or the team)

- [ ] **Points rules**, from the other team: per match win, per final placing, or both, and how many points
- [ ] **Category list**: the 6 or 7 categories and their short codes
- [ ] **The sheet**: exact columns (match number, round, dates of every round, scorer email). Assumed format: category, sport, round, match number, date, start and end time, venue, team A name and department code, team B name and department code, scorer email, with later rounds' teams left blank
- [ ] **Scorer assignment**: per match, per sport, or a mix
- [ ] **Odd team counts, third-place matches or league stages**: assumed none (clean 4, 2, 1 knockouts for 8 departments)
- [ ] Can a department ever play itself?
- [ ] **Tushita's next task**: admin user management was suggested (create scorers, change roles, disable, reset password). Decide later
- [ ] **Email scope**: which events send emails and to whom, decide later

## Known gaps and to do before deploying

- [ ] Fixture import with a preview report
- [ ] Bracket linking and automatic progression
- [ ] Match routes (list with filters by `day`, `category`, `sport`, `status`; view; edit; scorer's "my matches")
- [ ] Scoring: start, update score, finish (with the all-or-nothing step above)
- [ ] Points record, `totalPoints` updates and reversal, leaderboard, cache and snapshot endpoint
- [ ] Notifications and the unread count
- [ ] Admin endpoints to create users, change roles, disable accounts and reset passwords
- [ ] Audit log for admin changes
- [ ] Add a general rate limit. Keep it generous, because many students share one college Wi-Fi IP
- [ ] Remove `devGoogleTest.js` and `devLogin.js` and their lines in `app.js`
- [ ] Add a `start` script (`node src/server.js`) to `package.json`
- [ ] Replace the throwaway admin passwords
- [ ] Restrict Atlas Network Access (remove `0.0.0.0/0` if used)
- [ ] Click **Publish app** on the Google OAuth consent screen (Audience page). It is in Testing mode now. Basic sign-in scopes (openid, email, profile) already let any account in, but students would see a "testing" warning. Only basic scopes are requested, so the 100-user cap does not apply. After publishing, test sign-in with a few outside accounts (phone, personal Gmail, college Google account), since a college Workspace admin can block third-party apps
- [ ] Set `CLIENT_ORIGIN` to the real frontend URL and `NODE_ENV=production` on the host
- [ ] Decide how the frontend calls the API: proxy `/api` through Next.js (recommended, one domain) or `COOKIE_SAME_SITE=none` with a cross-site cookie. Test sign-in on a real phone either way
- [ ] Keep at least two admin accounts
- [ ] Export or back up the database before the event
- [ ] Load test the leaderboard and snapshot with a few hundred simulated users

## Common problems

| Problem | Likely cause |
| --- | --- |
| `Cannot find package` | `npm install` not run, or wrong folder |
| `ERR_MODULE_NOT_FOUND` | Missing `.js` extension in a relative import, or a wrong folder name |
| `Authentication failed` | Wrong Atlas user or password, or unencoded special character |
| Connection timeout | Your IP is not in Atlas Network Access, or the network blocks it (try a phone hotspot) |
| Requests hang with no response | Express 4 installed. Run `npm install express@5` |
| `req.body` is undefined | Missing `Content-Type: application/json` header |
| Server exits with `JWT_SECRET must be set` | `.env` line missing, under 32 characters, or the server was not restarted |
| `/auth/me` always 401 after login | Cookie missing. Use `http://localhost:4000`, not `127.0.0.1`, and check `cookieParser()` is in `app.js` |
| Postman gets 401 on protected routes | The Google token only comes from the browser. Use `/dev/login`, or the test page at `/dev/google-test` |
| `/dev/login` returns 404 | `NODE_ENV` is not `development`, or `devLogin` is not mounted after `cookieParser()` |
| No Google button on the test page | `GOOGLE_CLIENT_ID` empty, or server not restarted after editing `.env` |
| `origin_mismatch` from Google | Add `http://localhost:4000` to Authorized JavaScript origins and wait a few minutes |
| Departments show no `totalPoints` | Run `node scripts/backfillDepartmentPoints.js` |
| `Transaction numbers are only allowed on a replica set member` | Local MongoDB without a replica set. Use Atlas |
| Duplicate checks not working on a fresh database | Unique indexes are still building. Wait a few seconds and restart |

## Next session

1. Decide the sheet format and the points shape (or write the default assumptions down).
2. Design and build the fixture import with its preview report and bracket linking.
3. Build match routes and scoring, then the points record and leaderboard.

# Project Progress Update

**Date: 23 December 2026**

## 1. Match Bracket Generation
- Implemented the bracket-generation logic for the cricket tournament.
- Supports 8 departments:
  - 4 Quarter-Finals
  - 2 Semi-Finals
  - 1 Final
- Automatically links winning teams to their next matches.
- Validates bracket structure and match progression.

## 2. Match Service
Implemented match-related functionality, including:
- Fetching match details.
- Updating live scores.
- Starting and finishing matches.
- Deciding match winners.
- Automatically progressing winners to the next round.
- Validating scorer permissions.
- Preventing invalid match progression and links.

## 3. Match API Routes
Added the following endpoints:

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/matches` | Get all matches |
| GET | `/matches/:id` | Get match details |
| POST | `/matches` | Create a match |
| PATCH | `/matches/:id` | Update match details |
| PATCH | `/matches/:id/score` | Update live score |
| POST | `/matches/:id/finish` | Finish a match |

## 4. Cricket Tournament Data
- Added sample cricket tournament data.
- Included 8 departments and their fixtures.
- Added schedules for Quarter-Finals, Semi-Finals and Final.
- Created a seed script to populate tournament data.

## 5. Error Handling
- Added handling for Mongoose `VersionError`.
- Concurrent match updates return HTTP `409`.
- Added the `MATCH_CHANGED` error response.

## 6. Testing

<badge color="success">All tests passed</badge>

- Completed the planned testing.
- All tests passed successfully.
- Match bracket generation and winner progression verified.
- Match-related functionality verified.

## 7. Remaining Development Work
- Points-awarding system.
- Points ledger.
- Leaderboard integration.
- Notifications.
- Match correction functionality.
- Additional admin functionality.

## 8. Current Project Status

| Component | Status |
|---|---|
| Match model | Completed |
| Bracket generation | Completed |
| Match service | Completed |
| Match API routes | Completed |
| Cricket seed data | Completed |
| Error handling | Completed |
| Testing | Passed |
| Points system | Pending |
| Leaderboard | Pending |
| Notifications | Pending |

**Overall Progress:** Match management and tournament bracket functionality have been implemented and tested successfully. All tests have passed. The next development phase will focus on points management, leaderboard integration and the remaining administrative features.


Not only frontend. The upload screen and preview display are your frontend teammate's job, but **reading the sheet, checking it and saving the matches is backend work**. We still need to build two routes for that, one to preview and one to confirm, once you have the organisers' sheet format.

Here is today's update to paste into `DEVELOPMENT.md`:

````markdown
## Update: 24 December 2026 (match APIs)

### What changed
- Two match formats: `knockout` (non-sports) and `league` (sports).
- League flow: all teams play each other → top 4 play each other (`super4`) → top 2 play the `final`.
- League ranking is by points (1 per win). If teams are tied at the qualifying cut, the next stage stays empty until the admin creates a tie-breaker match.
- Knockout winners move to the next match automatically.

### Match routes (base path `/api/v1`)
Send requests with cookies (`credentials: 'include'`).

| Method | Path | Who | What it does | Takes |
|---|---|---|---|---|
| GET | `/matches` | Public | List matches by start time | Optional query: `sport`, `category`, `day` (YYYY-MM-DD, IST), `status`, `format`, `stage` |
| GET | `/matches/standings` | Public | League or Super 4 table | Query: `sport`, `category` (required), `stage` (`league` default, or `super4`) |
| GET | `/matches/:id` | Public | One match | Match id |
| POST | `/matches` | Admin | Create a match (also tie-breakers) | Match body below |
| PATCH | `/matches/:id` | Admin | Edit a match, assign a scorer | Any fields of the match body |
| PATCH | `/matches/:id/score` | Admin, assigned scorer | Save a live score; status becomes `live` | `{ "scoreA": 40, "scoreB": 30 }` |
| POST | `/matches/:id/finish` | Admin, assigned scorer | Finish the match | `{ "scoreA": 120, "scoreB": 98, "winnerSide": "A" }` (`winnerSide` needed only if scores are level) |

### Match body (create and edit)
Required on create: `category`, `sport`, `startsAt`. Unknown fields are rejected.

```json
{
  "category": "Sports",
  "sport": "Cricket",
  "format": "league",
  "stage": "league",
  "round": "League",
  "matchNumber": 36,
  "venue": "Ground 1",
  "startsAt": "2026-12-30T10:00:00+05:30",
  "endsAt": "2026-12-30T12:00:00+05:30",
  "sideA": { "departmentCode": "CSE", "teamName": "CSE Strikers" },
  "sideB": { "departmentCode": "IT" },
  "scorerId": "<user id>"
}
```

- `format`: `knockout` (default) or `league`.
- `stage`: `league`, `super4` or `final`. Required for league, not allowed for knockout.
- Knockout linking: `nextMatchId` and `nextSlot` (`A` or `B`), always together.
- A side can also have a `label` (placeholder text).

### Responses
- List returns an array of matches. List and single match do not include `history`.
- Match fields: `id`, the body fields above, `day`, `status` (`scheduled`, `live`, `completed`), `winnerSide`, `winnerDecidedBy` (`score`, `manual`), `scoringStatus`. Each side has `score`, and may have `departmentId`, `label`, `sourceRank`.
- An undecided side has no `departmentCode`; show its `label`.
- Finish returns `{ match, nextMatch, qualified }`. `nextMatch` is null if there is no linked match. `qualified` lists department codes when a league stage is decided, otherwise it is empty.
- Standings rows: `departmentCode`, `departmentId`, `teamName`, `played`, `wins` (= points), `losses`, `scored`, `difference`. Level teams are listed alphabetically; this is display order only.

### Errors
Shape: `{ "error": { "code", "message", "details"? } }`

| Status | Codes |
|---|---|
| 400 | `VALIDATION_ERROR`, `INVALID_ID`, `WINNER_REQUIRED`, `WINNER_MISMATCH`, `UNKNOWN_DEPARTMENT`, `SAME_DEPARTMENT`, `INVALID_SCORER`, `INVALID_LINK` |
| 401 | `NOT_LOGGED_IN`, `SESSION_EXPIRED`, `PASSWORD_REQUIRED` |
| 403 | `FORBIDDEN` |
| 404 | `MATCH_NOT_FOUND` |
| 409 | `MATCH_COMPLETED`, `MATCH_STARTED`, `SIDES_NOT_READY`, `NEXT_MATCH_STARTED`, `SLOT_TAKEN`, `MATCH_CHANGED` |

### Not built yet
- Fixture upload with preview (test data is loaded by seed scripts)
- Correcting a finished match
- Draws
- Department points and leaderboard, live snapshot, notifications
- Admin account management (Tushita)

### Testing
Provided tests passed. Scorer login, tie-breakers and knockout on a real database still need checking.
````

## Update: 25 December 2026 (fixture import)

Admin only. Read the CSV file in the browser (`await file.text()`) and send it as `{ "csv": "..." }` (max 100 KB).

| Method | Path | What it does | Returns |
|---|---|---|---|
| POST | `/api/v1/fixtures/preview` | Checks the sheet, saves nothing | `valid`, `errors` (`row`, `message`), `summary`, `matches` |
| POST | `/api/v1/fixtures/import` | Checks again and saves all matches | `imported`, `summary` |

- A bad sheet on import returns 400 `INVALID_SHEET`, with row errors in `details`.
- Enable "Confirm" only when `valid` is true, and disable it after one click.
- Match ids in the preview are temporary.


Update: 28 December 2026 (leaderboard, points and snapshot cache)
Finished matches now award department points. A public snapshot endpoint serves the leaderboard plus live / recent / upcoming matches from an in-memory cache with ETag support.
Points values (placeholders)
Defined in src/config/points.js:

























Stage / formatPoints for a winleague2super45knockout10final20
Every win counts (including tie-breakers). Scores themselves do not contribute to points — only the fixed stage value is awarded. Ask the organisers for the real values and whether tie-breaker matches should earn department points.
New files

src/config/points.js — WIN_POINTS table
src/models/PointsEntry.js — ledger of awarded points (unique on match + reason + revision)
src/services/pointsService.js — awardWin, recalculateTotals, getLeaderboard
src/utils/cache.js — simple versioned memory cache with max age and ETag
src/services/snapshotService.js — builds and caches the public snapshot
src/routes/leaderboard.js — snapshot, leaderboard and admin recalculate routes
scripts/rebuildPoints.js — one-time rebuild of points from already-finished matches
src/routes/devLeaderboardTest.js — development-only test page at /dev/leaderboard

Changes to existing files

src/services/matchService.js — finishMatch now calls awardWin inside the same transaction and sets scoringStatus: scored
src/routes/index.js — mounts leaderboard routes; invalidates the snapshot cache on any successful non-GET request
src/app.js — mounts devLeaderboardTest when NODE_ENV !== 'production'

New endpoints





























MethodPathWhoReturnsGET/api/v1/snapshotPublic{ leaderboard, live, recent, upcoming } (ETag + Cache-Control: no-cache)GET/api/v1/leaderboardPublicRanked array: rank, id, name, code, totalPointsPOST/api/v1/leaderboard/recalculateAdminRecalculates totals from the points ledger and returns the leaderboard

Poll /snapshot every 10 seconds. The browser handles ETag caching (304 when unchanged).
Pause polling when the tab is hidden.
Departments on equal points share a rank.
Notifications are not in the snapshot yet.

How to rebuild historical points
Bashnode scripts/rebuildPoints.js
Run once after deploying this change (or after changing the points table / a --reset). Blocked in production.
Development test page
Open http://localhost:4000/dev/leaderboard (requires NODE_ENV=development).

Sign in as admin first via /dev/google-test.
Buttons: Refresh now, Finish next match (writes to DB), Recalculate totals.
The page polls the snapshot every 10 s and shows 304 vs 200 behaviour.

To confirm the cache is reading the database only when needed, temporarily add console.log('Snapshot read from database'); as the first line of loadSnapshot in snapshotService.js, then watch the terminal while using the test page.
Note on league points
A finished league match awards 2 points to the winning department (see table above). Match scores (e.g. 8–5) only decide the winner; they are not added to totalPoints.


## Update: 29 December 2026 (notifications)

| Method | Path (under `/api/v1`) | Who | What it does |
|---|---|---|---|
| GET | `/notifications` | Public | Latest 50 |
| GET | `/notifications/unread` | Signed in | `{ count }` for the badge |
| POST | `/notifications/seen` | Signed in | Marks all as seen |
| POST | `/notifications` | Admin | Announcement: `title`, `message`, optional `link` |
| DELETE | `/notifications/:id` | Admin | Deletes one (204) |

- Fields: `id`, `type` (`result`, `final`, `announcement`), `title`, `message`, `link`, `createdAt`.
- `/snapshot` now includes the latest 20 as `notifications`.


## 30 December 2026 — Final Backend Testing & Admin Management Coordination

### 1. Backend End-to-End Testing
- Introduced `scripts/e2eTest.js` to perform end-to-end testing through actual backend API routes.
- Tests run against a separate MongoDB database (`euphoria_e2e`) to avoid affecting existing development data.
- Covered the following functionality:
  - Department creation and retrieval.
  - Authentication and role-based access restrictions.
  - Fixture CSV preview and import.
  - Knockout match scoring and bracket progression.
  - Scorer assignment and live score updates.
  - League standings and qualification.
  - Super 4 progression and final qualification.
  - Leaderboard point calculations and recalculation.
  - Snapshot caching and ETag-based 304 responses.
  - Notifications, unread counts and deletion.

### 2. League Qualification Bug — Resolved
- Initial E2E testing reported 33/34 passing tests.
- Identified an issue where Super 4 fixtures were partially populated despite a tie for the final qualifying position.
- Updated `src/services/leagueService.js` to prevent qualification when teams are tied on wins at the qualification cutoff.
- Removed score difference as a qualification tiebreaker.
- Qualification now waits for an explicit resolution rather than automatically favouring a team.
- Reran the complete E2E test suite after applying the correction.

**Final E2E Test Result: 34/34 PASSED (0 FAILURES).**

- Department management: Passed.
- Authentication and role-based access: Passed.
- Fixture import: Passed.
- Knockout progression and scoring: Passed.
- League and Super 4 progression: Passed.
- Leaderboard and point recalculation: Passed.
- Snapshot caching: Passed.
- Notifications: Passed.

### 3. Authentication & Role-Based Middleware
- Confirmed the shared authentication and authorization middleware:
  - `requireLogin`
  - `requireRole`
- Admin routes must use:
  `router.use(requireLogin, requireRole(ROLES.ADMIN))`
- Role authorization must use the database-backed user role.
- Admins inherit scorer permissions through the shared match authorization logic.
- No separate scoring middleware is required for administrators.

### 4. Admin Management — Tushita's Task
- Admin management is being implemented separately, covering:
  - Listing and inspecting user accounts.
  - Creating scorer accounts.
  - Switching between viewer and scorer roles.
  - Resetting passwords.
  - Permanently deleting user accounts.
- All account-management endpoints must be restricted to authenticated administrators.
- Admin account creation and admin role promotion must not be exposed through APIs.
- Passwords must use the existing hashing and verification implementation.
- API responses must never expose password hashes or authentication secrets.
- Implementation must follow existing Zod validation, AppError handling and service/route separation.

### 5. Permanent Account Deletion — Pending Team Decision
- Permanent deletion must remove the selected user record from MongoDB.
- The handling of historical references has not yet been finalised.
- References requiring consideration include:
  - `scorerId` on matches.
  - `createdBy` references.
  - Historical audit/history references such as `history.by`.
- The preferred direction is to preserve historical attribution and avoid corrupting existing records.
- A specific reference-retention or snapshot strategy must be agreed upon before implementing deletion.
- No cascading deletion policy should be assumed without team approval.

### 6. Retired Features & Project Scope
- The old student registration, captain-registration, Event and Team workflows remain outside the current Euphoria implementation scope.
- Existing legacy Event/Team code is retained and must not be unnecessarily removed or extended.
- Current development remains focused on fixtures, matches, scoring, department points, leaderboard, notifications and admin management.

### 7. Pending Verification

- Manually verify Google authentication, password-step authentication and logout.
- Complete and test Tushita's admin-management implementation.
- Finalise historical-reference handling for permanent account deletion.
- Verify the final API request/response documentation for frontend integration.

## 31 December 2026 — Admin Management & Regression Testing

**Implemented by:** Tushita Prashant Patil  
**Status:** Implemented, tested and merged into main (PR #1)

### 1. Admin Account Management

Implemented six admin-only account management APIs covering:

- Listing and retrieving individual user accounts.
- Creating scorer accounts with validated credentials.
- Changing roles between viewers and scorers.
- Resetting passwords for administrators and scorers.
- Permanently deleting accounts while preserving historical attribution.

### 2. API Endpoints

All endpoints use the `/api/v1` base path and require an authenticated admin session.

| Method | Endpoint | Request Body | Success |
|---|---|---|---|
| GET | `/admin/users` | None | 200 — List of users sorted by name |
| GET | `/admin/users/:id` | None | 200 — Individual user |
| POST | `/admin/users/scorers` | `{ name, email, password }` | 201 — Created scorer |
| PATCH | `/admin/users/:id/role` | `{ role: "scorer", password }` or `{ role: "viewer" }` | 200 — Updated user |
| PATCH | `/admin/users/:id/password` | `{ password }` | 200 — Updated user |
| DELETE | `/admin/users/:id` | None | 204 — No content |

User responses include safe fields only:
`id`, `name`, `email`, `role`, `picture` (when available), `createdAt` and `updatedAt`.

### 3. Authentication and Authorization

- Reused the existing `requireLogin` and `requireRole(ROLES.ADMIN)` middleware.
- Role authorization uses the database-backed user role.
- Reused the existing Google authentication and password verification flow.
- Passwords are hashed using the existing User model implementation.
- Password hashes and authentication secrets are excluded from API responses.
- Strict Zod validation rejects unknown fields and invalid request data.
- Passwords must contain 10–200 characters and cannot consist entirely of whitespace.
- Admin creation and promotion to admin are prohibited through the APIs.

### 4. Role Transitions and Password Management

- Viewer to scorer requires an initial password and enables the additional password verification step.
- Scorer to viewer removes the stored password hash and restores Google-only authentication.
- Existing viewer sessions cannot bypass password verification after promotion.
- Password resets are supported for admin and scorer accounts.
- Viewer password resets and unsupported role transitions are rejected.

### 5. Permanent Account Deletion

Implemented permanent account deletion using MongoDB transactions.

- Permanently removes the selected user record from MongoDB.
- Preserves the user's name and role at deletion through historical identity snapshots.
- Stores completed match scorer attribution in `scorerSnapshot`.
- Stores individual score history attribution in `history[].bySnapshot`.
- Removes corresponding user references after preserving attribution.
- Excludes identity snapshots from standard match JSON responses.
- Blocks deletion of scorers assigned to scheduled or live matches until reassignment.
- Blocks deletion of accounts referenced by `Event.createdBy` or `Team.registeredBy`.
- Preserves match results, score history, points ledger entries, notifications and bracket progression.
- Rolls back changes if any operation within the deletion transaction fails.
- No soft deletion, account disabling or cascade deletion introduced.

### 6. Match Service Updates

Added transactional safeguards to the existing match service to handle concurrent account deletion and scoring operations.

Updated functions:

- `saveMatch()` — Scorer assignment and reassignment.
- `updateScore()` — Live score updates and scorer verification.
- `finishMatch()` — Account verification during match completion.
- `lockParticipant()` — Coordinates account writes with concurrent deletion operations.

Existing scoring, winner calculation, points allocation, notification and bracket progression workflows were retained.

### 7. Error Handling

Reused the existing AppError implementation and centralized error handler.

| HTTP Status | Error Code | Description |
|---|---|---|
| 400 | `INVALID_ID` | Invalid account ID |
| 400 | `VALIDATION_ERROR` | Invalid request data |
| 400 | `SAME_ROLE` | Account already has the requested role |
| 400 | `PASSWORD_RESET_NOT_ALLOWED` | Password reset attempted for an unsupported account |
| 401 | `NOT_LOGGED_IN` | Authentication required |
| 403 | `FORBIDDEN` | Insufficient permissions |
| 403 | `ROLE_CHANGE_FORBIDDEN` | Unsupported account role transition |
| 404 | `NOT_FOUND` | Account does not exist |
| 409 | `DUPLICATE_ENTRY` | Email already registered |
| 409 | `ACCOUNT_LINKED` | Account linked to legacy Event or Team records |
| 409 | `SCORER_ASSIGNED` | Scorer assigned to an unfinished match |
| 409 | `ACCOUNT_CHANGED` | Account changed during processing |
| 409 | `ROLE_CHANGE_CONFLICT` | Concurrent account modification during role change |
| 409 | `PASSWORD_RESET_CONFLICT` | Concurrent account modification during password reset |

### 8. Files Added and Modified

New files:

- `src/routes/admin.js`
- `src/services/adminService.js`
- `src/services/deleteUser.js`

Modified files:

- `src/routes/index.js`
- `src/models/Match.js`
- `src/services/matchService.js`

No changes were made to the retired Event/Team registration workflow, dependencies or environment configuration.

### 9. Testing and Verification

Completed unit, database integration, concurrency and regression testing.

Verified:

- Admin authentication and role-based access restrictions.
- Scorer creation and duplicate email rejection.
- Password hashing, validation and reset.
- Viewer/scorer role transitions.
- Google sign-in and password-step authentication.
- Session protection following role promotion.
- Permanent account deletion and subsequent account lookup.
- Historical identity preservation.
- Transaction rollback.
- Concurrent scoring, assignment and account deletion.
- Scorer reassignment during live matches.
- Continued scoring after deletion of a previous scorer.
- Match completion and automatic winner progression.
- Department points, ledger and notification preservation.
- Duplicate match completion prevention.

All 10 additional admin-management test scripts passed successfully.

Testing scripts were organized under `backend/scripts/admin-tests/` on the `test/admin-management` branch, with configurable database isolation through `ADMIN_TEST_DB` and a dedicated testing README.

### 10. Backend End-to-End Regression Testing

Reran the existing backend E2E suite after integrating the admin-management implementation.

| Component | Result |
|---|---|
| Departments and access control | Passed |
| Fixture preview and import | Passed |
| Knockout progression and scoring | Passed |
| League qualification | Passed |
| Super 4 and final progression | Passed |
| Leaderboard and points recalculation | Passed |
| Snapshot caching and ETag handling | Passed |
| Notifications | Passed |

**Final E2E result: 34/34 passed, 0 failures.**


## Update: 31 December 2026 (admin accounts and final testing)

### Added: account management (admin only, base path `/api/v1`)

| Method | Path | What it does | Takes |
|---|---|---|---|
| GET | `/admin/users` | List accounts | |
| GET | `/admin/users/:id` | One account | |
| POST | `/admin/users/scorers` | Create a scorer (201) | `name`, `email`, `password` |
| PATCH | `/admin/users/:id/role` | Switch between viewer and scorer | `{ "role": "scorer", "password": "..." }` or `{ "role": "viewer" }` |
| PATCH | `/admin/users/:id/password` | Reset an admin or scorer password | `password` |
| DELETE | `/admin/users/:id` | Delete an account (204) | |

- Passwords need 10 to 200 characters.
- Accounts are returned as `id`, `name`, `email`, `role`, `picture`, `createdAt`, `updatedAt`.
- To make an existing viewer a scorer, change the role; creating them again returns `DUPLICATE_ENTRY`.
- A scorer with unfinished matches cannot be deleted. Reassign those matches first.
- Deleting a scorer keeps their name in the stored score history.
- Admins cannot delete their own account.
- Error codes: `NOT_FOUND`, `SAME_ROLE`, `ROLE_CHANGE_FORBIDDEN`, `ROLE_CHANGE_CONFLICT`, `PASSWORD_RESET_NOT_ALLOWED`, `PASSWORD_RESET_CONFLICT`, `SCORER_ASSIGNED`, `ACCOUNT_LINKED`, `ACCOUNT_CHANGED`, `CANNOT_DELETE_SELF`, `DUPLICATE_ENTRY`.

### Changes to earlier notes
- `/snapshot` includes the latest 20 `notifications`.
- **Correcting a finished match is dropped for now.** Finished results cannot be edited, so the frontend should ask for confirmation before finishing a match.

### Testing
`node scripts/finalTest.js`: 52 of 52 end-to-end checks and 11 of 11 test files passed. Google sign-in and the frontend are not covered. Never run tests in production.

### Not built
- Correcting finished matches (dropped for now)
- Audit log
- Draws
- Email

### Before deploying
- [ ] Check Google sign-in and passwords by hand, including on a phone
- [ ] Limit password attempts by account, not by shared IP
- [ ] Add `"type": "module"` and a `start` script to `package.json`
- [ ] Remove the `/dev` test routes and set `NODE_ENV=production`
- [ ] Set `CLIENT_ORIGIN` and settle the cookie/proxy setup
- [ ] Load test and back up the database

### Waiting on organisers
- Points values, and whether tie-breakers earn points
- Fixture sheet columns (current ones are assumed)
- Whether matches can end in a draw