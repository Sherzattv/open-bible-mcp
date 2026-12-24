// The database ships compressed; the first start unpacks it into the user's cache folder.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import zlib from 'node:zlib';

const PACKED = path.join(import.meta.dirname, '..', 'data', 'bible.sqlite.br');

function cacheDir() {
  if (process.env.OPEN_BIBLE_MCP_CACHE) return process.env.OPEN_BIBLE_MCP_CACHE;
  if (process.platform === 'win32' && process.env.LOCALAPPDATA) return path.join(process.env.LOCALAPPDATA, 'open-bible-mcp');
  return path.join(process.env.XDG_CACHE_HOME || path.join(os.homedir(), '.cache'), 'open-bible-mcp');
}

export function openDatabase() {
  const [major, minor] = process.versions.node.split('.').map(Number);
  if (major < 22 || (major === 22 && minor < 16)) throw new Error(`open-bible-mcp needs Node.js 22.16 or newer (this is ${process.versions.node}): older versions have no full-text search in their SQLite.`);
  const packed = fs.readFileSync(PACKED);
  const hash = crypto.createHash('sha256').update(packed).digest('hex').slice(0, 16);
  const dir = cacheDir();
  const file = path.join(dir, `bible-${hash}.sqlite`);
  if (!fs.existsSync(file)) {
    fs.mkdirSync(dir, { recursive: true });
    const temp = `${file}.${process.pid}.tmp`; // rename is atomic, so two servers can start at once
    fs.writeFileSync(temp, zlib.brotliDecompressSync(packed));
    fs.renameSync(temp, file);
  }
  const db = new DatabaseSync(file, { readOnly: true });
  const cache = new Map();
  const stmt = (sql) => cache.get(sql) ?? cache.set(sql, db.prepare(sql)).get(sql);
  return { all: (sql, ...args) => stmt(sql).all(...args), get: (sql, ...args) => stmt(sql).get(...args), close: () => db.close() };
}
