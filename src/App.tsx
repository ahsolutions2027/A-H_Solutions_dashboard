import { lazy, Suspense, useCallback, useEffect, useState, type FormEvent } from 'react';
import { onAuthStateChanged, sendPasswordResetEmail, signInWithEmailAndPassword, signOut, type User } from 'firebase/auth';
import { ArrowUpRight, BriefcaseBusiness, CalendarCheck, ChartNoAxesCombined, ClipboardList, FileBadge2, FilePenLine, History, FileSignature, FileText, KeyRound, LayoutDashboard, Landmark, LogOut, Menu, Plus, Receipt, Search, ShieldCheck, Users, X } from 'lucide-react';
import { type Employee, type Offer, type OfferAction, type Staff, businessDate, compensationSummary, documentStatus, formatMoney, nextOfferState } from '../shared/domain';
import { api, auth, request, type PageResult } from './client';
import { finishIssue, pdfBlob } from './pdfClient';
import { EmployeeForm } from './EmployeeForm';
import { EmployeeHistory } from './EmployeeHistory';
import { DocumentRevision, type RevisionAction } from './DocumentRevision';
import { ModuleDocument, ModuleRegister } from './ModuleRegister';
import { isModule, type ModuleRecord } from '../shared/modules';
import { moduleCatalog } from './moduleCatalog';
import { ComingSoon } from './ComingSoon';
import { UpdateNotice } from './UpdateNotice';
import { comingSoon } from '../shared/release';
import { EmployeeTools } from './EmployeeTools';
import { EmployeePicker } from './EmployeePicker';
import { useSearch } from './useSearch';
import { SystemPanel } from './SystemPanel';
import { AuditLog } from './AuditLog';
import { TemplateEditor, unsavedWording } from './TemplateEditor';
import { Overview, type RecentDocument } from './Overview';
import { Empty, SkeletonTable } from './ui';
import { roleNames } from '../shared/staffAccess';
import { LoginRoles } from './LoginRoles';

const StaffAccess = lazy(() => import('./StaffAccess'));

const groups = [
  { name: 'Workspace', links: [['overview', 'Overview', LayoutDashboard], ['employees', 'Employees', Users], ['projects', 'Projects', BriefcaseBusiness]] },
  { name: 'Documents & Pay', links: [['offers', 'Offer letters', FileText], ['agreements', 'Agreements', FileSignature], ['payslips', 'Payslips', Receipt], ['experience', 'Experience letters', FileBadge2]] },
  { name: 'Operations', links: [['government', 'Government projects', Landmark], ['credentials', 'Field credentials', KeyRound], ['attendance', 'Daily attendance', CalendarCheck], ['performance', 'Performance tracking', ChartNoAxesCombined], ['reports', 'Field reports', ClipboardList]] },
  { name: 'Administration', links: [['staff-access', 'Staff access', ShieldCheck], ['templates', 'Document wording', FilePenLine], ['audit', 'Activity log', History]] },
] as const;
const allLinks = groups.flatMap(group => [...group.links]);
const ready = new Set(['overview', 'employees', 'offers']);
const offerStatus: Record<Offer['state'], string> = {
  draft: 'Draft', review: 'In review', approved: 'Approved', issuing: 'Issuance pending', issued: 'Issued',
};
const displayDate = (date: string) => new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }).format(new Date(date));

function Brand() {
  return <div className="brand"><img src="/brand/logo-mark.webp" alt="" width="34" height="34"/><span>A&amp;H Solutions</span></div>;
}

