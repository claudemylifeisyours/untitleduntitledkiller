-- 010: link sharing. A song or a project gets a link (/s/<id>) that plays in any browser.
-- items: JSON list of {id, title, key, dur, w?, ext?}; key is a file in the owner's cloud (users/<uid>/files/<key>).
-- Reset gives the row a new id (the old link stops working), and disabled = 1 turns the link off.
CREATE TABLE IF NOT EXISTS shares (
  id TEXT PRIMARY KEY,
  uid TEXT NOT NULL,
  kind TEXT NOT NULL,
  ref TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  artist TEXT NOT NULL DEFAULT '',
  cover_key TEXT,
  items TEXT NOT NULL DEFAULT '[]',
  allow_download INTEGER NOT NULL DEFAULT 0,
  require_account INTEGER NOT NULL DEFAULT 0,
  disabled INTEGER NOT NULL DEFAULT 0,
  created INTEGER NOT NULL,
  updated INTEGER NOT NULL,
  plays INTEGER NOT NULL DEFAULT 0,
  skin TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS shares_owner_ref ON shares(uid, kind, ref);
