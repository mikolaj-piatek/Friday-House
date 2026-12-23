const dateTime = new Intl.DateTimeFormat('pl-PL', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Warsaw' });

export function formatDateTime(iso: string | null): string {
  return iso ? dateTime.format(new Date(iso)) : 'nigdy';
}
