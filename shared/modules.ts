import { z } from 'zod';
import { identifier, label, type DocumentVersion, type Employee, type OfferState, type Role } from './domain';

const date = z.iso.date();
const notes = z.string().trim().max(900);
const nonnegative = z.number().int().min(0).max(1_000_000);
const paise = z.number().int().min(0).max(100_000_000_000);
export const payrollPeriod = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

const project = z.object({
  title: label, client: label, territory: label, manager: label, startsOn: date, endsOn: date,
  stage: z.enum(['Planning', 'Active', 'On hold', 'Completed']), notes,
}).refine(value => value.endsOn >= value.startsOn, { message: 'End date must follow the start date.' });

export const agreementRoles = ['Project Manager', 'Relationship Manager', 'Sales Manager', 'Full Stack Web Developer', 'HR / Talent Acquisition', 'Operation Head (Government Projects)'] as const;

export const moduleSchemas = {
  projects: project,
  government: project,
  credentials: z.object({ title: label, email: z.email().max(250).transform(value => value.toLowerCase()), position: z.enum(['Team Leader', 'Area Sales Manager']), projectId: identifier }),
  attendance: z.object({ employeeId: identifier, projectId: identifier, date, attendance: z.enum(['Present', 'Absent', 'Half Day', 'Late', 'Leave']), notes }),
  performance: z.object({ employeeId: identifier, projectId: identifier, period: payrollPeriod, target: nonnegative.min(1), completed: nonnegative, notes }),
  reports: z.object({ projectId: identifier, date, activity: z.enum(['JioFiber activations', 'GPay merchant revisits']), completed: nonnegative, notes }),
  agreements: z.object({
    employeeId: identifier, projectId: identifier, date, position: z.enum(agreementRoles),
    monthlyBase: paise, profitShare: z.number().min(0).max(100), fallback: paise, baseline: paise,
    multiplier: z.number().min(1).max(20), privateRate: paise, governmentRate: paise,
    recruitmentScope: z.enum(['both', 'private', 'government']),
  }),
  payslips: z.object({
    employeeId: identifier, period: payrollPeriod, workDays: z.number().int().min(1).max(31),
    presentHalfDays: z.number().int().min(0).max(62), achieved: z.number().int().min(0).max(20000),
    deductions: paise, notes, attendanceSource: z.enum(['manual', 'approved']).default('manual'),
  }).refine(value => value.attendanceSource === 'approved' || value.presentHalfDays <= value.workDays * 2, { message: 'Days present exceed working days.' })
    .refine(value => !value.deductions || Boolean(value.notes), { message: 'Describe the additional deductions.' }),
  experience: z.object({ employeeId: identifier, date, endDate: date, notes }),
} as const;

export type ModuleKey = keyof typeof moduleSchemas;
export type ModuleInput<K extends ModuleKey> = z.infer<(typeof moduleSchemas)[K]>;
export const isModule = (value: string): value is ModuleKey => Object.hasOwn(moduleSchemas, value);
export const documentModules = ['agreements', 'payslips', 'experience'] as const;
export type DocumentModule = (typeof documentModules)[number];
export function isDocumentModule(value: ModuleKey): value is DocumentModule {
  return documentModules.some(key => value === key);
}
export type ModuleState = OfferState | 'active' | 'inactive' | 'submitted' | 'accepted' | 'correction';
export type PayrollRun = { id: string; state: 'open' | 'locked'; revision: string; lockedAt?: string; lockedBy?: string; count?: number; net?: number };
export const milestoneSchema = z.object({ title: label, dueOn: date, status: z.enum(['Planned', 'In progress', 'Completed']) });
export type Milestone = z.infer<typeof milestoneSchema> & { id: string };
export type ModuleRecord<K extends ModuleKey = ModuleKey> = DocumentVersion & {
  id: string; module: K; input: ModuleInput<K>; title: string; state: ModuleState; createdAt: string;
  updatedAt: string; createdBy: string; employee?: Employee; projectId?: string; projectTitle?: string;
  milestones?: Milestone[]; territory?: string;
  accountUid?: string; revisionNote?: string; orphanAccount?: boolean;
  correction?: { input: ModuleInput<'attendance'>; requestedBy: string; requestedAt: string; previousState: 'accepted' | 'submitted' };
  attendanceIds?: string[]; payroll?: ReturnType<typeof calculatePay>; objectKey?: string; checksum?: string; template?: string;
  reviewedAt?: string; reviewedBy?: string; issuedAt?: string; issuedBy?: string;
};

export function canReadModule(key: ModuleKey, role: Role) {
  if (role === 'admin') return true;
  if (role === 'hr') return key !== 'credentials' && key !== 'payslips';
  if (role === 'payroll') return key === 'payslips';
  return key === 'projects' || key === 'government' || key === 'reports';
}
export function canCreateModule(key: ModuleKey, role: Role) {
  if (role === 'admin') return true;
  if (role === 'hr') return ['agreements', 'experience', 'attendance', 'performance'].includes(key);
  return (role === 'payroll' && key === 'payslips') || (role === 'field' && key === 'reports');
}
export function canManageEmployeesForPayroll(role: Role) {
  return role === 'admin' || role === 'payroll';
}

export function calculatePay(input: ModuleInput<'payslips'>, employee: Employee) {
  const compensation = employee.compensation;
  const fixed = compensation.model === 'fixed';
  const gross = fixed ? compensation.base + compensation.housing + compensation.allowances : compensation.base;
  // Basis points allow two decimal places of attainment. The original policy pays
  // the full base at 80% and the full incentive at 100%.
  const targetLoss = fixed || input.achieved >= 8000 ? 0 : Math.round(gross * (8000 - input.achieved) / 8000);
  const eligible = gross - targetLoss;
  const attendanceLoss = eligible - Math.round(eligible * input.presentHalfDays / (input.workDays * 2));
  const incentive = !fixed && input.achieved >= 10000 ? compensation.incentive : 0;
  const deductions = targetLoss + attendanceLoss + input.deductions;
  return { gross, targetLoss, attendanceLoss, incentive, deductions, net: Math.max(0, gross + incentive - deductions) };
}
