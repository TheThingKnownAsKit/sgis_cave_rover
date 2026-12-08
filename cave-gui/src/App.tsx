import { useCallback, useContext, useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { DockviewReact, type DockviewApi, type DockviewReadyEvent } from "dockview";
import { AppContext, ControlCtx, ControlStatusCtx, SnapshotCtx, type AppCtx } from "./contexts";
import { buildActions } from "./actions";
import { useKeyboardDriving } from "./driving";
import { toggleExplain, useExplain } from "./explain";
import { evaluate, useRules } from "./health";
import {
  capture,
  comboFromEvent,
  DRIVE_KEYS,
  loadDriveOverrides,
  loadOverrides,
  saveDriveOverrides,
  saveOverrides,
  type DriveId,
  type Overrides,
} from "./keymap";
import { restoreOrPreset, saveLayout } from "./layout";
import { COMPONENTS } from "./panels";
import { Palette } from "./Palette";
import { BORDER, ICON, STATES, TEXT } from "./status";
import { useTheme } from "./theme";
import { Button } from "./ui/button";
import { cn } from "./lib/cn";

function Banner() {
  const s = useContext(SnapshotCtx);
  const c = useContext(ControlStatusCtx);
  const app = useContext(AppContext);
  const { send } = useContext(ControlCtx);
  const rules = useRules();
  if (!s) return <header className="bg-panel p-4 text-dim">Connecting to the simulator…</header>;
  const st = STATES[s.state];
  const h = evaluate(s, rules);
  const kb = c?.mode !== "Gamepad";
  return (
    <header className={cn("flex items-center gap-6 border-l-8 bg-panel px-5 py-3", BORDER[st.tone])}>
      <span className={cn("text-3xl", TEXT[st.tone])} aria-hidden>{st.icon}</span>
      <div className="flex-1">
        <h1 className="text-2xl font-semibold">{st.label}</h1>
        <p className="text-dim">{st.hint}</p>
      </div>
      {c && (
        <p className="text-right leading-tight">
          <span className="text-sm text-dim">{kb ? "Keyboard" : "Controller"} · {c.tier} speed</span>
          <span className={cn("block text-lg font-semibold", c.deadman ? TEXT.ok : "text-dim")}>
            <span aria-hidden>{c.deadman ? "●" : "○"}</span> {c.deadman ? "Driving enabled" : `Hold ${kb ? app.driveKeyFor("deadman") : "LB"} to drive`}
          </span>
        </p>
      )}
      <p className="text-right leading-tight">
        <span className="text-sm text-dim">Robot health</span>
        <span className={cn("block text-lg font-semibold", TEXT[h.tone])}><span aria-hidden>{ICON[h.tone]}</span> {h.score} · {h.label}</span>
      </p>
      <Button variant={s.estop ? "outline" : "primary"} onClick={() => send({ kind: s.estop ? "ClearEStop" : "EStop" })}>
        {s.estop ? "Release emergency stop" : "Emergency stop"}
      </Button>
    </header>
  );
}

export default function App() {
  const { send, runSim } = useContext(ControlCtx);
  const { theme, setTheme } = useTheme();
  const explainOn = useExplain();
  const [api, setApi] = useState<DockviewApi | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [overrides, setOverrides] = useState<Overrides>(loadOverrides);
  const [driveOverrides, setDriveOverrides] = useState<Overrides>(loadDriveOverrides);

  const togglePalette = useCallback(() => setPaletteOpen((o) => !o), []);
  const toggleTheme = useCallback(() => setTheme(theme === "dark" ? "red" : "dark"), [theme, setTheme]);
  const controlCmd = useCallback((c: string) => {
    invoke(c).catch(() => {});
  }, []);

  const actions = useMemo(
    () => buildActions({ api, send, runSim, togglePalette, toggleTheme, controlCmd }),
    [api, send, runSim, togglePalette, toggleTheme, controlCmd],
  );

  const keyFor = useCallback(
    (id: string) => overrides[id] ?? actions.find((a) => a.id === id)?.defaultKey ?? "",
    [overrides, actions],
  );

  const driveKeyFor = useCallback(
    (id: DriveId) => driveOverrides[id] ?? DRIVE_KEYS.find((d) => d.id === id)!.defaultKey,
    [driveOverrides],
  );

  useKeyboardDriving(driveKeyFor);

  const rebind = useCallback(
    (id: string, combo: string) => {
      const clash = actions.find((a) => a.id !== id && keyFor(a.id) === combo);
      if (clash) return `${combo} is already used by "${clash.label}".`;
      const driveClash = DRIVE_KEYS.find((d) => driveKeyFor(d.id) === combo);
      if (driveClash) return `${combo} is already a driving key ("${driveClash.label}").`;
      const next = { ...overrides, [id]: combo };
      setOverrides(next);
      saveOverrides(next);
      return null;
    },
    [actions, keyFor, driveKeyFor, overrides],
  );

  const reset = useCallback(
    (id: string) => {
      const next = { ...overrides };
      delete next[id];
      setOverrides(next);
      saveOverrides(next);
    },
    [overrides],
  );

  const rebindDrive = useCallback(
    (id: DriveId, key: string, combo: string) => {
      if (combo !== key) return "Driving keys can't use Ctrl, Alt or Shift.";
      const clashDrive = DRIVE_KEYS.find((d) => d.id !== id && driveKeyFor(d.id) === key);
      if (clashDrive) return `${key} is already used for "${clashDrive.label}".`;
      const clashAction = actions.find((a) => keyFor(a.id) === key);
      if (clashAction) return `${key} is already used by "${clashAction.label}".`;
      const next = { ...driveOverrides, [id]: key };
      setDriveOverrides(next);
      saveDriveOverrides(next);
      return null;
    },
    [actions, keyFor, driveKeyFor, driveOverrides],
  );

  const resetDrive = useCallback(
    (id: DriveId) => {
      const next = { ...driveOverrides };
      delete next[id];
      setDriveOverrides(next);
      saveDriveOverrides(next);
    },
    [driveOverrides],
  );

  // Global shortcuts. Emergency stop always works, even while typing.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (capture.active) return;
      const combo = comboFromEvent(e);
      if (!combo) return;
      const action = actions.find((a) => keyFor(a.id) === combo);
      if (!action) return;
      const t = e.target;
      const typing = t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement;
      const hasModifier = e.ctrlKey || e.altKey || e.metaKey;
      if (typing && !hasModifier && action.id !== "estop") return;
      e.preventDefault();
      action.run();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [actions, keyFor]);

  const onReady = (e: DockviewReadyEvent) => {
    setApi(e.api);
    restoreOrPreset(e.api);
    e.api.onDidLayoutChange(() => saveLayout(e.api));
  };

  const ctx: AppCtx = useMemo(
    () => ({ actions, keyFor, rebind, reset, driveKeyFor, rebindDrive, resetDrive, theme, setTheme }),
    [actions, keyFor, rebind, reset, driveKeyFor, rebindDrive, resetDrive, theme, setTheme],
  );

  return (
    <AppContext.Provider value={ctx}>
      <div className="flex h-screen flex-col">
        <Banner />
        <div className="relative min-h-0 flex-1">
          <DockviewReact className="dockview-theme-abyss cave-dock" components={COMPONENTS} onReady={onReady} />
        </div>
        <footer className="flex items-center justify-between bg-panel px-5 py-1 text-sm text-dim">
          <span>{keyFor("palette")} opens all commands · {keyFor("estop")} stops the robot · hold {driveKeyFor("deadman")} to drive</span>
          <Button size="sm" variant={explainOn ? "outline" : "ghost"} onClick={toggleExplain}>Explain mode ({keyFor("explain")})</Button>
        </footer>
      </div>
      <Palette open={paletteOpen} setOpen={setPaletteOpen} />
    </AppContext.Provider>
  );
}
