import { agreementRoles, type ModuleKey, type ModuleRecord } from '../shared/modules';
import { businessDate, formatMoney } from '../shared/domain';

export type Field = {
  key: string; label: string; type?: 'date' | 'month' | 'text' | 'number' | 'money' | 'percent' | 'notes' | 'employee' | 'project';
  choices?: readonly string[]; optional?: boolean; initial?: string | number; min?: number; max?: number;
  roles?: readonly string[];
};
type ModuleDisplay = { title: string; description: string; create: string; fields: Field[]; columns: { key: string; label: string }[] };

const employees: Field = { key: 'employeeId', label: 'Employee', type: 'employee' };
const project: Field = { key: 'projectId', label: 'Project', type: 'project' };
const date: Field = { key: 'date', label: 'Date', type: 'date' };
const notes: Field = { key: 'notes', label: 'Notes', type: 'notes', optional: true };
const period: Field = { key: 'period', label: 'Period', type: 'month' };
const projectFields: Field[] = [
  { key: 'title', label: 'Project name' }, { key: 'client', label: 'Client or agency' },
  { key: 'territory', label: 'Territory or districts' }, { key: 'manager', label: 'Project manager' },
  { key: 'startsOn', label: 'Starts on', type: 'date' }, { key: 'endsOn', label: 'Ends on', type: 'date' },
  { key: 'stage', label: 'Stage', choices: ['Planning', 'Active', 'On hold', 'Completed'] }, notes,
];
const projectColumns = [
  { key: 'client', label: 'Client' }, { key: 'territory', label: 'Territory' }, { key: 'stage', label: 'Stage' },
];
const amount = (key: string, label: string, initial: number, roles?: readonly string[]): Field =>
  ({ key, label, type: 'money', initial, min: 0, max: 1_000_000_000, roles });
const management = ['Project Manager', 'Relationship Manager', 'Sales Manager'];

