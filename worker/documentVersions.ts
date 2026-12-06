import { documentRevisionSchema, type DocumentVersion, type Staff } from '../shared/domain';
import type { Env } from './environment';
import { database, type Database } from './database';
import { body, HttpError, json } from './http';
import { audit } from './offers';

type Versioned = DocumentVersion & {
  id: string; state: string; createdBy: string; createdAt: string; updatedAt: string;
};
type DraftInput = Pick<Versioned, 'id' | 'createdBy' | 'createdAt' | 'updatedAt' | 'version' | 'replacesId' | 'revisionReason'> & { state: 'draft' };

export async function reviseDocument<T extends Versioned>(
  request: Request, env: Env, staff: Staff, collection: string, id: string,
  createDraft: (source: T, draft: DraftInput) => Promise<T> | T,
) {
  if (staff.role !== 'admin') throw new HttpError(403, 'Only administrators can reissue or void documents.');
  const command = documentRevisionSchema.parse(await body(request));
  const db = database(env);
  const stored = await db.get<T>(collection, id);
  if (!stored) throw new HttpError(404, 'Document was not found.');
  const source = stored.data;
  if (source.state !== 'issued') throw new HttpError(409, 'Issue the original document first.');
  const now = new Date().toISOString();
  if (command.action === 'void') {
    if (source.voidedAt) return json(source);
    const data = { ...source, voidedAt: now, voidedBy: staff.uid, voidReason: command.reason, updatedAt: now };
    await db.commit([{ collection, id, updateTime: stored.updateTime, data }, audit(staff, 'void-document', id)]);
    return json(data);
  }
  if (source.replacementId) {
    const existing = await db.get<T>(collection, source.replacementId);
    if (existing) return json(existing.data);
    throw new HttpError(409, 'The linked replacement could not be found.');
  }
  const draft = await createDraft(source, {
    id: crypto.randomUUID(), state: 'draft', createdBy: staff.uid, createdAt: now, updatedAt: now,
    version: (source.version ?? 1) + 1, replacesId: source.id, revisionReason: command.reason,
  });
  await db.commit([
    { collection, id, updateTime: stored.updateTime, data: { ...source, replacementId: draft.id, updatedAt: now } },
    { collection, id: draft.id, data: draft }, audit(staff, 'draft-replacement', draft.id),
  ]);
  return json(draft, 201);
}

export async function supersedePrevious(db: Database, collection: string, record: Versioned) {
  if (!record.replacesId) return [];
  const previous = await db.get<Versioned>(collection, record.replacesId);
  if (!previous || previous.data.replacementId !== record.id) throw new HttpError(409, 'The original document link could not be verified.');
  return [{
    collection, id: previous.data.id, updateTime: previous.updateTime,
    data: { ...previous.data, supersededAt: record.updatedAt, updatedAt: record.updatedAt },
  }];
}
