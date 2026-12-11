# Afterhours

[Open the live demo](https://afterhours-production-82b107bd.up.railway.app) · [Open the admin sandbox](https://admin-sandbox-production.up.railway.app/#box-office) · [Read the test report](docs/test-report.md) · [Interview walkthrough](docs/INTERVIEW.md) · [Open the AI chat records](prompts/)

Afterhours is a responsive event booking app for concerts, conferences, sports and theatre. Visitors can browse and filter the lineup. Signed-in customers can reserve tickets, view booking references and cancel before the event starts. The Box office gives administrators control over listings and ticket inventory.

## Reviewer quick-start

1. **Try all admin controls.** Open the [hosted admin sandbox](https://admin-sandbox-production.up.railway.app/#box-office), sign in with the sandbox administrator below, then use **Add event**, **Edit**, **Add seats** and **Delete**. **Reset demo** restores the sample events. Changes to listings and bookings are shared within this sandbox and are cleared on restart or reset.
2. **Try booking and cancellation.** [Open the main live app](https://afterhours-production-82b107bd.up.railway.app) and create a customer account. Book **Night Signal**, then use **My bookings** to view or cancel the reservation.
3. **Inspect live inventory.** Open the [main app’s Box office](https://afterhours-production-82b107bd.up.railway.app/#box-office) with the read-only reviewer account below.

| Hosted account | Email | Password |
| --- | --- | --- |
| Sandbox administrator | `sandbox-admin@afterhours.test` | `afterhours-sandbox-demo` |
| Main app reviewer | `box-office-review@afterhours.test` | `afterhours-review-demo` |

The sandbox runs on a separate Railway service with its own disposable SQLite database and signing key. The main app keeps customer reservations on its persistent volume.

## Screenshots

### Desktop

[![Full desktop event discovery page](docs/screenshots/discover-desktop.png)](docs/screenshots/discover-desktop.png)

[Full checkout preview](docs/screenshots/ticket-checkout.png) · [Full booking history](docs/screenshots/my-bookings.png) · [Full admin sandbox](docs/screenshots/admin-sandbox-desktop.png) · [Local administrator Box office](docs/screenshots/box-office.png)

### Mobile

<a href="docs/screenshots/discover-mobile.png"><img src="docs/screenshots/discover-mobile.png" width="230" alt="Full mobile event discovery page" /></a>
<a href="docs/screenshots/ticket-checkout-mobile.png"><img src="docs/screenshots/ticket-checkout-mobile.png" width="230" alt="Mobile ticket checkout" /></a>
<a href="docs/screenshots/admin-sandbox-mobile.png"><img src="docs/screenshots/admin-sandbox-mobile.png" width="230" alt="Full mobile admin sandbox with event management controls" /></a>

[Mobile read-only Box office](docs/screenshots/box-office-mobile.png) · [Visual design and accessibility settings](docs/DESIGN.md)

## Run locally

Prerequisite: Node.js 22.18 or later with npm. Node includes the SQLite driver. The project also runs on Node.js 24 LTS.

```sh
npm ci
npm run seed
npm run build
npm start
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000) for the frontend and API on one server. The seed command creates the database at `data/afterhours.sqlite` and adds four sample events with upcoming dates. Re-running the seed leaves existing listings and bookings in place.

| Local demo role | Email | Password |
| --- | --- | --- |
| Customer | `demo@afterhours.test` | `afterhours-demo` |
| Administrator | `admin@afterhours.test` | `afterhours-admin` |

These accounts are fixtures for local assessment review. To see the full customer flow, book two tickets for **Night Signal**, open **My bookings**, then cancel the reservation. In **Box office**, add seats to **The Velvet Hour** and return to **Discover** to see it become bookable.

### Development

Run these commands in separate terminals after `npm ci` and `npm run seed`.

```sh
npm run dev:api
npm run dev
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173). Vite proxies `/api` to Express at port 3000. To override local configuration, copy `.env.example` to `.env`. A stable `JWT_SECRET` of at least 32 characters keeps sessions valid across local server restarts. The server uses an ephemeral signing key by default. With `NODE_ENV=production`, a configured key is required and demo seeding is disabled.

## Hosted demo setup

Deploy one Railway service with a fresh volume mounted at `/data`. Railpack detects `npm run build` and `npm start`. Set the health check path to `/api/catalog` if you enable health checks in the dashboard. Set `DATABASE_PATH=/data/afterhours.sqlite`, `HOST=0.0.0.0`, `NODE_ENV=production` and `RAILPACK_NODE_VERSION=22`. Set a random `JWT_SECRET` of at least 32 characters and supply `ADMIN_EMAIL` and a private `ADMIN_PASSWORD` of at least 12 characters in the service variables.

At startup, Railway supplies `RAILWAY_VOLUME_MOUNT_PATH`, which triggers hosted seeding. The hosted seed checks that the database file is inside the mounted volume. It adds the sample events and the configured admin. Set `ENABLE_REVIEWER_LOGIN=1` to seed the public read-only reviewer account. Reviewers can register their own customer accounts to book tickets. Subsequent starts reuse the same data. I verified this by booking through the public API, restarting the service in Railway, and checking that the booking, its price, the session and the seat count persisted. [Railway volume documentation](https://docs.railway.com/volumes)

### Hosted admin sandbox setup

Deploy the same project to a second Railway service without a volume. Set `ADMIN_SANDBOX=1`, `HOST=0.0.0.0`, `NODE_ENV=production`, `RAILPACK_NODE_VERSION=22`, and a separate random `JWT_SECRET`. The application creates a private temporary SQLite database and seeds the public sandbox administrator. The reset endpoint is available only on this service and requires its administrator role.

## Architecture and business rules

- **React, TypeScript and Tailwind** power the discovery, booking and admin screens. Events display in IST and prices in INR. The interface includes a sold-out state, explicit cancellation confirmation and keyboard focus restoration for dialogs.
- **Express and SQLite** own validation, event-code uniqueness, role checks and booking state. The database stores prices as integer paise, timestamps in UTC and password hashes derived with scrypt. An eight-hour JWT identifies the signed-in user, and the server checks the current role in the database.
- **Booking and cancellation transactions** acquire SQLite’s write lock before reading inventory or status. A successful booking updates availability and records the original total in the same transaction. A cancelled booking stays in history and returns inventory exactly once. The web checkout sends its displayed unit price and saves a request key. A retry with the same inputs returns the original confirmation, even if the event sold out or the listed price changed. A fresh request at a stale price requires a new confirmation.
- **Event deletion** removes the listing from discovery and retains the event row for existing reservations. Owners can still cancel those reservations before the event starts. Older events are omitted from discovery and remain visible to administrators.
- **Review scope** covers reservations. The demo does not charge a payment method or send tickets by email.

## API overview

All paths start with `/api`. Protected routes take `Authorization: Bearer <token>`. Errors return `{ "error": "…" }`.

| Method and path | Access | Purpose |
| --- | --- | --- |
| `POST /auth/register` | Public | Create a customer and return `{user, token}` |
| `POST /auth/login` | Public | Return the user and session token |
| `GET /catalog` | Public | Preview and filter upcoming public listings |
| `GET /events` | Signed in | List upcoming events |
| `GET /events/search` | Signed in | Search upcoming events using the query below |
| `POST /events` | Admin | Create an event |
| `PUT /events/:id` | Admin | Update event fields |
| `DELETE /events/:id` | Admin | Remove a listing |
| `POST /events/:id/book` | Signed in | Book with `{ "tickets": 2 }`. Send an `Idempotency-Key` header for retry safety. |
| `POST /events/:id/add-seats` | Admin | Restock with `{ "seats": 50 }` |
| `GET /bookings/me` | Signed in | List the current user’s bookings |
| `POST /bookings/:id/cancel` | Booking owner | Cancel a confirmed reservation before start time |
| `GET /admin/events` | Admin or reviewer | List active listings, including started events |

Event creation accepts `code`, `name`, `venue`, `category`, `startsAt`, `priceMinor` and `seats`. The supported categories are `concert`, `conference`, `sports` and `theatre`. Send an ISO 8601 timestamp with an explicit timezone for `startsAt`. The response reports `seatsAvailable`.

For checkout retries, reuse the same `Idempotency-Key` and request body. Keys are scoped to the signed-in account. The API retains a successful receipt, and a replay returns its original HTTP 201 response. Reusing a key for another event, quantity or quoted price returns HTTP 409. Booking history shows the current status if the original reservation was later cancelled.

The search and catalog routes accept `q` (name or venue), `name`, `venue`, `category`, `dateFrom`, `dateTo`, `minPrice` and `maxPrice`. Price bounds use rupees and are inclusive. Date-only bounds represent whole UTC days. The browser sends explicit IST offsets for dates selected in the filters.

## Tests and development history

```sh
npm test
npm run coverage
npx playwright install chromium
npm run test:e2e
npx playwright install firefox webkit
npm run test:e2e:cross-browser
```

The API suite uses temporary on-disk databases and real HTTP requests. Playwright runs against the built app and a fresh seeded database. Chromium runs the full browser suite. Firefox and WebKit each run the booking, interrupted-checkout retry and mobile reviewer flows. Set `PLAYWRIGHT_CHANNEL=chrome` in your shell to use an installed Chrome browser. Set `UPDATE_SCREENSHOTS=1` to regenerate the review screenshots during browser tests.

See the [test report](docs/test-report.md) for results and coverage. The Git history begins with the failing HTTP contract, then records the implementation that made it pass and the extraction of event validation and search. Later test-first cycles cover stale checkout prices, reviewer permissions, and checkout replays. The first commit is dated December 11, 2026, after the assessment arrived.

| Phase | Commit subject | What to verify |
| --- | --- | --- |
| Red | `test: specify the ticket booking API (red)` | The HTTP contract fails before the API module exists. |
| Green | `feat: implement the booking API against SQLite (green)` | The HTTP scenarios pass with authentication and database transactions. |
| Refactor | `refactor: move event validation and search out of the API router` | Validation and catalog queries move into a separate module while the tests stay green. |
| Second red-green cycle | `test: expose stale checkout and inventory overflow (red)`, then `fix: preserve confirmed inventory and reject stale prices (green)` | Stale prices leave inventory untouched and admin inventory changes preserve space for cancellations. |

## My AI Usage

I used OpenAI Codex in this project to turn the assessment into test cases, build the TypeScript API and SQLite schema, implement the React interface, and run browser and API verification. I used built-in OpenAI ImageGen within Codex to create and refresh the four fictional event photographs. Codex did substantial implementation work, including writing the test and application code and preparing this documentation. For the interface revision, I used Firecrawl to review the supplied glass references and Playwright to check the new layout and reduced-motion behavior. The AI-assisted commits include a co-author trailer.

The workflow that helped most was using executable tests as feedback. The browser tests caught a keyboard-focus bug after dismissing a dialog, and the API tests exposed two booking edge cases before the corresponding fixes. Those checks made it possible to verify outcomes that screenshots alone could not show, especially whether inventory is decremented once and restored once.

The original user-facing Codex chat records for this implementation are in [prompts/](prompts/). Personal information and local paths are redacted.
