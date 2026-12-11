import { ArrowUpRight, Search, SlidersHorizontal, X } from 'lucide-react';
import type { Dispatch, SetStateAction } from 'react';
import { advancedKeys, categories, day, emptyFilters, eventImage, month, type Category, type Event, type Filters } from './model';
import { Empty, EventCard, EventMeta, Problem } from './components';

function Hero({ event, book, resume }: { event?: Event; book: (event: Event) => void; resume: boolean }) {
  const soldOut = event && event.seatsAvailable <= 0;
  const started = event && Date.parse(event.startsAt) <= Date.now();
  const date = event && new Date(event.startsAt);

  return <section className="hero" aria-labelledby="hero-title">
    <div className="hero-art">
      <img className="hero-photo" src={eventImage(event?.category ?? 'concert')} alt="" fetchPriority="high" />
      {event && date && <>
        <svg className="filter-defs" aria-hidden="true" width="0" height="0">
          <defs><filter id="glass-refraction" colorInterpolationFilters="sRGB">
            <feImage href="/glass-map.png" width="100%" height="100%" result="lens" />
            <feDisplacementMap in="SourceGraphic" in2="lens" scale="24" xChannelSelector="R" yChannelSelector="G" />
          </filter></defs>
        </svg>
        <div className="hero-date glass-lens" aria-hidden="true">
          <strong>{day.format(date)}</strong><span>{month.format(date)}</span>
        </div>
      </>}
    </div>
    <div className="hero-copy">
      <p className="eyebrow hero-eyebrow">{event ? 'Featured ' + categories[event.category].single.toLowerCase() : 'Event discovery'}</p>
      <h1 id="hero-title">{event?.name ?? 'Upcoming events'}</h1>
      {event && <>
        <EventMeta event={event} />
        <button type="button" className="button button-accent" onClick={() => book(event)} disabled={!resume && (soldOut || started)}>
          {resume ? 'Resume booking' : started ? 'Event started' : soldOut ? 'Sold out' : <>Book tickets <ArrowUpRight size={18} aria-hidden="true" /></>}
        </button>
      </>}
    </div>
  </section>;
}

type DiscoveryProps = {
  events: Event[]; featured?: Event; filters: Filters; setFilters: Dispatch<SetStateAction<Filters>>;
  loading: boolean; error: string; openFilters: () => void; book: (event: Event) => void; retry: () => void; hasPending: (event: Event) => boolean;
};

export function Discover({ events, featured, filters, setFilters, loading, error, openFilters, book, retry, hasPending }: DiscoveryProps) {
  const activeCount = advancedKeys.filter(key => Boolean(filters[key])).length;
  const hasFilters = Object.values(filters).some(Boolean);
  return <>
    <Hero event={featured} book={book} resume={!!featured && hasPending(featured)} />
    <section className="lineup" id="lineup" aria-labelledby="lineup-title">
      <div className="lineup-head">
        <h2 id="lineup-title">Upcoming events</h2>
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
          <button type="button" aria-pressed={!filters.category} onClick={() => setFilters(previous => ({ ...previous, category: '' }))}>All events</button>
          {Object.entries(categories).map(([key, { label }]) => <button key={key} type="button"
            aria-pressed={filters.category === key} onClick={() => setFilters(previous => ({ ...previous, category: key as Category }))}>{label}</button>)}
        </div>
        <span className="results-count" aria-live="polite">{loading ? 'Loading events…' : error ? '' : events.length + (events.length === 1 ? ' event' : ' events')}</span>
      </div>
      {error ? <div className="stack"><Problem message={error} /><button className="button button-outline self-start" onClick={retry}>Try again</button></div>
        : loading && !events.length ? <div className="event-grid" aria-hidden="true">{[1, 2, 3, 4].map(number => <div className="skeleton" key={number} />)}</div>
        : events.length ? <div className="event-grid" aria-busy={loading}>{events.map(event => <EventCard key={event.id} event={event} resume={hasPending(event)} onBook={() => book(event)} />)}</div>
        : <Empty title={hasFilters ? 'No matching events' : 'No upcoming events'} message={hasFilters ? 'Try a different search or clear your filters.' : 'Check back when the next lineup is announced.'}>
          {hasFilters && <button type="button" className="button button-outline" onClick={() => setFilters({ ...emptyFilters })}>Clear filters</button>}
        </Empty>}
    </section>
  </>;
}
