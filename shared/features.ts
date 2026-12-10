/** The sections an administrator can hold back as "Coming soon". Administrators always see all of them. */
export const holdableSections = [
  ['employees', 'Employees', 'Employee directory, profiles and history'],
  ['projects', 'Projects', 'Client projects and assignments'],
  ['government', 'Government projects', 'Public programmes and milestones'],
  ['offers', 'Offer letters', 'Drafting, approving and issuing offer letters'],
  ['agreements', 'Agreements', 'Employment and executive agreements'],
  ['payslips', 'Payslips', 'Monthly pay calculation and payroll lock'],
  ['experience', 'Experience letters', 'Experience and relieving certificates'],
  ['letterhead', 'Official Letterhead', 'Event permission letters and A4 PDF export'],
  ['credentials', 'TL / ASM Credentials', 'Accounts for team leaders and area managers'],
  ['attendance', 'Daily attendance', 'Attendance records and corrections'],
  ['performance', 'Performance tracking', 'Targets and achievement by month'],
  ['reports', 'Jio Fiber & GPay Reports', 'JioFiber activations and GPay revisits'],
] as const;
export type HoldableSection = (typeof holdableSections)[number][0];
export const holdableKeys = holdableSections.map(([key]) => key) as HoldableSection[];
