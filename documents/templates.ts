import { formatLongDate } from './agreementFormat';
import { COMPANY_POLICY_POINTS, HR_COMPANY_POLICY_POINTS, IT_COMPANY_POLICY_POINTS, type CompanyPolicyItem } from './agreementTerms';
import { compensationTerms, offerDefaultSections } from './offerTerms';
import type { Employee } from '../shared/domain';

/**
 * The editable wording of every document. Each section is a list of paragraphs. Where an administrator has not changed a
 * section, the original wording below is used. {{tags}} are replaced with the person's details when a document is built.
 * Salary figures, pay maths and payout clauses are generated from the record and are deliberately not editable text.
 */
export type TemplateDoc = 'offer' | 'agreement' | 'experience';
export type TemplateOverrides = Record<string, string[]>;
export type TemplateSet = { versions: Record<TemplateDoc, number>; overrides: Record<TemplateDoc, TemplateOverrides> };
export type TemplateSection = {
  id: string; doc: TemplateDoc; title: string; help: string;
  /** "pairs": every item is a bold heading on its own first line followed by its text. */
  kind: 'paragraphs' | 'pairs'; tags: string[]; required: string[]; defaults: string[];
};

export const templateDocs: Record<TemplateDoc, { title: string; description: string }> = {
  offer: { title: 'Offer letter', description: 'The offer cum appointment letter, its salary note and the acceptance page.' },
  agreement: { title: 'Agreements', description: 'Company policy points and extra clauses in every agreement. Pay and payout clauses are generated from the agreement and cannot be edited here.' },
  experience: { title: 'Experience certificate', description: 'The wording of the experience and relieving certificate.' },
};

export const tagHelp: Record<string, string> = {
  employeeName: 'Employee full name', employeeCode: 'Employee ID', jobTitle: 'Job title', department: 'Department', location: 'Work location',
  project: 'Assigned project', manager: 'Reporting manager', joiningDate: 'Joining date, such as 5 January 2026',
  compensationTerms: 'The pay paragraph, generated from the salary figures (cannot be edited)',
  position: 'Agreement role', issueDate: 'Date on the agreement', endDate: 'Last working day', notes: 'Optional remarks typed on the certificate',
};

const offerTags = ['employeeName', 'employeeCode', 'jobTitle', 'department', 'location', 'project', 'manager', 'joiningDate'];
const placeholders = (tags: string[]) => Object.fromEntries(tags.map(tag => [tag, `{{${tag}}}`]));
const offerSections = offerDefaultSections(placeholders([...offerTags, 'compensationTerms']));
const pairs = (items: CompanyPolicyItem[]) => items.map(item => `${item.heading}\n${item.text}`);
const agreementTags = ['employeeName', 'employeeCode', 'position', 'project', 'joiningDate', 'issueDate'];

export const templateSections: TemplateSection[] = [
  { id: 'offer.intro', doc: 'offer', title: 'Page 1: Offer Cum Appointment Letter', help: 'Opening of the letter. A "Dear name" line is added above automatically.', kind: 'paragraphs', tags: offerTags, required: [], defaults: offerSections[0] },
  { id: 'offer.compensation', doc: 'offer', title: 'Page 2: Compensation & Employment Terms', help: 'Keep the pay paragraph: it states the real salary figures.', kind: 'paragraphs', tags: [...offerTags, 'compensationTerms'], required: ['compensationTerms'], defaults: offerSections[1] },
  { id: 'offer.conduct', doc: 'offer', title: 'Page 3: General Employment Conditions', help: 'Confidentiality, conduct and company property.', kind: 'paragraphs', tags: offerTags, required: [], defaults: offerSections[2] },
  { id: 'offer.exit', doc: 'offer', title: 'Page 4: Separation & Exit Conditions', help: 'Notice period, handover and final dues.', kind: 'paragraphs', tags: offerTags, required: [], defaults: offerSections[3] },
  { id: 'offer.annexure', doc: 'offer', title: 'Salary Annexure note', help: 'Printed under the salary table. The table itself is generated.', kind: 'paragraphs', tags: offerTags, required: [],
    defaults: ['Salary figures are subject to applicable statutory deductions and payroll requirements. This annexure forms part of the Offer Cum Appointment Letter.'] },
  { id: 'offer.acceptance', doc: 'offer', title: 'Acceptance & Acknowledgement', help: 'Printed above the signature boxes.', kind: 'paragraphs', tags: offerTags, required: [],
    defaults: ['By signing below, I confirm that I have read and understood the terms and conditions of this Offer Cum Appointment Letter and voluntarily accept the employment offered to me by A&H Solutions.',
      'I, {{employeeName}}, confirm my acceptance and agree to abide by the applicable terms, policies, procedures, and employment obligations of A&H Solutions.'] },
  { id: 'agreement.policy.general', doc: 'agreement', title: 'Company policy: general agreements', help: 'Used for sales, project, relationship and government agreements. First line of each item is its bold heading.', kind: 'pairs', tags: agreementTags, required: [], defaults: pairs(COMPANY_POLICY_POINTS) },
  { id: 'agreement.policy.it', doc: 'agreement', title: 'Company policy: IT / Full Stack agreements', help: 'Used for the Full Stack Web Developer agreement.', kind: 'pairs', tags: agreementTags, required: [], defaults: pairs(IT_COMPANY_POLICY_POINTS) },
  { id: 'agreement.policy.hr', doc: 'agreement', title: 'Company policy: HR / Talent Acquisition agreements', help: 'Used for the HR agreement.', kind: 'pairs', tags: agreementTags, required: [], defaults: pairs(HR_COMPANY_POLICY_POINTS) },
  { id: 'agreement.extra', doc: 'agreement', title: 'Extra clauses (added to every agreement)', help: 'Optional. Each item is a bold heading on the first line and its text below. They appear after the pay and payout clauses.', kind: 'pairs', tags: agreementTags, required: [], defaults: [] },
  { id: 'experience.body', doc: 'experience', title: 'Certificate wording', help: 'A paragraph whose only content is {{notes}} is skipped when no remarks were typed.', kind: 'paragraphs', tags: ['employeeName', 'employeeCode', 'jobTitle', 'department', 'joiningDate', 'endDate', 'notes'], required: ['employeeName'],
    defaults: ['This confirms that {{employeeName}} worked with A&H Solutions as {{jobTitle}} in {{department}} from {{joiningDate}} to {{endDate}}.', '{{notes}}', 'This certificate is issued from the employment details recorded and approved by A&H Solutions.'] },
];
export const sectionById = (id: string) => templateSections.find(section => section.id === id);

