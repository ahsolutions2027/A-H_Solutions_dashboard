import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { api, type PageResult } from './client';

/** Searches the whole register on the server once two or more characters are typed. Returns null while the box is empty. */
export function useSearch<T>(user: User, path: string, phrase: string) {
  const text = phrase.trim();
  const [found, setFound] = useState<{ phrase: string; items: T[]; next: string | null; failed?: string } | null>(null);
  useEffect(() => {
    if (text.length < 2) { setFound(null); return; }
    let current = true;
    const timer = window.setTimeout(() => {
      const separator = path.includes('?') ? '&' : '?';
      void api<PageResult<T>>(user, `${path}${separator}q=${encodeURIComponent(text)}`)
        .then(result => { if (current) setFound({ phrase: text, ...result }); })
        .catch(failure => { if (current) setFound({ phrase: text, items: [], next: null, failed: (failure as Error).message }); });
    }, 300);
    return () => { current = false; window.clearTimeout(timer); };
  }, [user, path, text]);
  return text.length >= 2 ? { items: found?.phrase === text ? found.items : null, more: found?.next ?? null, failed: found?.failed } : null;
}
