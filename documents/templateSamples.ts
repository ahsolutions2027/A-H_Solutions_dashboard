import type { Employee, Offer } from '../shared/domain';
import type { ModuleRecord } from '../shared/modules';

/** Made-up people used only to preview wording in the template editor. They are never stored. */
export const sampleEmployee: Employee = {
  id: 'SAMPLE-001', code: 'SAMPLE-001', name: 'Sample Employee', title: 'Operations Associate', department: 'Operations',
  location: 'Srinagar', manager: 'Sample Manager', project: 'Sample Project', joiningDate: '2026-01-05', status: 'Active',
  compensation: { model: 'fixed', base: 2_000_000, housing: 500_000, allowances: 300_000 },
};
const now = '2026-01-01T00:00:00.000Z';
export const sampleOffer: Offer = {
  id: 'sample-offer-0000-0000-000000000000', employee: sampleEmployee, letterDate: '2026-01-02', state: 'draft',
  template: 'offer-v2', createdBy: 'sample', createdAt: now, updatedAt: now,
};
function sampleModule<K extends 'agreements' | 'experience'>(module: K, input: ModuleRecord<K>['input'], title: string): ModuleRecord<K> {
  return { id: `sample-${module}-0000-0000-000000000000`, module, input, title, state: 'draft', createdAt: now, updatedAt: now, createdBy: 'sample',
    employee: sampleEmployee, projectTitle: 'Sample Project', template: module + '-v2' } as ModuleRecord<K>;
}
export const sampleAgreement = sampleModule('agreements', {
  employeeId: 'SAMPLE-001', projectId: 'sample', date: '2026-01-02', position: 'Full Stack Web Developer', monthlyBase: 5_000_000,
  profitShare: 0, fallback: 0, baseline: 0, multiplier: 1, privateRate: 0, governmentRate: 0, recruitmentScope: 'both',
} as ModuleRecord<'agreements'>['input'], 'Sample agreement');
export const sampleExperience = sampleModule('experience', { employeeId: 'SAMPLE-001', date: '2026-12-01', endDate: '2026-11-30', notes: '' }, 'Sample certificate');
