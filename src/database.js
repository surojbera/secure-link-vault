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
            created_at INTEGER DEFAULT (strftime('%s', 'now')),
            one_time_use INTEGER NOT NULL DEFAULT 0,
            accessed_at INTEGER NULL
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

  async createLink(id, targetUrl, expiresAt, oneTimeUse = false) {
    return new Promise((resolve, reject) => {
      this.db.run(
        'INSERT INTO links (id, target_url, expires_at, one_time_use) VALUES (?, ?, ?, ?)',
        [id, targetUrl, expiresAt, oneTimeUse ? 1 : 0],
        function(err) {
          if (err) {
            reject(err);
          } else {
            resolve({ id, targetUrl, expiresAt, oneTimeUse });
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

  async markAsAccessed(id) {
    return new Promise((resolve, reject) => {
      const now = Math.floor(Date.now() / 1000);
      this.db.run(
        'UPDATE links SET accessed_at = ? WHERE id = ?',
        [now, id],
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