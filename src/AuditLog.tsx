import { Search } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { api, type PageResult } from './client';
import { SkeletonTable } from './ui';

type Entry = { id: string; actor: string; action: string; recordId: string; at: string };
const sentence = (action: string) => {
  const text = action.replace(/[-:_]+/g, ' ').replace(/^portal /, '').trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
};
const when = (iso: string) => new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' }).format(new Date(iso));

/** A read-only record of who did what, newest first. Entries are written by the server and cannot be changed here. */
export function AuditLog({ user }: { user: User }) {
  const [items, setItems] = useState<Entry[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const load = useCallback(async (cursor?: string | null) => {
    setLoading(true); setError('');
    try {
      const page = await api<PageResult<Entry>>(user, '/system/audit' + (cursor ? '?cursor=' + encodeURIComponent(cursor) : ''));
      setItems(previous => cursor ? [...previous, ...page.items] : page.items); setNext(page.next);
    } catch (failure) { setError((failure as Error).message); } finally { setLoading(false); }
  }, [user]);
  useEffect(() => { void load(); }, [load]);
  const text = filter.trim().toLowerCase();
  const shown = text ? items.filter(item => `${item.actor} ${sentence(item.action)} ${item.recordId}`.toLowerCase().includes(text)) : items;
  return <section className="panel">
    <header className="panel-title"><div><h2>Activity log</h2><p>Every change made in the portal, newest first. Entries cannot be edited or removed.</p></div>
      <label className="search"><Search aria-hidden="true"/><input aria-label="Filter the loaded activity" value={filter} onChange={event => setFilter(event.target.value)} placeholder="Filter by person or action"/></label></header>
    {error && <p className="error" role="alert">{error}</p>}
    <div className="table-wrap stack"><table><thead><tr><th scope="col">When</th><th scope="col">Who</th><th scope="col">Action</th><th scope="col">Record</th></tr></thead>
      <tbody>{shown.map(item => <tr key={item.id}><td data-label="When">{when(item.at)}</td><td data-label="Who">{item.actor}</td><td data-label="Action">{sentence(item.action)}</td><td data-label="Record"><code>{item.recordId.slice(0, 18)}</code></td></tr>)}</tbody></table></div>
    {!shown.length && !loading && <p className="empty">{text ? 'No loaded entries match. Load more to look further back.' : 'Nothing has been recorded yet.'}</p>}
    {loading && !items.length && <SkeletonTable columns={4}/>}
    {next && !loading && <button className="button more" onClick={() => void load(next)}>Load older entries</button>}
  </section>;
}
