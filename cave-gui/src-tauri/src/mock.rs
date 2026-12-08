use crate::link::*;
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tokio::sync::mpsc::UnboundedSender;

struct Sim {
    state: RobotState,
    battery_pct: f32,
    payout_m: f32,
    total_m: f32,
    link_up: bool,
    estop: bool,
    linear: f32,
    angular: f32,
    t: f32,
    since_loss: f32,
    fault: bool,
    fault_heat: f32,
    cmd_block: bool,
    since_cmd: f32,
    watchdog: bool,
}

impl Sim {
    fn step(&mut self, dt: f32) {
        self.t += dt;
        // The robot's own safety net: no commands for 0.5 s means stop, whatever the GUI is doing.
        self.since_cmd += dt;
        self.watchdog = self.link_up && self.since_cmd > 0.5;
        if self.watchdog {
            self.linear = 0.0;
            self.angular = 0.0;
        }
        if !self.link_up {
            self.since_loss += dt;
            self.linear = 0.0;
            self.angular = 0.0;
            if self.state != RobotState::Stopped {
                if self.since_loss < 1.0 {
                    self.state = RobotState::LinkLost;
                } else if self.payout_m > 0.5 {
                    self.state = RobotState::Retracing;
                    self.payout_m = (self.payout_m - 0.8 * dt).max(0.0);
                } else {
                    self.state = RobotState::Stopped;
                }
            }
        } else if self.estop {
            self.state = RobotState::Stopped;
            self.linear = 0.0;
            self.angular = 0.0;
        } else {
            self.state = RobotState::Normal;
            self.payout_m = (self.payout_m + self.linear * dt).clamp(0.0, self.total_m);
        }
        let load = self.linear.abs() * 0.6 + self.angular.abs() * 0.2 + 0.05;
        self.battery_pct = (self.battery_pct - load * dt * 0.3).max(0.0);
        if self.fault {
            self.fault_heat = (self.fault_heat + 3.0 * dt).min(45.0);
        } else {
            self.fault_heat = (self.fault_heat - 2.0 * dt).max(0.0);
        }
    }

    fn snapshot(&self) -> Snapshot {
        let w = (self.t * 1.3).sin();
        Snapshot {
            state: self.state,
            battery_pct: self.battery_pct,
            battery_v: 18.0 + self.battery_pct * 0.06 + w * 0.02,
            motor_current_a: self.linear.abs() * 6.0 + self.angular.abs() * 2.0 + 0.4 + w.abs() * 0.2 + if self.fault { 9.0 } else { 0.0 },
            temp_c: 31.0 + self.linear.abs() * 9.0 + (self.t * 0.05).sin() * 0.5 + self.fault_heat,
            cpu_pct: 22.0 + (self.t * 0.7).sin() * 4.0,
            payout_m: self.payout_m,
            total_m: self.total_m,
            link_up: self.link_up,
            latency_ms: if self.link_up { 1.2 + w.abs() * 0.4 } else { 0.0 },
            estop: self.estop,
            speed: self.linear,
            cmd_age_ms: (self.since_cmd * 1000.0).min(9999.0),
            watchdog: self.watchdog,
        }
    }
}

pub struct MockLink {
    sim: Arc<Mutex<Sim>>,
}

impl MockLink {
    pub fn new() -> Self {
        Self {
            sim: Arc::new(Mutex::new(Sim {
                state: RobotState::Normal,
                battery_pct: 87.0,
                payout_m: 32.0,
                total_m: 150.0,
                link_up: true,
                estop: false,
                linear: 0.0,
                angular: 0.0,
                t: 0.0,
                since_loss: 0.0,
                fault: false,
                fault_heat: 0.0,
                cmd_block: false,
                since_cmd: 0.0,
                watchdog: false,
            })),
        }
    }
}

impl RobotLink for MockLink {
    fn start(&self, sink: UnboundedSender<LinkEvent>) {
        let sim = self.sim.clone();
        tauri::async_runtime::spawn(async move {
            let dt = 0.1_f32;
            let mut tick = tokio::time::interval(Duration::from_millis(100));
            loop {
                tick.tick().await;
                let snap = {
                    let mut s = sim.lock().unwrap();
                    s.step(dt);
                    s.snapshot()
                };
                if sink.send(LinkEvent::Snapshot(snap)).is_err() {
                    break;
                }
            }
        });
    }

    fn send(&self, cmd: GuiCommand) {
        let mut s = self.sim.lock().unwrap();
        match cmd {
            GuiCommand::Drive { linear, angular } => {
                if !s.link_up || s.cmd_block {
                    return;
                }
                s.since_cmd = 0.0;
                if !s.estop {
                    s.linear = linear.clamp(-1.0, 1.0);
                    s.angular = angular.clamp(-1.0, 1.0);
                }
            }
            GuiCommand::Heartbeat { .. } => {
                if s.link_up && !s.cmd_block {
                    s.since_cmd = 0.0;
                }
            }
            GuiCommand::EStop => {
                s.estop = true;
                s.linear = 0.0;
                s.angular = 0.0;
            }
            GuiCommand::ClearEStop => s.estop = false,
        }
    }

    fn sim(&self, line: &str) -> Result<String, String> {
        let mut parts = line.split_whitespace();
        let cmd = parts.next().ok_or("Empty command. Type help.")?;
        let arg: Option<f32> = parts.next().and_then(|a| a.parse().ok());
        let mut s = self.sim.lock().unwrap();
        match (cmd, arg) {
            ("link-loss", _) => {
                s.link_up = false;
                s.since_loss = 0.0;
                Ok("Tether dropped. Watch the robot decide whether to retrace.".into())
            }
            ("link-restore", _) => {
                s.link_up = true;
                Ok("Tether restored.".into())
            }
            ("battery", Some(v)) => {
                s.battery_pct = v.clamp(0.0, 100.0);
                Ok(format!("Battery set to {:.0}%.", s.battery_pct))
            }
            ("tether", Some(v)) => {
                let total = s.total_m;
                s.payout_m = v.clamp(0.0, total);
                Ok(format!("Tether paid out: {:.0} m.", s.payout_m))
            }
            ("tether-total", Some(v)) if v > 0.0 => {
                s.total_m = v;
                s.payout_m = s.payout_m.min(v);
                Ok(format!("Total tether length: {:.0} m.", v))
            }
            ("motor-fault", _) => {
                s.fault = true;
                Ok("Motor fault injected: current spikes and the motors heat up.".into())
            }
            ("motor-clear", _) => {
                s.fault = false;
                Ok("Motor fault cleared. Temperature will cool down.".into())
            }
            ("gui-freeze", _) => {
                s.cmd_block = true;
                Ok("Console commands blocked. The robot should stop itself within half a second.".into())
            }
            ("gui-resume", _) => {
                s.cmd_block = false;
                Ok("Console commands flowing again.".into())
            }
            ("help", _) => Ok(
                "link-loss | link-restore | battery <0-100> | tether <meters> | tether-total <meters> | motor-fault | motor-clear | gui-freeze | gui-resume".into(),
            ),
            _ => Err(format!("Unknown command or missing number: {line}. Type help.")),
        }
    }
}
