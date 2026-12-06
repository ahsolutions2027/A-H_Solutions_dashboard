import { useId, useState, type KeyboardEvent } from 'react';
import { roles, type Role } from '../shared/domain';
import { roleNames } from '../shared/staffAccess';

const details: Record<Role, { label: string; summary: string }> = {
  admin: { label: 'Admin', summary: 'Manage staff access, review operations, and approve and issue official documents.' },
  hr: { label: 'HR', summary: 'Manage employee records and prepare HR documents for approval.' },
  payroll: { label: 'Payroll', summary: 'Prepare payslips and work with payroll records when the module is available.' },
  field: { label: 'Field', summary: 'View assigned projects and submit field reports when those modules are available.' },
};

export function LoginRoles() {
  const id = useId();
  const [selected, setSelected] = useState<Role>('admin');

  function navigate(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next: number;
    switch (event.key) {
      case 'ArrowLeft': next = (index + roles.length - 1) % roles.length; break;
      case 'ArrowRight': next = (index + 1) % roles.length; break;
      case 'Home': next = 0; break;
      case 'End': next = roles.length - 1; break;
      default: return;
    }
    event.preventDefault();
    setSelected(roles[next]!);
    document.getElementById(`${id}-tab-${roles[next]}`)?.focus();
  }

  return <div className="login-roles">
    <div className="login-role-tabs" role="tablist" aria-label="Staff roles">
      {roles.map((role, index) => <button type="button" role="tab" key={role} id={`${id}-tab-${role}`}
        aria-label={roleNames[role]} aria-selected={selected === role} aria-controls={`${id}-panel-${role}`}
        tabIndex={selected === role ? 0 : -1} onClick={() => setSelected(role)} onKeyDown={event => navigate(event, index)}>
        {details[role].label}
      </button>)}
    </div>
    {roles.map(role => <p role="tabpanel" key={role} id={`${id}-panel-${role}`} aria-labelledby={`${id}-tab-${role}`}
      hidden={selected !== role} tabIndex={selected === role ? 0 : -1}>{details[role].summary}</p>)}
    <p className="login-role-note">Your account determines your access.</p>
  </div>;
}