function Login({ user, message }: { user: User | null; message: string }) {
  const [error, setError] = useState('');
  const [resetting, setResetting] = useState(false);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!auth) return;
    const fields = new FormData(event.currentTarget);
    setError(''); setNotice('');
    setBusy(true);
    try {
      const email = String(fields.get('email')).trim();
      if (resetting) {
        await sendPasswordResetEmail(auth, email);
        setNotice('If this email has an account, you will receive a password setup link.');
      } else await signInWithEmailAndPassword(auth, email, String(fields.get('password')));
    } catch {
      if (resetting) setNotice('If this email has an account, you will receive a password setup link.');
      else setError('Sign-in failed. Check your staff credentials and try again.');
    }
    finally { setBusy(false); }
  }
  return <main className="sign-in">
    <div className="sign-in-brand">
      <Brand/>
      <div className="sign-in-lockup" aria-hidden="true">
        <div className="sign-in-mark">
          <img src="/brand/document-logo.png" alt="" width="1000" height="562"/>
        </div>
        <p>A&amp;H SOLUTIONS</p>
      </div>
      <div className="sign-in-intro">
        <p className="eyebrow">Staff portal</p>
        <h1>HR &amp; Operations</h1>
        <p>Manage people and the documents that support their work.</p>
      </div>
    </div>
    <section className="sign-in-access" aria-labelledby="sign-in-title">
      <div className="login-panel">
        <h2 id="sign-in-title">{resetting ? 'Set or reset your password' : 'Staff sign-in'}</h2>
        {!user && !resetting && <LoginRoles/>}
        {!auth ? <p role="alert" className="error">Firebase sign-in is not configured for this environment.</p> :
          user ? <><p role={message ? 'alert' : 'status'}>{message || 'Checking staff access…'}</p><button className="button" onClick={() => void signOut(auth!)}>Sign out</button></> :
          <form onSubmit={submit}>
            {resetting && <p className="login-help">Enter your work email to request a password setup link.</p>}
            <label>Work email<input name="email" type="email" required autoComplete="username"/></label>
            {!resetting && <label>Password<input name="password" type="password" required autoComplete="current-password"/></label>}
            {error && <p role="alert" className="error">{error}</p>}
            {notice && <p role="status">{notice}</p>}
            <button className="button primary" disabled={busy}>{resetting ? 'Send password setup link' : 'Sign in'} <ArrowUpRight size={17} aria-hidden="true"/></button>
            <button type="button" className="text-link" onClick={() => { setResetting(!resetting); setNotice(''); setError(''); }}>
              {resetting ? 'Back to sign-in' : 'Set or reset your password'}
            </button>
          </form>}
      </div>
    </section>
  </main>;
}

export function App() {
  const [user, setUser] = useState<User | null>(null);
  const [staff, setStaff] = useState<Staff | null>(null);
  const [error, setError] = useState('');
  const [initializing, setInitializing] = useState(Boolean(auth));
  useEffect(() => {
    if (!auth) return;
    let subscription = 0;
    const unsubscribe = onAuthStateChanged(auth, next => {
      const version = ++subscription;
      setUser(next);
      setStaff(null);
      setError('');
      setInitializing(false);
      if (next) void api<Staff>(next, '/session').then(result => {
        if (version === subscription) setStaff(result);
      }).catch(failure => {
        if (version === subscription) setError(failure.message);
      });
    });
    return () => { subscription++; unsubscribe(); };
  }, []);
  if (initializing) return <div className="starting" role="status">Checking sign-in…</div>;
  return <>
    {user && staff ? <Workspace key={user.uid} user={user} staff={staff}/> : <Login user={user} message={error}/>}
    <UpdateNotice/>
  </>;
}

function currentSection() {
  const hash = window.location.hash.slice(1).split('?')[0];
  return allLinks.some(([key]) => key === hash) ? hash : 'overview';
}

/** True when the address asks for the create form, for example #offers?new=1, even on a fresh page load. */
const asksForNew = (key: string) => currentSection() === key && new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('new') === '1';

