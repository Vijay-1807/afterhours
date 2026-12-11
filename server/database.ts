import { DatabaseSync } from 'node:sqlite';

export function openDatabase(filename: string) {
  const db = new DatabaseSync(filename);
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL, role TEXT NOT NULL CHECK (role IN ('customer', 'admin'))
    ) STRICT;

    CREATE TABLE IF NOT EXISTS reviewer_accounts (
      user_id TEXT PRIMARY KEY REFERENCES users(id)
    ) STRICT;

    CREATE TABLE IF NOT EXISTS events (
      id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT NOT NULL,
      venue TEXT NOT NULL, category TEXT NOT NULL, starts_at TEXT NOT NULL,
      price_minor INTEGER NOT NULL CHECK (price_minor >= 0),
      seats_available INTEGER NOT NULL CHECK (seats_available >= 0), deleted_at TEXT
    ) STRICT;

    CREATE TABLE IF NOT EXISTS bookings (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id),
      event_id TEXT NOT NULL REFERENCES events(id), tickets INTEGER NOT NULL CHECK (tickets > 0),
      total_minor INTEGER NOT NULL CHECK (total_minor >= 0), booked_at TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('confirmed', 'cancelled'))
    ) STRICT;

    CREATE TABLE IF NOT EXISTS booking_request_keys (
      user_id TEXT NOT NULL REFERENCES users(id),
      request_key TEXT NOT NULL,
      booking_id TEXT NOT NULL UNIQUE REFERENCES bookings(id),
      expected_price_minor INTEGER,
      PRIMARY KEY (user_id, request_key)
    ) STRICT;

    CREATE INDEX IF NOT EXISTS events_start ON events(starts_at) WHERE deleted_at IS NULL;
    CREATE INDEX IF NOT EXISTS bookings_owner ON bookings(user_id, booked_at);
    CREATE INDEX IF NOT EXISTS bookings_confirmed_event ON bookings(event_id) WHERE status = 'confirmed';
  `);
  return db;
}

export function transaction<T>(db: DatabaseSync, run: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = run();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function withUnique<T>(message: string, action: () => T): T {
  try {
    return action();
  } catch (error) {
    if (error instanceof Error && 'errcode' in error && error.errcode === 2067) {
      throw new ApiError(409, message);
    }
    throw error;
  }
}
