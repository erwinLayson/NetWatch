use tauri::{
    menu::{Menu, MenuBuilder, MenuItemBuilder, PredefinedMenuItem, SubmenuBuilder},
    AppHandle, Emitter, Runtime,
};

pub const MENU_ACTION_EVENT: &str = "desktop://menu-action";

pub fn build_app_menu<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Menu<R>> {
    let export_devices = MenuItemBuilder::with_id("export-devices-csv", "Export Devices (CSV)...")
        .accelerator("CmdOrCtrl+E")
        .build(app)?;
    let export_report =
        MenuItemBuilder::with_id("export-report-json", "Export Network Report (JSON)...")
            .accelerator("CmdOrCtrl+Shift+E")
            .build(app)?;
    let print_view = MenuItemBuilder::with_id("print-view", "Print / Save as PDF...")
        .accelerator("CmdOrCtrl+P")
        .build(app)?;
    let quit_item = PredefinedMenuItem::quit(app, Some("Quit NetWatch"))?;

    let file_menu = SubmenuBuilder::new(app, "File")
        .item(&export_devices)
        .item(&export_report)
        .separator()
        .item(&print_view)
        .separator()
        .item(&quit_item)
        .build()?;

    let nav_wifi = MenuItemBuilder::with_id("nav:/", "WiFi & Router Discovery")
        .accelerator("CmdOrCtrl+0")
        .build(app)?;
    let nav_overview = MenuItemBuilder::with_id("nav:/overview", "Overview")
        .accelerator("CmdOrCtrl+1")
        .build(app)?;
    let nav_devices = MenuItemBuilder::with_id("nav:/devices", "Connected Devices")
        .accelerator("CmdOrCtrl+2")
        .build(app)?;
    let nav_monitoring = MenuItemBuilder::with_id("nav:/monitoring", "Network Monitoring")
        .accelerator("CmdOrCtrl+3")
        .build(app)?;
    let nav_bandwidth = MenuItemBuilder::with_id("nav:/bandwidth", "Bandwidth Analytics")
        .accelerator("CmdOrCtrl+4")
        .build(app)?;
    let nav_access = MenuItemBuilder::with_id("nav:/access-control", "Access Control")
        .accelerator("CmdOrCtrl+5")
        .build(app)?;
    let nav_events = MenuItemBuilder::with_id("nav:/events", "Network Events")
        .accelerator("CmdOrCtrl+6")
        .build(app)?;
    let nav_settings = MenuItemBuilder::with_id("nav:/settings", "Settings")
        .accelerator("CmdOrCtrl+7")
        .build(app)?;
    let toggle_theme = MenuItemBuilder::with_id("toggle-theme", "Toggle Light / Dark Theme")
        .accelerator("CmdOrCtrl+Shift+T")
        .build(app)?;

    let view_menu = SubmenuBuilder::new(app, "View")
        .item(&nav_wifi)
        .separator()
        .item(&nav_overview)
        .item(&nav_devices)
        .item(&nav_monitoring)
        .item(&nav_bandwidth)
        .item(&nav_access)
        .item(&nav_events)
        .item(&nav_settings)
        .separator()
        .item(&toggle_theme)
        .build()?;

    MenuBuilder::new(app)
        .item(&file_menu)
        .item(&view_menu)
        .build()
}

pub fn handle_menu_event<R: Runtime>(app: &AppHandle<R>, action_id: &str) {
    let _ = app.emit(MENU_ACTION_EVENT, action_id);
}
