import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ArrowUpRight, Compass, LogOut, Settings2, Ticket, UserRound } from 'lucide-react';
import { Admin, AdminForm, manageTitle, type ManageAction } from './admin';
import { Bookings } from './bookings';
import { Dialog, Empty, Problem, Wordmark } from './components';
import { Discover } from './discover';
import { AuthForm, BookForm, BookingSuccess, FilterForm, pendingCheckout } from './forms';
import { emptyFilters, errorMessage, RequestError, request, searchParams, type Booking, type Event, type Session } from './model';

const sessionKey = 'afterhours-session';
type Modal = { kind: 'auth'; event?: Event } | { kind: 'book'; event: Event } | { kind: 'receipt'; id: string } |
  { kind: 'filters' } | { kind: 'cancel'; booking: Booking } | { kind: 'admin'; action: ManageAction };

function restoreSession(): Session | null {
  try {
    const raw = sessionStorage.getItem(sessionKey);
    const saved: Session | null = raw ? JSON.parse(raw) : null;
    return saved?.token && saved.user?.id ? saved : null;
  } catch {
    return null;
  }
}

function useResource<T>(path: string | null, token: string | undefined, refresh: number, unauthorized: () => void) {
  const initial = { error: '', loading: true };
  const [state, setState] = useState<{ data?: T; error: string; loading: boolean; token?: string; path?: string }>(initial);

  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    setState(previous => ({ data: previous.token === token && previous.path === path ? previous.data : undefined, token, path, loading: true, error: '' }));
    request<T>(path, { token, signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) setState({ data, token, path, loading: false, error: '' });
    }).catch(error => {
      if (controller.signal.aborted) return;
      if (error instanceof RequestError && error.status === 401 && token) unauthorized();
      else setState({ token, path, loading: false, error: errorMessage(error) });
    });
    return () => controller.abort();
  }, [path, token, refresh, unauthorized]);
  return state.token === token && state.path === path ? state : { ...initial, data: undefined };
}

function currentPage(): 'discover' | 'bookings' | 'admin' {
  if (location.hash === '#bookings') return 'bookings';
  if (location.hash === '#box-office') return 'admin';
  return 'discover';
}

function Nav({ page, session, signIn, signOut }: {
  page: ReturnType<typeof currentPage>; session: Session | null; signIn: () => void; signOut: () => void;
}) {
  return <header className="header">
    <div className="frame header-inner">
      <a className="brand" href="#discover" aria-label="Afterhours home"><Wordmark /></a>
      <nav className="nav" aria-label="Primary">
        <a href="#discover" aria-current={page === 'discover' ? 'page' : undefined}><Compass size={16} /> Discover</a>
        {session?.user.role !== 'reviewer' && <a href="#bookings" aria-current={page === 'bookings' ? 'page' : undefined}><Ticket size={16} /> My bookings</a>}
        {(session?.user.role === 'admin' || session?.user.role === 'reviewer') && <a href="#box-office" aria-current={page === 'admin' ? 'page' : undefined}><Settings2 size={16} /> Box office</a>}
      </nav>
      {session ? <div className="user-actions"><span className="user-name"><UserRound size={15} /> {session.user.name}</span>
        <button className="icon-button" type="button" aria-label="Sign out" title="Sign out" onClick={signOut}><LogOut size={17} /></button></div>
        : <button className="button button-dark sign-in" type="button" onClick={signIn}><UserRound size={16} /> Sign in</button>}
    </div>
  </header>;
}

function CancelForm({ booking, token, done, onError }: {
  booking: Booking; token: string; done: () => void; onError: (error: unknown) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function cancel(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await request('/bookings/' + booking.id + '/cancel', { token, method: 'POST' });
      done();
    } catch (error) {
      setError(errorMessage(error));
      onError(error);
    } finally {
      setBusy(false);
    }
  }
  return <form className="stack" onSubmit={cancel}>
    <p>Cancel your reservation for <strong>{booking.event.name}</strong>? Your {booking.tickets === 1 ? 'ticket will' : 'tickets will'} return to the event’s available inventory.</p>
    {error && <Problem message={error} />}
    <button className="button button-danger" disabled={busy}>{busy ? 'Cancelling…' : 'Confirm cancellation'}</button>
  </form>;
}

