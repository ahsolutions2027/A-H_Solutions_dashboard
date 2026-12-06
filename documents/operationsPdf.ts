import { createDocument, documentAmount, documentFont, verifyDocumentText, type DocumentFonts } from './typefaces';
import { type ModuleRecord } from '../shared/modules';
import { COMPANY_POLICY_POINTS, HR_COMPANY_POLICY_POINTS, IT_COMPANY_POLICY_POINTS, getAgreementTemplate } from './agreementTerms';
import { sectionPairs, sectionText, type TemplateDoc, type TemplateOverrides, type TemplateSet } from './templates';
import { formatLongDate } from './agreementFormat';
import { drawLetterhead } from './letterhead';
import { amountTable, details, footer, page as sheet, signatureBlockHeight, signatures, signatureSpacing } from './layout';

type Block = { heading?: string; lines: string[] };

export function documentContent(record: ModuleRecord, overrides?: TemplateOverrides): { title: string; blocks: Block[] } {
  const employee = record.employee;
  if (!employee) throw new Error('Document is missing its approved employee snapshot.');
  const blocks: Block[] = [];
  if (record.module === 'agreements') {
    const input = (record as ModuleRecord<'agreements'>).input;
    const government = input.position === 'Operation Head (Government Projects)';
    const terms = getAgreementTemplate({
      id: record.id, agreementCategory: government ? 'government' : 'standard',
      employeeId: employee.code, employeeName: employee.name, agreementRole: input.position,
      designation: employee.title, department: employee.department, projectName: record.projectTitle ?? employee.project,
      phone: '', email: '', address: '', emergencyContactName: '', emergencyContactNumber: '', bloodGroup: '',
      salaryAmount: input.monthlyBase / 100, profitSharePercent: government ? 35 : input.profitShare,
      fallbackSalaryAmount: input.fallback / 100, baselineGrossProfit: input.baseline / 100,
      targetMultiplier: input.multiplier, hrProjectScope: input.recruitmentScope,
      hrPrivatePayoutRate: input.privateRate / 100, hrGovPayoutRate: input.governmentRate / 100,
      joiningDate: employee.joiningDate, issueDate: input.date, generatedBy: record.createdBy, createdAt: record.createdAt,
    });
    blocks.push({ heading: input.position, lines: [terms.openingParagraph] });
    for (const clause of terms.page1Clauses) blocks.push({ heading: clause.title, lines: [clause.body] });
    blocks.push({ heading: terms.payoutProcessTitle, lines: terms.payoutProcessParagraphs });
    const values = { employeeName: employee.name, employeeCode: employee.code, position: input.position, project: record.projectTitle ?? employee.project,
      joiningDate: formatLongDate(employee.joiningDate), issueDate: formatLongDate(input.date) };
    const policy = terms.companyPolicyPoints === HR_COMPANY_POLICY_POINTS ? 'agreement.policy.hr'
      : terms.companyPolicyPoints === IT_COMPANY_POLICY_POINTS ? 'agreement.policy.it' : 'agreement.policy.general';
    if (terms.companyPolicyPoints !== COMPANY_POLICY_POINTS && policy === 'agreement.policy.general') throw new Error('Unknown company policy list.');
    for (const rule of sectionPairs(policy, overrides, values)) blocks.push({ heading: rule.heading, lines: [rule.text] });
    for (const clause of sectionPairs('agreement.extra', overrides, values)) blocks.push({ heading: clause.heading, lines: [clause.text] });
    blocks.push({ heading: 'Acceptance', lines: [terms.acknowledgementParagraph] });
    return { title: government ? 'Government Executive Agreement' : 'Employment Agreement', blocks };
  }
  if (record.module === 'payslips' && record.payroll) return { title: 'Monthly Payslip', blocks };
  if (record.module !== 'experience') throw new Error('Unsupported PDF template.');
  const input = (record as ModuleRecord<'experience'>).input;
  blocks.push({
    heading: 'To whom it may concern',
    lines: sectionText('experience.body', overrides, { employeeName: employee.name, employeeCode: employee.code, jobTitle: employee.title,
      department: employee.department, joiningDate: formatLongDate(employee.joiningDate), endDate: formatLongDate(input.endDate), notes: input.notes ?? '' }),
  });
  return { title: 'Experience & Relieving Certificate', blocks };
}

