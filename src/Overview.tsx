import { useState } from 'react';
import type { ReactNode } from 'react';
import type { User } from 'firebase/auth';
import { ArrowUpRight, BriefcaseBusiness, CalendarCheck, ChartNoAxesCombined, ChevronRight, CircleCheck, ClipboardList, KeyRound, Landmark, Plus, ScrollText, FileBadge2, FileSignature, FileText, Receipt, Users, type LucideIcon } from 'lucide-react';
import type { Offer, Staff } from '../shared/domain';
import { canReadModule, type ModuleKey, type ModuleRecord } from '../shared/modules';
import { moduleCatalog } from './moduleCatalog';
import { TodayOperations } from './TodayOperations';
import { SystemPanel } from './SystemPanel';
import { Empty, SkeletonList, shortDate, useLoad } from './ui';

export type RecentDocument = { id: string; module: 'offers' | ModuleRecord['module']; title: string; issuedAt: string };
type Queue = { module: string; title: string; count: number; states: string[] };
type Counts = { employees?: number | null; projects?: number | null; issuedThisMonth?: number };

const queueIcon: Record<string, LucideIcon> = {
  offers: FileText,
  attendance: CalendarCheck, payslips: Receipt, reports: ClipboardList, performance: ChartNoAxesCombined, agreements: FileSignature, experience: FileBadge2,
};
const documentIcon: Record<string, LucideIcon> = { offers: FileText, agreements: FileSignature, payslips: Receipt, experience: FileBadge2 };
const overviewGroups: { title: string; links: { key: ModuleKey | 'letterhead'; label: string; icon: LucideIcon }[] }[] = [
  { title: 'Operations', links: [
    { key: 'attendance', label: 'Daily attendance', icon: CalendarCheck },
    { key: 'reports', label: 'Jio Fiber & GPay reports', icon: ClipboardList },
    { key: 'performance', label: 'Performance tracking', icon: ChartNoAxesCombined },
    { key: 'projects', label: 'Projects', icon: BriefcaseBusiness },
    { key: 'government', label: 'Government projects', icon: Landmark },
    { key: 'credentials', label: 'TL / ASM credentials', icon: KeyRound },
  ] },
  { title: 'Documents & pay', links: [
    { key: 'agreements', label: 'Agreements', icon: FileSignature },
    { key: 'payslips', label: 'Payslips', icon: Receipt },
    { key: 'experience', label: 'Experience letters', icon: FileBadge2 },
    { key: 'letterhead', label: 'Official letterhead', icon: ScrollText },
  ] },
];


const today = () => new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' }).format(new Date());

function Tile({ icon: Icon, label, value, href, tone }: { icon: LucideIcon; label: string; value?: ReactNode; href?: string; tone?: 'alert' }) {
  const body = <>
    <span className="tile-icon" aria-hidden="true"><Icon size={19}/></span>
    {value !== undefined && <span className="tile-value">{value}</span>}
    <span className="tile-label">{label}</span>
  </>;
  return href ? <a className={'tile' + (tone ? ' ' + tone : '')} href={href}>{body}</a> : <div className={'tile' + (tone ? ' ' + tone : '')}>{body}</div>;
}
const Figure = ({ value }: { value: number | null | undefined }) => value === undefined ? <span className="skeleton tile-skeleton" aria-label="Loading"/> : <>{value ?? '–'}</>;

