-- a release names its artist's Compass username (for their profile and following) and the theme that comes with it
ALTER TABLE releases ADD COLUMN artist_user TEXT;
ALTER TABLE releases ADD COLUMN theme TEXT;
