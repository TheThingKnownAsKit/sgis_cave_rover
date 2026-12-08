import { useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { FunctionComponent } from "react";
import type { IDockviewPanelProps } from "dockview";
import { invoke } from "@tauri-apps/api/core";
import { AppContext, ControlCtx, ControlStatusCtx, HistoryCtx, SnapshotCtx } from "./contexts";
import { evaluate, fmtValue, resetRules, setRuleField, useRules, type Editable } from "./health";
import { capture, comboFromEvent, DRIVE_KEYS, keyName, type DriveId } from "./keymap";
import { batteryLevel, ICON, tetherLevel, TEXT, type Tone } from "./status";
import { Button } from "./ui/button";
import { CamerasPanel } from "./cameras";
import { useExplain } from "./explain";
import { MapPanel } from "./map3d";

function Frame({ children }: { children: ReactNode }) {
  return <div className="h-full overflow-auto bg-panel p-4 text-cream">{children}</div>;
}

function Waiting() {
  return <Frame><p className="text-dim">Waiting for the robot…</p></Frame>;
}

function Bar({ pct }: { pct: number }) {
  return (
    <div className="my-2 h-2.5 overflow-hidden rounded-full bg-line">
      <i className="block h-full bg-cream" style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} />
    </div>
  );
}

