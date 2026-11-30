-- 035: Activity status on Social profiles (src/presence.js). Apply after 034. Not applied automatically.
-- One row per person who has reported activity or turned it off. The app sends what the person is doing only when it changes, plus a
-- heartbeat about every 60 seconds; a report older than 2 minutes counts as gone, and the profile then shows "Active 5m ago" from `at`.
-- A hidden project's name and a hidden project's song are never sent by the app and never stored here. When `hidden` or `admin_hidden`
-- is set nothing is stored and nothing is shown. Expired rows lose their project, song and artist at the hourly cleanup.
CREATE TABLE IF NOT EXISTS presence (
  uid TEXT PRIMARY KEY,
  hidden INTEGER NOT NULL DEFAULT 0,          -- the person switched activity off (Settings > Privacy, or their own profile)
  admin_hidden INTEGER NOT NULL DEFAULT 0,    -- an admin forced it off (admin panel > Activity); the person cannot switch it back on
  at INTEGER NOT NULL DEFAULT 0,              -- server time of the last report (ms); 0 = none
  live INTEGER NOT NULL DEFAULT 0,            -- 1 = in the app at `at`; 0 = they closed it (bye)
  dev TEXT NOT NULL DEFAULT '',               -- desktop | web: the device that reported last
  kind TEXT NOT NULL DEFAULT 'online',        -- online | library | cdplayer | launcher | social | store | creator | editing | drawer
  playing INTEGER NOT NULL DEFAULT 0,
  project TEXT NOT NULL DEFAULT '',           -- only a project the person allows ("Show this project in my activity")
  song TEXT NOT NULL DEFAULT '',              -- only from a Store or library album, or an allowed project
  artist TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS presence_at ON presence(at);
