import type { DockviewApi } from "dockview";
import { toggleExplain } from "./explain";
import { cycleView } from "./mapview";
import type { GuiCommand } from "./types";
import { applyPreset, focusPanel } from "./layout";
import { PANELS } from "./panels";

export interface Action {
  id: string;
  label: string;
  group: string;
  defaultKey?: string;
  run: () => void;
}

interface Deps {
  api: DockviewApi | null;
  send: (c: GuiCommand) => void;
  runSim: (line: string) => Promise<void>;
  togglePalette: () => void;
  toggleTheme: () => void;
  controlCmd: (c: "toggle_mode" | "tier_up" | "tier_down") => void;
}

/** Every operator-facing command lives here: keyboard shortcuts and the palette share this list. */
export function buildActions(d: Deps): Action[] {
  return [
    { id: "estop", label: "Emergency stop", group: "Safety", defaultKey: "Escape", run: () => d.send({ kind: "EStop" }) },
    { id: "estop.release", label: "Release emergency stop", group: "Safety", run: () => d.send({ kind: "ClearEStop" }) },
    { id: "palette", label: "Open command palette", group: "General", defaultKey: "Ctrl+K", run: d.togglePalette },
    { id: "theme", label: "Switch night (red light) mode", group: "General", defaultKey: "Ctrl+Shift+N", run: d.toggleTheme },
    { id: "explain", label: "Explain mode (what each panel does on the real robot)", group: "General", defaultKey: "F1", run: toggleExplain },
    { id: "map.view", label: "Map: change view (follow / top-down / overview)", group: "Map", defaultKey: "M", run: cycleView },
    { id: "control.mode", label: "Switch keyboard / controller", group: "Driving", defaultKey: "Ctrl+G", run: () => d.controlCmd("toggle_mode") },
    { id: "control.faster", label: "Speed up", group: "Driving", defaultKey: "E", run: () => d.controlCmd("tier_up") },
    { id: "control.slower", label: "Slow down", group: "Driving", defaultKey: "Q", run: () => d.controlCmd("tier_down") },
    { id: "preset.drive", label: "Layout: Drive", group: "Layout", defaultKey: "Ctrl+1", run: () => d.api && applyPreset(d.api, "drive") },
    { id: "preset.inspect", label: "Layout: Inspect", group: "Layout", defaultKey: "Ctrl+2", run: () => d.api && applyPreset(d.api, "inspect") },
    ...PANELS.map((p, i) => ({
      id: `focus.${p.id}`,
      label: `Go to ${p.title}`,
      group: "Panels",
      defaultKey: p.id === "settings" ? "Ctrl+," : i < 9 ? `Alt+${i + 1}` : i === 9 ? "Alt+0" : undefined,
      run: () => d.api && focusPanel(d.api, p.id),
    })),
    { id: "sim.link-loss", label: "Simulate: drop the tether link", group: "Simulator", run: () => void d.runSim("link-loss") },
    { id: "sim.link-restore", label: "Simulate: restore the tether link", group: "Simulator", run: () => void d.runSim("link-restore") },
    { id: "sim.motor-fault", label: "Simulate: motor fault", group: "Simulator", run: () => void d.runSim("motor-fault") },
    { id: "sim.motor-clear", label: "Simulate: clear motor fault", group: "Simulator", run: () => void d.runSim("motor-clear") },
    { id: "sim.gui-freeze", label: "Simulate: console stops sending commands", group: "Simulator", run: () => void d.runSim("gui-freeze") },
    { id: "sim.gui-resume", label: "Simulate: console commands resume", group: "Simulator", run: () => void d.runSim("gui-resume") },
    { id: "sim.battery", label: "Simulate: battery at 15%", group: "Simulator", run: () => void d.runSim("battery 15") },
    { id: "sim.tether", label: "Simulate: tether almost out (140 m)", group: "Simulator", run: () => void d.runSim("tether 140") },
  ];
}
