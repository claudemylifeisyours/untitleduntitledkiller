/* ===== Calls (bh-calls): voice and video calls with screen sharing, 1:1, from a chat's header =================================
   Media goes straight between the two devices (WebRTC, DTLS-SRTP); the server (backend/token-server/src/calls.js) only rings and
   passes on the signaling, which is end-to-end encrypted here with this computer's message keys (shared/e2e.js: the envelope's
   chat is call:<id>, its kind "call"), so the server never sees an SDP or a candidate. Calls need Messages set up on this computer.
   Live events come from the server's CallBox: a WebSocket (ticket through the sign-in bridge), or a long poll if a socket fails.
   One RTCPeerConnection per call with four fixed transceivers, in this order: microphone, camera, screen, screen sound. Turning the
   camera or a share on or off only swaps a track (replaceTrack), so it never needs a new offer; the caller alone makes offers (the
   first, and an ICE restart if the connection fails), so offers never cross.
   What is on screen: the incoming-call card (bottom right, like the notification cards), the in-call bar (top of every page), the
   call window (expand from the bar: the other person's camera or screen large, yourself small, full screen), the screen picker
   (screens and windows with thumbnails from the desktop shell; "Include computer sound" on Windows) and call settings (microphone,
   camera, speakers, ringtone). Missed calls and calls that happened show as lines in the chat ("Missed call", "Call · 3:12").
   Hooks in index.html: msgPaintConvHead (callHeadBtns), msgPaintConvBody (callRows, callLineHTML), Settings › Notifications
   (callSetRows). Actions are data-act="call-…", handled here. Not built yet: group calls, Listen together, voice rooms
   (docs/plan-calls.md). */