/** The landing screen: who you are, what needs doing, and what was done lately. Every block loads on its own, side by side. */
export function Overview({ user, staff, soon, offersInReview, offersLoading, onView, onNavigate }: {
  user: User; staff: Staff; soon: readonly string[]; offersInReview: Offer[]; offersLoading: boolean; onView: (record: RecentDocument) => void; onNavigate: (hash: string) => void;
}) {
  const people = staff.role === 'admin' || staff.role === 'hr';
  const hidden = (key: string) => soon.includes(key);
  const counts = useLoad<Counts>(user, '/overview');
  const queues = useLoad<Queue[]>(user, '/oversight');
  const recent = useLoad<RecentDocument[]>(user, '/recent-documents');
  const [showAllRecent, setShowAllRecent] = useState(false);
  const offerQueue = people && !hidden('offers') ? offersInReview.length : 0;
  const workload = [
    ...(offerQueue ? [{ module: 'offers', title: 'Offer letters', count: offerQueue, href: '#offers?queue=review' }] : []),
    ...(queues.data ?? []).filter(queue => queue.count > 0).map(queue => ({
      ...queue, href: '#' + queue.module + '?states=' + encodeURIComponent(queue.states.join(',')),
    })),
  ].sort((a, b) => b.count - a.count);
  const waiting = queues.data ? workload.reduce((sum, queue) => sum + queue.count, 0) : undefined;
  const ready = !offersLoading && waiting !== undefined;

  const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Kolkata' }).format(new Date()));
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  return <div className="overview">
    <section className="welcome">
      <div className="overview-welcome-copy">
        <p className="welcome-date"><CalendarCheck size={15} aria-hidden="true"/>{today()}</p>
        <h1>{greeting}, <span>{staff.displayName}</span></h1>
        {people && (!hidden('employees') || !hidden('offers')) && <div className="welcome-actions">
          {!hidden('employees') && <button className="button primary" onClick={() => onNavigate('#employees?new=1')}><Plus size={16}/> Add employee</button>}
          {!hidden('offers') && <button className="button" onClick={() => onNavigate('#offers?new=1')}><FileText size={16}/> New offer letter</button>}
        </div>}
      </div>
      <div className="overview-welcome-brand"><img src="/brand/sign-in-logo.webp" width="1200" height="675" alt="A&H Solutions"/></div>
    </section>

    {staff.role !== 'field' && <div className={'tiles' + (people ? '' : ' two')}>
        <Tile icon={ClipboardList} label="Awaiting action" tone={ready && waiting ? 'alert' : undefined}
          value={<Figure value={queues.error ? null : ready ? waiting : undefined}/>}/>
        {people && !hidden('employees') && <Tile icon={Users} label="Employees" value={<Figure value={counts.error ? null : counts.data?.employees}/>} href="#employees"/>}
        <Tile icon={FileText} label="Issued this month" value={<Figure value={counts.error ? null : counts.data?.issuedThisMonth}/>}/>
        {people && !hidden('projects') && <Tile icon={BriefcaseBusiness} label="Projects" value={<Figure value={counts.error ? null : counts.data?.projects}/>} href="#projects"/>}
      </div>}

    <TodayOperations user={user}/>

    {staff.role !== 'field' && <div className="overview-columns">
      <section className="panel overview-attention">
        <header className="panel-title"><h2>Needs attention</h2>
          {ready && <span className="overview-pending-total">{waiting} pending</span>}
        </header>
        {queues.error ? <p className="empty" role="alert">{queues.error}</p>
          : !ready ? <SkeletonList rows={3} label="Loading what needs attention"/>
            : waiting === 0 ? <Empty icon={CircleCheck} title="You're all caught up" hint="Nothing is waiting for review, approval or issue."/>
              : <ul className="queue overview-workload">
                {workload.map(queue => {
                  const Icon = queueIcon[queue.module] ?? FileText;
                  return <li key={queue.module}><a className="row-link" href={queue.href}>
                    <span className="row-icon" aria-hidden="true"><Icon size={17}/></span>
                    <span className="row-main"><strong>{queue.title}</strong>
                      <span className="overview-workload-track" aria-hidden="true"><span style={{ width: (queue.count / (waiting || 1) * 100) + '%' }}/></span>
                    </span>
                    <span className="count">{queue.count}</span><ChevronRight size={16} className="row-arrow" aria-hidden="true"/>
                  </a></li>;
                })}
              </ul>}
      </section>

      <section className="panel overview-recent">
        <header className="panel-title"><h2>Recently issued</h2></header>
        {recent.error ? <p className="empty" role="alert">{recent.error}</p>
          : !recent.data ? <SkeletonList rows={4} label="Loading recent documents"/>
            : recent.data.length === 0 ? <Empty icon={FileText} title="Nothing issued yet" hint="Documents appear here once they are issued."/>
              : <ul className="queue">{recent.data.slice(0, showAllRecent ? recent.data.length : 4).map(item => { const Icon = documentIcon[item.module] ?? FileText; return <li key={item.id}>
                <div className="row-link static">
                  <span className="row-icon" aria-hidden="true"><Icon size={17}/></span>
                  <span className="row-main"><strong>{item.title}</strong><span>{item.module === 'offers' ? 'Offer letter' : moduleCatalog[item.module].title} · {shortDate(item.issuedAt)}</span></span>
                  <button type="button" className="button small overview-document-view" onClick={() => onView(item)}>View <ArrowUpRight size={13} aria-hidden="true"/></button></div></li>; })}</ul>}
        {recent.data && recent.data.length > 4 && <div className="overview-recent-control">
          <button className="button small" type="button" aria-expanded={showAllRecent} onClick={() => setShowAllRecent(value => !value)}>
            {showAllRecent ? 'Show fewer documents' : 'Show more documents'}
          </button>
        </div>}
      </section>
    </div>}

    <div className="overview-shortcut-panels">
      {overviewGroups.map(group => {
        const links = group.links.filter(link => !hidden(link.key) &&
          (link.key === 'letterhead' ? people : canReadModule(link.key, staff.role, staff.uid)));
        if (!links.length) return null;
        return <section className="overview-shortcuts panel" key={group.title} aria-label={group.title}>
          <header className="panel-title"><h2>{group.title}</h2></header>
          <ul className="overview-shortcut-list">
            {links.map(({ key, label, icon: Icon }) => <li key={key}><a href={'#' + key}>
              <span className="overview-shortcut-icon"><Icon size={18} aria-hidden="true"/></span>
              <span>{label}</span><ArrowUpRight size={15} aria-hidden="true"/>
            </a></li>)}
          </ul>
        </section>;
      })}
    </div>

    {staff.role === 'admin' && <details className="overview-system"><summary>System administration</summary><SystemPanel user={user}/></details>}
  </div>;
}
