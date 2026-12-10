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

  return <section className="panel payroll-period" aria-labelledby="payroll-period-title">
    <div className="payroll-period-controls">
      <div className="payroll-period-picker"><h2 id="payroll-period-title">Payroll period</h2>
      <input aria-label="Payroll period month" type="month" value={period} onChange={event => setPeriod(event.target.value)} disabled={busy}/></div>
      {run?.period === period && <>
        <dl className="payroll-period-summary">
          <div><dt>Payslips</dt><dd>{run.count}</dd></div>
          <div><dt>Awaiting approval</dt><dd>{run.pending}</dd></div>
          <div><dt>Net pay</dt><dd>₹{formatMoney(run.net)}</dd></div>
        </dl>
        <div className="payroll-period-state"><span className="status">{run.state === 'locked' ? 'Locked' : 'Open'}</span>
        {admin && run.state === 'open' && run.count > 0 && <button type="button" className="button" disabled={busy || Boolean(run.pending)} onClick={() => void lock()}>Lock payroll period</button>}</div>
      </>}
    </div>
    {error && <p className="error" role="alert">{error}</p>}
  </section>;
}
