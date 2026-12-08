import { createContext } from "react";
import type { ControlStatus, GuiCommand, Snapshot } from "./types";
import type { DriveId } from "./keymap";
import type { Action } from "./actions";
import type { Theme } from "./theme";

export const SnapshotCtx = createContext<Snapshot | null>(null);

export interface Control {
  send: (c: GuiCommand) => void;
  runSim: (line: string) => Promise<void>;
  log: string[];
}
export const ControlCtx = createContext<Control>({ send: () => {}, runSim: async () => {}, log: [] });

export interface AppCtx {
  actions: Action[];
  keyFor: (id: string) => string;
  /** Returns an error message, or null on success. */
  rebind: (id: string, combo: string) => string | null;
  reset: (id: string) => void;
  driveKeyFor: (id: DriveId) => string;
  rebindDrive: (id: DriveId, key: string, combo: string) => string | null;
  resetDrive: (id: DriveId) => void;
  theme: Theme;
  setTheme: (t: Theme) => void;
}
export const AppContext = createContext<AppCtx>(null as unknown as AppCtx);

/** Recent readings (about 2 minutes, 2 per second) for the trend graphs. */
export const HistoryCtx = createContext<Record<string, number[]>>({});

export const ControlStatusCtx = createContext<ControlStatus | null>(null);