Object.assign(IC, {
  call: 'M5 4h3.5l1.7 4.3-2.1 1.3a11 11 0 0 0 6.3 6.3l1.3-2.1L20 15.5V19a1.5 1.5 0 0 1-1.6 1.5A16.5 16.5 0 0 1 3.5 5.6 1.5 1.5 0 0 1 5 4z',
  callEnd: 'M3.2 14.6c-.7-.7-.7-1.8 0-2.5C8 7.5 16 7.5 20.8 12.1c.7.7.7 1.8 0 2.5l-1.7 1.6-3.4-1.6.2-2.5a10 10 0 0 0-7.8 0l.2 2.5-3.4 1.6z',
  callIn: 'M5 4h3.5l1.7 4.3-2.1 1.3a11 11 0 0 0 6.3 6.3l1.3-2.1L20 15.5V19a1.5 1.5 0 0 1-1.6 1.5A16.5 16.5 0 0 1 3.5 5.6 1.5 1.5 0 0 1 5 4zM20 3l-5 5M15 4v4h4',
  callOut: 'M5 4h3.5l1.7 4.3-2.1 1.3a11 11 0 0 0 6.3 6.3l1.3-2.1L20 15.5V19a1.5 1.5 0 0 1-1.6 1.5A16.5 16.5 0 0 1 3.5 5.6 1.5 1.5 0 0 1 5 4zM15 8l5-5M16 3h4v4',
  callMiss: 'M5 4h3.5l1.7 4.3-2.1 1.3a11 11 0 0 0 6.3 6.3l1.3-2.1L20 15.5V19a1.5 1.5 0 0 1-1.6 1.5A16.5 16.5 0 0 1 3.5 5.6 1.5 1.5 0 0 1 5 4zM15 3l5 5M20 3l-5 5',
  cam: 'M3 7.5A1.5 1.5 0 0 1 4.5 6h10A1.5 1.5 0 0 1 16 7.5v9a1.5 1.5 0 0 1-1.5 1.5h-10A1.5 1.5 0 0 1 3 16.5zM16 10.5l5-3v9l-5-3',
  camOff: 'M3 7.5A1.5 1.5 0 0 1 4.5 6h10A1.5 1.5 0 0 1 16 7.5v9a1.5 1.5 0 0 1-1.5 1.5h-10A1.5 1.5 0 0 1 3 16.5zM16 10.5l5-3v9l-5-3M2 3l19 19',
  micOff: 'M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zM6 11a6 6 0 0 0 12 0M12 17v4M3 3l18 18',
  screen: 'M3 5h18v11H3zM8 20h8M12 16v4M9.5 11.5 12 9l2.5 2.5M12 9v5',
  screenOff: 'M3 5h18v11H3zM8 20h8M12 16v4M9 8l6 6M15 8l-6 6',
  expand: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  shrink: 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5',
  camSwap: 'M3 7.5A1.5 1.5 0 0 1 4.5 6h10A1.5 1.5 0 0 1 16 7.5v9a1.5 1.5 0 0 1-1.5 1.5h-10A1.5 1.5 0 0 1 3 16.5zM16 10.5l5-3v9l-5-3M7 11a2.6 2.6 0 0 1 4.6-1.4M12 13a2.6 2.6 0 0 1-4.6 1.4M11.6 8v1.8H9.8M7.4 16v-1.8h1.8',
  gear: 'M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4zM19.4 13.5l1.6 1.2-2 3.4-1.9-.7a7.6 7.6 0 0 1-2.2 1.3L14.6 21h-4l-.4-2.3a7.6 7.6 0 0 1-2.2-1.3l-1.9.7-2-3.4 1.6-1.2a7.6 7.6 0 0 1 0-2.6L4.1 9.7l2-3.4 1.9.7a7.6 7.6 0 0 1 2.2-1.3l.4-2.3h4l.4 2.3a7.6 7.6 0 0 1 2.2 1.3l1.9-.7 2 3.4-1.6 1.2a7.6 7.6 0 0 1 0 2.6z'
});
const CALL = { sock: null, seq: 0, seen: new Set(), fails: 0, polling: false, cur: null, hist: {}, histBusy: {}, missed: [], gen: 0, ac: null, tone: null, beatT: 0, sockT: 0 };
const CALL_RING_MS = 45e3, CALL_STUN = [{ urls: ['stun:stun.cloudflare.com:3478'] }];
const callOk = () => !(typeof CDW !== 'undefined' && CDW.child) && socIn() && !!msgM() && msgM().st === 'ready' && !!msgM().dev; /* not in the CD Creator's own window */
const callPrefs = () => S.prefs || (S.prefs = {});
const callRingOn = () => callPrefs().callRing !== false;
const callFmt = ms => { const s = Math.max(0, Math.round(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
const callWho = c => { const h = c && c.peer && c.peer.handle, P = (h && UI.soc.people[h]) || { handle: h }; if (h && !UI.soc.people[h]) socPerson(h); return { P, name: P.name || (h ? '@' + h : 'Someone'), handle: h }; };
const callSleep = ms => new Promise(r => setTimeout(r, ms));
const callWs = () => (typeof socApi === 'function' ? socApi() : STORE_API).replace(/^http/, 'ws');

/* ---------- the live connection to my CallBox: a WebSocket, or a long poll if sockets keep failing ---------- */
function callTick() {
  if (!callOk()) { if (CALL.sock) { try { CALL.sock.close(); } catch (e) { } CALL.sock = null; } CALL.gen++; CALL.polling = false; return; }
  if (CALL.sock || CALL.connecting || CALL.polling) return;
  if (CALL.off && Date.now() - CALL.off < 10 * 60e3) return; /* this server has no calls yet (an older Compass server): ask again in 10 minutes */
  if (CALL.fails >= 3) { callPollLoop(); return; }
  callConnect();
}
/* calls need the shell from the newest installer (microphone, camera and screen permissions, tpDesktop.calls); an older install shows no call buttons and doesn't listen for calls */
const callShellOk = () => !!(window.tpDesktop && tpDesktop.calls);
async function callConnect() {
  if (!callShellOk()) return;
  const M = msgM(), g = CALL.gen; CALL.connecting = true;
  try {
    const r = await srvJson('POST', '/v1/call/ws-ticket', { device: M.dev.id }); if (r && !r.ok && /not enabled|Not found|HTTP 404|said 404|said 503/i.test(r.error || '')) { CALL.off = Date.now(); return; }
    if (!r || !r.ok) throw new Error((r && r.error) || 'no ticket'); CALL.off = 0;
    if (g !== CALL.gen) return;
    const ws = new WebSocket(callWs() + r.data.url + '&after=' + CALL.seq); let opened = false;
    ws.onopen = () => { opened = true; CALL.fails = 0; ws.send(JSON.stringify({ t: 'ping' })); };
    ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch (x) { return; } if (m.t === 'hello') { (m.events || []).forEach(callEvent); CALL.seq = Math.max(CALL.seq, m.seq || 0); return; } if (m.t === 'pong') return; callEvent(m); };
    ws.onclose = () => { if (CALL.sock === ws) CALL.sock = null; clearInterval(ws.pingT); if (!opened) CALL.fails++; };
    ws.onerror = () => { };
    ws.pingT = setInterval(() => { try { ws.send(JSON.stringify({ t: 'ping' })); } catch (e) { } }, 25e3);
    CALL.sock = ws;
  } catch (e) { CALL.fails++; } finally { CALL.connecting = false; }
}
async function callPollLoop() {
  CALL.polling = true; const g = ++CALL.gen; let bad = 0;
  while (CALL.polling && g === CALL.gen && callOk()) {
    const r = await srvJson('GET', `/v1/call/poll?device=${encodeURIComponent(msgM().dev.id)}&after=${CALL.seq}&wait=20`).catch(() => null);
    if (r && r.ok) { bad = 0; (r.data.events || []).forEach(callEvent); CALL.seq = Math.max(CALL.seq, r.data.seq || 0); } else { bad++; await callSleep(Math.min(30e3, 2000 * bad)); }
    if (bad > 2 && !CALL.cur) { CALL.fails = 0; break; } /* try a socket again */
  }
  if (g === CALL.gen) CALL.polling = false;
}
setInterval(callTick, 3000);

/* ---------- end-to-end encrypted signaling: to the other person's devices in this chat (verified certificates) ---------- */
async function callPeerDevs(c, fresh) {
  const k = await msgKeys(c.chatId, fresh), mem = k.list.members.find(m => m.uid === c.peer.uid);
  const ids = new Set(((mem && mem.devices) || []).filter(d => !d.revoked).map(d => d.id)); return k.recipients.filter(r => ids.has(r.id));
}
async function callSeal(c, payload, fresh) {
  const E = await e2e(), M = msgM(); let to = await callPeerDevs(c, fresh); if (c.peerDev) to = to.filter(r => r.id === c.peerDev);
  if (!to.length) { if (!fresh) return callSeal(c, payload, true); throw new Error("Couldn't find their devices"); }
  const m = await E.encryptMessage({ chatId: 'call:' + c.id, kind: 'call', from: M.dev, to, plaintext: JSON.stringify(payload) }); return { id: m.id, ct: m.ct, sig: m.sig, keys: m.keys };
}
async function callOpen(c, env) {
  const E = await e2e(), M = msgM(), w = env && (env.keys || []).find(k => k.device === M.dev.id); if (!w) throw new Error('Not for this device');
  let k = await msgKeys(c.chatId), mem = k.list.members.find(m => m.uid === c.peer.uid);
  if (!(mem && (mem.devices || []).some(d => d.id === env.device))) { k = await msgKeys(c.chatId, true); mem = k.list.members.find(m => m.uid === c.peer.uid); }
  if (!(mem && (mem.devices || []).some(d => d.id === env.device)) || !k.senders.has(env.device)) throw new Error('Not from their device'); /* only the other person's own, certified device */
  const pt = await E.decryptMessage({ me: M.dev, msg: { id: env.id, chatId: 'call:' + c.id, kind: 'call', device: env.device, ct: env.ct, sig: env.sig, wrapped: w.wrapped }, sender: k.senders.get(env.device) });
  return JSON.parse(E.text(pt));
}
const callPost = (c, what, body = {}) => srvJson('POST', `/v1/call/${c.id}/${what}`, { device: msgM().dev.id, ...body });
async function callSignal(c, payload) { if (!c.canSignal) return; try { const r = await callPost(c, 'signal', { env: await callSeal(c, payload) }); if (r && !r.ok && /ended/i.test(r.error || '')) callEnded(c, 'Call ended'); } catch (e) { } }
function callIceOut(c, cand) { c.iceOut.push(cand); clearTimeout(c.iceT); c.iceT = setTimeout(() => callIceFlush(c), 120); }
function callIceFlush(c) { if (!c.canSignal || !c.iceOut.length || CALL.cur !== c) return; const cands = c.iceOut.splice(0, 40); callSignal(c, { type: 'ice', cands }); if (c.iceOut.length) callIceFlush(c); }
const callState = c => callSignal(c, { type: 'state', mute: !!c.muted, cam: !!c.camOn, screen: !!c.screenOn, screenAudio: !!(c.screenOn && c.scaTrack) });

/* ---------- media ---------- */
const callMicC = () => ({ echoCancellation: true, noiseSuppression: true, autoGainControl: true, ...(callPrefs().callMic ? { deviceId: { ideal: callPrefs().callMic } } : {}) });
const callCamC = id => ({ width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 }, ...((id || callPrefs().callCam) ? { deviceId: { ideal: id || callPrefs().callCam } } : {}) });
async function callGetMic() { try { return (await navigator.mediaDevices.getUserMedia({ audio: callMicC() })).getAudioTracks()[0]; } catch (e) { throw new Error(/NotAllowed|Permission/i.test(e.name + e.message) ? 'Compass Music Player isn\'t allowed to use your microphone. Check your computer\'s privacy settings.' : 'No microphone was found.'); } }
async function callGetCam(id) { try { return (await navigator.mediaDevices.getUserMedia({ video: callCamC(id) })).getVideoTracks()[0]; } catch (e) { throw new Error(/NotAllowed|Permission/i.test(e.name + e.message) ? 'Compass Music Player isn\'t allowed to use your camera.' : 'No camera was found.'); } }
/* screen sound in stereo at a high bitrate (producers share their DAW): said in each side's own description, for the 4th m-line */
function callStereo(sdp) {
  const parts = sdp.split(/(?=\r\nm=)/), i = parts.findIndex(p => /\r\na=mid:3\r\n/.test(p + '\r\n')); if (i < 0) return sdp;
  const pt = (parts[i].match(/a=rtpmap:(\d+) opus\/48000\/2/) || [])[1]; if (!pt) return sdp;
  parts[i] = parts[i].replace(new RegExp(`(a=fmtp:${pt} )([^\\r\\n]*)`), (m, a, b) => a + b.split(';').filter(x => !/^(stereo|sprop-stereo|maxaveragebitrate)=/.test(x)).concat(['stereo=1', 'sprop-stereo=1', 'maxaveragebitrate=256000']).join(';'));
  return parts.join('');
}
async function callIce() { const r = await srvJson('GET', '/v1/call/ice').catch(() => null); return r && r.ok && Array.isArray(r.data.iceServers) && r.data.iceServers.length ? r.data.iceServers : CALL_STUN; }
const CALL_MIDS = ['mic', 'cam', 'scr', 'sca'];
async function callMakePc(c) {
  const pc = new RTCPeerConnection({ iceServers: await callIce(), bundlePolicy: 'max-bundle' }); c.pc = pc;
  pc.onicecandidate = e => { if (e.candidate && CALL.cur === c) callIceOut(c, e.candidate.toJSON()); };
  pc.ontrack = e => { const i = pc.getTransceivers().indexOf(e.transceiver), k = CALL_MIDS[i]; if (!k) return; const ms = new MediaStream([e.track]); c.remote[k] = ms; callAttach(c); };
  pc.onconnectionstatechange = () => callConnState(c);
  return pc;
}
function callTx(c) { const t = c.pc.getTransceivers(); c.tx = { mic: t[0], cam: t[1], scr: t[2], sca: t[3] }; }
function callConnState(c) {
  if (CALL.cur !== c || !c.pc) return; const s = c.pc.connectionState;
  if (s === 'connected') { if (c.status !== 'active') { c.status = 'active'; c.startAt = c.startAt || Date.now(); callBeat(c); } c.reconnecting = false; clearTimeout(c.failT); callTone(null); }
  else if (s === 'disconnected' && c.status === 'active') c.reconnecting = true;
  else if (s === 'failed') { c.reconnecting = true; if (c.outgoing && !c.restarted) { c.restarted = true; callRestart(c); } clearTimeout(c.failT); c.failT = setTimeout(() => { if (CALL.cur === c && c.pc && c.pc.connectionState !== 'connected') callHang('The call dropped', 'failed'); }, 20e3); }
  callPaint();
}
async function callRestart(c) { try { const o = await c.pc.createOffer({ iceRestart: true }); await c.pc.setLocalDescription({ type: 'offer', sdp: callStereo(o.sdp) }); callSignal(c, { type: 'sdp', desc: { type: 'offer', sdp: c.pc.localDescription.sdp } }); } catch (e) { } }
function callBeat(c) { clearInterval(c.beatT); c.beatT = setInterval(async () => { if (CALL.cur !== c) return clearInterval(c.beatT); const r = await callPost(c, 'beat').catch(() => null); if (r && r.ok && r.data.call && !/^(active|ringing)$/.test(r.data.call.status)) callEnded(c, 'Call ended'); }, 30e3); }
async function callAddIce(c, cands) { for (const x of cands || []) { if (!c.pc || !c.pc.remoteDescription) { c.iceIn.push(x); continue; } try { await c.pc.addIceCandidate(x); } catch (e) { } } }
async function callFlushIn(c) { const q = c.iceIn.splice(0); await callAddIce(c, q); }
const callNew = (o) => ({ iceOut: [], iceIn: [], remote: {}, rstate: {}, muted: false, camOn: false, screenOn: false, canSignal: false, status: 'calling', ...o });

/* ---------- placing a call ---------- */
async function callStart(chatId, video) {
  if (CALL.cur) return toast(CALL.cur.chatId === chatId ? 'You\'re on this call' : 'You\'re already on a call. Hang up first.');
  if (!callOk()) return toast('Turn on encrypted messages on this computer to make calls');
  const M = msgM(), ch = M.chats.find(x => x.id === chatId) || M.reqs.find(x => x.id === chatId); if (!ch || ch.kind !== 'dm') return toast('Calls work in one-to-one chats');
  const o = msgOther(ch); if (!o.uid) return; const E = await e2e();
  const c = CALL.cur = callNew({ id: E.newId(), chatId, peer: { uid: o.uid, handle: o.handle || null }, outgoing: true, video: !!video, status: 'calling' }); callUi(); callTone('back');
  try {
    c.micTrack = await callGetMic(); if (CALL.cur !== c) return callStop(c);
    if (video) { try { c.camTrack = await callGetCam(); c.camOn = true; } catch (e) { toast(e.message); } }
    const pc = await callMakePc(c); if (CALL.cur !== c) return callStop(c);
    pc.addTransceiver(c.micTrack, { direction: 'sendrecv' }); pc.addTransceiver(c.camTrack || 'video', { direction: 'sendrecv' }); pc.addTransceiver('video', { direction: 'sendrecv' }); pc.addTransceiver('audio', { direction: 'sendrecv' }); callTx(c);
    const off = await pc.createOffer(); await pc.setLocalDescription({ type: 'offer', sdp: callStereo(off.sdp) });
    let r; for (let i = 0; i < 2; i++) { r = await srvJson('POST', '/v1/call/start', { id: c.id, chatId, device: M.dev.id, video: !!video, env: await callSeal(c, { type: 'offer', sdp: pc.localDescription.sdp, video: !!video }, i > 0) }); if (!(r && !r.ok && /devices/i.test(r.error || ''))) break; }
    if (CALL.cur !== c) { if (r && r.ok) callPost(c, 'cancel'); return; }
    if (!r || !r.ok) { const busy = r && r.error === 'Busy'; callEnded(c, busy ? `${callWho(c).name} is on another call` : (r && r.error) || 'Couldn\'t call', { quiet: !busy, local: true }); if (!busy) toast((r && r.error) || 'Couldn\'t call'); callHistLoad(chatId); return; }
    c.status = 'ringing'; c.canSignal = true; callIceFlush(c); callPaint(); callState(c);
    c.ringT = setTimeout(() => { if (CALL.cur === c && c.status === 'ringing') { callPost(c, 'cancel', { reason: 'timeout' }); callEnded(c, 'No answer', { local: true }); } }, CALL_RING_MS - 1500);
  } catch (e) { if (CALL.cur === c) { callEnded(c, e.message || 'Couldn\'t call', { local: true }); toast(e.message || 'Couldn\'t call'); } }
}

/* ---------- events from the server ---------- */
async function callEvent(ev) {
  if (!ev || !ev.t) return; if (ev.seq) { if (CALL.seen.has(ev.seq)) return; CALL.seen.add(ev.seq); if (CALL.seen.size > 500) CALL.seen = new Set([...CALL.seen].slice(-200)); CALL.seq = Math.max(CALL.seq, ev.seq); }
  const call = ev.call || {}, c = CALL.cur && CALL.cur.id === call.id ? CALL.cur : null;
  CALL.q = (CALL.q || Promise.resolve()).then(() => callEventX(ev, call, c)).catch(e => console.warn('call event', e)); /* one at a time, in order */
}
async function callEventX(ev, call, c0) {
  const c = CALL.cur && CALL.cur.id === call.id ? CALL.cur : c0 && CALL.cur === c0 ? c0 : null;
  switch (ev.t) {
    case 'ring': {
      if (call.status && call.status !== 'ringing') return; /* the server sends a device only rings from the last 45 s, by its own clock */
      if (CALL.cur) { if (CALL.cur.id !== call.id) callPost({ id: call.id }, 'decline', { busy: true }); return; } /* on a call already: busy */
      const n = callNew({ id: call.id, chatId: call.chatId, peer: call.peer, outgoing: false, video: !!call.video, silent: !!call.silent, status: 'incoming', peerDev: ev.env && ev.env.device, at: Date.now() });
      try { const o = await callOpen(n, ev.env); if (!o || o.type !== 'offer' || typeof o.sdp !== 'string') throw new Error('No offer'); n.offer = o.sdp; } catch (e) { console.warn('call: the offer did not open', e); return; }
      if (CALL.cur) return; CALL.cur = n; callUi(); if (!n.silent && callRingOn() && !callPrefs().dnd) callTone('ring');
      n.ringT = setTimeout(() => { if (CALL.cur === n && n.status === 'incoming') callEnded(n, null, { missed: true, local: true }); }, Math.max(5e3, CALL_RING_MS - (Date.now() - n.at)));
      callHistLoad(call.chatId); return; }
    case 'signal': {
      if (!c) return;
      let o; try { o = await callOpen(c, ev.env); } catch (e) { return; }
      if (o.type === 'ice') return callAddIce(c, o.cands);
      if (o.type === 'state') { c.rstate = { mute: !!o.mute, cam: !!o.cam, screen: !!o.screen, screenAudio: !!o.screenAudio }; callAttach(c); return callPaint(); }
      if (o.type === 'sdp' && o.desc && c.pc) { try { if (o.desc.type === 'offer' && !c.outgoing) { await c.pc.setRemoteDescription(o.desc); const a = await c.pc.createAnswer(); await c.pc.setLocalDescription({ type: 'answer', sdp: callStereo(a.sdp) }); callSignal(c, { type: 'sdp', desc: { type: 'answer', sdp: c.pc.localDescription.sdp } }); } else if (o.desc.type === 'answer' && c.outgoing) await c.pc.setRemoteDescription(o.desc); } catch (e) { } }
      return; }
    case 'accepted': {
      if (!c || !c.outgoing) return; let o; try { o = await callOpen(c, ev.env); } catch (e) { return callHang('The answer couldn\'t be read', 'failed'); }
      c.peerDev = ev.env.device; clearTimeout(c.ringT); c.status = 'connecting'; callTone(null); callPaint();
      try { await c.pc.setRemoteDescription({ type: 'answer', sdp: o.sdp }); await callFlushIn(c); } catch (e) { return callHang('The call couldn\'t connect', 'failed'); }
      callIceFlush(c); callState(c); return; }
    case 'declined': if (c && c.outgoing) callEnded(c, call.status === 'busy' ? `${callWho(c).name} is on another call` : 'Call declined'); callHistLoad(call.chatId); return;
    case 'cancelled': if (c && !c.outgoing) callEnded(c, null, { missed: true }); else if (!c) callMissedCard(call); callHistLoad(call.chatId); return;
    case 'taken': if (c && c.status === 'incoming') callEnded(c, 'Answered on another device', { quiet: true }); callHistLoad(call.chatId); return;
    case 'ended': if (c) callEnded(c, 'Call ended'); callHistLoad(call.chatId); return;
    case 'missed': callMissedCard(call); callHistLoad(call.chatId); return;
  }
}

/* ---------- answering ---------- */
async function callAccept(withVideo) {
  const c = CALL.cur; if (!c || c.status !== 'incoming') return; c.status = 'connecting'; clearTimeout(c.ringT); callTone(null); callUi();
  try {
    c.micTrack = await callGetMic(); if (withVideo) { try { c.camTrack = await callGetCam(); c.camOn = true; } catch (e) { toast(e.message); } }
    if (CALL.cur !== c) return callStop(c);
    const pc = await callMakePc(c); await pc.setRemoteDescription({ type: 'offer', sdp: c.offer }); callTx(c);
    for (const k of CALL_MIDS) if (c.tx[k]) c.tx[k].direction = 'sendrecv';
    await c.tx.mic.sender.replaceTrack(c.micTrack); if (c.camTrack) await c.tx.cam.sender.replaceTrack(c.camTrack);
    await callFlushIn(c);
    const a = await pc.createAnswer(); await pc.setLocalDescription({ type: 'answer', sdp: callStereo(a.sdp) });
    const r = await callPost(c, 'accept', { env: await callSeal(c, { type: 'answer', sdp: pc.localDescription.sdp }) });
    if (CALL.cur !== c) return; if (!r || !r.ok) return callEnded(c, (r && r.error) || 'This call has ended', { local: true });
    c.canSignal = true; callIceFlush(c); callState(c); if (c.camOn || c.video) callWin(true); callPaint();
  } catch (e) { if (CALL.cur === c) { callPost(c, 'decline'); callEnded(c, e.message || 'Couldn\'t answer', { local: true }); toast(e.message || 'Couldn\'t answer'); } }
}
function callDecline() { const c = CALL.cur; if (!c || c.status !== 'incoming') return; callPost(c, 'decline'); callEnded(c, null, { quiet: true, local: true }); callHistLoad(c.chatId); }

/* ---------- ending ---------- */
function callHang(why, reason) { const c = CALL.cur; if (!c) return; if (c.status === 'incoming') return callDecline();
  callPost(c, c.outgoing && /^(calling|ringing)$/.test(c.status) ? 'cancel' : 'hangup', { reason: reason === 'failed' ? 'failed' : 'hangup' }).then(() => callHistLoad(c.chatId));
  callEnded(c, why || 'Call ended', { local: true }); }
function callStop(c) { for (const t of [c.micTrack, c.camTrack, c.scrTrack, c.scaTrack]) if (t) try { t.stop(); } catch (e) { } if (c.pc) try { c.pc.close(); } catch (e) { } c.pc = null; clearTimeout(c.ringT); clearTimeout(c.failT); clearTimeout(c.iceT); clearInterval(c.beatT); }
function callEnded(c, why, { missed, quiet, local } = {}) {
  if (CALL.cur !== c) return; CALL.cur = null; callStop(c); callTone(null); if (c.startAt || c.status === 'active') callTone('end');
  if (document.getElementById('callwin') && document.getElementById('callwin').classList.contains('full')) callFull(false);
  for (const k of ['callbar', 'callwin', 'calldev', 'callpick']) { const el = document.getElementById(k); if (el) el.remove(); } document.body.classList.remove('call-on');
  for (const a of c.audios || []) { try { a.pause(); a.srcObject = null; } catch (e) { } }
  callCardPaint(); if (missed) callMissedCard({ id: c.id, chatId: c.chatId, peer: c.peer, video: c.video });
  if (why && !quiet) toast(c.startAt ? `${why} · ${callFmt(Date.now() - c.startAt)}` : why);
  if (!local) callHistLoad(c.chatId); setTimeout(() => callHistLoad(c.chatId), 400);
}
addEventListener('beforeunload', () => { const c = CALL.cur; if (c && c.status !== 'incoming') callPost(c, c.outgoing && /^(calling|ringing)$/.test(c.status) ? 'cancel' : 'hangup').catch(() => { }); });

/* ---------- controls during a call ---------- */
function callMute(on) { const c = CALL.cur; if (!c || !c.micTrack) return; c.muted = on == null ? !c.muted : !!on; c.micTrack.enabled = !c.muted; callState(c); callPaint(); }
async function callCam(on) { const c = CALL.cur; if (!c || !c.pc || !c.tx) return; on = on == null ? !c.camOn : !!on;
  try { if (on) { const t = await callGetCam(); if (CALL.cur !== c) return t.stop(); if (c.camTrack) c.camTrack.stop(); c.camTrack = t; await c.tx.cam.sender.replaceTrack(t); c.camOn = true; callWin(true); }
    else { await c.tx.cam.sender.replaceTrack(null); if (c.camTrack) c.camTrack.stop(); c.camTrack = null; c.camOn = false; } } catch (e) { toast(e.message); }
  callState(c); callAttach(c); callPaint(); }
async function callCamSwap() { const c = CALL.cur; if (!c || !c.camOn) return; const cams = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput'); if (cams.length < 2) return toast('This computer has one camera');
  const now = c.camTrack && c.camTrack.getSettings().deviceId, i = cams.findIndex(d => d.deviceId === now), next = cams[(i + 1) % cams.length];
  try { const t = await callGetCam(next.deviceId); if (c.camTrack) c.camTrack.stop(); c.camTrack = t; await c.tx.cam.sender.replaceTrack(t); callPrefs().callCam = next.deviceId; save(); toast(next.label || 'Camera switched'); callAttach(c); } catch (e) { toast(e.message); } }
async function callShare(id, sound) {
  const c = CALL.cur; if (!c || !c.pc || !c.tx) return; let s;
  try { if (window.tpDesktop && tpDesktop.calls) { if (!(await tpDesktop.calls.pick(id, !!sound))) throw new Error('Pick a screen or window'); }
    s = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 30 } }, audio: !!sound }); }
  catch (e) { return toast(/NotAllowed|Abort/i.test(e.name) ? 'Sharing didn\'t start' : e.message || 'Sharing didn\'t start'); }
  if (CALL.cur !== c) return s.getTracks().forEach(t => t.stop());
  await callShareStop(true);
  const v = s.getVideoTracks()[0], a = s.getAudioTracks()[0]; if (!v) return; try { v.contentHint = 'detail'; } catch (e) { }
  c.scrTrack = v; c.scaTrack = a || null; v.onended = () => { if (CALL.cur === c && c.scrTrack === v) callShareStop(); };
  await c.tx.scr.sender.replaceTrack(v); try { const p = c.tx.scr.sender.getParameters(); p.encodings = p.encodings && p.encodings.length ? p.encodings : [{}]; p.encodings[0].maxBitrate = 2.5e6; p.degradationPreference = 'maintain-resolution'; await c.tx.scr.sender.setParameters(p); } catch (e) { }
  if (a) { try { a.contentHint = 'music'; } catch (e) { } await c.tx.sca.sender.replaceTrack(a); }
  c.screenOn = true; callState(c); callAttach(c); callWin(true); callPaint(); toast(a ? 'Sharing your screen and its sound' : 'Sharing your screen');
}
async function callShareStop(quiet) { const c = CALL.cur; if (!c || !c.tx) return; const had = c.screenOn; for (const t of [c.scrTrack, c.scaTrack]) if (t) try { t.stop(); } catch (e) { }
  c.scrTrack = c.scaTrack = null; c.screenOn = false; try { await c.tx.scr.sender.replaceTrack(null); await c.tx.sca.sender.replaceTrack(null); } catch (e) { }
  if (!quiet) { callState(c); callAttach(c); callPaint(); if (had) toast('You stopped sharing'); } }
