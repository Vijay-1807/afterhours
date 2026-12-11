import express, { type ErrorRequestHandler } from 'express';
import { randomUUID } from 'node:crypto';
import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import { ApiError, transaction, withUnique } from './database.ts';
import { authenticate, createUser, requireAdmin, requireUser, session } from './security.ts';

const eventColumns = `id, code, name, venue, category, starts_at AS startsAt,
  price_minor AS priceMinor, seats_available AS seatsAvailable`;
const categories = ['concert', 'conference', 'sports', 'theatre'] as const;

type Event = {
  id: string; code: string; name: string; venue: string; category: string;
  startsAt: string; priceMinor: number; seatsAvailable: number;
};

type Options = { secret: string; clock?: () => Date; logger?: (error: unknown) => void; staticDir?: string };

function text(value: unknown, label: string, limit: number) {
  const field = typeof value === 'string' ? value.trim() : '';
  if (!field || field.length > limit) throw new ApiError(400, `${label} must be 1 to ${limit} characters.`);
  return field;
}

function whole(value: unknown, label: string, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max) {
    throw new ApiError(400, `${label} must be a whole number between ${min} and ${max}.`);
  }
  return value;
}

function date(value: unknown, label: string) {
  const match = typeof value === 'string' && value.match(/^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/);
  if (!match) throw new ApiError(400, `${label} must be an ISO date and time with a timezone.`);
  const calendar = new Date(match[1] + 'T00:00:00Z');
  const instant = new Date(value as string);
  if (!Number.isFinite(+calendar) || calendar.toISOString().slice(0, 10) !== match[1] || !Number.isFinite(+instant)) {
    throw new ApiError(400, `${label} is invalid.`);
  }
  return instant.toISOString();
}

function eventInput(body: Record<string, unknown>, current?: Event) {
  const field = (key: keyof Event) => body[key] === undefined ? current?.[key] : body[key];
  const category = text(field('category'), 'Category', 30).toLowerCase();
  if (!categories.some(value => value === category)) throw new ApiError(400, 'Choose concert, conference, sports or theatre.');
  const code = text(field('code'), 'Event code', 32).toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9-]*$/.test(code)) throw new ApiError(400, 'Use letters, numbers or hyphens in the event code.');
  return {
    code, name: text(field('name'), 'Event name', 100), venue: text(field('venue'), 'Venue', 120), category,
    startsAt: date(field('startsAt'), 'Start time'),
    priceMinor: whole(field('priceMinor'), 'Price in paise', 0, 100_000_000),
    seatsAvailable: whole(body.seats === undefined ? current?.seatsAvailable : body.seats, 'Seats', 0, Number.MAX_SAFE_INTEGER),
  };
}

function upcoming(db: DatabaseSync, time: string, query: Record<string, unknown>) {
  const conditions = ['deleted_at IS NULL', 'starts_at > ?'];
  const values: SQLInputValue[] = [time];

  function add(sql: string, ...args: SQLInputValue[]) {
    conditions.push(sql);
    values.push(...args);
  }

  function optional(key: string) {
    return query[key] === undefined || query[key] === '' ? undefined : text(query[key], key, 120);
  }

  const q = optional('q');
  if (q) add('(instr(lower(name), lower(?)) > 0 OR instr(lower(venue), lower(?)) > 0)', q, q);
  for (const field of ['name', 'venue'] as const) {
    const value = optional(field);
    if (value) add(`instr(lower(${field}), lower(?)) > 0`, value);
  }
  const category = optional('category');
  if (category) add('category = ?', category.toLowerCase());

  function boundary(key: string, suffix: string) {
    const value = optional(key);
    return value && date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? value + suffix : value, key);
  }
  const from = boundary('dateFrom', 'T00:00:00.000Z');
  const to = boundary('dateTo', 'T23:59:59.999Z');
  if (from && to && from > to) throw new ApiError(400, 'Start date must precede the end date.');
  if (from) add('starts_at >= ?', from);
  if (to) add('starts_at <= ?', to);

  function price(key: string) {
    const value = optional(key);
    if (value === undefined) return undefined;
    if (!/^\d+(?:\.\d{1,2})?$/.test(value) || Number(value) > 1_000_000) {
      throw new ApiError(400, 'Enter a price between ₹0 and ₹10,00,000 with up to two decimal places.');
    }
    return Math.round(Number(value) * 100);
  }
  const min = price('minPrice');
  const max = price('maxPrice');
  if (min !== undefined && max !== undefined && min > max) throw new ApiError(400, 'Minimum price must not exceed maximum price.');
  if (min !== undefined) add('price_minor >= ?', min);
  if (max !== undefined) add('price_minor <= ?', max);

  return db.prepare(`SELECT ${eventColumns} FROM events WHERE ${conditions.join(' AND ')} ORDER BY starts_at, id`).all(...values);
}

