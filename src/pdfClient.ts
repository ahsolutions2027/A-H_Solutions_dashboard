import type { User } from 'firebase/auth';
import type { Offer, Staff } from '../shared/domain';
import type { ModuleRecord } from '../shared/modules';
import { request } from './client';

/**
 * PDFs are built here, in the staff member's browser, so they never run into the hosting plan's per-request time limit.
 * The server only checks permissions and the upload, stores the file privately and records its checksum.
 */
export type PdfDocument = { kind: 'offers'; record: Offer } | { kind: 'module'; record: ModuleRecord };
const basePath = (doc: PdfDocument) => doc.kind === 'offers' ? `/offers/${doc.record.id}` : `/modules/${doc.record.module}/${doc.record.id}`;

async function asset(path: string) {
  const response = await fetch(path);
  if (!response.ok || response.headers.get('Content-Type')?.startsWith('text/')) {
    throw new Error('A document file could not be loaded. Check your connection and retry.');
  }
  return new Uint8Array(await response.arrayBuffer());
}

export async function buildPdf(doc: PdfDocument, draft: boolean, signature?: Uint8Array): Promise<ArrayBuffer> {
  const [{ documentLogoPath }, { documentFontPaths }] = await Promise.all([import('../documents/letterhead'), import('../documents/typefaces')]);
  const [logo, fonts] = await Promise.all([
    asset(documentLogoPath),
    doc.record.template?.endsWith('-v2') ? Promise.all(documentFontPaths.map(asset)) as Promise<[Uint8Array, Uint8Array]> : undefined,
  ]);
  if (doc.kind === 'offers') return (await import('../documents/offerPdf')).renderOffer(doc.record, logo, draft, signature, fonts);
  return (await import('../documents/operationsPdf')).renderOperationsPdf(doc.record, logo, draft, signature, fonts);
}

/** What the viewer shows: the stored official copy once issued, otherwise a draft built here (or by the server when it is able to). */
export async function pdfBlob(user: User, staff: Staff, doc: PdfDocument): Promise<Blob> {
  if (doc.record.state === 'issued' || staff.pdfMode === 'server') return (await request(user, basePath(doc) + '/pdf')).blob();
  return new Blob([await buildPdf(doc, true)], { type: 'application/pdf' });
}

const hex = (buffer: ArrayBuffer) => Array.from(new Uint8Array(buffer), byte => byte.toString(16).padStart(2, '0')).join('');

/**
 * Second half of issuing. The server has reserved the issue (state "issuing"); the official copy, with the company signature,
 * is built here and uploaded. Safe to repeat: a retry resumes the same reservation and never issues the document twice.
 */
export async function finishIssue<T extends Offer | ModuleRecord>(user: User, doc: PdfDocument): Promise<T> {
  const signature = new Uint8Array(await (await request(user, '/brand/signature')).arrayBuffer());
  const bytes = await buildPdf(doc, false, signature);
  const checksum = hex(await crypto.subtle.digest('SHA-256', bytes));
  const response = await fetch('/api' + basePath(doc) + '/file', {
    method: 'POST',
    headers: { Authorization: `Bearer ${await user.getIdToken()}`, 'Content-Type': 'application/pdf', 'X-Checksum': checksum },
    body: bytes,
  });
  if (!response.ok) {
    const result = await response.json().catch(() => ({})) as { error?: string };
    throw new Error(result.error ?? 'The PDF could not be saved. Retry issuance.');
  }
  return response.json() as Promise<T>;
}