function Workspace({ user, staff }: { user: User; staff: Staff }) {
  const [section, setSection] = useState(currentSection);
  const [sectionQuery, setSectionQuery] = useState(() => window.location.hash.split('?')[1] ?? '');
  const [drawer, setDrawer] = useState(false);
  const [employees, setEmployees] = useState<PageResult<Employee>>({ items: [], next: null });
  const [offers, setOffers] = useState<PageResult<Offer>>({ items: [], next: null });
  const [review, setReview] = useState<Offer[]>([]);
  const [selected, setSelected] = useState<Offer | null>(null);
  const [archived, setArchived] = useState<ModuleRecord | null>(null);
  const [profile, setProfile] = useState<Employee | null>(null);
  const [editEmployee, setEditEmployee] = useState(false);
  const [createEmployee, setCreateEmployee] = useState(() => asksForNew('employees'));
  const [createOffer, setCreateOffer] = useState(() => asksForNew('offers'));
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [pdf, setPdf] = useState<string | null>(null);
  const canRead = staff.role === 'admin' || staff.role === 'hr';
  // Sections listed in shared/release.ts show "Coming soon" to everyone. Your own computer opens everything (VITE_SHOW_ALL_SECTIONS=1 in .env.development.local).
  const held: string[] = import.meta.env.VITE_SHOW_ALL_SECTIONS === '1' ? [] : comingSoon;
  const isSoon = (key: string) => held.includes(key);
  const employeeSearch = useSearch<Employee>(user, '/employees', section === 'employees' ? query : '');
  const offerSearch = useSearch<Offer>(user, '/offers', section === 'offers' && !new URLSearchParams(sectionQuery).get('queue') ? query : '');

  useEffect(() => {
    let accepted = window.location.hash;
    const update = () => {
      if (unsavedWording.current && window.location.hash.split('?')[0] !== '#templates') {
        if (!window.confirm('You have unsaved changes to document wording. Leave without saving?')) { window.history.replaceState(null, '', accepted); return; }
        unsavedWording.current = false;
      }
      accepted = window.location.hash;
      const next = currentSection(), nextQuery = window.location.hash.split('?')[1] ?? '';
      const wantsNew = new URLSearchParams(nextQuery).get('new') === '1';
      setSection(next); setSectionQuery(nextQuery); setEditEmployee(false); setQuery(''); setSelected(null); setArchived(null); setProfile(null);
      setCreateEmployee(wantsNew && next === 'employees'); setCreateOffer(wantsNew && next === 'offers'); setDrawer(false);
    };
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);

  // Fetch the PDF code quietly once the screen is idle, so the first preview opens without a wait.
  useEffect(() => {
    if (staff.role === 'field') return;
    const timer = window.setTimeout(() => { void import('../documents/offerPdf'); void import('../documents/operationsPdf'); void import('../documents/typefaces'); }, 2500);
    return () => window.clearTimeout(timer);
  }, [staff.role]);

  const reload = useCallback(async () => {
    if (!canRead) { setLoading(false); return; }
    setLoading(true);
    setError('');
    try {
      // A section that is held back refuses its data; that is expected, so it simply loads as empty.
      const none = { items: [], next: null };
      const quiet = <T,>(task: Promise<T>, fallback: T) => task.catch(failure => { if (/coming soon/i.test((failure as Error).message)) return fallback; throw failure; });
      const [employeeResults, offerResults, reviewResults] = await Promise.all([
        quiet(api<PageResult<Employee>>(user, '/employees'), none as PageResult<Employee>), quiet(api<PageResult<Offer>>(user, '/offers'), none as PageResult<Offer>),
        quiet(api<PageResult<Offer>>(user, '/offers?queue=review'), none as PageResult<Offer>),
      ]);
      setEmployees(employeeResults); setOffers(offerResults); setReview(reviewResults.items);
    } catch (failure) { setError((failure as Error).message); }
    finally { setLoading(false); }
  }, [user, canRead]);
  useEffect(() => { void reload(); }, [reload]);
  useEffect(() => {
    setPdf(null);
    if (!selected) return;
    let cancelled = false;
    let url: string | undefined;
    void pdfBlob(user, staff, { kind: 'offers', record: selected }).then(blob => {
      if (!cancelled) { url = URL.createObjectURL(blob); setPdf(url); }
    }).catch(failure => { if (!cancelled) setError(failure.message); });
    return () => { cancelled = true; if (url) URL.revokeObjectURL(url); };
  }, [user, staff, selected]);

  async function run(task: () => Promise<void>) {
    setBusy(true); setError('');
    try { await task(); } catch (failure) { setError((failure as Error).message); }
    finally { setBusy(false); }
  }
  async function draft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    await run(async () => {
      const offer = await api<Offer>(user, '/offers', data);
      setCreateOffer(false); setSelected(offer); await reload();
    });
  }
  async function action(offer: Offer, name: OfferAction) {
    await run(async () => {
      let updated = await api<Offer>(user, `/offers/${offer.id}/action`, { action: name });
      // The server reserved the issue; the official PDF is built here and uploaded to complete it.
      if (name === 'issue' && updated.state === 'issuing') updated = await finishIssue<Offer>(user, { kind: 'offers', record: updated });
      setSelected(updated); await reload();
    });
  }
  async function loadMore(kind: 'employees' | 'offers') {
    const cursor = kind === 'employees' ? employees.next : offers.next;
    if (!cursor) return;
    await run(async () => {
      const path = `/${kind}?cursor=${encodeURIComponent(cursor)}`;
      if (kind === 'employees') {
        const result = await api<PageResult<Employee>>(user, path);
        setEmployees(previous => ({ items: [...previous.items, ...result.items], next: result.next }));
      } else {
        const result = await api<PageResult<Offer>>(user, path);
        setOffers(previous => ({ items: [...previous.items, ...result.items], next: result.next }));
      }
    });
  }

  const title = allLinks.find(([key]) => key === section)?.[1] ?? 'Overview';
  const localEmployees = employees.items.filter(employee => `${employee.name} ${employee.code} ${employee.title}`.toLowerCase().includes(query.toLowerCase()));
  const isOfferQueue = new URLSearchParams(sectionQuery).get('queue') === 'review';
  const localOffers = (isOfferQueue ? review : offers.items).filter(offer => `${offer.employee.name} ${offer.employee.code} ${offerStatus[offer.state]}`.toLowerCase().includes(query.toLowerCase()));
  const filteredEmployees = employeeSearch?.items ?? localEmployees;
  const filteredOffers = offerSearch?.items ?? localOffers;

  return <div className="workspace">
    <a className="skip-link" href="#main-content">Skip to content</a>
    <aside className={drawer ? 'sidebar open' : 'sidebar'} aria-label="Workspace navigation">
      <div className="side-top"><Brand/><button className="icon-button drawer-close" aria-label="Close navigation" onClick={() => setDrawer(false)}><X size={19}/></button></div>
      <nav aria-label="Main sections">{groups.filter(group => group.name !== 'Administration' || staff.role === 'admin').map(group => <div className="nav-group" key={group.name}>
        <p>{group.name}</p>
        {group.links.map(([key, name, Icon]) => <a href={`#${key}`} key={key} aria-current={key === section ? 'page' : undefined} onClick={() => setDrawer(false)}><Icon size={17}/><span>{name}</span>{held.includes(key) && <span className="soon-tag" title="Coming soon">Soon</span>}</a>)}
      </div>)}</nav>
      <div className="side-footer">A&amp;H <span> / </span>Staff portal</div>
    </aside>
    {drawer && <button className="drawer-backdrop" aria-label="Close navigation" onClick={() => setDrawer(false)}/>}
    <div className="work-area">
      <header className="topbar">
        <div className="location"><button className="icon-button open-drawer" aria-label="Open navigation" onClick={() => setDrawer(true)}><Menu size={20}/></button><span>Staff portal</span><span className="slash">/</span><strong>{title}</strong></div>
        <div className="identity"><div className="initial" aria-hidden="true">{staff.displayName.charAt(0)}</div><div><strong>{staff.displayName}</strong><small>{roleNames[staff.role]}</small></div><button className="icon-button" aria-label="Sign out" onClick={() => void signOut(auth!)}><LogOut size={18}/></button></div>
      </header>
      <main id="main-content" className="content">
        {section !== 'overview' && <div className="page-head"><div><p className="eyebrow">HR &amp; Operations</p><h1>{title}</h1></div>
          {canRead && !isSoon('employees') && section === 'employees' && <button className="button primary" onClick={() => { setCreateEmployee(true); setProfile(null); }}><Plus size={18}/> Add employee</button>}
          {canRead && !isSoon('offers') && section === 'offers' && <button className="button primary" onClick={() => { setCreateOffer(true); setSelected(null); }}><Plus size={18}/> New offer letter</button>}
        </div>}
        {error && <div className="error" role="alert">{error} <button onClick={() => void reload()}>Refresh records</button></div>}
        {section === 'overview' && <Overview user={user} staff={staff} soon={held} offersInReview={review} offersLoading={loading && canRead} onNavigate={hash => { window.location.hash = hash; }}
          onView={record => void run(async () => {
            if (record.module === 'offers') setSelected(await api<Offer>(user, '/offers/' + record.id + '/record'));
            else setArchived(await api<ModuleRecord>(user, '/modules/' + record.module + '/' + record.id + '/record'));
          })}/>}
        {ready.has(section) && section !== 'overview' && !canRead && <p role="alert" className="error">This register is restricted to HR staff and administrators.</p>}
        {isSoon(section) && <ComingSoon title={title}/>}
        {section === 'employees' && canRead && !isSoon('employees') && <>
          {createEmployee && <EmployeeForm onCancel={() => setCreateEmployee(false)} onSave={async fields => {
            const saved = await api<Employee>(user, '/employees', fields);
            setCreateEmployee(false); setProfile(saved); await reload();
          }}/>}
          {profile && editEmployee && <EmployeeForm key={profile.id} employee={profile} onCancel={() => setEditEmployee(false)} onSave={async fields => {
            const saved = await api<Employee>(user, '/employees/' + profile.id, { ...fields, revision: profile.revision ?? null });
            setProfile(saved); setEditEmployee(false); await reload();
          }}/>}
          {profile && !editEmployee && <section className="panel">
            <header className="panel-title"><div><h2>{profile.name}</h2><p>{profile.code} · {profile.title} · {profile.department}</p></div><button className="icon-button" aria-label="Close employee profile" onClick={() => setProfile(null)}><X size={19}/></button></header>
            <dl className="details"><div><dt>Project</dt><dd>{profile.project}</dd></div><div><dt>Joined</dt><dd>{displayDate(profile.joiningDate)}</dd></div><div><dt>Monthly compensation</dt><dd>₹{formatMoney(compensationSummary(profile.compensation).monthlyTotal)}</dd></div></dl>
            <div className="record-actions"><button type="button" className="button" onClick={() => setEditEmployee(true)}>Edit employee</button></div>
            <EmployeeHistory key={profile.id} user={user} employee={profile}/>
            <header className="panel-title"><h2>Issued Documents</h2></header>
            <IssuedDocuments user={user} employeeId={profile.id} onOpen={setSelected} onOpenArchive={setArchived}/>
          </section>}
          <EmployeeTools user={user} onChanged={reload}/>
          <section className="panel">
            <header className="panel-title"><h2>Employee directory</h2><label className="search"><Search size={17}/><input aria-label="Search employees" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search name, code or title"/></label></header>
            {loading && !employees.items.length ? <SkeletonTable columns={4}/> : filteredEmployees.length > 0 && <div className="table-wrap stack"><table><thead><tr><th scope="col">Employee</th><th scope="col">Department</th><th scope="col">Location</th><th scope="col">Status</th></tr></thead><tbody>{filteredEmployees.map(employee => <tr key={employee.id}>
              <td data-label="Employee"><button className="table-link" onClick={() => { setEditEmployee(false); setProfile(employee); }}>{employee.name}</button><small>{employee.code} · {employee.title}</small></td><td data-label="Department">{employee.department}</td><td data-label="Location">{employee.location}</td><td data-label="Status"><span className="status">{employee.status}</span></td>
            </tr>)}</tbody></table></div>}
            {!filteredEmployees.length && !loading && (query.trim()
              ? <Empty icon={Search} title={`No employees match “${query.trim()}”`} hint="Check the spelling, or search by employee code."><button className="button" onClick={() => setQuery('')}>Clear search</button></Empty>
              : <Empty icon={Users} title="No employees yet" hint="Add the first employee, or import a CSV file above."/>)}
            {employeeSearch?.more && <p className="empty">Showing the first matches. Type more of the name or code to narrow them.</p>}
            {employeeSearch?.failed && <p className="error" role="alert">{employeeSearch.failed}</p>}
            {!employeeSearch && employees.next && <button className="button more" disabled={busy} onClick={() => void loadMore('employees')}>Load more</button>}
          </section>
        </>}
        {section === 'offers' && canRead && !isSoon('offers') && <>
          {createOffer && <form onSubmit={draft} className="record-form"><h2>Draft an offer letter</h2><div className="form-grid">
            <label>Employee<EmployeePicker user={user} name="employeeId"/></label>
            <label>Letter date<input name="letterDate" type="date" required defaultValue={businessDate()}/></label>
          </div>
            <div className="actions"><button className="button primary" disabled={busy}>Create draft</button><button type="button" className="button" onClick={() => setCreateOffer(false)}>Cancel</button></div>
          </form>}
          <section className="panel"><header className="panel-title"><h2>Offer letter register</h2><label className="search"><Search size={17}/><input aria-label="Search offers" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search name or code"/></label></header>
            {loading && !offers.items.length ? <SkeletonTable columns={4}/> : filteredOffers.length > 0 && <div className="table-wrap stack"><table><thead><tr><th scope="col">Employee</th><th scope="col">Letter date</th><th scope="col">Status</th><th scope="col">Document</th></tr></thead><tbody>
              {filteredOffers.map(offer => <tr key={offer.id} data-offer-id={offer.id}><td data-label="Employee"><strong>{offer.employee.name}</strong><small>{offer.employee.code} · {offer.employee.title}</small></td><td data-label="Letter date">{displayDate(offer.letterDate)}</td><td data-label="Status"><span className={`status ${offer.state}`}>{offer.state === 'issued' ? documentStatus(offer) : offerStatus[offer.state]}</span></td><td data-label="Document"><button className="table-link" onClick={() => setSelected(offer)}>Open offer <ArrowUpRight size={14}/></button></td></tr>)}
            </tbody></table></div>}
            {!filteredOffers.length && !loading && (query.trim()
              ? <Empty icon={Search} title={`No offer letters match “${query.trim()}”`} hint="Check the spelling, or search by employee code."><button className="button" onClick={() => setQuery('')}>Clear search</button></Empty>
              : isOfferQueue ? <Empty icon={FileText} title="No offer letters are waiting" hint="Everything has been reviewed."/>
                : <Empty icon={FileText} title="No offer letters yet" hint="Use “New offer letter” to draft the first one."/>)}
            {isOfferQueue && <div className="record-actions"><a href="#offers" className="text-link">View all offers</a></div>}
            {offerSearch?.more && <p className="empty">Showing the first matches. Type more of the name or code to narrow them.</p>}
            {!offerSearch && !isOfferQueue && offers.next && <button className="button more" disabled={busy} onClick={() => void loadMore('offers')}>Load more</button>}
          </section>
        </>}
        {section === 'templates' && (staff.role === 'admin' ? <TemplateEditor user={user}/> : <p role="alert" className="error">Only administrators can change document wording.</p>)}
        {section === 'audit' && (staff.role === 'admin' ? <AuditLog user={user}/> : <p role="alert" className="error">Only administrators can view the activity log.</p>)}
        {section === 'staff-access' && (staff.role === 'admin'
          ? <Suspense fallback={<SkeletonTable columns={4}/>}><StaffAccess user={user}/></Suspense>
          : <p role="alert" className="error">Only administrators can manage staff access.</p>)}
        {isModule(section) && !isSoon(section) && <ModuleRegister key={section + sectionQuery} module={section} user={user} staff={staff} queue={new URLSearchParams(sectionQuery).get('states') ?? ''}/>}
        {archived && <ModuleDocument user={user} staff={staff} record={archived} onClose={() => setArchived(null)}/>}
        {selected && <DocumentViewer key={selected.id + (selected.voidedAt ?? '')} offer={selected} staff={staff} pdf={pdf} busy={busy} error={error} onClose={() => setSelected(null)} onAction={name => void action(selected, name)} onRevision={(name, reason) => void run(async () => {
          const result = await api<Offer | { discarded: true }>(user, '/offers/' + selected.id + '/revision', { action: name, reason });
          setSelected('discarded' in result ? null : result);
          await reload();
        })}/>}
      </main>
    </div>
  </div>;
}

