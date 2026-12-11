import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Server } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createApp } from '../server/app.ts';
import { openDatabase } from '../server/database.ts';
import { openAdminSandbox } from '../server/seed-data.ts';
import { createAdmin, seedReviewer } from '../server/security.ts';

const directory = mkdtempSync(join(tmpdir(), 'afterhours-'));
const filename = join(directory, 'test.sqlite');
const now = new Date('2030-01-01T00:00:00Z');
const secret = 'integration-test-secret-only-123456';
const reviewerCredentials = { name: 'Box Office Reviewer', email: 'reviewer@example.test', password: 'reviewer-pass123' };
let db: ReturnType<typeof openDatabase>;
let server: Server;
let origin: string;
let admin: string;
let member: string;
let other: string;
let count = 0;

type ResponseBody = Record<string, any>;

async function request(method: string, path: string, token?: string, body?: unknown, key?: string) {
  const response = await fetch(origin + '/api' + path, {
    method,
    headers: {
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(key === undefined ? {} : { 'Idempotency-Key': key }),
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, body: response.status === 204 ? {} : await response.json() as ResponseBody };
}

const post = (path: string, token?: string, body?: unknown, key?: string) => request('POST', path, token, body, key);

function fixture(overrides = {}) {
  return { code: 'EV-' + ++count, name: 'Night Signal', venue: 'Warehouse 09', category: 'concert',
    startsAt: '2030-02-10T19:00:00Z', priceMinor: 129900, seats: 4, ...overrides };
}

async function event(overrides = {}) {
  const result = await post('/events', admin, fixture(overrides));
  assert.equal(result.status, 201, JSON.stringify(result.body));
  return result.body;
}

async function availability(id: string) {
  const result = await request('GET', '/events', member);
  return result.body.events.find((entry: ResponseBody) => entry.id === id).seatsAvailable;
}

before(async () => {
  db = openDatabase(filename);
  await createAdmin(db, { name: 'Admin', email: 'admin@example.test', password: 'admin-pass123' });
  await seedReviewer(db, reviewerCredentials);
  const app = createApp(db, { secret, clock: () => now, logger: () => {} });
  await new Promise<void>((resolve, reject) => {
    server = app.listen(0, '127.0.0.1', error => error ? reject(error) : resolve());
  });
  const address = server.address();
  assert(address && typeof address !== 'string');
  origin = 'http://127.0.0.1:' + address.port;
  admin = (await post('/auth/login', undefined, { email: 'ADMIN@example.test', password: 'admin-pass123' })).body.token;
  member = (await post('/auth/register', undefined, { name: 'Member', email: 'member@example.test', password: 'member-pass123', role: 'admin' })).body.token;
  other = (await post('/auth/register', undefined, { name: 'Other', email: 'other@example.test', password: 'other-pass123' })).body.token;
  assert(admin && member && other);
});

after(async () => {
  if (server) await new Promise<void>(resolve => server.close(() => resolve()));
  db?.close();
  rmSync(directory, { recursive: true, force: true });
});

test('registration and login validate credentials and keep passwords private', async () => {
  const payload = { name: 'Sam', email: 'sam@example.test', password: 'long-enough1' };
  assert.equal((await post('/auth/register', undefined, { ...payload, password: 'short' })).status, 400);
  const { status, body } = await post('/auth/register', undefined, payload);
  assert.equal(status, 201);
  assert.equal(body.user.role, 'customer');
  assert.equal(body.user.password, undefined);
  assert.equal((await post('/auth/register', undefined, { ...payload, email: 'SAM@example.test' })).status, 409);
  assert.equal((await post('/auth/login', undefined, { ...payload, password: 'wrong' })).status, 401);
  assert.equal((await post('/auth/login', undefined, payload)).status, 200);
});

test('events and bookings require valid tokens and mutations require the admin role', async () => {
  for (const [method, path] of [['GET', '/events'], ['GET', '/events/search'], ['GET', '/bookings/me'], ['POST', '/events/x/book'], ['POST', '/bookings/x/cancel']]) {
    assert.equal((await request(method, path)).status, 401);
  }
  assert.equal((await request('GET', '/events', 'invalid')).status, 401);
  for (const [method, path] of [['POST', '/events'], ['PUT', '/events/x'], ['DELETE', '/events/x'], ['POST', '/events/x/add-seats']]) {
    assert.equal((await request(method, path, member)).status, 403);
  }
});

test('event codes are unique on create and update, including case variants', async () => {
  const first = await event();
  const second = await event();
  assert.equal((await post('/events', admin, fixture({ code: first.code.toLowerCase() }))).status, 409);
  assert.equal((await request('PUT', '/events/' + second.id, admin, { code: first.code })).status, 409);
  const changed = await request('PUT', '/events/' + second.id, admin, { name: 'New Name' });
  assert.equal(changed.status, 200);
  assert.equal(changed.body.name, 'New Name');
  assert.equal(changed.body.code, second.code);
});

test('search combines name, venue, category, dates and prices and excludes started events', async () => {
  const match = await event({ name: 'Open Studio', venue: 'Blue Hall', category: 'conference', priceMinor: 25000 });
  await event({ name: 'Open Studio', venue: 'Blue Hall', category: 'conference', priceMinor: 45000 });
  const past = await event({ name: 'Open Studio', startsAt: now.toISOString() });
  const { body } = await request('GET', '/events/search?name=studio&venue=blue&category=conference&dateFrom=2030-02-01&dateTo=2030-02-10&minPrice=200&maxPrice=300', member);
  assert.deepEqual(body.events.map((entry: ResponseBody) => entry.id), [match.id]);
  assert.equal((await request('GET', '/events/search?minPrice=500&maxPrice=200', member)).status, 400);
  assert.equal((await request('GET', '/events', member)).body.events.some((entry: ResponseBody) => entry.id === past.id), false);
  assert.equal((await request('GET', '/events/search?name=%25', member)).body.events.length, 0);
});

test('booking stores the original price, owner, time and confirmed status, and persists on disk', async () => {
  const current = await event();
  const result = await post('/events/' + current.id + '/book', member, { tickets: 2 });
  assert.equal(result.status, 201);
  assert.equal(result.body.totalMinor, 259800);
  assert.equal(result.body.tickets, 2);
  assert.equal(result.body.bookedAt, now.toISOString());
  assert.equal(result.body.status, 'confirmed');
  assert.equal(await availability(current.id), 2);
  await request('PUT', '/events/' + current.id, admin, { priceMinor: 1200 });
  const mine = await request('GET', '/bookings/me', member);
  assert.equal(mine.body.bookings.find((booking: ResponseBody) => booking.id === result.body.id).totalMinor, 259800);
  assert.equal((await request('GET', '/bookings/me', other)).body.bookings.length, 0);
  const reopened = openDatabase(filename);
  try {
    assert.equal(reopened.prepare('SELECT total_minor FROM bookings WHERE id = ?').get(result.body.id)?.total_minor, 259800);
  } finally {
    reopened.close();
  }
});

test('invalid, excessive and started-event bookings leave inventory untouched', async () => {
  const current = await event();
  for (const tickets of [0, -1, 1.5, '2', null, 5]) {
    assert.equal((await post('/events/' + current.id + '/book', member, { tickets })).status, tickets === 5 ? 409 : 400);
    assert.equal(await availability(current.id), 4);
  }
  const started = await event({ startsAt: now.toISOString() });
  assert.equal((await post('/events/' + started.id + '/book', member, { tickets: 1 })).status, 409);
  assert.equal((await post('/events/missing/book', member, { tickets: 1 })).status, 404);
});

test('competing requests cannot oversell the last seat', async () => {
  const current = await event({ seats: 1 });
  const path = '/events/' + current.id + '/book';
  const results = await Promise.all([post(path, member, { tickets: 1 }), post(path, other, { tickets: 1 })]);
  assert.deepEqual(results.map(result => result.status).sort(), [201, 409]);
  assert.equal(await availability(current.id), 0);
});

test('cancellation checks ownership and start time and restores inventory exactly once', async () => {
  const current = await event();
  const booked = await post('/events/' + current.id + '/book', member, { tickets: 3 });
  const path = '/bookings/' + booked.body.id + '/cancel';
  assert.equal((await post(path, other)).status, 404);
  assert.equal(await availability(current.id), 1);
  const results = await Promise.all([post(path, member), post(path, member)]);
  assert.deepEqual(results.map(result => result.status).sort(), [200, 409]);
  assert.equal(results.find(result => result.status === 200)?.body.status, 'cancelled');
  assert.equal(await availability(current.id), 4);
  const next = await post('/events/' + current.id + '/book', member, { tickets: 1 });
  await request('PUT', '/events/' + current.id, admin, { startsAt: now.toISOString() });
  assert.equal((await post('/bookings/' + next.body.id + '/cancel', member)).status, 409);
});

test('administrators can add seats and delete events while booking records stay available', async () => {
  const current = await event({ seats: 0 });
  const path = '/events/' + current.id;
  assert.equal((await post(path + '/add-seats', admin, { seats: 0 })).status, 400);
  assert.equal((await post(path + '/add-seats', admin, { seats: 5 })).body.seatsAvailable, 5);
  const booking = await post(path + '/book', member, { tickets: 1 });
  assert.equal((await request('DELETE', path, admin)).status, 204);
  assert.equal((await post(path + '/book', member, { tickets: 1 })).status, 404);
  const mine = await request('GET', '/bookings/me', member);
  assert.equal(mine.body.bookings.find((entry: ResponseBody) => entry.id === booking.body.id).event.name, current.name);
  assert.equal((await post('/bookings/' + booking.body.id + '/cancel', member)).status, 200);
});

test('a stale checkout price returns a conflict without consuming seats', async () => {
  const current = await event();
  const path = '/events/' + current.id;
  await request('PUT', path, admin, { priceMinor: 299900 });
  const result = await post(path + '/book', member, { tickets: 1, expectedPriceMinor: current.priceMinor });
  assert.equal(result.status, 409);
  assert.match(result.body.error, /price has changed/i);
  assert.equal(await availability(current.id), 4);
  assert.equal((await post(path + '/book', member, { tickets: 1, expectedPriceMinor: 299900 })).status, 201);
});

test('administrator inventory changes reserve space for tickets that may be returned', async () => {
  const current = await event({ priceMinor: 0, seats: Number.MAX_SAFE_INTEGER });
  const path = '/events/' + current.id;
  const booked = await post(path + '/book', member, { tickets: 1 });
  assert.equal(booked.status, 201);
  assert.equal((await post(path + '/add-seats', admin, { seats: 1 })).status, 409);
  assert.equal((await request('PUT', path, admin, { seats: Number.MAX_SAFE_INTEGER })).status, 409);
  assert.equal((await post('/bookings/' + booked.body.id + '/cancel', member)).status, 200);
  assert.equal(await availability(current.id), Number.MAX_SAFE_INTEGER);
});


test('a public reviewer can read Box office but cannot change inventory or access bookings', async () => {
  const current = await event();
  const login = await post('/auth/login', undefined, reviewerCredentials);
  assert.equal(login.status, 200);
  assert.equal(login.body.user.role, 'reviewer');
  const token = login.body.token;
  const listing = await request('GET', '/admin/events', token);
  assert.equal(listing.status, 200);
  assert(listing.body.events.some((entry: ResponseBody) => entry.id === current.id));
  assert.equal((await request('GET', '/admin/events', member)).status, 403);
  assert.equal((await post('/events', token, fixture())).status, 403);
  assert.equal((await request('PUT', '/events/' + current.id, token, { name: 'Changed' })).status, 403);
  assert.equal((await request('DELETE', '/events/' + current.id, token)).status, 403);
  assert.equal((await post('/events/' + current.id + '/add-seats', token, { seats: 2 })).status, 403);
  assert.equal((await post('/events/' + current.id + '/book', token, { tickets: 1 })).status, 403);
  assert.equal((await request('GET', '/bookings/me', token)).status, 403);
  assert.equal((await post('/bookings/other/cancel', token)).status, 403);
  assert.equal(await availability(current.id), 4);
});


test('checkout replays the original receipt after a lost response, even after the last seat sells', async () => {
  const current = await event({ seats: 1 });
  const path = '/events/' + current.id + '/book';
  const input = { tickets: 1, expectedPriceMinor: current.priceMinor };

  // The caller loses the response after the first request has committed.
  assert.equal((await post(path, member, input, 'lost-response-1')).status, 201);
  const mine = (await request('GET', '/bookings/me', member)).body.bookings;
  const original = mine.find((booking: ResponseBody) => booking.event.id === current.id);
  assert.equal(await availability(current.id), 0);
  await request('PUT', '/events/' + current.id, admin, { priceMinor: current.priceMinor + 100 });

  const retry = await post(path, member, input, 'lost-response-1');
  assert.equal(retry.status, 201);
  assert.equal(retry.body.id, original.id);
  assert.equal(retry.body.bookedAt, original.bookedAt);
  assert.equal(retry.body.totalMinor, original.totalMinor);
  assert.equal(await availability(current.id), 0);
  const after = (await request('GET', '/bookings/me', member)).body.bookings;
  assert.equal(after.filter((booking: ResponseBody) => booking.event.id === current.id).length, 1);
});

test('concurrent copies share a receipt, and key conflicts cannot mutate inventory', async () => {
  const current = await event({ seats: 3 });
  const second = await event();
  const path = '/events/' + current.id + '/book';
  const key = 'duplicate-checkout';
  const payload = { tickets: 1, expectedPriceMinor: current.priceMinor };

  assert.equal((await post(path, member, payload, 'bad key')).status, 400);
  const [first, retry] = await Promise.all([post(path, member, payload, key), post(path, member, payload, key)]);
  assert.equal(first.status, 201);
  assert.equal(retry.status, 201);
  assert.deepEqual(retry.body, first.body);
  assert.equal((await post(path, member, { ...payload, tickets: 2 }, key)).status, 409);
  assert.equal((await post(path, member, { tickets: 1 }, key)).status, 409);
  assert.equal((await post('/events/' + second.id + '/book', member, payload, key)).status, 409);
  assert.equal(await availability(current.id), 2);
  assert.equal(await availability(second.id), 4);

  const distinctUser = await post(path, other, payload, key);
  assert.equal(distinctUser.status, 201);
  assert.notEqual(distinctUser.body.id, first.body.id);
  assert.equal(await availability(current.id), 1);
});

test('the sandbox admin can edit and reset sample listings without affecting the main application', async () => {
  const mainEvent = await event({ name: 'Main Only', seats: 4 });
  const { db: demoDb, resetSandbox } = await openAdminSandbox();
  const sandbox = createApp(demoDb, { secret, resetSandbox });
  const listener = await new Promise<Server>((resolve, reject) => {
    const running = sandbox.listen(0, '127.0.0.1', error => error ? reject(error) : resolve(running));
  });

  try {
    const address = listener.address();
    assert(address && typeof address !== 'string');
    const demoOrigin = 'http://127.0.0.1:' + address.port + '/api';
    const send = (method: string, path: string, token?: string, body?: unknown) =>
      fetch(demoOrigin + path, {
        method,
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    const adminDemo = { email: 'admin@afterhours.test', password: 'afterhours-admin' };
    const customerDemo = { email: 'demo@afterhours.test', password: 'afterhours-demo' };
    const advertised = await send('GET', '/demo-accounts');
    assert.equal(advertised.status, 200);
    assert.deepEqual((await advertised.json() as ResponseBody).accounts, [
      { role: 'admin', ...adminDemo }, { role: 'customer', ...customerDemo },
    ]);
    assert.deepEqual((await request('GET', '/demo-accounts')).body.accounts, []);

    const login = await send('POST', '/auth/login', undefined, adminDemo);
    assert.equal(login.status, 200);
    const { token } = await login.json() as ResponseBody;
    assert.equal((await request('GET', '/admin/events', admin)).body.sandbox, false);
    assert.equal((await (await send('GET', '/admin/events', token)).json() as ResponseBody).sandbox, true);
    const created = await send('POST', '/events', token, fixture({ name: 'Sandbox Only', seats: 2 }));
    assert.equal(created.status, 201);
    const listing = await created.json() as ResponseBody;
    assert.equal((await send('PUT', '/events/' + listing.id, token, { name: 'Edited Sandbox Listing' })).status, 200);
    const restocked = await send('POST', '/events/' + listing.id + '/add-seats', token, { seats: 3 });
    assert.equal((await restocked.json() as ResponseBody).seatsAvailable, 5);
    const guest = await send('GET', '/catalog');
    assert.equal(guest.status, 200);
    assert((await guest.json() as ResponseBody).events.some((row: ResponseBody) => row.id === listing.id));
    const customerLogin = await send('POST', '/auth/login', undefined, customerDemo);
    assert.equal(customerLogin.status, 200);
    const customer = await customerLogin.json() as ResponseBody;
    assert.equal(customer.user.role, 'customer');
    assert.equal((await send('GET', '/admin/events', customer.token)).status, 403);
    assert.equal((await send('POST', '/admin/sandbox/reset', customer.token)).status, 403);
    const booked = await send('POST', '/events/' + listing.id + '/book', customer.token, { tickets: 1 });
    assert.equal(booked.status, 201);
    assert.equal((await send('DELETE', '/events/' + listing.id, token)).status, 204);
    assert.equal((await send('POST', '/admin/sandbox/reset')).status, 401);
    assert.equal((await send('POST', '/admin/sandbox/reset', token)).status, 204);
    const restored = await (await send('GET', '/admin/events', token)).json() as ResponseBody;
    assert.equal(restored.events.length, 4);
    assert(restored.events.some((row: ResponseBody) => row.code === 'NIGHT-SIGNAL' && row.seatsAvailable === 84));
    assert(!restored.events.some((row: ResponseBody) => row.id === listing.id));
    assert.equal((await post('/admin/sandbox/reset', admin)).status, 404);
    const main = (await request('GET', '/events', member)).body.events;
    assert(main.some((row: ResponseBody) => row.id === mainEvent.id && row.seatsAvailable === 4));
    assert(!main.some((row: ResponseBody) => row.id === listing.id));
  } finally {
    await new Promise<void>(resolve => listener.close(() => resolve()));
    demoDb.close();
  }
});
