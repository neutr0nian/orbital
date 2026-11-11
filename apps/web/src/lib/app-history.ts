export type AppHistory = { max: number; keys: Record<number, string> };
export function restoreAppHistory(
  saved: unknown,
  index: number,
  key: string,
): AppHistory {
  const value = saved as Partial<AppHistory> | null;
  return value &&
    Number.isSafeInteger(value.max) &&
    value.max! >= index &&
    value.keys?.[index] === key
    ? { max: value.max!, keys: { ...value.keys } }
    : { max: index, keys: { [index]: key } };
}
export function updateAppHistory(
  previous: AppHistory,
  index: number,
  key: string,
  action: string,
): AppHistory {
  const max = action === "PUSH" ? index : Math.max(previous.max, index);
  const keys = Object.fromEntries(
    Object.entries(previous.keys).filter(([entry]) => Number(entry) <= max),
  );
  keys[index] = key;
  return { max, keys };
}
