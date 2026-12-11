import { randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { DatabaseSync } from 'node:sqlite';
import type { RequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import { ApiError, withUnique } from './database.ts';

const deriveKey = promisify(scrypt);
const dummyHash = '0'.repeat(32) + ':' + '0'.repeat(128);
type Role = 'customer' | 'admin';
export type User = { id: string; name: string; email: string; role: Role | 'reviewer' };
type Credentials = { name: string; email: string; password: string };
type UserRow = User & { password_hash: string };
const userProjection = `u.id, u.name, u.email,
  CASE WHEN r.user_id IS NOT NULL THEN 'reviewer' ELSE u.role END AS role`;
const userSource = 'FROM users u LEFT JOIN reviewer_accounts r ON r.user_id = u.id';

export async function createUser(db: DatabaseSync, input: Partial<Credentials>, role: Role = 'customer'): Promise<User> {
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  const email = normalEmail(input.email);
  const password = input.password;
  if (!name || name.length > 80) throw new ApiError(400, 'Enter a name of 1 to 80 characters.');
  if (!email) throw new ApiError(400, 'Enter a valid email address.');
  if (typeof password !== 'string' || password.length < 10 || password.length > 128) {
    throw new ApiError(400, 'Choose a password of 10 to 128 characters.');
  }
  const salt = randomBytes(16).toString('hex');
  const key = await deriveKey(password, salt, 64) as Buffer;
  const user = { id: randomUUID(), name, email, role };
  withUnique('An account already exists for this email.', () => {
    db.prepare('INSERT INTO users (id, name, email, password_hash, role) VALUES (?, ?, ?, ?, ?)')
      .run(user.id, name, email, salt + ':' + key.toString('hex'), role);
  });
  return user;
}

export function createAdmin(db: DatabaseSync, input: Credentials) {
  return createUser(db, input, 'admin');
}

function normalEmail(value: unknown) {
  if (typeof value !== 'string') return '';
  const email = value.trim().toLowerCase();
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : '';
}

export async function authenticate(db: DatabaseSync, input: Partial<Credentials>): Promise<User> {
  const email = normalEmail(input.email);
  const password = input.password;
  if (!email || typeof password !== 'string' || !password || password.length > 128) {
    throw new ApiError(401, 'Email or password is incorrect.');
  }
  const row = db.prepare(`SELECT ${userProjection}, u.password_hash ${userSource} WHERE u.email = ?`).get(email) as UserRow | undefined;
  const [salt, storedKey] = (row?.password_hash ?? dummyHash).split(':');
  const actual = await deriveKey(password, salt, 64) as Buffer;
  if (!timingSafeEqual(actual, Buffer.from(storedKey, 'hex')) || !row) {
    throw new ApiError(401, 'Email or password is incorrect.');
  }
  const { id, name, role } = row;
  return { id, name, email, role };
}

const issuer = 'afterhours';
export function session(user: User, secret: string) {
  return { user, token: jwt.sign({}, secret, { subject: user.id, issuer, expiresIn: '8h', algorithm: 'HS256' }) };
}

export function requireUser(db: DatabaseSync, secret: string): RequestHandler {
  return (req, res, next) => {
    const token = req.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
    if (!token) throw new ApiError(401, 'Sign in to continue.');
    let id: string | undefined;
    try {
      const claims = jwt.verify(token, secret, { issuer, algorithms: ['HS256'] });
      if (typeof claims !== 'string') id = claims.sub;
    } catch {
      throw new ApiError(401, 'Your session is invalid or has expired. Sign in again.');
    }
    const user = id && db.prepare(`SELECT ${userProjection} ${userSource} WHERE u.id = ?`).get(id);
    if (!user) throw new ApiError(401, 'This account is unavailable.');
    res.locals.user = user;
    next();
  };
}

export const requireAdmin: RequestHandler = (_req, res, next) => {
  if (res.locals.user.role !== 'admin') throw new ApiError(403, 'Only administrators can make this change.');
  next();
};

export async function seedReviewer(db: DatabaseSync, input: Credentials) {
  const exists = db.prepare('SELECT id FROM users WHERE email = ?').get(normalEmail(input.email));
  const user = exists ? await authenticate(db, input) : await createUser(db, input);
  if (user.role === 'admin') throw new Error('The public reviewer must use a separate account.');
  db.prepare('INSERT INTO reviewer_accounts (user_id) VALUES (?) ON CONFLICT(user_id) DO NOTHING').run(user.id);
}

export const requireBoxOffice: RequestHandler = (req, res, next) => {
  if (res.locals.user.role === 'reviewer') next();
  else requireAdmin(req, res, next);
};

export const requireBookingAccess: RequestHandler = (_req, res, next) => {
  if (res.locals.user.role === 'reviewer') throw new ApiError(403, 'Sign in with a personal account to book tickets.');
  next();
};
