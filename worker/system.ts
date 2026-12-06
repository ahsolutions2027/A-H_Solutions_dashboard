import { z } from 'zod';
import { backupCollections, issuedCollections } from '../shared/system';
import type { Offer, Staff } from '../shared/domain';
import type { ModuleRecord } from '../shared/modules';
import { repairPdf } from './archive';
import { database } from './database';
import type { Env } from './environment';
import { HttpError, json } from './http';

function ensure(condition: boolean, status: number, message: string): asserts condition { if (!condition) throw new HttpError(status, message); }

/** Public, data-free check for uptime monitors: can the Worker reach its database and its file storage? */
export async function health(env: Env) {
  const check = async (task: () => Promise<unknown>) => { try { await task(); return true; } catch { return false; } };
  const [database_, storage] = await Promise.all([check(() => database(env).ping()), check(() => env.DOCUMENTS.head('health-check'))]);
  return json({ ok: database_ && storage, database: database_, storage, at: new Date().toISOString() }, database_ && storage ? 200 : 503);
}

/** Administrator tools: usage numbers, a paged backup, and a checker for the PDF archive. */
export async function system(request: Request, env: Env, staff: Staff, operation: string) {
  if (staff.role !== 'admin') throw new HttpError(403, 'Administrator access required.');
  const url = new URL(request.url);
  const db = database(env);
  if (operation === 'usage' && request.method === 'GET') {
    const counts = await db.counts();
    return json({ collections: counts, records: counts.reduce((sum, row) => sum + Number(row.total), 0), at: new Date().toISOString() });
  }
  if (operation === 'backup' && request.method === 'GET') {
    // Raw records, 200 at a time. The browser stitches the pages into one file, so the heavy work happens there.
    const collection = z.enum(backupCollections).parse(url.searchParams.get('collection'));
    const cursor = url.searchParams.get('cursor');
    const page = await db.dump(collection, cursor, 200);
    return json({ collection, items: page.items, next: page.next });
  }
  if (operation === 'verify' || operation === 'repair') {
    // Re-checks stored PDFs (both copies) against the checksum written when they were issued. 25 per call keeps each request small.
    // "repair" is the same walk, but heals a missing or damaged copy from the good one. It changes files, so it must be a POST.
    ensure(request.method === (operation === 'repair' ? 'POST' : 'GET'), 405, 'Method is unavailable.');
    const collection = z.enum(issuedCollections as [string, ...string[]]).parse(url.searchParams.get('collection'));
    const page = await db.list<Offer | ModuleRecord>(collection, url.searchParams.get('cursor'), { state: 'issued', size: 25 });
    const problems: { id: string; title: string; issue: string }[] = [];
    let repaired = 0;
    for (const record of page.items) {
      const title = 'employee' in record && record.employee ? `${record.employee.name} (${record.id.slice(0, 8)})` : record.id;
      if (!record.objectKey || !record.checksum) { problems.push({ id: record.id, title, issue: 'No stored file is recorded.' }); continue; }
      const main = await env.DOCUMENTS.head(record.objectKey);
      const copy = await env.BACKUPS?.head(record.objectKey);
      const mainGood = main?.customMetadata?.sha256 === record.checksum;
      const copyGood = !env.BACKUPS || copy?.customMetadata?.sha256 === record.checksum;
      if (mainGood && copyGood) continue;
      if (operation === 'repair') {
        const result = await repairPdf(env, record.objectKey, record.checksum);
        if (result === 'lost') problems.push({ id: record.id, title, issue: 'Both copies are missing or damaged. Restore the file from your own backup.' });
        else repaired += 1;
      } else {
        problems.push({ id: record.id, title, issue: !mainGood ? (main ? 'The stored file does not match its checksum.' : 'The stored file is missing.') : 'The backup copy is missing or damaged.' });
      }
    }
    return json({ collection, checked: page.items.length, problems, repaired, next: page.next });
  }
  throw new HttpError(404, 'API route was not found.');
}
