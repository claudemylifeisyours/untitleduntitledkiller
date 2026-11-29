-- Songwriting (docs/plan-songwriting.md): lyric documents, live co-editing, sharing, versions, voice memos, reports.
-- Apply once:  wrangler d1 execute compass-ledger --remote --file migrations-030-lyrics.sql   (also appended to schema.sql for fresh databases)
-- The text of a sheet is the merged document (shared/lyrics.js) kept as JSON in lyric_docs.state; the LyricRoom Durable Object is the live copy
-- and writes it here a moment after the last change. The admin panel reads counts and sizes only, never state or preview, unless a report names the sheet.
CREATE TABLE IF NOT EXISTS lyric_docs (id TEXT PRIMARY KEY, owner TEXT NOT NULL, title TEXT NOT NULL DEFAULT '', folder TEXT NOT NULL DEFAULT '', tags TEXT NOT NULL DEFAULT '[]',
  project TEXT NOT NULL DEFAULT '', song TEXT NOT NULL DEFAULT '', version TEXT NOT NULL DEFAULT '',           -- the project and song (and song version) this sheet is assigned to; '' = free writing
  link_role TEXT NOT NULL DEFAULT '',                                                                           -- anyone with the link: '', view, comment or edit
  state TEXT NOT NULL DEFAULT '', preview TEXT NOT NULL DEFAULT '', bytes INTEGER NOT NULL DEFAULT 0, chars INTEGER NOT NULL DEFAULT 0, secs INTEGER NOT NULL DEFAULT 0, rev INTEGER NOT NULL DEFAULT 0,
  created INTEGER NOT NULL, updated INTEGER NOT NULL, down INTEGER NOT NULL DEFAULT 0, down_reason TEXT NOT NULL DEFAULT '', down_at INTEGER);
CREATE INDEX IF NOT EXISTS lyric_docs_owner ON lyric_docs (owner, updated);
CREATE INDEX IF NOT EXISTS lyric_docs_song ON lyric_docs (owner, song);
CREATE TABLE IF NOT EXISTS lyric_shares (doc TEXT NOT NULL, uid TEXT NOT NULL, role TEXT NOT NULL, by_uid TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL, PRIMARY KEY (doc, uid));
CREATE INDEX IF NOT EXISTS lyric_shares_uid ON lyric_shares (uid);
CREATE TABLE IF NOT EXISTS lyric_versions (id TEXT PRIMARY KEY, doc TEXT NOT NULL, name TEXT NOT NULL DEFAULT '', by_uid TEXT NOT NULL DEFAULT '', by_name TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL, auto INTEGER NOT NULL DEFAULT 0, snap TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS lyric_versions_doc ON lyric_versions (doc, at);
CREATE TABLE IF NOT EXISTS lyric_memos (doc TEXT NOT NULL, id TEXT NOT NULL, owner TEXT NOT NULL, size INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, PRIMARY KEY (doc, id));
CREATE INDEX IF NOT EXISTS lyric_memos_owner ON lyric_memos (owner);
CREATE TABLE IF NOT EXISTS lyric_reports (id INTEGER PRIMARY KEY AUTOINCREMENT, doc TEXT NOT NULL, reporter TEXT NOT NULL, reason TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'open', note TEXT NOT NULL DEFAULT '');
CREATE INDEX IF NOT EXISTS lyric_reports_doc ON lyric_reports (doc, status);