function IssuedDocuments({ user, employeeId, onOpen, onOpenArchive }: {
  user: User; employeeId: string; onOpen: (offer: Offer) => void; onOpenArchive: (record: ModuleRecord) => void;
}) {
  const [archive, setArchive] = useState<{ items: Offer[]; documents: ModuleRecord[] } | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    setArchive(null); setError('');
    void api<{ items: Offer[]; documents: ModuleRecord[] }>(user, `/employees/${employeeId}/documents`)
      .then(result => { if (live) setArchive(result); }).catch(failure => { if (live) setError(failure.message); });
    return () => { live = false; };
  }, [employeeId, user]);
  if (error) return <p className="empty error" role="alert">{error}</p>;
  if (!archive) return <p className="empty" role="status">Loading issued documents…</p>;
  const entries = [
    ...archive.items.map(item => ({ id: item.id, title: 'Offer letter', status: documentStatus(item), version: item.version ?? 1, issuedAt: item.issuedAt!, open: () => onOpen(item) })),
    ...archive.documents.map(item => ({ id: item.id, title: moduleCatalog[item.module].title, status: documentStatus(item), version: item.version ?? 1, issuedAt: item.issuedAt!, open: () => onOpenArchive(item) })),
  ].sort((a, b) => b.issuedAt.localeCompare(a.issuedAt));
  return entries.length ? <ul className="queue">{entries.map(item => <li key={item.id} data-issued-id={item.id}>
    <div><strong>{item.title}</strong><span>{item.status} · Version {item.version} · {displayDate(item.issuedAt)}</span></div>
    <button className="table-link" onClick={item.open}>View PDF <ArrowUpRight size={14}/></button>
  </li>)}</ul> : <p className="empty">No documents have been issued for this employee.</p>;
}

