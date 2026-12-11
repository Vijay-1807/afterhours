import express, { type ErrorRequestHandler } from 'express';
import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { demoAccounts } from './demo-accounts.ts';
import { ApiError, transaction, withUnique } from './database.ts';
import { authenticate, createUser, requireAdmin, requireBookingAccess, requireBoxOffice, requireUser, session } from './security.ts';
import { eventColumns, eventInput, upcoming, whole, type Event } from './catalog.ts';

type Options = { secret: string; clock?: () => Date; logger?: (error: unknown) => void; staticDir?: string; resetSandbox?: () => void };

export function createApp(db: DatabaseSync, options: Options) {
  const app = express();
  const api = express.Router();
  const now = () => (options.clock?.() ?? new Date()).toISOString();
  const userOnly = requireUser(db, options.secret);
  app.disable('x-powered-by');
  app.use('/api', api);
  api.use(express.json({ limit: '16kb' }));

  api.get('/demo-accounts', (_req, res) => {
    res.json({ accounts: options.resetSandbox ? demoAccounts : [] });
  });

  api.post('/auth/register', async (req, res) => {
    res.status(201).json(session(await createUser(db, req.body ?? {}), options.secret));
  });
  api.post('/auth/login', async (req, res) => {
    res.json(session(await authenticate(db, req.body ?? {}), options.secret));
  });

  // Visitors can preview the public listings. The assessment's event routes require authentication.
  api.get('/catalog', (req, res) => res.json({ events: upcoming(db, now(), req.query) }));
  api.use(['/events', '/bookings', '/admin'], userOnly);
  api.use('/bookings', requireBookingAccess);
  api.get('/events', (_req, res) => res.json({ events: upcoming(db, now(), {}) }));
  api.get('/events/search', (req, res) => res.json({ events: upcoming(db, now(), req.query) }));
  const resetSandbox = options.resetSandbox;
  api.get('/admin/events', requireBoxOffice, (_req, res) => {
    const events = db.prepare(`SELECT ${eventColumns} FROM events WHERE deleted_at IS NULL ORDER BY starts_at, id`).all();
    res.json({ events, sandbox: Boolean(resetSandbox) });
  });
  if (resetSandbox) {
    api.post('/admin/sandbox/reset', requireAdmin, (_req, res) => {
      resetSandbox();
      res.status(204).end();
    });
  }

  function findEvent(id: string) {
    const event = db.prepare(`SELECT ${eventColumns} FROM events WHERE id = ? AND deleted_at IS NULL`).get(id) as Event | undefined;
    if (!event) throw new ApiError(404, 'This event is unavailable.');
    return event;
  }

  function checkSeatCapacity(id: string, seatsAvailable: number) {
    const { reserved } = db.prepare(`SELECT COALESCE(SUM(tickets), 0) AS reserved
      FROM bookings WHERE event_id = ? AND status = 'confirmed'`).get(id)!;
    if (seatsAvailable > Number.MAX_SAFE_INTEGER - Number(reserved)) {
      throw new ApiError(409, 'Total seats including confirmed tickets would exceed the supported limit.');
    }
  }

  api.post('/events', requireAdmin, (req, res) => {
    const event = { id: randomUUID(), ...eventInput(req.body ?? {}) };
    withUnique('This event code is already in use.', () => {
      db.prepare(`INSERT INTO events (id, code, name, venue, category, starts_at, price_minor, seats_available)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(event.id, event.code, event.name, event.venue, event.category,
        event.startsAt, event.priceMinor, event.seatsAvailable);
    });
    res.status(201).json(event);
  });

  api.put('/events/:id', requireAdmin, (req, res) => {
    const result = transaction(db, () => {
      const id = req.params.id;
      const event = eventInput(req.body ?? {}, findEvent(id));
      if (req.body?.seats !== undefined) checkSeatCapacity(id, event.seatsAvailable);
      withUnique('This event code is already in use.', () => {
        db.prepare(`UPDATE events SET code = ?, name = ?, venue = ?, category = ?, starts_at = ?,
          price_minor = ?, seats_available = ? WHERE id = ?`).run(event.code, event.name, event.venue,
          event.category, event.startsAt, event.priceMinor, event.seatsAvailable, id);
      });
      return { id, ...event };
    });
    res.json(result);
  });

  api.delete('/events/:id', requireAdmin, (req, res) => {
    const result = db.prepare('UPDATE events SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL').run(now(), req.params.id);
    if (!result.changes) throw new ApiError(404, 'This event is unavailable.');
    res.status(204).end();
  });

  api.post('/events/:id/add-seats', requireAdmin, (req, res) => {
    const seats = whole(req.body?.seats, 'Seats', 1, 1_000_000);
    const event = transaction(db, () => {
      const current = findEvent(req.params.id);
      const seatsAvailable = current.seatsAvailable + seats;
      checkSeatCapacity(current.id, seatsAvailable);
      db.prepare('UPDATE events SET seats_available = ? WHERE id = ?').run(seatsAvailable, current.id);
      return { ...current, seatsAvailable };
    });
    res.json(event);
  });

  api.post('/events/:id/book', requireBookingAccess, (req, res) => {
    const tickets = whole(req.body?.tickets, 'Tickets', 1, Number.MAX_SAFE_INTEGER);
    const expectedPrice = req.body?.expectedPriceMinor === undefined
      ? undefined : whole(req.body.expectedPriceMinor, 'Expected ticket price in paise', 0, 100_000_000);
    const requestKey = req.get('Idempotency-Key');
    if (requestKey !== undefined && !/^[A-Za-z0-9._:-]{1,128}$/.test(requestKey)) {
      throw new ApiError(400, 'Idempotency-Key must contain 1 to 128 letters, numbers, dots, colons, underscores or hyphens.');
    }
    const userId = res.locals.user.id;
    const eventId = req.params.id;
    const booking = transaction(db, () => {
      if (requestKey) {
        const original = db.prepare(`SELECT b.id, b.event_id AS eventId, b.tickets,
          b.total_minor AS totalMinor, b.booked_at AS bookedAt, r.expected_price_minor AS expectedPrice
          FROM booking_request_keys r JOIN bookings b ON b.id = r.booking_id
          WHERE r.user_id = ? AND r.request_key = ?`).get(userId, requestKey);
        if (original) {
          const { expectedPrice: originalPrice, ...receipt } = original;
          if (receipt.eventId !== eventId || receipt.tickets !== tickets || originalPrice !== (expectedPrice ?? null)) {
            throw new ApiError(409, 'This idempotency key is already used for a different booking request.');
          }
          // Replay the confirmation even if booking history now shows a cancellation.
          return { ...receipt, status: 'confirmed' };
        }
      }

      const event = findEvent(eventId);
      const bookedAt = now();
      if (event.startsAt <= bookedAt) throw new ApiError(409, 'This event has already started.');
      if (event.seatsAvailable < tickets) throw new ApiError(409, 'There are not enough seats left for this booking.');
      if (expectedPrice !== undefined && expectedPrice !== event.priceMinor) {
        throw new ApiError(409, 'The ticket price has changed. Review the new total before confirming.');
      }
      const totalMinor = whole(tickets * event.priceMinor, 'Booking total', 0, Number.MAX_SAFE_INTEGER);
      const id = randomUUID();
      db.prepare('UPDATE events SET seats_available = seats_available - ? WHERE id = ?').run(tickets, event.id);
      db.prepare(`INSERT INTO bookings (id, user_id, event_id, tickets, total_minor, booked_at, status)
        VALUES (?, ?, ?, ?, ?, ?, 'confirmed')`).run(id, userId, event.id, tickets, totalMinor, bookedAt);
      if (requestKey) {
        db.prepare(`INSERT INTO booking_request_keys (user_id, request_key, booking_id, expected_price_minor)
          VALUES (?, ?, ?, ?)`).run(userId, requestKey, id, expectedPrice ?? null);
      }
      return { id, eventId: event.id, tickets, totalMinor, bookedAt, status: 'confirmed' };
    });
    res.status(201).json(booking);
  });

  api.get('/bookings/me', (_req, res) => {
    const time = now();
    const bookings = db.prepare(`SELECT b.id, b.tickets, b.total_minor AS totalMinor, b.booked_at AS bookedAt,
      b.status, e.id AS eventId, e.code, e.name, e.venue, e.category, e.starts_at AS startsAt, e.deleted_at AS deletedAt
      FROM bookings b JOIN events e ON b.event_id = e.id WHERE b.user_id = ? ORDER BY b.booked_at DESC, b.rowid DESC`)
      .all(res.locals.user.id).map(({ id, tickets, totalMinor, bookedAt, status, startsAt, eventId, ...event }) => ({
        id, tickets, totalMinor, bookedAt, status,
        canCancel: status === 'confirmed' && String(startsAt) > time,
        event: { id: eventId, startsAt, ...event },
      }));
    res.json({ bookings });
  });

  api.post('/bookings/:id/cancel', (req, res) => {
    const id = req.params.id;
    transaction(db, () => {
      const booking = db.prepare(`SELECT b.status, b.tickets, b.event_id, e.starts_at FROM bookings b
        JOIN events e ON b.event_id = e.id WHERE b.id = ? AND b.user_id = ?`).get(id, res.locals.user.id);
      if (!booking) throw new ApiError(404, 'Booking not found.');
      if (booking.status === 'cancelled') throw new ApiError(409, 'This booking has already been cancelled.');
      if (String(booking.starts_at) <= now()) throw new ApiError(409, 'This event has already started.');
      db.prepare("UPDATE bookings SET status = 'cancelled' WHERE id = ?").run(id);
      db.prepare('UPDATE events SET seats_available = seats_available + ? WHERE id = ?').run(booking.tickets, booking.event_id);
    });
    res.json({ id, status: 'cancelled' });
  });

  api.use((_req, _res) => { throw new ApiError(404, 'Endpoint not found.'); });
  if (options.staticDir) {
    app.use(express.static(options.staticDir));
    app.get('/{*path}', (_req, res) => res.sendFile('index.html', { root: options.staticDir }));
  }
  const handleError: ErrorRequestHandler = (error, _req, res, _next) => {
    if (error instanceof ApiError) res.status(error.status).json({ error: error.message });
    else if (error.type === 'entity.parse.failed') res.status(400).json({ error: 'Request body must be valid JSON.' });
    else if (error.type === 'entity.too.large') res.status(413).json({ error: 'Request body is too large.' });
    else {
      (options.logger ?? console.error)(error);
      res.status(500).json({ error: 'Something went wrong. Please try again.' });
    }
  };
  app.use(handleError);
  return app;
}