async function callSetMic(id) { const c = CALL.cur; callPrefs().callMic = id || ''; save(); if (!c || !c.micTrack || !c.tx) return; try { const t = await callGetMic(); t.enabled = !c.muted; c.micTrack.stop(); c.micTrack = t; await c.tx.mic.sender.replaceTrack(t); } catch (e) { toast(e.message); } }
async function callSetOut(id) { callPrefs().callOut = id || ''; save(); const c = CALL.cur; for (const a of (c && c.audios) || []) if (a.setSinkId) a.setSinkId(id || '').catch(() => { }); if (CALL.ac && CALL.ac.setSinkId) CALL.ac.setSinkId(id || '').catch(() => { }); }

/* ---------- ringtone (made here, no file), ringback and the end chime ---------- */
function callTone(kind) {
  if (CALL.tone) { clearInterval(CALL.tone.t); CALL.tone.stop(); CALL.tone = null; } if (!kind) return;
  try { const ac = CALL.ac || (CALL.ac = new AudioContext()); if (ac.state === 'suspended') ac.resume().catch(() => { }); if (callPrefs().callOut && ac.setSinkId && !CALL.acSink) { CALL.acSink = true; ac.setSinkId(callPrefs().callOut).catch(() => { }); }
    const out = ac.createGain(); out.gain.value = kind === 'ring' ? .32 : .16; out.connect(ac.destination); const live = new Set();
    const note = (f, at, len, type = 'sine') => { const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.value = f; g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(1, at + .012); g.gain.exponentialRampToValueAtTime(.001, at + len); o.connect(g); g.connect(out); o.start(at); o.stop(at + len + .05); live.add(o); o.onended = () => live.delete(o); };
    const ring = () => { const t = ac.currentTime + .02; [[659.3, 0], [987.8, .16], [1318.5, .32], [987.8, .62], [1318.5, .78]].forEach(([f, d]) => { note(f, t + d, .5); note(f * 2, t + d, .18, 'triangle'); }); }; /* a bright marimba-like phrase, every 2.6 s */
    const back = () => { const t = ac.currentTime + .02; note(440, t, 1.1); note(480, t, 1.1); };
    if (kind === 'end') { const t = ac.currentTime + .02; note(660, t, .22); note(440, t + .18, .34); setTimeout(() => out.disconnect(), 900); return; }
    const f = kind === 'ring' ? ring : back; f(); CALL.tone = { t: setInterval(f, kind === 'ring' ? 2600 : 3600), stop: () => { live.forEach(o => { try { o.stop(); } catch (e) { } }); setTimeout(() => out.disconnect(), 100); } };
  } catch (e) { }
}

