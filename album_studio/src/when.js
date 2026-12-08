const sameDay = (a, b) => a.toDateString() === b.toDateString();

// a time today, a date otherwise
export function when(at, now = new Date()) {
  const date = new Date(at);

  if (sameDay(date, now)) {
    return date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  }

  return date.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: date.getFullYear() === now.getFullYear() ? undefined : 'numeric',
  });
}
