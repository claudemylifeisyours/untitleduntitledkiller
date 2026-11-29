-- Instagram and TikTok on profiles and artist pages (owner, 2026-11-29): the handle only (no @, no URL), '' when not set.
ALTER TABLE profiles ADD COLUMN instagram TEXT NOT NULL DEFAULT '';
ALTER TABLE profiles ADD COLUMN tiktok TEXT NOT NULL DEFAULT '';
