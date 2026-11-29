use rusqlite::{params, Connection};
use serde_json::Value;
use std::path::Path;

/// Local-first store: omnishape_local.db (WAL + SQLCipher).
/// Graph payloads are kept as canonical JSON plus index columns used by sync.
const SCHEMA: &str = "
CREATE TABLE IF NOT EXISTS local_nodes (
    workspace_id    TEXT    NOT NULL,
    id              TEXT    NOT NULL,
    hlc_timestamp   TEXT    NOT NULL,
    server_sequence INTEGER,
    is_deleted      INTEGER NOT NULL DEFAULT 0,
    payload         TEXT    NOT NULL,
    PRIMARY KEY (workspace_id, id)
);
CREATE TABLE IF NOT EXISTS local_edges (
    workspace_id    TEXT    NOT NULL,
    id              TEXT    NOT NULL,
    hlc_timestamp   TEXT    NOT NULL,
    server_sequence INTEGER,
    is_deleted      INTEGER NOT NULL DEFAULT 0,
    payload         TEXT    NOT NULL,
    PRIMARY KEY (workspace_id, id)
);
CREATE TABLE IF NOT EXISTS outbox_entries (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    workspace_id  TEXT    NOT NULL,
    kind          TEXT    NOT NULL CHECK (kind IN ('NODE', 'EDGE')),
    hlc_timestamp TEXT    NOT NULL,
    payload       TEXT    NOT NULL,
    created_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    synced        INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS sync_state (
    workspace_id TEXT    PRIMARY KEY,
    cursor       INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_outbox_pending ON outbox_entries (workspace_id, synced, id);
CREATE INDEX IF NOT EXISTS idx_local_nodes_hlc ON local_nodes (workspace_id, hlc_timestamp);
";

pub struct LocalDb {
    conn: Connection,
}

fn str_field<'a>(v: &'a Value, key: &str) -> Result<&'a str, String> {
    v.get(key)
        .and_then(Value::as_str)
        .ok_or_else(|| format!("payload is missing string field '{key}'"))
}

impl LocalDb {
    pub fn open(path: &Path, key: &str) -> Result<Self, String> {
        let conn = Connection::open(path).map_err(|e| e.to_string())?;
        conn.pragma_update(None, "key", key).map_err(|e| e.to_string())?;
        conn.pragma_update(None, "journal_mode", "WAL")
            .map_err(|e| e.to_string())?;
        conn.pragma_update(None, "synchronous", "NORMAL")
            .map_err(|e| e.to_string())?;
        conn.pragma_update(None, "foreign_keys", true)
            .map_err(|e| e.to_string())?;
        conn.execute_batch(SCHEMA).map_err(|e| e.to_string())?;
        Ok(Self { conn })
    }

    fn upsert(&self, table: &str, payload: &Value) -> Result<(), String> {
        let workspace_id = str_field(payload, "workspaceId")?;
        let id = str_field(payload, "id")?;
        let hlc = str_field(payload, "hlcTimestamp")?;
        let deleted = payload
            .get("isDeleted")
            .and_then(Value::as_bool)
            .unwrap_or(false);
        let seq = payload.get("serverSequence").and_then(Value::as_i64);
        let sql = format!(
            "INSERT INTO {table} (workspace_id, id, hlc_timestamp, server_sequence, is_deleted, payload)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)
             ON CONFLICT (workspace_id, id) DO UPDATE SET
               hlc_timestamp   = excluded.hlc_timestamp,
               server_sequence = excluded.server_sequence,
               is_deleted      = excluded.is_deleted,
               payload         = excluded.payload"
        );
        self.conn
            .execute(
                &sql,
                params![workspace_id, id, hlc, seq, deleted as i64, payload.to_string()],
            )
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    fn get(&self, table: &str, workspace_id: &str, id: &str) -> Result<Option<Value>, String> {
        let sql = format!("SELECT payload FROM {table} WHERE workspace_id = ?1 AND id = ?2");
        let mut stmt = self.conn.prepare(&sql).map_err(|e| e.to_string())?;
        let mut rows = stmt
            .query_map(params![workspace_id, id], |r| r.get::<_, String>(0))
            .map_err(|e| e.to_string())?;
        match rows.next() {
            Some(Ok(json)) => serde_json::from_str(&json)
                .map(Some)
                .map_err(|e| e.to_string()),
            Some(Err(e)) => Err(e.to_string()),
            None => Ok(None),
        }
    }

    fn list(&self, table: &str, workspace_id: &str) -> Result<Vec<Value>, String> {
        let sql = format!(
            "SELECT payload FROM {table} WHERE workspace_id = ?1 AND is_deleted = 0"
        );
        let mut stmt = self.conn.prepare(&sql).map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![workspace_id], |r| r.get::<_, String>(0))
            .map_err(|e| e.to_string())?;
        let mut out = Vec::new();
        for row in rows {
            let json = row.map_err(|e| e.to_string())?;
            out.push(serde_json::from_str(&json).map_err(|e| e.to_string())?);
        }
        Ok(out)
    }

