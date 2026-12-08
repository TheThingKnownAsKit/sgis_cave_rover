import type { RobotState } from "./types";

export type Tone = "ok" | "warn" | "stop";

// Full class names so Tailwind can see them.
export const TEXT: Record<Tone, string> = { ok: "text-ok", warn: "text-warn", stop: "text-stop" };
export const BORDER: Record<Tone, string> = { ok: "border-l-ok", warn: "border-l-warn", stop: "border-l-stop" };

export const STATES: Record<RobotState, { icon: string; label: string; hint: string; tone: Tone }> = {
  Normal: { icon: "●", label: "Normal", hint: "The robot is working normally.", tone: "ok" },
  LinkLost: { icon: "▲", label: "Link lost", hint: "Tether signal is gone. The robot is deciding whether it can retrace its path.", tone: "warn" },
  Retracing: { icon: "◀", label: "Retracing", hint: "The robot is backing out along the path it came in on.", tone: "warn" },
  Stopped: { icon: "■", label: "Stopped", hint: "The robot is holding still.", tone: "stop" },
};

export function batteryLevel(pct: number): { label: string; tone: Tone; icon: string } {
  if (pct >= 40) return { label: "Good", tone: "ok", icon: "●" };
  if (pct >= 20) return { label: "Low", tone: "warn", icon: "▲" };
  return { label: "Critical", tone: "stop", icon: "■" };
}

export function tetherLevel(remainingFrac: number): { label: string; tone: Tone; icon: string } {
  if (remainingFrac >= 0.25) return { label: "Plenty left", tone: "ok", icon: "●" };
  if (remainingFrac >= 0.1) return { label: "Running short", tone: "warn", icon: "▲" };
  return { label: "Almost out", tone: "stop", icon: "■" };
}

export const ICON: Record<Tone, string> = { ok: "●", warn: "▲", stop: "■" };
