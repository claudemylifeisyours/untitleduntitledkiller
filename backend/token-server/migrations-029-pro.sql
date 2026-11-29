-- Music Player Pro (bought or subscribed, however it was obtained) removes the sync restrictions: the drawer gate passes for an Artist-or-higher plan OR pro = 1
-- (only while ENFORCE_PLANS is on; the plan's cloud limit still applies). Set from the admin Accounts page until payments are wired.
ALTER TABLE cloud_users ADD COLUMN pro INTEGER NOT NULL DEFAULT 0;