export function renderOperationsPdf(record: ModuleRecord, logo: Uint8Array, draft: boolean, signature?: Uint8Array, fonts?: DocumentFonts, templates?: TemplateSet): ArrayBuffer {
  const doc: TemplateDoc = record.module === 'agreements' ? 'agreement' : 'experience';
  const content = documentContent(record, templates?.overrides[doc]);
  const pdf = createDocument(fonts);
  // Lets the server confirm a browser-built file belongs to exactly this record.
  pdf.setProperties({ keywords: `AH-STAMP:${record.id}:${record.template ?? ''}${record.module === 'payslips' ? '' : ` AH-WORDING:${doc}-${templates?.versions[doc] ?? 0}`}` });
  verifyDocumentText(pdf, [record.employee?.name, record.employee?.title, record.employee?.department, record.projectTitle,
    ...(Object.values(record.input).filter((value): value is string => typeof value === 'string')),
    ...Object.values(templates?.overrides[doc] ?? {}).flat()]);
  const left = 19, right = 191;
  const isAgreement = record.module === 'agreements';
  const lineHeight = isAgreement ? 4.35 : 5;
  let y = 0;
  pdf.setProperties({ title: content.title, author: 'A&H Solutions', subject: record.id });
  pdf.setCreationDate(new Date(record.createdAt));
  function page(first = false) {
    if (!first) pdf.addPage();
    drawLetterhead(pdf, logo, {
      department: record.module === 'payslips' ? 'HUMAN RESOURCES / PAYROLL' : 'HUMAN RESOURCES / EMPLOYMENT',
      reference: 'AH / ' + record.id.slice(0, 12).toUpperCase(),
      draft,
    });
    pdf.setFont(documentFont(pdf), 'bold').setFontSize(20).setTextColor('#102437').text(content.title, left, 42);
    y = 54;
  }
  function text(value: string, heading = false) {
    const applyFont = () => pdf.setFont(documentFont(pdf), heading ? 'bold' : 'normal')
      .setFontSize(heading ? 11 : 10).setTextColor(heading ? '#102437' : '#263646');
    applyFont();
    const lines = pdf.splitTextToSize(value, right - left) as string[];
    if (heading && y + (lines.length + 2) * lineHeight > 265) {
      page(); applyFont();
    }
    for (const line of lines) {
      if (y > 265) { page(); applyFont(); }
      pdf.text(line, left, y);
      y += lineHeight;
    }
    y += heading ? 2 : isAgreement ? 2.4 : 3;
  }
  page(true);
  const employee = record.employee!;
  const acceptingEmployee = isAgreement ? employee.name : undefined;
  const signatureLimit = sheet.bottom - signatureSpacing - signatureBlockHeight(pdf, acceptingEmployee);
  const input = record.input as { date?: string };
  const documentDate = formatLongDate(input.date ?? record.createdAt.slice(0, 10));
  if (isAgreement) {
    text(`Document date: ${documentDate}   |   Employee ID: ${employee.code}`);
  } else {
    y = details(pdf, y, [
      ['Employee', employee.name], ['Employee ID', employee.code],
      ['Position', employee.title], ['Department', employee.department],
    ]);
  }

  if (record.module === 'payslips' && record.payroll) {
    const input = (record as ModuleRecord<'payslips'>).input;
    const pay = record.payroll;
    const monthLabel = new Intl.DateTimeFormat('en-IN', {
      month: 'long', year: 'numeric', timeZone: 'UTC',
    }).format(new Date(input.period + '-01T00:00:00Z'));
    text(`Pay period: ${monthLabel}   |   Working days: ${input.workDays}   |   Days present: ${input.presentHalfDays / 2}`);
    const amounts: [string, number][] = [
      ['Gross base', pay.gross], ['Performance incentive', pay.incentive],
      ['Attendance deduction', pay.attendanceLoss], ['Target adjustment', pay.targetLoss],
      ['Additional deductions', input.deductions], ['Net pay', pay.net],
    ];
    y = amountTable(pdf, y, ['Pay component', 'Amount (INR)'],
      amounts.map(([label, amount]) => [label, documentAmount(pdf, amount)]));
    if (input.notes) {
      const note = 'Deduction remarks: ' + input.notes;
      pdf.setFont(documentFont(pdf), 'normal').setFontSize(10);
      const lines = pdf.splitTextToSize(note, right - left) as string[];
      if (y + lines.length * lineHeight + 3 > signatureLimit) page();
      text(note);
    }
  } else {
    if (!isAgreement) text('Issue date: ' + documentDate);
    for (const block of content.blocks) {
      pdf.setFont(documentFont(pdf), 'normal').setFontSize(10);
      const bodyLines = block.lines.reduce((total, line) =>
        total + (pdf.splitTextToSize(line, right - left) as string[]).length, 0);
      const keepWithSignature = block.heading === 'Acceptance' || !isAgreement;
      const keepHeight = bodyLines * lineHeight + (block.heading ? 10 : 4);
      if (keepWithSignature && y + keepHeight > signatureLimit) page();
      if (block.heading) text(block.heading, true);
      block.lines.forEach(line => text(line));
    }
  }

  if (y > signatureLimit) page();
  signatures(pdf, y + signatureSpacing, { employee: acceptingEmployee, image: draft ? undefined : signature });
  footer(pdf);
  return pdf.output('arraybuffer');
}
