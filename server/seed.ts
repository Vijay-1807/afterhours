import { randomUUID } from 'node:crypto';
import { workspaceDatabase } from './config.ts';
import { transaction } from './database.ts';
import { createAdmin, createUser } from './security.ts';

const db = workspaceDatabase();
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

async function ensureDemoUsers() {
  const findUser = db.prepare('SELECT id FROM users WHERE email = ?');
  const demoEmail = 'demo@afterhours.test';
  if (!findUser.get(demoEmail)) {
    await createUser(db, { name: 'Demo Guest', email: demoEmail, password: 'afterhours-demo' });
  }
  const email = (process.env.ADMIN_EMAIL || 'admin@afterhours.test').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || 'afterhours-admin';
  if (!findUser.get(email)) await createAdmin(db, { name: 'Box Office', email, password });
}

try {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('The demo seed is intended for local review.');
  }
  await ensureDemoUsers();
  transaction(db, () => {
    const insert = db.prepare(`INSERT INTO events (id, code, name, venue, category, starts_at, price_minor, seats_available)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(code) DO NOTHING`);
    for (const event of events) {
      insert.run(randomUUID(), event.code, event.name, event.venue, event.category,
        dayFromNow(event.day, event.time), event.price, event.seats);
    }
  });
  console.log('Demo accounts and four events are ready.');
} finally {
  db.close();
}
