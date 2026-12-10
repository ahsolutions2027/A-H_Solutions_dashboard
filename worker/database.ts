import type { Offer } from '../shared/domain';
import type { ModuleRecord } from '../shared/modules';
import { isLocalDemo, type Env } from './environment';

/**
 * Records live in Cloudflare D1 (see migrations/0001_init.sql). Each is a validated JSON snapshot plus a few indexed columns.
 * Writes are all-or-nothing, and an update only succeeds if nobody changed the record since it was read (the "rev" check).
 */
type Stored<T> = { data: T; updateTime: string };
export type Write = { collection: string; id: string; data: object; updateTime?: string; remove?: true };
export class WriteConflict extends Error {}

export type Field = 'archiveOwner' | 'projectScope' | 'workflowState' | 'attendanceOwner' | 'employeeOwner' | 'period' | 'previousProject';
const column: Record<Field, string> = {
  archiveOwner: 'archive_owner', projectScope: 'project_scope', workflowState: 'workflow_state', attendanceOwner: 'attendance_owner',
  employeeOwner: 'employee_owner', period: 'period', previousProject: 'previous_project',
};
const PAGE = 50;
const ALL_LIMIT = 5000;

type Row = { snapshot: string; rev: number };
const parse = <T>(row: Row) => JSON.parse(row.snapshot) as T;
const marks = (count: number) => Array.from({ length: count }, () => '?').join(',');

/** The searchable copies of a record's fields. */
export function indexed(collection: string, data: object) {
  const record = data as Partial<Offer & ModuleRecord> & { employeeId?: string; previousProjectId?: string | null; input?: { date?: string; period?: string; employeeId?: string } };
  return {
    sortAt: String(record.issuedAt ?? record.updatedAt ?? record.createdAt ?? (record as { assignedAt?: string }).assignedAt ?? (record as { changedAt?: string }).changedAt ?? new Date().toISOString()),
    workflowState: record.state ?? null,
    projectScope: record.projectId ?? null,
    archiveOwner: record.state === 'issued' && record.employee?.id ? record.employee.id : null,
    employeeOwner: collection === 'portalEmployment' || collection === 'portalAssignments' ? record.employeeId ?? null : null,
    attendanceOwner: collection === 'portal_attendance' ? record.input?.employeeId ?? null : null,
    period: collection === 'portal_payslips' ? record.input?.period ?? null : null,
    previousProject: collection === 'portalAssignments' ? record.previousProjectId ?? null : null,
    recordDate: record.input?.date ?? null,
  };
}

/** Matches a typed phrase against the name, code and title shown for a record. Wildcards typed by the user are taken literally. */
function searchClause(phrase?: string | null, collection?: string, includeEmployeeDetails = false) {
  const text = (phrase ?? '').trim().toLowerCase();
  if (text.length < 2) return { sql: '', values: [] as unknown[] };
  const part = (path: string) => `coalesce(json_extract(snapshot,'${path}'),'')`;
  const fields = ['$.title', '$.name', '$.code', '$.employee.name', '$.employee.code'];
  if (collection === 'portal_agreements') fields.push('$.input.particulars.code', '$.input.particulars.address', '$.input.customDesignation', '$.input.position');
  if (includeEmployeeDetails) fields.push('$.project', '$.manager');
  const haystack = fields.map(part).join("||' '||");
  return { sql: ` AND lower(${haystack}) LIKE ? ESCAPE '\\'`, values: [`%${text.replace(/[\\%_]/g, match => '\\' + match)}%`] };
}

