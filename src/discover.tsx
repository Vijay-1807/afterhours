import { ArrowDown, ArrowUpRight, CalendarDays, Grid2X2, MapPin, Search, SlidersHorizontal, X } from 'lucide-react';
import type { Dispatch, SetStateAction } from 'react';
import { advancedKeys, categories, emptyFilters, eventImage, eventTime, type Category, type Event, type Filters } from './model';
import { Empty, EventCard, Problem } from './components';

export function Hero({ event, book }: { event?: Event; book: (event: Event) => void }) {
  return <section className="hero" aria-labelledby="hero-title">
    <img className="hero-photo" src={eventImage(event?.category ?? 'concert')} alt="" fetchPriority="high" />
    <div className="hero-copy">
      <p className="eyebrow hero-eyebrow"><span className="live-dot" /> THE LIVE EVENT GUIDE</p>
      <h1 id="hero-title">Go out.<br /><em>Feel more.</em></h1>
      <p className="hero-description">Concerts, big ideas, match nights and curtain calls. Find what’s on and get your tickets.</p>
      <a href="#lineup" className="button button-accent">Explore events <ArrowDown size={17} aria-hidden="true" /></a>
    </div>
    {event && <button type="button" className="hero-feature" onClick={() => book(event)} disabled={!event.seatsAvailable || Date.parse(event.startsAt) <= Date.now()}>
      <span className="feature-content"><span className="eyebrow feature-label">FEATURED EVENT</span><strong>{event.name}</strong>
        <span className="feature-detail"><CalendarDays size={14} aria-hidden="true" /> {eventTime(event.startsAt)} IST</span>
        <span className="feature-detail"><MapPin size={14} aria-hidden="true" /> {event.venue}</span></span>
      <span className="feature-icon"><ArrowUpRight size={20} aria-hidden="true" /></span>
    </button>}
  </section>;
}

type DiscoveryProps = {
  events: Event[]; featured?: Event; filters: Filters; setFilters: Dispatch<SetStateAction<Filters>>;
  loading: boolean; error: string; openFilters: () => void; book: (event: Event) => void; retry: () => void;
};

export function Discover({ events, featured, filters, setFilters, loading, error, openFilters, book, retry }: DiscoveryProps) {
  const activeCount = advancedKeys.filter(key => Boolean(filters[key])).length;
  const hasFilters = Object.values(filters).some(Boolean);
  return <>
    <Hero event={featured} book={book} />
    <section className="lineup" id="lineup" aria-labelledby="lineup-title">
      <div className="lineup-head">
        <div>
          <p className="eyebrow section-label"><span /> FIND YOUR NEXT EVENT</p>
          <h2 id="lineup-title">The lineup<span>.</span></h2>
        </div>
        <div className="search-tools">
          <div className="search-box">
            <Search size={19} aria-hidden="true" />
            <input type="search" placeholder="Search events or venues" aria-label="Search events or venues" maxLength={120}
              value={filters.q} onChange={event => setFilters(previous => ({ ...previous, q: event.target.value }))} />
            {filters.q && <button type="button" aria-label="Clear search" onClick={() => setFilters(previous => ({ ...previous, q: '' }))}><X size={17} /></button>}
          </div>
          <button className="button button-outline filter-button" type="button" onClick={openFilters}><SlidersHorizontal size={17} aria-hidden="true" />
            Filters{activeCount > 0 && <span className="filter-count">{activeCount}</span>}
          </button>
        </div>
      </div>
      <div className="lineup-tools">
        <div className="category-picker" aria-label="Event categories">
          <button type="button" aria-pressed={!filters.category} onClick={() => setFilters(previous => ({ ...previous, category: '' }))}><Grid2X2 size={15} /> All events</button>
          {Object.entries(categories).map(([key, { label, icon: Icon }]) => <button key={key} type="button"
            aria-pressed={filters.category === key} onClick={() => setFilters(previous => ({ ...previous, category: key as Category }))}><Icon size={16} /> {label}</button>)}
        </div>
        <span className="results-count" aria-live="polite">{loading ? 'Loading events…' : error ? '' : events.length + (events.length === 1 ? ' event' : ' events')}</span>
      </div>
      {error ? <div className="stack"><Problem message={error} /><button className="button button-outline self-start" onClick={retry}>Try again</button></div>
        : loading && !events.length ? <div className="event-grid" aria-hidden="true">{[1, 2, 3, 4].map(number => <div className="skeleton" key={number} />)}</div>
        : events.length ? <div className="event-grid" aria-busy={loading}>{events.map(event => <EventCard key={event.id} event={event} onBook={() => book(event)} />)}</div>
        : <Empty title={hasFilters ? 'No matching events' : 'No upcoming events'} message={hasFilters ? 'Try a different search or clear your filters.' : 'Check back when the next lineup is announced.'}>
          {hasFilters && <button type="button" className="button button-outline" onClick={() => setFilters({ ...emptyFilters })}>Clear filters</button>}
        </Empty>}
    </section>
  </>;
}
