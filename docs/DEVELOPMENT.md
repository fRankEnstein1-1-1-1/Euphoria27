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