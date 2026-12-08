mod control;
mod link;
mod mock;

use control::{ControlHub, Keys, Mode};
use link::{GuiCommand, LinkEvent, RobotLink};
use std::sync::Arc;
use tauri::{Emitter, Manager, State};

struct AppLink(Arc<dyn RobotLink>);

#[tauri::command]
fn send_command(link: State<AppLink>, cmd: GuiCommand) {
    link.0.send(cmd);
}

#[tauri::command]
fn sim_command(link: State<AppLink>, line: String) -> Result<String, String> {
    link.0.sim(&line)
}

#[tauri::command]
fn set_keys(hub: State<ControlHub>, keys: Keys) {
    hub.set_keys(keys);
}

#[tauri::command]
fn set_mode(hub: State<ControlHub>, mode: Mode) {
    hub.set_mode(mode);
}

#[tauri::command]
fn toggle_mode(hub: State<ControlHub>) {
    hub.toggle_mode();
}

#[tauri::command]
fn tier_up(hub: State<ControlHub>) {
    hub.tier_delta(1);
}

#[tauri::command]
fn tier_down(hub: State<ControlHub>) {
    hub.tier_delta(-1);
}

pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            // The only place that chooses MockLink vs. a real link.
            let link: Arc<dyn RobotLink> = Arc::new(mock::MockLink::new());
            let (tx, mut rx) = tokio::sync::mpsc::unbounded_channel();
            link.start(tx);

            let handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                while let Some(ev) = rx.recv().await {
                    match ev {
                        LinkEvent::Snapshot(s) => {
                            let _ = handle.emit("robot://snapshot", s);
                        }
                    }
                }
            });

            let hub = ControlHub::new(link.clone());
            hub.start(app.handle().clone());
            app.manage(hub);
            app.manage(AppLink(link));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            send_command,
            sim_command,
            set_keys,
            set_mode,
            toggle_mode,
            tier_up,
            tier_down
        ])
        .run(tauri::generate_context!())
        .expect("error while running the Cave Robot Console");
}
