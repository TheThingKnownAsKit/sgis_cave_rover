import type { DockviewApi } from "dockview";
import { PANELS } from "./panels";

const KEY = "cave.layout.v4"; // bump when panels change so stale layouts are ignored
export type Preset = "drive" | "inspect";

type Dir = "left" | "right" | "above" | "below" | "within";

function add(api: DockviewApi, id: string, ref?: string, direction?: Dir) {
  const def = PANELS.find((p) => p.id === id)!;
  return api.addPanel({
    id,
    component: id,
    title: def.title,
    position: ref && direction ? { referencePanel: ref, direction } : undefined,
  });
}

function size(api: DockviewApi, id: string, dims: { width?: number; height?: number }) {
  try {
    api.getPanel(id)?.api.setSize(dims);
  } catch {
    /* sizing is cosmetic */
  }
}

export function applyPreset(api: DockviewApi, name: Preset) {
  api.clear();
  if (name === "drive") {
    add(api, "cameras");
    add(api, "map", "cameras", "right");
    add(api, "health", "map", "right");
    add(api, "vitals", "health", "below");
    add(api, "console", "cameras", "below");
    add(api, "control", "console", "right");
    size(api, "health", { width: 340 });
    size(api, "console", { height: 190 });
  } else {
    add(api, "health");
    add(api, "trends", "health", "right");
    add(api, "battery", "health", "below");
    add(api, "tether", "battery", "right");
    add(api, "link", "tether", "right");
    add(api, "robot", "link", "right");
    add(api, "console", "trends", "within");
    add(api, "control", "trends", "within");
    add(api, "settings", "trends", "within");
    api.getPanel("trends")?.api.setActive();
  }
}

/** Bring a panel to the front, re-opening it if it was closed. */
export function focusPanel(api: DockviewApi, id: string) {
  const p = api.getPanel(id) ?? add(api, id);
  p.api.setActive();
}

export function saveLayout(api: DockviewApi) {
  try {
    localStorage.setItem(KEY, JSON.stringify(api.toJSON()));
  } catch {
    /* ignore */
  }
}

export function restoreOrPreset(api: DockviewApi) {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      api.fromJSON(JSON.parse(raw));
      return;
    }
  } catch {
    /* fall through to the preset */
  }
  applyPreset(api, "drive");
}
