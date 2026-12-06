import { useEffect, useState, type FormEvent } from 'react';
import { ArrowUpRight, CircleCheck, Download, FileText, Plus, Search, X } from 'lucide-react';
import type { User } from 'firebase/auth';
import { documentStatus, nextOfferState, type OfferAction, type OfferState, type Staff } from '../shared/domain';
import { canCreateModule, canReadModule, isDocumentModule, type ModuleKey, type ModuleRecord } from '../shared/modules';
import { useSearch } from './useSearch';
import { Empty, SkeletonTable } from './ui';
import { downloadCsv, fetchAll, fileDate } from './csv';
import { api, type PageResult } from './client';
import { finishIssue, pdfBlob } from './pdfClient';
import { ModuleForm, type ModuleOptions } from './ModuleForm';
import { DocumentRevision, type RevisionAction } from './DocumentRevision';
import { PayrollRun } from './PayrollRun';
import { Milestones, ProjectHistory } from './ProjectHistory';
import { moduleCatalog, moduleStateLabels, recordValue } from './moduleCatalog';

const emptyPage = { items: [], next: null };
const emptyOptions = { employees: [], projects: [] };
const statusBadge = (state: ModuleRecord['state']) => <span className={'status ' + state}>{moduleStateLabels[state]}</span>;

