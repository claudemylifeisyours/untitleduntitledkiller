-- adds Store details to a ledger made before them
ALTER TABLE releases ADD COLUMN cover TEXT;
ALTER TABLE releases ADD COLUMN price INTEGER NOT NULL DEFAULT 0;
ALTER TABLE releases ADD COLUMN listed INTEGER NOT NULL DEFAULT 0;
ALTER TABLE releases ADD COLUMN description TEXT;
ALTER TABLE releases ADD COLUMN updated INTEGER;