function DocumentViewer({ offer, staff, pdf, busy, error, onClose, onAction, onRevision }: {
  offer: Offer; staff: Staff; pdf: string | null; busy: boolean; error: string; onClose: () => void; onAction: (name: OfferAction) => void; onRevision: (action: RevisionAction, reason: string) => void;
}) {
  const [dialog, setDialog] = useState<HTMLDialogElement | null>(null);
  useEffect(() => { if (dialog && !dialog.open) dialog.showModal(); }, [dialog]);
  const actions = [['submit', 'Submit for approval'], ['approve', 'Approve offer'], ['issue', offer.state === 'issuing' ? 'Retry issuance' : 'Issue offer']] as const;
  return <dialog ref={setDialog} className="viewer" onClose={onClose} onCancel={event => { event.preventDefault(); onClose(); }}>
    <header className="panel-title"><div><h2>Offer letter · {offer.employee.name}</h2><p>{offer.state === 'issued' ? documentStatus(offer) : offerStatus[offer.state]} · Version {offer.version ?? 1} · {displayDate(offer.letterDate)}</p></div><button className="icon-button" aria-label="Close document" onClick={onClose}><X size={20}/></button></header>
    {error && <p className="error" role="alert">{error}</p>}
    {pdf ? <iframe src={pdf} title={offer.state === 'issued' ? 'Issued PDF' : 'Draft PDF preview'}/> : !error && <p className="empty" role="status">Preparing PDF preview…</p>}
    {(offer.voidReason || offer.revisionReason) && <p className="detail-alert">{offer.voidReason ? 'Void reason' : 'Revision reason'} · {offer.voidReason ?? offer.revisionReason}</p>}
    {(offer.state === 'issued' || offer.state === 'draft' || offer.state === 'review') && staff.role === 'admin' && <DocumentRevision record={offer} busy={busy} onSubmit={onRevision}/>}
    <footer className="viewer-footer">
      {pdf && <a className="button" href={pdf} download={`AH-Offer-${offer.employee.code}-${offer.id.slice(0, 8)}.pdf`}>Download PDF</a>}
      {offer.state !== 'issued' && actions.filter(([name]) => nextOfferState(offer.state, name, staff.role)).map(([name, label]) =>
        <button className="button primary" key={name} disabled={busy || !pdf} onClick={() => onAction(name)}>{label}</button>)}
    </footer>
  </dialog>;
}
