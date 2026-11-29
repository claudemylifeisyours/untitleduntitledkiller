-- errors the apps report (so a problem on someone's phone can be seen here)
CREATE TABLE IF NOT EXISTS client_logs (id INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT, at INTEGER NOT NULL, app TEXT, what TEXT, detail TEXT);
