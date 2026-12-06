import { useState, type FormEvent } from 'react';
import { businessDate, employeeSchema, type Employee } from '../shared/domain';

const money = (amount: FormDataEntryValue | null) => {
  const [whole, decimal = ''] = String(amount || 0).split('.');
  return Number(whole) * 100 + Number(decimal.padEnd(2, '0'));
};

export function EmployeeForm({ employee, onSave, onCancel }: {
  employee?: Employee;
  onSave: (employee: Omit<Employee, 'id'>) => Promise<void>;
  onCancel: () => void;
}) {
  const [model, setModel] = useState<string>(employee?.compensation.model ?? 'fixed');
  const current = employee?.compensation;
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const fields = Object.fromEntries(data);
    const base = money(data.get('base'));
    const compensation = model === 'fixed'
      ? { model, base, housing: money(data.get('housing')), allowances: money(data.get('allowances')) }
      : { model, base, incentive: money(data.get('incentive')), monthlyTarget: Number(data.get('monthlyTarget')) };
    setPending(true);
    setError('');
    try {
      await onSave(employeeSchema.parse({ ...fields, code: employee?.code ?? fields.code, project: employee?.project ?? fields.project, status: fields.status ?? 'Active', compensation }));
    } catch (failure) {
      setError(failure instanceof Error && failure.name !== 'ZodError' ? failure.message : 'Check the employee code, dates, and compensation amounts.');
    } finally { setPending(false); }
  }
  return <form className="record-form" onSubmit={submit}>
    <h2>{employee ? 'Edit employee' : 'Add an employee'}</h2>
    <div className="form-grid">
      {[['code', 'Employee code'], ['name', 'Full name'], ['title', 'Job title'], ['department', 'Department'], ['location', 'Location'], ['manager', 'Reporting manager'], ['project', 'Project']].filter(([key]) => !employee || !['code', 'project'].includes(key)).map(([name, label]) => (
        <label key={name}>{label}<input required name={name} defaultValue={employee?.[name as 'name' | 'title' | 'department' | 'location' | 'manager']} maxLength={name === 'code' ? 80 : 120} pattern={name === 'code' ? '[a-zA-Z0-9][a-zA-Z0-9_\\-]{0,79}' : undefined}/></label>
      ))}
      <label>Joining date<input required type="date" name="joiningDate" defaultValue={employee?.joiningDate ?? businessDate()}/></label>
      {employee && <label>Employment status<select name="status" defaultValue={employee.status}>{employeeSchema.shape.status.options.map(status => <option key={status}>{status}</option>)}</select></label>}
      <label>Compensation model<select value={model} onChange={event => setModel(event.target.value)}><option value="fixed">On-roll fixed salary</option><option value="target">Target-based</option></select></label>
      <label>Monthly base salary (INR)<input required name="base" defaultValue={current ? current.base / 100 : undefined} type="number" min="0" max="1000000000" step="0.01"/></label>
      {model === 'fixed' ? <>
        <label>Housing allowance (INR)<input name="housing" type="number" min="0" max="1000000000" step="0.01" defaultValue={current?.model === 'fixed' ? current.housing / 100 : 0}/></label>
        <label>Other allowances (INR)<input name="allowances" type="number" min="0" max="1000000000" step="0.01" defaultValue={current?.model === 'fixed' ? current.allowances / 100 : 0}/></label>
      </> : <>
        <label>Monthly incentive (INR)<input name="incentive" required type="number" min="0" max="1000000000" step="0.01" defaultValue={current?.model === 'target' ? current.incentive / 100 : 0}/></label>
        <label>Monthly target<input name="monthlyTarget" defaultValue={current?.model === 'target' ? current.monthlyTarget : undefined} required type="number" min="1" max="100000" step="1"/></label>
      </>}
    </div>
    {error && <p role="alert" className="error">{error}</p>}
    <div className="actions"><button className="button primary" disabled={pending}>Save employee</button><button type="button" className="button" disabled={pending} onClick={onCancel}>Cancel</button></div>
  </form>;
}