/* ---------- history lines in the chat ---------- */
async function callHistLoad(chatId) {
  if (!chatId || !callOk() || CALL.histBusy[chatId]) return; CALL.histBusy[chatId] = true;
  try { const r = await srvJson('GET', '/v1/call/history?chat=' + encodeURIComponent(chatId) + '&limit=100'); if (!r || !r.ok) { CALL.hist[chatId] = { at: Date.now(), list: (CALL.hist[chatId] || {}).list || [], err: true }; return; } /* tried; again on the next call event or in a minute */
    if (r && r.ok) { CALL.hist[chatId] = { at: Date.now(), list: r.data.calls || [] }; const M = msgM(); if (M && M.open === chatId && typeof msgPaintConvBody === 'function') msgPaintConvBody(); } }
  finally { CALL.histBusy[chatId] = false; }
}
/** the chat's messages with its calls between them, by time (calls older than the loaded messages wait until those load) */
function callRows(chatId, list, more) {
  const H = CALL.hist[chatId]; if (!H || (H.err && Date.now() - H.at > 60e3)) { if (callOk() && !CALL.histBusy[chatId]) setTimeout(() => callHistLoad(chatId), 0); if (!H) return list; }
  const calls = H.list.filter(x => x.status !== 'ringing' && x.status !== 'active').slice().sort((a, b) => a.created - b.created); if (!calls.length) return list;
  const first = list.length ? list[0].at : 0, out = []; let i = 0;
  for (const m of list) { while (i < calls.length && calls[i].created <= m.at) { if (!(more && calls[i].created < first)) out.push({ callRow: calls[i], at: calls[i].created }); i++; } out.push(m); }
  for (; i < calls.length; i++) out.push({ callRow: calls[i], at: calls[i].created });
  return out;
}
function callLineText(x) {
  const v = x.video ? 'Video call' : 'Call', dur = x.duration ? ' · ' + callFmt(x.duration) : '';
  if (x.status === 'ended') return { t: v + dur, cls: x.outgoing ? 'out' : 'in', ic: x.outgoing ? 'callOut' : 'callIn' };
  if (x.status === 'declined') return x.outgoing ? { t: v + ' declined', cls: 'miss', ic: 'callMiss' } : { t: 'Declined ' + v.toLowerCase(), cls: 'in', ic: 'callIn' };
  if (x.status === 'busy') return x.outgoing ? { t: 'Busy', cls: 'miss', ic: 'callMiss' } : { t: 'Missed ' + v.toLowerCase(), cls: 'miss', ic: 'callMiss' };
  if (x.status === 'missed') return x.outgoing ? { t: x.reason === 'cancel' ? 'Cancelled ' + v.toLowerCase() : 'No answer', cls: 'out', ic: 'callOut' } : { t: 'Missed ' + v.toLowerCase(), cls: 'miss', ic: 'callMiss' };
  return { t: v, cls: 'out', ic: 'call' };
}
function callLineHTML(x) { const L = callLineText(x), time = new Date(x.created).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return `<div class="mb-call ${L.cls}" data-call="${esc(x.id)}"><span class="mbc-pill">${ico(L.ic, 15)}<b>${esc(L.t)}</b><small>${esc(time)}</small>${!x.outgoing && L.cls === 'miss' ? `<button class="mbc-back" data-act="call-start" data-k="${esc(x.chatId)}" data-v="${x.video ? 1 : 0}">Call back</button>` : ''}</span></div>`; }
/** the call buttons in a chat's header (DMs only) */
function callHeadBtns(c) { if (!c || c.kind !== 'dm' || !callShellOk()) return ''; const on = CALL.cur && CALL.cur.chatId === c.id;
  return `<button class="soc-ib call-hb${on ? ' on' : ''}" data-act="call-start" data-k="${esc(c.id)}" data-v="0" title="Voice call" aria-label="Voice call">${ico('call', 18)}</button><button class="soc-ib call-hb" data-act="call-start" data-k="${esc(c.id)}" data-v="1" title="Video call" aria-label="Video call">${ico('cam', 18)}</button>`; }