export function createApp(db: DatabaseSync, options: Options) {
  const app = express();
  const api = express.Router();
  const now = () => (options.clock?.() ?? new Date()).toISOString();
  const userOnly = requireUser(db, options.secret);
  app.disable('x-powered-by');
  app.use('/api', api);
  api.use(express.json({ limit: '16kb' }));

  api.post('/auth/register', async (req, res) => {
    res.status(201).json(session(await createUser(db, req.body ?? {}), options.secret));
  });
  api.post('/auth/login', async (req, res) => {
    res.json(session(await authenticate(db, req.body ?? {}), options.secret));
  });

  // Visitors can preview the public listings. The assessment's event routes require authentication.
  api.get('/catalog', (req, res) => res.json({ events: upcoming(db, now(), req.query) }));
  api.use(['/events', '/bookings', '/admin'], userOnly);
  api.get('/events', (_req, res) => res.json({ events: upcoming(db, now(), {}) }));
  api.get('/events/search', (req, res) => res.json({ events: upcoming(db, now(), req.query) }));
  api.get('/admin/events', requireAdmin, (_req, res) => {
    res.json({ events: db.prepare(`SELECT ${eventColumns} FROM events WHERE deleted_at IS NULL ORDER BY starts_at, id`).all() });
  });

  function findEvent(id: string) {
    const event = db.prepare(`SELECT ${eventColumns} FROM events WHERE id = ? AND deleted_at IS NULL`).get(id) as Event | undefined;
    if (!event) throw new ApiError(404, 'This event is unavailable.');
    return event;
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
      const seatsAvailable = whole(current.seatsAvailable + seats, 'Available seats', 1, Number.MAX_SAFE_INTEGER);
      db.prepare('UPDATE events SET seats_available = ? WHERE id = ?').run(seatsAvailable, current.id);
      return { ...current, seatsAvailable };
    });
    res.json(event);
  });

  api.post('/events/:id/book', (req, res) => {
    const tickets = whole(req.body?.tickets, 'Tickets', 1, Number.MAX_SAFE_INTEGER);
    const booking = transaction(db, () => {
      const event = findEvent(req.params.id);
      const bookedAt = now();
      if (event.startsAt <= bookedAt) throw new ApiError(409, 'This event has already started.');
      if (event.seatsAvailable < tickets) throw new ApiError(409, 'There are not enough seats left for this booking.');
      const totalMinor = whole(tickets * event.priceMinor, 'Booking total', 0, Number.MAX_SAFE_INTEGER);
      const id = randomUUID();
      db.prepare('UPDATE events SET seats_available = seats_available - ? WHERE id = ?').run(tickets, event.id);
      db.prepare(`INSERT INTO bookings (id, user_id, event_id, tickets, total_minor, booked_at, status)
        VALUES (?, ?, ?, ?, ?, ?, 'confirmed')`).run(id, res.locals.user.id, event.id, tickets, totalMinor, bookedAt);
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
