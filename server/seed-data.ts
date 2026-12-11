import { randomUUID } from 'node:crypto';
import { statSync } from 'node:fs';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { workspaceDatabase } from './config.ts';
import { openDatabase, transaction } from './database.ts';
import type { DatabaseSync } from 'node:sqlite';
import { createAdmin, createUser, seedReviewer } from './security.ts';

function checkHostedSettings() {
  const mount = process.env.RAILWAY_VOLUME_MOUNT_PATH;
  const database = process.env.DATABASE_PATH;
  if (!mount || !statSync(mount, { throwIfNoEntry: false })?.isDirectory() || !database) {
    throw new Error('Hosted seeding requires a mounted volume and DATABASE_PATH.');
  }
  const fileOnVolume = relative(resolve(mount), resolve(database));
  if (!fileOnVolume || fileOnVolume === '..' || fileOnVolume.startsWith('..' + sep) || isAbsolute(fileOnVolume)) {
    throw new Error('DATABASE_PATH must point to a file inside the mounted volume.');
  }
  if (!process.env.ADMIN_EMAIL?.trim() || !process.env.ADMIN_PASSWORD ||
      process.env.ADMIN_PASSWORD.length < 12 || process.env.ADMIN_PASSWORD === 'afterhours-admin') {
    throw new Error('Set ADMIN_EMAIL and a distinctive ADMIN_PASSWORD of at least 12 characters for the hosted demo.');
  }
}

const dayFromNow = (days: number, time: string) => {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return new Date(date.toISOString().slice(0, 10) + 'T' + time + ':00+05:30').toISOString();
};

const events = [
  { code: 'NIGHT-SIGNAL', name: 'Night Signal', venue: 'Warehouse 09, Mumbai', category: 'concert', day: 7, time: '20:00', price: 149900, seats: 84 },
  { code: 'OPEN-STUDIO', name: 'Open Studio Summit', venue: 'Bangalore International Centre, Bengaluru', category: 'conference', day: 12, time: '10:00', price: 89900, seats: 46 },
  { code: 'FLOODLIGHT', name: 'The Floodlight Derby', venue: 'Mumbai Football Arena, Mumbai', category: 'sports', day: 17, time: '19:30', price: 69900, seats: 12 },
  { code: 'VELVET-HOUR', name: 'The Velvet Hour', venue: 'Prithvi Theatre, Mumbai', category: 'theatre', day: 22, time: '18:30', price: 109900, seats: 0 },
];

function seedEventListings(db: DatabaseSync) {
  const insert = db.prepare(`INSERT INTO events (id, code, name, venue, category, starts_at, price_minor, seats_available)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(code) DO NOTHING`);
  for (const event of events) {
    insert.run(randomUUID(), event.code, event.name, event.venue, event.category,
      dayFromNow(event.day, event.time), event.price, event.seats);
  }
}

export const sandboxAdmin = {
  name: 'Sandbox Admin',
  email: 'sandbox-admin@afterhours.test',
  password: 'afterhours-sandbox-demo',
};

export async function openAdminSandbox() {
  // An empty SQLite filename creates a private temporary database for this connection.
  const db = openDatabase('');
  function resetSandbox() {
    transaction(db, () => {
      db.exec('DELETE FROM booking_request_keys; DELETE FROM bookings; DELETE FROM events;');
      seedEventListings(db);
    });
  }
  try {
    await createAdmin(db, sandboxAdmin);
    resetSandbox();
    return { db, resetSandbox };
  } catch (error) {
    db.close();
    throw error;
  }
}

async function ensureSeedAccounts(db: DatabaseSync, hosted: boolean) {
  const findUser = db.prepare('SELECT role FROM users WHERE email = ?');
  const demoEmail = 'demo@afterhours.test';
  if (!hosted && !findUser.get(demoEmail)) {
    await createUser(db, { name: 'Demo Guest', email: demoEmail, password: 'afterhours-demo' });
  }
  const email = (process.env.ADMIN_EMAIL || 'admin@afterhours.test').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || 'afterhours-admin';
  const existing = findUser.get(email);
  if (hosted && existing && existing.role !== 'admin') {
    throw new Error('ADMIN_EMAIL already belongs to a customer account.');
  }
  if (!existing) await createAdmin(db, { name: 'Box Office', email, password });
}

export async function seedDatabase(hosted: boolean) {
  if (hosted) checkHostedSettings();
  else if (process.env.NODE_ENV === 'production') throw new Error('Use --hosted to seed a production environment.');

  const db = workspaceDatabase();
  try {
    await ensureSeedAccounts(db, hosted);
    if (process.env.ENABLE_REVIEWER_LOGIN === '1') {
      await seedReviewer(db, {
        name: 'Box Office Reviewer',
        email: 'box-office-review@afterhours.test',
        password: 'afterhours-review-demo',
      });
    }
    transaction(db, () => seedEventListings(db));
    console.log(hosted ? 'Hosted demo inventory and admin are ready.' : 'Demo accounts and four events are ready.');
  } finally {
    db.close();
  }
}
