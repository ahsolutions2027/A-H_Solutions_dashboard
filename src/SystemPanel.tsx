import { useState } from 'react';
import type { User } from 'firebase/auth';
import { backupCollections, issuedCollections } from '../shared/system';
import { api } from './client';

type Usage = { collections: { collection: string; total: number }[]; records: number; at: string };
type Problem = { id: string; title: string; issue: string };

/** Administrator tools: how much is stored, a full backup you can keep, and a check that every issued PDF is still intact. */
export function SystemPanel({ user }: { user: User }) {
  const [usage, setUsage] = useState<Usage | null>(null);
  const [status, setStatus] = useState('');
  const [problems, setProblems] = useState<Problem[] | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(task: () => Promise<void>) {
    setBusy(true); setStatus('');
    try { await task(); } catch (failure) { setStatus((failure as Error).message); }
    finally { setBusy(false); }
  }
  const refresh = () => run(async () => setUsage(await api<Usage>(user, '/system/usage')));

  const checkArchive = () => run(async () => {
    let checked = 0; const found: Problem[] = [];
    for (const collection of issuedCollections) {
      let cursor: string | null = null;
      do {
        setStatus(`Checking issued documents… ${checked} checked`);
        const page: { checked: number; problems: Problem[]; next: string | null } = await api(user, `/system/verify?collection=${collection}${cursor ? '&cursor=' + encodeURIComponent(cursor) : ''}`);
        checked += page.checked; found.push(...page.problems); cursor = page.next;
      } while (cursor);
    }
    setProblems(found);
    setStatus(found.length ? `${checked} documents checked. ${found.length} need attention.` : `All ${checked} issued documents are intact.`);
  });

  const repair = () => run(async () => {
    let checked = 0, repaired = 0; const found: Problem[] = [];
    for (const collection of issuedCollections) {
      let cursor: string | null = null;
      do {
        setStatus(`Repairing from the backup copies… ${checked} checked`);
        const page: { checked: number; problems: Problem[]; repaired: number; next: string | null } = await api(user, `/system/repair?collection=${collection}${cursor ? '&cursor=' + encodeURIComponent(cursor) : ''}`, {});
        checked += page.checked; repaired += page.repaired; found.push(...page.problems); cursor = page.next;
      } while (cursor);
    }
    setProblems(found);
    setStatus(found.length ? `${repaired} repaired. ${found.length} could not be repaired: restore those files from your own backup.` : `${repaired} repaired. All ${checked} issued documents are intact in both places.`);
  });

  const backup = () => run(async () => {
    const data: Record<string, object[]> = {};
    for (const collection of backupCollections) {
      data[collection] = [];
      let cursor: string | null = null;
      do {
        setStatus(`Collecting ${collection}… ${Object.values(data).reduce((sum, rows) => sum + rows.length, 0)} records`);
        const page: { items: object[]; next: string | null } = await api(user, `/system/backup?collection=${collection}${cursor ? '&cursor=' + encodeURIComponent(cursor) : ''}`);
        data[collection].push(...page.items); cursor = page.next;
      } while (cursor);
    }
    const json = JSON.stringify({ app: 'ah-dashboard', format: 2, exportedAt: new Date().toISOString(), collections: data });
    const compressed = typeof CompressionStream === 'undefined' ? null
      : await new Response(new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'))).blob();
    const url = URL.createObjectURL(compressed ?? new Blob([json], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url; link.download = `ah-dashboard-backup-${new Date().toISOString().slice(0, 10)}.json${compressed ? '.gz' : ''}`; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    setStatus(`Backup downloaded: ${Object.values(data).reduce((sum, rows) => sum + rows.length, 0)} records. It contains personal and payroll data, so store it securely.`);
  });

  return <section className="panel">
    <header className="panel-title"><div><h2>System</h2><p>Storage, backups and the PDF archive. Administrators only.</p></div></header>
    <div className="record-actions">
      <button type="button" className="button" disabled={busy} onClick={() => void refresh()}>Show storage use</button>
      <button type="button" className="button" disabled={busy} onClick={() => void checkArchive()}>Check issued PDFs</button>
      {problems && problems.length > 0 && <button type="button" className="button" disabled={busy} onClick={() => void repair()}>Repair from backup copies</button>}
      <button type="button" className="button" disabled={busy} onClick={() => void backup()}>Download full backup</button>
    </div>
    {status && <p role="status">{status}</p>}
    {usage && <dl className="details">{usage.collections.map(row => <div key={row.collection}><dt>{row.collection.replace(/^portal_?/, '') || 'staff'}</dt><dd>{row.total}</dd></div>)}
      <div><dt>Total records</dt><dd>{usage.records}</dd></div></dl>}
    {problems && problems.length > 0 && <ul className="queue">{problems.map(problem => <li key={problem.id}><div><strong>{problem.title}</strong><span>{problem.issue}</span></div></li>)}</ul>}
  </section>;
}
