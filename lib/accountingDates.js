// Cashbook dates follow the business day in India, regardless of server timezone.
const dateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
});

export function businessDate(value = new Date()) {
  const parts = dateFormatter.formatToParts(new Date(value));
  const part = (type) => parts.find((item) => item.type === type)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function businessDayStart(day) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day || '')) return null;
  const date = new Date(`${day}T00:00:00+05:30`);
  if (Number.isNaN(date.getTime()) || businessDate(date) !== day) return null;
  return date;
}

export function shiftBusinessDate(day, days) {
  const start = businessDayStart(day);
  return start ? businessDate(new Date(start.getTime() + days * 86400000)) : '';
}
