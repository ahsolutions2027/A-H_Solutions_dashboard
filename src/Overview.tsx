import type { ReactNode } from 'react';
import type { User } from 'firebase/auth';
import { ArrowUpRight, BriefcaseBusiness, CalendarCheck, ChartNoAxesCombined, ChevronRight, CircleCheck, ClipboardList, FileBadge2, FileSignature, FileText, Receipt, Users, type LucideIcon } from 'lucide-react';
import type { Offer, Staff } from '../shared/domain';
import type { ModuleRecord } from '../shared/modules';
import { moduleCatalog } from './moduleCatalog';
import { SystemPanel } from './SystemPanel';
import { Empty, SkeletonList, shortDate, useLoad } from './ui';

export type RecentDocument = { id: string; module: 'offers' | ModuleRecord['module']; title: string; issuedAt: string };
type Queue = { module: string; title: string; count: number; states: string[] };
type Counts = { employees?: number | null; projects?: number | null; issuedThisMonth?: number };

const queueIcon: Record<string, LucideIcon> = {
  attendance: CalendarCheck, payslips: Receipt, reports: ClipboardList, performance: ChartNoAxesCombined, agreements: FileSignature, experience: FileBadge2,
};
const documentIcon: Record<string, LucideIcon> = { offers: FileText, agreements: FileSignature, payslips: Receipt, experience: FileBadge2 };
const roleName = { admin: 'Administrator', hr: 'HR staff', payroll: 'Payroll staff', field: 'Field staff' };
const offerStatus: Record<Offer['state'], string> = { draft: 'Draft', review: 'In review', approved: 'Approved', issuing: 'Issuance pending', issued: 'Issued' };

function greeting() {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' }).format(new Date()));
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
}
const today = () => new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' }).format(new Date());

function Tile({ icon: Icon, label, value, hint, href, tone }: { icon: LucideIcon; label: string; value?: ReactNode; hint?: string; href?: string; tone?: 'alert' }) {
  const body = <>
    <span className="tile-icon" aria-hidden="true"><Icon size={19}/></span>
    {value !== undefined && <span className="tile-value">{value}</span>}
    <span className="tile-label">{label}</span>
    {hint && <span className="tile-hint">{hint}</span>}
  </>;
  return href ? <a className={'tile' + (tone ? ' ' + tone : '')} href={href}>{body}</a> : <div className={'tile' + (tone ? ' ' + tone : '')}>{body}</div>;
}
const Figure = ({ value }: { value: number | null | undefined }) => value === undefined ? <span className="skeleton tile-skeleton" aria-label="Loading"/> : <>{value ?? '–'}</>;

