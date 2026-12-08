import { useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { capture, DRIVE_KEYS, keyName, type DriveId } from "./keymap";

/**
 * Tracks which driving keys are held and tells the Rust control loop.
 * Safety: everything is released on focus loss, and the state is re-sent every 100 ms,
 * because the backend treats silence as "keys released".
 */
export function useKeyboardDriving(keyFor: (id: DriveId) => string) {
  useEffect(() => {
    const held = new Set<string>();
    let last = "";

    const bound = () => new Set(DRIVE_KEYS.map((d) => keyFor(d.id)));
    const state = () => ({
      forward: held.has(keyFor("forward")),
      back: held.has(keyFor("back")),
      left: held.has(keyFor("left")),
      right: held.has(keyFor("right")),
      deadman: held.has(keyFor("deadman")),
    });
    const push = (force = false) => {
      const s = state();
      const j = JSON.stringify(s);
      if (force || j !== last) {
        last = j;
        invoke("set_keys", { keys: s }).catch(() => {});
      }
    };
    const typing = (t: EventTarget | null) => t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement;

    const down = (e: KeyboardEvent) => {
      if (capture.active || typing(e.target) || e.ctrlKey || e.altKey || e.metaKey) return;
      const k = keyName(e);
      if (!bound().has(k)) return;
      e.preventDefault(); // stops Space from "clicking" a focused button such as the e-stop
      held.add(k);
      push();
    };
    const up = (e: KeyboardEvent) => {
      const k = keyName(e);
      if (!bound().has(k)) return;
      if (!capture.active && !typing(e.target)) e.preventDefault();
      held.delete(k);
      push();
    };
    const release = () => {
      held.clear();
      push(true);
    };
    const onVisibility = () => {
      if (document.hidden) release();
    };

    window.addEventListener("keydown", down, true);
    window.addEventListener("keyup", up, true);
    window.addEventListener("blur", release);
    document.addEventListener("visibilitychange", onVisibility);
    const timer = window.setInterval(() => push(true), 100);

    return () => {
      window.removeEventListener("keydown", down, true);
      window.removeEventListener("keyup", up, true);
      window.removeEventListener("blur", release);
      document.removeEventListener("visibilitychange", onVisibility);
      window.clearInterval(timer);
      release();
    };
  }, [keyFor]);
}
