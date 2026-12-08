# Cave Robot Console (prototype)

Tauri 2 + React + TypeScript + Tailwind + dockview + cmdk. The backend talks to a
simulated robot (`MockLink`) through the `RobotLink` trait in `src-tauri/src/link.rs`.

## Run

```
npm install
npm run tauri icon app-icon.png     # once
npm run tauri dev
```

## Shortcuts (all remappable in the Settings panel)

| Key | Action |
|---|---|
| Esc | Emergency stop (works even while typing) |
| Ctrl+K | Command palette |
| Ctrl+1 / Ctrl+2 | Drive / Inspect layouts |
| Alt+1 … Alt+9, Alt+0 | Go to a panel (re-opens it if closed) |
| Ctrl+, | Settings |
| Ctrl+G | Switch keyboard / controller |
| F1 | Explain mode: each panel says what it does on the real robot |
| M | Map view: follow / top-down / whole tunnel |
| E / Q | Speed up / slow down (Slow 0.3, Medium 0.6, Fast 1.0 m/s) |
| Hold Space + W A S D | Drive (keys remappable in Settings) |
| Ctrl+Shift+N | Night (red light) mode |

Layout, keymap and theme are remembered between launches. Panels can be dragged,
tabbed, resized and closed.

## Where things live

- `src/actions.ts`: every command (one list feeds shortcuts and the palette)
- `src/panels.tsx`: panel contents, `PANELS` registry
- `src/layout.ts`: presets and save/restore
- `src/keymap.ts`: key combos and persistence
- `src/status.ts`: plain-language status wording and thresholds

## Health score

Checks live in `src/health-rules.json` (signal, which direction is good, warn and
critical thresholds, weight, plain-language messages with a `{value}` placeholder).
Thresholds and weights can also be tweaked live under Settings. A single critical
check caps the overall score at 49 so a good average never hides a real problem.

## Simulator commands

`link-loss`, `link-restore`, `battery <0-100>`, `tether <m>`, `tether-total <m>`,
`motor-fault`, `motor-clear`, `help` (all also in the Ctrl+K palette).

## Driving

The 20 Hz command loop, deadman logic and 10 Hz heartbeat run in Rust (`src-tauri/src/control.rs`).
Nothing moves unless the deadman is held; letting go, losing window focus, or a frozen UI all send
zero. The robot also stops itself if it hears nothing for 0.5 s (mock: `gui-freeze` demonstrates it).

Controller (XInput mode): hold LB (deadman), left stick drives, D-pad up/down changes speed,
B = emergency stop (any mode), Start = release the stop.

On Fedora the controller library needs libudev: `sudo dnf install systemd-devel` if the build complains.

## Map and cameras (demo versions)

- **Map** (`src/map3d.tsx`, `src/cave.ts`): a procedural winding, sloping tunnel drawn as a 3D point cloud
  (brightness = height, one hue so it works in night mode). The robot's position is its tether payout, so
  driving forward explores and the map fills in; the tether is drawn along the path. For the real robot,
  replace `getCave()` with scans from the link, and the pose with the SLAM pose.
- **Cameras** (`src/cameras.tsx`): one laptop webcam fills all three tiles. If the webcam is unavailable
  a test pattern is shown. Real robot: MJPEG streams from the Pi behind the same tile component.

## Building for the Windows demo laptop

Either run `npm run tauri build` on Windows, or use the GitHub Actions workflow
(`.github/workflows/build.yml`), which produces an installer you can download.

## Swapping the simulator for the real robot

Everything goes through the `RobotLink` trait (`src-tauri/src/link.rs`). Write a `ZenohLink` that
implements it (publish commands and heartbeat, subscribe to telemetry/pose/scans) and change one line in
`src-tauri/src/lib.rs`. The UI doesn't change.
