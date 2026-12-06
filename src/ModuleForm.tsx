import { useState, type FormEvent } from 'react';
import type { ModuleKey, ModuleRecord } from '../shared/modules';
import { initialField, moduleCatalog, type Field } from './moduleCatalog';

type Choice = { id: string; label: string; projectId?: string; module?: ModuleKey; territory?: string };
export type ModuleOptions = { projects: Choice[]; employees: Choice[] };
const noChoices = { projects: [], employees: [] };

function parseField(field: Field, data: FormData) {
  const value = data.get(field.key);
  if (field.type === 'money' || field.type === 'percent') {
    const [whole, decimal = ''] = String(value || '0').split('.');
    return Number(whole) * 100 + Number(decimal.padEnd(2, '0'));
  }
  if (field.key === 'presentHalfDays') return Number(value) * 2;
  if (field.type === 'number') return Number(value);
  return String(value ?? '');
}

export function ModuleForm({ module, existing, options = noChoices, busy, onSave, onCancel }: {
  module: ModuleKey; existing?: ModuleRecord; options?: ModuleOptions; busy: boolean;
  onSave: (fields: Record<string, unknown>) => void; onCancel: () => void;
}) {
  const config = moduleCatalog[module];
  const values = existing?.input as Record<string, unknown> | undefined;
  const initialRole = config.fields.find(field => field.key === 'position');
  const [role, setRole] = useState(() => initialRole ? String(initialField(initialRole, values)) : '');
  const [attendanceSource, setAttendanceSource] = useState(String(values?.attendanceSource ?? 'manual'));
  const [employeeId, setEmployee] = useState(String(values?.employeeId ?? ''));
  const correcting = module === 'attendance' && Boolean(existing);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const fields = Object.fromEntries(config.fields.map(field => [field.key, parseField(field, data)]));
    onSave(correcting ? { ...fields, employeeId: values?.employeeId, projectId: values?.projectId, date: values?.date } : fields);
  }
  function renderField(field: Field) {
    if (correcting && ['employeeId', 'projectId', 'date'].includes(field.key)) return null;
    const initial = initialField(field, values);
    if (field.key === 'presentHalfDays' && attendanceSource === 'approved') return null;
    if (field.key === 'attendanceSource') return <select name={field.key} value={attendanceSource} onChange={event => setAttendanceSource(event.target.value)}>
      <option value="manual">Enter days present manually</option><option value="approved">Use approved attendance</option>
    </select>;
    if (field.type === 'notes') return <textarea name={field.key} defaultValue={correcting ? '' : initial} rows={3} maxLength={900} required={!field.optional || correcting}/>;
    if (existing && field.type === 'employee') return <><input type="hidden" name={field.key} value={employeeId}/><span>{existing.title}</span></>;
    if (existing && module === 'payslips' && field.key === 'period') return <><input type="hidden" name={field.key} value={initial}/><span>{initial}</span></>;
    if (field.type === 'employee') return <>
      <input type="hidden" name={field.key} value={employeeId} required/>
      <input list="employee-choices" aria-label="Search employee by name or code" placeholder="Type a name or code" autoComplete="off" required={!employeeId}
        defaultValue={options.employees.find(item => item.id === employeeId)?.label ?? ''}
        onChange={event => setEmployee(options.employees.find(item => item.label === event.target.value)?.id ?? '')}/>
      <datalist id="employee-choices">{options.employees.map(item => <option key={item.id} value={item.label}/>)}</datalist>
    </>;
    if (field.type === 'project') {
      const employee = options.employees.find(item => item.id === employeeId);
      const choices = options.projects.filter(item => {
        if (module === 'agreements') return (item.module === 'government') === (role === 'Operation Head (Government Projects)');
        return !['attendance', 'performance'].includes(module) || !employee || item.id === employee.projectId;
      });
      return <select key={role + employeeId} name={field.key} required defaultValue={initial || (choices.length === 1 ? choices[0].id : '')}>
        <option value="">Select project</option>{choices.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
      </select>;
    }
    if (field.choices) return <select name={field.key} defaultValue={initial} onChange={field.key === 'position' ? event => setRole(event.target.value) : undefined}>
      {field.choices.map(choice => <option key={choice}>{choice}</option>)}
    </select>;
    const numeric = ['number', 'money', 'percent'].includes(field.type ?? '');
    return <input name={field.key} defaultValue={initial} required={!field.optional} type={numeric ? 'number' : field.key === 'email' ? 'email' : field.type ?? 'text'}
      maxLength={numeric ? undefined : field.key === 'email' ? 250 : 120} min={field.min} max={field.max ?? (numeric ? 1_000_000 : undefined)}
      step={field.key === 'presentHalfDays' ? .5 : field.key === 'multiplier' || field.key === 'profitShare' || field.type === 'money' || field.type === 'percent' ? .01 : numeric ? 1 : undefined}/>;
  }

  return <form className="record-form" onSubmit={submit}>
    <h2>{correcting ? 'Request attendance correction' : existing ? (module === 'projects' || module === 'government' ? 'Update project' : 'Edit draft') : config.create}</h2>
    {correcting && <p>{existing?.title} · {String(values?.date)}</p>}
    <div className="form-grid">{config.fields.map(field => {
      const control = renderField(field);
      return control && <label key={field.key} style={field.roles && !field.roles.includes(role) ? { display: 'none' } : undefined}>
        {correcting && field.key === 'notes' ? 'Correction reason' : field.label}{control}
      </label>;
    })}</div>
    {module === 'payslips' && attendanceSource === 'approved' && <p className="form-hint">Approved Present and Late count as one day. Half Day counts as half a day. Absent and Leave contribute no days present.</p>}
    {(module === 'payslips' || module === 'agreements' || module === 'experience') && <p className="form-hint">You can preview this document before submitting it for approval.</p>}
    <div className="actions"><button className="button primary" disabled={busy}>{busy ? 'Saving…' : correcting ? 'Submit correction' : 'Save record'}</button><button type="button" className="button" disabled={busy} onClick={onCancel}>Cancel</button></div>
  </form>;
}