/** Small dependency-free line graph. Stroke follows the theme's text color. */
function Spark({ data, min, max }: { data: number[]; min?: number; max?: number }) {
  if (data.length < 2) return <div className="h-10" />;
  const lo = min ?? Math.min(...data);
  const hi = max ?? Math.max(...data);
  const span = hi - lo || 1;
  const pts = data.map((v, i) => `${(i / (data.length - 1)) * 200},${38 - ((v - lo) / span) * 36}`).join(" ");
  return (
    <svg viewBox="0 0 200 40" preserveAspectRatio="none" className="h-10 w-full text-cream" aria-hidden>
      <polyline points={pts} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

// ---------------- health ----------------
function HealthPanel() {
  const s = useContext(SnapshotCtx);
  const rules = useRules();
  if (!s) return <Waiting />;
  const h = evaluate(s, rules);
  const order: Record<Tone, number> = { stop: 0, warn: 1, ok: 2 };
  const sorted = [...h.results].sort((a, b) => order[a.status] - order[b.status]);
  return (
    <Frame>
      <div className="flex items-baseline gap-3">
        <p className="text-[44px] font-semibold leading-none">{h.score}</p>
        <p className={`text-xl font-semibold ${TEXT[h.tone]}`}><span aria-hidden>{ICON[h.tone]}</span> {h.label}</p>
      </div>
      <Bar pct={h.score} />
      {h.capped && <p className="mb-2 text-sm text-dim">One critical problem is holding the score down.</p>}
      <ul className="mt-3 space-y-2">
        {sorted.map((r) => (
          <li key={r.rule.id} className="flex gap-2">
            <span className={TEXT[r.status]} aria-hidden>{ICON[r.status]}</span>
            <span>
              <span className="font-semibold">{r.rule.label}</span>{" "}
              {r.status === "ok" ? <span className="text-dim">{fmtValue(r.rule, r.value)}</span> : <span>{r.text}</span>}
            </span>
          </li>
        ))}
      </ul>
    </Frame>
  );
}

// ---------------- compact vitals (Drive layout) ----------------
function VRow({ label, value, tone, note }: { label: string; value: string; tone?: Tone; note?: string }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <dt className="text-dim">{label}</dt>
        <dd className="text-xl font-semibold">{value}</dd>
      </div>
      {tone && note && <p className={`text-right text-sm font-semibold ${TEXT[tone]}`}><span aria-hidden>{ICON[tone]}</span> {note}</p>}
    </div>
  );
}

function VitalsPanel() {
  const s = useContext(SnapshotCtx);
  if (!s) return <Waiting />;
  const bat = batteryLevel(s.battery_pct);
  const left = Math.max(0, s.total_m - s.payout_m);
  const tet = tetherLevel(left / s.total_m);
  return (
    <Frame>
      <dl className="space-y-3">
        <VRow label="Battery" value={`${s.battery_pct.toFixed(0)}%`} tone={bat.tone} note={bat.label} />
        <VRow label="Tether left" value={`${left.toFixed(0)} m`} tone={tet.tone} note={tet.label} />
        <VRow
          label="Link"
          value={s.link_up ? "Connected" : "Down"}
          tone={s.link_up ? "ok" : "stop"}
          note={s.link_up ? `${s.latency_ms.toFixed(1)} ms delay` : "No signal"}
        />
        <VRow label="Speed" value={`${s.speed.toFixed(2)} m/s`} />
        <VRow
          label="Controls"
          value={s.watchdog ? "No signal" : "Responding"}
          tone={s.watchdog ? "stop" : "ok"}
          note={s.watchdog ? "Robot stopped itself" : "Heartbeat OK"}
        />
      </dl>
    </Frame>
  );
}

// ---------------- detailed tiles (Inspect layout) ----------------
function BatteryPanel() {
  const s = useContext(SnapshotCtx);
  if (!s) return <Waiting />;
  const lv = batteryLevel(s.battery_pct);
  return (
    <Frame>
      <p className="text-[34px] font-semibold leading-tight">{s.battery_pct.toFixed(0)}%</p>
      <p className={`font-semibold ${TEXT[lv.tone]}`}><span aria-hidden>{lv.icon}</span> {lv.label}</p>
      <Bar pct={s.battery_pct} />
      <p className="text-dim">{s.battery_v.toFixed(1)} V</p>
    </Frame>
  );
}

function TetherPanel() {
  const s = useContext(SnapshotCtx);
  if (!s) return <Waiting />;
  const remaining = Math.max(0, s.total_m - s.payout_m);
  const lv = tetherLevel(remaining / s.total_m);
  return (
    <Frame>
      <p className="text-[34px] font-semibold leading-tight">{remaining.toFixed(0)} m left</p>
      <p className={`font-semibold ${TEXT[lv.tone]}`}><span aria-hidden>{lv.icon}</span> {lv.label}</p>
      <Bar pct={(s.payout_m / s.total_m) * 100} />
      <p className="text-dim">{s.payout_m.toFixed(1)} of {s.total_m.toFixed(0)} m paid out</p>
    </Frame>
  );
}

function LinkPanel() {
  const s = useContext(SnapshotCtx);
  if (!s) return <Waiting />;
  return (
    <Frame>
      <p className="text-[34px] font-semibold leading-tight">{s.link_up ? "Connected" : "Down"}</p>
      <p className={`font-semibold ${s.link_up ? TEXT.ok : TEXT.stop}`}>
        <span aria-hidden>{s.link_up ? "●" : "■"}</span> {s.link_up ? `${s.latency_ms.toFixed(1)} ms delay` : "No signal"}
      </p>
    </Frame>
  );
}

function RobotPanel() {
  const s = useContext(SnapshotCtx);
  if (!s) return <Waiting />;
  return (
    <Frame>
      <ul className="space-y-1 text-dim">
        <li>Speed {s.speed.toFixed(2)} m/s</li>
        <li>Motor current {s.motor_current_a.toFixed(1)} A</li>
        <li>Temperature {s.temp_c.toFixed(0)} °C</li>
        <li>Computer load {s.cpu_pct.toFixed(0)}%</li>
      </ul>
    </Frame>
  );
}

// ---------------- driving ----------------
function ControlPanel() {
  const c = useContext(ControlStatusCtx);
  const s = useContext(SnapshotCtx);
  const app = useContext(AppContext);
  if (!c) return <Waiting />;
  const k = (id: DriveId) => app.driveKeyFor(id);
  const kb = c.mode === "Keyboard";
  return (
    <Frame>
      <div className="mb-3 flex gap-2">
        <Button size="sm" variant={kb ? "outline" : "ghost"} onClick={() => invoke("set_mode", { mode: "Keyboard" })}>Keyboard</Button>
        <Button size="sm" variant={!kb ? "outline" : "ghost"} onClick={() => invoke("set_mode", { mode: "Gamepad" })}>Controller</Button>
        <span className="self-center text-sm text-dim">{app.keyFor("control.mode")} switches</span>
      </div>

      {!kb && !c.pad_connected && (
        <p className="mb-2 font-semibold text-warn"><span aria-hidden>▲</span> No controller found. Plug it in, or switch to keyboard.</p>
      )}
      {s?.watchdog && (
        <p className="mb-2 font-semibold text-stop"><span aria-hidden>■</span> The robot stopped itself because it stopped hearing from this console.</p>
      )}

      <p className={`text-[28px] font-semibold leading-tight ${c.deadman ? TEXT.ok : "text-cream"}`}>
        <span aria-hidden>{c.deadman ? "●" : "○"}</span> {c.deadman ? "Driving enabled" : "Hold to drive"}
      </p>
      <p className="mb-3 text-dim">
        {kb
          ? `Hold ${k("deadman")}, then ${k("forward")} ${k("left")} ${k("back")} ${k("right")} to move.`
          : "Hold the left bumper (LB), then use the left stick. B stops the robot, Start releases the stop."}
      </p>

      <p className="font-semibold">Speed: {c.tier} <span className="font-normal text-dim">(up to {c.max_speed.toFixed(1)} m/s)</span></p>
      <div className="mb-3 flex items-center gap-2">
        <Button size="sm" variant="ghost" onClick={() => invoke("tier_down")}>Slower ({app.keyFor("control.slower")})</Button>
        <Button size="sm" variant="ghost" onClick={() => invoke("tier_up")}>Faster ({app.keyFor("control.faster")})</Button>
      </div>

      <p className="text-dim">Sending: {c.linear.toFixed(2)} m/s forward, {c.angular.toFixed(2)} rad/s turning</p>
    </Frame>
  );
}

// ---------------- trends ----------------
interface TrendRow { key: string; label: string; unit: string; dec: number; min?: number; max?: number }
const TREND_ROWS: TrendRow[] = [
  { key: "battery_pct", label: "Battery", unit: "%", dec: 0, min: 0, max: 100 },
  { key: "tether_left_pct", label: "Tether left", unit: "%", dec: 0, min: 0, max: 100 },
  { key: "motor_current_a", label: "Motor current", unit: " A", dec: 1, min: 0 },
  { key: "temp_c", label: "Temperature", unit: " °C", dec: 0 },
  { key: "cpu_pct", label: "Computer load", unit: "%", dec: 0, min: 0, max: 100 },
];

function TrendsPanel() {
  const hist = useContext(HistoryCtx);
  return (
    <Frame>
      <p className="mb-3 text-sm text-dim">Last 2 minutes</p>
      <div className="space-y-3">
        {TREND_ROWS.map((r) => {
          const d = hist[r.key] ?? [];
          const last = d.length ? d[d.length - 1] : undefined;
          return (
            <div key={r.key} className="grid grid-cols-[9rem_1fr] items-center gap-3">
              <div>
                <p className="text-dim">{r.label}</p>
                <p className="text-lg font-semibold">{last === undefined ? "–" : `${last.toFixed(r.dec)}${r.unit}`}</p>
              </div>
              <Spark data={d} min={r.min} max={r.max} />
            </div>
          );
        })}
      </div>
    </Frame>
  );
}

// ---------------- simulator console ----------------
const SCENARIOS: [string, string][] = [
  ["Drop tether link", "link-loss"],
  ["Restore link", "link-restore"],
  ["Low battery", "battery 15"],
  ["Tether almost out", "tether 140"],
  ["Motor fault", "motor-fault"],
  ["Clear fault", "motor-clear"],
  ["Console stops sending", "gui-freeze"],
  ["Console resumes", "gui-resume"],
];

function ConsolePanel() {
  const { log, runSim } = useContext(ControlCtx);
  const [line, setLine] = useState("");
  const box = useRef<HTMLPreElement>(null);

  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [log]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const l = line.trim();
    if (!l) return;
    setLine("");
    runSim(l);
  };

  return (
    <div className="flex h-full flex-col gap-2 bg-panel p-4 text-cream">
      <div className="flex flex-wrap gap-1.5">
        {SCENARIOS.map(([label, cmd]) => (
          <Button key={cmd} size="sm" variant="ghost" className="border border-line" onClick={() => runSim(cmd)}>{label}</Button>
        ))}
      </div>
      <pre ref={box} className="min-h-0 flex-1 overflow-auto whitespace-pre-wrap font-mono text-sm text-dim">{log.join("\n")}</pre>
      <form onSubmit={submit}>
        <input
          value={line}
          onChange={(e) => setLine(e.target.value)}
          placeholder="link-loss, battery 15, motor-fault …"
          spellCheck={false}
          className="w-full rounded-md border border-line bg-bg p-2.5 font-mono text-sm text-cream focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-cream"
        />
      </form>
    </div>
  );
}