/** The landing screen: who you are, what needs doing, and what was done lately. Every block loads on its own, side by side. */
export function Overview({ user, staff, soon, offersInReview, offersLoading, onView, onNavigate }: {
  user: User; staff: Staff; soon: string[]; offersInReview: Offer[]; offersLoading: boolean; onView: (record: RecentDocument) => void; onNavigate: (hash: string) => void;
}) {
  const people = staff.role === 'admin' || staff.role === 'hr';
  const hidden = (key: string) => soon.includes(key);
  const counts = useLoad<Counts>(user, '/overview');
  const queues = useLoad<Queue[]>(user, '/oversight');
  const recent = useLoad<RecentDocument[]>(user, '/recent-documents');
  const open = (queues.data ?? []).filter(queue => queue.count > 0);
  const waiting = queues.data ? (people && !hidden('offers') ? offersInReview.length : 0) + open.reduce((sum, queue) => sum + queue.count, 0) : undefined;
  const ready = !offersLoading && waiting !== undefined;

  return <div className="overview">
    <section className="welcome">
      <div>
        <p className="eyebrow">HR &amp; Operations · {roleName[staff.role]}</p>
        <h1>{greeting()}, {staff.displayName.split(' ')[0]}</h1>
        <p className="welcome-date">{today()}</p>
      </div>
      {people && (!hidden('employees') || !hidden('offers')) && <div className="welcome-actions">
        {!hidden('employees') && <button className="button primary" onClick={() => onNavigate('#employees?new=1')}>Add employee</button>}
        {!hidden('offers') && <button className="button" onClick={() => onNavigate('#offers?new=1')}>New offer letter</button>}
      </div>}
    </section>

    {staff.role === 'field'
      ? <div className="tiles two">{!hidden('projects') && <Tile icon={BriefcaseBusiness} label="Your projects" hint="Projects assigned to you" href="#projects"/>}{!hidden('reports') && <Tile icon={ClipboardList} label="Field reports" hint="Submit and review reports" href="#reports"/>}</div>
      : <div className={'tiles' + (people ? '' : ' two')}>
        <Tile icon={ClipboardList} label="Awaiting action" tone={ready && waiting ? 'alert' : undefined} value={ready ? waiting : <Figure value={undefined}/>} hint={ready && waiting === 0 ? 'All caught up' : 'Items that need a decision'}/>
        {people && !hidden('employees') && <Tile icon={Users} label="Employees" value={<Figure value={counts.error ? null : counts.data?.employees}/>} hint="In the directory" href="#employees"/>}
        <Tile icon={FileText} label="Issued this month" value={<Figure value={counts.error ? null : counts.data?.issuedThisMonth}/>} hint="Official documents"/>
        {people && !hidden('projects') && <Tile icon={BriefcaseBusiness} label="Projects" value={<Figure value={counts.error ? null : counts.data?.projects}/>} hint="Including government" href="#projects"/>}
      </div>}

    {staff.role !== 'field' && <div className="overview-columns">
      <section className="panel">
        <header className="panel-title"><div><h2>Needs attention</h2><p>Waiting for a review, approval or issue.</p></div>
          {people && !hidden('offers') && <a href="#offers?queue=review" className="text-link">Offer queue <ArrowUpRight size={15}/></a>}</header>
        {queues.error ? <p className="empty" role="alert">{queues.error}</p>
          : !ready ? <SkeletonList rows={3} label="Loading what needs attention"/>
            : waiting === 0 ? <Empty icon={CircleCheck} title="You're all caught up" hint="Nothing is waiting for review, approval or issue."/>
              : <ul className="queue">
                {people && !hidden('offers') && offersInReview.slice(0, 5).map(offer => <li key={offer.id}><a className="row-link" href="#offers?queue=review">
                  <span className="row-icon" aria-hidden="true"><FileText size={17}/></span>
                  <span className="row-main"><strong>{offer.employee.name}</strong><span>Offer letter · {offer.employee.title}</span></span>
                  <span className={'status ' + offer.state}>{offerStatus[offer.state]}</span><ChevronRight size={16} className="row-arrow" aria-hidden="true"/></a></li>)}
                {open.map(queue => { const Icon = queueIcon[queue.module] ?? FileText; return <li key={queue.module}>
                  <a className="row-link" href={'#' + queue.module + '?states=' + encodeURIComponent(queue.states.join(','))}>
                    <span className="row-icon" aria-hidden="true"><Icon size={17}/></span>
                    <span className="row-main"><strong>{queue.title}</strong></span>
                    <span className="count">{queue.count}</span><ChevronRight size={16} className="row-arrow" aria-hidden="true"/></a></li>; })}
              </ul>}
      </section>

      <section className="panel">
        <header className="panel-title"><div><h2>Recently issued</h2><p>The latest official documents.</p></div></header>
        {recent.error ? <p className="empty" role="alert">{recent.error}</p>
          : !recent.data ? <SkeletonList rows={4} label="Loading recent documents"/>
            : recent.data.length === 0 ? <Empty icon={FileText} title="Nothing issued yet" hint="Documents appear here once they are issued."/>
              : <ul className="queue">{recent.data.map(item => { const Icon = documentIcon[item.module] ?? FileText; return <li key={item.id}>
                <div className="row-link static">
                  <span className="row-icon" aria-hidden="true"><Icon size={17}/></span>
                  <span className="row-main"><strong>{item.title}</strong><span>{item.module === 'offers' ? 'Offer letter' : moduleCatalog[item.module].title} · {shortDate(item.issuedAt)}</span></span>
                  <button type="button" className="button small" onClick={() => onView(item)}>View</button></div></li>; })}</ul>}
      </section>
    </div>}

    {staff.role === 'admin' && <SystemPanel user={user}/>}
  </div>;
}
