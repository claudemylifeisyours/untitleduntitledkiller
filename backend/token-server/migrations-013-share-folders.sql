-- 013: folder links. A whole folder gets one link; its songs stay in items (each with g, the project it belongs to),
-- and folder holds JSON {groups: [{id, title, artist, cover}], icon: {color, e | g} | null} for the share page.
ALTER TABLE shares ADD COLUMN folder TEXT;