// ---------------- settings ----------------
const numInput =
  "w-20 rounded-md border border-line bg-bg p-1.5 text-cream focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-cream";

function SettingsPanel() {
  const app = useContext(AppContext);
  const { runSim } = useContext(ControlCtx);
  const s = useContext(SnapshotCtx);
  const rules = useRules();
  const [capId, setCapId] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const [tether, setTether] = useState("");
  const [resetN, setResetN] = useState(0);

  useEffect(() => {
    if (!capId) return;
    capture.active = true;
    const h = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const combo = comboFromEvent(e);
      if (!combo) return;
      if (combo === "Escape") {
        setCapId(null);
        setMsg("Cancelled.");
        return;
      }
      const err = capId.startsWith("drive:")
        ? app.rebindDrive(capId.slice(6) as DriveId, keyName(e), combo)
        : app.rebind(capId, combo);
      setMsg(err ?? `Saved ${combo}.`);
      if (!err) setCapId(null);
    };
    window.addEventListener("keydown", h, true);
    return () => {
      capture.active = false;
      window.removeEventListener("keydown", h, true);
    };
  }, [capId, app]);

  const applyTether = () => {
    const v = Number(tether);
    if (v > 0) runSim(`tether-total ${v}`);
  };

  const commit = (id: string, field: Editable, raw: string) => {
    const v = Number(raw);
    if (raw.trim() !== "" && Number.isFinite(v) && (field !== "weight" || v >= 0)) setRuleField(id, field, v);
  };

  const h2 = "mb-2 text-[15px] font-semibold text-dim";

  return (
    <Frame>
      <section className="mb-6">
        <h2 className={h2}>Appearance</h2>
        <div className="flex gap-2">
          <Button size="sm" variant={app.theme === "dark" ? "outline" : "ghost"} onClick={() => app.setTheme("dark")}>Dark</Button>
          <Button size="sm" variant={app.theme === "red" ? "outline" : "ghost"} onClick={() => app.setTheme("red")}>Night (red light)</Button>
        </div>
      </section>

      <section className="mb-6">
        <h2 className={h2}>Robot (applies immediately)</h2>
        <label className="flex items-center gap-2">
          <span>Total tether length (m)</span>
          <input
            type="number"
            min={1}
            value={tether}
            placeholder={s ? String(s.total_m) : "150"}
            onChange={(e) => setTether(e.target.value)}
            className={numInput}
          />
          <Button size="sm" onClick={applyTether}>Apply</Button>
        </label>
      </section>

      <section className="mb-6">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-[15px] font-semibold text-dim">Health checks (applies immediately)</h2>
          <Button size="sm" variant="ghost" onClick={() => { resetRules(); setResetN((n) => n + 1); }}>Reset all</Button>
        </div>
        <table className="w-full text-left">
          <thead>
            <tr className="text-sm text-dim">
              <th className="pb-1 font-semibold">Check</th>
              <th className="pb-1 font-semibold">Warn</th>
              <th className="pb-1 font-semibold">Critical</th>
              <th className="pb-1 font-semibold">Weight</th>
            </tr>
          </thead>
          <tbody>
            {rules.map((r) => (
              <tr key={r.id} className="border-t border-line">
                <td className="py-1.5 pr-3">
                  {r.label}
                  <span className="block text-xs text-dim">{r.better === "higher" ? "bad when too low" : "bad when too high"}{r.unit.trim() && ` (${r.unit.trim()})`}</span>
                </td>
                {(["warnAt", "badAt", "weight"] as Editable[]).map((f) => (
                  <td key={f} className="py-1.5 pr-3">
                    <input
                      type="number"
                      step="any"
                      defaultValue={r[f]}
                      key={`${r.id}-${f}-${resetN}`}
                      onChange={(e) => commit(r.id, f, e.target.value)}
                      className={numInput}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-sm text-dim">Weight is how much a check counts toward the overall score. New checks go in src/health-rules.json.</p>
      </section>

      <section className="mb-6">
        <h2 className={h2}>Driving keys (held down)</h2>
        <p className="mb-2 min-h-[1.5em] text-sm text-warn">{capId?.startsWith("drive:") ? "Press the new key (no Ctrl, Alt or Shift; Esc cancels)…" : msg}</p>
        <table className="w-full text-left">
          <tbody>
            {DRIVE_KEYS.map((d) => (
              <tr key={d.id} className="border-t border-line">
                <td className="py-1.5 pr-3">{d.label}</td>
                <td className="py-1.5 pr-3 font-mono text-sm text-dim">{app.driveKeyFor(d.id)}</td>
                <td className="py-1.5 text-right">
                  <Button size="sm" variant="ghost" onClick={() => { setMsg(""); setCapId(`drive:${d.id}`); }}>Change</Button>
                  <Button size="sm" variant="ghost" onClick={() => { setMsg(""); app.resetDrive(d.id); }}>Reset</Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section>
        <h2 className={h2}>Keyboard shortcuts</h2>
        <p className="mb-2 min-h-[1.5em] text-sm text-warn">{capId && !capId.startsWith("drive:") ? "Press the new key combination (Esc cancels)…" : msg}</p>
        <table className="w-full text-left">
          <tbody>
            {app.actions.map((a) => (
              <tr key={a.id} className="border-t border-line">
                <td className="py-1.5 pr-3">{a.label}</td>
                <td className="py-1.5 pr-3 font-mono text-sm text-dim">{app.keyFor(a.id) || "not set"}</td>
                <td className="py-1.5 text-right">
                  <Button size="sm" variant="ghost" onClick={() => { setMsg(""); setCapId(a.id); }}>Change</Button>
                  <Button size="sm" variant="ghost" onClick={() => { setMsg(""); app.reset(a.id); }}>Reset</Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </Frame>
  );
}

export interface PanelDef {
  id: string;
  title: string;
  component: FunctionComponent<IDockviewPanelProps>;
}

const RAW: PanelDef[] = [
  { id: "health", title: "Health", component: HealthPanel },
  { id: "vitals", title: "Vitals", component: VitalsPanel },
  { id: "control", title: "Controls", component: ControlPanel },
  { id: "cameras", title: "Cameras", component: CamerasPanel },
  { id: "map", title: "Map", component: MapPanel },
  { id: "console", title: "Simulator", component: ConsolePanel },
  { id: "trends", title: "Trends", component: TrendsPanel },
  { id: "battery", title: "Battery", component: BatteryPanel },
  { id: "tether", title: "Tether", component: TetherPanel },
  { id: "link", title: "Link", component: LinkPanel },
  { id: "robot", title: "Robot", component: RobotPanel },
  { id: "settings", title: "Settings", component: SettingsPanel },
];

const NOTES: Record<string, string> = {
  health: "A score computed on this laptop from the robot's telemetry, using the checks in health-rules.json. The real thresholds will come from the robot's actual limits.",
  vitals: "Battery, tether and speed come from Copper tasks on the robot. Link delay is measured from the heartbeat the console and robot exchange many times a second.",
  control: "Your keys become velocity commands (meters and radians per second), sent 20 times a second. The Pi turns them into a speed for each wheel. If the robot hears nothing for half a second, it stops itself.",
  cameras: "Three USB cameras on the robot, sent over the tether as video. Here one laptop webcam stands in for all three.",
  map: "The 3D lidar records everything on the robot itself. Scans also stream up the tether, and this laptop builds the live map. If the tether breaks, nothing is lost.",
  trends: "The last two minutes, kept on this laptop. The robot keeps its own full log.",
  battery: "Voltage and charge reported by the robot's power system.",
  tether: "Length paid out is tracked on the robot. The total length is a setting here, so a different spool can be used.",
  link: "Whether the fiber and Ethernet tether is carrying data, and how long messages take.",
  robot: "Motor, temperature and computer readings straight from the robot.",
  console: "Simulator only. These buttons fake events so you can see how the console reacts. They won't exist with the real robot.",
  settings: "Robot-side settings, like tether length, will be sent to the robot and applied live where it can.",
};

function withNote(id: string, C: FunctionComponent<IDockviewPanelProps>): FunctionComponent<IDockviewPanelProps> {
  return function WithNote(props) {
    const on = useExplain();
    return (
      <div className="relative h-full">
        <C {...props} />
        {on && NOTES[id] && (
          <aside className="absolute inset-x-3 bottom-3 rounded-md border border-dashed border-cream bg-bg p-3 text-sm leading-snug">
            <p className="mb-1 font-semibold">On the real robot</p>
            <p className="text-dim">{NOTES[id]}</p>
          </aside>
        )}
      </div>
    );
  };
}

export const PANELS: PanelDef[] = RAW.map((p) => ({ ...p, component: withNote(p.id, p.component) }));

export const COMPONENTS = Object.fromEntries(PANELS.map((p) => [p.id, p.component]));
