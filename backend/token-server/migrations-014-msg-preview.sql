-- 014 (bh-stream): an encrypted chat attachment can have an encrypted MP3 preview for playing (the server can't read either,
-- so the sender's app makes it). preview is the preview's att id; the preview's own row has the same expires, so both go together.
ALTER TABLE msg_blobs ADD COLUMN preview TEXT;
