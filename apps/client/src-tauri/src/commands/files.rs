use std::fs;
use std::path::{Path, PathBuf};

const ALLOWED_TEXT_EXTENSIONS: &[&str] = &["csv", "json", "txt"];
const MAX_IMPORT_BYTES: u64 = 5 * 1024 * 1024; // 5 MB cap for imported config files

fn validate_extension(path: &Path, allowed: &[&str]) -> Result<(), String> {
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .ok_or_else(|| "Target file must include a valid extension.".to_string())?;

    if !allowed.iter().any(|item| *item == ext) {
        return Err(format!("Unsupported file extension '.{ext}'."));
    }
    Ok(())
}

fn ensure_safe_path(raw_path: &str) -> Result<PathBuf, String> {
    let trimmed = raw_path.trim();
    if trimmed.is_empty() {
        return Err("File path cannot be empty.".to_string());
    }
    let path = PathBuf::from(trimmed);
    if !path.is_absolute() {
        return Err("Only absolute user-selected paths are permitted.".to_string());
    }
    Ok(path)
}

#[tauri::command]
pub fn export_text_file(path: String, contents: String) -> Result<String, String> {
    let target = ensure_safe_path(&path)?;
    validate_extension(&target, ALLOWED_TEXT_EXTENSIONS)?;

    if let Some(parent) = target.parent() {
        if !parent.exists() {
            fs::create_dir_all(parent)
                .map_err(|err| format!("Unable to prepare export folder: {err}"))?;
        }
    }

    fs::write(&target, contents.as_bytes())
        .map_err(|err| format!("Failed to write export file: {err}"))?;

    Ok(target.to_string_lossy().to_string())
}

#[tauri::command]
pub fn import_json_file(path: String) -> Result<String, String> {
    let source = ensure_safe_path(&path)?;
    validate_extension(&source, &["json"])?;

    let meta = fs::metadata(&source)
        .map_err(|err| format!("Unable to read selected file metadata: {err}"))?;
    if !meta.is_file() {
        return Err("Selected target is not a regular file.".to_string());
    }
    if meta.len() > MAX_IMPORT_BYTES {
        return Err("Selected JSON file exceeds the 5 MB limit.".to_string());
    }

    let content =
        fs::read_to_string(&source).map_err(|err| format!("Failed to read JSON file: {err}"))?;

    // Validate JSON syntax before returning to the frontend
    let _: serde_json::Value =
        serde_json::from_str(&content).map_err(|err| format!("Invalid JSON file: {err}"))?;

    Ok(content)
}

#[tauri::command]
pub fn copy_database_backup(source_path: String, destination_path: String) -> Result<String, String> {
    let source = ensure_safe_path(&source_path)?;
    let destination = ensure_safe_path(&destination_path)?;

    validate_extension(&source, &["db"])?;
    validate_extension(&destination, &["db"])?;

    if !source.is_file() {
        return Err("Source SQLite backup file does not exist.".to_string());
    }

    fs::copy(&source, &destination)
        .map_err(|err| format!("Failed to copy SQLite backup: {err}"))?;

    Ok(destination.to_string_lossy().to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_relative_and_disallowed_extensions() {
        let rel = export_text_file("relative.csv".into(), "a,b".into());
        assert!(rel.is_err());

        let exe = export_text_file(
            std::env::temp_dir()
                .join("evil.exe")
                .to_string_lossy()
                .to_string(),
            "bad".into(),
        );
        assert!(exe.is_err());
    }

    #[test]
    fn exports_and_validates_json_files() {
        let dir = std::env::temp_dir().join("netwatch-tauri-file-test");
        let _ = fs::create_dir_all(&dir);
        let json_path = dir.join("sample.json");
        let path_str = json_path.to_string_lossy().to_string();

        let written = export_text_file(path_str.clone(), r#"{"ok":true}"#.into()).unwrap();
        assert_eq!(written, path_str);

        let loaded = import_json_file(path_str).unwrap();
        assert!(loaded.contains("\"ok\":true"));

        let _ = fs::remove_dir_all(&dir);
    }
}
