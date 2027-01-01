CREATE TABLE IF NOT EXISTS antifraud_kv (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS antifraud_kv_expiry_idx
  ON antifraud_kv (expires_at);

CREATE TABLE IF NOT EXISTS clusters (
  cluster_id TEXT PRIMARY KEY,
  spam_count INTEGER NOT NULL DEFAULT 0,
  banned INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS cluster_members (
  cluster_id TEXT NOT NULL,
  account_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (cluster_id, account_hash)
);

CREATE INDEX IF NOT EXISTS cluster_members_cluster_idx
  ON cluster_members (cluster_id);

CREATE TABLE IF NOT EXISTS audit_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at INTEGER NOT NULL,
  event_type TEXT NOT NULL,
  outcome TEXT NOT NULL,
  cluster_id TEXT,
  risk INTEGER,
  country TEXT,
  subject_hash TEXT
);

CREATE INDEX IF NOT EXISTS audit_events_created_idx
  ON audit_events (created_at);
