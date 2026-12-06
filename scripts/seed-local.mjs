// Local demo data: sign-in accounts in the Auth emulator and matching staff + a sample employee in the local D1 database.
//   firebase emulators:start --only auth --project demo-ah-portal      (in one terminal)
//   npm run db:migrate:local && node scripts/seed-local.mjs
import { execFileSync } from 'node:child_process';
import { writeFileSync, rmSync } from 'node:fs';

const auth = 'http://127.0.0.1:9191/identitytoolkit.googleapis.com/v1';
const password = 'LocalPreview26!';
const accounts = [
  ['admin@example.test', 'Portal Admin', 'admin'],
  ['hr@example.test', 'HR Reviewer', 'hr'],
  ['payroll@example.test', 'Payroll Staff', 'payroll'],
  ['field@example.test', 'Field Staff', 'field'],
];
const post = (url, data) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
const q = value => "'" + String(value).replaceAll("'", "''") + "'";
const insert = (collection, id, data, extra = {}) => {
  const now = new Date().toISOString();
  return `INSERT OR REPLACE INTO records (collection, id, snapshot, sort_at, rev${Object.keys(extra).map(key => ', ' + key).join('')}) VALUES (${q(collection)}, ${q(id)}, ${q(JSON.stringify(data))}, ${q(now)}, 1${Object.values(extra).map(value => ', ' + q(value)).join('')});`;
};

const sql = [];
for (const [email, displayName, role] of accounts) {
  let response = await post(`${auth}/accounts:signUp?key=local-emulator`, { email, password, returnSecureToken: true });
  if (response.status === 400) response = await post(`${auth}/accounts:signInWithPassword?key=local-emulator`, { email, password, returnSecureToken: true });
  if (!response.ok) throw new Error(`Could not seed local auth (${response.status}). Is the Auth emulator running?`);
  const { localId } = await response.json();
  sql.push(insert('portalStaff', localId, { uid: localId, displayName, role, projectIds: [], active: true }));
}
sql.push(insert('portalEmployees', 'DEMO-001', {
  id: 'DEMO-001', code: 'DEMO-001', name: 'Amina Dar', title: 'Operations Associate',
  department: 'Merchant Operations', location: 'Srinagar', manager: 'Demo Manager',
  project: 'Merchant onboarding pilot', joiningDate: '2026-12-10', status: 'Active',
  compensation: { model: 'fixed', base: 2400000, housing: 600000, allowances: 100000 },
}));
const file = new URL('../.wrangler/seed-local.sql', import.meta.url).pathname;
writeFileSync(file, sql.join('\n'));
try {
  execFileSync('node_modules/.bin/wrangler', ['d1', 'execute', 'ah-dashboard-local', '--local', '--env', 'local', '--file', file], { stdio: 'inherit' });
} finally { rmSync(file, { force: true }); }
console.info('Local accounts and sample employee are ready.');
