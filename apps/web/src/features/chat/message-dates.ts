export function messageDay(value: string): string {
  const date = new Date(value);
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}
export function messageDayLabel(value: string, now = new Date()): string {
  if (messageDay(value) === messageDay(now.toISOString())) return "Today";
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (messageDay(value) === messageDay(yesterday.toISOString()))
    return "Yesterday";
  return new Date(value).toLocaleDateString(undefined, {
    month: "long",
    day: "numeric",
    ...(new Date(value).getFullYear() !== now.getFullYear()
      ? { year: "numeric" }
      : {}),
  });
}

export function startsMessageDay(current: string, previous?: string): boolean {
  return !previous || messageDay(current) !== messageDay(previous);
}
