export type Overrides = Record<string, string>; // actionId -> combo ("" = unbound)
const KEY = "cave.keymap";
const DRIVE_KEY = "cave.drivekeys";

/** Set while the settings screen is waiting for a new key, so global shortcuts stay quiet. */
export const capture = { active: false };

/** The key itself, without modifiers: "W", "Space", "Escape", "7". */
export function keyName(e: KeyboardEvent): string {
  if (e.code.startsWith("Key")) return e.code.slice(3);
  if (e.code.startsWith("Digit")) return e.code.slice(5);
  if (e.key === " ") return "Space";
  return e.key.length === 1 ? e.key.toUpperCase() : e.key;
}

export function comboFromEvent(e: KeyboardEvent): string | null {
  if (["Control", "Shift", "Alt", "Meta"].includes(e.key)) return null;
  const parts: string[] = [];
  if (e.ctrlKey) parts.push("Ctrl");
  if (e.altKey) parts.push("Alt");
  if (e.shiftKey) parts.push("Shift");
  if (e.metaKey) parts.push("Meta");
  parts.push(keyName(e));
  return parts.join("+");
}

function read(key: string): Overrides {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "{}");
  } catch {
    return {};
  }
}

function write(key: string, o: Overrides) {
  try {
    localStorage.setItem(key, JSON.stringify(o));
  } catch {
    /* ignore */
  }
}

export const loadOverrides = () => read(KEY);
export const saveOverrides = (o: Overrides) => write(KEY, o);
export const loadDriveOverrides = () => read(DRIVE_KEY);
export const saveDriveOverrides = (o: Overrides) => write(DRIVE_KEY, o);

/** Keys that work while held (not one-shot shortcuts). Plain keys only: no Ctrl/Alt/Shift. */
export type DriveId = "forward" | "back" | "left" | "right" | "deadman";
export const DRIVE_KEYS: { id: DriveId; label: string; defaultKey: string }[] = [
  { id: "forward", label: "Drive forward", defaultKey: "W" },
  { id: "back", label: "Drive backward", defaultKey: "S" },
  { id: "left", label: "Turn left", defaultKey: "A" },
  { id: "right", label: "Turn right", defaultKey: "D" },
  { id: "deadman", label: "Deadman (hold to allow driving)", defaultKey: "Space" },
];
