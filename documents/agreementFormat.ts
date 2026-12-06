export const formatINR = (amount: number) => 'INR ' + new Intl.NumberFormat('en-IN', {
  maximumFractionDigits: 2,
}).format(amount);
export const formatLongDate = (date: string) => new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'long', timeZone: 'UTC',
}).format(new Date(date + 'T00:00:00Z'));
