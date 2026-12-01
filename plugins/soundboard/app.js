'use strict';
/* Compass Soundboard renderer: library, audio engine, pad grid, trimmer, keys, import from the standalone app. */

const $ = (s) => document.querySelector(s);
const COLORS = ['#8b5cf6', '#ec4899', '#f43f5e', '#f97316', '#eab308', '#22c55e', '#14b8a6', '#22d3ee', '#3b82f6', '#a3a3a3'];
const MIN_SEL = 0.005;
/* sounds start right away: the start is cut to the first sample above 2% of the sound's peak, minus 2 ms, then moved to a zero-crossing */
const ONSET_REL = 0.02, PRE_ROLL = 0.002, NORM_PEAK = 0.89; // -1 dBFS
/* OS-wide keys need a modifier, an F-key or the numpad (the main process checks the same) */
const GLOBAL_OK = /^(?:(?:Ctrl|Alt|Shift|Super|CmdOrCtrl|Command)\+)+.+$|^F(?:[1-9]|1\d|2[0-4])$|^num/i;

const DEFAULTS = {
  master: 80, overlap: false, keysEverywhere: false,
  monOn: true, monDev: 'default', monVol: 100,
  strOn: false, strDev: 'default', strVol: 100,
  micOn: false, micDev: 'default', micVol: 100,
  stopKeyOn: false, stopKey: 'Ctrl+Shift+S',
  dialNum: true, dialPad: true,
  autoTrim: true, normalize: false, lowLatency: true,
  edSnap: true, edFades: false, edLoopPrev: false, edAudition: true, importLater: '',
};

const state = { presets: [], active: null, sounds: [], settings: { ...DEFAULTS }, tab: 'all', query: '', failedKeys: new Set(), dupKeys: new Set(), takenKeys: new Set(), globalKeys: new Set() };
const buffers = new Map(); // sound file -> AudioBuffer (decoded once, played many times)
const decoding = new Map(); // sound file -> Promise<AudioBuffer>
const padEls = new Map(); // sound id -> pad element

function setStatus(msg) { $('#status').textContent = msg; }
function uid() { return crypto.randomUUID(); }
const ms = (t) => (Math.round(t * 10000) / 10).toString();

/* =========================== persistence =========================== */
let saveTimer = null;
const libData = () => { const p = activePreset(); if (p) p.sounds = state.sounds; return { ...(state.extra || {}), presets: state.presets, active: state.active, settings: state.settings }; };
function save() { clearTimeout(saveTimer); const d = libData(); saveTimer = setTimeout(() => { saveTimer = null; dris.saveLibrary(libData()); }, 250); return d; }
async function flushSave() { if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; } await dris.saveLibrary(libData()); }

/* =========================== audio engine =========================== */
class Output {
  constructor(name) {
    this.name = name;
    // one context per output device; 'interactive' asks for the smallest buffer the system gives (Audio › Lowest delay)
    this.ctx = new AudioContext({ latencyHint: low ? 'interactive' : 'balanced' });
    this.sounds = this.ctx.createGain(); // master x device volume, sounds only
    this.sounds.connect(this.ctx.destination);
    this.an = this.ctx.createAnalyser(); // feeds the VU meters on the Dial Board tab
    this.an.fftSize = 512;
    this.sounds.connect(this.an);
    this.mic = this.ctx.createGain(); // mic bypasses master volume
    this.mic.connect(this.ctx.destination);
    this.enabled = true;
  }
  async setDevice(id) {
    if (!this.ctx.setSinkId) return;
    try { await this.ctx.setSinkId(!id || id === 'default' ? '' : id); }
    catch (e) { console.warn(this.name, 'setSinkId failed', e); }
  }
}
let low = true;
try { low = JSON.parse(localStorage.getItem('sb.lowLatency') ?? 'true') !== false; } catch (e) {}

const mon = new Output('monitor');
const str = new Output('stream');
const outputs = [mon, str];
const voices = new Map(); // voiceId -> voice
/* both outputs on one physical device: play once. "Default" and the same device picked by name are the same speaker. */
let devGroups = new Map();
function sameDevice(a, b) {
  a = a || 'default'; b = b || 'default';
  if (a === b) return true;
  const ga = devGroups.get(a), gb = devGroups.get(b);
  return !!(ga && gb && ga === gb);
}
let micStream = null, micSource = null;

const pauser = { paused: false, at: 0 };
function setPauseLabel() { const b = $('#pauseBtn'); b.textContent = pauser.paused ? 'Resume' : 'Pause'; b.classList.toggle('hot', pauser.paused); }
function unpauseSync() {
  pauser.paused = false;
  const d = performance.now() - pauser.at;
  for (const v of voices.values()) v.t0 += d;
  outputs.forEach((o) => o.ctx.resume());
  setPauseLabel();
}
async function togglePause() {
  if (pauser.paused) { unpauseSync(); return; }
  if (!voices.size) { setStatus('Nothing is playing.'); return; }
  pauser.paused = true; pauser.at = performance.now();
  setPauseLabel();
  await Promise.all(outputs.map((o) => o.ctx.suspend()));
  setStatus(state.settings.micOn ? 'Paused. Your mic pass-through is paused too until you resume.' : 'Paused. Click Resume to continue.');
}
const normGain = (sound) => (state.settings.normalize && sound.auto && sound.auto.peak > 0.001 ? Math.min(8, NORM_PEAK / sound.auto.peak) : 1);

