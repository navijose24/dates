import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const DB_PATH = path.join(DATA_DIR, 'calendar.db');

fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
  CREATE TABLE IF NOT EXISTS day_entries (
    date TEXT PRIMARY KEY,
    note TEXT NOT NULL DEFAULT '',
    label TEXT NOT NULL DEFAULT '',
    is_cut INTEGER NOT NULL DEFAULT 0,
    cut_style TEXT NOT NULL DEFAULT 'cross',
    stamp TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS drawings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    date TEXT NOT NULL,
    color TEXT NOT NULL DEFAULT '#1d1b18',
    width REAL NOT NULL DEFAULT 2.5,
    tool TEXT NOT NULL DEFAULT 'pen',
    points_json TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_drawings_date ON drawings(date);

  CREATE TABLE IF NOT EXISTS reminders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    date TEXT NOT NULL,
    time TEXT NOT NULL DEFAULT '',
    title TEXT NOT NULL,
    details TEXT NOT NULL DEFAULT '',
    done INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_reminders_date ON reminders(date);

  CREATE TABLE IF NOT EXISTS countdowns (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    target_date TEXT NOT NULL,
    target_time TEXT NOT NULL DEFAULT '00:00',
    title TEXT NOT NULL,
    color TEXT NOT NULL DEFAULT '#c2594a',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS preferences (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
`);

// Seed default preferences if absent
const insertPref = db.prepare('INSERT OR IGNORE INTO preferences (key, value) VALUES (?, ?)');
insertPref.run('motion_mode', 'full');
insertPref.run('desk_theme', 'forest');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 2 * 1024 * 1024) {
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function isValidDate(str) {
  return typeof str === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(str);
}

function getMonthPayload(year, month) {
  const ymPrefix = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-%`;
  const yearPrefix = `${String(year).padStart(4, '0')}-%`;

  const entries = db
    .prepare('SELECT date, note, label, is_cut, cut_style, stamp, updated_at FROM day_entries WHERE date LIKE ?')
    .all(ymPrefix);

  const drawingsRaw = db
    .prepare('SELECT id, date, color, width, tool, points_json FROM drawings WHERE date LIKE ? ORDER BY id ASC')
    .all(ymPrefix);
  const drawings = drawingsRaw.map((row) => ({
    id: row.id,
    date: row.date,
    color: row.color,
    width: row.width,
    tool: row.tool,
    points: JSON.parse(row.points_json),
  }));

  const reminders = db
    .prepare('SELECT id, date, time, title, details, done, created_at FROM reminders WHERE date LIKE ? ORDER BY done ASC, time ASC, id ASC')
    .all(ymPrefix);

  const upcomingReminders = db
    .prepare('SELECT id, date, time, title, details, done FROM reminders WHERE done = 0 ORDER BY date ASC, time ASC, id ASC LIMIT 30')
    .all();

  const countdowns = db
    .prepare('SELECT id, target_date, target_time, title, color, created_at FROM countdowns ORDER BY target_date ASC, id ASC')
    .all();

  // Summarize activity per month (1..12) for the wooden folder box tabs
  const monthSummaries = Array.from({ length: 12 }, (_, i) => ({
    month: i + 1,
    notes: 0,
    cuts: 0,
    drawings: 0,
    reminders: 0,
    countdowns: 0,
  }));

  const entryCounts = db
    .prepare(
      `SELECT substr(date, 6, 2) AS m,
              SUM(CASE WHEN trim(note) != '' OR trim(label) != '' OR trim(stamp) != '' THEN 1 ELSE 0 END) AS notes,
              SUM(CASE WHEN is_cut = 1 THEN 1 ELSE 0 END) AS cuts
       FROM day_entries WHERE date LIKE ? GROUP BY m`
    )
    .all(yearPrefix);
  for (const row of entryCounts) {
    const idx = Number(row.m) - 1;
    if (idx >= 0 && idx < 12) {
      monthSummaries[idx].notes = Number(row.notes || 0);
      monthSummaries[idx].cuts = Number(row.cuts || 0);
    }
  }

  const drawCounts = db
    .prepare(`SELECT substr(date, 6, 2) AS m, COUNT(DISTINCT date) AS cnt FROM drawings WHERE date LIKE ? GROUP BY m`)
    .all(yearPrefix);
  for (const row of drawCounts) {
    const idx = Number(row.m) - 1;
    if (idx >= 0 && idx < 12) monthSummaries[idx].drawings = Number(row.cnt || 0);
  }

  const remCounts = db
    .prepare(`SELECT substr(date, 6, 2) AS m, COUNT(*) AS cnt FROM reminders WHERE date LIKE ? AND done = 0 GROUP BY m`)
    .all(yearPrefix);
  for (const row of remCounts) {
    const idx = Number(row.m) - 1;
    if (idx >= 0 && idx < 12) monthSummaries[idx].reminders = Number(row.cnt || 0);
  }

  const cdCounts = db
    .prepare(`SELECT substr(target_date, 6, 2) AS m, COUNT(*) AS cnt FROM countdowns WHERE target_date LIKE ? GROUP BY m`)
    .all(yearPrefix);
  for (const row of cdCounts) {
    const idx = Number(row.m) - 1;
    if (idx >= 0 && idx < 12) monthSummaries[idx].countdowns = Number(row.cnt || 0);
  }

  const prefsRows = db.prepare('SELECT key, value FROM preferences').all();
  const preferences = Object.fromEntries(prefsRows.map((r) => [r.key, r.value]));

  return {
    year,
    month,
    entries,
    drawings,
    reminders,
    upcomingReminders,
    countdowns,
    monthSummaries,
    preferences,
  };
}

function serveStatic(res, pathname) {
  const safePath = path.normalize(pathname === '/' ? '/index.html' : pathname).replace(/^(\.\.[/\\])+/, '');
  const fullPath = path.join(PUBLIC_DIR, safePath);
  if (!fullPath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  fs.readFile(fullPath, (err, content) => {
    if (err) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    const ext = path.extname(fullPath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(content);
  });
}

export function createAppServer() {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = url.pathname;

    try {
      if (req.method === 'GET' && pathname === '/api/health') {
        return sendJson(res, 200, { ok: true, db: DB_PATH });
      }

      if (req.method === 'GET' && pathname === '/api/month') {
        const now = new Date();
        const year = Number(url.searchParams.get('year')) || now.getFullYear();
        const month = Number(url.searchParams.get('month')) || now.getMonth() + 1;
        if (year < 1970 || year > 2100 || month < 1 || month > 12) {
          return sendJson(res, 400, { error: 'Invalid year or month' });
        }
        return sendJson(res, 200, getMonthPayload(year, month));
      }

      if (req.method === 'PUT' && pathname.startsWith('/api/day/')) {
        const date = decodeURIComponent(pathname.slice('/api/day/'.length));
        if (!isValidDate(date)) return sendJson(res, 400, { error: 'Invalid date' });

        const body = await readJsonBody(req);
        const existing = db.prepare('SELECT * FROM day_entries WHERE date = ?').get(date) || {
          date,
          note: '',
          label: '',
          is_cut: 0,
          cut_style: 'cross',
          stamp: '',
        };

        const note = typeof body.note === 'string' ? body.note : existing.note;
        const label = typeof body.label === 'string' ? body.label : existing.label;
        const isCut = body.is_cut !== undefined ? (body.is_cut ? 1 : 0) : existing.is_cut;
        const cutStyle = ['cross', 'slash', 'tear'].includes(body.cut_style) ? body.cut_style : existing.cut_style;
        const stamp = typeof body.stamp === 'string' ? body.stamp : existing.stamp;

        db.prepare(
          `INSERT INTO day_entries (date, note, label, is_cut, cut_style, stamp, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
           ON CONFLICT(date) DO UPDATE SET
             note = excluded.note,
             label = excluded.label,
             is_cut = excluded.is_cut,
             cut_style = excluded.cut_style,
             stamp = excluded.stamp,
             updated_at = datetime('now')`
        ).run(date, note, label, isCut, cutStyle, stamp);

        const updated = db.prepare('SELECT * FROM day_entries WHERE date = ?').get(date);
        return sendJson(res, 200, { entry: updated });
      }

      if (req.method === 'POST' && pathname === '/api/drawings') {
        const body = await readJsonBody(req);
        if (!isValidDate(body.date)) return sendJson(res, 400, { error: 'Invalid date' });
        if (!Array.isArray(body.points) || body.points.length === 0) {
          return sendJson(res, 400, { error: 'Points array required' });
        }
        const color = typeof body.color === 'string' ? body.color : '#1d1b18';
        const width = Number(body.width) > 0 ? Number(body.width) : 2.5;
        const tool = typeof body.tool === 'string' ? body.tool : 'pen';
        const info = db
          .prepare('INSERT INTO drawings (date, color, width, tool, points_json) VALUES (?, ?, ?, ?, ?)')
          .run(body.date, color, width, tool, JSON.stringify(body.points));
        return sendJson(res, 201, {
          drawing: {
            id: Number(info.lastInsertRowid),
            date: body.date,
            color,
            width,
            tool,
            points: body.points,
          },
        });
      }

      if (req.method === 'DELETE' && pathname.startsWith('/api/drawings/day/')) {
        const date = decodeURIComponent(pathname.slice('/api/drawings/day/'.length));
        if (!isValidDate(date)) return sendJson(res, 400, { error: 'Invalid date' });
        const info = db.prepare('DELETE FROM drawings WHERE date = ?').run(date);
        return sendJson(res, 200, { deleted: info.changes });
      }

      if (req.method === 'DELETE' && pathname.startsWith('/api/drawings/')) {
        const id = Number(pathname.slice('/api/drawings/'.length));
        if (!Number.isInteger(id)) return sendJson(res, 400, { error: 'Invalid id' });
        const info = db.prepare('DELETE FROM drawings WHERE id = ?').run(id);
        return sendJson(res, 200, { deleted: info.changes });
      }

      if (req.method === 'POST' && pathname === '/api/reminders') {
        const body = await readJsonBody(req);
        if (!isValidDate(body.date)) return sendJson(res, 400, { error: 'Invalid date' });
        const title = typeof body.title === 'string' ? body.title.trim() : '';
        if (!title) return sendJson(res, 400, { error: 'Title is required' });
        const time = typeof body.time === 'string' ? body.time : '';
        const details = typeof body.details === 'string' ? body.details : '';
        const info = db
          .prepare('INSERT INTO reminders (date, time, title, details) VALUES (?, ?, ?, ?)')
          .run(body.date, time, title, details);
        const created = db.prepare('SELECT * FROM reminders WHERE id = ?').get(Number(info.lastInsertRowid));
        return sendJson(res, 201, { reminder: created });
      }

      if (req.method === 'PATCH' && pathname.startsWith('/api/reminders/')) {
        const id = Number(pathname.slice('/api/reminders/'.length));
        if (!Number.isInteger(id)) return sendJson(res, 400, { error: 'Invalid id' });
        const existing = db.prepare('SELECT * FROM reminders WHERE id = ?').get(id);
        if (!existing) return sendJson(res, 404, { error: 'Not found' });
        const body = await readJsonBody(req);
        const done = body.done !== undefined ? (body.done ? 1 : 0) : existing.done;
        const title = typeof body.title === 'string' && body.title.trim() ? body.title.trim() : existing.title;
        const time = typeof body.time === 'string' ? body.time : existing.time;
        const details = typeof body.details === 'string' ? body.details : existing.details;
        db.prepare('UPDATE reminders SET done = ?, title = ?, time = ?, details = ? WHERE id = ?').run(
          done,
          title,
          time,
          details,
          id
        );
        const updated = db.prepare('SELECT * FROM reminders WHERE id = ?').get(id);
        return sendJson(res, 200, { reminder: updated });
      }

      if (req.method === 'DELETE' && pathname.startsWith('/api/reminders/')) {
        const id = Number(pathname.slice('/api/reminders/'.length));
        if (!Number.isInteger(id)) return sendJson(res, 400, { error: 'Invalid id' });
        const info = db.prepare('DELETE FROM reminders WHERE id = ?').run(id);
        return sendJson(res, 200, { deleted: info.changes });
      }

      if (req.method === 'POST' && pathname === '/api/countdowns') {
        const body = await readJsonBody(req);
        if (!isValidDate(body.target_date)) return sendJson(res, 400, { error: 'Invalid target_date' });
        const title = typeof body.title === 'string' ? body.title.trim() : '';
        if (!title) return sendJson(res, 400, { error: 'Title is required' });
        const targetTime = typeof body.target_time === 'string' && body.target_time ? body.target_time : '09:00';
        const color = typeof body.color === 'string' && body.color ? body.color : '#c2594a';
        const info = db
          .prepare('INSERT INTO countdowns (target_date, target_time, title, color) VALUES (?, ?, ?, ?)')
          .run(body.target_date, targetTime, title, color);
        const created = db.prepare('SELECT * FROM countdowns WHERE id = ?').get(Number(info.lastInsertRowid));
        return sendJson(res, 201, { countdown: created });
      }

      if (req.method === 'DELETE' && pathname.startsWith('/api/countdowns/')) {
        const id = Number(pathname.slice('/api/countdowns/'.length));
        if (!Number.isInteger(id)) return sendJson(res, 400, { error: 'Invalid id' });
        const info = db.prepare('DELETE FROM countdowns WHERE id = ?').run(id);
        return sendJson(res, 200, { deleted: info.changes });
      }

      if (req.method === 'PUT' && pathname === '/api/preferences') {
        const body = await readJsonBody(req);
        const upsert = db.prepare(
          'INSERT INTO preferences (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
        );
        if (['full', 'subtle', 'off'].includes(body.motion_mode)) {
          upsert.run('motion_mode', body.motion_mode);
        }
        if (['forest', 'cream', 'slate'].includes(body.desk_theme)) {
          upsert.run('desk_theme', body.desk_theme);
        }
        const prefsRows = db.prepare('SELECT key, value FROM preferences').all();
        return sendJson(res, 200, { preferences: Object.fromEntries(prefsRows.map((r) => [r.key, r.value])) });
      }

      if (req.method === 'GET') {
        return serveStatic(res, pathname);
      }

      sendJson(res, 404, { error: 'Not found' });
    } catch (err) {
      sendJson(res, 500, { error: err?.message || 'Internal server error' });
    }
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const PORT = Number(process.env.PORT) || 3456;
  const HOST = process.env.HOST || '0.0.0.0';
  const server = createAppServer();
  server.listen(PORT, HOST, () => {
    console.log(`PaperDesk Calendar running at http://${HOST}:${PORT}`);
  });
}
