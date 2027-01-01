import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import Redis from "ioredis";
import pg from "pg";

const { Pool } = pg;

export class Storage {
  async get(key) { throw new Error("Storage.get not implemented"); }
  async set(key, value) { throw new Error("Storage.set not implemented"); }
  async delete(key) { throw new Error("Storage.delete not implemented"); }
  async list(prefix) { throw new Error("Storage.list not implemented"); }
}

export class MemoryStorage extends Storage {
  constructor() { super(); this.values = new Map(); }
  async get(key) { return this.values.get(key) ?? null; }
  async set(key, value) { this.values.set(key, value); }
  async delete(key) { this.values.delete(key); }
  async list(prefix) {
    return [...this.values.entries()]
      .filter(([key]) => key.startsWith(prefix))
      .map(([, value]) => value);
  }
}

export class JsonSnapshotStorage extends MemoryStorage {
  constructor(filePath) {
    super();
    this.filePath = filePath;
  }

  async load() {
    try {
      const data = JSON.parse(await readFile(this.filePath, "utf8"));
      for (const [key, value] of Object.entries(data)) this.values.set(key, value);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }

  async set(key, value) {
    await super.set(key, value);
    await mkdir(path.dirname(this.filePath), { recursive: true });
    await writeFile(this.filePath, JSON.stringify(Object.fromEntries(this.values), null, 2));
  }

  async delete(key) {
    await super.delete(key);
    await mkdir(path.dirname(this.filePath), { recursive: true });
    await writeFile(this.filePath, JSON.stringify(Object.fromEntries(this.values), null, 2));
  }
}

export class RedisStorage extends Storage {
  constructor(url, prefix = "spyders:") {
    super();
    this.prefix = prefix;
    this.redis = new Redis(url);
  }

  key(key) { return `${this.prefix}${key}`; }
  async get(key) {
    const value = await this.redis.get(this.key(key));
    return value ? JSON.parse(value) : null;
  }
  async set(key, value) {
    await this.redis.set(this.key(key), JSON.stringify(value), "EX", 86400);
  }
  async delete(key) { await this.redis.del(this.key(key)); }
  async list(prefix) {
    const keys = await this.redis.keys(`${this.key(prefix)}*`);
    const values = await Promise.all(keys.map((key) => this.redis.get(key)));
    return values.filter(Boolean).map((value) => JSON.parse(value));
  }
  async close() { await this.redis.quit(); }
}

export class PostgresStorage extends Storage {
  constructor(connectionString, retentionDays = 30, pool) {
    super();
    if (!Number.isInteger(retentionDays) || retentionDays < 1 || retentionDays > 3650) {
      throw new Error("AUDIT_RETENTION_DAYS must be an integer between 1 and 3650");
    }
    this.pool = pool || new Pool({ connectionString, max: 5, connectionTimeoutMillis: 10000 });
    this.retentionDays = retentionDays;
  }

  async initialize() {
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS spyders_antifraud_kv (
        key text PRIMARY KEY,
        value jsonb NOT NULL,
        expires_at timestamptz NOT NULL DEFAULT (now() + interval '24 hours')
      )
    `);
    await this.pool.query(`
      CREATE INDEX IF NOT EXISTS spyders_antifraud_kv_expiry_idx
      ON spyders_antifraud_kv (expires_at)
    `);
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS spyders_antifraud_audit (
        id bigserial PRIMARY KEY,
        created_at timestamptz NOT NULL DEFAULT now(),
        event_type text NOT NULL,
        outcome text NOT NULL,
        cluster_id text,
        risk smallint,
        country char(2),
        subject_hash char(64)
      )
    `);
    await this.pool.query(`
      CREATE INDEX IF NOT EXISTS spyders_antifraud_audit_created_idx
      ON spyders_antifraud_audit (created_at)
    `);
    await this.cleanupAudit();
  }

  async get(key) {
    const result = await this.pool.query(
      "SELECT value FROM spyders_antifraud_kv WHERE key = $1 AND expires_at > now()",
      [key]
    );
    return result.rows[0]?.value ?? null;
  }

  async set(key, value) {
    await this.pool.query(
      `INSERT INTO spyders_antifraud_kv (key, value, expires_at)
       VALUES ($1, $2::jsonb, now() + interval '24 hours')
       ON CONFLICT (key) DO UPDATE
       SET value = EXCLUDED.value, expires_at = EXCLUDED.expires_at`,
      [key, JSON.stringify(value)]
    );
  }

  async delete(key) {
    await this.pool.query("DELETE FROM spyders_antifraud_kv WHERE key = $1", [key]);
  }

  async list(prefix) {
    const result = await this.pool.query(
      `SELECT value FROM spyders_antifraud_kv
       WHERE left(key, length($1)) = $1 AND expires_at > now()`,
      [prefix]
    );
    return result.rows.map((row) => row.value);
  }

  async appendAudit(event) {
    await this.pool.query(
      `INSERT INTO spyders_antifraud_audit
       (event_type, outcome, cluster_id, risk, country, subject_hash)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        event.eventType,
        event.outcome,
        event.clusterId || null,
        Number.isInteger(event.risk) ? event.risk : null,
        event.country || null,
        event.subjectHash || null
      ]
    );
  }

  async cleanupAudit() {
    await this.pool.query(
      "DELETE FROM spyders_antifraud_audit WHERE created_at < now() - ($1 * interval '1 day')",
      [this.retentionDays]
    );
    await this.pool.query(
      "DELETE FROM spyders_antifraud_kv WHERE expires_at <= now()"
    );
  }

  async close() { await this.pool.end(); }
}
