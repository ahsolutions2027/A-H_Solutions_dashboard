import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { api, type PageResult } from './client';

/** Searches the whole register on the server once two or more characters are typed. Returns null while the box is empty. */
export function useSearch<T>(user: User, path: string, phrase: string, enabledForFilters = false, revision = 0) {
  const text = phrase.trim();
  const enabled = text.length >= 2 || enabledForFilters;
  const [found, setFound] = useState<{ key: string; items: T[]; next: string | null; failed?: string } | null>(null);
  const key = JSON.stringify([path, text, revision]);
  useEffect(() => {
    if (!enabled) { setFound(null); return; }
    let current = true;
    const timer = window.setTimeout(() => {
      const separator = path.includes('?') ? '&' : '?';
      void api<PageResult<T>>(user, `${path}${separator}q=${encodeURIComponent(text)}`)
        .then(result => { if (current) setFound({ key, ...result }); })
        .catch(failure => { if (current) setFound({ key, items: [], next: null, failed: (failure as Error).message }); });
    }, 300);
    return () => { current = false; window.clearTimeout(timer); };
  }, [user, path, text, key, enabled]);
  const result = found?.key === key ? found : null;
  return enabled ? { items: result?.items ?? null, more: result?.next ?? null, failed: result?.failed } : null;
}
