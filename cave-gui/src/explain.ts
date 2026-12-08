import { useSyncExternalStore } from "react";

let on = false;
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

export const toggleExplain = () => {
  on = !on;
  listeners.forEach((l) => l());
};
export const useExplain = () => useSyncExternalStore(subscribe, () => on);
