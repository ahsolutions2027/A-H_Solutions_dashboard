import { useState, type FormEvent } from 'react';
import type { DocumentVersion } from '../shared/domain';

export function DocumentRevision({ record, busy, onSubmit }: {
  record: DocumentVersion; busy: boolean; onSubmit: (action: 'reissue' | 'void', reason: string) => void;
}) {
  const [action, setAction] = useState<'reissue' | 'void' | null>(null);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (action) onSubmit(action, String(new FormData(event.currentTarget).get('reason')).trim());
  }
  if (action) return <form className="record-actions" onSubmit={submit}>
    <label>{action === 'void' ? 'Reason for voiding' : 'Reason for reissue'}
      <input name="reason" maxLength={500} required disabled={busy}/>
    </label>
    <button className="button primary" disabled={busy}>{action === 'void' ? 'Mark document void' : 'Create replacement draft'}</button>
    <button type="button" className="button" disabled={busy} onClick={() => setAction(null)}>Cancel</button>
  </form>;
  if (record.voidedAt && record.replacementId) return null;
  return <div className="record-actions">
    <button className="button" disabled={busy} onClick={() => record.replacementId ? onSubmit('reissue', 'Open linked replacement') : setAction('reissue')}>
      {record.replacementId ? 'Open replacement' : 'Reissue'}
    </button>
    {!record.voidedAt && <button className="button" disabled={busy} onClick={() => setAction('void')}>Void</button>}
  </div>;
}
