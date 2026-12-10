import { execFileSync } from 'node:child_process';

const projects = [
  ['jiofiber', 'PRJ-05', 'JioFiber', 'Basani Brothers Aseesh', 'WFH Pan India', 'Tahoor Bhat', '2026-12-05T10:05:00Z',
    'Jio AirFiber – Outbound Telecalling & Customer Reactivation Project. Jio AirFiber outbound telecalling operations, including customer outreach, lead generation, inactive customer reactivation, service promotion, and customer engagement. The project involves recruiting, training, and managing telecalling executives to contact existing customers, promote service reactivation, and drive customer conversions as per project requirements.'],
  ['sbi', 'PRJ-05', 'State Bank Of India', 'Vayuputra Pvt Ltd', 'Pan India', 'Tahoor Bhat', '2026-12-05T10:04:00Z',
    'SBI Credit Card – Sales & Customer Acquisition Project. A&H Solutions undertakes SBI Credit Card project operations, including recruitment, field sales, customer acquisition, lead generation, documentation assistance, and customer onboarding. The project involves hiring and managing sales executives to promote credit card products, generate eligible customer leads, and support the application process as per project requirements.'],
  ['eci', 'PRJ-04', 'Election Commission Of India', 'Kushal Bharti Consultancy', 'Pan India', 'Aman Rastogi', '2026-12-05T10:03:00Z',
    'Election Commission – Field Survey & Data Collection Project. A&H Solutions undertakes field survey operations, door-to-door data collection, voter-related research, ground-level reporting, and recruitment of field survey executives. The project involves hiring, training, and managing field teams to conduct surveys, collect accurate information, and submit reports as per project requirements.'],
  ['multi-product', 'PRJ-04', 'Multi Product', 'Work Media', 'Remote / Pan India', 'Mayank', '2026-11-22T10:02:00Z',
    'Multi-product financial and banking operations covering Bajaj credit cards, banking services, Airtel Payments Bank, Jio Payments Bank, and demat accounts across J&K and Pan-India, with daily tracking and reporting.'],
  ['amazon-pay', 'PRJ-03', 'Amazon Pay', 'Vayuputra Pvt', 'Remote / Pan India', 'Gurpreet Singh', '2026-11-22T10:01:00Z',
    'Merchant QR code onboarding, activation, and verification across J&K and Pan-India by field teams, with daily date-wise tracking and performance reporting.'],
];

const quote = value => "'" + value.replaceAll("'", "''") + "'";
const inserts = projects.map(([slug, code, title, client, territory, manager, createdAt, notes]) => {
  const id = 'reference-project-' + slug;
  const input = { code, title, client, territory, manager, stage: 'Active', notes };
  const record = { id, projectId: id, module: 'projects', title, state: 'active', createdAt, updatedAt: createdAt, createdBy: 'local-project-seed', input };
  return `INSERT OR IGNORE INTO records (collection, id, snapshot, sort_at, rev, workflow_state, project_scope)
    VALUES ('portal_projects', ${quote(id)}, ${quote(JSON.stringify(record))}, ${quote(createdAt)}, 1, 'active', ${quote(id)});`;
}).join('\n');

// Archive the old workflow fixtures so their linked records can still resolve the project.
const archive = `UPDATE records
  SET snapshot = json_set(snapshot, '$.state', 'inactive', '$.updatedAt', ${quote(new Date().toISOString())}),
      workflow_state = 'inactive', rev = rev + 1
  WHERE collection = 'portal_projects'
    AND COALESCE(workflow_state, 'active') != 'inactive'
    AND (
      (json_extract(snapshot, '$.input.client') = 'Sample client'
    AND json_extract(snapshot, '$.input.manager') = 'Sample manager'
    AND substr(json_extract(snapshot, '$.title'), 1, 15) = 'Merchant pilot '
    AND length(json_extract(snapshot, '$.title')) = 23
    AND trim(substr(json_extract(snapshot, '$.title'), 16), '0123456789abcdef') = '')
      OR (json_extract(snapshot, '$.title') IN ('Bulk Project', 'Second Project')
        AND json_extract(snapshot, '$.input.client') = 'C'
        AND json_extract(snapshot, '$.input.manager') = 'M'
        AND json_extract(snapshot, '$.input.startsOn') = '2026-11-01'
        AND json_extract(snapshot, '$.input.endsOn') = '2027-05-01')
    );`;
const sql = inserts + '\n' + archive;

execFileSync('node_modules/.bin/wrangler', ['d1', 'execute', 'ah-dashboard-local', '--local', '--env', 'local', '--command', sql], { stdio: 'inherit' });
