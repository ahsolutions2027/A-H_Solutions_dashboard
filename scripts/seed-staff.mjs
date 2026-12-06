// Creates (or updates) a real staff account: Firebase sign-in + staff record in the database, then emails a "choose your password" link.
//   FIREBASE_SERVICE_ACCOUNT_FILE=/path/key.json node scripts/seed-staff.mjs person@ahsolutions.in "Full Name" admin|hr|payroll
// Nobody sees or sets the password: the account starts with a random one and the person chooses theirs from the email.
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { importPKCS8, SignJWT } from 'jose';
const [email, displayName, role] = process.argv.slice(2);
if (!email || !displayName || !['admin', 'hr', 'payroll'].includes(role)) { console.error('Usage: seed-staff.mjs email "Full Name" admin|hr|payroll'); process.exit(1); }
const sa = JSON.parse(readFileSync(process.env.FIREBASE_SERVICE_ACCOUNT_FILE, 'utf8'));
const env = Object.fromEntries(readFileSync(new URL('../.env.production.local', import.meta.url), 'utf8').split('\n').filter(l => l.includes('=')).map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
const key = await importPKCS8(sa.private_key, 'RS256');
const assertion = await new SignJWT({ scope: 'https://www.googleapis.com/auth/cloud-platform' }).setProtectedHeader({ alg: 'RS256', typ: 'JWT' }).setIssuer(sa.client_email).setSubject(sa.client_email).setAudience('https://oauth2.googleapis.com/token').setIssuedAt().setExpirationTime('1h').sign(key);
const { access_token } = await (await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }) })).json();
const H = { Authorization: 'Bearer ' + access_token, 'Content-Type': 'application/json' };
const idt = 'https://identitytoolkit.googleapis.com/v1/projects/' + sa.project_id;
const { users = [] } = await (await fetch(idt + '/accounts:lookup', { method: 'POST', headers: H, body: JSON.stringify({ email: [email] }) })).json();
let uid = users[0]?.localId, created = false;
if (!uid) {
  const r = await fetch(idt + '/accounts', { method: 'POST', headers: H, body: JSON.stringify({ email, displayName, password: randomBytes(24).toString('base64url'), emailVerified: false }) });
  const d = await r.json(); if (!r.ok) throw new Error('Could not create the sign-in: ' + JSON.stringify(d).slice(0, 200));
  uid = d.localId; created = true;
}
const q = value => "'" + String(value).replaceAll("'", "''") + "'";
const record = { uid, displayName, role, projectIds: [], active: true };
const now = new Date().toISOString();
// Create-or-update the staff record in the live D1 database (the rev bump keeps concurrent edits safe).
execFileSync('node_modules/.bin/wrangler', ['d1', 'execute', 'ah-dashboard', '--remote', '--command',
  `INSERT INTO records (collection, id, snapshot, sort_at, rev) VALUES ('portalStaff', ${q(uid)}, ${q(JSON.stringify(record))}, ${q(now)}, 1)
   ON CONFLICT(collection, id) DO UPDATE SET snapshot = excluded.snapshot, rev = rev + 1;`], { stdio: 'ignore' });
const m = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=' + env.VITE_FIREBASE_API_KEY, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ requestType: 'PASSWORD_RESET', email }) });
console.log(`${created ? 'Created' : 'Updated'} ${role}: ${email} · password link ${m.ok ? 'emailed' : 'NOT sent (use "Set or reset your password" on the sign-in page)'}`);
