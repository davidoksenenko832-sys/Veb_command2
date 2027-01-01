import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import Redis from "ioredis";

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
