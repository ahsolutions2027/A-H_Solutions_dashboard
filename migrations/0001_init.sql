-- One table holds every record (employees, offers, payslips, projects, staff, audit...), each as a validated JSON snapshot.
-- The extra columns are copies of the few fields the app searches by, so every screen reads only the rows it shows.
CREATE TABLE records (
  collection       TEXT    NOT NULL,           -- e.g. portalEmployees, portal_payslips
  id               TEXT    NOT NULL,
  snapshot         TEXT    NOT NULL,           -- the record as JSON
  rev              INTEGER NOT NULL DEFAULT 1, -- bumped on every change: stops two people overwriting each other
  sort_at          TEXT    NOT NULL,           -- newest-first ordering
  workflow_state   TEXT,                       -- draft / review / approved / issued ...
  project_scope    TEXT,                       -- project a record belongs to (field staff only see their own)
  archive_owner    TEXT,                       -- employee an issued document belongs to
  employee_owner   TEXT,                       -- employee a history entry belongs to
  attendance_owner TEXT,
  period           TEXT,                       -- payroll month, e.g. 2026-12
  previous_project TEXT,                       -- project an employee was transferred away from
  record_date      TEXT,                       -- the date a register entry is for
  PRIMARY KEY (collection, id)
) WITHOUT ROWID;

CREATE INDEX records_newest       ON records (collection, sort_at DESC, id DESC);
CREATE INDEX records_state        ON records (collection, workflow_state, sort_at DESC);
CREATE INDEX records_project      ON records (collection, project_scope);
CREATE INDEX records_archive      ON records (collection, archive_owner);
CREATE INDEX records_employee     ON records (collection, employee_owner);
CREATE INDEX records_attendance   ON records (collection, attendance_owner);
CREATE INDEX records_period       ON records (collection, period);
CREATE INDEX records_previous     ON records (collection, previous_project);
CREATE INDEX records_date         ON records (collection, record_date);
