import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { ArrowUpRight, CalendarDays, MapPin, Sparkles, Ticket, X } from 'lucide-react';
import { categories, day, eventImage, eventTime, month, money, type Event } from './model';

export function Wordmark() {
  return <span className="wordmark"><span className="brand-icon"><Sparkles size={17} strokeWidth={2.5} /></span>afterhours<span className="brand-dot">.</span></span>;
}

export function Dialog({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const element = ref.current!;
    const trigger = document.activeElement;
    element.showModal();
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      element.close();
      document.body.style.overflow = previous;
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog className="dialog" ref={ref} aria-labelledby="dialog-title"
      onCancel={event => { event.preventDefault(); close(); }}
      onClick={event => { if (event.target === event.currentTarget) close(); }}>
      <div className="dialog-inner">
        <div className="dialog-top">
          <h2 id="dialog-title">{title}</h2>
          <button type="button" className="icon-button" aria-label="Close dialog" onClick={close}><X size={20} /></button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

export function EventMeta({ event }: { event: Pick<Event, 'startsAt' | 'venue'> }) {
  return <div className="event-meta">
    <span><CalendarDays size={15} aria-hidden="true" />{eventTime(event.startsAt)} IST</span>
    <span><MapPin size={15} aria-hidden="true" />{event.venue}</span>
  </div>;
}

export function EventCard({ event, onBook }: { event: Event; onBook: () => void }) {
  const date = new Date(event.startsAt);
  const started = +date <= Date.now();
  const soldOut = event.seatsAvailable <= 0;
  return <article className="event-card">
    <div className="event-photo">
      <img src={eventImage(event.category)} alt="" width="768" height="512" />
      <time className="date-stamp" dateTime={event.startsAt}><strong>{day.format(date)}</strong><span>{month.format(date)}</span></time>
      {soldOut && <span className="photo-tag">Sold out</span>}
    </div>
    <div className="event-info">
      <span className={'category-tag category-' + event.category}>{categories[event.category].single}</span>
      <h3>{event.name}</h3>
      <EventMeta event={event} />
      <div className="event-bottom">
        <div className="flex flex-col">
          <span className="from">Per ticket</span>
          <strong>{event.priceMinor ? money(event.priceMinor) : 'Free'}</strong>
        </div>
        <button type="button" className="button button-dark button-small" onClick={onBook} disabled={soldOut || started}
          aria-label={started ? 'Event started' : soldOut ? 'Sold out' : 'Book ' + event.name}>
          {started ? 'Started' : soldOut ? 'Sold out' : <>Book <ArrowUpRight size={15} aria-hidden="true" /></>}
        </button>
      </div>
    </div>
  </article>;
}

export function Empty({ title, message, children }: { title: string; message: string; children?: ReactNode }) {
  return <div className="empty">
    <Ticket size={26} aria-hidden="true" /><h3>{title}</h3><p>{message}</p>{children}
  </div>;
}

export function Problem({ message }: { message: string }) {
  return <p className="problem" role="alert">{message}</p>;
}
