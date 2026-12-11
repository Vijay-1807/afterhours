import { ArrowUpRight, Ticket } from 'lucide-react';
import { Empty, EventMeta, Problem } from './components';
import { eventImage, money, type Booking } from './model';

export function Bookings({ bookings, loading, error, cancel, retry }: {
  bookings: Booking[]; loading: boolean; error: string; cancel: (booking: Booking) => void; retry: () => void;
}) {
  return <section className="subpage">
    <p className="eyebrow section-label"><span /> YOUR TICKETS</p>
    <h1>My bookings<span>.</span></h1>
    <p className="subpage-description">See your reservations and manage upcoming tickets.</p>
    {error ? <div className="stack"><Problem message={error} /><button className="button button-outline self-start" onClick={retry}>Try again</button></div>
      : loading && !bookings.length ? <p role="status" className="muted">Loading bookings…</p>
      : !bookings.length ? <Empty title="Your booking list is empty" message="Your tickets will appear here once you reserve an event.">
        <a className="button button-dark" href="#lineup">Explore events <ArrowUpRight size={16} /></a>
      </Empty> : <div className="ticket-list">{bookings.map(booking => <article className="ticket-card" key={booking.id}>
        <img src={eventImage(booking.event.category)} alt="" />
        <div className="ticket-details">
          <div className="flex flex-wrap items-center gap-2">
            <span className={'status-pill status-' + booking.status}>{booking.status}</span>
            {booking.event.deletedAt && <span className="status-pill">Event removed</span>}
            <span className="reference">#{booking.id.slice(0, 8).toUpperCase()}</span>
          </div>
          <h2>{booking.event.name}</h2>
          <EventMeta event={booking.event} />
        </div>
        <div className="ticket-actions">
          <span className="ticket-count"><Ticket size={16} /> {booking.tickets} {booking.tickets === 1 ? 'ticket' : 'tickets'}</span>
          <strong>{money(booking.totalMinor)}</strong>
          {booking.canCancel && Date.parse(booking.event.startsAt) > Date.now() &&
            <button className="button button-outline button-small" onClick={() => cancel(booking)}>Cancel booking</button>}
        </div>
      </article>)}</div>}
  </section>;
}
