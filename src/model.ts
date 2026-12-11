import type { ComponentType } from 'react';
import { Drama, Goal, Mic2, Radio } from 'lucide-react';

export const categories = {
  concert: { label: 'Concerts', single: 'Concert', icon: Radio },
  conference: { label: 'Conferences', single: 'Conference', icon: Mic2 },
  sports: { label: 'Sports', single: 'Sports', icon: Goal },
  theatre: { label: 'Theatre', single: 'Theatre', icon: Drama },
} satisfies Record<string, { label: string; single: string; icon: ComponentType<{ size?: number }> }>;

export type Category = keyof typeof categories;
export type Event = {
  id: string; code: string; name: string; venue: string; category: Category;
  startsAt: string; priceMinor: number; seatsAvailable: number;
};
export type Booking = {
  id: string; tickets: number; totalMinor: number; bookedAt: string; status: 'confirmed' | 'cancelled';
  canCancel: boolean; event: Omit<Event, 'priceMinor' | 'seatsAvailable'> & { deletedAt: string | null };
};
export type Session = {
  token: string;
  user: { id: string; name: string; email: string; role: 'customer' | 'admin' | 'reviewer' };
};
export type Filters = {
  category: Category | ''; q: string; name: string; venue: string; dateFrom: string; dateTo: string;
  minPrice: string; maxPrice: string;
};

export const emptyFilters: Filters = {
  category: '', q: '', name: '', venue: '', dateFrom: '', dateTo: '', minPrice: '', maxPrice: '',
};

export const advancedKeys = ['name', 'venue', 'dateFrom', 'dateTo', 'minPrice', 'maxPrice'] as const;
export const eventImage = (category: Category) => '/events/' + category + '.webp';

const dateOptions = { timeZone: 'Asia/Kolkata' } as const;
export const day = new Intl.DateTimeFormat('en-IN', { ...dateOptions, day: '2-digit' });
export const month = new Intl.DateTimeFormat('en-IN', { ...dateOptions, month: 'short' });
const date = new Intl.DateTimeFormat('en-IN', { ...dateOptions, weekday: 'short', day: 'numeric', month: 'short' });
const detailedDate = new Intl.DateTimeFormat('en-IN', { ...dateOptions, day: 'numeric', month: 'short', year: 'numeric' });
const clock = new Intl.DateTimeFormat('en-IN', { ...dateOptions, hour: 'numeric', minute: '2-digit', hour12: true });
export const eventTime = (start: string) => date.format(new Date(start)) + ' · ' + clock.format(new Date(start));
export const eventDate = (start: string) => detailedDate.format(new Date(start));
export const money = (minor: number) => new Intl.NumberFormat('en-IN', {
  style: 'currency', currency: 'INR', minimumFractionDigits: minor % 100 ? 2 : 0,
}).format(minor / 100);

export function searchParams(filters: Filters) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value.trim()) query.set(key, value.trim());
  }
  // The interface displays dates in IST. Include the full final day in that timezone.
  if (filters.dateFrom) query.set('dateFrom', filters.dateFrom + 'T00:00:00+05:30');
  if (filters.dateTo) query.set('dateTo', filters.dateTo + 'T23:59:59.999+05:30');
  return query.toString();
}

export class RequestError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function request<T>(path: string, options: {
  token?: string; method?: string; body?: unknown; signal?: AbortSignal; idempotencyKey?: string;
} = {}): Promise<T> {
  const { token, method, body, signal, idempotencyKey } = options;
  const res = await fetch('/api' + path, {
    method, signal,
    headers: {
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = res.status === 204 ? undefined : await res.json();
  if (!res.ok) throw new RequestError(res.status, data?.error ?? 'Something went wrong.');
  return data as T;
}

export function errorMessage(error: unknown) {
  return error instanceof RequestError ? error.message : 'Could not reach Afterhours. Check your connection and try again.';
}
