-- the CD design that comes with a release: each panel baked to an image (releases/<id>/cd/<panel>.png), listed here as JSON
ALTER TABLE releases ADD COLUMN cdkit TEXT;
