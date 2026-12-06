import { documentFontPaths } from '../documents/typefaces';
import { documentLogoPath } from '../documents/letterhead';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { renderOperationsPdf } from '../documents/operationsPdf';
import { agreementRoles, calculatePay, type ModuleRecord } from '../shared/modules';
import type { Employee } from '../shared/domain';

const directory = process.argv[2];
if (!directory) throw new Error('Pass an output directory.');
await mkdir(directory, { recursive: true });
const [logo, regular, bold] = await Promise.all([
  readFile('public' + documentLogoPath), readFile('public' + documentFontPaths[0]), readFile('public' + documentFontPaths[1]),
]);
const fonts = [regular, bold] as const;
const employee: Employee = {
  id: 'DEMO-001', code: 'DEMO-001', name: 'Amīna Noor Farah Zahrā Dar Mir Khan Qureshi Hussain Malik Sharma',
  title: 'Senior Field Operations and Quality Assurance Coordinator', department: 'Merchant Operations',
  location: 'Srinagar', manager: 'Sample manager', project: 'Regional field operations and merchant quality programme',
  joiningDate: '2026-11-01', status: 'Active',
  compensation: { model: 'fixed', base: 100_000_000_000, housing: 100_000_000_000, allowances: 100_000_000_000 },
};
const common = {
  title: employee.name, employee, state: 'draft' as const, createdBy: 'local',
  createdAt: '2026-12-01T01:00:00Z', updatedAt: '2026-12-01T01:00:00Z',
};
async function write(name: string, record: ModuleRecord) {
  await writeFile(join(directory, name + '.pdf'), Buffer.from(renderOperationsPdf(record, logo, true, undefined, fonts)));
}
for (const [index, position] of agreementRoles.entries()) {
  await write('agreement-' + (index + 1), {
    ...common, id: 'agree0' + index, module: 'agreements',
    input: {
      employeeId: employee.id, projectId: 'sample-project', date: '2026-12-01', position,
      monthlyBase: 2000000, profitShare: 20, fallback: 1000000, baseline: 10000000, multiplier: 2,
      recruitmentScope: 'both', privateRate: 5000, governmentRate: 15000,
    },
  });
}
const pay = {
  employeeId: employee.id, period: '2026-11', workDays: 26, presentHalfDays: 47, achieved: 10000,
  deductions: 5000, notes: 'Sample approved additional deduction with documented payroll review. '.repeat(16).slice(0, 900), attendanceSource: 'manual' as const,
};
await write('payslip-fixed', { ...common, id: 'monthly1', module: 'payslips', input: pay, payroll: calculatePay(pay, employee) });
const target: Employee = { ...employee, compensation: { model: 'target', base: 2000000, incentive: 500000, monthlyTarget: 20 } };
await write('payslip-target', { ...common, employee: target, id: 'monthly2', module: 'payslips', input: pay, payroll: calculatePay(pay, target) });
await write('experience', {
  ...common, id: 'experience', module: 'experience',
  input: { employeeId: employee.id, date: '2026-12-01', endDate: '2026-11-30',
    notes: 'Sample certificate with a lengthy conduct note for checking line wrapping, pagination and signature spacing. '.repeat(10).slice(0, 900) },
});