const tagPattern = /\{\{\s*([A-Za-z]+)\s*\}\}/g;
export const tagsIn = (text: string) => [...text.matchAll(tagPattern)].map(match => match[1]);
export const fillTemplate = (text: string, values: Record<string, string>) => text.replace(tagPattern, (_, tag: string) => values[tag] ?? '');

/** The paragraphs to print for a section: the published wording if there is any, otherwise the original, with details filled in. */
export function sectionText(id: string, overrides: TemplateOverrides | undefined, values: Record<string, string>) {
  const section = sectionById(id);
  if (!section) throw new Error('Unknown template section.');
  return (overrides?.[id] ?? section.defaults).map(text => fillTemplate(text, values)).map(text => text.trim()).filter(Boolean);
}
/** Same, but heading and text kept apart for sections of "pairs". */
export function sectionPairs(id: string, overrides: TemplateOverrides | undefined, values: Record<string, string>) {
  return sectionText(id, overrides, values).map(item => {
    const [heading, ...rest] = item.split('\n');
    return { heading: heading.trim(), text: rest.join(' ').trim() };
  });
}

/** Why a set of edits cannot be saved, or null when it is fine. Used by the editor and again by the server. */
export function templateProblem(doc: TemplateDoc, overrides: TemplateOverrides): string | null {
  for (const [id, items] of Object.entries(overrides)) {
    const section = sectionById(id);
    if (!section || section.doc !== doc) return 'That section does not belong to this document.';
    if (!Array.isArray(items) || items.length > 60 || items.some(item => typeof item !== 'string' || item.length > 4000)) return `${section.title}: too many items or an item is too long.`;
    const joined = items.join('\n');
    const unknown = tagsIn(joined).find(tag => !section.tags.includes(tag));
    if (unknown) return `${section.title}: {{${unknown}}} is not available here. Use only the tags listed under the editor.`;
    if (/\{\{|\}\}/.test(joined.replace(tagPattern, ''))) return `${section.title}: a tag is not closed correctly. Write tags as {{employeeName}}.`;
    const missing = section.required.find(tag => !tagsIn(joined).includes(tag));
    if (missing) return `${section.title}: keep {{${missing}}}. It prints information that must stay in this document.`;
    if (section.kind === 'pairs' && items.some(item => !item.includes('\n') || !item.split('\n')[0].trim() || !item.split('\n').slice(1).join('').trim())) return `${section.title}: every item needs a heading on the first line and text below it.`;
    if (section.kind === 'paragraphs' && !items.every(item => item.trim()) ) return `${section.title}: remove empty paragraphs.`;
  }
  return null;
}
/** Keeps only the sections that differ from the original wording. */
export function changedOnly(overrides: TemplateOverrides): TemplateOverrides {
  return Object.fromEntries(Object.entries(overrides).filter(([id, items]) => JSON.stringify(items) !== JSON.stringify(sectionById(id)?.defaults)));
}

const dateText = (value: string) => formatLongDate(value);
export function offerValues(employee: Employee): Record<string, string> {
  return { employeeName: employee.name, employeeCode: employee.code, jobTitle: employee.title, department: employee.department, location: employee.location,
    project: employee.project, manager: employee.manager, joiningDate: dateText(employee.joiningDate), compensationTerms: compensationTerms(employee) };
}
