import { useSyncExternalStore } from "react";

export type MapView = "follow" | "top" | "overview";
export const MAP_VIEWS: { id: MapView; label: string }[] = [
  { id: "follow", label: "Follow robot" },
  { id: "top", label: "Top-down" },
  { id: "overview", label: "Whole tunnel" },
];

let view: MapView = "follow";
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

export function setView(v: MapView) {
  view = v;
  listeners.forEach((l) => l());
}
export function cycleView() {
  const i = MAP_VIEWS.findIndex((m) => m.id === view);
  setView(MAP_VIEWS[(i + 1) % MAP_VIEWS.length].id);
}
export const useMapView = () => useSyncExternalStore(subscribe, () => view);
