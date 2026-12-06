import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { businessDate, formatMoney } from '../shared/domain';
import { api } from './client';

type Run = { period: string; state: 'open' | 'locked'; count: number; pending: number; net: number };
export function PayrollRun({ user, admin, refresh }: { user: User; admin: boolean; refresh: unknown }) {
  const [period, setPeriod] = useState(() => businessDate().slice(0, 7));
  const [run, setRun] = useState<Run | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const path = '/payroll-runs/' + period;
  useEffect(() => {
    if (!period) return;
    let current = true;
    setRun(null); setError('');
    void api<Run>(user, path).then(value => { if (current) setRun(value); })
      .catch(failure => { if (current) setError(failure.message); });
    return () => { current = false; };
  }, [period, path, user, refresh]);

  async function lock() {
    setBusy(true); setError('');
    try { setRun(await api<Run>(user, path, {})); }
    catch (failure) { setError((failure as Error).message); }
    finally { setBusy(false); }
  }

  return <section className="panel">
    <header className="panel-title"><h2>Payroll period</h2></header>
    <div className="record-actions">
      <label>Pay month<input type="month" value={period} onChange={event => setPeriod(event.target.value)} disabled={busy}/></label>
      {run?.period === period && <>
        <span className="status">{run.state === 'locked' ? 'Locked' : 'Open'}</span>
        <span>{run.count} payslips · {run.pending} awaiting approval · ₹{formatMoney(run.net)} net</span>
        {admin && run.state === 'open' && <button type="button" className="button primary" disabled={busy || !run.count || Boolean(run.pending)} onClick={() => void lock()}>Lock payroll period</button>}
      </>}
    </div>
    {error && <p className="error" role="alert">{error}</p>}
  </section>;
}
