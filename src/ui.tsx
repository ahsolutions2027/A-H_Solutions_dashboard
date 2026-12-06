import { useEffect, useState, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import type { User } from 'firebase/auth';
import { api } from './client';

/** Shown instead of a bare sentence when a list has nothing to show. */
export function Empty({ icon: Icon, title, hint, children }: { icon: LucideIcon; title: string; hint?: string; children?: ReactNode }) {
  return <div className="empty-state" role="status">
    <span className="empty-icon" aria-hidden="true"><Icon size={22}/></span>
    <strong>{title}</strong>
    {hint && <p>{hint}</p>}
    {children}
  </div>;
}

/** Placeholder lines while a list loads; keeps the page from jumping. */
export function SkeletonList({ rows = 4, label = 'Loading' }: { rows?: number; label?: string }) {
  return <div className="skeleton-list" role="status" aria-label={label}>
    {Array.from({ length: rows }, (_, index) => <div key={index} className="skeleton-row"><span className="skeleton w-40"/><span className="skeleton w-70"/></div>)}
  </div>;
}

export function SkeletonTable({ columns, rows = 5 }: { columns: number; rows?: number }) {
  return <div className="table-wrap" role="status" aria-label="Loading"><table className="skeleton-table"><tbody>
    {Array.from({ length: rows }, (_, row) => <tr key={row}>{Array.from({ length: columns }, (_, cell) => <td key={cell}><span className={cell === 0 ? 'skeleton w-70' : 'skeleton w-40'}/></td>)}</tr>)}
  </tbody></table></div>;
}

/** Loads one address when the screen opens. Several of these on a page load side by side, not one after another. */
export function useLoad<T>(user: User, path: string) {
  const [state, setState] = useState<{ data?: T; error?: string }>({});
  useEffect(() => {
    let current = true;
    setState({});
    void api<T>(user, path).then(data => { if (current) setState({ data }); })
      .catch(failure => { if (current) setState({ error: (failure as Error).message }); });
    return () => { current = false; };
  }, [user, path]);
  return state;
}

export const shortDate = (iso: string) => new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }).format(new Date(iso));
