-- cloud plans set from the release site: when a plan ends (NULL = never) and a note (e.g. 'early supporter')
ALTER TABLE cloud_users ADD COLUMN plan_until INTEGER;
ALTER TABLE cloud_users ADD COLUMN plan_note TEXT;
