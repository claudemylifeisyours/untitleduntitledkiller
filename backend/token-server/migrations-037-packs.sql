-- 037: wholesale code packs (src/packs.js). Run once: wrangler d1 execute compass-ledger --remote --file migrations-037-packs.sql
ALTER TABLE codes ADD COLUMN pack TEXT;
CREATE TABLE IF NOT EXISTS code_packs (
  id TEXT PRIMARY KEY,
  release TEXT NOT NULL,
  owner_uid TEXT NOT NULL,
  made_by TEXT NOT NULL,
  qty INTEGER NOT NULL,
  batch TEXT,
  note TEXT,
  created INTEGER NOT NULL,
  voided_at INTEGER,
  voided_by TEXT,
  void_note TEXT
);
CREATE INDEX IF NOT EXISTS idx_code_packs_owner ON code_packs(owner_uid);
CREATE INDEX IF NOT EXISTS idx_code_packs_made ON code_packs(made_by);
CREATE INDEX IF NOT EXISTS idx_codes_pack ON codes(pack);
