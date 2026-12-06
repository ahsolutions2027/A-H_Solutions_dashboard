import { documentFontPaths } from '../documents/typefaces';
import { documentLogoPath } from '../documents/letterhead';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { renderOffer } from '../documents/offerPdf';
import type { Employee, Offer } from '../shared/domain';

const directory = process.argv[2];
if (!directory) throw new Error('Pass an output directory.');
await mkdir(directory, { recursive: true });
const [logo, regular, bold] = await Promise.all([
  readFile('public' + documentLogoPath), readFile('public' + documentFontPaths[0]), readFile('public' + documentFontPaths[1]),
]);
const fonts = [regular, bold] as const;
const employee: Employee = {
  id: 'DEMO-001', code: 'DEMO-001', name: 'Amina Dar', title: 'Operations Associate',
  department: 'Merchant Operations', location: 'Srinagar', manager: 'Demo Manager',
  project: 'Merchant onboarding pilot', joiningDate: '2026-12-10', status: 'Active',
  compensation: { model: 'fixed', base: 2400000, housing: 600000, allowances: 100000 },
};
const offer: Offer = {
  id: 'd30f0254-71b5-4701-b3de-63199ff83009',
  employee, letterDate: '2026-12-06', state: 'draft', template: 'offer-v2',
  createdBy: 'local', createdAt: '2026-12-06T01:00:00Z', updatedAt: '2026-12-06T01:00:00Z',
};
const expanded = {
  ...employee,
  name: 'Amīna Noor Farah Zahrā Dar Mir Khan Qureshi Hussain Malik Sharma Verma Menon',
  title: 'Senior Field Operations and Quality Assurance Coordinator for Merchant Lifecycle Delivery',
  project: 'Sample regional field operations, merchant support and verification programme for Northern India',
  location: 'A&H regional office, Karan Nagar, Srinagar, Jammu and Kashmir, India',
  compensation: { model: 'target', base: 123456789, incentive: 1234567, monthlyTarget: 176 } as const,
};
await writeFile(join(directory, 'fixed-draft.pdf'), Buffer.from(renderOffer(offer, logo, true, undefined, fonts)));
await writeFile(join(directory, 'target-issued.pdf'), Buffer.from(renderOffer({ ...offer, employee: expanded, state: 'issued' }, logo, false, undefined, fonts)));
