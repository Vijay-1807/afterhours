import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ArrowRight, Check, Minus, Plus, Ticket } from 'lucide-react';
import { advancedKeys, errorMessage, eventImage, money, request, RequestError, type Event, type Filters, type Session } from './model';
import { EventMeta, Problem } from './components';

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="field"><span>{label}</span>{children}</label>;
}

type DemoAccount = { role: 'admin' | 'customer'; email: string; password: string };

export function AuthForm({ mode, setMode, onSuccess, onGuest }: {
  mode: 'login' | 'register'; setMode: (value: 'login' | 'register') => void;
  onSuccess: (session: Session) => void; onGuest: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const registration = mode === 'register';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [accounts, setAccounts] = useState<DemoAccount[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    request<{ accounts: DemoAccount[] }>('/demo-accounts', { signal: controller.signal })
      .then(result => setAccounts(result.accounts))
      .catch(() => {}); // Manual sign-in is available while demo choices are unavailable.
    return () => controller.abort();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    const body = Object.fromEntries(new FormData(event.currentTarget));
    try {
      onSuccess(await request<Session>('/auth/' + mode, { method: 'POST', body }));
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return <form className="stack" onSubmit={submit}>
    <p className="muted">{registration ? 'Create an account to reserve tickets and manage your bookings.' : 'Sign in to reserve tickets and manage your bookings.'}</p>
    {!registration && accounts.length > 0 && <div className="flex flex-wrap gap-2" role="group" aria-label="Fill a demo login">
      {accounts.map(account => <button key={account.email} type="button" disabled={busy}
        className="button button-outline button-small" onClick={() => {
          setEmail(account.email);
          setPassword(account.password);
          setError('');
        }}>
        {account.role === 'admin' ? 'Use demo admin' : 'Use demo customer'}
      </button>)}
    </div>}
    {registration && <Field label="Name"><input name="name" autoComplete="name" required maxLength={80} /></Field>}
    <Field label="Email"><input name="email" type="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} required maxLength={254} /></Field>
    <Field label="Password"><input key={mode} name="password" type="password" autoComplete={registration ? 'new-password' : 'current-password'} minLength={registration ? 10 : undefined} maxLength={128} value={password} onChange={event => setPassword(event.target.value)} required /></Field>
    {registration && <small className="muted">Use at least 10 characters.</small>}
    {error && <Problem message={error} />}
    <button className="button button-dark" disabled={busy}>{busy ? 'Please wait…' : registration ? 'Create account' : 'Sign in'} <ArrowRight size={17} /></button>
    <p className="auth-switch">{registration ? 'Already have an account?' : 'New to Afterhours?'}{' '}
      <button type="button" className="inline-link" disabled={busy} onClick={() => { setError(''); setPassword(''); setMode(registration ? 'login' : 'register'); }}>
        {registration ? 'Sign in' : 'Create an account'}
      </button>
    </p>
    <button type="button" className="button button-outline" disabled={busy} onClick={onGuest}>Continue as guest</button>
  </form>;
}

export function FilterForm({ current, apply }: { current: Filters; apply: (values: Partial<Filters>) => void }) {
  const [error, setError] = useState('');
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const values = Object.fromEntries(advancedKeys.map(key => [key, String(data.get(key) ?? '').trim()])) as Pick<Filters, typeof advancedKeys[number]>;
    if (values.dateFrom && values.dateTo && values.dateFrom > values.dateTo) return setError('The end date must be on or after the start date.');
    if (values.minPrice && values.maxPrice && Number(values.minPrice) > Number(values.maxPrice)) return setError('The maximum price must be at least the minimum price.');
    apply(values);
  }
  return <form className="stack" onSubmit={submit}>
    <Field label="Event name"><input name="name" defaultValue={current.name} maxLength={120} /></Field>
    <Field label="Venue"><input name="venue" defaultValue={current.venue} maxLength={120} /></Field>
    <div className="field-grid">
      <Field label="From date (IST)"><input name="dateFrom" type="date" defaultValue={current.dateFrom} /></Field>
      <Field label="To date (IST)"><input name="dateTo" type="date" defaultValue={current.dateTo} /></Field>
      <Field label="Min. price (₹)"><input name="minPrice" type="number" min="0" max="1000000" step=".01" defaultValue={current.minPrice} /></Field>
      <Field label="Max. price (₹)"><input name="maxPrice" type="number" min="0" max="1000000" step=".01" defaultValue={current.maxPrice} /></Field>
    </div>
    {error && <Problem message={error} />}
    <div className="dialog-actions">
      <button type="button" className="button button-outline" onClick={() => apply(Object.fromEntries(advancedKeys.map(key => [key, ''])))}>Clear filters</button>
      <button className="button button-dark">Apply filters</button>
    </div>
  </form>;
}

type CheckoutAttempt = { key: string; tickets: number; priceMinor: number };
const checkoutStorageKey = (userId: string, eventId: string) => 'afterhours-checkout:' + userId + ':' + eventId;

export function pendingCheckout(userId: string, eventId: string): CheckoutAttempt | null {
  try {
    const saved: CheckoutAttempt | null = JSON.parse(sessionStorage.getItem(checkoutStorageKey(userId, eventId)) ?? 'null');
    return saved && typeof saved.key === 'string' && /^[a-f0-9]{32}$/.test(saved.key) &&
      Number.isSafeInteger(saved.tickets) && saved.tickets > 0 &&
      Number.isSafeInteger(saved.priceMinor) && saved.priceMinor >= 0 ? saved : null;
  } catch {
    return null;
  }
}

export function BookForm({ event, token, userId, onSuccess, onError }: {
  event: Event; token: string; userId: string; onSuccess: (reference: string) => void; onError: (error: unknown) => void;
}) {
  const [pending, setPending] = useState(() => pendingCheckout(userId, event.id));
  const [tickets, setTickets] = useState(() => String(pending?.tickets ?? 1));
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const [error, setError] = useState('');
  const count = Number(tickets);
  const canBook = Date.parse(event.startsAt) > Date.now() && event.seatsAvailable > 0;
  const max = pending?.tickets ?? Math.min(event.seatsAvailable, event.priceMinor ? Math.floor(Number.MAX_SAFE_INTEGER / event.priceMinor) : Number.MAX_SAFE_INTEGER);
  const validQuantity = Number.isSafeInteger(count) && count >= 1 && count <= max;
  const storageKey = checkoutStorageKey(userId, event.id);
  const priceMinor = pending?.priceMinor ?? event.priceMinor;

  function clearAttempt() {
    sessionStorage.removeItem(storageKey);
    setPending(null);
  }

  async function submit(form: FormEvent<HTMLFormElement>) {
    form.preventDefault();
    if (submitting.current || (!pending && (!canBook || !validQuantity))) return;
    submitting.current = true;
    setBusy(true);
    setError('');
    try {
      const attempt = pending ?? {
        key: Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join(''),
        tickets: count,
        priceMinor: event.priceMinor,
      };
      sessionStorage.setItem(storageKey, JSON.stringify(attempt));
      setPending(attempt);
      const booking = await request<{ id: string }>('/events/' + event.id + '/book', {
        token, method: 'POST', idempotencyKey: attempt.key,
        body: { tickets: attempt.tickets, expectedPriceMinor: attempt.priceMinor },
      });
      clearAttempt();
      onSuccess(booking.id);
    } catch (error) {
      if (error instanceof RequestError && [400, 404, 409].includes(error.status)) clearAttempt();
      setError(errorMessage(error));
      onError(error);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return <form className="stack" onSubmit={submit}>
    <div className="book-event">
      <img src={eventImage(event.category)} alt="" />
      <div><h3>{event.name}</h3><EventMeta event={event} /></div>
    </div>
    <div className="quantity-row">
      <div><label htmlFor="tickets" className="font-semibold">Tickets</label><p className="muted">{event.seatsAvailable} available</p></div>
      <div className="stepper">
        <button type="button" aria-label="Remove one ticket" disabled={count <= 1 || busy || !!pending} onClick={() => setTickets(String(count - 1))}><Minus size={16} /></button>
        <input id="tickets" type="number" min={1} max={max} step={1} required disabled={busy || !!pending} value={tickets} onChange={form => setTickets(form.target.value)} />
        <button type="button" aria-label="Add one ticket" disabled={count >= max || busy || !!pending} onClick={() => setTickets(String(Math.max(0, count) + 1))}><Plus size={16} /></button>
      </div>
    </div>
    <div className="total-row"><span>Total</span><strong>{money(validQuantity ? count * priceMinor : 0)}</strong></div>
    {error && <Problem message={error} />}
    {pending && !busy && <p className="muted">Retry to check the same request. A retry cannot reserve extra tickets.</p>}
    {!pending && !canBook && <Problem message="This event is no longer available to book." />}
    <button className="button button-dark" disabled={busy || (!pending && (!canBook || !validQuantity))}>
      <Ticket size={18} /> {busy ? 'Reserving…' : pending ? 'Retry booking' : 'Confirm booking'}
    </button>
  </form>;
}

export function BookingSuccess({ id, onView }: { id: string; onView: () => void }) {
  return <div className="stack">
    <span className="success-mark"><Check size={24} /></span>
    <p>Your tickets are reserved. You can find the details under My bookings.</p>
    <div className="receipt-ref"><span>Booking reference</span><strong>{id.slice(0, 8).toUpperCase()}</strong></div>
    <button className="button button-dark" onClick={onView}>View my bookings <ArrowRight size={17} /></button>
  </div>;
}
