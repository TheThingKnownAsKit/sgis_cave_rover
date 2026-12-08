export type RobotState = "Normal" | "LinkLost" | "Retracing" | "Stopped";

// Mirrors `Snapshot` in src-tauri/src/link.rs
export interface Snapshot {
  state: RobotState;
  battery_pct: number;
  battery_v: number;
  motor_current_a: number;
  temp_c: number;
  cpu_pct: number;
  payout_m: number;
  total_m: number;
  link_up: boolean;
  latency_ms: number;
  estop: boolean;
  speed: number;
  cmd_age_ms: number;
  watchdog: boolean;
}

// Mirrors `ControlStatus` in src-tauri/src/control.rs
export interface ControlStatus {
  mode: "Keyboard" | "Gamepad";
  tier: string;
  tier_index: number;
  deadman: boolean;
  pad_connected: boolean;
  linear: number;
  angular: number;
  max_speed: number;
}

// Mirrors `GuiCommand` in src-tauri/src/link.rs
export type GuiCommand =
  | { kind: "Drive"; linear: number; angular: number }
  | { kind: "EStop" }
  | { kind: "ClearEStop" }
  | { kind: "Heartbeat"; seq: number };
