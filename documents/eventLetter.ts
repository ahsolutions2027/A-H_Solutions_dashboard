import { formatLongDate } from './agreementFormat';

export const eventLetterDefaults = {
  recipient: 'The Divisional Commissioner, Kashmir (Srinagar)',
  office: 'Office of the Divisional Commissioner, Srinagar, Jammu & Kashmir',
  name: '', date: '2026-12-10', reference: 'AHS/EVT/2026/01',
  event: 'Kashmir Business & Enterprise Expo 2026',
  start: '2026-12-24', end: '2026-12-25', venue: 'Srinagar, Jammu & Kashmir', note: '',
};

export type EventLetter = typeof eventLetterDefaults & { subject?: string; body?: string };
export const letterDate = (date: string) => date ? formatLongDate(date) : '—';

export function eventDuration(letter: EventLetter) {
  const days = (Date.parse(letter.end) - Date.parse(letter.start)) / 86_400_000 + 1;
  return days >= 1 ? days : 0;
}

export function eventLetterContent(letter: EventLetter) {
  const days = eventDuration(letter);
  const duration = days ? days + (days === 1 ? ' day' : ' days') : '—';
  return {
    recipient: [letter.name.trim(), letter.recipient, letter.office].filter(Boolean),
    subject: letter.subject ?? 'Request for permission and administrative support for a business and local enterprise promotion event',
    paragraphs: letter.body !== undefined ? letter.body.split(/\n\s*\n/).map(text => text.trim()).filter(Boolean) : [
      `On behalf of A&H Solutions, Srinagar, we request permission and administrative support to organise “${letter.event}” at ${letter.venue} from ${letterDate(letter.start)} to ${letterDate(letter.end)} (${duration}).`,
      'The event will bring together local Kashmiri businesses, entrepreneurs, startups and MSMEs with sponsors from Kashmir and other regions. Through business exhibitions and networking, it will showcase local enterprises, help participants form commercial partnerships and support regional trade.',
      'A&H Solutions will coordinate the event and follow the municipal, traffic, public safety, sanitation and administrative directions issued by the relevant authorities.',
      letter.note.trim(),
      'We request your consideration and would appreciate guidance on the permissions and arrangements required to conduct the event.',
    ].filter(Boolean),
  };
}
