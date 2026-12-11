import { useState, type FormEvent } from 'react';
import { Edit3, Plus, Trash2 } from 'lucide-react';
import { Empty, EventMeta, Problem } from './components';
import { Field } from './forms';
import { categories, errorMessage, money, request, type Event } from './model';

export type ManageAction = { kind: 'edit' | 'seats' | 'delete'; event: Event } | { kind: 'create' };

export function Admin({ events, loading, error, manage, retry }: {
  events: Event[]; loading: boolean; error: string; manage?: (action: ManageAction) => void; retry: () => void;
}) {
  return <section className="subpage">
    <div className="admin-head"><div><h1>Box office<span>.</span></h1>
      <p className="subpage-description">{manage ? 'Manage your listings and ticket inventory.' : <>Read-only reviewer access. View listings and seat inventory. An administrator can add, edit, restock or delete events. <a className="inline-link" href="https://github.com/Vijay-1807/afterhours#run-locally">Try the local admin demo</a>.</>}</p></div>
      {manage && <button className="button button-dark" onClick={() => manage({ kind: 'create' })}><Plus size={17} /> Add event</button>}
    </div>
    {error ? <div className="stack"><Problem message={error} /><button className="button button-outline self-start" onClick={retry}>Try again</button></div>
      : loading && !events.length ? <p className="muted" role="status">Loading events…</p>
      : !events.length ? <Empty title="No events yet" message={manage ? "Use Add event to publish your first listing." : "Event listings will appear here."} />
      : <div className="ticket-list">{events.map(event => <article className="admin-card" key={event.id}>
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className={'category-tag category-' + event.category}>{categories[event.category].single}</span>
            <span className="reference">{event.code}</span>
          </div>
          <h2>{event.name}</h2><EventMeta event={event} />
        </div>
        <div className="admin-actions">
          <span className="muted">{event.seatsAvailable} available · {money(event.priceMinor)}</span>
          {manage && <div className="flex flex-wrap gap-2">
            <button className="button button-outline button-small" onClick={() => manage({ kind: 'edit', event })}><Edit3 size={15} /> Edit</button>
            <button className="button button-outline button-small" onClick={() => manage({ kind: 'seats', event })}><Plus size={15} /> Add seats</button>
            <button className="button button-outline button-small" onClick={() => manage({ kind: 'delete', event })}><Trash2 size={15} /> Delete</button>
          </div>}
        </div>
      </article>)}</div>}
  </section>;
}

const localStart = (iso: string) => new Date(Date.parse(iso) + 330 * 60000).toISOString().slice(0, 19);
export const manageTitle = { edit: 'Edit event', seats: 'Add seats', delete: 'Delete event', create: 'Add event' };

export function AdminForm({ action, token, onSuccess, onError }: {
  action: ManageAction; token: string; onSuccess: (message: string) => void; onError: (error: unknown) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const event = 'event' in action ? action.event : undefined;
  const editing = action.kind === 'edit' || action.kind === 'create';

  async function submit(form: FormEvent<HTMLFormElement>) {
    form.preventDefault();
    setBusy(true);
    setError('');
    const fields = new FormData(form.currentTarget);
    const path = '/events' + (event ? '/' + event.id : '');
    try {
      if (action.kind === 'delete') {
        await request(path, { token, method: 'DELETE' });
      } else if (action.kind === 'seats') {
        await request(path + '/add-seats', { token, method: 'POST', body: { seats: Number(fields.get('seats')) } });
      } else {
        await request(path, { token, method: event ? 'PUT' : 'POST', body: {
          code: fields.get('code'), name: fields.get('name'), venue: fields.get('venue'), category: fields.get('category'),
          startsAt: new Date(String(fields.get('startsAt')) + '+05:30').toISOString(),
          priceMinor: Math.round(Number(fields.get('price')) * 100), ...(event ? {} : { seats: Number(fields.get('seats')) }),
        } });
      }
      onSuccess({ create: 'Event published.', edit: 'Event updated.', delete: 'Event removed from the lineup.', seats: 'Ticket inventory updated.' }[action.kind]);
    } catch (error) {
      setError(errorMessage(error));
      onError(error);
    } finally {
      setBusy(false);
    }
  }

  return <form className="stack" onSubmit={submit}>
    {action.kind === 'delete' && <p>Remove <strong>{event?.name}</strong> from the lineup? Existing booking records will remain available.</p>}
    {action.kind === 'seats' && <><p>Add ticket inventory for <strong>{event?.name}</strong>. {event?.seatsAvailable} seats are currently available.</p>
      <Field label="Seats to add"><input type="number" name="seats" min="1" max="1000000" step="1" required /></Field></>}
    {editing && <>
      <Field label="Event name"><input name="name" defaultValue={event?.name} maxLength={100} required /></Field>
      <Field label="Venue"><input name="venue" defaultValue={event?.venue} maxLength={120} required /></Field>
      <div className="field-grid">
        <Field label="Event code"><input name="code" defaultValue={event?.code} maxLength={32} pattern="[A-Za-z0-9][A-Za-z0-9\-]*" required /></Field>
        <Field label="Category"><select name="category" defaultValue={event?.category}>{Object.entries(categories).map(([value, category]) => <option value={value} key={value}>{category.single}</option>)}</select></Field>
      </div>
      <Field label="Starts at (IST)"><input name="startsAt" type="datetime-local" step="1" defaultValue={event ? localStart(event.startsAt) : undefined} required /></Field>
      <div className="field-grid">
        <Field label="Ticket price (₹)"><input name="price" type="number" min="0" max="1000000" step=".01" defaultValue={event && event.priceMinor / 100} required /></Field>
        {!event && <Field label="Available seats"><input name="seats" type="number" min="0" step="1" defaultValue="50" required /></Field>}
      </div>
    </>}
    {error && <Problem message={error} />}
    <button className={'button ' + (action.kind === 'delete' ? 'button-danger' : 'button-dark')} disabled={busy}>{busy ? 'Saving…' : manageTitle[action.kind]}</button>
  </form>;
}