/** Settings › Notifications */
function callSetRows(P) { if (!callShellOk()) return setRow('Calls', 'Voice and video calls need the next installer. Until then this computer shows no call buttons and does not ring.', `<span class="call-need">Needs the next installer</span>`); return setRow('Call ringtone', 'Incoming calls ring with a sound. Off: the call card still shows. Do not disturb and muted chats ring quietly too.', `<button class="switch" role="switch" aria-checked="${P.callRing !== false}" aria-label="Call ringtone" data-act="call-ringtog"></button>`); }

/* ---------- the incoming-call card and missed-call cards (bottom right, like the notification cards) ---------- */
function callMissedCard(call) { if (!call || !call.chatId || CALL.missed.some(x => x.id === call.id)) return; if (callPrefs().dnd) return; const x = { id: call.id, chatId: call.chatId, peer: call.peer || {}, video: !!call.video, at: Date.now() };
  CALL.missed.push(x); CALL.missed = CALL.missed.slice(-2); x.t = setTimeout(() => { CALL.missed = CALL.missed.filter(y => y !== x); callCardPaint(); }, 15e3); callCardPaint(); }
function callCardPaint() {
  let el = document.getElementById('callnt'); const c = CALL.cur, ring = c && (c.status === 'incoming');
  if (!ring && !CALL.missed.length) { if (el) el.remove(); document.body.classList.remove('call-nt'); return; }
  if (!el) { el = document.createElement('div'); el.id = 'callnt'; el.className = 'ntstack callnt'; el.setAttribute('aria-live', 'assertive'); document.body.appendChild(el); }
  el.style.setProperty('--nt-bot', ((UI.mfBot || 96) + 60) + 'px');
  const card = (cc, who, kind, body, acts) => `<article class="ntc ntc-call ${kind}" data-call="${esc(cc.id)}" role="${kind === 'ring' ? 'alertdialog' : 'status'}" aria-label="${esc(who.name)}: ${esc(body)}"><div class="ntc-h">${socAv(who.P)}<div class="ntc-m"><b>${esc(who.name)}</b><p class="ntc-t">${body}</p></div>${kind !== 'ring' ? `<button class="soc-ib sm ntc-x" data-act="call-mx" data-k="${esc(cc.id)}" aria-label="Dismiss" title="Dismiss">${ico('x', 14)}</button>` : ''}</div><div class="ntc-a call-acts">${acts}</div></article>`;
  const html = [];
  if (ring) { const w = callWho(c); html.push(card(c, w, 'ring', `${ico(c.video ? 'cam' : 'call', 15)} Incoming ${c.video ? 'video' : 'voice'} call${c.silent ? ' <small>(quiet)</small>' : ''}`,
    `<button class="btn call-no" data-act="call-decline">${ico('callEnd', 16)} Decline</button>${c.video ? `<button class="btn call-yes" data-act="call-accept" data-v="0">${ico('call', 16)} Voice</button><button class="btn call-yes" data-act="call-accept" data-v="1">${ico('cam', 16)} Accept</button>` : `<button class="btn call-yes" data-act="call-accept" data-v="0">${ico('call', 16)} Accept</button>`}`)); }
  for (const x of CALL.missed) { const w = callWho(x); html.push(card(x, w, 'miss', `${ico('callMiss', 15)} Missed ${x.video ? 'video ' : ''}call`, `<button class="btn sm" data-act="call-start" data-k="${esc(x.chatId)}" data-v="${x.video ? 1 : 0}">${ico('call', 14)} Call back</button><button class="btn sm" data-act="call-openchat" data-k="${esc(x.chatId)}">Open chat</button>`)); }
  el.innerHTML = html.join('');
  document.body.classList.add('call-nt'); document.documentElement.style.setProperty('--callnt-h', (el.offsetHeight + 10) + 'px');
}

/* ---------- the in-call bar (every page) and the call window ---------- */
function callUi() { callCardPaint(); const c = CALL.cur; if (!c || c.status === 'incoming') return; if (!document.getElementById('callbar')) {
  const b = document.createElement('div'); b.id = 'callbar'; b.className = 'callbar'; b.setAttribute('role', 'region'); b.setAttribute('aria-label', 'Call');
  b.innerHTML = `<button class="cb-who" data-act="call-win" title="Open the call window"><span class="cb-av"></span><span class="cb-m"><b></b><small class="cb-st"></small></span></button>
    <span class="cb-btns"><button class="cbb" data-act="call-mute"></button><button class="cbb" data-act="call-cam"></button><button class="cbb" data-act="call-share"></button><button class="cbb" data-act="call-dev" title="Microphone, camera and speakers" aria-label="Call settings">${ico('vol', 18)}</button><button class="cbb" data-act="call-win" data-k="toggle"></button><button class="cbb end" data-act="call-hang" title="Hang up" aria-label="Hang up">${ico('callEnd', 20)}</button></span>`;
  document.body.appendChild(b); document.body.classList.add('call-on'); }
  if (c.video || c.camOn) callWin(true); callPaint(); }
function callWin(open) { const c = CALL.cur; if (!c) return; let w = document.getElementById('callwin');
  if (open === false || (open == null && w)) { if (w) w.remove(); callPaint(); return; } if (w) return callPaint();
  w = document.createElement('section'); w.id = 'callwin'; w.className = 'callwin'; w.setAttribute('aria-label', 'Call window');
  w.innerHTML = `<header class="cw-h"><span class="cw-av"></span><span class="cw-m"><b></b><small class="cw-st"></small></span><span class="grow"></span><button class="soc-ib" data-act="call-full" title="Full screen" aria-label="Full screen">${ico('expand', 18)}</button><button class="soc-ib" data-act="call-win" data-k="close" title="Back to the bar" aria-label="Back to the bar">${ico('shrink', 18)}</button></header>
    <div class="cw-stage"><div class="cw-main"><video class="cw-vid cw-rscr" autoplay playsinline muted></video><video class="cw-vid cw-rcam" autoplay playsinline muted></video><div class="cw-idle"><span class="cw-big"></span><b></b><small></small></div></div>
      <video class="cw-tile cw-rcam2" autoplay playsinline muted title="Their camera"></video><div class="cw-self"><video class="cw-vid cw-lcam" autoplay playsinline muted></video><span class="cw-shr">${ico('screen', 14)} You're sharing</span></div><span class="cw-mute">${ico('micOff', 14)} Muted</span></div>
    <footer class="cw-ctl"><button class="cbb big" data-act="call-mute"></button><button class="cbb big" data-act="call-cam"></button><button class="cbb big" data-act="call-camswap" title="Switch camera" aria-label="Switch camera">${ico('camSwap', 20)}</button><button class="cbb big" data-act="call-share"></button><button class="cbb big" data-act="call-dev" title="Microphone, camera and speakers" aria-label="Call settings">${ico('gear', 20)}</button><button class="cbb big end" data-act="call-hang" title="Hang up" aria-label="Hang up">${ico('callEnd', 22)}</button></footer>`;
  document.body.appendChild(w); callAttach(c); callPaint(); }
