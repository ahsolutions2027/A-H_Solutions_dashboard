import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { User } from 'firebase/auth';
import { documentStatus, nextOfferState, type OfferAction, type OfferState, type Staff } from '../shared/domain';
import type { ModuleRecord } from '../shared/modules';
import { pdfBlob } from './pdfClient';
import { DocumentRevision, type RevisionAction } from './DocumentRevision';
import { moduleCatalog, moduleStateLabels } from './moduleCatalog';

export function ModuleDocument({ user, staff, record, demo = false, error = '', busy = false, onUpdate, onRevision, onEdit, onClose }: {
  user: User; staff: Staff; record: ModuleRecord; demo?: boolean; error?: string; busy?: boolean;
  onUpdate?: (action: OfferAction) => void; onRevision?: (action: RevisionAction, reason: string) => void;
  onEdit?: () => void; onClose: () => void;
}) {
  const [dialog, setDialog] = useState<HTMLDialogElement | null>(null);
  const [pdf, setPdf] = useState<string | null>(null);
  const [pdfError, setPdfError] = useState('');
  const role = record.module === 'payslips' && staff.role === 'payroll' ? 'hr' : staff.role;
  useEffect(() => { if (dialog && !dialog.open) dialog.showModal(); }, [dialog]);
  useEffect(() => {
    setPdf(null); setPdfError('');
    let active = true;
    let url: string | undefined;
    void pdfBlob(user, staff, { kind: demo ? 'module-demo' : 'module', record }).then(blob => {
      if (active) { url = URL.createObjectURL(blob); setPdf(url); }
    }).catch(failure => { if (active) setPdfError(failure.message); });
    return () => { active = false; if (url) URL.revokeObjectURL(url); };
  }, [user, staff, record, demo]);
  const actions = [
    ['submit', 'Submit for approval'],
    ['approve', 'Approve document'],
    ['issue', record.state === 'issuing' ? 'Retry issuance' : 'Issue document'],
  ] as const;
  return <dialog className="viewer" ref={setDialog} onCancel={event => { event.preventDefault(); onClose(); }}>
    <header className="panel-title"><div><h2>{moduleCatalog[record.module].title} · {record.title}</h2><p>{demo ? 'Sample / Draft' : (record.state === 'issued' ? documentStatus(record) : moduleStateLabels[record.state]) + ' · Version ' + (record.version ?? 1)}</p></div>
      <button className="icon-button" aria-label="Close document" onClick={onClose}><X size={19}/></button>
    </header>
    {(error || pdfError) && <p className="error" role="alert">{error || pdfError}</p>}
    {pdf ? <iframe title={record.state === 'issued' ? 'Issued PDF' : 'Draft PDF preview'} src={pdf}/> : !pdfError && <p className="empty" role="status">Preparing PDF preview…</p>}
    {(record.voidReason || record.revisionReason) && <p className="detail-alert">{record.voidReason ? 'Void reason' : 'Revision reason'} · {record.voidReason ?? record.revisionReason}</p>}
    {['issued', 'draft', 'review'].includes(record.state) && staff.role === 'admin' && onRevision && <DocumentRevision record={record} busy={busy} onSubmit={onRevision}/>}
    <footer className="viewer-footer">
      {(record.state === 'draft' || (record.module === 'agreements' && record.state === 'issued')) && onEdit && <button type="button" className="button" disabled={busy} onClick={onEdit}>{record.state === 'issued' ? 'Edit agreement' : 'Edit draft'}</button>}
      {pdf && <a className="button" download={`AH-${record.module}-${demo ? record.id : record.id.slice(0, 12)}.pdf`} href={pdf}>Download PDF</a>}
      {record.state !== 'issued' && onUpdate && actions.filter(([name]) => nextOfferState(record.state as OfferState, name, role))
        .map(([name, label]) => <button key={name} className="button primary" disabled={busy || !pdf} onClick={() => onUpdate(name)}>{label}</button>)}
    </footer>
  </dialog>;
}
