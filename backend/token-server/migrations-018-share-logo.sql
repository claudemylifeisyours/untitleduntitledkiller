-- 018 (bh-plogo): a project link can carry the project's logo (a file in the owner's cloud), shown above the song list.
ALTER TABLE shares ADD COLUMN logo_key TEXT;
