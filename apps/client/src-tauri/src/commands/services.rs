use serde::Serialize;
use std::net::{SocketAddr, TcpStream};
use std::process::Child;
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Manager, Runtime};

#[cfg(desktop)]
use std::path::PathBuf;
#[cfg(desktop)]
use std::process::{Command, Stdio};

#[cfg(all(desktop, target_os = "windows"))]
use std::os::windows::process::CommandExt;

#[cfg(all(desktop, target_os = "windows"))]
const CREATE_NO_WINDOW: u32 = 0x08000000;

const DEFAULT_API_PORT: u16 = 3001;

#[derive(Default)]
pub struct DesktopServiceState {
    server_child: Mutex<Option<Child>>,
    agent_child: Mutex<Option<Child>>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopRuntimeInfo {
    pub api_base_url: String,
    pub socket_url: String,
    pub backend_reachable: bool,
    pub managed_server_running: bool,
    pub managed_agent_running: bool,
    pub app_data_dir: String,
}

fn is_port_open(port: u16) -> bool {
    if cfg!(mobile) {
        return false;
    }
    let addr = SocketAddr::from(([127, 0, 0, 1], port));
    TcpStream::connect_timeout(&addr, Duration::from_millis(350)).is_ok()
}

#[cfg(desktop)]
fn locate_workspace_root() -> Option<PathBuf> {
    if let Ok(cwd) = std::env::current_dir() {
        for ancestor in cwd.ancestors() {
            if ancestor.join("pnpm-workspace.yaml").is_file() {
                return Some(ancestor.to_path_buf());
            }
        }
    }
    if let Ok(exe) = std::env::current_exe() {
        for ancestor in exe.ancestors() {
            if ancestor.join("pnpm-workspace.yaml").is_file() {
                return Some(ancestor.to_path_buf());
            }
        }
    }
    None
}

#[cfg(desktop)]
fn spawn_hidden_node(entry: &PathBuf, cwd: &PathBuf, db_path: &PathBuf) -> Result<Child, String> {
    let mut cmd = Command::new("node");
    cmd.arg(entry)
        .current_dir(cwd)
        .env("DATABASE_PATH", db_path)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());

    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);

    cmd.spawn()
        .map_err(|err| format!("Failed to start Node process ({}): {err}", entry.display()))
}

fn is_child_alive(slot: &Mutex<Option<Child>>) -> bool {
    if let Ok(mut guard) = slot.lock() {
        if let Some(child) = guard.as_mut() {
            return matches!(child.try_wait(), Ok(None));
        }
    }
    false
}

#[cfg(desktop)]
pub fn ensure_local_services_started<R: Runtime>(
    app: &AppHandle<R>,
    state: &DesktopServiceState,
) -> Result<bool, String> {
    if is_port_open(DEFAULT_API_PORT) {
        return Ok(true);
    }

    let Some(root) = locate_workspace_root() else {
        return Ok(false);
    };

    let server_entry = root.join("apps").join("server").join("dist").join("index.js");
    let agent_entry = root.join("apps").join("agent").join("dist").join("index.js");

    if !server_entry.is_file() {
        return Ok(false);
    }

    let db_path = root.join("database").join("netwatch.db");
    let _ = app.path().app_local_data_dir();

    if !is_child_alive(&state.server_child) {
        let child = spawn_hidden_node(&server_entry, &root, &db_path)?;
        if let Ok(mut guard) = state.server_child.lock() {
            *guard = Some(child);
        }
    }

    if agent_entry.is_file() && !is_child_alive(&state.agent_child) {
        if let Ok(child) = spawn_hidden_node(&agent_entry, &root, &db_path) {
            if let Ok(mut guard) = state.agent_child.lock() {
                *guard = Some(child);
            }
        }
    }

    Ok(true)
}

#[cfg(not(desktop))]
pub fn ensure_local_services_started<R: Runtime>(
    _app: &AppHandle<R>,
    _state: &DesktopServiceState,
) -> Result<bool, String> {
    Ok(false)
}

pub fn shutdown_managed_children(state: &DesktopServiceState) {
    if let Ok(mut guard) = state.agent_child.lock() {
        if let Some(mut child) = guard.take() {
            let _ = child.kill();
            let _ = child.wait();
        }
    }
    if let Ok(mut guard) = state.server_child.lock() {
        if let Some(mut child) = guard.take() {
            let _ = child.kill();
            let _ = child.wait();
        }
    }
}

#[tauri::command]
pub fn get_desktop_runtime_info<R: Runtime>(
    app: AppHandle<R>,
    state: tauri::State<'_, DesktopServiceState>,
) -> DesktopRuntimeInfo {
    let data_dir = app
        .path()
        .app_local_data_dir()
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_default();

    DesktopRuntimeInfo {
        api_base_url: format!("http://127.0.0.1:{DEFAULT_API_PORT}/api/v1"),
        socket_url: format!("http://127.0.0.1:{DEFAULT_API_PORT}"),
        backend_reachable: is_port_open(DEFAULT_API_PORT),
        managed_server_running: is_child_alive(&state.server_child),
        managed_agent_running: is_child_alive(&state.agent_child),
        app_data_dir: data_dir,
    }
}

#[tauri::command]
pub fn check_backend_health() -> bool {
    is_port_open(DEFAULT_API_PORT)
}

#[tauri::command]
pub fn start_local_services<R: Runtime>(
    app: AppHandle<R>,
    state: tauri::State<'_, DesktopServiceState>,
) -> Result<bool, String> {
    ensure_local_services_started(&app, &state)
}

#[tauri::command]
pub fn stop_local_services(state: tauri::State<'_, DesktopServiceState>) {
    shutdown_managed_children(&state);
}
