const sqlite3 = require('sqlite3').verbose();
const path = require('path');

class Database {
  constructor(dbPath = 'links.db') {
    this.dbPath = dbPath;
    this.db = null;
  }

  async init() {
    return new Promise((resolve, reject) => {
      this.db = new sqlite3.Database(this.dbPath, (err) => {
        if (err) {
          reject(err);
          return;
        }
        
        this.db.run(`
          CREATE TABLE IF NOT EXISTS links (
            id TEXT PRIMARY KEY,
            target_url TEXT NOT NULL,
            expires_at INTEGER NOT NULL,
            hits INTEGER DEFAULT 0,
            created_at INTEGER DEFAULT (strftime('%s', 'now'))
          )
        `, (err) => {
          if (err) {
            reject(err);
          } else {
            resolve();
          }
        });
      });
    });
  }

  async createLink(id, targetUrl, expiresAt) {
    return new Promise((resolve, reject) => {
      this.db.run(
        'INSERT INTO links (id, target_url, expires_at) VALUES (?, ?, ?)',
        [id, targetUrl, expiresAt],
        function(err) {
          if (err) {
            reject(err);
          } else {
            resolve({ id, targetUrl, expiresAt });
          }
        }
      );
    });
  }

  async getLink(id) {
    return new Promise((resolve, reject) => {
      this.db.get(
        'SELECT * FROM links WHERE id = ?',
        [id],
        (err, row) => {
          if (err) {
            reject(err);
          } else {
            resolve(row);
          }
        }
      );
    });
  }

  async incrementHits(id) {
    return new Promise((resolve, reject) => {
      this.db.run(
        'UPDATE links SET hits = hits + 1 WHERE id = ?',
        [id],
        function(err) {
          if (err) {
            reject(err);
          } else {
            resolve();
          }
        }
      );
    });
  }

  close() {
    if (this.db) {
      this.db.close();
    }
  }
}

module.exports = Database;