export function database(env: Env) {
  const db = env.DB;
  const run = <T>(sql: string, ...values: unknown[]) => db.prepare(sql).bind(...values).all<T>().then(result => result.results);

  // The local workflow test issues real test PDFs for "Sample <suffix>" under "MSME program <suffix>".
  // Keep those fixtures available to the test and out of the Agreements register.
  const agreementRegisterFilter = (collection: string) => collection === 'portal_agreements' && isLocalDemo(env)
    ? ` AND NOT (
      COALESCE(substr(json_extract(snapshot, '$.input.employeeId'), 1, 5), '') = 'TEST-'
      AND length(json_extract(snapshot, '$.input.employeeId')) = 13
      AND trim(substr(json_extract(snapshot, '$.input.employeeId'), 6), '0123456789ABCDEF') = ''
      AND COALESCE(json_extract(snapshot, '$.title'), '') = 'Sample ' || lower(substr(json_extract(snapshot, '$.input.employeeId'), 6))
      AND COALESCE(json_extract(snapshot, '$.projectTitle'), '') = 'MSME program ' || lower(substr(json_extract(snapshot, '$.input.employeeId'), 6))
      AND COALESCE(json_extract(snapshot, '$.input.position'), '') = 'Operation Head (Government Projects)'
    )` : '';

  async function get<T>(collection: string, id: string): Promise<Stored<T> | null> {
    const [row] = await run<Row>('SELECT snapshot, rev FROM records WHERE collection = ? AND id = ?', collection, id);
    return row ? { data: parse<T>(row), updateTime: String(row.rev) } : null;
  }

  /** Newest first, 50 at a time. The cursor is opaque to callers. */
  const projectRegisterFilter = (collection: string) => collection === 'portal_projects'
    ? ` AND COALESCE(workflow_state, 'active') != 'inactive'${isLocalDemo(env) ? ` AND NOT (
      COALESCE(json_extract(snapshot, '$.input.client'), '') = 'Sample client'
      AND COALESCE(json_extract(snapshot, '$.input.manager'), '') = 'Sample manager'
      AND COALESCE(substr(json_extract(snapshot, '$.title'), 1, 15), '') = 'Merchant pilot '
      AND length(json_extract(snapshot, '$.title')) = 23
      AND trim(substr(json_extract(snapshot, '$.title'), 16), '0123456789abcdef') = ''
    )` : ''}` : '';

  const employeeDemoFilter = (collection: string) => collection === 'portalEmployees' && isLocalDemo(env)
    ? " AND COALESCE(json_extract(snapshot, '$.localDemoArchived'), 0) = 0" : '';

  const offerDemoFilter = (collection: string) => collection === 'portalOffers' && isLocalDemo(env)
    ? ` AND NOT (
      COALESCE(json_extract(snapshot, '$.employee.code'), '') || ':' ||
      COALESCE(json_extract(snapshot, '$.employee.name'), '') IN (
        'DEMO-001:Amina Dar', 'MR-20260:Mirror Test', 'BULK-010:Bulk Person 10'
      )
    )` : '';

  const experienceDemoFilter = (collection: string) => collection === 'portal_experience' && isLocalDemo(env)
    ? ` AND id != '5637aa52-35ea-43d2-913c-c3ce20b289cf'
      AND NOT (
        COALESCE(json_extract(snapshot, '$.employee.code'), '') LIKE 'TEST-%'
        AND COALESCE(json_extract(snapshot, '$.employee.name'), '') = 'Sample ' || lower(substr(json_extract(snapshot, '$.employee.code'), 6))
      )` : '';

  const payslipDemoFilter = (collection: string) => collection === 'portal_payslips' && isLocalDemo(env)
    ? ` AND NOT (
      (COALESCE(json_extract(snapshot, '$.employee.code'), '') LIKE 'TEST-%'
      AND COALESCE(json_extract(snapshot, '$.employee.name'), '') = 'Sample ' || lower(substr(json_extract(snapshot, '$.employee.code'), 6)))
      OR (COALESCE(json_extract(snapshot, '$.employee.code'), '') LIKE 'BULK-%'
      AND COALESCE(json_extract(snapshot, '$.employee.name'), '') LIKE 'Bulk Person %')
    )` : '';

  const performanceDemoFilter = (collection: string) => collection === 'portal_performance' && isLocalDemo(env)
    ? ` AND NOT (
      COALESCE(json_extract(snapshot, '$.input.employeeId'), '') LIKE 'TEST-%'
      AND COALESCE(json_extract(snapshot, '$.title'), '') = 'Sample ' || lower(substr(json_extract(snapshot, '$.input.employeeId'), 6))
    )` : '';

  async function list<T>(collection: string, cursor: string | null = null, options: { state?: string; position?: string; size?: number; search?: string | null; employeeFilters?: { model: string | null; status: string | null } } = {}) {
    const size = options.size ?? PAGE;
    const [at, after] = cursor ? cursor.split('|') : [];
    const state = options.state ? ' AND workflow_state = ?' : '';
    const keyset = cursor && at !== undefined && after !== undefined ? ' AND (sort_at < ? OR (sort_at = ? AND id < ?))' : '';
    const match = searchClause(options.search, collection, options.employeeFilters !== undefined);
    const position = options.position ? " AND json_extract(snapshot, '$.input.position') = ?" : '';
    const { model, status } = options.employeeFilters ?? {};
    const employeeFilter = (model ? " AND json_extract(snapshot, '$.compensation.model') = ?" : '')
      + (status ? " AND json_extract(snapshot, '$.status') = ?" : '');
    const values: unknown[] = [collection, ...(options.state ? [options.state] : []), ...(keyset ? [at, at, after] : []), ...match.values, ...(options.position ? [options.position] : []), ...(model ? [model] : []), ...(status ? [status] : []), size + 1];
    const rows = await run<Row & { sort_at: string; id: string }>(
      `SELECT snapshot, rev, sort_at, id FROM records WHERE collection = ?${state}${keyset}${match.sql}${position}${employeeFilter}${employeeDemoFilter(collection)}${offerDemoFilter(collection)}${experienceDemoFilter(collection)}${payslipDemoFilter(collection)}${performanceDemoFilter(collection)}${agreementRegisterFilter(collection)}${projectRegisterFilter(collection)} ORDER BY sort_at DESC, id DESC LIMIT ?`, ...values);
    const page = rows.slice(0, size);
    const last = page.at(-1);
    return { items: page.map(row => parse<T>(row)), next: rows.length > size && last ? `${last.sort_at}|${last.id}` : null };
  }

  /** Full-fidelity export page: each record with its id and ordering time, which cannot be rebuilt from the record alone. */
  async function dump(collection: string, cursor: string | null = null, size = 200) {
    const [at, after] = cursor ? cursor.split('|') : [];
    const keyset = cursor && at !== undefined && after !== undefined ? ' AND (sort_at < ? OR (sort_at = ? AND id < ?))' : '';
    const rows = await run<Row & { sort_at: string; id: string }>(
      `SELECT snapshot, rev, sort_at, id FROM records WHERE collection = ?${keyset} ORDER BY sort_at DESC, id DESC LIMIT ?`,
      collection, ...(keyset ? [at, at, after] : []), size + 1);
    const page = rows.slice(0, size);
    const last = page.at(-1);
    return { items: page.map(row => ({ id: row.id, sortAt: row.sort_at, data: parse<object>(row) })), next: rows.length > size && last ? `${last.sort_at}|${last.id}` : null };
  }

  /** Row counts per collection, for the system panel. */
  async function counts() {
    return run<{ collection: string; total: number }>('SELECT collection, COUNT(*) AS total FROM records GROUP BY collection ORDER BY collection');
  }
  async function ping() { await run('SELECT 1'); }

  /** Every record in a small collection (people, projects). Capped so one request can never scan without limit. */
  async function all<T>(collection: string) {
    return (await run<Row>('SELECT snapshot, rev FROM records WHERE collection = ? ORDER BY sort_at DESC, id DESC LIMIT ?', collection, ALL_LIMIT)).map(row => parse<T>(row));
  }

  /** Employee dropdown entries without parsing every full snapshot, so large teams stay inside the free CPU limit. */
  async function employeeChoices(collection: string, details?: 'experience' | 'payslips' | 'performance' | 'attendance') {
    const rows = await run<{ id: string; name: string; code: string; projectId: string | null; model: string; title?: string; joiningDate?: string; project?: string; compensation?: string; manager?: string }>(
      `SELECT id, json_extract(snapshot,'$.name') AS name, json_extract(snapshot,'$.code') AS code, json_extract(snapshot,'$.projectId') AS projectId, json_extract(snapshot,'$.compensation.model') AS model${details === 'experience' ? ", json_extract(snapshot,'$.title') AS title, json_extract(snapshot,'$.joiningDate') AS joiningDate, json_extract(snapshot,'$.project') AS project" : details === 'payslips' ? ", json_extract(snapshot,'$.compensation') AS compensation" : (details === 'performance' || details === 'attendance') ? ", json_extract(snapshot,'$.manager') AS manager" : ''} FROM records WHERE collection = ?${employeeDemoFilter(collection)} ORDER BY name LIMIT ?`, collection, ALL_LIMIT);
    return rows.map(row => ({ id: row.id, label: `${row.name} · ${row.code}`, projectId: row.projectId ?? undefined, model: row.model, ...(details === 'experience' ? { title: row.title, joiningDate: row.joiningDate, project: row.project } : {}),
      ...((details === 'performance' || details === 'attendance') ? { manager: row.manager } : {}),
      ...(row.compensation ? { compensation: JSON.parse(row.compensation) } : {}) }));
  }

  async function query<T>(collection: string, field: Field, values: string[]) {
    if (!values.length) return [];
    const result: T[] = [];
    for (let offset = 0; offset < values.length; offset += 50) {
      const batch = values.slice(offset, offset + 50);
      const rows = await run<Row>(`SELECT snapshot, rev FROM records WHERE collection = ? AND ${column[field]} IN (${marks(batch.length)}) ORDER BY sort_at DESC, id DESC`, collection, ...batch);
      result.push(...rows.map(row => parse<T>(row)));
    }
    return result;
  }

  /** Register search by state, project and date range, done by the database instead of in memory. */
  async function find<T>(collection: string, filter: { states?: string[]; position?: string; project?: string | null; from?: string | null; to?: string | null; search?: string | null }) {
    const where = ['collection = ?'];
    const values: unknown[] = [collection];
    if (filter.states?.length) { where.push(`workflow_state IN (${marks(filter.states.length)})`); values.push(...filter.states); }
    if (filter.project) { where.push('project_scope = ?'); values.push(filter.project); }
    if (filter.from) { where.push('record_date >= ?'); values.push(filter.from); }
    if (filter.to) { where.push('record_date <= ?'); values.push(filter.to); }
    if (filter.position) { where.push("json_extract(snapshot, '$.input.position') = ?"); values.push(filter.position); }
    const match = searchClause(filter.search, collection);
    return (await run<Row>(`SELECT snapshot, rev FROM records WHERE ${where.join(' AND ')}${match.sql}${performanceDemoFilter(collection)}${agreementRegisterFilter(collection)}${projectRegisterFilter(collection)} ORDER BY sort_at DESC, id DESC LIMIT ?`, ...values, ...match.values, ALL_LIMIT)).map(row => parse<T>(row));
  }

  async function todayOperations(date: string, projectIds: string[] | null, territories: string[] | undefined, attendance: boolean, reports: boolean) {
    if (projectIds?.length === 0 || territories?.length === 0) {
      return { checkedIn: 0, openShifts: 0, people: [], activations: 0, visits: 0 };
    }
    const scope = projectIds ? ' AND project_scope IN (SELECT value FROM json_each(?))' +
      (territories ? " AND (json_extract(snapshot, '$.territory') IS NULL OR json_extract(snapshot, '$.territory') IN (SELECT value FROM json_each(?)))" : '') : '';
    const scopeValues = projectIds ? [JSON.stringify(projectIds), ...(territories ? [JSON.stringify(territories)] : [])] : [];
    const checkedIn = "record_date = ? AND json_extract(snapshot, '$.input.checkIn') IS NOT NULL AND json_extract(snapshot, '$.input.attendance') IN ('Present','Late','Half Day')";
    const open = "json_extract(snapshot, '$.attendanceClockOpen') = 1";
    const [attendanceCounts, people, reportCounts] = await Promise.all([
      attendance ? run<{ checkedIn: number; openShifts: number }>(
        `SELECT COUNT(CASE WHEN ${checkedIn} THEN 1 END) AS checkedIn, COUNT(CASE WHEN ${open} THEN 1 END) AS openShifts
         FROM records WHERE collection = 'portal_attendance' AND (record_date = ? OR ${open})${scope}`, date, date, ...scopeValues) : [],
      attendance ? run<{ name: string; time: string; date: string; project: string }>(
        `SELECT json_extract(snapshot, '$.title') AS name, json_extract(snapshot, '$.input.checkIn') AS time,
         record_date AS date, json_extract(snapshot, '$.projectTitle') AS project
         FROM records WHERE collection = 'portal_attendance' AND ${open}${scope} ORDER BY record_date DESC, time DESC, id LIMIT 4`, ...scopeValues) : [],
      reports ? run<{ activations: number; visits: number }>(
        `SELECT COALESCE(SUM(CASE WHEN json_extract(snapshot, '$.input.activity') = 'JioFiber activations' THEN json_extract(snapshot, '$.input.completed') END), 0) AS activations,
         COALESCE(SUM(CASE WHEN json_extract(snapshot, '$.input.activity') = 'GPay merchant revisits' THEN json_extract(snapshot, '$.input.completed') END), 0) AS visits
         FROM records WHERE collection = 'portal_reports' AND record_date = ?${scope}`, date, ...scopeValues) : [],
    ]);
    return { ...(attendanceCounts[0] ?? { checkedIn: 0, openShifts: 0 }), ...(reportCounts[0] ?? { activations: 0, visits: 0 }), people };
  }

  async function total(collection: string) {
    const [row] = await run<{ total: number }>('SELECT COUNT(*) AS total FROM records WHERE collection = ?', collection);
    return Number(row?.total ?? 0);
  }

  async function issuedSince(collections: string[], since: string) {
    const rows = await Promise.all(collections.map(collection =>
      run<{ total: number }>("SELECT COUNT(*) AS total FROM records WHERE collection = ? AND workflow_state = 'issued' AND sort_at >= ?", collection, since)));
    return rows.reduce((sum, [row]) => sum + Number(row?.total ?? 0), 0);
  }

  async function countByState(collection: string, states: string[]) {
    const [row] = await run<{ total: number }>(`SELECT COUNT(*) AS total FROM records WHERE collection = ? AND workflow_state IN (${marks(states.length)})`, collection, ...states);
    return Number(row?.total ?? 0);
  }

  /** The newest issued documents of the given collections, read straight from the index. */
  async function recentIssued<T>(collections: string[], limit: number) {
    const rows = await Promise.all(collections.map(collection =>
      run<Row>("SELECT snapshot, rev FROM records WHERE collection = ? AND workflow_state = 'issued' ORDER BY sort_at DESC, id DESC LIMIT ?", collection, limit)));
    return rows.flat().map(row => parse<T>(row));
  }

  async function issuedDocuments(employeeId: string) {
    const [offers, ...documents] = await Promise.all([
      query<Offer>('portalOffers', 'archiveOwner', [employeeId]),
      ...['agreements', 'payslips', 'experience'].map(module => query<ModuleRecord>('portal_' + module, 'archiveOwner', [employeeId])),
    ]);
    return {
      items: offers.sort((a, b) => (b.issuedAt ?? '').localeCompare(a.issuedAt ?? '')),
      documents: documents.flat().sort((a, b) => (b.issuedAt ?? '').localeCompare(a.issuedAt ?? '')),
    };
  }

  /**
   * Saves several records together, or none. A write without an updateTime creates a new record and fails if it exists;
   * a write with one updates only if the record is still at that revision. Either failure raises WriteConflict.
   */
  async function commit(writes: Write[], guard?: D1PreparedStatement) {
    const statements = writes.flatMap(({ collection, id, data, updateTime, remove }) => {
      if (remove) {
        // A removal only succeeds if nobody changed the record since it was read; otherwise the whole batch is rolled back.
        return [
          db.prepare('DELETE FROM records WHERE collection = ? AND id = ? AND rev = ?').bind(collection, id, Number(updateTime)),
          db.prepare("SELECT CASE WHEN changes() = 0 THEN json('write-conflict') ELSE 1 END"),
        ];
      }
      const copy = indexed(collection, data);
      const fields = [JSON.stringify(data), copy.sortAt, copy.workflowState, copy.projectScope, copy.archiveOwner, copy.employeeOwner,
        copy.attendanceOwner, copy.period, copy.previousProject, copy.recordDate];
      if (updateTime === undefined) {
        return [db.prepare(`INSERT INTO records (snapshot, sort_at, workflow_state, project_scope, archive_owner, employee_owner, attendance_owner, period, previous_project, record_date, collection, id)
          VALUES (${marks(12)})`).bind(...fields, collection, id)];
      }
      return [
        db.prepare(`UPDATE records SET snapshot = ?, sort_at = ?, workflow_state = ?, project_scope = ?, archive_owner = ?, employee_owner = ?,
          attendance_owner = ?, period = ?, previous_project = ?, record_date = ?, rev = rev + 1 WHERE collection = ? AND id = ? AND rev = ?`)
          .bind(...fields, collection, id, Number(updateTime)),
        // Nothing changed means the record moved on (or is gone): this deliberately errors so the whole batch is rolled back.
        db.prepare("SELECT CASE WHEN changes() = 0 THEN json('write-conflict') ELSE 1 END"),
      ];
    });
    try {
      await db.batch(guard ? [guard, ...statements] : statements);
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (/UNIQUE|PRIMARY KEY|malformed JSON/i.test(message)) throw new WriteConflict();
      throw new Error('Could not save the records.');
    }
  }

  return { employeeChoices, todayOperations, total, issuedSince, get, list, all, query, find, countByState, recentIssued, issuedDocuments, commit, counts, ping, dump };
}
export type Database = ReturnType<typeof database>;