    pub fn node_upsert(&self, node: &Value) -> Result<(), String> {
        self.upsert("local_nodes", node)
    }

    pub fn node_get(&self, workspace_id: &str, id: &str) -> Result<Option<Value>, String> {
        self.get("local_nodes", workspace_id, id)
    }

    pub fn nodes_list(&self, workspace_id: &str) -> Result<Vec<Value>, String> {
        self.list("local_nodes", workspace_id)
    }

    pub fn edge_upsert(&self, edge: &Value) -> Result<(), String> {
        self.upsert("local_edges", edge)
    }

    pub fn edge_get(&self, workspace_id: &str, id: &str) -> Result<Option<Value>, String> {
        self.get("local_edges", workspace_id, id)
    }

    pub fn edges_list(&self, workspace_id: &str) -> Result<Vec<Value>, String> {
        self.list("local_edges", workspace_id)
    }

    pub fn outbox_append(
        &self,
        workspace_id: &str,
        kind: &str,
        hlc_timestamp: &str,
        payload: &Value,
    ) -> Result<i64, String> {
        self.conn
            .execute(
                "INSERT INTO outbox_entries (workspace_id, kind, hlc_timestamp, payload)
                 VALUES (?1, ?2, ?3, ?4)",
                params![workspace_id, kind, hlc_timestamp, payload.to_string()],
            )
            .map_err(|e| e.to_string())?;
        Ok(self.conn.last_insert_rowid())
    }

    pub fn outbox_pending(&self, workspace_id: &str, limit: i64) -> Result<Vec<Value>, String> {
        let mut stmt = self
            .conn
            .prepare(
                "SELECT id, kind, hlc_timestamp, payload FROM outbox_entries
                 WHERE workspace_id = ?1 AND synced = 0 ORDER BY id LIMIT ?2",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![workspace_id, limit], |r| {
                Ok((
                    r.get::<_, i64>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, String>(3)?,
                ))
            })
            .map_err(|e| e.to_string())?;
        let mut out = Vec::new();
        for row in rows {
            let (id, kind, hlc, json) = row.map_err(|e| e.to_string())?;
            out.push(serde_json::json!({
                "id": id,
                "kind": kind,
                "hlcTimestamp": hlc,
                "payload": serde_json::from_str::<Value>(&json).map_err(|e| e.to_string())?,
            }));
        }
        Ok(out)
    }

    pub fn outbox_mark_synced(&self, ids: &[i64]) -> Result<(), String> {
        let mut stmt = self
            .conn
            .prepare("UPDATE outbox_entries SET synced = 1 WHERE id = ?1")
            .map_err(|e| e.to_string())?;
        for id in ids {
            stmt.execute(params![id]).map_err(|e| e.to_string())?;
        }
        Ok(())
    }

    pub fn cursor_get(&self, workspace_id: &str) -> Result<i64, String> {
        let mut stmt = self
            .conn
            .prepare("SELECT cursor FROM sync_state WHERE workspace_id = ?1")
            .map_err(|e| e.to_string())?;
        let mut rows = stmt
            .query_map(params![workspace_id], |r| r.get::<_, i64>(0))
            .map_err(|e| e.to_string())?;
        Ok(rows.next().transpose().map_err(|e| e.to_string())?.unwrap_or(0))
    }

    pub fn cursor_set(&self, workspace_id: &str, cursor: i64) -> Result<(), String> {
        self.conn
            .execute(
                "INSERT INTO sync_state (workspace_id, cursor) VALUES (?1, ?2)
                 ON CONFLICT (workspace_id) DO UPDATE SET cursor = excluded.cursor",
                params![workspace_id, cursor],
            )
            .map_err(|e| e.to_string())?;
        Ok(())
    }
}
