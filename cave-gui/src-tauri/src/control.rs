//! Operator input -> robot commands.
//! The 20 Hz command loop, deadman logic and heartbeat live here in Rust, not in the webview,
//! so a busy or frozen UI cannot make the robot keep driving.

use crate::link::{GuiCommand, RobotLink};
use serde::{Deserialize, Serialize};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};

#[derive(Serialize, Deserialize, Clone, Copy, PartialEq, Debug)]
pub enum Mode {
    Keyboard,
    Gamepad,
}

/// Which driving keys are held right now. The webview decides which physical key means what.
#[derive(Deserialize, Clone, Copy, Default, Debug)]
pub struct Keys {
    pub forward: bool,
    pub back: bool,
    pub left: bool,
    pub right: bool,
    pub deadman: bool,
}

/// (name, max speed). Linear in m/s, angular in rad/s.
const TIERS: [(&str, f32); 3] = [("Slow", 0.3), ("Medium", 0.6), ("Fast", 1.0)];
/// If the webview stops refreshing key state for this long, treat every key as released.
const KEYS_STALE: Duration = Duration::from_millis(400);

#[derive(Default, Clone, Copy)]
struct Pad {
    connected: bool,
    lx: f32,
    ly: f32,
    deadman: bool,
}

struct Inner {
    mode: Mode,
    tier: usize,
    keys: Keys,
    keys_at: Instant,
    pad: Pad,
}

#[derive(Serialize, Clone, Debug)]
pub struct ControlStatus {
    pub mode: Mode,
    pub tier: &'static str,
    pub tier_index: usize,
    pub deadman: bool,
    pub pad_connected: bool,
    pub linear: f32,
    pub angular: f32,
    pub max_speed: f32,
}

#[derive(Clone)]
pub struct ControlHub {
    inner: Arc<Mutex<Inner>>,
    link: Arc<dyn RobotLink>,
}

fn deadzone(v: f32) -> f32 {
    const DZ: f32 = 0.15;
    if v.abs() < DZ {
        0.0
    } else {
        (v - v.signum() * DZ) / (1.0 - DZ)
    }
}

impl ControlHub {
    pub fn new(link: Arc<dyn RobotLink>) -> Self {
        Self {
            inner: Arc::new(Mutex::new(Inner {
                mode: Mode::Keyboard,
                tier: 1,
                keys: Keys::default(),
                keys_at: Instant::now(),
                pad: Pad::default(),
            })),
            link,
        }
    }

    pub fn set_keys(&self, keys: Keys) {
        let mut i = self.inner.lock().unwrap();
        i.keys = keys;
        i.keys_at = Instant::now();
    }

    pub fn set_mode(&self, mode: Mode) {
        self.inner.lock().unwrap().mode = mode;
    }

    pub fn toggle_mode(&self) {
        let mut i = self.inner.lock().unwrap();
        i.mode = if i.mode == Mode::Keyboard { Mode::Gamepad } else { Mode::Keyboard };
    }

    pub fn tier_delta(&self, delta: i32) {
        let mut i = self.inner.lock().unwrap();
        i.tier = (i.tier as i32 + delta).clamp(0, TIERS.len() as i32 - 1) as usize;
    }

    /// What we would command right now. Without the deadman held this is always zero.
    fn compute(&self) -> ControlStatus {
        let i = self.inner.lock().unwrap();
        let (lin, ang, deadman) = match i.mode {
            Mode::Keyboard => {
                let k = if i.keys_at.elapsed() < KEYS_STALE { i.keys } else { Keys::default() };
                (
                    k.forward as i32 as f32 - k.back as i32 as f32,
                    k.left as i32 as f32 - k.right as i32 as f32, // positive = turn left
                    k.deadman,
                )
            }
            Mode::Gamepad => (i.pad.ly, -i.pad.lx, i.pad.connected && i.pad.deadman),
        };
        let (tier, max) = TIERS[i.tier];
        let (linear, angular) = if deadman { (lin * max, ang * max) } else { (0.0, 0.0) };
        ControlStatus {
            mode: i.mode,
            tier,
            tier_index: i.tier,
            deadman,
            pad_connected: i.pad.connected,
            linear,
            angular,
            max_speed: max,
        }
    }

    pub fn start(&self, handle: AppHandle) {
        // 20 Hz command loop. Zeros are sent too, so the robot always hears from us.
        let hub = self.clone();
        tauri::async_runtime::spawn(async move {
            let mut tick = tokio::time::interval(Duration::from_millis(50));
            let mut n: u32 = 0;
            let mut seq: u32 = 0;
            loop {
                tick.tick().await;
                n = n.wrapping_add(1);
                let st = hub.compute();
                hub.link.send(GuiCommand::Drive { linear: st.linear, angular: st.angular });
                if n % 2 == 0 {
                    // 10 Hz heartbeat, and 10 Hz status for the UI.
                    seq = seq.wrapping_add(1);
                    hub.link.send(GuiCommand::Heartbeat { seq });
                    let _ = handle.emit("control://status", &st);
                }
            }
        });

        // Gamepad polling on its own thread (created there, since the library handle may not be Send).
        let hub = self.clone();
        std::thread::spawn(move || {
            use gilrs::{Axis, Button, Event, EventType, Gilrs};
            let mut gilrs = match Gilrs::new() {
                Ok(g) => g,
                Err(_) => return, // no gamepad support on this machine: keyboard still works
            };
            loop {
                while let Some(Event { event, .. }) = gilrs.next_event() {
                    if let EventType::ButtonPressed(b, _) = event {
                        match b {
                            Button::East => hub.link.send(GuiCommand::EStop),        // B: emergency stop, any mode
                            Button::Start => hub.link.send(GuiCommand::ClearEStop),  // Start: release
                            Button::DPadUp => hub.tier_delta(1),
                            Button::DPadDown => hub.tier_delta(-1),
                            _ => {}
                        }
                    }
                }
                let mut pad = Pad::default();
                if let Some((_, g)) = gilrs.gamepads().find(|(_, g)| g.is_connected()) {
                    pad.connected = true;
                    pad.lx = deadzone(g.value(Axis::LeftStickX));
                    pad.ly = deadzone(g.value(Axis::LeftStickY));
                    pad.deadman = g.is_pressed(Button::LeftTrigger); // LB
                }
                hub.inner.lock().unwrap().pad = pad;
                std::thread::sleep(Duration::from_millis(5));
            }
        });
    }
}