export default function App() {
  const [session, setSession] = useState(restoreSession);
  const [page, setPage] = useState(currentPage);
  const [filters, setFilters] = useState({ ...emptyFilters });
  const [query, setQuery] = useState('');
  const [modal, setModal] = useState<Modal | null>(null);
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [version, setVersion] = useState(0);
  const [notice, setNotice] = useState('');
  const token = session?.token;
  const userId = session?.user.id;
  const isReviewer = session?.user.role === 'reviewer';
  const canManage = session?.user.role === 'admin';

  const refresh = () => setVersion(value => value + 1);
  const storeSession = useCallback((value: Session | null) => {
    if (value) sessionStorage.setItem(sessionKey, JSON.stringify(value));
    else sessionStorage.removeItem(sessionKey);
    setSession(value);
  }, []);

  const unauthorized = useCallback(() => {
    storeSession(null);
    setMode('login');
    setModal(previous => previous?.kind === 'book' ? { kind: 'auth', event: previous.event } : { kind: 'auth' });
    setNotice('Your session ended. Please sign in again.');
  }, [storeSession]);

  useEffect(() => {
    function update() {
      setPage(currentPage());
      requestAnimationFrame(() => {
        if (location.hash === '#lineup') document.getElementById('lineup')?.scrollIntoView();
        else if (location.hash !== '#main') window.scrollTo({ top: 0 });
      });
    }
    window.addEventListener('hashchange', update);
    update();
    return () => window.removeEventListener('hashchange', update);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setQuery(searchParams(filters)), 200);
    return () => clearTimeout(timer);
  }, [filters]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 4500);
    return () => clearTimeout(timer);
  }, [notice]);

  const catalog = token ? '/events' : '/catalog';
  const base = useResource<{ events: Event[] }>(page === 'discover' ? catalog : null, token, version, unauthorized);
  const filteredPath = catalog + (token ? '/search' : '') + '?' + query;
  const filtered = useResource<{ events: Event[] }>(page === 'discover' && query ? filteredPath : null, token, version, unauthorized);
  const bookings = useResource<{ bookings: Booking[] }>(page === 'bookings' && token && !isReviewer ? '/bookings/me' : null, token, version, unauthorized);
  const admin = useResource<{ events: Event[]; sandbox: boolean }>(page === 'admin' && (canManage || isReviewer) ? '/admin/events' : null, token, version, unauthorized);
  const results = query ? filtered : base;
  const allEvents = base.data?.events ?? [];
  const featured = allEvents.find(event => event.code === 'NIGHT-SIGNAL') ?? allEvents.find(event => event.seatsAvailable > 0);

  function signIn(event?: Event) {
    setMode('login');
    setModal({ kind: 'auth', event });
  }

  function book(event: Event) {
    if (isReviewer) setNotice('Sign out of the reviewer account before booking tickets.');
    else if (token) setModal({ kind: 'book', event });
    else signIn(event);
  }

  function failed(error: unknown) {
    if (error instanceof RequestError && error.status === 401) unauthorized();
    else if (error instanceof RequestError && [404, 409].includes(error.status)) refresh();
  }

  function finished(message: string) {
    setModal(null);
    setNotice(message);
    refresh();
  }

  const close = () => setModal(null);
  const dialogTitle = modal && (modal.kind === 'auth' ? (mode === 'login' ? 'Sign in' : 'Create your account')
    : modal.kind === 'book' ? 'Book tickets' : modal.kind === 'receipt' ? 'Booking confirmed'
    : modal.kind === 'cancel' ? 'Cancel booking?' : modal.kind === 'filters' ? 'Filter events'
    : manageTitle[modal.action.kind]);

  return <>
    <a href="#main" className="skip-link">Skip to content</a>
    <Nav page={page} session={session} signIn={() => signIn()} signOut={() => {
      storeSession(null);
      close();
      location.hash = '#discover';
      setNotice('Signed out.');
    }} />
    <main className="frame main" id="main">
      {page === 'discover' && <Discover events={results.data?.events ?? []} featured={featured} filters={filters} setFilters={setFilters}
        loading={results.loading} error={results.error} retry={refresh} openFilters={() => setModal({ kind: 'filters' })} book={book}
        hasPending={event => Boolean(userId && pendingCheckout(userId, event.id))} />}
      {page === 'bookings' && (session && !isReviewer ? <Bookings key={session.user.id} bookings={bookings.data?.bookings ?? []} loading={bookings.loading}
        error={bookings.error} retry={refresh} cancel={booking => setModal({ kind: 'cancel', booking })} />
        : <section className="subpage"><h1>My bookings<span>.</span></h1>
          <Empty title="Sign in to see your tickets" message="Your reservations and booking details will be here.">
            <button className="button button-dark" onClick={() => signIn()}>Sign in <ArrowUpRight size={16} /></button>
          </Empty></section>)}
      {page === 'admin' && (canManage || isReviewer ?
        <Admin events={admin.data?.events ?? []} sandbox={admin.data?.sandbox} loading={admin.loading} error={admin.error} retry={refresh}
          manage={canManage ? action => setModal({ kind: 'admin', action }) : undefined} />
        : <section className="subpage"><h1>Box office<span>.</span></h1><Empty title="Administrator access" message="Sign in with an administrator or reviewer account to open the Box office.">
          <button className="button button-dark" onClick={() => signIn()}>Sign in <ArrowUpRight size={16} /></button>
        </Empty></section>)}
    </main>
    <footer className="footer"><div className="frame footer-inner"><a className="brand" href="#discover" aria-label="Afterhours home"><Wordmark /></a>
      <p>Demo ticketing platform · All event times in IST</p><a className="footer-link" href="#lineup">Explore events <ArrowUpRight size={15} /></a></div></footer>
    <div className="toast-region" role="status">{notice && <span>{notice}</span>}</div>
    {modal && dialogTitle && <Dialog key={modal.kind} title={dialogTitle} close={close}>
      {modal.kind === 'auth' && <AuthForm mode={mode} setMode={setMode} onGuest={() => {
        close();
        location.hash = '#discover';
      }} onSuccess={value => {
        storeSession(value);
        setNotice('Signed in as ' + value.user.name + '.');
        if (value.user.role === 'reviewer') {
          close();
          location.hash = '#box-office';
        } else setModal(modal.event ? { kind: 'book', event: modal.event } : null);
      }} />}
      {modal.kind === 'filters' && <FilterForm current={filters} apply={values => { setFilters(previous => ({ ...previous, ...values })); close(); }} />}
      {modal.kind === 'book' && token && userId && <BookForm event={allEvents.find(event => event.id === modal.event.id) ?? modal.event}
        token={token} userId={userId} onError={failed} onSuccess={id => { setModal({ kind: 'receipt', id }); refresh(); }} />}
      {modal.kind === 'receipt' && <BookingSuccess id={modal.id} onView={() => { close(); location.hash = '#bookings'; }} />}
      {modal.kind === 'cancel' && token && <CancelForm booking={modal.booking} token={token} done={() => finished('Booking cancelled.')} onError={failed} />}
      {modal.kind === 'admin' && token && <AdminForm action={modal.action} token={token} onSuccess={finished} onError={failed} />}
    </Dialog>}
  </>;
}
