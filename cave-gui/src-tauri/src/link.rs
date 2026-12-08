//! The boundary between the GUI and "the robot".
//! `MockLink` implements it now; a `ZenohLink` will implement it later.
//! Nothing above this trait should know which one is in use.

use serde::{Deserialize, Serialize};
use tokio::sync::mpsc::UnboundedSender;

#[derive(Serialize, Clone, Copy, Debug, PartialEq)]
pub enum RobotState {
    Normal,
    LinkLost,
    Retracing,
    Stopped,
}

/// Everything the UI shows, in one message. Split into separate streams later
/// (telemetry / pose / lidar) when the Zenoh key schema is wired in.
#[derive(Serialize, Clone, Debug)]
pub struct Snapshot {
    pub state: RobotState,
    pub battery_pct: f32,
    pub battery_v: f32,
    pub motor_current_a: f32,
    pub temp_c: f32,
    pub cpu_pct: f32,
    pub payout_m: f32,
    pub total_m: f32,
    pub link_up: bool,
    pub latency_ms: f32,
    pub estop: bool,
    pub speed: f32,
    /// Milliseconds since the robot last heard from this console.
    pub cmd_age_ms: f32,
    /// True when the robot's own watchdog has stopped it for lack of commands.
    pub watchdog: bool,
}

#[derive(Deserialize, Debug)]
#[serde(tag = "kind")]
pub enum GuiCommand {
    Drive { linear: f32, angular: f32 },
    EStop,
    ClearEStop,
    Heartbeat { seq: u32 },
}

pub enum LinkEvent {
    Snapshot(Snapshot),
}

pub trait RobotLink: Send + Sync + 'static {
    /// Start producing events into `sink`. Called once.
    fn start(&self, sink: UnboundedSender<LinkEvent>);
    /// Send an operator command to the robot.
    fn send(&self, cmd: GuiCommand);
    /// Simulator-only console commands. Real links keep this default.
    fn sim(&self, _line: &str) -> Result<String, String> {
        Err("This link is not simulated.".into())
    }
}
