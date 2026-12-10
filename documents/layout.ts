import { documentFont } from './typefaces';
import type { jsPDF } from 'jspdf';

export const page = { left: 19, right: 191, width: 172, bottom: 265 };
export const color = { navy: '#102437', ink: '#263646', muted: '#43566a', line: '#dadddf', wash: '#f2f5f7', gold: '#b18423' };

export function footer(pdf: jsPDF, options: { singleRegistration?: boolean; contactDetails?: boolean } = {}) {
  const count = pdf.getNumberOfPages();
  for (let index = 1; index <= count; index++) {
    pdf.setPage(index);
    pdf.setDrawColor(color.gold).setLineWidth(.25).line(page.left, 276, page.right, 276);
    pdf.setFont(documentFont(pdf), 'normal').setFontSize(8).setTextColor(color.muted);
    const registration = options.singleRegistration && index !== 1 ? '' : '  |  UDYAM-JK-21-0058875';
    const companyDetails = options.contactDetails ? '+91 9103547706  |  hr@ahsolutions.in  |  ahsolutions.in' : 'A&H Solutions  |  Srinagar';
    pdf.text(companyDetails + registration, page.left, 282);
    pdf.text(`Page ${index} of ${count}`, page.right, 282, { align: 'right' });
  }
}

export function details(pdf: jsPDF, y: number, fields: Array<[string, string]>) {
  const width = page.width / 2;
  const rows = Math.ceil(fields.length / 2);
  for (let row = 0; row < rows; row++) {
    const entries = fields.slice(row * 2, row * 2 + 2);
    pdf.setFont(documentFont(pdf), 'bold').setFontSize(10);
    const values = entries.map(([, value]) => pdf.splitTextToSize(value, width - 10) as string[]);
    const height = 12 + Math.max(...values.map(value => value.length)) * 4.4;
    pdf.setFillColor(color.wash).rect(page.left, y, page.width, height, 'F');
    pdf.setDrawColor(color.line).setLineWidth(.2);
    if (row) pdf.line(page.left, y, page.right, y);
    if (entries.length === 2) pdf.line(page.left + width, y + 3, page.left + width, y + height - 3);
    entries.forEach(([label], column) => {
      const x = page.left + column * width + 5;
      pdf.setFont(documentFont(pdf), 'normal').setFontSize(8).setTextColor(color.muted);
      pdf.text(label.toUpperCase(), x, y + 5.5);
      pdf.setFont(documentFont(pdf), 'bold').setFontSize(10).setTextColor(color.ink);
      pdf.text(values[column], x, y + 11, { lineHeightFactor: 1.25 });
    });
    y += height;
  }
  return y + 8;
}

export function amountTable(pdf: jsPDF, y: number, headings: string[], rows: string[][]) {
  const offsets = headings.length === 2 ? [page.left + 4, page.right - 4] : [page.left + 4, 147, page.right - 4];
  function draw(values: string[], kind: 'header' | 'total' | 'regular') {
    const height = kind === 'regular' ? 8 : 9;
    pdf.setFillColor(kind === 'header' ? color.navy : kind === 'total' ? color.wash : '#ffffff');
    pdf.rect(page.left, y, page.width, height, 'F');
    pdf.setFont(documentFont(pdf), kind === 'regular' ? 'normal' : 'bold')
      .setFontSize(kind === 'header' ? 9 : 10).setTextColor(kind === 'header' ? '#ffffff' : color.ink);
    values.forEach((value, index) => pdf.text(value, offsets[index], y + 5.7, { align: index ? 'right' : 'left' }));
    y += height;
    if (kind !== 'header') pdf.setDrawColor(color.line).setLineWidth(.2).line(page.left, y, page.right, y);
  }
  draw(headings, 'header');
  rows.forEach((row, index) => draw(row, index === rows.length - 1 ? 'total' : 'regular'));
  return y + 8;
}

export const signatureSpacing = 8;
const signatureColumnWidth = 77;
const signerBaseline = 24;
const dateBaseline = 35;

function employeeNameLines(pdf: jsPDF, employee?: string): string[] {
  pdf.setFont(documentFont(pdf), 'normal').setFontSize(9);
  return employee ? pdf.splitTextToSize(employee, signatureColumnWidth) : [];
}

export function signatureBlockHeight(pdf: jsPDF, employee?: string) {
  return Math.max(dateBaseline, signerBaseline + employeeNameLines(pdf, employee).length * 4 + 3) + 2;
}

export function signatures(pdf: jsPDF, y: number, options: { employee?: string; image?: Uint8Array }) {
  const x = page.left;
  const lineY = y + 17;
  const signatureX = x + 17;
  const font = documentFont(pdf);
  const names = employeeNameLines(pdf, options.employee);

  pdf.setFont(font, 'bold').setFontSize(9).setTextColor(color.navy);
  pdf.text('FOR A&H SOLUTIONS', x, y);
  pdf.text('Ahmad Hassan', x, y + signerBaseline);
  pdf.setFont(font, 'normal').setFontSize(9).setTextColor(color.muted);
  pdf.text('Signature:', x, lineY);
  pdf.text('Founder & Director / Authorised Signatory', x, y + 29);
  pdf.text('Date:', x, y + dateBaseline);
  pdf.setDrawColor(color.navy).setLineWidth(.25);
  pdf.line(signatureX, lineY + 1, x + signatureColumnWidth, lineY + 1);
  pdf.line(x + 10, y + dateBaseline + 1, x + 56, y + dateBaseline + 1);

  if (options.image) {
    const { width, height } = pdf.getImageProperties(options.image);
    const scale = Math.min(44 / width, 12 / height);
    const drawnHeight = height * scale;
    pdf.addImage(options.image, 'PNG', signatureX + 1, lineY + 1 - drawnHeight, width * scale, drawnHeight);
  }

  if (!names.length) return;
  const employeeX = 113;
  pdf.line(employeeX, lineY + 1, employeeX + signatureColumnWidth, lineY + 1);
  pdf.setFont(font, 'bold').setFontSize(9).setTextColor(color.navy);
  pdf.text('Employee acceptance', employeeX, y);
  pdf.setFont(font, 'normal').setFontSize(9).setTextColor(color.muted);
  names.forEach((name, index) => pdf.text(name, employeeX, y + signerBaseline + index * 4));
  const employeeDateY = y + Math.max(dateBaseline, signerBaseline + names.length * 4 + 3);
  pdf.text('Date:', employeeX, employeeDateY);
  pdf.line(employeeX + 10, employeeDateY + 1, employeeX + 56, employeeDateY + 1);
}
