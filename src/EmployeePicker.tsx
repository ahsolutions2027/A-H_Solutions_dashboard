import { Search } from 'lucide-react';
import { useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import type { Employee } from '../shared/domain';
import { useSearch } from './useSearch';

/** Pick an active employee by typing part of a name or code; the whole directory is searched, not just the first page. */
export function EmployeePicker({ user, name }: { user: User; name: string }) {
  const [text, setText] = useState('');
  const known = useRef(new Map<string, string>());
  const label = (employee: Employee) => `${employee.name} · ${employee.code}`;
  // Once a full "Name · CODE" is picked there is nothing left to search for.
  const found = useSearch<Employee>(user, '/employees', known.current.has(text) ? '' : text);
  const choices = (found?.items ?? []).filter(employee => employee.status === 'Active');
  for (const employee of choices) known.current.set(label(employee), employee.id);
  const chosen = known.current.get(text);
  return <>
    <input type="hidden" name={name} value={chosen ?? ''}/>
    <span className="search search-picker"><Search aria-hidden="true"/><input list="offer-employees" value={text} autoComplete="off" required aria-label="Employee" placeholder="Type a name or Employee ID"
      onChange={event => { setText(event.target.value); event.currentTarget.setCustomValidity(known.current.has(event.target.value) ? '' : 'Choose an employee from the list.'); }}/></span>
    <datalist id="offer-employees">{choices.map(employee => <option key={employee.id} value={label(employee)}/>)}</datalist>
  </>;
}
