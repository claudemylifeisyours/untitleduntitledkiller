// Calls on the web and the phone: the browser half of src/calls.js. One-to-one voice and video calls from a chat, with the same
// end-to-end encrypted signaling as the desktop app (page/calls.js) so a browser and the desktop app can call each other.
// The media goes straight between the two devices (WebRTC, DTLS-SRTP); the worker only rings and passes on encrypted signaling.
// This function is copied into the page by mobile.js (callsWebJS), like inkGuard, so it runs in the page's own scope and uses the
// Messages module's names: WM (keys, chats), wmE (shared/e2e.js), wmKeys, wmChat, wmName, wmAv, wmOther, apiM, toast, esc, $.
// Same wire format as the desktop: one RTCPeerConnection per call with four fixed transceivers, in this order: microphone, camera,
// screen, screen sound. The caller alone makes offers. A phone or browser does not start a screen share (the desktop can), but it
// shows the screen the other side shares. Hooks in mobile.js: wmPaintHead (wcHeadBtns), wmPaintBody (wcRows, wcLine), the
// [data-wc] click handler below. The call screen (#wc) and the incoming-call card (#wc-in) are their own overlays.
export function callsWeb() {
  const WC = window.WC = { sock: null, seq: 0, seen: new Set(), fails: 0, polling: false, connecting: false, cur: null, hist: {}, histBusy: {}, gen: 0, off: 0, tone: null, ac: null, q: Promise.resolve() };
  const RING_MS = 45e3, STUN = [{ urls: ['stun:stun.cloudflare.com:3478'] }], MIDS = ['mic', 'cam', 'scr', 'sca'];
  const IC = { call: 'M5 4h3.5l1.7 4.3-2.1 1.3a11 11 0 0 0 6.3 6.3l1.3-2.1L20 15.5V19a1.5 1.5 0 0 1-1.6 1.5A16.5 16.5 0 0 1 3.5 5.6 1.5 1.5 0 0 1 5 4z',
    end: 'M3.2 14.6c-.7-.7-.7-1.8 0-2.5C8 7.5 16 7.5 20.8 12.1c.7.7.7 1.8 0 2.5l-1.7 1.6-3.4-1.6.2-2.5a10 10 0 0 0-7.8 0l.2 2.5-3.4 1.6z',
    cam: 'M3 7.5A1.5 1.5 0 0 1 4.5 6h10A1.5 1.5 0 0 1 16 7.5v9a1.5 1.5 0 0 1-1.5 1.5h-10A1.5 1.5 0 0 1 3 16.5zM16 10.5l5-3v9l-5-3',
    camOff: 'M3 7.5A1.5 1.5 0 0 1 4.5 6h10A1.5 1.5 0 0 1 16 7.5v9a1.5 1.5 0 0 1-1.5 1.5h-10A1.5 1.5 0 0 1 3 16.5zM16 10.5l5-3v9l-5-3M2 3l19 19',
    mic: 'M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zM6 11a6 6 0 0 0 12 0M12 17v4',
    micOff: 'M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zM6 11a6 6 0 0 0 12 0M12 17v4M3 3l18 18',
    flip: 'M3 7.5A1.5 1.5 0 0 1 4.5 6h10A1.5 1.5 0 0 1 16 7.5v9a1.5 1.5 0 0 1-1.5 1.5h-10A1.5 1.5 0 0 1 3 16.5zM16 10.5l5-3v9l-5-3M7 11a2.6 2.6 0 0 1 4.6-1.4M12 13a2.6 2.6 0 0 1-4.6 1.4M11.6 8v1.8H9.8M7.4 16v-1.8h1.8',
    min: 'M6 9l6 6 6-6', max: 'M6 15l6-6 6 6', in: 'M5 4h3.5l1.7 4.3-2.1 1.3a11 11 0 0 0 6.3 6.3l1.3-2.1L20 15.5V19a1.5 1.5 0 0 1-1.6 1.5A16.5 16.5 0 0 1 3.5 5.6 1.5 1.5 0 0 1 5 4zM20 3l-5 5M15 4v4h4',
    out: 'M5 4h3.5l1.7 4.3-2.1 1.3a11 11 0 0 0 6.3 6.3l1.3-2.1L20 15.5V19a1.5 1.5 0 0 1-1.6 1.5A16.5 16.5 0 0 1 3.5 5.6 1.5 1.5 0 0 1 5 4zM15 8l5-5M16 3h4v4',
    miss: 'M5 4h3.5l1.7 4.3-2.1 1.3a11 11 0 0 0 6.3 6.3l1.3-2.1L20 15.5V19a1.5 1.5 0 0 1-1.6 1.5A16.5 16.5 0 0 1 3.5 5.6 1.5 1.5 0 0 1 5 4zM15 3l5 5M20 3l-5 5' };
  const ico = (k, n) => '<svg width="' + (n || 22) + '" height="' + (n || 22) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + IC[k] + '"/></svg>';
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const fmt = ms => { const s = Math.max(0, Math.round(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = String(s % 60).padStart(2, '0'); return h ? h + ':' + String(m).padStart(2, '0') + ':' + x : m + ':' + x; };
  /* the server's answers as { ok, data, error } so a refusal is a value, not an exception */
  const api = async (method, path, body) => { try { return { ok: true, data: await apiM(method, path, body) }; } catch (e) { return { ok: false, error: e.message || 'Error', code: e.code || null, status: e.status || 0 }; } };
  const ready = () => { try { return !!(WM && WM.st === 'ready' && WM.dev && auth.currentUser); } catch (e) { return false; } };
  const chatOf = id => ready() ? WM.chats.concat(WM.reqs).find(c => c.id === id) || null : null;
  const nameOf = c => { const ch = chatOf(c.chatId), h = c.peer && c.peer.handle; return ch && ch.kind === 'dm' ? wmName(ch) : h ? '@' + h : 'Someone'; };
  const avOf = c => { const ch = chatOf(c.chatId); return ch ? wmAv(ch, 'wc-av') : '<span class="wm-av wc-av"><b>' + esc((nameOf(c)[0] || '?').toUpperCase()) + '</b></span>'; };

  /* ---------- the live connection to my CallBox: a WebSocket, or a long poll if sockets keep failing ---------- */
  function tick() {
    if (!ready()) { if (WC.sock) { try { WC.sock.close(); } catch (e) { } WC.sock = null; } WC.gen++; WC.polling = false; return; }
    if (WC.sock || WC.connecting || WC.polling) return;
    if (WC.off && Date.now() - WC.off < 10 * 60e3) return; /* a server without calls: ask again in 10 minutes */
    if (WC.fails >= 3) { pollLoop(); return; } connect();
  }
  async function connect() {
    const g = WC.gen; WC.connecting = true;
    try {
      const r = await api('POST', '/v1/call/ws-ticket', { device: WM.dev.id });
      if (!r.ok) { if (/not enabled|not found/i.test(r.error) || r.status === 404 || r.status === 503) { WC.off = Date.now(); return; } throw new Error(r.error); }
      WC.off = 0; if (g !== WC.gen) return;
      const ws = new WebSocket(location.origin.replace(/^http/, 'ws') + r.data.url + '&after=' + WC.seq); let opened = false;
      ws.onopen = () => { opened = true; WC.fails = 0; ws.send(JSON.stringify({ t: 'ping' })); };
      ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch (x) { return; } if (m.t === 'hello') { (m.events || []).forEach(event); WC.seq = Math.max(WC.seq, m.seq || 0); return; } if (m.t === 'pong') return; event(m); };
      ws.onclose = () => { if (WC.sock === ws) WC.sock = null; clearInterval(ws.pingT); if (!opened) WC.fails++; };
      ws.onerror = () => { };
      ws.pingT = setInterval(() => { try { ws.send(JSON.stringify({ t: 'ping' })); } catch (e) { } }, 25e3); WC.sock = ws;
    } catch (e) { WC.fails++; } finally { WC.connecting = false; }
  }
  async function pollLoop() {
    WC.polling = true; const g = ++WC.gen; let bad = 0;
    while (WC.polling && g === WC.gen && ready()) {
      const r = await api('GET', '/v1/call/poll?device=' + encodeURIComponent(WM.dev.id) + '&after=' + WC.seq + '&wait=20');
      if (r.ok) { bad = 0; (r.data.events || []).forEach(event); WC.seq = Math.max(WC.seq, r.data.seq || 0); } else { bad++; await sleep(Math.min(30e3, 2000 * bad)); }
      if (bad > 2 && !WC.cur) { WC.fails = 0; break; }
    }
    if (g === WC.gen) WC.polling = false;
  }
  setInterval(tick, 3000); setTimeout(tick, 800);

  /* ---------- end-to-end encrypted signaling to the other person's devices in this chat ---------- */
  async function peerDevs(c, fresh) {
    const k = await wmKeys(c.chatId, fresh), mem = k.list.members.find(m => m.uid === c.peer.uid);
    const ids = new Set(((mem && mem.devices) || []).filter(d => !d.revoked).map(d => d.id)); return k.recipients.filter(r => ids.has(r.id));
  }
  async function seal(c, payload, fresh) {
    const E = wmE(); let to = await peerDevs(c, fresh); if (c.peerDev) to = to.filter(r => r.id === c.peerDev);
    if (!to.length) { if (!fresh) return seal(c, payload, true); throw new Error('Couldn’t find their devices'); }
    const m = await E.encryptMessage({ chatId: 'call:' + c.id, kind: 'call', from: WM.dev, to, plaintext: JSON.stringify(payload) }); return { id: m.id, ct: m.ct, sig: m.sig, keys: m.keys };
  }
  async function open(c, env) {
    const E = wmE(), w = env && (env.keys || []).find(k => k.device === WM.dev.id); if (!w) throw new Error('Not for this device');
    let k = await wmKeys(c.chatId), mem = k.list.members.find(m => m.uid === c.peer.uid);
    if (!(mem && (mem.devices || []).some(d => d.id === env.device))) { k = await wmKeys(c.chatId, true); mem = k.list.members.find(m => m.uid === c.peer.uid); }
    if (!(mem && (mem.devices || []).some(d => d.id === env.device)) || !k.senders.has(env.device)) throw new Error('Not from their device'); /* only the other person's own, certified device */
    const pt = await E.decryptMessage({ me: WM.dev, msg: { id: env.id, chatId: 'call:' + c.id, kind: 'call', device: env.device, ct: env.ct, sig: env.sig, wrapped: w.wrapped }, sender: k.senders.get(env.device) });
    return JSON.parse(E.text(pt));
  }
  const post = (c, what, body) => api('POST', '/v1/call/' + c.id + '/' + what, Object.assign({ device: WM.dev.id }, body || {}));
  async function signal(c, payload) { if (!c.canSignal) return; try { const r = await post(c, 'signal', { env: await seal(c, payload) }); if (r && !r.ok && /ended/i.test(r.error || '')) ended(c, 'Call ended'); } catch (e) { } }
  function iceOut(c, cand) { c.iceOut.push(cand); clearTimeout(c.iceT); c.iceT = setTimeout(() => iceFlush(c), 120); }
  function iceFlush(c) { if (!c.canSignal || !c.iceOut.length || WC.cur !== c) return; signal(c, { type: 'ice', cands: c.iceOut.splice(0, 40) }); if (c.iceOut.length) iceFlush(c); }
  const state = c => signal(c, { type: 'state', mute: !!c.muted, cam: !!c.camOn, screen: false, screenAudio: false });

  /* ---------- media ---------- */
  async function getMic() { try { return (await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })).getAudioTracks()[0]; } catch (e) { throw new Error(/NotAllowed|Permission|Security/i.test(e.name + e.message) ? 'Allow the microphone for this site to make calls.' : 'No microphone was found.'); } }
  async function getCam(facing) { try { return (await navigator.mediaDevices.getUserMedia({ video: Object.assign({ width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } }, facing ? { facingMode: { ideal: facing } } : {}) })).getVideoTracks()[0]; } catch (e) { throw new Error(/NotAllowed|Permission|Security/i.test(e.name + e.message) ? 'Allow the camera for this site to use video.' : 'No camera was found.'); } }
  async function iceServers() { const r = await api('GET', '/v1/call/ice'); return r.ok && Array.isArray(r.data.iceServers) && r.data.iceServers.length ? r.data.iceServers : STUN; }
  async function makePc(c) {
    const pc = new RTCPeerConnection({ iceServers: await iceServers(), bundlePolicy: 'max-bundle' }); c.pc = pc;
    pc.onicecandidate = e => { if (e.candidate && WC.cur === c) iceOut(c, e.candidate.toJSON()); };
    pc.ontrack = e => { const k = MIDS[pc.getTransceivers().indexOf(e.transceiver)]; if (!k) return; c.remote[k] = new MediaStream([e.track]); attach(c); };
    pc.onconnectionstatechange = () => connState(c); return pc;
  }
  const tx = c => { const t = c.pc.getTransceivers(); c.tx = { mic: t[0], cam: t[1], scr: t[2], sca: t[3] }; };
  function connState(c) {
    if (WC.cur !== c || !c.pc) return; const s = c.pc.connectionState;
    if (s === 'connected') { if (c.status !== 'active') { c.status = 'active'; c.startAt = c.startAt || Date.now(); beat(c); } c.reconnecting = false; clearTimeout(c.failT); tone(null); }
    else if (s === 'disconnected' && c.status === 'active') c.reconnecting = true;
    else if (s === 'failed') { c.reconnecting = true; if (c.outgoing && !c.restarted) { c.restarted = true; restart(c); } clearTimeout(c.failT); c.failT = setTimeout(() => { if (WC.cur === c && c.pc && c.pc.connectionState !== 'connected') hang('The call dropped', 'failed'); }, 20e3); }
    paint();
  }
  async function restart(c) { try { const o = await c.pc.createOffer({ iceRestart: true }); await c.pc.setLocalDescription(o); signal(c, { type: 'sdp', desc: { type: 'offer', sdp: c.pc.localDescription.sdp } }); } catch (e) { } }
  function beat(c) { clearInterval(c.beatT); c.beatT = setInterval(async () => { if (WC.cur !== c) return clearInterval(c.beatT); const r = await post(c, 'beat'); if (r.ok && r.data.call && !/^(active|ringing)$/.test(r.data.call.status)) ended(c, 'Call ended'); }, 30e3); }
  async function addIce(c, cands) { for (const x of cands || []) { if (!c.pc || !c.pc.remoteDescription) { c.iceIn.push(x); continue; } try { await c.pc.addIceCandidate(x); } catch (e) { } } }
  const mk = o => Object.assign({ iceOut: [], iceIn: [], remote: {}, rstate: {}, muted: false, camOn: false, canSignal: false, status: 'calling', facing: 'user' }, o);

  /* ---------- placing a call ---------- */
  async function start(chatId, video) {
    if (WC.cur) return toast(WC.cur.chatId === chatId ? 'You’re on this call' : 'You’re already on a call. Hang up first.');
    if (!ready()) return toast('Turn on encrypted messages to make calls');
    if (!window.RTCPeerConnection || !navigator.mediaDevices) return toast('This browser can’t make calls');
    const ch = chatOf(chatId); if (!ch || ch.kind !== 'dm') return toast('Calls work in one-to-one chats');
    const o = wmOther(ch); if (!o.uid) return;
    const c = WC.cur = mk({ id: wmE().newId(), chatId, peer: { uid: o.uid, handle: o.handle || null }, outgoing: true, video: !!video, status: 'calling' }); ui(); tone('back');
    try {
      c.micTrack = await getMic(); if (WC.cur !== c) return stop(c);
      if (video) { try { c.camTrack = await getCam(); c.camOn = true; } catch (e) { toast(e.message); } }
      const pc = await makePc(c); if (WC.cur !== c) return stop(c);
      pc.addTransceiver(c.micTrack, { direction: 'sendrecv' }); pc.addTransceiver(c.camTrack || 'video', { direction: 'sendrecv' }); pc.addTransceiver('video', { direction: 'sendrecv' }); pc.addTransceiver('audio', { direction: 'sendrecv' }); tx(c);
      await pc.setLocalDescription(await pc.createOffer());
      let r; for (let i = 0; i < 2; i++) { r = await api('POST', '/v1/call/start', { id: c.id, chatId, device: WM.dev.id, video: !!video, env: await seal(c, { type: 'offer', sdp: pc.localDescription.sdp, video: !!video }, i > 0) }); if (!(!r.ok && /devices/i.test(r.error || ''))) break; }
      if (WC.cur !== c) { if (r && r.ok) post(c, 'cancel'); return; }
      if (!r.ok) { const busy = r.error === 'Busy'; ended(c, busy ? nameOf(c) + ' is on another call' : r.error || 'Couldn’t call', { quiet: !busy, local: true }); if (!busy) toast(r.error || 'Couldn’t call'); histLoad(chatId); return; }
      c.status = 'ringing'; c.canSignal = true; iceFlush(c); paint(); state(c);
      c.ringT = setTimeout(() => { if (WC.cur === c && c.status === 'ringing') { post(c, 'cancel', { reason: 'timeout' }); ended(c, 'No answer', { local: true }); } }, RING_MS - 1500);
    } catch (e) { if (WC.cur === c) { ended(c, e.message || 'Couldn’t call', { local: true }); toast(e.message || 'Couldn’t call'); } }
  }

  /* ---------- events from the server ---------- */
  function event(ev) {
    if (!ev || !ev.t) return; if (ev.seq) { if (WC.seen.has(ev.seq)) return; WC.seen.add(ev.seq); if (WC.seen.size > 500) WC.seen = new Set([...WC.seen].slice(-200)); WC.seq = Math.max(WC.seq, ev.seq); }
    WC.q = WC.q.then(() => eventX(ev)).catch(e => console.warn('call event', e)); /* one at a time, in order */
  }
  async function eventX(ev) {
    const call = ev.call || {}, c = WC.cur && WC.cur.id === call.id ? WC.cur : null;
    switch (ev.t) {
      case 'ring': {
        if (call.status && call.status !== 'ringing') return;
        if (WC.cur) { if (WC.cur.id !== call.id) post({ id: call.id }, 'decline', { busy: true }); return; }
        const n = mk({ id: call.id, chatId: call.chatId, peer: call.peer, outgoing: false, video: !!call.video, silent: !!call.silent, status: 'incoming', peerDev: ev.env && ev.env.device, at: Date.now() });
        try { const o = await open(n, ev.env); if (!o || o.type !== 'offer' || typeof o.sdp !== 'string') throw new Error('No offer'); n.offer = o.sdp; } catch (e) { console.warn('call: the offer did not open', e); return; }
        if (WC.cur) return; WC.cur = n; ui(); if (!n.silent && !(WM.prefs && WM.prefs.dnd)) { tone('ring'); try { navigator.vibrate && navigator.vibrate([300, 200, 300, 1500, 300, 200, 300]); } catch (e) { } }
        n.ringT = setTimeout(() => { if (WC.cur === n && n.status === 'incoming') ended(n, null, { missed: true, local: true }); }, Math.max(5e3, RING_MS - (Date.now() - n.at)));
        histLoad(call.chatId); return; }
      case 'signal': {
        if (!c) return; let o; try { o = await open(c, ev.env); } catch (e) { return; }
        if (o.type === 'ice') return addIce(c, o.cands);
        if (o.type === 'state') { c.rstate = { mute: !!o.mute, cam: !!o.cam, screen: !!o.screen, screenAudio: !!o.screenAudio }; attach(c); return paint(); }
        if (o.type === 'sdp' && o.desc && c.pc) { try { if (o.desc.type === 'offer' && !c.outgoing) { await c.pc.setRemoteDescription(o.desc); const a = await c.pc.createAnswer(); await c.pc.setLocalDescription(a); signal(c, { type: 'sdp', desc: { type: 'answer', sdp: c.pc.localDescription.sdp } }); } else if (o.desc.type === 'answer' && c.outgoing) await c.pc.setRemoteDescription(o.desc); } catch (e) { } }
        return; }
      case 'accepted': {
        if (!c || !c.outgoing) return; let o; try { o = await open(c, ev.env); } catch (e) { return hang('The answer couldn’t be read', 'failed'); }
        c.peerDev = ev.env.device; clearTimeout(c.ringT); c.status = 'connecting'; tone(null); paint();
        try { await c.pc.setRemoteDescription({ type: 'answer', sdp: o.sdp }); const q = c.iceIn.splice(0); await addIce(c, q); } catch (e) { return hang('The call couldn’t connect', 'failed'); }
        iceFlush(c); state(c); return; }
      case 'declined': if (c && c.outgoing) ended(c, call.status === 'busy' ? nameOf(c) + ' is on another call' : 'Call declined'); histLoad(call.chatId); return;
      case 'cancelled': if (c && !c.outgoing) ended(c, null, { missed: true }); else if (!c) missedToast(call); histLoad(call.chatId); return;
      case 'taken': if (c && c.status === 'incoming') ended(c, 'Answered on another device', { quiet: true }); histLoad(call.chatId); return;
      case 'ended': if (c) ended(c, 'Call ended'); histLoad(call.chatId); return;
      case 'missed': missedToast(call); histLoad(call.chatId); return;
    }
  }
  function missedToast(call) { const h = call && call.peer && call.peer.handle; toast('Missed ' + (call && call.video ? 'video call' : 'call') + (h ? ' from @' + h : '')); }

  /* ---------- answering and ending ---------- */
  async function accept(withVideo) {
    const c = WC.cur; if (!c || c.status !== 'incoming') return; c.status = 'connecting'; clearTimeout(c.ringT); tone(null); ui();
    try {
      c.micTrack = await getMic(); if (withVideo) { try { c.camTrack = await getCam(); c.camOn = true; } catch (e) { toast(e.message); } }
      if (WC.cur !== c) return stop(c);
      const pc = await makePc(c); await pc.setRemoteDescription({ type: 'offer', sdp: c.offer }); tx(c);
      for (const k of MIDS) if (c.tx[k]) c.tx[k].direction = 'sendrecv';
      await c.tx.mic.sender.replaceTrack(c.micTrack); if (c.camTrack) await c.tx.cam.sender.replaceTrack(c.camTrack);
      await addIce(c, c.iceIn.splice(0));
      const a = await pc.createAnswer(); await pc.setLocalDescription(a);
      const r = await post(c, 'accept', { env: await seal(c, { type: 'answer', sdp: pc.localDescription.sdp }) });
      if (WC.cur !== c) return; if (!r.ok) return ended(c, r.error || 'This call has ended', { local: true });
      c.canSignal = true; iceFlush(c); state(c); paint();
    } catch (e) { if (WC.cur === c) { post(c, 'decline'); ended(c, e.message || 'Couldn’t answer', { local: true }); toast(e.message || 'Couldn’t answer'); } }
  }
  function decline() { const c = WC.cur; if (!c || c.status !== 'incoming') return; post(c, 'decline'); ended(c, null, { quiet: true, local: true }); histLoad(c.chatId); }
  function hang(why, reason) { const c = WC.cur; if (!c) return; if (c.status === 'incoming') return decline();
    post(c, c.outgoing && /^(calling|ringing)$/.test(c.status) ? 'cancel' : 'hangup', { reason: reason === 'failed' ? 'failed' : 'hangup' }).then(() => histLoad(c.chatId));
    ended(c, why || 'Call ended', { local: true }); }
  function stop(c) { for (const t of [c.micTrack, c.camTrack]) if (t) try { t.stop(); } catch (e) { } if (c.pc) try { c.pc.close(); } catch (e) { } c.pc = null; clearTimeout(c.ringT); clearTimeout(c.failT); clearTimeout(c.iceT); clearInterval(c.beatT); clearInterval(c.clockT); }
  function ended(c, why, o) {
    o = o || {}; if (WC.cur !== c) return; WC.cur = null; stop(c); tone(null); if (c.startAt || c.status === 'active') tone('end');
    for (const k of ['wc', 'wc-in']) { const el = document.getElementById(k); if (el) el.remove(); } document.documentElement.classList.remove('wc-on');
    if (c.aud) { try { c.aud.pause(); c.aud.srcObject = null; } catch (e) { } }
    if (c.missedFlag || o.missed) missedToast({ peer: c.peer, video: c.video });
    if (why && !o.quiet) toast(c.startAt ? why + ' · ' + fmt(Date.now() - c.startAt) : why);
    if (!o.local) histLoad(c.chatId); setTimeout(() => histLoad(c.chatId), 400);
  }

  /* ---------- controls ---------- */
  function mute(on) { const c = WC.cur; if (!c || !c.micTrack) return; c.muted = on == null ? !c.muted : !!on; c.micTrack.enabled = !c.muted; state(c); paint(); }
  async function cam(on) { const c = WC.cur; if (!c || !c.pc || !c.tx) return; on = on == null ? !c.camOn : !!on;
    try { if (on) { const t = await getCam(c.facing); if (WC.cur !== c) return t.stop(); if (c.camTrack) c.camTrack.stop(); c.camTrack = t; await c.tx.cam.sender.replaceTrack(t); c.camOn = true; }
      else { await c.tx.cam.sender.replaceTrack(null); if (c.camTrack) c.camTrack.stop(); c.camTrack = null; c.camOn = false; } } catch (e) { toast(e.message); }
    state(c); attach(c); paint(); }
  async function flip() { const c = WC.cur; if (!c || !c.camOn) return; const next = c.facing === 'user' ? 'environment' : 'user';
    try { const t = await getCam(next); if (c.camTrack) c.camTrack.stop(); c.camTrack = t; c.facing = next; await c.tx.cam.sender.replaceTrack(t); attach(c); paint(); } catch (e) { toast(e.message); } }

  /* ---------- ringtone (made here, no file), ringback and the end chime ---------- */
  function tone(kind) {
    if (WC.tone) { clearInterval(WC.tone.t); WC.tone.stop(); WC.tone = null; } if (!kind) return;
    try { const ac = WC.ac || (WC.ac = new (window.AudioContext || window.webkitAudioContext)()); if (ac.state === 'suspended') ac.resume().catch(() => { });
      const out = ac.createGain(); out.gain.value = kind === 'ring' ? .32 : .16; out.connect(ac.destination); const live = new Set();
      const note = (f, at, len, type) => { const o = ac.createOscillator(), g = ac.createGain(); o.type = type || 'sine'; o.frequency.value = f; g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(1, at + .012); g.gain.exponentialRampToValueAtTime(.001, at + len); o.connect(g); g.connect(out); o.start(at); o.stop(at + len + .05); live.add(o); o.onended = () => live.delete(o); };
      const ring = () => { const t = ac.currentTime + .02; [[659.3, 0], [987.8, .16], [1318.5, .32], [987.8, .62], [1318.5, .78]].forEach(([f, d]) => { note(f, t + d, .5); note(f * 2, t + d, .18, 'triangle'); }); };
      const back = () => { const t = ac.currentTime + .02; note(440, t, 1.1); note(480, t, 1.1); };
      if (kind === 'end') { const t = ac.currentTime + .02; note(660, t, .22); note(440, t + .18, .34); setTimeout(() => out.disconnect(), 900); return; }
      const f = kind === 'ring' ? ring : back; f(); WC.tone = { t: setInterval(f, kind === 'ring' ? 2600 : 3600), stop: () => { live.forEach(o => { try { o.stop(); } catch (e) { } }); setTimeout(() => out.disconnect(), 100); } };
    } catch (e) { }
  }

  /* ---------- the call screen and the incoming-call card ---------- */
  function statusText(c) { return c.status === 'active' ? (c.reconnecting ? 'Reconnecting…' : fmt(Date.now() - (c.startAt || Date.now()))) : c.status === 'calling' ? 'Calling…' : c.status === 'ringing' ? 'Ringing…' : c.status === 'incoming' ? (c.video ? 'Incoming video call' : 'Incoming call') : 'Connecting…'; }
  function ui() {
    const c = WC.cur; if (!c) return; let el = document.getElementById('wc'), card = document.getElementById('wc-in');
    if (c.status === 'incoming') {
      if (el) el.remove(); if (!card) { card = document.createElement('div'); card.id = 'wc-in'; card.setAttribute('role', 'alertdialog'); card.setAttribute('aria-label', 'Incoming call'); document.body.appendChild(card); }
      card.innerHTML = '<div class="wc-who">' + avOf(c) + '<span><b>' + esc(nameOf(c)) + '</b><small>' + esc(statusText(c)) + '</small></span></div><div class="wc-acts"><button class="wc-btn red" data-wc="decline" aria-label="Decline">' + ico('end', 20) + '<span>Decline</span></button>'
        + (c.video ? '<button class="wc-btn" data-wc="accept" data-v="0" aria-label="Accept with voice only">' + ico('call', 20) + '<span>Voice</span></button><button class="wc-btn green" data-wc="accept" data-v="1" aria-label="Accept with video">' + ico('cam', 20) + '<span>Video</span></button>'
          : '<button class="wc-btn green" data-wc="accept" data-v="0" aria-label="Accept">' + ico('call', 20) + '<span>Accept</span></button>') + '</div>'; return; }
    if (card) card.remove();
    if (!el) { el = document.createElement('div'); el.id = 'wc'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Call');
      el.innerHTML = '<video class="wc-rv" autoplay playsinline></video><div class="wc-mid"><span id="wc-avs"></span><b id="wc-nm"></b><small id="wc-st" aria-live="polite"></small><small id="wc-rs"></small></div><video class="wc-lv" autoplay playsinline muted></video>'
        + '<button class="wc-min" data-wc="min" aria-label="Minimise the call">' + ico('min', 22) + '</button><div class="wc-bar" id="wc-bar"></div>'; document.body.appendChild(el); document.documentElement.classList.add('wc-on');
      c.clockT = setInterval(() => { const s = document.getElementById('wc-st'); if (s && WC.cur === c) s.textContent = statusText(c); const m = document.getElementById('wc-mt'); if (m && WC.cur === c) m.textContent = statusText(c); }, 1000); }
    paint();
  }
  function paint() {
    const c = WC.cur, el = document.getElementById('wc'); if (!c || !el) return;
    el.classList.toggle('min', !!c.min); el.classList.toggle('vid', !!(c.camOn || c.rstate.cam || c.rstate.screen));
    $('#wc-avs').innerHTML = avOf(c); $('#wc-nm').textContent = nameOf(c); $('#wc-st').textContent = statusText(c);
    const rs = []; if (c.rstate.mute) rs.push('Muted'); $('#wc-rs').textContent = rs.join(' · ');
    const b = (a, ic, label, on, cls) => '<button class="wc-btn' + (on ? ' on' : '') + (cls ? ' ' + cls : '') + '" data-wc="' + a + '" aria-label="' + label + '"' + (on != null ? ' aria-pressed="' + !!on + '"' : '') + '>' + ico(ic, 22) + '<span>' + label + '</span></button>';
    $('#wc-bar').innerHTML = (c.min ? '<span class="wc-mini" id="wc-mt">' + esc(statusText(c)) + '</span>' : '') + b('mute', c.muted ? 'micOff' : 'mic', c.muted ? 'Unmute' : 'Mute', c.muted) + b('cam', c.camOn ? 'cam' : 'camOff', c.camOn ? 'Camera off' : 'Camera on', c.camOn)
      + (c.camOn ? b('flip', 'flip', 'Flip') : '') + b('end', 'end', 'End', null, 'red') + (c.min ? '<button class="wc-btn" data-wc="max" aria-label="Open the call">' + ico('max', 22) + '<span>Open</span></button>' : '');
    attach(c);
  }
  /* video and sound: the other person's screen (if shared) or camera large, my own camera small; their microphone and screen sound through one audio element */
  function attach(c) {
    const el = document.getElementById('wc'); if (!el || WC.cur !== c) return;
    const rv = el.querySelector('.wc-rv'), lv = el.querySelector('.wc-lv'), big = c.rstate.screen && c.remote.scr ? c.remote.scr : c.rstate.cam !== false && c.remote.cam && c.rstate.cam ? c.remote.cam : null;
    el.classList.toggle('big', !!big); if (rv && rv.srcObject !== big) rv.srcObject = big; if (rv) rv.style.display = big ? '' : 'none'; if (rv && big) rv.play().catch(() => { });
    const mine = c.camOn && c.camTrack ? new MediaStream([c.camTrack]) : null; if (lv && (!!lv.srcObject !== !!mine || (mine && lv.srcObject.getVideoTracks()[0] !== c.camTrack))) lv.srcObject = mine; if (lv) { lv.style.display = mine ? '' : 'none'; if (mine) lv.play().catch(() => { }); }
    if (!c.aud) { c.aud = document.createElement('audio'); c.aud.autoplay = true; c.aud.setAttribute('playsinline', ''); el.appendChild(c.aud); }
    const ts = [c.remote.mic, c.remote.sca].filter(Boolean).flatMap(s => s.getAudioTracks()); const key = ts.map(t => t.id).join(',');
    if (c.audKey !== key) { c.audKey = key; c.aud.srcObject = ts.length ? new MediaStream(ts) : null; if (ts.length) c.aud.play().catch(() => { }); }
  }

  /* ---------- the chat header buttons, and the calls between the messages ---------- */
  window.wcHeadBtns = chat => { if (!chat || chat.kind !== 'dm' || !ready() || !window.RTCPeerConnection || !navigator.mediaDevices || WC.off && Date.now() - WC.off < 10 * 60e3) return ''; const on = WC.cur && WC.cur.chatId === chat.id;
    return '<button class="ib wc-hb' + (on ? ' on' : '') + '" data-wc="start" data-k="' + esc(chat.id) + '" data-v="0" aria-label="Voice call">' + ico('call', 20) + '</button><button class="ib wc-hb" data-wc="start" data-k="' + esc(chat.id) + '" data-v="1" aria-label="Video call">' + ico('cam', 20) + '</button>'; };
  async function histLoad(chatId) {
    if (!chatId || !ready() || WC.histBusy[chatId]) return; WC.histBusy[chatId] = true;
    try { const r = await api('GET', '/v1/call/history?chat=' + encodeURIComponent(chatId) + '&limit=100'); WC.hist[chatId] = { at: Date.now(), list: r.ok ? r.data.calls || [] : (WC.hist[chatId] || {}).list || [], err: !r.ok };
      if (r.ok && WM.open === chatId && typeof wmPaintBody === 'function') wmPaintBody(); } finally { WC.histBusy[chatId] = false; }
  }
  window.wcRows = (chatId, list, more) => {
    const c = chatOf(chatId); if (!c || c.kind !== 'dm') return list; const H = WC.hist[chatId];
    if (!H || (H.err && Date.now() - H.at > 60e3)) { if (!WC.histBusy[chatId]) setTimeout(() => histLoad(chatId), 0); if (!H) return list; }
    const calls = H.list.filter(x => x.status !== 'ringing' && x.status !== 'active').slice().sort((a, b) => a.created - b.created); if (!calls.length) return list;
    const first = list.length ? list[0].at : 0, out = []; let i = 0;
    for (const m of list) { while (i < calls.length && calls[i].created <= m.at) { if (!(more && calls[i].created < first)) out.push({ callRow: calls[i], at: calls[i].created }); i++; } out.push(m); }
    for (; i < calls.length; i++) out.push({ callRow: calls[i], at: calls[i].created }); return out; };
  window.wcLine = x => {
    const v = x.video ? 'Video call' : 'Call', dur = x.duration ? ' · ' + fmt(x.duration) : ''; let t, cls, ic;
    if (x.status === 'ended') { t = v + dur; cls = x.outgoing ? 'out' : 'in'; ic = x.outgoing ? 'out' : 'in'; }
    else if (x.status === 'declined') { if (x.outgoing) { t = v + ' declined'; cls = 'miss'; ic = 'miss'; } else { t = 'Declined ' + v.toLowerCase(); cls = 'in'; ic = 'in'; } }
    else if (x.status === 'busy') { if (x.outgoing) { t = 'Busy'; cls = 'miss'; ic = 'miss'; } else { t = 'Missed ' + v.toLowerCase(); cls = 'miss'; ic = 'miss'; } }
    else if (x.status === 'missed') { if (x.outgoing) { t = x.reason === 'cancel' ? 'Cancelled ' + v.toLowerCase() : 'No answer'; cls = 'out'; ic = 'out'; } else { t = 'Missed ' + v.toLowerCase(); cls = 'miss'; ic = 'miss'; } }
    else { t = v; cls = 'out'; ic = 'call'; }
    const time = new Date(x.created).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    return '<div class="wc-line ' + cls + '" data-call="' + esc(x.id) + '"><span class="wc-pill">' + ico(ic, 15) + '<b>' + esc(t) + '</b><small>' + esc(time) + '</small>' + (!x.outgoing && cls === 'miss' ? '<button class="wc-back" data-wc="start" data-k="' + esc(x.chatId) + '" data-v="' + (x.video ? 1 : 0) + '">Call back</button>' : '') + '</span></div>'; };

  document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-wc]'); if (!b) return; e.preventDefault(); e.stopPropagation(); const c = WC.cur;
    switch (b.dataset.wc) {
      case 'start': return start(b.dataset.k, b.dataset.v === '1');
      case 'accept': return accept(b.dataset.v === '1');
      case 'decline': return decline();
      case 'mute': return mute();
      case 'cam': return cam();
      case 'flip': return flip();
      case 'end': return hang();
      case 'min': if (c) { c.min = true; paint(); } return;
      case 'max': if (c) { c.min = false; paint(); } return;
    } }, true);
  window.addEventListener('pagehide', () => { const c = WC.cur; if (c && c.status !== 'incoming' && c.canSignal) post(c, c.outgoing && /^(calling|ringing)$/.test(c.status) ? 'cancel' : 'hangup'); });
}
export const callsWebJS = '(' + callsWeb.toString() + ')();';
