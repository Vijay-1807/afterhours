# Test report

Verified on December 11, 2026 using Node.js 22.19.0 and Playwright on Windows.

| Check | Command | Result |
| --- | --- | --- |
| API integration | `npm test` | 17 passed, 0 failed |
| API coverage | `npm run coverage` | 96.86% lines, 84.70% branches, 98.25% functions |
| Type check and production build | `npm run build` | Passed |
| Chromium end-to-end | `npm run test:e2e` | 7 passed, 0 failed |
| Firefox and WebKit core flows | `npm run test:e2e:cross-browser` | 3 passed per engine, 0 failed |
| Live Railway restart | Register, book, restart, retrieve booking, cancel | Passed on the persistent volume |
| Railway retry after restart | Submit checkout, restart, replay the same key, cancel | Original receipt returned, one seat consumed, seat restored on cancellation |
| Live reviewer access | Open Box office at 390 px and check API permissions | Passed · inventory visible, booking and seat changes denied |
| Live admin sandbox | Add, Edit, Add seats, Delete, Reset at 390 px | Passed. Main event IDs and seat counts were unchanged. |
| Matching demo sign-in | Sign in as demo administrator and customer locally and on Railway. Exercise guest browsing, event changes, booking and cancellation. | Passed. The main Railway app rejected the demo admin login and token. |
| Local preview | `GET /` and `GET /api/catalog` | HTTP 200, four seeded events |

## API integration scenarios

1. Credential validation, normalized email, account uniqueness and password protection.
2. Authentication of event and booking routes. Customer requests to administrator routes are denied.
3. Event code uniqueness on creation and update.
4. Combined search by name, venue, category, dates and price. Started events are excluded.
5. Confirmed booking totals, per-user isolation and persistence after the database is reopened.
6. Invalid quantities, insufficient inventory and started events leave inventory untouched.
7. Concurrent requests for the last seat produce exactly one booking.
8. Ownership and time restrictions on cancellation. Concurrent cancellation returns inventory once.
9. Admin restocking and event removal. Booking history survives event removal.
10. A stale checkout price is rejected without consuming inventory.
11. Admin inventory changes cannot prevent confirmed tickets from being returned.
12. The public reviewer can inspect the Box office and is denied event changes and bookings.
13. A receipt can be replayed after the response is lost and the final seat is sold.
14. Matching concurrent requests share a receipt. Conflicting and malformed keys leave inventory untouched, and different customers use separate key scopes.
15. The sandbox supports guest discovery, the shared demo logins, customer checkout, and administrator management and reset without changing the main database.
16. Hosted seeding rejects missing or default admin credentials and a database outside the mounted volume.
17. Repeated hosted seeding creates one configured admin and four events without a shared customer login.

Coverage includes the API router, catalog validation and search, SQLite transaction functions, and authentication.

## Browser scenarios

1. Desktop discovery, text search, category and price filters, and disabled sold-out booking.
2. Account registration, two-ticket checkout, booking confirmation, owner cancellation, and sign-out.
3. Admin sign-in, event creation, edit, restocking, and deletion.
4. Mobile viewport at 390 × 844 pixels. Discovery and filters fit horizontally, Escape closes the dialog, and keyboard focus returns to the filter button.
5. Favicon and lens assets, glass and high-contrast settings, reduced motion, and overflow checks at 320, 680, 768 and 1024 pixels.

6. Mobile reviewer sign-in, read-only inventory, and hidden edit controls.
7. Lost checkout response after the final seat commits. The browser reloads, resumes the request, and confirms there is exactly one booking.

Firefox and WebKit ran the booking and cancellation, mobile reviewer, and lost-response retry scenarios. WebKit here means the Playwright browser engine.

Browser tests use a new seeded database and the built frontend served by Express. The screenshots in the README came from these browser runs.

Hosted-mode smoke testing used a temporary mounted directory and confirmed the same booking and seat count after a service restart.

On the [live Railway deployment](https://afterhours-production-82b107bd.up.railway.app), the recorded booking, ticket total, signed-in session and reduced seat count survived a confirmed restart. Cancelling the test booking restored the seat.

On the retry-enabled deployment, Railway logged a fresh startup between the first checkout and the replay. The same request key still returned the original booking reference, booking time and total. The account had one reservation and one seat was deducted until cancellation.

The [hosted admin sandbox](https://admin-sandbox-production.up.railway.app/#box-office) passed the complete management flow in a 390-pixel browser. The main service denied the sandbox login and token, and returned the same catalog before and after the sandbox changes. Both services returned the same four refreshed artwork files.
