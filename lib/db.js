const sqlite3 = require('sqlite3');

const STATUSES = ['In progress', 'User', 'Rooted', 'Parked'];
const DIFFICULTIES = ['', 'Very easy', 'Easy', 'Medium', 'Hard', 'Insane'];
const BOX_FIELDS = ['name', 'platform', 'difficulty', 'ip', 'os', 'status', 'skills', 'notes', 'secrets', 'retired'];
const STEP_FIELDS = ['title', 'body', 'commands'];

/** Promise wrapper around one SQLite connection. */
class Store {
  static async open(file) {
    const store = new Store();
    await new Promise((resolve, reject) => {
      store.db = new sqlite3.Database(file, (err) => (err ? reject(err) : resolve()));
    });
    await store.run('PRAGMA foreign_keys = ON');
    await store.run(`CREATE TABLE IF NOT EXISTS boxes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      platform TEXT,
      difficulty TEXT,
      ip TEXT,
      os TEXT,
      status TEXT DEFAULT 'In progress',
      notes TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);
    // Databases made by the first prototype don't have these columns yet.
    const existing = (await store.all('PRAGMA table_info(boxes)')).map((column) => column.name);
    for (const [column, type] of [['skills', 'TEXT'], ['secrets', 'TEXT'], ['retired', 'INTEGER DEFAULT 0']]) {
      if (!existing.includes(column)) await store.run(`ALTER TABLE boxes ADD COLUMN ${column} ${type}`);
    }
    await store.run(`CREATE TABLE IF NOT EXISTS steps (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      box_id INTEGER NOT NULL REFERENCES boxes(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      body TEXT,
      commands TEXT
    )`);
    return store;
  }

  run(sql, params = []) {
    return new Promise((resolve, reject) => {
      this.db.run(sql, params, function done(err) {
        if (err) reject(err);
        else resolve({ id: this.lastID, changes: this.changes });
      });
    });
  }

  all(sql, params = []) {
    return new Promise((resolve, reject) => {
      this.db.all(sql, params, (err, rows) => (err ? reject(err) : resolve(rows)));
    });
  }

  async get(sql, params) {
    return (await this.all(sql, params))[0];
  }

  close() {
    return new Promise((resolve, reject) => {
      this.db.close((err) => (err ? reject(err) : resolve()));
    });
  }

  listBoxes() {
    return this.all(`SELECT boxes.*, (SELECT COUNT(*) FROM steps WHERE box_id = boxes.id) AS steps
      FROM boxes ORDER BY id DESC`);
  }

  async getBox(id) {
    const box = await this.get('SELECT * FROM boxes WHERE id = ?', [id]);
    if (box) box.steps = await this.all('SELECT * FROM steps WHERE box_id = ? ORDER BY id', [id]);
    return box;
  }

  async addBox(box) {
    const marks = BOX_FIELDS.map(() => '?').join(', ');
    const result = await this.run(`INSERT INTO boxes (${BOX_FIELDS.join(', ')}) VALUES (${marks})`,
      BOX_FIELDS.map((field) => box[field]));
    return result.id;
  }

  updateBox(id, box) {
    return this.run(`UPDATE boxes SET ${BOX_FIELDS.map((field) => `${field} = ?`).join(', ')} WHERE id = ?`,
      [...BOX_FIELDS.map((field) => box[field]), id]);
  }

  deleteBox(id) {
    return this.run('DELETE FROM boxes WHERE id = ?', [id]);
  }

  getStep(boxId, id) {
    return this.get('SELECT * FROM steps WHERE id = ? AND box_id = ?', [id, boxId]);
  }

  addStep(boxId, step) {
    return this.run('INSERT INTO steps (box_id, title, body, commands) VALUES (?, ?, ?, ?)',
      [boxId, ...STEP_FIELDS.map((field) => step[field])]);
  }

  updateStep(boxId, id, step) {
    return this.run('UPDATE steps SET title = ?, body = ?, commands = ? WHERE id = ? AND box_id = ?',
      [...STEP_FIELDS.map((field) => step[field]), id, boxId]);
  }

  deleteStep(boxId, id) {
    return this.run('DELETE FROM steps WHERE id = ? AND box_id = ?', [id, boxId]);
  }
}

module.exports = { Store, STATUSES, DIFFICULTIES };