/* the other person's tracks into the window's video elements, their voice and screen sound into audio elements */
function callAttach(c) {
  if (!c) return; const set = (el, ms) => { if (el && el.srcObject !== ms) { el.srcObject = ms || null; if (ms) el.play().catch(() => { }); } };
  c.audios = c.audios || [];
  for (const k of ['mic', 'sca']) { const ms = c.remote[k]; if (!ms) continue; let a = c.audios.find(x => x.dataset.k === k); if (!a) { a = new Audio(); a.dataset.k = k; a.autoplay = true; if (callPrefs().callOut && a.setSinkId) a.setSinkId(callPrefs().callOut).catch(() => { }); c.audios.push(a); } if (a.srcObject !== ms) { a.srcObject = ms; a.play().catch(() => { }); } }
  const w = document.getElementById('callwin'); if (!w) return;
  set(w.querySelector('.cw-rscr'), c.remote.scr); set(w.querySelector('.cw-rcam'), c.remote.cam); set(w.querySelector('.cw-rcam2'), c.remote.cam);
  const self = c.camOn && c.camTrack ? (c.selfMs && c.selfMs.getVideoTracks()[0] === c.camTrack ? c.selfMs : (c.selfMs = new MediaStream([c.camTrack]))) : null; set(w.querySelector('.cw-lcam'), self);
}
/* full screen: the call window fills the app's window and the app's window fills the screen (the shell does that, so no page
   needs the fullscreen permission); a browser uses its own full screen. Esc or the button again comes back. */
function callFull(on) { const w = document.getElementById('callwin'); if (!w) return; on = on == null ? !w.classList.contains('full') : !!on; w.classList.toggle('full', on);
  if (window.tpDesktop && tpDesktop.calls && tpDesktop.calls.fullscreen) tpDesktop.calls.fullscreen(on).catch(() => { });
  else if (on && !document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => { }); else if (!on && document.fullscreenElement) document.exitFullscreen().catch(() => { });
  const b = w.querySelector('[data-act="call-full"]'); if (b) { b.innerHTML = ico(on ? 'shrink' : 'expand', 18); b.title = on ? 'Leave full screen' : 'Full screen'; b.setAttribute('aria-label', b.title); b.setAttribute('aria-pressed', String(on)); } }
function callPaint() {
  const c = CALL.cur; if (!c) return; const w = callWho(c), act = c.status === 'active';
  const st = c.status === 'calling' ? 'Calling…' : c.status === 'ringing' ? 'Ringing…' : c.status === 'connecting' ? 'Connecting…' : c.reconnecting ? 'Reconnecting…' : act ? callFmt(Date.now() - (c.startAt || Date.now())) : '';
  const btn = (el, k) => { if (!el) return; const on = k === 'mute' ? c.muted : k === 'cam' ? c.camOn : c.screenOn, big = el.classList.contains('big') ? 20 : 18;
    const [icn, label] = k === 'mute' ? [c.muted ? 'micOff' : 'mic', c.muted ? 'Unmute' : 'Mute'] : k === 'cam' ? [c.camOn ? 'cam' : 'camOff', c.camOn ? 'Turn camera off' : 'Turn camera on'] : [c.screenOn ? 'screenOff' : 'screen', c.screenOn ? 'Stop sharing' : 'Share your screen'];
    const h = ico(icn, big) + (k === 'share' && c.screenOn && el.classList.contains('big') ? '<span>Stop sharing</span>' : ''); if (el.innerHTML !== h) el.innerHTML = h; el.title = label; el.setAttribute('aria-label', label); el.setAttribute('aria-pressed', String(!!on)); el.classList.toggle('on', !!on); el.classList.toggle('warn', k === 'mute' && !!c.muted); el.disabled = !c.pc; };
  const b = document.getElementById('callbar');
  if (b) { const av = b.querySelector('.cb-av'), avh = socAv(w.P); if (av.innerHTML !== avh) av.innerHTML = avh; b.querySelector('.cb-m b').textContent = w.name; b.querySelector('.cb-st').textContent = st; b.dataset.st = c.reconnecting ? 'reconnecting' : c.status;
    btn(b.querySelector('[data-act="call-mute"]'), 'mute'); btn(b.querySelector('[data-act="call-cam"]'), 'cam'); btn(b.querySelector('[data-act="call-share"]'), 'share');
    const wb = b.querySelector('[data-act="call-win"][data-k="toggle"]'), wo = !!document.getElementById('callwin'), wh = ico(wo ? 'shrink' : 'expand', 18); if (wb.innerHTML !== wh) wb.innerHTML = wh; wb.title = wo ? 'Close the call window' : 'Open the call window'; wb.setAttribute('aria-label', wb.title); wb.setAttribute('aria-pressed', String(wo)); }
  const x = document.getElementById('callwin');
  if (x) { const av = x.querySelector('.cw-av'), avh = socAv(w.P); if (av.innerHTML !== avh) av.innerHTML = avh; x.querySelector('.cw-m b').textContent = w.name; x.querySelector('.cw-st').textContent = st;
    const big = x.querySelector('.cw-big'), bh = socAv(w.P, 'po-av cw-bigav'); if (big.innerHTML !== bh) big.innerHTML = bh; x.querySelector('.cw-idle b').textContent = w.name; x.querySelector('.cw-idle small').textContent = act ? (c.rstate.cam ? '' : 'Camera off') : st;
    const R = c.rstate || {}; x.classList.toggle('r-scr', !!(R.screen && c.remote.scr)); x.classList.toggle('r-cam', !!(R.cam && c.remote.cam)); x.classList.toggle('l-cam', !!c.camOn); x.classList.toggle('l-scr', !!c.screenOn); x.classList.toggle('r-mute', !!R.mute);
    btn(x.querySelector('[data-act="call-mute"]'), 'mute'); btn(x.querySelector('[data-act="call-cam"]'), 'cam'); btn(x.querySelector('[data-act="call-share"]'), 'share'); const sw = x.querySelector('[data-act="call-camswap"]'); if (sw) sw.disabled = !c.camOn; }
  for (const h of document.querySelectorAll('.call-hb')) h.classList.toggle('on', !!(c && h.dataset.k === c.chatId));
}
setInterval(() => { if (CALL.cur && CALL.cur.status === 'active') callPaint(); }, 1000);

/* ---------- the screen picker: screens and windows with thumbnails (the desktop shell lists them) ---------- */
async function callPickOpen() {
  const c = CALL.cur; if (!c || !c.pc) return; if (c.screenOn) return callShareStop();
  if (!(window.tpDesktop && tpDesktop.calls)) return callShare(null, false); /* a browser: its own picker */
  let el = document.getElementById('callpick'); if (el) el.remove();
  el = document.createElement('div'); el.id = 'callpick'; el.className = 'callpick'; el.innerHTML = `<div class="cp-box" role="dialog" aria-modal="true" aria-label="Share your screen"><header><h2>Share your screen</h2><button class="soc-ib" data-act="call-pickx" aria-label="Close">${ico('x', 18)}</button></header><div class="cp-tabs seg"><button class="on" data-act="call-picktab" data-k="screen">Screens</button><button data-act="call-picktab" data-k="window">Windows</button></div><div class="cp-grid"><div class="soc-empty sm"><span class="soc-spin"></span></div></div><footer>${tpDesktop.calls.platform === 'win32' ? `<label class="cp-snd"><input type="checkbox" id="call-snd"> <span><b>Include computer sound</b><small>They hear what your computer plays: your DAW, and this call too. To keep the call out, pick other speakers for the call in call settings.</small></span></label>` : '<span class="grow"></span>'}<button class="btn" data-act="call-pickx">Cancel</button><button class="btn primary" data-act="call-pickgo" disabled>Share</button></footer></div>`;
  document.body.appendChild(el); el.tab = 'screen'; el.sel = null;
  const list = await tpDesktop.calls.sources().catch(() => []); if (!document.body.contains(el)) return; el.list = list; if (!list.some(x => x.kind === 'screen') && list.some(x => x.kind === 'window')) el.tab = 'window'; callPickPaint();
}
function callPickPaint() { const el = document.getElementById('callpick'); if (!el) return; const L = (el.list || []).filter(x => x.kind === el.tab);
  for (const b of el.querySelectorAll('[data-act="call-picktab"]')) b.classList.toggle('on', b.dataset.k === el.tab);
  el.querySelector('.cp-grid').innerHTML = L.length ? L.map(x => `<button class="cp-src${el.sel === x.id ? ' on' : ''}" data-act="call-picksrc" data-k="${esc(x.id)}" aria-pressed="${el.sel === x.id}"><span class="cp-th"${x.thumb ? ` style="background-image:url('${x.thumb}')"` : ''}></span><span class="cp-n">${x.icon ? `<img src="${x.icon}" alt="">` : ico(x.kind === 'screen' ? 'screen' : 'grid', 14)}<b>${esc(x.name)}</b></span></button>`).join('') : `<div class="soc-empty sm"><p>${el.tab === 'screen' ? 'No screens to share.' : 'No windows to share. Open the program you want to show, then try again.'}</p></div>`;
  el.querySelector('[data-act="call-pickgo"]').disabled = !el.sel; }

