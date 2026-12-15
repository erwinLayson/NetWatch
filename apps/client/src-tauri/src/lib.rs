pub mod commands;
pub mod menu;
pub mod wifi;

use commands::services::DesktopServiceState;
use tauri::{Manager, RunEvent};

pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .manage(DesktopServiceState::default())
        .setup(|app| {
            let desktop_menu = menu::build_app_menu(app.handle())?;
            app.set_menu(desktop_menu)?;

            let handle = app.handle().clone();
            app.on_menu_event(move |_app, event| {
                menu::handle_menu_event(&handle, event.id().as_ref());
            });

            // Auto-start local backend/agent if available and not already listening
            let state = app.state::<DesktopServiceState>();
            let _ = commands::services::ensure_local_services_started(&app.handle(), &state);

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::files::export_text_file,
            commands::files::import_json_file,
            commands::files::copy_database_backup,
            commands::services::get_desktop_runtime_info,
            commands::services::check_backend_health,
            commands::services::start_local_services,
            commands::services::stop_local_services,
            commands::wifi::scan_wifi_networks,
            commands::wifi::detect_local_network_interfaces,
        ])
        .build(tauri::generate_context!())
        .expect("error while building NetWatch desktop application");

    app.run(|app_handle, event| {
        if let RunEvent::Exit = event {
            let state = app_handle.state::<DesktopServiceState>();
            commands::services::shutdown_managed_children(&state);
        }
    });
}
