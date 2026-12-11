# Interview walkthrough

## A 90-second demo

1. Open [the hosted demo](https://afterhours-production-82b107bd.up.railway.app) and show the event filters, the sold-out listing, and the running checkout total.
2. Book one ticket for Night Signal with a personal customer account. Open My bookings and show the booking reference and original total. Cancel and check that the seat is available again.
3. Open the [Box office](https://afterhours-production-82b107bd.up.railway.app/#box-office) with the public reviewer account from the README. For a live demo of Add event, Edit, Add seats, and Delete, sign in to the [admin sandbox](https://admin-sandbox-production.up.railway.app/#box-office) with the same demo administrator credentials used locally. Reset demo restores the sample listings.
4. Open the booking tests and explain the cases below. Mention that Codex helped implement and test the system, and point to the saved chat records and the README AI disclosure.

## Two customers want the last seat

The booking handler begins a SQLite write transaction before reading availability. The first request locks writes, sees one seat, decrements the count, and inserts its booking. The second request reads the updated zero-seat inventory when it acquires the lock and returns a conflict. The test fires both requests together with independent users and expects one success and one conflict.

[Booking handler](../server/app.ts) · [SQLite transaction](../server/database.ts) · [HTTP tests](../test/api.test.ts)

## A cancellation returns seats once

The cancellation handler reads the booking with the signed-in user ID in the query. Within the same write transaction, it checks ownership, confirmation status, and whether the event has started. It marks the booking cancelled and restores the seats together. A concurrent duplicate sees the cancelled status and cannot return inventory again. The test checks the denied non-owner attempt and the exact inventory after competing calls.

[Cancellation handler](../server/app.ts) · [Cancellation tests](../test/api.test.ts)

## The server booked a ticket, but the browser lost the response

The browser saves a checkout key with the exact ticket count and quoted price for that event. SQLite commits the key, booking, and inventory change together. Retrying with the same key and inputs returns the original booking reference and total, even when that purchase took the final seat. The browser test lets the server commit, drops the response, reloads the page, and verifies that resuming the request creates only one booking. Reusing a key with different inputs returns a conflict.

[Checkout form](../src/forms.tsx) · [Browser retry test](../test/browser/flows.spec.ts)

## What the Railway restart proved

The test booked through the public API, restarted the Railway service, and observed a fresh process startup in the logs. The same signed-in customer could still retrieve the booking with its original reference and total. The inventory remained reduced until cancellation restored the seat. SQLite lives at `/data/afterhours.sqlite` on a persistent volume, and a stable signing key preserves sessions across starts.

[Deployment test report](test-report.md)

## Trade-offs to discuss

SQLite fits a single hosted service and gives this kata an explicit transaction boundary. A busier system would need traffic and lock-contention measurements before changing its database topology. The hosted reviewer account is scoped to read-only access on the main app. The writable sandbox serves the same controls from a temporary database on a separate Railway service. Its own signing key prevents a sandbox token from authenticating to the main application.
