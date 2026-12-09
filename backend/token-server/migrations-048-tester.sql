-- Tester plan (owner, 2026-12-09): every account created from now until release (and existing free/trial accounts) is
-- granted a Tester plan with unlimited track uploads. The plan also carries 50 GB of APM (Content Drawer) cloud storage,
-- which stays LOCKED until the owner approves the tester in the admin panel. Approval is what switches the cloud drawer on.
-- tester_mode (settings key 'tester', default on) is turned off from the panel at release; after that new accounts are 'trial' again.
ALTER TABLE cloud_users ADD COLUMN tester INTEGER NOT NULL DEFAULT 0;   -- granted the Tester plan
ALTER TABLE cloud_users ADD COLUMN apm_ok INTEGER NOT NULL DEFAULT 0;   -- owner approved APM storage (unlocks the cloud Content Drawer)
ALTER TABLE cloud_users ADD COLUMN apm_at INTEGER;                      -- when apm_ok last changed
ALTER TABLE cloud_users ADD COLUMN apm_by TEXT;                         -- admin email who approved/revoked