/* ---------- call settings: microphone, camera, speakers, ringtone ---------- */
async function callDevOpen(anchor) {
  let el = document.getElementById('calldev'); if (el) { el.remove(); return; }
  const ds = await navigator.mediaDevices.enumerateDevices().catch(() => []), P = callPrefs(), opt = (kind, cur) => ds.filter(d => d.kind === kind).map((d, i) => `<option value="${esc(d.deviceId)}"${d.deviceId === cur ? ' selected' : ''}>${esc(d.label || (kind === 'audioinput' ? 'Microphone ' : kind === 'videoinput' ? 'Camera ' : 'Speakers ') + (i + 1))}</option>`).join('');
  el = document.createElement('div'); el.id = 'calldev'; el.className = 'calldev'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Call settings');
  el.innerHTML = `<h3>Call settings</h3><label>Microphone<select class="field" id="call-mic"><option value="">Computer default</option>${opt('audioinput', P.callMic)}</select></label><label>Camera<select class="field" id="call-camsel"><option value="">Computer default</option>${opt('videoinput', P.callCam)}</select></label><label>Speakers<select class="field" id="call-out"><option value="">Computer default</option>${opt('audiooutput', P.callOut)}</select></label><div class="cd-row"><span>Ringtone</span><button class="switch" role="switch" aria-checked="${P.callRing !== false}" aria-label="Call ringtone" data-act="call-ringtog"></button></div><button class="btn sm" data-act="call-devx">Done</button>`;
  document.body.appendChild(el); const r = anchor && anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : null;
  if (r) { el.style.top = Math.min(innerHeight - el.offsetHeight - 12, r.bottom + 8) + 'px'; el.style.left = Math.max(12, Math.min(innerWidth - el.offsetWidth - 12, r.left + r.width / 2 - el.offsetWidth / 2)) + 'px'; if (r.top > innerHeight / 2) el.style.top = Math.max(12, r.top - el.offsetHeight - 8) + 'px'; }
}
document.addEventListener('change', e => { const t = e.target; if (!t || !t.id) return;
  if (t.id === 'call-mic') callSetMic(t.value); else if (t.id === 'call-out') callSetOut(t.value); else if (t.id === 'call-camsel') { callPrefs().callCam = t.value; save(); const c = CALL.cur; if (c && c.camOn) { callCam(false).then(() => callCam(true)); } } });

/* ---------- actions (data-act="call-…"): handled here, before the app's own click handler ---------- */
async function callAct(a, el) { const k = el.dataset.k;
  switch (a) {
    case 'call-start': return callStart(k, el.dataset.v === '1');
    case 'call-accept': return callAccept(el.dataset.v === '1');
    case 'call-decline': return callDecline();
    case 'call-hang': return callHang();
    case 'call-mute': return callMute();
    case 'call-cam': return callCam();
    case 'call-camswap': return callCamSwap();
    case 'call-share': return callPickOpen();
    case 'call-dev': return callDevOpen(el);
    case 'call-devx': { const d = document.getElementById('calldev'); if (d) d.remove(); return; }
    case 'call-win': return callWin(k === 'close' ? false : k === 'toggle' ? undefined : true);
    case 'call-full': return callFull();
    case 'call-ringtog': { const P = callPrefs(); P.callRing = P.callRing === false; save(); for (const s of document.querySelectorAll('[data-act="call-ringtog"]')) s.setAttribute('aria-checked', String(P.callRing)); if (!P.callRing && CALL.tone && CALL.cur && CALL.cur.status === 'incoming') callTone(null); return; }
    case 'call-mx': { CALL.missed = CALL.missed.filter(x => x.id !== k); return callCardPaint(); }
    case 'call-openchat': { CALL.missed = CALL.missed.filter(x => x.chatId !== k); callCardPaint(); if (S.view !== 'social' && !(S.msgFloat && ($('#msgfloat') || {}).hidden === false)) act('nav', { dataset: { view: 'social' } }); if (S.socFull === 'feed') { S.socFull = ''; save(); socApplyLay(); } const M = msgM(); if (M) { M.box = M.reqs.some(x => x.id === k) ? 'requests' : 'inbox'; msgOpenChat(k); } return; }
    case 'call-picktab': { const p = document.getElementById('callpick'); if (p) { p.tab = k; p.sel = null; callPickPaint(); } return; }
    case 'call-picksrc': { const p = document.getElementById('callpick'); if (p) { p.sel = k; callPickPaint(); } return; }
    case 'call-pickx': { const p = document.getElementById('callpick'); if (p) p.remove(); return; }
    case 'call-pickgo': { const p = document.getElementById('callpick'); if (!p || !p.sel) return; const snd = !!(document.getElementById('call-snd') || {}).checked, id = p.sel; p.remove(); return callShare(id, snd); }
  }
}
document.addEventListener('click', e => { const el = e.target instanceof Element && e.target.closest('[data-act^="call-"]'); if (!el || el.disabled) return; e.preventDefault(); e.stopPropagation(); callAct(el.dataset.act, el).catch(err => toast(err.message || String(err))); }, true);
document.addEventListener('keydown', e => { if (e.key !== 'Escape') return; for (const id of ['callpick', 'calldev']) { const el = document.getElementById(id); if (el) { e.preventDefault(); e.stopPropagation(); el.remove(); return; } }
  const w = document.getElementById('callwin'); if (w && w.classList.contains('full')) { e.preventDefault(); e.stopPropagation(); callFull(false); } }, true);
document.addEventListener('pointerdown', e => { const d = document.getElementById('calldev'); if (d && !(e.target instanceof Element && (d.contains(e.target) || e.target.closest('[data-act="call-dev"]')))) d.remove(); }, true);

