import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { ControlCtx, ControlStatusCtx, HistoryCtx, SnapshotCtx } from "./contexts";
import { signals, type SignalId } from "./health";
import type { ControlStatus, GuiCommand, Snapshot } from "./types";

const HISTORY_KEYS: SignalId[] = ["battery_pct", "tether_left_pct", "motor_current_a", "temp_c", "cpu_pct"];
const HISTORY_POINTS = 240; // 2 minutes at 2 points per second

export function RobotProvider({ children }: { children: ReactNode }) {
  const [s, setS] = useState<Snapshot | null>(null);
  const [ctl, setCtl] = useState<ControlStatus | null>(null);
  const [log, setLog] = useState<string[]>(["Type help to see simulator commands."]);
  const [hist, setHist] = useState<Record<string, number[]>>({});
  const histRef = useRef<Record<string, number[]>>({});
  const tick = useRef(0);

  useEffect(() => {
    const offs: (() => void)[] = [];
    let dead = false;
    const keep = (p: Promise<() => void>) =>
      p.then((f) => {
        if (dead) f();
        else offs.push(f);
      });

    keep(
      listen<Snapshot>("robot://snapshot", (e) => {
        const snap = e.payload;
        setS(snap);
        tick.current += 1;
        if (tick.current % 5 === 0) {
          const sig = signals(snap);
          for (const k of HISTORY_KEYS) {
            histRef.current[k] = [...(histRef.current[k] ?? []), sig[k]].slice(-HISTORY_POINTS);
          }
          setHist({ ...histRef.current });
        }
      }),
    );
    keep(listen<ControlStatus>("control://status", (e) => setCtl(e.payload)));

    return () => {
      dead = true;
      offs.forEach((f) => f());
    };
  }, []);

  const send = useCallback((cmd: GuiCommand) => {
    invoke("send_command", { cmd }).catch(() => {});
  }, []);

  const runSim = useCallback(async (line: string) => {
    let out: string;
    try {
      out = await invoke<string>("sim_command", { line });
    } catch (e) {
      out = String(e);
    }
    setLog((p) => [...p.slice(-60), `> ${line}`, out]);
  }, []);

  const control = useMemo(() => ({ send, runSim, log }), [send, runSim, log]);

  return (
    <SnapshotCtx.Provider value={s}>
      <ControlStatusCtx.Provider value={ctl}>
        <HistoryCtx.Provider value={hist}>
          <ControlCtx.Provider value={control}>{children}</ControlCtx.Provider>
        </HistoryCtx.Provider>
      </ControlStatusCtx.Provider>
    </SnapshotCtx.Provider>
  );
}