export function ModuleRegister({ module, user, staff, queue }: { module: ModuleKey; user: User; staff: Staff; queue: string }) {
  const config = moduleCatalog[module];
  const allowed = canReadModule(module, staff.role);
  const [data, setData] = useState<PageResult<ModuleRecord>>(emptyPage);
  const [options, setOptions] = useState<ModuleOptions>(emptyOptions);
  const [selected, setSelected] = useState<ModuleRecord | null>(null);
  const [form, setForm] = useState<'create' | 'edit' | null>(null);
  const [loading, setLoading] = useState(allowed);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState('');
  const [assignmentRefresh, setAssignmentRefresh] = useState(0);
  const [milestoneRefresh, setMilestoneRefresh] = useState(0);
  const path = '/modules/' + module;
  const states = queue ? 'states=' + encodeURIComponent(queue) : '';
  const searchParams = [filters, states].filter(Boolean).join('&');
  const listPath = searchParams ? path + '?' + searchParams : path;
  const filterable = ['attendance', 'reports'].includes(module);
  const searched = useSearch<ModuleRecord>(user, listPath, allowed ? search : '');

  useEffect(() => {
    if (!allowed || !filterable) return;
    let current = true;
    void api<ModuleOptions>(user, path + '/options').then(result => { if (current) setOptions(result); })
      .catch(failure => { if (current) setError(failure.message); });
    return () => { current = false; };
  }, [allowed, filterable, path, user]);

  useEffect(() => {
    if (!allowed) return;
    let current = true;
    setLoading(true); setError('');
    void api<PageResult<ModuleRecord>>(user, listPath).then(result => {
      if (current) setData(result);
    }).catch(failure => { if (current) setError(failure.message); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [allowed, listPath, user]);

  async function mutate(action: () => Promise<void>) {
    setBusy(true); setError(''); setNotice('');
    try { await action(); } catch (failure) { setError((failure as Error).message); }
    finally { setBusy(false); }
  }

  function upsert(record: ModuleRecord) {
    setData(previous => ({
      ...previous,
      items: previous.items.some(item => item.id === record.id)
        ? previous.items.map(item => item.id === record.id ? record : item)
        : [record, ...previous.items],
    }));
    setSelected(record);
  }

  function startForm(mode: 'create' | 'edit', record?: ModuleRecord) {
    void mutate(async () => {
      setOptions(await api<ModuleOptions>(user, path + '/options'));
      setSelected(record ?? null);
      setForm(mode);
    });
  }

  function openRecord(record: ModuleRecord) {
    setError(''); setNotice(''); setSelected(record); setForm(null);
    if (staff.role === 'admin' && ['projects', 'government', 'credentials'].includes(module)) {
      void mutate(async () => { setOptions(await api<ModuleOptions>(user, path + '/options')); });
    }
  }

  function save(fields: Record<string, unknown>) {
    void mutate(async () => {
      const record = form === 'edit' && selected
        ? isDocumentModule(module)
          ? await api<ModuleRecord>(user, `${path}/${selected.id}/edit`, { updatedAt: selected.updatedAt, fields })
          : await api<ModuleRecord>(user, `${path}/${selected.id}/action`, { action: module === 'attendance' ? 'request-correction' : 'update', fields })
        : await api<ModuleRecord>(user, path, fields);
      setForm(null);
      upsert(record);
      setNotice(module === 'credentials' ? 'Field account created. The staff member can set their password using the sign-in page.' : 'Record saved.');
    });
  }

  function update(action: string, projectId?: string) {
    if (!selected) return;
    const id = selected.id;
    void mutate(async () => {
      let updated = await api<ModuleRecord>(user, `${path}/${id}/action`, { action, ...(projectId ? { projectId } : {}) });
      // The server reserved the issue; the official PDF is built here and uploaded to complete it.
      if (action === 'issue' && updated.state === 'issuing' && isDocumentModule(updated.module)) updated = await finishIssue<ModuleRecord>(user, { kind: 'module', record: updated });
      upsert(updated);
      setNotice('Record updated.');
    });
  }

  function assign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    const id = selected.id;
    const employeeId = new FormData(event.currentTarget).get('employeeId');
    void mutate(async () => {
      await api(user, `${path}/${id}/assign`, { employeeId });
      setAssignmentRefresh(count => count + 1);
      setNotice('Employee assigned to this project.');
    });
  }

  async function loadMore() {
    if (!data.next) return;
    await mutate(async () => {
      const result = await api<PageResult<ModuleRecord>>(user, path + '?cursor=' + encodeURIComponent(data.next!));
      setData(previous => {
        const known = new Set(previous.items.map(item => item.id));
        return { items: [...previous.items, ...result.items.filter(item => !known.has(item.id))], next: result.next };
      });
    });
  }

  function revise(action: RevisionAction, reason: string) {
    if (!selected) return;
    void mutate(async () => {
      const result = await api<ModuleRecord | { discarded: true }>(user, `${path}/${selected.id}/revision`, { action, reason });
      if ('discarded' in result) {
        setData(previous => ({ ...previous, items: previous.items.filter(item => item.id !== selected.id) }));
        setSelected(null);
        setNotice('Document discarded. A copy is kept in the backup.');
        return;
      }
      upsert(result);
      setNotice(action === 'void' ? 'Document voided. The original PDF remains in the archive.' : 'Linked document opened.');
    });
  }

  function saveMilestone(fields: FormData) {
    if (!selected) return;
    void mutate(async () => {
      upsert(await api<ModuleRecord>(user, `${path}/${selected.id}/action`, { action: 'save-milestone', fields: Object.fromEntries(fields) }));
      setMilestoneRefresh(count => count + 1);
      setNotice('Milestone saved.');
    });
  }

  const activeFilters = new URLSearchParams(filters);
  const text = search.trim().toLowerCase();
  const matchesText = (record: ModuleRecord) => [record.title, moduleStateLabels[record.state], ...config.columns.map(column => recordValue(record, column.key))]
    .join(' ').toLowerCase().includes(text);
  // The whole register is searched on the server; rows already on screen are also matched by status and column text.
  const base = searched?.items
    ? [...searched.items, ...data.items.filter(record => matchesText(record) && !searched.items!.some(found => found.id === record.id))]
    : data.items.filter(matchesText);
  const filtered = base.filter(record => {
    const date = 'date' in record.input ? record.input.date : '';
    return (!activeFilters.has('project') || record.projectId === activeFilters.get('project'))
      && (!activeFilters.has('from') || date >= activeFilters.get('from')!)
      && (!activeFilters.has('to') || date <= activeFilters.get('to')!)
      && (!queue || queue.split(',').includes(record.state));
  });

  if (!allowed) return <p className="error" role="status">Your role cannot access this register.</p>;

  async function exportAll() {
    await mutate(async () => {
      const items = await fetchAll<ModuleRecord>(user, listPath);
      downloadCsv(`AH-${module}-${fileDate()}.csv`, [['Record', ...config.columns.map(column => column.label), 'Status'],
        ...items.map(item => [item.title, ...config.columns.map(column => String(recordValue(item, column.key))), moduleStateLabels[item.state]])]);
    });
  }

  return <>
    <div className="module-intro"><p>{config.description}</p><div className="actions">
      {Boolean(data.items.length) && <button className="button" disabled={busy} onClick={() => void exportAll()}><Download size={17}/> Export all (CSV)</button>}
      {canCreateModule(module, staff.role) && <button className="button primary" disabled={busy} onClick={() => startForm('create')}><Plus size={17}/>{config.create}</button>}
    </div></div>
    {module === 'payslips' && <PayrollRun user={user} admin={staff.role === 'admin'} refresh={data}/>}
    {error && <p className="error" role="alert">{error}</p>}
    {notice && <p className="module-notice" role="status">{notice}</p>}
    {form && <ModuleForm key={form + (selected?.id ?? '')} module={module} existing={form === 'edit' ? selected ?? undefined : undefined}
      options={options} busy={busy} onSave={save} onCancel={() => setForm(null)}/>}

    {selected && !form && (isDocumentModule(module)
      ? <ModuleDocument key={selected.id + (selected.voidedAt ?? '')} user={user} staff={staff} record={selected} busy={busy} error={error} onUpdate={update} onRevision={revise}
          onEdit={isDocumentModule(module) && canCreateModule(module, staff.role) ? () => startForm('edit', selected) : undefined} onClose={() => setSelected(null)}/>
      : <section className="panel">
        <header className="panel-title"><div><h2>{selected.title}</h2><p>{moduleStateLabels[selected.state]}</p></div>
          <button className="icon-button" aria-label="Close record" onClick={() => setSelected(null)}><X size={18}/></button>
        </header>
        <dl className="details">
          {config.fields.filter(field => field.key !== 'title').map(field => <div key={field.key}><dt>{field.label}</dt><dd>{recordValue(selected, field.key)}</dd></div>)}
        </dl>
        {(['projects', 'government'].includes(module) && ['admin', 'hr'].includes(staff.role)) &&
          <ProjectHistory key={selected.id} user={user} path={path} projectId={selected.id} refresh={assignmentRefresh}/>}
        {module === 'government' && <Milestones key={selected.id + ':' + milestoneRefresh} items={selected.milestones ?? []} busy={busy}
          onSave={staff.role === 'admin' ? saveMilestone : undefined}/>}
        {module === 'credentials' && selected.territory && <p className="detail-alert">Assigned territory <strong>{selected.territory}</strong></p>}
        {selected.correction && <p className="detail-alert">Requested attendance: <strong>{selected.correction.input.attendance}</strong> · {selected.correction.input.notes}</p>}
        {(['projects', 'government'].includes(module) && staff.role === 'admin') && <form onSubmit={assign} className="record-actions">
          <button type="button" className="button" disabled={busy} onClick={() => startForm('edit', selected)}>Edit project</button>
          <label>Assign employee<select name="employeeId" required defaultValue=""><option value="">Choose employee</option>{options.employees.map(item => <option value={item.id} key={item.id}>{item.label}</option>)}</select></label>
          <button className="button primary" disabled={busy || !options.employees.length}>Assign to project</button>
        </form>}
        {module === 'credentials' && staff.role === 'admin' && <form className="record-actions" onSubmit={event => {
          event.preventDefault(); update('reassign', String(new FormData(event.currentTarget).get('projectId')));
        }}>
          <button className="button" type="button" disabled={busy} onClick={() => update(selected.state === 'active' ? 'deactivate' : 'restore')}>
            {selected.state === 'active' ? 'Deactivate portal access' : 'Restore portal access'}
          </button>
          <label>Assigned project<select required name="projectId" key={selected.projectId} defaultValue={selected.projectId}>
            <option value="">Select project</option>{options.projects.map(item => <option value={item.id} key={item.id}>{item.label}{item.territory ? ' · ' + item.territory : ''}</option>)}
          </select></label>
          <button className="button primary" disabled={busy || !options.projects.length}>Save assignment</button>
        </form>}
        {['attendance', 'performance', 'reports'].includes(module) && <div className="record-actions">
          {module === 'attendance' && selected.state !== 'correction' && canCreateModule(module, staff.role) &&
            <button className="button" disabled={busy} onClick={() => startForm('edit', selected)}>Request correction</button>}
          {staff.role === 'admin' && ['submitted', 'correction'].includes(selected.state) &&
            <button className="button primary" disabled={busy} onClick={() => update('accept')}>{selected.state === 'correction' ? 'Approve correction' : 'Approve record'}</button>}
          {staff.role === 'admin' && selected.state === 'correction' &&
            <button className="button" disabled={busy} onClick={() => update('reject-correction')}>Reject correction</button>}
        </div>}
      </section>)}

    <section className="panel">
      <header className="panel-title"><h2>{config.title} register</h2><label className="search"><Search size={17}/><input
        value={search} onChange={event => setSearch(event.target.value)} aria-label={'Search ' + config.title.toLowerCase()} placeholder="Search name, code or title"/></label></header>
      {queue && <div className="record-actions"><span>Showing records awaiting action</span><a className="text-link" href={'#' + module}>View all records</a></div>}
      {filterable && <form key={filters} className="record-actions" onSubmit={event => {
        event.preventDefault();
        const params = new URLSearchParams();
        for (const [key, value] of new FormData(event.currentTarget)) if (value) params.set(key, String(value));
        setFilters(params.toString());
      }}>
        <label>Filter by project<select name="project" defaultValue={new URLSearchParams(filters).get('project') ?? ''}>
          <option value="">All accessible projects</option>{options.projects.map(project => <option key={project.id} value={project.id}>{project.label}</option>)}
        </select></label>
        <label>From date<input name="from" type="date" defaultValue={new URLSearchParams(filters).get('from') ?? ''}/></label>
        <label>To date<input name="to" type="date" defaultValue={new URLSearchParams(filters).get('to') ?? ''}/></label>
        <button className="button" disabled={loading}>Apply filters</button>
        {filters && <button type="button" className="button" onClick={() => setFilters('')}>Clear filters</button>}
      </form>}
      {loading ? <SkeletonTable columns={config.columns.length + 3}/> : <>
        {filtered.length > 0 && <div className="table-wrap stack"><table>
          <thead><tr><th scope="col">Record</th>{config.columns.map(column => <th scope="col" key={column.key}>{column.label}</th>)}<th scope="col">Status</th><th scope="col">Action</th></tr></thead>
          <tbody>{filtered.map(record => <tr key={record.id} data-record-id={record.id}>
            <td data-label="Record"><strong>{record.title}</strong></td>
            {config.columns.map(column => <td key={column.key} data-label={column.label}>{recordValue(record, column.key)}</td>)}
            <td data-label="Status">{record.state === 'issued' ? <span className="status">{documentStatus(record)} · v{record.version ?? 1}</span> : statusBadge(record.state)}</td>
            <td data-label="Action"><button className="table-link" onClick={() => openRecord(record)}>Open record <ArrowUpRight size={14}/></button></td>
          </tr>)}</tbody>
        </table></div>}
        {!filtered.length && (search.trim()
          ? <Empty icon={Search} title={`No records match “${search.trim()}”`} hint="Check the spelling, or search by name or code."><button className="button" onClick={() => setSearch('')}>Clear search</button></Empty>
          : filters ? <Empty icon={Search} title="No records for these filters" hint="Try a wider date range or another project."><button className="button" onClick={() => setFilters('')}>Clear filters</button></Empty>
            : queue ? <Empty icon={CircleCheck} title="Nothing is waiting here" hint="Everything in this queue has been dealt with."/>
              : <Empty icon={FileText} title={`No ${config.title.toLowerCase()} yet`} hint={canCreateModule(module, staff.role) ? `Use “${config.create}” to add the first record.` : 'Records will appear here once they are added.'}/>)}
        {searched?.more && <p className="empty">Showing the first matches. Type more to narrow them.</p>}
        {data.next && <button className="button more" disabled={busy} onClick={() => void loadMore()}>Load more</button>}
      </>}
    </section>
  </>;
}

export function ModuleDocument({ user, staff, record, error = '', busy = false, onUpdate, onRevision, onEdit, onClose }: {
  user: User; staff: Staff; record: ModuleRecord; error?: string; busy?: boolean;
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
    void pdfBlob(user, staff, { kind: 'module', record }).then(blob => {
      if (active) { url = URL.createObjectURL(blob); setPdf(url); }
    }).catch(failure => { if (active) setPdfError(failure.message); });
    return () => { active = false; if (url) URL.revokeObjectURL(url); };
  }, [user, staff, record]);
  const actions = [
    ['submit', 'Submit for approval'],
    ['approve', 'Approve document'],
    ['issue', record.state === 'issuing' ? 'Retry issuance' : 'Issue document'],
  ] as const;
  return <dialog className="viewer" ref={setDialog} onCancel={event => { event.preventDefault(); onClose(); }}>
    <header className="panel-title"><div><h2>{moduleCatalog[record.module].title} · {record.title}</h2><p>{record.state === 'issued' ? documentStatus(record) : moduleStateLabels[record.state]} · Version {record.version ?? 1}</p></div>
      <button className="icon-button" aria-label="Close document" onClick={onClose}><X size={19}/></button>
    </header>
    {(error || pdfError) && <p className="error" role="alert">{error || pdfError}</p>}
    {pdf ? <iframe title={record.state === 'issued' ? 'Issued PDF' : 'Draft PDF preview'} src={pdf}/> : !pdfError && <p className="empty" role="status">Preparing PDF preview…</p>}
    {(record.voidReason || record.revisionReason) && <p className="detail-alert">{record.voidReason ? 'Void reason' : 'Revision reason'} · {record.voidReason ?? record.revisionReason}</p>}
    {['issued', 'draft', 'review'].includes(record.state) && staff.role === 'admin' && onRevision && <DocumentRevision record={record} busy={busy} onSubmit={onRevision}/>}
    <footer className="viewer-footer">
      {record.state === 'draft' && onEdit && <button type="button" className="button" disabled={busy} onClick={onEdit}>Edit draft</button>}
      {pdf && <a className="button" download={`AH-${record.module}-${record.id.slice(0, 12)}.pdf`} href={pdf}>Download PDF</a>}
      {record.state !== 'issued' && onUpdate && actions.filter(([name]) => nextOfferState(record.state as OfferState, name, role))
        .map(([name, label]) => <button key={name} className="button primary" disabled={busy || !pdf} onClick={() => onUpdate(name)}>{label}</button>)}
    </footer>
  </dialog>;
}
