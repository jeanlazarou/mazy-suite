// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod mp3;

use mp3::{Changes, Mp3File};
use std::path::Path;
use tauri::Manager;

// Async: on the main thread, a big folder would freeze the window
#[tauri::command]
async fn read_directory(app: tauri::AppHandle, path: String) -> Result<Vec<Mp3File>, String> {
    let files = mp3::read_directory(Path::new(&path))?;
    // For the page to play them: only the folders opened, nothing else
    app.asset_protocol_scope().allow_directory(&path, false).map_err(|e| e.to_string())?;
    Ok(files)
}

#[tauri::command]
async fn update_file(path: String, changes: Changes) -> Result<(), String> {
    mp3::update_file(Path::new(&path), &changes)
}

#[tauri::command]
fn get_version() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}

fn main() {
    // mp3_metadata_updater_lib::run()
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_shell::init())
        .invoke_handler(tauri::generate_handler![
            read_directory,
            update_file,
            get_version
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
