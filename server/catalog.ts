import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import { ApiError } from './database.ts';

export const eventColumns = `id, code, name, venue, category, starts_at AS startsAt,
  price_minor AS priceMinor, seats_available AS seatsAvailable`;
const categories = ['concert', 'conference', 'sports', 'theatre'] as const;

export type Event = {
  id: string; code: string; name: string; venue: string; category: string;
  startsAt: string; priceMinor: number; seatsAvailable: number;
};

function text(value: unknown, label: string, limit: number) {
  const field = typeof value === 'string' ? value.trim() : '';
  if (!field || field.length > limit) throw new ApiError(400, `${label} must be 1 to ${limit} characters.`);
  return field;
}

export function whole(value: unknown, label: string, min: number, max: number): number {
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

export function eventInput(body: Record<string, unknown>, current?: Event) {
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

export function upcoming(db: DatabaseSync, time: string, query: Record<string, unknown>) {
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
