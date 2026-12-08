import { useSyncExternalStore } from "react";
import type { Snapshot } from "./types";
import type { Tone } from "./status";
import defaults from "./health-rules.json";

export type SignalId =
  | "battery_pct"
  | "tether_left_pct"
  | "link_quality_pct"
  | "motor_current_a"
  | "temp_c"
  | "cpu_pct";

export interface Rule {
  id: string;
  label: string;
  signal: SignalId;
  better: "higher" | "lower";
  warnAt: number;
  badAt: number;
  weight: number;
  unit: string;
  decimals: number;
  warn: string;
  bad: string;
}

export type Editable = "warnAt" | "badAt" | "weight";

/** Turn a robot snapshot into the plain numbers the rules look at. */
export function signals(s: Snapshot): Record<SignalId, number> {
  return {
    battery_pct: s.battery_pct,
    tether_left_pct: (100 * Math.max(0, s.total_m - s.payout_m)) / s.total_m,
    link_quality_pct: s.link_up ? Math.max(0, 100 - s.latency_ms * 5) : 0,
    motor_current_a: s.motor_current_a,
    temp_c: s.temp_c,
    cpu_pct: s.cpu_pct,
  };
}

// ---- rules: defaults from health-rules.json, tweaks saved on this machine ----
const DEFAULTS = defaults.rules as unknown as Rule[];
const KEY = "cave.health.overrides";
type Overrides = Record<string, Partial<Pick<Rule, Editable>>>;

function load(): Overrides {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}");
  } catch {
    return {};
  }
}

let overrides: Overrides = load();
const merge = () => DEFAULTS.map((r) => ({ ...r, ...overrides[r.id] }));
let cached: Rule[] = merge();
const listeners = new Set<() => void>();

function commit() {
  try {
    localStorage.setItem(KEY, JSON.stringify(overrides));
  } catch {
    /* ignore */
  }
  cached = merge();
  listeners.forEach((l) => l());
}

export function setRuleField(id: string, field: Editable, value: number) {
  overrides = { ...overrides, [id]: { ...overrides[id], [field]: value } };
  commit();
}

export function resetRules() {
  overrides = {};
  commit();
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

export function useRules(): Rule[] {
  return useSyncExternalStore(subscribe, () => cached);
}

// ---- scoring ----
export interface RuleResult {
  rule: Rule;
  value: number;
  score: number; // 0 (critical) .. 1 (fine)
  status: Tone;
  text: string;
}

export interface Health {
  score: number;
  label: string;
  tone: Tone;
  capped: boolean;
  results: RuleResult[];
}

export const fmtValue = (r: Rule, v: number) => `${v.toFixed(r.decimals)}${r.unit}`;

export function evaluate(s: Snapshot, rules: Rule[]): Health {
  const sig = signals(s);
  const results: RuleResult[] = rules.map((rule) => {
    const v = sig[rule.signal];
    const span = rule.warnAt - rule.badAt;
    const raw = span === 0 ? ((rule.better === "higher" ? v >= rule.warnAt : v <= rule.warnAt) ? 1 : 0) : (v - rule.badAt) / span;
    const score = Math.min(1, Math.max(0, raw));
    const status: Tone = score >= 1 ? "ok" : score <= 0 ? "stop" : "warn";
    const template = status === "stop" ? rule.bad : status === "warn" ? rule.warn : "";
    return { rule, value: v, score, status, text: template.replace("{value}", fmtValue(rule, v)) };
  });

  const totalWeight = results.reduce((a, r) => a + Math.max(0, r.rule.weight), 0);
  let score = totalWeight === 0 ? 100 : (100 * results.reduce((a, r) => a + Math.max(0, r.rule.weight) * r.score, 0)) / totalWeight;

  // One critical problem must never be hidden by a good average.
  const capped = results.some((r) => r.status === "stop") && score > 49;
  if (capped) score = 49;
  score = Math.round(score);

  const [label, tone]: [string, Tone] = score >= 80 ? ["Healthy", "ok"] : score >= 50 ? ["Needs attention", "warn"] : ["Poor", "stop"];
  return { score, label, tone, capped, results };
}