const engine = {
  async decode(u8) {
    const ab = u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength);
    return mon.ctx.decodeAudioData(ab);
  },
  applyVolumes() {
    const m = state.settings.master / 100;
    mon.sounds.gain.value = m * (state.settings.monVol / 100);
    const micG = state.settings.micVol / 100;
    /* owner: in Discord mode your voice is always louder than the sounds: sounds into the mic are capped at 60% of the mic's level */
    str.sounds.gain.value = state.settings.micOn ? Math.min(m * (state.settings.strVol / 100), micG * 0.6) : m * (state.settings.strVol / 100);
    str.mic.gain.value = micG;
    if (window.sbMicVolSync) window.sbMicVolSync(); /* keep the toolbar's Mic slider in step with Audio settings */
  },
  /* everything here is synchronous: the buffer is already decoded, nothing is fetched, the source starts at once (when = 0) */
  play(sound, buffer, opts = {}) {
    const targets = opts.monitorOnly ? [mon] : outputs.filter((o) => o.enabled && !(o === str && mon.enabled && sameDevice(state.settings.monDev, state.settings.strDev)));
    if (!targets.length) { setStatus('Both outputs are off. Open Audio to turn one on.'); return null; }
    if (pauser.paused) unpauseSync();
    // a sound never stacks on itself: pressing it again restarts it.
    // Overlap on = other sounds keep playing; off = starting one cuts the rest.
    if (!opts.preview) {
      for (const v of [...voices.values()]) {
        if (v.preview) continue;
        if (v.soundId === sound.id || !state.settings.overlap) engine.stopVoice(v);
      }
    }
    const start = Math.min(Math.max(0, sound.start || 0), Math.max(0, buffer.duration - MIN_SEL));
    const end = Math.min(buffer.duration, sound.end || buffer.duration);
    const dur = Math.max(MIN_SEL, end - start);
    const vol = ((sound.volume ?? 100) / 100) * normGain(sound);
    const fadeIn = Math.min(dur, (sound.fadeIn || 0) / 1000), fade = Math.min(dur, (sound.fade || 0) / 1000);
    const voice = { id: uid(), soundId: sound.id, nodes: [], t0: performance.now(), dur, loop: !!sound.loop, start, preview: !!opts.preview };

    for (const o of targets) {
      if (o.ctx.state !== 'running') o.ctx.resume();
      const src = o.ctx.createBufferSource();
      src.buffer = buffer;
      if (sound.rate && sound.rate !== 1) src.playbackRate.value = sound.rate;
      const g = o.ctx.createGain();
      src.connect(g).connect(o.sounds);
      const now = o.ctx.currentTime;
      if (fadeIn > 0) { g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(vol, now + fadeIn); }
      else if (sound.zc) g.gain.value = vol; // starts on a zero-crossing: no click, no ramp
      else { g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(vol, now + 0.001); } // 1 ms, only to kill a click
      if (sound.loop) {
        src.loop = true; src.loopStart = start; src.loopEnd = end;
        src.start(0, start);
      } else {
        src.start(0, start, dur);
        if (fade > 0) {
          g.gain.setValueAtTime(vol, now + dur - fade);
          g.gain.linearRampToValueAtTime(0, now + dur);
        }
      }
      voice.nodes.push({ src, g, ctx: o.ctx, t: now });
    }
    voice.nodes[0].src.onended = () => engine.finish(voice.id);
    voices.set(voice.id, voice);
    ui.voiceStarted(voice);
    return voice;
  },
  stopVoice(voice, quick = true) {
    for (const n of voice.nodes) {
      try {
        const t = n.ctx.currentTime;
        n.g.gain.cancelScheduledValues(t);
        n.g.gain.setValueAtTime(n.g.gain.value, t);
        n.g.gain.linearRampToValueAtTime(0, t + (quick ? 0.03 : 0.1));
        n.src.stop(t + (quick ? 0.04 : 0.11));
      } catch {}
    }
  },
  finish(id) {
    const v = voices.get(id);
    if (!v) return;
    voices.delete(id);
    ui.voiceEnded(v);
  },
  stopSound(soundId) { for (const v of [...voices.values()]) if (v.soundId === soundId) engine.stopVoice(v); },
  stopAll(includePreview = true) {
    for (const v of [...voices.values()]) if (includePreview || !v.preview) engine.stopVoice(v);
  },
  isPlaying(soundId) { return [...voices.values()].some((v) => v.soundId === soundId); },

  async setMic() {
    const s = state.settings;
    if (micSource) { try { micSource.disconnect(); } catch {} micSource = null; }
    if (micStream) { micStream.getTracks().forEach((t) => t.stop()); micStream = null; }
    if (!s.micOn) return;
    try {
      micStream = await navigator.mediaDevices.getUserMedia({
        audio: { deviceId: s.micDev && s.micDev !== 'default' ? { exact: s.micDev } : undefined, echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      micSource = str.ctx.createMediaStreamSource(micStream);
      micSource.connect(str.mic);
    } catch (e) {
      console.warn('mic failed', e);
      setStatus('Could not open the microphone: ' + e.message);
    }
  },

  async applyDevices() {
    const s = state.settings;
    try { devGroups = new Map((await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audiooutput').map((d) => [d.deviceId, d.groupId])); } catch (e) {}
    mon.enabled = s.monOn; str.enabled = s.strOn;
    await Promise.all([mon.setDevice(s.monDev), str.setDevice(s.strDev)]);
    await engine.setMic();
    // an idle stream context still runs a second audio thread; park it when unused
    if (!s.strOn && !s.micOn) str.ctx.suspend(); else str.ctx.resume();
    engine.applyVolumes();
    updateRouting();
  },
};

/* =========================== analysis: where a sound really starts =========================== */
const chans = (b) => { const c = []; for (let i = 0; i < b.numberOfChannels; i++) c.push(b.getChannelData(i)); return c; };
const monoAt = (ch, i) => { let v = 0; for (const d of ch) v += d[i]; return v / ch.length; };
/* the nearest zero-crossing to t (dir -1: at or before, +1: at or after, 0: either side), within maxS seconds; t itself if none */
function zeroCross(b, t, dir = 0, maxS = 0.005, ch = chans(b)) {
  const n = b.length, sr = b.sampleRate, i = Math.min(n - 1, Math.max(0, Math.round(t * sr))), lim = Math.max(1, Math.round(maxS * sr));
  const at = (j) => {
    if (j <= 0 || j >= n) return -1;
    const a = monoAt(ch, j - 1), c = monoAt(ch, j);
    if (c === 0) return j;
    if ((a < 0) !== (c < 0)) return Math.abs(a) < Math.abs(c) ? j - 1 : j;
    return -1;
  };
  if (i === 0 || i >= n - 1) return i / sr;
  for (let k = 0; k <= lim; k++) {
    if (dir >= 0) { const j = at(i + k); if (j >= 0 && (dir === 0 || j >= i)) return j / sr; }
    if (dir <= 0 && k) { const j = at(i - k); if (j >= 0 && (dir === 0 || j <= i)) return j / sr; }
  }
  return t;
}
function analyze(b) {
  const ch = chans(b), n = b.length, sr = b.sampleRate;
  let peak = 0;
  for (const d of ch) for (let i = 0; i < n; i++) { const a = d[i] < 0 ? -d[i] : d[i]; if (a > peak) peak = a; }
  const thr = Math.max(1e-5, peak * ONSET_REL);
  let first = 0;
  outer: for (let i = 0; i < n; i++) for (const d of ch) if (d[i] > thr || d[i] < -thr) { first = i; break outer; }
  const pre = Math.max(0, first / sr - PRE_ROLL);
  const onset = pre <= 0 ? 0 : zeroCross(b, pre, -1, 0.003, ch); // quantized: the cut lands on a zero-crossing, so it never clicks
  return { v: 1, onset: Math.round(onset * 1e6) / 1e6, first: Math.round(first / sr * 1e6) / 1e6, peak: Math.round(peak * 1e5) / 1e5 };
}
/* the first time a sound is decoded (when it is added or imported): remember its peak (for Even out loudness) and start it where
   it really starts. A start that is already later than that (cut into the sound on purpose) stays. After this the trimmer is yours:
   whatever start you set there is kept, silence or not. */
function autoTrim(sound, b) {
  if (sound.auto && sound.auto.v === 1) return false;
  const a = analyze(b), end = Math.min(b.duration, sound.end || b.duration);
  sound.auto = a;
  if (state.settings.autoTrim && a.onset > 0.0005 && a.onset < end - MIN_SEL && (sound.start || 0) < a.onset - 0.0005) { sound.auto.was = sound.start || 0; sound.start = a.onset; sound.zc = true; }
  else if (!sound.start) sound.zc = true; // the file's own first sample
  return true;
}

function getBuffer(sound) {
  const f = sound.file;
  if (buffers.has(f)) { const b = buffers.get(f); if (autoTrim(sound, b)) save(); return Promise.resolve(b); }
  if (!decoding.has(f)) decoding.set(f, (async () => { try { const b = await engine.decode(await dris.readSound(f)); buffers.set(f, b); return b; } finally { decoding.delete(f); } })());
  return decoding.get(f).then((b) => { if (autoTrim(sound, b)) save(); return b; });
}
/* every sound on the current preset is decoded ahead of time, keyed sounds first, so a press never waits for a file or a decode */
let warmGen = 0;
async function warm() {
  const gen = ++warmGen, keep = new Set(state.sounds.map((s) => s.file));
  for (const f of [...buffers.keys()]) if (!keep.has(f) && ![...voices.values()].some((v) => state.sounds.some((s) => s.id === v.soundId && s.file === f))) buffers.delete(f);
  const list = [...state.sounds].sort((a, b) => (b.hotkey ? 1 : 0) - (a.hotkey ? 1 : 0));
  let i = 0, bad = 0;
  const worker = async () => { while (i < list.length && gen === warmGen) { const s = list[i++]; try { await getBuffer(s); } catch (e) { bad++; } } };
  await Promise.all([worker(), worker(), worker()]);
  if (gen === warmGen) { document.body.dataset.warm = 'ready'; if (bad) setStatus(bad + ' sound' + (bad === 1 ? '' : 's') + ' on this preset could not be read.'); }
}

// press = (re)start from the top, shift+click = stop this sound. With the buffer ready this plays synchronously.
function trigger(sound, { stop = false } = {}) {
  if (stop) { engine.stopSound(sound.id); return; }
  const buf = buffers.get(sound.file);
  if (buf) { if (sound.end != null && sound.end > buf.duration) sound.end = buf.duration; engine.play(sound, buf); return; }
  return getBuffer(sound).then((b) => { if (sound.end != null && sound.end > b.duration) sound.end = b.duration; engine.play(sound, b); })
    .catch((e) => { console.error(e); setStatus(`Couldn't play “${sound.name}”: ${e.message}`); });
}

/* =========================== UI: pads =========================== */
const ui = {
  voiceStarted(v) {
    if (v.preview) return editor.previewStarted(v);
    padEls.get(v.soundId)?.classList.add('playing');
    startRaf();
  },
  voiceEnded(v) {
    if (v.preview) return editor.previewEnded(v);
    if (!engine.isPlaying(v.soundId)) {
      const el = padEls.get(v.soundId);
      if (el) { el.classList.remove('playing'); el.querySelector('.prog').style.setProperty('--p', 0); }
    }
  },
};

let rafOn = false;
function startRaf() {
  if (rafOn) return;
  rafOn = true;
  const tick = () => {
    if (window.sbPaused) { rafOn = false; return; } // Compass minimized or hidden: picked up again on 'sb-resume'
    const now = performance.now();
    let any = false;
    for (const v of voices.values()) {
      if (v.preview) continue;
      any = true;
      const p = (now - v.t0) / 1000 / v.dur;
      const frac = v.loop ? p % 1 : Math.min(1, p);
      const bar = padEls.get(v.soundId)?.querySelector('.prog');
      if (bar) bar.style.setProperty('--p', frac * 100);
    }
    if (any) requestAnimationFrame(tick); else rafOn = false;
  };
  requestAnimationFrame(tick);
}
window.addEventListener('sb-resume', () => { if (voices.size) startRaf(); });

function visibleSounds() {
  const q = state.query.trim().toLowerCase();
  return state.sounds.filter((s) => (state.tab === 'fav' ? s.fav : true) && (!q || s.name.toLowerCase().includes(q)));
}
const keyLabel = (k) => (k || '').replace(/num/g, 'Num ');

function render() {
  const grid = $('#grid');
  grid.innerHTML = '';
  padEls.clear();
  const list = visibleSounds();
  const every = !!state.settings.keysEverywhere;
  for (const s of list) {
    const el = document.createElement('div');
    el.className = 'pad' + (engine.isPlaying(s.id) ? ' playing' : '');
    el.style.setProperty('--c', s.color || COLORS[0]);
    el.innerHTML = `
      ${s.loop ? '<span class="loopbadge" title="Loops">LOOP</span>' : ''}
      <div class="pname"></div>
      <div class="meta"><span class="key"></span></div>
      <div class="prog"></div>`;
    el.querySelector('.pname').textContent = s.name;
    const key = el.querySelector('.key');
    if (s.hotkey) {
      key.textContent = keyLabel(s.hotkey);
      if (state.dupKeys.has(s.id)) { key.classList.add('bad'); key.title = 'Another sound on this preset has the same key'; }
      else if (every && state.takenKeys.has(s.id)) { key.classList.add('local'); key.title = 'Another app holds this key, so it works only inside Compass Music Player'; }
      else if (every && !GLOBAL_OK.test(s.hotkey)) { key.classList.add('local'); key.title = 'Works inside Compass Music Player. Add Ctrl, Alt or Shift (or use an F-key or the numpad) to use it in other apps too.'; }
      else key.title = every ? 'Global Keybind: works everywhere, also in other apps' : 'Works while the board is on screen';
    } else key.remove();
    // sounds start on press, not on release
    el.addEventListener('pointerdown', (e) => { if (e.button === 0) trigger(s, { stop: e.shiftKey }); });
    el.addEventListener('contextmenu', (e) => showSoundMenu(e, s));
    grid.appendChild(el);
    padEls.set(s.id, el);
  }
  if (state.tab === 'all' && !state.query) {
    const add = document.createElement('div');
    add.className = 'pad add';
    add.innerHTML = '<div class="plus">＋</div><div>Add sounds</div>';
    add.addEventListener('click', addSounds);
    grid.appendChild(add);
  }
  $('#empty').classList.toggle('hidden', state.tab === 'dial' || state.sounds.length > 0);
  if (state.sounds.length) startRaf();
  window.hardware?.refresh();
}

const TABS = ['fav', 'all', 'dial'];
function showView() {
  if (!TABS.includes(state.tab)) state.tab = 'all'; // owner: the Drum Pad tab is gone; a tab that no longer exists opens All
  document.querySelectorAll('#tabs button').forEach((x) => x.classList.toggle('active', x.dataset.tab === state.tab));
  const dial = state.tab === 'dial';
  $('#grid').classList.toggle('hidden', dial);
  $('#hw').classList.toggle('hidden', !dial);
  $('.search').classList.toggle('hidden', dial);
  $('#empty').classList.toggle('hidden', dial || state.sounds.length > 0);
  if (dial) window.hardware?.show(state.tab);
}

function updateRouting() {
  const s = state.settings;
  const parts = [];
  if (s.monOn) parts.push('headphones');
  if (s.strOn) parts.push('stream' + (s.micOn ? ' + mic' : ''));
  $('#routing').textContent = parts.length ? 'Output: ' + parts.join('  ·  ') : 'Output: none';
}

async function addSounds() {
  const added = await dris.pickSounds();
  await ingest(added);
}

async function ingest(added) {
  if (!added || !added.length) return;
  let trimmed = 0;
  for (const a of added) {
    const sound = {
      id: a.id, file: a.file, name: a.name, color: '#ff0000', ...(a.drw ? { drw: a.drw } : {}),
      emoji: '', hotkey: '', volume: 100, start: 0, end: null, loop: false, fade: 0, fadeIn: 0, fav: false,
    };
    try {
      const buf = await getBuffer(sound);
      sound.end = buf.duration;
      if (sound.start > 0) trimmed++;
    } catch (e) {
      setStatus(`“${a.name}” couldn't be decoded, skipping.`);
      dris.deleteSound(a.file);
      continue;
    }
    state.sounds.push(sound);
  }
  save(); render(); renderPresets();
  setStatus(`Added ${added.length} sound${added.length > 1 ? 's' : ''}.${trimmed ? ` Cut the silence at the start of ${trimmed}.` : ''} Right-click a sound to trim it or give it a key.`);
}

/* =========================== keys =========================== */
function accelFromEvent(e) {
  const code = e.code;
  let key = null;
  if (/^Key[A-Z]$/.test(code)) key = code.slice(3);
  else if (/^Digit\d$/.test(code)) key = code.slice(5);
  else if (/^F\d{1,2}$/.test(code)) key = code;
  else if (/^Numpad\d$/.test(code)) key = 'num' + code.slice(6);
  else {
    key = {
      Space: 'Space', Enter: 'Return', Tab: 'Tab', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right',
      Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\', Backquote: '`',
      NumpadAdd: 'numadd', NumpadSubtract: 'numsub', NumpadMultiply: 'nummult', NumpadDivide: 'numdiv', NumpadDecimal: 'numdec',
      Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown', Insert: 'Insert',
    }[code] || null;
  }
  if (!key) return null;
  const mods = [];
  if (e.ctrlKey) mods.push('Ctrl');
  if (e.altKey) mods.push('Alt');
  if (e.shiftKey) mods.push('Shift');
  if (e.metaKey) mods.push('Super');
  return [...mods, key].join('+');
}

let capturing = false;
function captureHotkey(input, getVal, setVal) {
  input.value = keyLabel(getVal());
  input.addEventListener('click', async () => {
    input.classList.add('capturing'); capturing = true;
    input.value = 'Press keys… (Esc cancel, Backspace clear)';
    await dris.pauseHotkeys();
    const done = () => {
      window.removeEventListener('keydown', onKey, true);
      input.removeEventListener('blur', onBlur);
      input.classList.remove('capturing'); capturing = false;
      input.value = keyLabel(getVal());
      syncHotkeys();
    };
    const onBlur = () => done();
    const onKey = (e) => {
      if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return;
      e.preventDefault(); e.stopPropagation();
      if (e.key === 'Escape') return done();
      if (e.key === 'Backspace' || e.key === 'Delete') { setVal(''); return done(); }
      const a = accelFromEvent(e);
      if (!a) return;
      setVal(a);
      done();
    };
    window.addEventListener('keydown', onKey, true);
    input.addEventListener('blur', onBlur);
  });
}

/* Where the keys work:
   - always while the board is on screen (the Soundboard page in Compass, or its own window), any key;
   - "Global Keybinds": also on every other Compass page (Compass's page matches them, never while you type in a field),
     and in other apps through OS-wide shortcuts, which only take keys with a modifier, F-keys and the numpad. */
let bindMap = new Map(); // accelerator -> sound id ('__stop' = panic)
async function syncHotkeys() {
  const list = [], map = new Map(), dups = new Set();
  for (const s of state.sounds) {
    if (!s.hotkey) continue;
    if (map.has(s.hotkey)) { dups.add(s.id); continue; }
    map.set(s.hotkey, s.id); list.push({ id: s.id, accel: s.hotkey });
  }
  if (state.settings.stopKeyOn && state.settings.stopKey && !map.has(state.settings.stopKey)) { map.set(state.settings.stopKey, '__stop'); list.push({ id: '__stop', accel: state.settings.stopKey }); }
  bindMap = map;
  const every = !!state.settings.keysEverywhere;
  try { await dris.setBinds({ list, everywhere: every }); } catch (e) {}
  const glob = every ? list.filter((x) => GLOBAL_OK.test(x.accel)) : [];
  let failed = [];
  try { failed = await dris.setHotkeys(glob); } catch (e) { failed = glob.map((x) => x.id); }
  state.globalKeys = new Set(glob.filter((x) => !failed.includes(x.id)).map((x) => x.accel));
  state.takenKeys = new Set(failed); state.dupKeys = dups; state.failedKeys = new Set([...dups]);
  if (dups.size) setStatus('Two sounds share a key: ' + [...dups].map((id) => state.sounds.find((s) => s.id === id)?.name).filter(Boolean).join(', ') + '. The first one plays.');
  else if (every && failed.length) setStatus('Another app holds the key for ' + failed.map((id) => (id === '__stop' ? 'the panic key' : state.sounds.find((s) => s.id === id)?.name)).filter(Boolean).join(', ') + '; it still works inside Compass Music Player.');
  render();
}
let lastFire = { id: null, t: 0 };
function fire(id) {
  const now = performance.now();
  if (lastFire.id === id && now - lastFire.t < 40) return; // the same press arriving by two paths
  lastFire = { id, t: now };
  if (id === '__stop') { if (pauser.paused) unpauseSync(); return engine.stopAll(); }
  const s = state.sounds.find((x) => x.id === id);
  if (s) trigger(s);
}
const typing = (el) => !!el && (el.isContentEditable || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || (el.tagName === 'INPUT' && !/^(checkbox|radio|range|button|submit|color)$/i.test(el.type)));
function onBindKey(e) {
  if (e.defaultPrevented || e.repeat || capturing) return; // held keys don't retrigger; Dial Board keys come first
  if (document.querySelector('dialog[open]') || typing(document.activeElement)) return;
  if (!state.settings.keysEverywhere && !window.sbVisible) return;
  const a = accelFromEvent(e); if (!a) return;
  const id = bindMap.get(a); if (!id) return;
  e.preventDefault();
  fire(id); // on keydown: the sound starts while the key goes down (an OS-wide shortcut for the same press is dropped by fire)
}
dris.onHotkey((id) => fire(String(id)));

/* =========================== trimmer =========================== */
const editor = (() => {
  const dlg = $('#editor'), cv = $('#wave'), ovEl = $('#overview');
  const mk = () => (typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(1, 1) : document.createElement('canvas'));
  const wf = mk(), ovc = mk(); // offscreen layers: the waveform is drawn only when the view or size changes; handles are drawn over it every frame
  const pyrCache = new Map(); // file -> peaks pyramid (last few)
  let sound = null, draft = null, buf = null, pyr = null, ch = null, previewVoice = null, drag = null, hover = null, active = 'start';
  let view = { t0: 0, t1: 1 }, raf = 0, wfKey = '', ovKey = '', colors = null, nudgeT = null;
  const pts = new Map(); let pinch = null;
  const dpr = () => window.devicePixelRatio || 1;
  const RULER = 22;
  const opt = (k) => !!state.settings[k];

  /* min/max peaks at many zoom levels, built once per sound: level 0 holds one pair per 32 samples, each next level halves that */
  function buildPyramid(b) {
    const c = chans(b), n = b.length, B = 32, levels = [];
    let len = Math.ceil(n / B), mn = new Float32Array(len), mx = new Float32Array(len);
    for (let j = 0; j < len; j++) {
      let lo = 1, hi = -1; const a = j * B, e = Math.min(n, a + B);
      for (const d of c) for (let i = a; i < e; i++) { const v = d[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
      mn[j] = lo; mx[j] = hi;
    }
    levels.push({ bucket: B, mn, mx });
    while (len > 128) {
      const p = levels[levels.length - 1]; len = Math.ceil(p.mn.length / 2);
      const a = new Float32Array(len), z = new Float32Array(len);
      for (let j = 0; j < len; j++) { const i = j * 2, k = Math.min(i + 1, p.mn.length - 1); a[j] = Math.min(p.mn[i], p.mn[k]); z[j] = Math.max(p.mx[i], p.mx[k]); }
      levels.push({ bucket: p.bucket * 2, mn: a, mx: z });
    }
    return { levels };
  }
  function readColors() {
    const cs = getComputedStyle(document.documentElement), v = (k, d) => cs.getPropertyValue(k).trim() || d;
    colors = { ink: v('--ink', '#eef3fa'), ink3: v('--ink3', 'rgba(238,243,250,.6)'), line: v('--line', 'rgba(255,255,255,.12)'), accent: v('--accent', '#78bcff'), dim: getComputedStyle(document.documentElement).getPropertyValue('--wave-dim').trim() || 'rgba(0,0,0,.55)', bg: v('--field', '#090c11') };
  }
  window.addEventListener('sb-theme', () => { colors = null; wfKey = ovKey = ''; schedule(); });

  const W = () => cv.width, H = () => cv.height;
  const span = () => view.t1 - view.t0;
  const X = (t) => ((t - view.t0) / span()) * W();
  const tAtClient = (cx) => { const r = cv.getBoundingClientRect(); return view.t0 + ((cx - r.left) / r.width) * span(); };
  const pxTime = (px) => (px / cv.getBoundingClientRect().width) * span(); // seconds per CSS pixel
  const minSpan = () => Math.max(64 / buf.sampleRate, (cv.clientWidth / 10) / buf.sampleRate); // deepest zoom: about 10 px per sample
  function clampView() {
    const d = buf.duration; let s = Math.min(d, Math.max(minSpan(), span()));
    if (view.t0 < 0) view.t0 = 0; if (view.t0 + s > d) view.t0 = Math.max(0, d - s);
    view.t1 = view.t0 + s;
  }
  function scrollTo(t0) { const s = span(); view.t0 = t0; view.t1 = t0 + s; clampView(); } // moves the view, same zoom
  function zoomAt(t, f) { const s0 = span(), s1 = Math.min(buf.duration, Math.max(minSpan(), s0 * f)), r = (t - view.t0) / s0; view.t0 = t - r * s1; view.t1 = view.t0 + s1; clampView(); schedule(); }
  const fit = () => { view = { t0: 0, t1: buf.duration }; schedule(); };
  const zoomSel = () => { const pad = Math.max(0.01, (draft.end - draft.start) * 0.08); view = { t0: draft.start - pad, t1: draft.end + pad }; clampView(); schedule(); };

  function size() {
    const r = cv.getBoundingClientRect(), w = Math.max(50, Math.round(r.width * dpr())), h = Math.max(50, Math.round(r.height * dpr()));
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const o = ovEl.getBoundingClientRect(), ow = Math.max(50, Math.round(o.width * dpr())), oh = Math.max(10, Math.round(o.height * dpr()));
    if (ovEl.width !== ow || ovEl.height !== oh) { ovEl.width = ow; ovEl.height = oh; }
  }
  function drawPeaks(g, w, h, top, t0, t1, ink) {
    const sr = buf.sampleRate, s0 = t0 * sr, spp = ((t1 - t0) * sr) / w, mid = top + (h - top) / 2, amp = ((h - top) / 2) * 0.94;
    g.fillStyle = ink;
    if (spp < 24) { // deep zoom: the samples themselves, as a line (and dots when they are far apart)
      const i0 = Math.max(0, Math.floor(s0) - 1), i1 = Math.min(buf.length - 1, Math.ceil(s0 + spp * w) + 1);
      g.strokeStyle = ink; g.lineWidth = 1.4 * dpr(); g.beginPath();
      for (let i = i0; i <= i1; i++) { const x = (i - s0) / spp, y = mid - monoAt(ch, i) * amp; if (i === i0) g.moveTo(x, y); else g.lineTo(x, y); }
      g.stroke();
      if (spp < 3) for (let i = i0; i <= i1; i++) { const x = (i - s0) / spp, y = mid - monoAt(ch, i) * amp; g.fillRect(x - 1.5 * dpr(), y - 1.5 * dpr(), 3 * dpr(), 3 * dpr()); }
      return;
    }
    // each column covers exactly its own samples (whole buckets at most a quarter of a column wide), so peaks never alias
    let L = null; for (const l of pyr.levels) if (l.bucket * 4 <= spp) L = l;
    const n = buf.length;
    for (let x = 0; x < w; x++) {
      let lo = 1, hi = -1;
      if (!L) { // 24 to 128 samples per column: the samples themselves
        const a = Math.max(0, Math.floor(s0 + x * spp)), b = Math.min(n, Math.ceil(s0 + (x + 1) * spp) + 1);
        for (const d of ch) for (let i = a; i < b; i++) { const v = d[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
      } else {
        const m = L.mn.length, a = Math.max(0, Math.floor((s0 + x * spp) / L.bucket)), b = Math.min(m, Math.ceil((s0 + (x + 1) * spp) / L.bucket));
        for (let j = a; j < b; j++) { if (L.mn[j] < lo) lo = L.mn[j]; if (L.mx[j] > hi) hi = L.mx[j]; }
      }
      if (lo > hi) continue;
      const y1 = mid - hi * amp, y2 = mid - lo * amp;
      g.fillRect(x, y1, 1, Math.max(1, y2 - y1));
    }
  }
  function renderWave() {
    const w = W(), h = H(), top = RULER * dpr();
    wf.width = w; wf.height = h;
    const g = wf.getContext('2d');
    g.clearRect(0, 0, w, h);
    g.fillStyle = colors.line; g.fillRect(0, top + (h - top) / 2, w, Math.max(1, dpr()));
    drawPeaks(g, w, h, top, view.t0, view.t1, colors.ink);
    // time ruler (drag it to zoom and scroll, like FL Studio's top bar)
    g.globalAlpha = 0.6; g.fillStyle = colors.line; g.fillRect(0, 0, w, top); g.globalAlpha = 1;
    g.fillStyle = colors.line; g.fillRect(0, top - 1, w, 1);
    const steps = [0.0005, 0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300];
    const st = steps.find((s) => (s / span()) * w >= 84 * dpr()) || 600;
    g.font = `${12 * dpr()}px Arial, sans-serif`; g.textBaseline = 'middle';
    for (let t = Math.ceil(view.t0 / st) * st; t <= view.t1; t += st) {
      const x = Math.round(X(t)); g.fillStyle = colors.line; g.fillRect(x, top - 7 * dpr(), 1, 7 * dpr());
      g.fillStyle = colors.ink3; g.fillText(st < 1 ? `${Math.round(t * 10000) / 10} ms` : `${Math.round(t * 100) / 100} s`, x + 4 * dpr(), top / 2);
    }
  }
  function renderOverview() {
    const w = ovEl.width, h = ovEl.height;
    ovc.width = w; ovc.height = h;
    const g = ovc.getContext('2d'); g.clearRect(0, 0, w, h);
    drawPeaks(g, w, h, 0, 0, buf.duration, colors.ink3);
  }
  function frame() {
    raf = 0;
    if (!buf || !dlg.open || window.sbPaused) return; // Compass minimized or hidden: drawn again on 'sb-resume'
    if (!colors) readColors();
    size();
    const w = W(), h = H(), top = RULER * dpr(), k = [w, h, view.t0, view.t1, colors.ink].join();
    if (k !== wfKey) { renderWave(); wfKey = k; }
    const g = cv.getContext('2d');
    g.clearRect(0, 0, w, h); g.drawImage(wf, 0, 0);
    const sx = X(draft.start), ex = X(draft.end);
    g.fillStyle = colors.dim; g.fillRect(0, top, Math.max(0, sx), h - top); g.fillRect(ex, top, Math.max(0, w - ex), h - top);
    g.globalAlpha = 0.12; g.fillStyle = colors.accent; g.fillRect(sx, top, ex - sx, h - top); g.globalAlpha = 1;
    // fades: the gain line over the selection
    const fi = (draft.fadeIn || 0) / 1000, fo = (draft.fade || 0) / 1000;
    if (fi > 0 || fo > 0 || opt('edFades')) {
      g.strokeStyle = colors.accent; g.lineWidth = 2 * dpr(); g.beginPath();
      g.moveTo(sx, fi > 0 ? h - 2 : top + 2); g.lineTo(X(draft.start + fi), top + 2); g.lineTo(X(draft.end - fo), top + 2); g.lineTo(ex, fo > 0 ? h - 2 : top + 2); g.stroke();
      if (opt('edFades')) { g.fillStyle = colors.accent; for (const x of [X(draft.start + fi), X(draft.end - fo)]) { g.fillRect(x - 7 * dpr(), top + 24 * dpr(), 14 * dpr(), 14 * dpr()); } }
    }
    // handles: start has its grip at the top, end at the bottom; the picked one is thicker
    for (const [which, x] of [['start', sx], ['end', ex]]) {
      const lw = (active === which ? 4 : 2) * dpr();
      g.fillStyle = colors.accent; g.fillRect(x - lw / 2, top, lw, h - top);
      const gw = 14 * dpr(), gh = 22 * dpr();
      if (which === 'start') g.fillRect(x, top, gw, gh); else g.fillRect(x - gw, h - gh, gw, gh);
    }
    if (previewVoice) {
      const n = previewVoice.nodes[0], el = Math.max(0, n.ctx.currentTime - n.t) * (draft.rate || 1), d = previewVoice.dur;
      const t = previewVoice.start + (previewVoice.loop ? el % d : Math.min(el, d));
      const x = X(t); g.fillStyle = colors.ink; g.fillRect(x - dpr(), top, 2 * dpr(), h - top);
    }
    if (hover != null && !drag) {
      const x = X(hover); g.fillStyle = colors.ink3; g.fillRect(x, top, Math.max(1, dpr() / 1.5), h - top);
      const label = ms(hover) + ' ms'; g.font = `bold ${12 * dpr()}px Arial, sans-serif`; const tw = g.measureText(label).width + 10 * dpr();
      const lx = Math.min(w - tw - 2, x + 6 * dpr()); g.fillStyle = colors.bg; g.fillRect(lx, top + 4 * dpr(), tw, 18 * dpr()); g.fillStyle = colors.ink; g.textBaseline = 'middle'; g.fillText(label, lx + 5 * dpr(), top + 13 * dpr());
    }
    // overview: the whole sound, the selection and the part you are looking at
    const ow = ovEl.width, oh = ovEl.height, ok = [ow, oh, colors.ink3].join();
    if (ok !== ovKey) { renderOverview(); ovKey = ok; }
    const og = ovEl.getContext('2d'); og.clearRect(0, 0, ow, oh); og.drawImage(ovc, 0, 0);
    const O = (t) => (t / buf.duration) * ow;
    og.globalAlpha = 0.22; og.fillStyle = colors.accent; og.fillRect(O(draft.start), 0, O(draft.end) - O(draft.start), oh); og.globalAlpha = 1;
    og.strokeStyle = colors.ink; og.lineWidth = 2 * dpr(); og.strokeRect(O(view.t0) + dpr(), dpr(), Math.max(4, O(view.t1) - O(view.t0)) - 2 * dpr(), oh - 2 * dpr());
    og.fillStyle = colors.ink; for (const x of [O(view.t0) + dpr(), O(view.t1) - dpr()]) og.fillRect(x - 2 * dpr(), oh * 0.3, 4 * dpr(), oh * 0.4); // edge grips: drag to zoom
    frames++;
    if (previewVoice) schedule();
  }
  let frames = 0;
  function schedule() { if (!raf) raf = requestAnimationFrame(frame); }
  window.addEventListener('sb-resume', () => { if (buf && dlg.open) schedule(); });

  const snapOn = (e) => opt('edSnap') && !(e && e.altKey);
  const snap = (t, e, dir = 0) => (snapOn(e) ? zeroCross(buf, t, dir, Math.min(0.01, Math.max(0.0005, pxTime(6))), ch) : t);
  function setStart(t, e, dir) { draft.start = Math.max(0, Math.min(snap(t, e, dir), draft.end - MIN_SEL)); clampFades(); }
  function setEnd(t, e, dir) { draft.end = Math.min(buf.duration, Math.max(snap(t, e, dir), draft.start + MIN_SEL)); clampFades(); }
  function clampFades() { const len = (draft.end - draft.start) * 1000; draft.fadeIn = Math.max(0, Math.min(draft.fadeIn || 0, len)); draft.fade = Math.max(0, Math.min(draft.fade || 0, len - draft.fadeIn)); }
  function syncFields() {
    $('#edStart').value = ms(draft.start); $('#edEnd').value = ms(draft.end);
    $('#edFadeIn').value = Math.round(draft.fadeIn || 0); $('#edFade').value = Math.round(draft.fade || 0);
    $('#edLen').textContent = ms(draft.end - draft.start);
    schedule();
  }

  /* what is under the pointer: the fade grips sit in a band just under the start grip; the handles anywhere along their line */
  function hitTest(e) {
    const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, px = (t) => ((t - view.t0) / span()) * r.width;
    if (opt('edFades') && y >= RULER + 22 && y <= RULER + 46) {
      if (Math.abs(x - px(draft.start + (draft.fadeIn || 0) / 1000)) <= 10) return 'fadeIn';
      if (Math.abs(x - px(draft.end - (draft.fade || 0) / 1000)) <= 10) return 'fadeOut';
    }
    const ds = Math.abs(x - px(draft.start)), de = Math.abs(x - px(draft.end));
    if (ds <= 9 || de <= 9) return ds <= de ? 'start' : 'end';
    return null;
  }
  cv.addEventListener('pointerdown', (e) => {
    if (!buf) return;
    cv.focus({ preventScroll: true });
    pts.set(e.pointerId, e.clientX);
    if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.abs(a - b) || 1, span: span(), mid: tAtClient((a + b) / 2) }; drag = null; return; }
    cv.setPointerCapture(e.pointerId);
    if (e.button === 1 || e.button === 2) { drag = { mode: 'pan', x: e.clientX, t0: view.t0 }; cv.style.cursor = 'grabbing'; return; } // right- or middle-drag pans
    if (e.button !== 0) return;
    const r = cv.getBoundingClientRect();
    if (e.clientY - r.top < RULER) { drag = { mode: 'ruler', y: e.clientY, span: span(), anchor: tAtClient(e.clientX) }; return; } // the time ruler: like FL Studio's top bar
    const h = hitTest(e);
    if (h) { drag = { mode: h }; if (h === 'start' || h === 'end') active = h; stopPreview(); }
    else drag = { mode: 'new', anchor: tAtClient(e.clientX), x: e.clientX, moved: false };
    schedule();
  });
  cv.addEventListener('pointermove', (e) => {
    if (!buf) return;
    if (pts.has(e.pointerId)) pts.set(e.pointerId, e.clientX);
    if (pinch && pts.size === 2) { const [a, b] = [...pts.values()], s = Math.min(buf.duration, Math.max(minSpan(), pinch.span * pinch.d / (Math.abs(a - b) || 1))); const r = (pinch.mid - view.t0) / span(); view.t0 = pinch.mid - r * s; view.t1 = view.t0 + s; clampView(); schedule(); return; }
    const t = Math.max(0, Math.min(buf.duration, tAtClient(e.clientX)));
    hover = t;
    if (!drag) { const h = hitTest(e), onRuler = e.clientY - cv.getBoundingClientRect().top < RULER; cv.style.cursor = onRuler ? 'move' : h === 'start' || h === 'end' ? 'ew-resize' : h ? 'col-resize' : 'crosshair'; schedule(); return; }
    if (drag.mode === 'ruler') { // down zooms in, up zooms out, around the point you grabbed; left/right scrolls (it stays under the pointer)
      const rr = cv.getBoundingClientRect(), s = Math.min(buf.duration, Math.max(minSpan(), drag.span * Math.exp(-(e.clientY - drag.y) * 0.012)));
      view.t0 = drag.anchor - ((e.clientX - rr.left) / rr.width) * s; view.t1 = view.t0 + s; clampView(); schedule(); return;
    }
    if (drag.mode === 'pan') { scrollTo(drag.t0 - pxTime(e.clientX - drag.x)); schedule(); return; }
    const r = cv.getBoundingClientRect(); // past the edge while dragging: the view follows
    if (e.clientX < r.left + 4 && view.t0 > 0) scrollTo(Math.max(0, view.t0 - span() * 0.03));
    else if (e.clientX > r.right - 4 && view.t1 < buf.duration) scrollTo(view.t0 + span() * 0.03);
    if (drag.mode === 'start') setStart(t, e);
    else if (drag.mode === 'end') setEnd(t, e);
    else if (drag.mode === 'fadeIn') { draft.fadeIn = Math.round((t - draft.start) * 1000); clampFades(); }
    else if (drag.mode === 'fadeOut') { draft.fade = Math.round((draft.end - t) * 1000); clampFades(); }
    else if (drag.mode === 'new') {
      if (!drag.moved && Math.abs(e.clientX - drag.x) < 4) return;
      drag.moved = true;
      const a = Math.min(t, drag.anchor), b = Math.max(t, drag.anchor);
      draft.start = snap(a, e); draft.end = Math.max(draft.start + MIN_SEL, Math.min(buf.duration, snap(b, e))); active = t < drag.anchor ? 'start' : 'end'; clampFades();
    }
    syncFields();
  });
  const endPointer = (e) => {
    pts.delete(e.pointerId); if (pts.size < 2) pinch = null;
    if (!drag) return;
    const d = drag; drag = null;
    if (d.mode === 'new' && !d.moved) { audition(Math.max(0, tAtClient(e.clientX)), draft.end, false); return; } // a click plays from there
    if (d.mode === 'pan' || d.mode === 'ruler') { cv.style.cursor = d.mode === 'ruler' ? 'move' : 'crosshair'; schedule(); return; }
    auditionFor(d.mode === 'new' ? 'start' : d.mode);
    schedule();
  };
  cv.addEventListener('pointerup', endPointer); cv.addEventListener('pointercancel', endPointer);
  cv.addEventListener('pointerleave', () => { hover = null; schedule(); });
  /* FL Studio playlist style: the wheel scrolls left/right, Ctrl+wheel zooms around the mouse (a trackpad pinch arrives as Ctrl+wheel) */
  const wheelPx = (e, d) => d * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? cv.clientWidth : 1);
  function onWheel(e, el) {
    if (!buf) return; e.preventDefault();
    if (e.ctrlKey || e.metaKey) { const r = el.getBoundingClientRect(), t = el === cv ? tAtClient(e.clientX) : ((e.clientX - r.left) / r.width) * buf.duration; zoomAt(t, Math.exp(wheelPx(e, e.deltaY) * 0.006)); return; }
    const d = wheelPx(e, Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY);
    scrollTo(view.t0 + (el === cv ? pxTime(d) : (d / el.clientWidth) * buf.duration * 0.5)); schedule();
  }
  cv.addEventListener('wheel', (e) => onWheel(e, cv), { passive: false });
  cv.addEventListener('contextmenu', (e) => e.preventDefault()); // right button pans here
  cv.addEventListener('dblclick', (e) => { if (buf && e.clientY - cv.getBoundingClientRect().top < RULER) fit(); }); // double-click the ruler: the whole sound
  /* the overview works like FL Studio's scrollbar: drag the window to scroll, drag its left or right edge to zoom,
     click outside it to jump there; the wheel scrolls, Ctrl+wheel zooms */
  let ovDrag = null;
  const ovT = (e) => { const r = ovEl.getBoundingClientRect(); return Math.max(0, Math.min(buf.duration, ((e.clientX - r.left) / r.width) * buf.duration)); };
  const ovHit = (e) => { const r = ovEl.getBoundingClientRect(), px = (t) => r.left + (t / buf.duration) * r.width, a = px(view.t0), b = px(view.t1), g = Math.min(8, Math.max(3, (b - a) / 4));
    if (Math.abs(e.clientX - a) <= g) return 'L'; if (Math.abs(e.clientX - b) <= g) return 'R'; return e.clientX > a && e.clientX < b ? 'in' : 'out'; };
  ovEl.addEventListener('pointerdown', (e) => {
    if (!buf || e.button !== 0) return; ovEl.setPointerCapture(e.pointerId);
    let h = ovHit(e);
    if (h === 'out') { const s = span(); view.t0 = ovT(e) - s / 2; view.t1 = view.t0 + s; clampView(); schedule(); h = 'in'; }
    ovDrag = { mode: h, off: ovT(e) - view.t0 }; ovEl.style.cursor = h === 'in' ? 'grabbing' : 'ew-resize';
  });
  ovEl.addEventListener('pointermove', (e) => {
    if (!buf) return;
    if (!ovDrag) { const h = ovHit(e); ovEl.style.cursor = h === 'L' || h === 'R' ? 'ew-resize' : h === 'in' ? 'grab' : 'pointer'; return; }
    const t = ovT(e), m = minSpan();
    if (ovDrag.mode === 'in') { const s = span(); view.t0 = t - ovDrag.off; view.t1 = view.t0 + s; }
    else if (ovDrag.mode === 'L') view.t0 = Math.max(0, Math.min(t, view.t1 - m));
    else view.t1 = Math.min(buf.duration, Math.max(t, view.t0 + m));
    clampView(); schedule();
  });
  const ovUp = () => { ovDrag = null; ovEl.style.cursor = 'grab'; };
  ovEl.addEventListener('pointerup', ovUp); ovEl.addEventListener('pointercancel', ovUp);
  ovEl.addEventListener('dblclick', () => { if (buf) fit(); });
  ovEl.addEventListener('wheel', (e) => onWheel(e, ovEl), { passive: false });

  /* keyboard: ← → move the picked handle 1 ms (Shift: 10 ms), landing on the next zero-crossing that way when snapping is on */
  cv.addEventListener('keydown', (e) => {
    if (!buf) return;
    const k = e.key;
    if (k === 'ArrowLeft' || k === 'ArrowRight') {
      e.preventDefault(); e.stopPropagation();
      const dir = k === 'ArrowLeft' ? -1 : 1, step = e.shiftKey ? 0.01 : 0.001, cur = active === 'start' ? draft.start : draft.end;
      const t = cur + dir * step;
      if (active === 'start') setStart(t, e, dir); else setEnd(t, e, dir);
      const nt = active === 'start' ? draft.start : draft.end; // keep the moved handle in view
      if (nt < view.t0 || nt > view.t1) scrollTo(nt - span() / 2);
      syncFields();
      clearTimeout(nudgeT); nudgeT = setTimeout(() => auditionFor(active), 260); // hear it once you stop nudging
    } else if (k === '[' || k === ']') { e.preventDefault(); active = k === '[' ? 'start' : 'end'; schedule(); }
    else if (k === ' ') { e.preventDefault(); togglePreview(); }
    else if (k === '+' || k === '=') { e.preventDefault(); zoomAt((draft[active] ?? view.t0), 0.6); }
    else if (k === '-' || k === '_') { e.preventDefault(); zoomAt((draft[active] ?? view.t0), 1 / 0.6); }
    else if (k === 'f' || k === 'F') { e.preventDefault(); fit(); }
    else if (k === 'z' || k === 'Z') { e.preventDefault(); zoomSel(); }
    else if (k === 'Home') { e.preventDefault(); fit(); }
    else if (k === 'End') { e.preventDefault(); view.t0 = buf.duration - span(); view.t1 = buf.duration; clampView(); schedule(); }
  });

  function audition(from, to, loop) {
    stopPreview();
    const s = { ...draft, start: from, end: to, loop: !!loop, fadeIn: from === draft.start ? draft.fadeIn : 0, fade: to === draft.end ? draft.fade : 0, zc: from === draft.start && opt('edSnap') };
    engine.play(s, buf, { preview: true, monitorOnly: true });
  }
  function auditionFor(which) {
    if (!opt('edAudition')) return;
    if (opt('edLoopPrev')) return audition(draft.start, draft.end, true);
    if (which === 'end') audition(Math.max(draft.start, draft.end - 0.6), draft.end, false); // the end you just set: hear the last bit
    else audition(draft.start, draft.end, false);
  }
  function togglePreview() { if (previewVoice) return stopPreview(); audition(draft.start, draft.end, opt('edLoopPrev')); }
  function stopPreview() { if (previewVoice) { engine.stopVoice(previewVoice); previewVoice = null; } $('#edPlay').textContent = '▶ Preview'; }

  function fieldMs(id, apply) { $(id).addEventListener('change', () => { const v = parseFloat($(id).value); if (!Number.isNaN(v)) apply(v / 1000); syncFields(); }); }
  fieldMs('#edStart', (t) => { setStart(t, null); active = 'start'; if (draft.start < view.t0 || draft.start > view.t1) zoomSel(); auditionFor('start'); });
  fieldMs('#edEnd', (t) => { setEnd(t, null); active = 'end'; if (draft.end < view.t0 || draft.end > view.t1) zoomSel(); auditionFor('end'); });
  fieldMs('#edFadeIn', (t) => { draft.fadeIn = Math.round(t * 1000); clampFades(); });
  fieldMs('#edFade', (t) => { draft.fade = Math.round(t * 1000); clampFades(); });
  $('#edReset').addEventListener('click', () => { draft.start = 0; draft.end = buf.duration; draft.fadeIn = 0; draft.fade = 0; syncFields(); fit(); });
  $('#edAuto').addEventListener('click', () => { const a = analyze(buf); draft.start = Math.min(a.onset, draft.end - MIN_SEL); active = 'start'; syncFields(); auditionFor('start'); setStatus(a.onset > 0 ? `The sound really starts at ${ms(a.first)} ms; the start is now ${ms(draft.start)} ms.` : 'This sound already starts right away.'); });
  $('#zIn').addEventListener('click', () => zoomAt((view.t0 + view.t1) / 2, 0.5));
  $('#zOut').addEventListener('click', () => zoomAt((view.t0 + view.t1) / 2, 2));
  $('#zFit').addEventListener('click', fit);
  $('#zSel').addEventListener('click', zoomSel);
  for (const [id, key] of [['#edSnap', 'edSnap'], ['#edFades', 'edFades'], ['#edLoopPrev', 'edLoopPrev'], ['#edAudition', 'edAudition']]) {
    $(id).addEventListener('change', (e) => { state.settings[key] = e.target.checked; save(); if (key === 'edLoopPrev' && previewVoice) audition(draft.start, draft.end, e.target.checked); schedule(); });
  }

  $('#edVol').addEventListener('input', (e) => { draft.volume = +e.target.value; $('#edVolVal').textContent = draft.volume + '%'; });
  $('#edLoop').addEventListener('change', (e) => { draft.loop = e.target.checked; });
  $('#edName').addEventListener('input', (e) => { draft.name = e.target.value; });
  captureHotkey($('#edKey'), () => draft?.hotkey || '', (v) => { draft.hotkey = v; });
  $('#edKeyClear').addEventListener('click', () => { draft.hotkey = ''; $('#edKey').value = ''; });
  $('#editorForm').addEventListener('submit', (e) => e.preventDefault());

  const sw = $('#edColors');
  COLORS.forEach((c) => {
    const i = document.createElement('i');
    i.style.background = c; i.style.color = c; i.dataset.c = c;
    i.addEventListener('click', () => { draft.color = c; markColor(); });
    sw.appendChild(i);
  });
  const markColor = () => sw.querySelectorAll('i').forEach((i) => i.classList.toggle('sel', i.dataset.c === draft.color));

  $('#edPlay').addEventListener('click', togglePreview);
  $('#edCancel').addEventListener('click', () => { stopPreview(); dlg.close(); });
  dlg.addEventListener('close', () => { stopPreview(); buf = null; sound = null; draft = null; pyr = null; ch = null; drag = null; syncHotkeys(); });
  $('#edSave').addEventListener('click', () => {
    const trimChanged = Math.abs(draft.start - (sound.start || 0)) > 1e-6 || Math.abs(draft.end - (sound.end ?? buf.duration)) > 1e-6;
    Object.assign(sound, draft, { name: (draft.name || '').trim() || 'Untitled' });
    if (trimChanged) sound.trimmed = true;
    sound.zc = opt('edSnap') || sound.start === 0;
    if (Math.abs(sound.end - buf.duration) < 1e-6) sound.end = buf.duration;
    stopPreview();
    save(); dlg.close(); syncHotkeys();
    setStatus(`Saved “${sound.name}”.`);
  });
  $('#edDelete').addEventListener('click', async () => {
    if (!(await sbHost.confirm('Delete “' + sound.name + '”?', 'It is removed from this preset. Other presets that use it keep it.', 'Delete'))) return;
    const s = sound;
    stopPreview(); engine.stopSound(s.id);
    state.sounds = state.sounds.filter((x) => x.id !== s.id);
    safeDelete(s.file, s);
    save(); dlg.close(); syncHotkeys();
  });
  new ResizeObserver(() => { if (buf && dlg.open) schedule(); }).observe(cv);

  return {
    async open(s) {
      if (pauser.paused) unpauseSync();
      engine.stopAll(); // nothing else plays while you edit
      sound = s;
      draft = { fadeIn: 0, fade: 0, ...s };
      for (const [id, key] of [['#edSnap', 'edSnap'], ['#edFades', 'edFades'], ['#edLoopPrev', 'edLoopPrev'], ['#edAudition', 'edAudition']]) $(id).checked = opt(key);
      dlg.showModal();
      $('#waveMsg').textContent = 'Loading waveform…';
      let b;
      try { b = await getBuffer(s); } catch (e) { $('#waveMsg').textContent = 'Could not load audio: ' + e.message; return; }
      if (sound !== s) return;
      buf = b; ch = chans(b);
      pyr = pyrCache.get(s.file);
      if (!pyr) { pyr = buildPyramid(b); pyrCache.set(s.file, pyr); if (pyrCache.size > 6) pyrCache.delete(pyrCache.keys().next().value); }
      draft = { fadeIn: 0, fade: 0, ...s };
      if (draft.end == null || draft.end > buf.duration) draft.end = buf.duration;
      if (draft.start == null) draft.start = 0;
      $('#waveMsg').textContent = '';
      $('#edName').value = draft.name;
      $('#edVol').value = draft.volume; $('#edVolVal').textContent = draft.volume + '%';
      $('#edLoop').checked = !!draft.loop;
      $('#edKey').value = keyLabel(draft.hotkey);
      $('#edTotal').textContent = ms(buf.duration);
      markColor();
      active = 'start'; hover = null; colors = null; wfKey = ovKey = '';
      fit(); syncFields();
      cv.focus({ preventScroll: true });
    },
    previewStarted(v) { previewVoice = v; $('#edPlay').textContent = '■ Stop'; schedule(); },
    previewEnded(v) { if (previewVoice === v) { previewVoice = null; $('#edPlay').textContent = '▶ Preview'; schedule(); } },
    get frames() { return frames; },
    _bench(n = 120) { // how long one frame takes: overlay only (what a handle drag costs) and with the waveform redrawn (zoom/scroll)
      if (!buf) return null; const t0 = performance.now(); for (let i = 0; i < n; i++) { raf = 0; frame(); } const t1 = performance.now();
      for (let i = 0; i < n; i++) { raf = 0; wfKey = ''; view.t0 += 1e-6; frame(); } const t2 = performance.now();
      return { overlay: (t1 - t0) / n, full: (t2 - t1) / n };
    },
    _state: () => ({ draft, view: { ...view }, active }),
  };
})();

/* =========================== settings dialog =========================== */
const settingsDlg = $('#settings');
async function fillDevices() {
  try { // briefly open the mic so Chromium reveals real device names
    const tmp = await navigator.mediaDevices.getUserMedia({ audio: true });
    tmp.getTracks().forEach((t) => t.stop());
  } catch {}
  const devs = await navigator.mediaDevices.enumerateDevices();
  const fill = (sel, kind, cur) => {
    sel.innerHTML = '';
    const def = new Option('System default', 'default'); sel.add(def);
    devs.filter((d) => d.kind === kind && d.deviceId !== 'default' && d.deviceId !== 'communications')
      .forEach((d) => sel.add(new Option(d.label || `${kind} ${sel.length}`, d.deviceId)));
    sel.value = [...sel.options].some((o) => o.value === cur) ? cur : 'default';
  };
  const s = state.settings;
  fill($('#monDev'), 'audiooutput', s.monDev);
  fill($('#strDev'), 'audiooutput', s.strDev);
  fill($('#micDev'), 'audioinput', s.micDev);
}

function bindSetting(id, key, kind = 'check', after = () => {}) {
  const el = $('#' + id);
  const read = () => (kind === 'check' ? el.checked : kind === 'num' ? +el.value : el.value);
  const write = () => { if (kind === 'check') el.checked = !!state.settings[key]; else el.value = state.settings[key]; };
  write();
  el.addEventListener(kind === 'check' || el.tagName === 'SELECT' ? 'change' : 'input', () => { state.settings[key] = read(); save(); after(); });
  return write;
}

const settingWriters = [];
function initSettings() {
  const dev = () => engine.applyDevices();
  const vol = () => engine.applyVolumes();
  settingWriters.push(
    bindSetting('monOn', 'monOn', 'check', dev), bindSetting('monDev', 'monDev', 'val', dev),
    bindSetting('strOn', 'strOn', 'check', dev), bindSetting('strDev', 'strDev', 'val', dev),
    bindSetting('micOn', 'micOn', 'check', dev), bindSetting('micDev', 'micDev', 'val', dev),
    bindSetting('monVol', 'monVol', 'num', vol), bindSetting('strVol', 'strVol', 'num', vol), bindSetting('micVol', 'micVol', 'num', vol),
    bindSetting('stopKeyOn', 'stopKeyOn', 'check', syncHotkeys),
    bindSetting('autoTrim', 'autoTrim', 'check'),
    bindSetting('normalize', 'normalize', 'check', () => setStatus(state.settings.normalize ? 'Loudness evened out: every sound peaks at the same level.' : 'Each sound plays at its own loudness again.')),
    bindSetting('lowLatency', 'lowLatency', 'check', () => { try { localStorage.setItem('sb.lowLatency', JSON.stringify(!!state.settings.lowLatency)); } catch (e) {} setStatus('Saved. The new audio buffer is used the next time the board starts.'); }),
  );
  captureHotkey($('#stopKey'), () => state.settings.stopKey, (v) => { state.settings.stopKey = v; save(); });
  $('#settingsBtn').addEventListener('click', async () => {
    await fillDevices();
    settingWriters.forEach((w) => w());
    $('#stopKey').value = keyLabel(state.settings.stopKey);
    settingsDlg.showModal();
  });
  $('#openFolder').addEventListener('click', () => dris.openSoundsFolder());
}

/* =========================== right-click menu, rebind, replace audio =========================== */
const ctxMenu = $('#ctx');
function closeMenu() { ctxMenu.classList.add('hidden'); }
function showMenu(e, items) {
  e.preventDefault(); e.stopPropagation();
  ctxMenu.innerHTML = '';
  for (const it of items) {
    if (!it) { ctxMenu.appendChild(document.createElement('hr')); continue; }
    const b = document.createElement('button');
    b.className = it[3] || '';
    const label = document.createElement('span'); label.textContent = it[0]; b.appendChild(label);
    if (it[1]) { const sm = document.createElement('small'); sm.textContent = it[1]; b.appendChild(sm); }
    b.addEventListener('click', () => { closeMenu(); it[2](); });
    ctxMenu.appendChild(b);
  }
  ctxMenu.classList.remove('hidden');
  const r = ctxMenu.getBoundingClientRect();
  const x = e.clientX ?? (e.target?.getBoundingClientRect?.().left || 20), y = e.clientY ?? ((e.target?.getBoundingClientRect?.().bottom || 20) + 4);
  ctxMenu.style.left = Math.max(6, Math.min(x, innerWidth - r.width - 6)) + 'px';
  ctxMenu.style.top = Math.max(6, Math.min(y, innerHeight - r.height - 6)) + 'px';
}
/* one sound's own volume, right where you clicked: a small slider that saves as you drag (Esc or a click outside closes it) */
function soundVolume(e, s) {
  document.getElementById('sbvol')?.remove();
  const p = document.createElement('div'); p.id = 'sbvol'; p.className = 'sbvol';
  p.innerHTML = '<b></b><input type="range" min="0" max="200" step="1" aria-label="Volume of this sound"><span></span>';
  p.querySelector('b').textContent = s.name; const r = p.querySelector('input'), v = p.querySelector('span');
  r.value = s.volume ?? 100; v.textContent = r.value + '%';
  r.addEventListener('input', () => { s.volume = +r.value; v.textContent = r.value + '%'; save(); });
  document.body.appendChild(p);
  const W = p.offsetWidth, H = p.offsetHeight; p.style.left = Math.max(8, Math.min(innerWidth - W - 8, e.clientX)) + 'px'; p.style.top = Math.max(8, Math.min(innerHeight - H - 8, e.clientY)) + 'px';
  r.focus();
  const off = (x) => { if (x.type === 'keydown' ? x.key === 'Escape' || x.key === 'Enter' : !p.contains(x.target)) { p.remove(); window.removeEventListener('pointerdown', off, true); window.removeEventListener('keydown', off, true); render(); } };
  setTimeout(() => { window.addEventListener('pointerdown', off, true); window.addEventListener('keydown', off, true); }, 0);
}
function showSoundMenu(e, s) {
  showMenu(e, [
    ['Play', '', () => trigger(s)],
    ['Trim / edit…', '', () => editor.open(s)],
    ['Volume…', (s.volume ?? 100) + '%', () => soundVolume(e, s)], /* owner: each button has its own volume */
    ['Rebind key…', s.hotkey ? keyLabel(s.hotkey) : 'none', () => rebindSound(s)],
    ...(s.hotkey ? [['Clear key', '', () => { s.hotkey = ''; save(); syncHotkeys(); setStatus('Cleared the key for “' + s.name + '”.'); }]] : []),
    ['Replace audio…', '', () => replaceAudio(s)],
    ['Duplicate', '', () => duplicateSound(s)],
    [s.fav ? 'Remove from favorites' : 'Add to favorites', '', () => { s.fav = !s.fav; save(); render(); }],
    null,
    ['Delete', '', () => deleteSoundWithConfirm(s), 'danger'],
  ]);
}
window.addEventListener('pointerdown', (e) => { if (!e.target.closest('#ctx')) closeMenu(); }, true);
window.addEventListener('blur', closeMenu);
window.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenu(); }, true);

async function duplicateSound(s) {
  const copy = await dris.copySound(s.file);
  if (!copy) return setStatus('Could not duplicate that sound.');
  const dup = { ...s, id: copy.id, file: copy.file, name: s.name + ' copy', hotkey: '' };
  delete dup.imp;
  state.sounds.splice(state.sounds.indexOf(s) + 1, 0, dup);
  if (buffers.has(s.file)) buffers.set(dup.file, buffers.get(s.file));
  save(); render(); setStatus('Duplicated “' + s.name + '”.');
}

async function replaceAudio(s) {
  const a = await dris.pickOne();
  if (!a) return;
  const old = { file: s.file, start: s.start, end: s.end, auto: s.auto, trimmed: s.trimmed, zc: s.zc };
  try {
    engine.stopSound(s.id);
    Object.assign(s, { file: a.file, start: 0, end: null, trimmed: false }); delete s.auto;
    const buf = await getBuffer(s);
    s.end = buf.duration;
    safeDelete(old.file, null); buffers.delete(old.file);
    save(); render();
    setStatus('Replaced the audio on “' + s.name + '”. Name, key and color stayed the same.');
  } catch (err) {
    Object.assign(s, old); buffers.delete(a.file);
    dris.deleteSound(a.file);
    setStatus('That file could not be decoded, so nothing changed.');
  }
}

async function deleteSoundWithConfirm(s) {
  if (!(await sbHost.confirm('Delete “' + s.name + '”?', 'It is removed from this preset. Other presets that use it keep it.', 'Delete'))) return;
  engine.stopSound(s.id);
  state.sounds = state.sounds.filter((x) => x.id !== s.id);
  safeDelete(s.file, s);
  save(); syncHotkeys();
}

function rebindSound(s) {
  const dlg = $('#bindDlg'), box = $('#bindKey');
  $('#bindTitle').textContent = 'Rebind “' + s.name + '”';
  box.textContent = s.hotkey ? 'Now: ' + keyLabel(s.hotkey) : 'Press the new key…';
  box.classList.remove('got');
  dris.pauseHotkeys(); capturing = true;
  dlg.showModal();
  const finish = () => { window.removeEventListener('keydown', onKey, true); dlg.removeEventListener('close', finish); capturing = false; if (dlg.open) dlg.close(); syncHotkeys(); };
  const onKey = (e) => {
    if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return;
    e.preventDefault(); e.stopPropagation();
    if (e.key === 'Escape') return finish();
    if (e.key === 'Backspace' || e.key === 'Delete') { s.hotkey = ''; save(); setStatus('Cleared the key for “' + s.name + '”.'); return finish(); }
    const accel = accelFromEvent(e);
    if (!accel) return;
    const other = state.sounds.find((x) => x !== s && x.hotkey === accel);
    if (other) other.hotkey = '';
    s.hotkey = accel; save();
    box.textContent = keyLabel(accel); box.classList.add('got');
    setStatus(other ? accel + ' now plays “' + s.name + '” (taken from “' + other.name + '”).' : 'Bound ' + keyLabel(accel) + ' to “' + s.name + '”.');
    setTimeout(finish, 350);
  };
  window.addEventListener('keydown', onKey, true);
  dlg.addEventListener('close', finish);
}

/* =========================== presets =========================== */
function askName(title, value) { return sbHost.ask(title, value); }
function askNameLocal(title, value) {
  const dlg = $('#nameDlg'), inp = $('#nameInp');
  $('#nameTitle').textContent = title; inp.value = value || '';
  $('#nameCancel').onclick = () => dlg.close();
  dlg.showModal(); inp.select();
  return new Promise((res) => {
    const done = (v) => { dlg.removeEventListener('close', onClose); $('#nameForm').onsubmit = null; if (dlg.open) dlg.close(); res(v); };
    const onClose = () => done(null);
    dlg.addEventListener('close', onClose);
    $('#nameForm').onsubmit = (e) => { e.preventDefault(); done(inp.value.trim() || null); };
  });
}
function confirmLocal(title, text, yes) { // the board's own window has no Compass page to ask for it
  const dlg = $('#confirmDlg');
  $('#confirmTitle').textContent = title; $('#confirmText').textContent = text || ''; $('#confirmYes').textContent = yes || 'OK';
  dlg.showModal();
  return new Promise((res) => {
    const done = (v) => { dlg.removeEventListener('close', onClose); $('#confirmForm').onsubmit = null; $('#confirmNo').onclick = null; if (dlg.open) dlg.close(); res(v); };
    const onClose = () => done(false);
    dlg.addEventListener('close', onClose);
    $('#confirmNo').onclick = () => done(false);
    $('#confirmForm').onsubmit = (e) => { e.preventDefault(); done(true); };
  });
}
window.askNameLocal = askNameLocal; window.confirmLocal = confirmLocal;
function activePreset() { return state.presets.find((p) => p.id === state.active); }
function safeDelete(file, except) {
  const used = state.presets.some((p) => (p.id === state.active ? state.sounds : p.sounds).some((x) => x !== except && x.file === file));
  if (!used) { dris.deleteSound(file); buffers.delete(file); }
}
function renderPresets() {
  const sel = $('#presetSel');
  sel.innerHTML = '';
  state.presets.forEach((p) => sel.add(new Option(p.name + '  (' + p.sounds.length + ')', p.id)));
  sel.value = state.active;
}
function switchPreset(id) {
  if (pauser.paused) unpauseSync();
  engine.stopAll();
  const cur = activePreset(); if (cur) cur.sounds = state.sounds;
  state.active = id;
  state.sounds = activePreset().sounds;
  save(); render(); renderPresets(); syncHotkeys(); warm();
  setStatus('Preset “' + activePreset().name + '” loaded with its own keys.');
}
function addPreset(p) { state.presets.push(p); switchPreset(p.id); }
function presetMenu(e) {
  const cur = activePreset();
  showMenu(e, [
    ['New empty preset', '', async () => { const n = await askName('New preset', 'New preset'); if (n) addPreset({ id: uid(), name: n.trim() || 'New preset', sounds: [] }); }],
    ['Duplicate preset', '', () => addPreset({ id: uid(), name: cur.name + ' copy', sounds: state.sounds.map((s) => { const c = { ...s, id: uid() }; delete c.imp; return c; }) })],
    ['Rename…', '', async () => { const n = await askName('Rename preset', cur.name); if (n && n.trim()) { cur.name = n.trim(); save(); renderPresets(); } }],
    null,
    ['Export preset…', '', async () => { cur.sounds = state.sounds; const ok = await dris.exportPreset(cur); if (ok) setStatus('Exported “' + cur.name + '”.'); }],
    ['Import preset…', '', async () => { const p = await dris.importPreset(); if (p) addPreset(p); }],
    ['Import from Compass Soundboard…', 'the app', () => importMenu()],
    null,
    ['Delete preset', '', async () => {
      if (state.presets.length < 2) return setStatus('You need at least one preset.');
      if (!(await sbHost.confirm('Delete preset “' + cur.name + '”?', 'Sounds used only by this preset are removed.', 'Delete'))) return;
      const gone = state.sounds;
      state.presets = state.presets.filter((p) => p !== cur);
      state.active = state.presets[0].id; state.sounds = activePreset().sounds;
      gone.forEach((s) => safeDelete(s.file, null));
      switchPreset(state.active);
    }, 'danger'],
  ]);
}

/* =========================== import from the standalone Compass Soundboard =========================== */
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
async function checkImport() {
  let list = [];
  try { list = await dris.importScan(); } catch (e) { return; }
  const p = list.find((x) => x.primary);
  if (!p || p.importedAt || state.settings.importLater === p.dir) return $('#impBanner').classList.add('hidden');
  $('#impBannerTxt').textContent = `${p.sounds} sound${p.sounds === 1 ? '' : 's'} on ${p.presets} preset${p.presets === 1 ? '' : 's'}, with their trims, keys, volumes and colors. Your board keeps everything it has now.`;
  $('#impBanner').classList.remove('hidden');
  $('#impYes').onclick = () => runImport(p.dir);
  $('#impNo').onclick = () => { state.settings.importLater = p.dir; save(); $('#impBanner').classList.add('hidden'); setStatus('You can import it any time: Presets ▾ › Import from Compass Soundboard.'); };
}
async function importMenu() {
  let list = [];
  try { list = await dris.importScan(); } catch (e) {}
  const p = list.find((x) => x.primary);
  if (p) return runImport(p.dir);
  if (await sbHost.confirm('Compass Soundboard was not found', 'Its library is usually in %APPDATA%\\Compass Soundboard. If you moved it or used the portable version, pick the folder that holds library.json.', 'Find the folder…')) {
    const r = await dris.importPick();
    if (!r) return;
    if (r.error) return setStatus(r.error);
    runImport(r.dir);
  }
}
async function loadInto(lib) {
  state.extra = {};
  if (lib && typeof lib === 'object') for (const k of Object.keys(lib)) if (!['presets', 'active', 'settings', 'sounds'].includes(k)) state.extra[k] = lib[k]; // e.g. what was imported from where
  if (!lib || (Array.isArray(lib.presets) && !lib.presets.length)) { state.presets = [{ id: uid(), name: 'Main', sounds: [] }]; state.active = state.presets[0].id; state.sounds = state.presets[0].sounds; } // first run: one empty preset
  if (lib && (!Array.isArray(lib.presets) || lib.presets.length)) {
    state.presets = lib.presets || [{ id: uid(), name: 'Main', sounds: lib.sounds || [] }];
    state.active = state.presets.some((p) => p.id === lib.active) ? lib.active : state.presets[0].id;
    state.sounds = activePreset().sounds;
    state.settings = { ...DEFAULTS, ...(lib.settings || {}) };
  }
}
async function runImport(dir) {
  $('#impBanner').classList.add('hidden');
  if (pauser.paused) unpauseSync();
  engine.stopAll();
  setStatus('Importing from Compass Soundboard…');
  let r;
  try { await flushSave(); r = await dris.importRun(dir); } catch (e) { return setStatus('The import did not work: ' + (e.message || e)); }
  await loadInto(await dris.loadLibrary());
  applySettingsUI();
  render(); renderPresets(); showView();
  await syncHotkeys();
  await warm(); // decodes this preset's sounds: cuts the silence at their start and keeps them ready to play
  // the other presets' imported sounds get the same start now (decoded once, not kept: they are decoded again when their preset opens)
  const rest = state.presets.filter((p) => p.id !== state.active).flatMap((p) => p.sounds).filter((x) => !x.auto);
  for (const [i, x] of rest.entries()) {
    setStatus(`Cutting the silence at the start of imported sounds… ${i + 1}/${rest.length}`);
    try { if (buffers.has(x.file)) autoTrim(x, buffers.get(x.file)); else autoTrim(x, await engine.decode(await dris.readSound(x.file))); } catch (e) {}
  }
  render(); save();
  showImportReport(r);
}
function showImportReport(r) {
  const n = (x, w) => `${x} ${w}${x === 1 ? '' : 's'}`;
  $('#impTitle').textContent = r.first ? 'Imported from Compass Soundboard' : 'Compass Soundboard, imported again';
  const bits = [];
  if (r.added.length) bits.push(`added ${n(r.added.length, 'sound')}`);
  if (r.updated.length) bits.push(`brought over the changed edits of ${n(r.updated.length, 'sound')}`);
  if (r.same) bits.push(`${n(r.same, 'sound')} already here and unchanged`);
  if (r.kept) bits.push(`${n(r.kept, 'sound')} you deleted since stayed deleted`);
  const SET_NAMES = { master: 'master volume', overlap: 'Overlap sounds', keysEverywhere: 'Global Keybinds', stopKeyOn: 'panic key', stopKey: 'panic key', monOn: 'audio outputs', monDev: 'audio outputs', monVol: 'audio outputs', strOn: 'audio outputs', strDev: 'audio outputs', strVol: 'audio outputs', micOn: 'microphone', micDev: 'microphone', micVol: 'microphone', dialNum: 'Dial Board keys', dialPad: 'Dial Board keys' };
  const sets = [...new Set(r.settings.filter((k) => !/^drum/.test(k)).map((k) => SET_NAMES[k] || k))]; // the Drum Pad was cut: its old settings aren't listed
  $('#impSum').textContent = (bits.length ? bits.join(', ').replace(/^./, (c) => c.toUpperCase()) : 'Nothing new to bring in') + `, on ${n(r.pages.length, 'preset')} (${r.pages.map((p) => p.name + (p.isNew ? ', new' : '')).join('; ')}). ${r.files ? n(r.files, 'audio file') + ' copied. ' : ''}Your Compass Soundboard files are left as they were.${sets.length ? ' Also brought over: ' + sets.join(', ') + '.' : ''}`;
  const all = [...r.added.map((x) => ({ ...x, what: 'Added' })), ...r.updated.map((x) => ({ ...x, what: 'Updated: ' + x.fields.join(', ') }))];
  const fmt = (x) => { const s = state.presets.flatMap((p) => p.sounds).find((q) => q.imp && q.name === x.name); if (!s) return ''; const cut = s.auto && s.auto.was != null ? ` (silence cut: was ${ms(s.auto.was)})` : ''; return `${ms(s.start || 0)} to ${s.end != null ? ms(s.end) : 'the end'}${cut}`; };
  $('#impList').innerHTML = all.length ? `<table><thead><tr><th></th><th>Sound</th><th>Preset</th><th>Key</th><th>Plays (ms)</th><th>Volume</th><th></th></tr></thead><tbody>${all.map((x) => `<tr><td><i class="dot" style="background:${esc(x.color || '#888')}"></i></td><td><b>${esc(x.name)}</b></td><td>${esc(x.page)}</td><td>${esc(keyLabel(x.hotkey || '')) || '<span class="faint">none</span>'}</td><td>${esc(fmt(x))}</td><td>${x.volume != null ? esc(x.volume) + '%' : ''}</td><td class="faint">${esc(x.what)}</td></tr>`).join('')}</tbody></table>` : '';
  const plain = r.added.filter((x) => x.hotkey && !GLOBAL_OK.test(x.hotkey)).map((x) => keyLabel(x.hotkey));
  $('#impKeys').textContent = (r.missing.length ? `Missing audio (not copied): ${r.missing.join(', ')}. ` : '') + (plain.length ? `Keys ${plain.join(', ')} work while the board is on screen, and on every Compass page with Global Keybinds on. In other apps a key needs Ctrl, Alt or Shift, or an F-key or the numpad.` : '');
  $('#impDlg').showModal();
  setStatus(`Import done: ${bits.join(', ') || 'nothing new'}.`);
}

/* =========================== wiring =========================== */
function applySettingsUI() {
  $('#master').value = state.settings.master; $('#masterVal').textContent = state.settings.master + '%';
  $('#overlap').checked = !!state.settings.overlap;
  $('#keysEverywhere').checked = !!state.settings.keysEverywhere;
  $('#keysHint').classList.toggle('on', !!state.settings.keysEverywhere);
  $('#micMode').checked = !!(state.settings.strOn && state.settings.micOn);
  settingWriters.forEach((w) => w());
  engine.applyVolumes();
}
function initTopbar() {
  $('#addBtn').addEventListener('click', addSounds);
  $('#emptyAdd').addEventListener('click', addSounds);
  $('#stopAll').addEventListener('click', () => { if (pauser.paused) unpauseSync(); engine.stopAll(); });
  $('#pauseBtn').addEventListener('click', togglePause);
  $('#search').addEventListener('input', (e) => { state.query = e.target.value; render(); });
  $('#tabs').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    state.tab = b.dataset.tab;
    document.querySelectorAll('#tabs button').forEach((x) => x.classList.toggle('active', x === b));
    render();
    showView();
  });
  /* the toolbar's Mic slider: how loud sounds go through the mic (the stream output's volume); shown in Discord mode */
  const sv = $('#strVolTop'), svBox = $('#micVolBox');
  const svSync = () => { const s = state.settings; sv.value = s.strVol; $('#strVolTopVal').textContent = s.strVol + '%'; svBox.hidden = !(s.strOn && s.micOn); const d = $('#strVol'); if (d) d.value = s.strVol; };
  sv.addEventListener('input', () => { state.settings.strVol = +sv.value; svSync(); engine.applyVolumes(); save(); });
  window.sbMicVolSync = svSync; svSync(); $('#micMode').addEventListener('change', () => setTimeout(svSync, 50));
  const master = $('#master');
  master.addEventListener('input', () => {
    state.settings.master = +master.value; $('#masterVal').textContent = master.value + '%';
    engine.applyVolumes(); save();
    window.hardware?.syncMixer();
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !document.querySelector('dialog[open]') && !typing(document.activeElement)) engine.stopAll();
  });

  // drag & drop import
  let depth = 0;
  const isFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
  window.addEventListener('dragenter', (e) => { if (isFiles(e)) { depth++; $('#dropHint').classList.remove('hidden'); } });
  window.addEventListener('dragleave', (e) => { if (isFiles(e) && --depth <= 0) { depth = 0; $('#dropHint').classList.add('hidden'); } });
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', async (e) => {
    e.preventDefault(); depth = 0; $('#dropHint').classList.add('hidden');
    const files = [...e.dataTransfer.files];
    if (files.length) await ingest(await dris.importFiles(files));
  });
}

async function init() {
  await loadInto(await dris.loadLibrary());
  if (state.settings.lowLatency === false && low) { try { localStorage.setItem('sb.lowLatency', 'false'); } catch (e) {} }
  initTopbar();
  // "Play into my mic": Windows can't write into a real mic, so we play sounds + mic into a virtual cable
  // whose other end (e.g. "CABLE Output") is what Discord/OBS/games use as the microphone.
  const mm = $('#micMode');
  mm.addEventListener('change', async () => {
    const s = state.settings;
    if (!mm.checked) { s.strOn = false; s.micOn = false; save(); await engine.applyDevices(); return setStatus('Mic mode off.'); }
    try { (await navigator.mediaDevices.getUserMedia({ audio: true })).getTracks().forEach((t) => t.stop()); } catch {}
    const outs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audiooutput');
    const cable = outs.find((d) => /CABLE Input|VB-Audio|Voicemeeter Input|Virtual Audio Device|Virtual Cable/i.test(d.label));
    if (!cable) {
      mm.checked = false;
      setStatus('No virtual cable found. Install the free VB-Cable (vb-audio.com/Cable), restart, then tick this again.');
      dris.openCable('https://vb-audio.com/Cable/');
      return;
    }
    s.strDev = cable.deviceId; s.strOn = true; s.micOn = true;
    save(); await engine.applyDevices();
    setStatus('Mic mode on via “' + cable.label + '”. In Discord/OBS/your game, set the microphone to the matching “CABLE Output”.');
  });
  const ov = $('#overlap');
  ov.addEventListener('change', () => { state.settings.overlap = ov.checked; save(); setStatus(ov.checked ? 'Overlap on: sounds can play together.' : 'Overlap off: a new sound cuts the others.'); });
  const ke = $('#keysEverywhere');
  ke.addEventListener('change', async () => {
    state.settings.keysEverywhere = ke.checked; save();
    $('#keysHint').classList.toggle('on', ke.checked);
    await syncHotkeys();
    setStatus(ke.checked ? 'Global Keybinds on: keys work on every Compass page (not while you type), and in other apps for keys with Ctrl, Alt or Shift, F-keys and the numpad.' : 'Keys play sounds only while the board is on screen.');
  });
  renderPresets();
  $('#presetSel').addEventListener('change', (e) => switchPreset(e.target.value));
  $('#presetMore').addEventListener('click', presetMenu);
  initSettings();
  applySettingsUI();
  await engine.applyDevices();
  render();
  window.addEventListener('keydown', onBindKey); // after the Dial Board listeners (hardware.js), which take their keys first
  await syncHotkeys();
  setStatus(state.sounds.length ? 'Ready. Click a sound to play it. Esc stops everything.' : 'Your board is empty. Add sounds or drop audio files here.');
  await warm();
  checkImport();
}
init();

/* =========================== plug-in shutdown ===========================
   Compass turns the plug-in off (or its window closes): stop every sound, release the mic and keys, save, close the audio contexts. */
sbHost.on('ingest', (list) => { ingest(Array.isArray(list) ? list : []).catch(() => {}); }); // sounds from the Content Drawer's Soundboard folder
sbHost.on('unmount', async () => {
  try { engine.stopAll(); } catch (e) {}
  try { if (micSource) micSource.disconnect(); } catch (e) {}
  if (micStream) micStream.getTracks().forEach((t) => t.stop());
  micStream = null; micSource = null;
  try { window.hardware?.stop?.(); } catch (e) {}
  try { await dris.pauseHotkeys(); } catch (e) {}
  try { await flushSave(); } catch (e) {}
  await Promise.all(outputs.map((o) => o.ctx.close().catch(() => {})));
  sbHost.unmounted();
});
