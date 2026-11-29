-- One Artist profile (owner, 2026-11-29): a person's Social profile and Artist profile stay linked but each keeps its own info.
-- The artist name (profiles.artist), the hero (artist_hero) and the page settings (artist_page) were already separate. These are the rest:
-- the artist's own bio, picture, location, website and Instagram/TikTok. NULL means "not set yet: show the social one"; '' means empty on purpose.
-- Editing one profile never changes the other. The social profile freezes the artist copy before its own first change (src/profiles.js).
ALTER TABLE profiles ADD COLUMN artist_bio TEXT;
ALTER TABLE profiles ADD COLUMN artist_avatar TEXT;      -- R2 key: pub/artist/<uid>/<random>.<ext>, or the same pub/avatars/ key as the social picture until it is changed; '' = no picture
ALTER TABLE profiles ADD COLUMN artist_location TEXT;
ALTER TABLE profiles ADD COLUMN artist_website TEXT;
ALTER TABLE profiles ADD COLUMN artist_instagram TEXT;
ALTER TABLE profiles ADD COLUMN artist_tiktok TEXT;
-- old data: the artist fields start as copies of the social ones
UPDATE profiles SET artist_bio = bio, artist_avatar = avatar, artist_location = location, artist_website = website, artist_instagram = instagram, artist_tiktok = tiktok;
