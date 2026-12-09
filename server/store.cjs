'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {DatabaseSync} = require('node:sqlite');
function openStore(filename, seed) {
  if (filename !== ':memory:') fs.mkdirSync(path.dirname(filename), {recursive: true, mode: 0o700});
  const db = new DatabaseSync(filename);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, role TEXT NOT NULL, created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), csrf TEXT NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS content (id INTEGER PRIMARY KEY CHECK(id=1), version INTEGER NOT NULL, json TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS tickets (id TEXT PRIMARY KEY, branch_id TEXT NOT NULL, ticket_number TEXT NOT NULL, ticket_date TEXT NOT NULL, json TEXT NOT NULL, reserved_request TEXT, invoice_id TEXT, UNIQUE(branch_id,ticket_number,ticket_date));
    CREATE TABLE IF NOT EXISTS requests (id TEXT PRIMARY KEY, branch_id TEXT NOT NULL, ticket_number TEXT NOT NULL, ticket_date TEXT NOT NULL, token_hash TEXT NOT NULL, status TEXT NOT NULL, json TEXT NOT NULL, UNIQUE(branch_id,ticket_number,ticket_date));
    CREATE TABLE IF NOT EXISTS contacts (id TEXT PRIMARY KEY, json TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY AUTOINCREMENT, actor TEXT, action TEXT NOT NULL, target TEXT, note TEXT, created_at TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS audit_target ON audit(target,id); CREATE INDEX IF NOT EXISTS requests_status ON requests(status);`);
  const columns = new Set(db.prepare('PRAGMA table_info(users)').all().map(c => c.name));
  for (const [name, type] of [['mfa_secret','TEXT'], ['mfa_pending','TEXT'], ['mfa_recovery','TEXT'], ['mfa_last_step','INTEGER NOT NULL DEFAULT -1'], ['disabled','INTEGER NOT NULL DEFAULT 0']]) {
    if (!columns.has(name)) db.exec(`ALTER TABLE users ADD COLUMN ${name} ${type}`);
  }
  if (!db.prepare('SELECT id FROM content WHERE id=1').get()) db.prepare('INSERT INTO content VALUES (1,1,?)').run(JSON.stringify(seed));
  // A process may stop after sending the provider request. Never retry issuance on restart.
  for (const row of db.prepare('SELECT id,json FROM requests').all()) {
    const request = JSON.parse(row.json);
    if (request.emailStatus === 'sending') {
      request.emailStatus = 'uncertain';
      db.prepare('UPDATE requests SET json=? WHERE id=?').run(JSON.stringify(request), row.id);
    }
  }
  for (const row of db.prepare("SELECT id,json FROM requests WHERE status='issuing'").all()) {
    const request = JSON.parse(row.json); request.status = 'pending_confirmation'; request.publicNote = 'La emisión está pendiente de confirmación; el equipo verificará el estado.';
    db.prepare('UPDATE requests SET status=?,json=? WHERE id=?').run(request.status, JSON.stringify(request), row.id);
  }
  return db;
}
module.exports = {openStore};
