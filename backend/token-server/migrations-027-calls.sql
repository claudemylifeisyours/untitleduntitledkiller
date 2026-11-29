-- 027: voice and video calls (bh-calls, src/calls.js). Apply after 026.
-- Only metadata: who called whom, in which chat, when, how long and how it ended. Voice, video and screens go device to
-- device (WebRTC, DTLS-SRTP); the signaling (SDP offers and answers, ICE candidates) is end-to-end encrypted and never stored.
-- status: ringing | active | ended | missed | declined | busy. reason: timeout | cancel (missed), declined | busy,
-- hangup | failed | lost (ended; lost = no heartbeat for 90 s). seen: the last sign of life (ringing: when it started).
-- silent: it rang quietly (the callee muted the chat or the caller).
CREATE TABLE IF NOT EXISTS calls (
  id TEXT PRIMARY KEY,
  chat_id TEXT NOT NULL,
  caller TEXT NOT NULL,
  callee TEXT NOT NULL,
  caller_device TEXT NOT NULL,
  callee_device TEXT,
  video INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL,
  reason TEXT,
  created INTEGER NOT NULL,
  answered INTEGER,
  ended INTEGER,
  seen INTEGER NOT NULL,
  duration INTEGER,
  silent INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS calls_chat ON calls(chat_id, created);
CREATE INDEX IF NOT EXISTS calls_caller ON calls(caller, status);
CREATE INDEX IF NOT EXISTS calls_callee ON calls(callee, status);
