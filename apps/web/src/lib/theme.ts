import { useSyncExternalStore } from "react";
const key = "orbital-theme";
const listeners = new Set<() => void>();
function storedTheme() {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
let dark =
  storedTheme() === "dark" ||
  (storedTheme() !== "light" &&
    matchMedia("(prefers-color-scheme: dark)").matches);
function apply() {
  document.documentElement.classList.toggle("dark", dark);
}
apply();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
function setDark(value: boolean) {
  dark = value;
  try {
    localStorage.setItem(key, value ? "dark" : "light");
  } catch {
    /* Theme remains available without storage. */
  }
  apply();
  listeners.forEach((listener) => listener());
}
window.addEventListener("storage", (event) => {
  if (event.key === key) {
    dark =
      storedTheme() === "dark" ||
      (storedTheme() !== "light" &&
        matchMedia("(prefers-color-scheme: dark)").matches);
    apply();
    listeners.forEach((listener) => listener());
  }
});
export function useTheme(): [boolean, (value: boolean) => void] {
  return [useSyncExternalStore(subscribe, () => dark), setDark];
}