/* ---------- looks: Compass's own panels (the theme's islands and buttons), a red hang-up and a green answer ---------- */
document.head.insertAdjacentHTML('beforeend', `<style id="call-css">
.callnt { z-index: 96; } body.call-nt #ntstack { bottom: calc(var(--nt-bot, 156px) + var(--callnt-h, 0px)); }
.ntc-call.ring { border-left: 4px solid #2fbf71; animation: ntIn .2s var(--ease2, ease-out), callPulse 1.6s ease-in-out infinite; } .ntc-call.miss { border-left: 4px solid #ff5d5d; }
@keyframes callPulse { 50% { box-shadow: inset 0 1px 0 var(--isl-hi, transparent), 0 0 0 6px rgba(47,191,113,.16), 0 22px 50px -14px rgba(0,0,0,.7); } }
.ntc-call .ntc-t { display: flex; align-items: center; gap: 6px; font-weight: 700; color: var(--ink2); } .ntc-call .ntc-t small { font-weight: 400; color: var(--ink3); }
.call-acts .btn { font-size: 15px; padding: 9px 16px; } .call-acts .btn.sm { font-size: 14px; padding: 7px 13px; }
#callnt .btn.call-yes { background: linear-gradient(180deg, #5fe39c 0%, #2fbf71 48%, #1f9e5a 52%, #2bb468 100%); color: #04150b; border-color: #157544; text-shadow: none; } #callnt .btn.call-yes .ic, #callnt .btn.call-no .ic { color: inherit; }
#callnt .btn.call-no, .cbb.end { background: linear-gradient(180deg, #ff8a8a 0%, #e5484d 48%, #c4323a 52%, #dc4248 100%); color: #fff; border-color: #8f1f25; }
body.call-on #main { margin-top: 60px; } /* the page moves down while a call is on, so the bar never covers its header */
.callbar { position: fixed; z-index: 95; top: 7px; left: calc(var(--side, 220px) + (100vw - var(--side, 220px)) / 2); transform: translateX(-50%); display: flex; align-items: center; gap: 10px; padding: 3px 4px 3px 8px; max-width: calc(100vw - var(--side, 220px) - 32px);
  border-radius: 999px; background: var(--isl, var(--panel)); color: var(--ink); border: 1px solid var(--isl-edge, var(--line)); box-shadow: inset 0 1px 0 var(--isl-hi, transparent), 0 18px 40px -14px rgba(0,0,0,.75); font-family: Arial, Helvetica, sans-serif; -webkit-backdrop-filter: blur(16px); backdrop-filter: blur(16px); animation: ntIn .2s var(--ease2, ease-out); }
.callbar::before { content: ''; width: 10px; height: 10px; border-radius: 50%; background: #2fbf71; box-shadow: 0 0 10px #2fbf71; flex: none; margin-left: 4px; }
.callbar[data-st="calling"]::before, .callbar[data-st="ringing"]::before, .callbar[data-st="connecting"]::before, .callbar[data-st="reconnecting"]::before { background: #f5b942; box-shadow: 0 0 10px #f5b942; animation: callBlink 1s ease-in-out infinite; } @keyframes callBlink { 50% { opacity: .3; } }
.cb-who { display: flex; align-items: center; gap: 9px; min-width: 0; background: none; border: 0; color: inherit; padding: 0 4px; cursor: pointer; font: inherit; text-align: left; } .cb-av .po-av { width: 34px; height: 34px; font-size: 15px; }
.cb-m { display: flex; flex-direction: column; min-width: 0; } .cb-m b { font-size: 15.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 220px; } .cb-st { font-size: 14px; color: var(--ink2); font-variant-numeric: tabular-nums; }
.cb-btns { display: flex; gap: 6px; }
.cbb { width: 40px; height: 40px; border-radius: 50%; display: inline-grid; place-items: center; color: var(--b-ink, var(--ink)); background: var(--b-bg, var(--panel2)); border: 1px solid var(--b-edge, var(--line)); box-shadow: inset 0 1px 0 var(--b-hi, transparent), 0 4px 10px -4px var(--b-drop, rgba(0,0,0,.5)); cursor: pointer; transition: transform .2s var(--ease), filter .2s; }
.cbb:hover { filter: brightness(1.15); } .cbb:active { transform: scale(.94); } .cbb:disabled { opacity: .45; cursor: default; filter: none; }
.cbb.on { background: var(--s-bg, var(--ink)); color: var(--s-ink, var(--onink)); border-color: var(--s-edge, var(--ink)); } .cbb.warn { background: linear-gradient(180deg, #ffd27a, #f5a524 50%, #d98a0b 52%, #f0a52a); color: #1d1300; border-color: #8a5a00; }
.cbb.big { width: 54px; height: 54px; } .cbb.big span { display: none; } .cbb:focus-visible, .cb-who:focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
.callwin { position: fixed; z-index: 94; top: 64px; bottom: calc(var(--mf-bot, 96px) + 8px); left: calc(var(--side, 220px) + 24px); right: 24px; display: flex; flex-direction: column; border-radius: 20px; overflow: hidden;
  background: #06080c; color: #eef3fa; border: 1px solid var(--isl-edge, rgba(205,225,255,.15)); box-shadow: 0 30px 80px -20px rgba(0,0,0,.85); font-family: Arial, Helvetica, sans-serif; animation: ntIn .22s var(--ease2, ease-out); }
.callwin.full { inset: 0; z-index: 130; border-radius: 0; border: 0; }
.cw-h .grow, .cp-box footer .grow { flex: 1; } .cw-h { display: flex; align-items: center; gap: 12px; padding: 12px 14px; background: linear-gradient(180deg, rgba(15,19,26,.96), rgba(15,19,26,.8)); border-bottom: 1px solid rgba(196,218,255,.10); } .cw-h .soc-ib { color: #eef3fa; }
.cw-av .po-av { width: 40px; height: 40px; font-size: 16px; } .cw-m { display: flex; flex-direction: column; } .cw-m b { font-size: 17px; } .cw-st { font-size: 15px; color: rgba(232,240,250,.8); font-variant-numeric: tabular-nums; }
.cw-stage { position: relative; flex: 1; min-height: 0; overflow: hidden; background: radial-gradient(circle at 50% 40%, #121924, #06080c 70%); }
.cw-main { position: absolute; inset: 0; display: grid; place-items: center; overflow: hidden; } .cw-main .cw-vid { position: absolute; inset: 0; } .cw-vid { width: 100%; height: 100%; object-fit: contain; display: none; background: #000; }
.cw-idle { display: flex; flex-direction: column; align-items: center; gap: 10px; text-align: center; } .cw-idle b { font-size: 24px; } .cw-idle small { font-size: 16px; color: rgba(232,240,250,.75); } .cw-bigav { width: 132px !important; height: 132px !important; font-size: 52px !important; box-shadow: 0 0 0 6px rgba(120,188,255,.14); }
.callwin.r-cam .cw-rcam, .callwin.r-scr .cw-rscr { display: block; } .callwin.r-scr .cw-rcam, .callwin.r-cam .cw-idle, .callwin.r-scr .cw-idle { display: none; } .callwin.r-cam .cw-rcam { object-fit: cover; }
.cw-tile { display: none; position: absolute; top: 14px; right: 14px; width: 22%; max-width: 260px; aspect-ratio: 16 / 9; object-fit: cover; border-radius: 12px; border: 2px solid rgba(238,243,250,.85); background: #000; box-shadow: 0 10px 30px -10px #000; } .callwin.r-scr.r-cam .cw-tile { display: block; }
.cw-self { display: none; position: absolute; right: 16px; bottom: 16px; width: 20%; max-width: 240px; min-width: 150px; aspect-ratio: 16 / 9; border-radius: 12px; overflow: hidden; border: 2px solid rgba(238,243,250,.85); background: #0f131a; box-shadow: 0 10px 30px -10px #000; }
.callwin.l-cam .cw-self, .callwin.l-scr .cw-self { display: block; } .callwin.l-cam .cw-lcam { display: block; object-fit: cover; transform: scaleX(-1); } .cw-shr { display: none; position: absolute; left: 8px; bottom: 8px; padding: 4px 9px; border-radius: 99px; font-size: 13px; font-weight: 700; background: #78bcff; color: #06080c; align-items: center; gap: 5px; } .callwin.l-scr .cw-shr { display: inline-flex; }
.cw-mute { display: none; position: absolute; left: 16px; top: 14px; padding: 6px 11px; border-radius: 99px; font-size: 14px; font-weight: 700; background: rgba(6,8,12,.78); color: #eef3fa; align-items: center; gap: 6px; } .callwin.r-mute .cw-mute { display: inline-flex; }
.cw-ctl { display: flex; justify-content: center; gap: 12px; padding: 14px; background: linear-gradient(0deg, rgba(15,19,26,.96), rgba(15,19,26,.82)); border-top: 1px solid rgba(196,218,255,.10); }
.callpick { position: fixed; inset: 0; z-index: 120; display: grid; place-items: center; background: var(--scrim, rgba(0,0,0,.6)); font-family: Arial, Helvetica, sans-serif; }
.cp-box { width: min(860px, calc(100vw - 48px)); max-height: calc(100vh - 80px); display: flex; flex-direction: column; gap: 14px; padding: 18px 20px; border-radius: 20px; background: var(--isl, var(--panel)); color: var(--ink); border: 1px solid var(--isl-edge, var(--line)); box-shadow: 0 30px 80px -20px rgba(0,0,0,.8); }
.cp-box header { display: flex; align-items: center; } .cp-box h2 { flex: 1; margin: 0; font-size: 22px; } .cp-tabs { align-self: flex-start; }
.cp-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 14px; overflow: auto; min-height: 160px; padding: 2px; }
.cp-src { display: flex; flex-direction: column; gap: 8px; padding: 8px; border-radius: 14px; background: var(--panel2); border: 2px solid transparent; color: var(--ink); cursor: pointer; text-align: left; font: inherit; } .cp-src:hover { border-color: var(--line2, var(--line)); } .cp-src.on { border-color: var(--accent); box-shadow: 0 0 0 3px rgba(120,188,255,.25); }
.cp-th { display: block; width: 100%; height: 0; padding-bottom: 56.25%; flex: none; border-radius: 9px; background: #000 center / contain no-repeat; } .cp-n { display: flex; align-items: center; gap: 7px; min-width: 0; } .cp-n b { font-size: 15px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .cp-n img { width: 18px; height: 18px; }
.cp-box footer { display: flex; align-items: center; gap: 10px; } .cp-snd { flex: 1; display: flex; gap: 10px; align-items: flex-start; cursor: pointer; } .cp-snd input { width: 20px; height: 20px; margin-top: 2px; accent-color: var(--accent); } .cp-snd span { display: flex; flex-direction: column; gap: 3px; } .cp-snd b { font-size: 15.5px; } .cp-snd small { font-size: 13.5px; color: var(--ink2); line-height: 1.35; }
.calldev { position: fixed; z-index: 125; top: 64px; right: 24px; width: 320px; display: flex; flex-direction: column; gap: 12px; padding: 16px; border-radius: 16px; background: var(--isl, var(--panel)); color: var(--ink); border: 1px solid var(--isl-edge, var(--line)); box-shadow: 0 24px 60px -16px rgba(0,0,0,.8); font-family: Arial, Helvetica, sans-serif; }
.calldev h3 { margin: 0; font-size: 18px; } .calldev label { display: flex; flex-direction: column; gap: 5px; font-size: 14px; font-weight: 700; color: var(--ink2); } .calldev select { font-size: 15px; padding: 8px 10px; } .calldev .cd-row { display: flex; align-items: center; justify-content: space-between; font-size: 15px; font-weight: 700; } .calldev > .btn { align-self: flex-end; }
.mb-call { display: flex; justify-content: center; margin: 10px 0; } .mbc-pill { display: inline-flex; align-items: center; gap: 8px; padding: 7px 8px 7px 14px; border-radius: 999px; background: var(--panel2); border: 1px solid var(--line); font-size: 14.5px; color: var(--ink); }
.mbc-pill small { color: var(--ink3); font-size: 13px; } .mb-call.miss .mbc-pill { color: #ff6b6b; border-color: rgba(255,93,93,.35); } .mb-call.miss .mbc-pill b { color: var(--ink); } .mb-call.in .mbc-pill .ic, .mb-call.out .mbc-pill .ic { color: #2fbf71; }
.mbc-pill:not(:has(.mbc-back)) { padding-right: 14px; } .mbc-back { border: 0; border-radius: 99px; padding: 5px 11px; font: 700 13px Arial, sans-serif; background: var(--s-bg, var(--ink)); color: var(--s-ink, var(--onink)); cursor: pointer; }
.call-hb.on { color: #2fbf71; }
.call-need { font-size: 13px; font-weight: 700; color: var(--ink2); white-space: nowrap; }
html[data-form="phone"] .callbar { left: 50%; max-width: calc(100vw - 24px); } html[data-form="phone"] .callwin { left: 12px; right: 12px; }
</style>`);
