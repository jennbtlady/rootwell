/** "Saturday, May 15, 2027, 9:00 AM to 12:00 PM" in the event's own time zone. */
export function eventWhen(startsAt: string, endsAt: string | null, timeZone: string): string {
  const start = new Date(startsAt);
  const day = start.toLocaleDateString("en-US", { timeZone, weekday: "long", month: "long", day: "numeric", year: "numeric" });
  const time = (d: Date) => d.toLocaleTimeString("en-US", { timeZone, hour: "numeric", minute: "2-digit" });
  if (!endsAt) return `${day}, ${time(start)}`;
  const end = new Date(endsAt);
  const sameDay = end.toLocaleDateString("en-US", { timeZone }) === start.toLocaleDateString("en-US", { timeZone });
  return sameDay ? `${day}, ${time(start)} to ${time(end)}` : `${day}, ${time(start)}, to ${end.toLocaleDateString("en-US", { timeZone, month: "long", day: "numeric" })}, ${time(end)}`;
}