export const moduleCatalog: Record<ModuleKey, ModuleDisplay> = {
  projects: {
    title: 'Projects', description: 'Manage client projects and assign employees to delivery teams.', create: 'New project',
    fields: projectFields, columns: projectColumns,
  },
  government: {
    title: 'Government projects', description: 'Manage public programs, district coverage, and project assignments.',
    create: 'New government project', fields: projectFields, columns: projectColumns,
  },
  credentials: {
    title: 'Field credentials', description: 'Provision field accounts and manage their access to assigned projects.',
    create: 'Provision account',
    fields: [
      { key: 'title', label: 'Full name' }, { key: 'email', label: 'Work email' },
      { key: 'position', label: 'Field role', choices: ['Team Leader', 'Area Sales Manager'] }, project,
    ],
    columns: [{ key: 'email', label: 'Email' }, { key: 'position', label: 'Field role' }, { key: 'project', label: 'Project' }],
  },
  attendance: {
    title: 'Daily attendance', description: 'Record attendance and review corrections before payroll.',
    create: 'Record attendance',
    fields: [employees, project, date, { key: 'attendance', label: 'Attendance', choices: ['Present', 'Absent', 'Half Day', 'Late', 'Leave'] }, notes],
    columns: [{ key: 'date', label: 'Date' }, { key: 'project', label: 'Project' }, { key: 'attendance', label: 'Attendance' }],
  },
  performance: {
    title: 'Performance tracking', description: 'Record targets and review verified performance by period.',
    create: 'Record performance',
    fields: [employees, project, period, { key: 'target', label: 'Target', type: 'number', min: 1 }, { key: 'completed', label: 'Completed', type: 'number', min: 0 }, notes],
    columns: [{ key: 'period', label: 'Period' }, { key: 'project', label: 'Project' }, { key: 'achievement', label: 'Achievement' }],
  },
  reports: {
    title: 'Field reports', description: 'Submit and review JioFiber activations and GPay merchant revisits.',
    create: 'New field report',
    fields: [project, date, { key: 'activity', label: 'Activity', choices: ['JioFiber activations', 'GPay merchant revisits'] }, { key: 'completed', label: 'Completed', type: 'number', min: 0 }, notes],
    columns: [{ key: 'date', label: 'Date' }, { key: 'project', label: 'Project' }, { key: 'completed', label: 'Completed' }],
  },
  agreements: {
    title: 'Agreements', description: 'Review employment and government executive agreements before issuing them.',
    create: 'Draft agreement',
    fields: [
      employees, project, { ...date, label: 'Agreement date' },
      { key: 'position', label: 'Agreement role', choices: agreementRoles },
      amount('monthlyBase', 'Monthly base or retainer (INR)', 0),
      amount('baseline', 'Baseline gross profit (INR)', 100000, management),
      { key: 'multiplier', label: 'Target multiplier', type: 'number', initial: 2, min: 1, max: 20, roles: management },
      { key: 'profitShare', label: 'Profit share (%)', type: 'number', initial: 0, min: 0, max: 100, roles: management },
      amount('fallback', 'Fallback salary (INR)', 0, management),
      { key: 'recruitmentScope', label: 'Recruitment scope', choices: ['both', 'private', 'government'], roles: ['HR / Talent Acquisition'] },
      amount('privateRate', 'Private placement rate (INR)', 50, ['HR / Talent Acquisition']),
      amount('governmentRate', 'Government placement rate (INR)', 150, ['HR / Talent Acquisition']),
    ],
    columns: [{ key: 'position', label: 'Agreement role' }, { key: 'date', label: 'Date' }],
  },
  payslips: {
    title: 'Payslips', description: 'Calculate a monthly payslip, lock it through approval, and archive the issued PDF.',
    create: 'Draft payslip',
    fields: [
      employees, period,
      { key: 'workDays', label: 'Working days', type: 'number', initial: 26, min: 1, max: 31 },
      { key: 'attendanceSource', label: 'Attendance source', choices: ['manual', 'approved'] },
      { key: 'presentHalfDays', label: 'Days present', type: 'number', initial: 26, min: 0, max: 31 },
      { key: 'achieved', label: 'Target achieved (%)', type: 'percent', initial: 100, min: 0, max: 200 },
      amount('deductions', 'Additional deductions (INR)', 0),
      { ...notes, label: 'Deduction reason' },
    ],
    columns: [{ key: 'period', label: 'Period' }, { key: 'net', label: 'Net pay' }],
  },
  experience: {
    title: 'Experience letters', description: 'Create and issue certificates from verified employment dates.',
    create: 'Draft experience letter',
    fields: [employees, { ...date, label: 'Issue date' }, { key: 'endDate', label: 'Relieving date', type: 'date' }, { ...notes, label: 'Conduct remarks' }],
    columns: [{ key: 'date', label: 'Issue date' }, { key: 'endDate', label: 'Relieving date' }],
  },
};

export const moduleStateLabels: Record<ModuleRecord['state'], string> = {
  draft: 'Draft', review: 'In review', approved: 'Approved', issuing: 'Issuance pending', issued: 'Issued',
  active: 'Active', inactive: 'Inactive', submitted: 'Awaiting review', accepted: 'Approved', correction: 'Correction pending',
};

export function initialField(field: Field, data?: Record<string, unknown>) {
  const value = data?.[field.key];
  if (value !== undefined) {
    if (field.type === 'money' || field.type === 'percent') return Number(value) / 100;
    if (field.key === 'presentHalfDays') return Number(value) / 2;
    return String(value);
  }
  if (field.initial !== undefined) return field.initial;
  if (field.type === 'date') return businessDate();
  if (field.type === 'month') return businessDate().slice(0, 7);
  return field.choices?.[0] ?? '';
}

export function recordValue(record: ModuleRecord, key: string) {
  const input = record.input as Record<string, unknown>;
  if (key === 'project') return record.projectTitle ?? '—';
  if (key === 'net') return record.payroll ? '₹' + formatMoney(record.payroll.net) : '—';
  if (key === 'achievement') return new Intl.NumberFormat('en-IN', { style: 'percent', maximumFractionDigits: 1 })
    .format(Number(input.completed) / Number(input.target));
  if (key === 'presentHalfDays') return String(Number(input[key]) / 2);
  if (key === 'achieved') return String(Number(input[key]) / 100) + '%';
  const field = moduleCatalog[record.module].fields.find(field => field.key === key);
  if (field?.type === 'money' && typeof input[key] === 'number') return '₹' + formatMoney(input[key]);
  if (key === 'employeeId') return record.employee?.name ?? record.title;
  if (key === 'projectId') return record.projectTitle ?? '—';
  return input[key] === undefined || input[key] === '' ? '—' : String(input[key]);
}
