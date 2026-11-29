mod db;

use db::LocalDb;
use serde_json::Value;
use std::sync::Mutex;
use tauri::{Manager, State};

struct DbState(Mutex<LocalDb>);

#[tauri::command]
fn node_upsert(state: State<DbState>, node: Value) -> Result<(), String> {
    state.0.lock().map_err(|e| e.to_string())?.node_upsert(&node)
}

#[tauri::command]
fn node_get(state: State<DbState>, workspace_id: &str, id: &str) -> Result<Option<Value>, String> {
    state.0.lock().map_err(|e| e.to_string())?.node_get(workspace_id, id)
}

#[tauri::command]
fn nodes_list(state: State<DbState>, workspace_id: &str) -> Result<Vec<Value>, String> {
    state.0.lock().map_err(|e| e.to_string())?.nodes_list(workspace_id)
}

#[tauri::command]
fn edge_upsert(state: State<DbState>, edge: Value) -> Result<(), String> {
    state.0.lock().map_err(|e| e.to_string())?.edge_upsert(&edge)
}

#[tauri::command]
fn edge_get(state: State<DbState>, workspace_id: &str, id: &str) -> Result<Option<Value>, String> {
    state.0.lock().map_err(|e| e.to_string())?.edge_get(workspace_id, id)
}

#[tauri::command]
fn edges_list(state: State<DbState>, workspace_id: &str) -> Result<Vec<Value>, String> {
    state.0.lock().map_err(|e| e.to_string())?.edges_list(workspace_id)
}

#[tauri::command]
fn outbox_append(
    state: State<DbState>,
    workspace_id: &str,
    kind: &str,
    hlc_timestamp: &str,
    payload: Value,
) -> Result<i64, String> {
    state.0.lock().map_err(|e| e.to_string())?.outbox_append(
        workspace_id,
        kind,
        hlc_timestamp,
        &payload,
    )
}

#[tauri::command]
fn outbox_pending(
    state: State<DbState>,
    workspace_id: &str,
    limit: i64,
) -> Result<Vec<Value>, String> {
    state.0.lock().map_err(|e| e.to_string())?.outbox_pending(workspace_id, limit)
}

#[tauri::command]
fn outbox_mark_synced(state: State<DbState>, ids: Vec<i64>) -> Result<(), String> {
    state.0.lock().map_err(|e| e.to_string())?.outbox_mark_synced(&ids)
}

#[tauri::command]
fn cursor_get(state: State<DbState>, workspace_id: &str) -> Result<i64, String> {
    state.0.lock().map_err(|e| e.to_string())?.cursor_get(workspace_id)
}

#[tauri::command]
fn cursor_set(state: State<DbState>, workspace_id: &str, cursor: i64) -> Result<(), String> {
    state.0.lock().map_err(|e| e.to_string())?.cursor_set(workspace_id, cursor)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let dir = app
                .path()
                .app_local_data_dir()
                .map_err(|e| e.to_string())?;
            std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
            let db_path = dir.join("omnishape_local.db");
            let key = std::env::var("OMNISHAPE_DB_KEY")
                .unwrap_or_else(|_| "omnishape-dev-key".to_string());
            let db = LocalDb::open(&db_path, &key).map_err(|e| e.to_string())?;
            app.manage(DbState(Mutex::new(db)));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            node_upsert,
            node_get,
            nodes_list,
            edge_upsert,
            edge_get,
            edges_list,
            outbox_append,
            outbox_pending,
            outbox_mark_synced,
            cursor_get,
            cursor_set
        ])
        .run(tauri::generate_context!())
        .expect("error while running omnishape client");
}
