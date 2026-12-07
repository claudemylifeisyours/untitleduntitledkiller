/* ============================================================
   KGB — ws2-audio.js (games.html only) — the tube's VOICE.
   Everything here is synthesised with Web Audio: no files to ship, no
   download, nothing to wait for. Two things:

     powerOn()   the startup — a relay clunk, the degauss BWOOONG, a static
                 fwoosh and the flyback whine sweeping up to pitch
     the buzz    once it is on, a real CRT never shuts up: 60 Hz mains hum,
                 a whisper of static, and the 15.734 kHz line whine

   A browser will not let a page make noise until the visitor does something,
   so the context is created/resumed inside the POWER click (a gesture) — the
   same click that turns the set on. The hum stops when the console is off,
   when the tab is hidden, when the set scrolls out of view, and when the
   visitor hits the speaker toggle (remembered in localStorage kgbWs2Sound).
   ============================================================ */
(function () {
  "use strict";

  var KEY = "kgbWs2Sound";
  var ctx = null, master = null, noiseBuf = null;
  var hum = null;                       // the running buzz: { gain, nodes[] } while on
  var wanted = false;                   // the console is on and wants to buzz
  var muted = false;
  try { muted = localStorage.getItem(KEY) === "off"; } catch (e) {}

  var VOL = {
    master: 0.9,
    // the buzz is meant to sit UNDER everything — you notice it when it stops, not while it runs
    // (user 2026-09-22: 'make the buzz quieter' — these are ~8 dB down from the first pass)
    mains: 0.019,       // the 60 Hz transformer hum
    mains2: 0.007,      // its second harmonic
    hiss: 0.0042,       // the noise floor
    whine: 0.0038,      // 15.734 kHz — the line whine. Low on purpose: it is a needle, not a tone.
    sfx: 0.85           // the game's own blips, well above the buzz (measured ~3-6x its peak)
  };

  var make = function () {
    if (ctx) return ctx;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try { ctx = new AC(); } catch (e) { return null; }
    master = ctx.createGain();
    master.gain.value = muted ? 0 : VOL.master;
    master.connect(ctx.destination);
    // one second of white noise, reused by every burst and by the hiss
    var n = Math.floor(ctx.sampleRate);
    noiseBuf = ctx.createBuffer(1, n, ctx.sampleRate);
    var d = noiseBuf.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    return ctx;
  };

  var noise = function (loop) {
    var s = ctx.createBufferSource();
    s.buffer = noiseBuf; s.loop = !!loop;
    return s;
  };
  var at = function () { return ctx.currentTime; };

  /* ---------- the constant buzz ---------- */
  var startHum = function () {
    if (!ctx || hum || muted) return;
    var t = at(), g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(1, t + 0.7);        // swells in behind the startup
    g.connect(master);

    var nodes = [];
    // 60 Hz mains hum through a lowpass — a transformer, not a bass note
    var mains = ctx.createOscillator(); mains.type = "sawtooth"; mains.frequency.value = 60;
    var mainsLp = ctx.createBiquadFilter(); mainsLp.type = "lowpass"; mainsLp.frequency.value = 220; mainsLp.Q.value = 6;
    var mainsG = ctx.createGain(); mainsG.gain.value = VOL.mains;
    mains.connect(mainsLp).connect(mainsG).connect(g); mains.start(t); nodes.push(mains);

    var h2 = ctx.createOscillator(); h2.type = "sine"; h2.frequency.value = 120;
    var h2g = ctx.createGain(); h2g.gain.value = VOL.mains2;
    h2.connect(h2g).connect(g); h2.start(t); nodes.push(h2);

    // the room tone: a thin band of noise, drifting
    var hiss = noise(true);
    var hissBp = ctx.createBiquadFilter(); hissBp.type = "bandpass"; hissBp.frequency.value = 1700; hissBp.Q.value = 0.6;
    var hissG = ctx.createGain(); hissG.gain.value = VOL.hiss;
    hiss.connect(hissBp).connect(hissG).connect(g); hiss.start(t); nodes.push(hiss);

    // 15.734 kHz: the line frequency every CRT sings at
    var whine = ctx.createOscillator(); whine.type = "sine"; whine.frequency.value = 15734;
    var whineG = ctx.createGain(); whineG.gain.value = VOL.whine;
    whine.connect(whineG).connect(g); whine.start(t); nodes.push(whine);

    // nothing analogue sits still: a slow wobble on the hum and on the whine's pitch
    var lfo = ctx.createOscillator(); lfo.type = "sine"; lfo.frequency.value = 0.27;
    var lfoG = ctx.createGain(); lfoG.gain.value = VOL.mains * 0.35;
    lfo.connect(lfoG).connect(mainsG.gain); lfo.start(t); nodes.push(lfo);

    var drift = ctx.createOscillator(); drift.type = "sine"; drift.frequency.value = 0.13;
    var driftG = ctx.createGain(); driftG.gain.value = 14;
    drift.connect(driftG).connect(whine.frequency); drift.start(t); nodes.push(drift);

    hum = { gain: g, nodes: nodes, whine: whine, whineG: whineG };
  };

  var stopHum = function (collapse) {
    if (!hum) return;
    var h = hum; hum = null;
    var t = at(), end = t + (collapse ? 0.5 : 0.12);
    h.gain.gain.cancelScheduledValues(t);
    h.gain.gain.setValueAtTime(Math.max(h.gain.gain.value, 0.0001), t);
    h.gain.gain.exponentialRampToValueAtTime(0.0001, end);
    if (collapse) {                                          // the whine slides away as the tube dies
      h.whine.frequency.cancelScheduledValues(t);
      h.whine.frequency.setValueAtTime(h.whine.frequency.value, t);
      h.whine.frequency.exponentialRampToValueAtTime(3200, end);
    }
    h.nodes.forEach(function (n) { try { n.stop(end + 0.05); } catch (e) {} });
    setTimeout(function () { try { h.gain.disconnect(); } catch (e) {} }, (end - t) * 1000 + 200);
  };

  /* ---------- one-shots ---------- */
  // the power relay: a dry mechanical knock
  var clunk = function (t, level) {
    var b = noise(), bp = ctx.createBiquadFilter(), g = ctx.createGain();
    bp.type = "bandpass"; bp.frequency.value = 140; bp.Q.value = 1.4;
    g.gain.setValueAtTime(level, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    b.connect(bp).connect(g).connect(master); b.start(t); b.stop(t + 0.12);
    var thump = ctx.createOscillator(), tg = ctx.createGain();
    thump.type = "sine"; thump.frequency.setValueAtTime(90, t); thump.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    tg.gain.setValueAtTime(level * 0.8, t); tg.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
    thump.connect(tg).connect(master); thump.start(t); thump.stop(t + 0.16);
  };

  var powerOnSound = function () {
    if (!ctx || muted) return;
    var t = at() + 0.01;
    clunk(t, 0.5);

    // the degauss: two detuned low sines sagging in pitch — the BWOOONG in the chest of every CRT
    [50, 54.5].forEach(function (f, i) {
      var o = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
      o.type = "triangle";
      o.frequency.setValueAtTime(f * 1.35, t + 0.04);
      o.frequency.exponentialRampToValueAtTime(f * 0.72, t + 0.95);
      lp.type = "lowpass"; lp.frequency.value = 320;
      g.gain.setValueAtTime(0.0001, t + 0.04);
      g.gain.exponentialRampToValueAtTime(0.32 - i * 0.1, t + 0.16);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.05);
      o.connect(lp).connect(g).connect(master); o.start(t + 0.04); o.stop(t + 1.1);
    });

    // static fwoosh: the screen filling with charge
    var fw = noise(), hp = ctx.createBiquadFilter(), fg = ctx.createGain();
    hp.type = "highpass";
    hp.frequency.setValueAtTime(400, t + 0.06); hp.frequency.exponentialRampToValueAtTime(5200, t + 0.75);
    fg.gain.setValueAtTime(0.0001, t + 0.06);
    fg.gain.exponentialRampToValueAtTime(0.09, t + 0.2);
    fg.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
    fw.connect(hp).connect(fg).connect(master); fw.start(t + 0.06); fw.stop(t + 0.95);

    // the flyback coming up to pitch, overshooting a touch before it settles
    var w = ctx.createOscillator(), wg = ctx.createGain();
    w.type = "sine";
    w.frequency.setValueAtTime(2400, t + 0.1);
    w.frequency.exponentialRampToValueAtTime(16600, t + 0.62);
    w.frequency.exponentialRampToValueAtTime(15734, t + 0.9);
    wg.gain.setValueAtTime(0.0001, t + 0.1);
    wg.gain.exponentialRampToValueAtTime(0.045, t + 0.5);
    wg.gain.exponentialRampToValueAtTime(0.0001, t + 1.15);
    w.connect(wg).connect(master); w.start(t + 0.1); w.stop(t + 1.2);
  };

  /* ---------- FLAPPY JESSE: the blips (js/games.js calls sfx()) ----------
     Square waves and noise, nothing sampled — the console's own 8-bit voice. */
  var tone = function (t, type, f0, f1, dur, level, dest) {
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(f1, 1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(level, t + Math.min(0.012, dur * 0.3));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(dest || master); o.start(t); o.stop(t + dur + 0.02);
    return o;
  };
  var puff = function (t, f, dur, level, q) {                // a short band of noise: wings, a smack
    var b = noise(), bp = ctx.createBiquadFilter(), g = ctx.createGain();
    bp.type = "bandpass"; bp.frequency.value = f; bp.Q.value = q || 1.1;
    g.gain.setValueAtTime(level, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    b.connect(bp).connect(g).connect(master); b.start(t); b.stop(t + dur + 0.02);
  };

  var SFX = {
    // a wing beat: a short chirp up with a puff of air under it
    flap: function (t) { tone(t, "square", 420, 760, 0.085, 0.1 * VOL.sfx); puff(t, 1400, 0.07, 0.05 * VOL.sfx, 0.8); },
    // a pipe cleared: the two-note coin
    point: function (t) { tone(t, "square", 880, 880, 0.055, 0.11 * VOL.sfx); tone(t + 0.055, "square", 1320, 1320, 0.09, 0.11 * VOL.sfx); },
    // the smack, then the fall
    hit: function (t) { puff(t, 260, 0.16, 0.34 * VOL.sfx, 0.7); tone(t, "square", 320, 90, 0.16, 0.16 * VOL.sfx); },
    die: function (t) { tone(t + 0.14, "triangle", 620, 70, 0.55, 0.13 * VOL.sfx); },
    // ten pipes: the discount code lands
    win: function (t) { [0, 0.09, 0.18, 0.3].forEach(function (d, i) { tone(t + d, "square", [660, 880, 1100, 1320][i], null, i === 3 ? 0.3 : 0.1, 0.1 * VOL.sfx); }); },
    // sixteen: THE DARK KNIGHT DEMO — a bigger stab with a low fifth under it
    unlock: function (t) {
      [0, 0.1, 0.2, 0.32, 0.46].forEach(function (d, i) { tone(t + d, "square", [523, 659, 784, 1047, 1319][i], null, i === 4 ? 0.65 : 0.12, 0.1 * VOL.sfx); });
      tone(t + 0.32, "triangle", 131, 131, 0.8, 0.09 * VOL.sfx);
    },
    // moving the cursor / starting a game on the browser screen
    blip: function (t) { tone(t, "square", 1180, 1180, 0.04, 0.085 * VOL.sfx); },
    back: function (t) { tone(t, "square", 700, 380, 0.09, 0.07 * VOL.sfx); }
  };

  var powerOffSound = function () {
    if (!ctx || muted) return;
    var t = at() + 0.01;
    clunk(t, 0.38);
    // the dot collapsing: a click of static pinched shut
    var b = noise(), bp = ctx.createBiquadFilter(), g = ctx.createGain();
    bp.type = "bandpass"; bp.Q.value = 3;
    bp.frequency.setValueAtTime(5200, t + 0.02); bp.frequency.exponentialRampToValueAtTime(700, t + 0.4);
    g.gain.setValueAtTime(0.085, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
    b.connect(bp).connect(g).connect(master); b.start(t + 0.02); b.stop(t + 0.45);
  };

  /* ---------- gates: a hidden tab or a set nobody is looking at is silent ---------- */
  var onScreen = true;
  var apply = function () {
    if (!ctx) return;
    var live = wanted && !muted && onScreen && !document.hidden;
    if (live) {
      if (ctx.state === "suspended") ctx.resume();
      startHum();
    } else stopHum(false);
  };
  document.addEventListener("visibilitychange", apply);

  window.kgbWs2Audio = {
    // called from the POWER click — the gesture that lets a page make noise at all
    powerOn: function () {
      if (!make()) return;
      if (ctx.state === "suspended") ctx.resume();
      wanted = true;
      powerOnSound();
      if (!muted && onScreen && !document.hidden) startHum();
    },
    powerOff: function () {
      wanted = false;
      if (!ctx) return;
      powerOffSound();
      stopHum(true);
    },
    watch: function (el) {                                   // hush while the set is off screen
      if (!el || !("IntersectionObserver" in window)) return;
      new IntersectionObserver(function (en) { onScreen = en[0].isIntersecting; apply(); }, { threshold: 0.05 }).observe(el);
    },
    // the game's blips: only while the set is on and audible (ctx exists = POWER was pressed)
    sfx: function (name) {
      if (!ctx || muted || !SFX[name]) return;
      if (ctx.state === "suspended") ctx.resume();
      SFX[name](at() + 0.005);
    },
    get muted() { return muted; },
    setMuted: function (m) {
      muted = !!m;
      try { localStorage.setItem(KEY, muted ? "off" : "on"); } catch (e) {}
      if (master) master.gain.value = muted ? 0 : VOL.master;
      apply();
      return muted;
    },
    get running() { return !!hum; },
    // for the drivers / the console: why is it quiet?
    info: function () { return { ctx: ctx ? ctx.state : "none", running: !!hum, wanted: wanted, muted: muted, onScreen: onScreen, hidden: document.hidden }; },
    // measure what actually reaches the speakers over `ms` — the only honest proof it makes a sound
    probe: function (ms) {
      if (!ctx) return Promise.resolve(null);
      var an = ctx.createAnalyser(); an.fftSize = 2048;
      master.connect(an);
      var buf = new Float32Array(an.fftSize), peak = 0, sum = 0, n = 0, t0 = Date.now();
      var bins = new Uint8Array(an.frequencyBinCount), loud = new Float64Array(an.frequencyBinCount);
      return new Promise(function (res) {
        var look = function () {
          an.getFloatTimeDomainData(buf);
          for (var i = 0; i < buf.length; i++) { var v = Math.abs(buf[i]); if (v > peak) peak = v; sum += v * v; n++; }
          an.getByteFrequencyData(bins);
          for (var b = 0; b < bins.length; b++) if (bins[b] > loud[b]) loud[b] = bins[b];
          if (Date.now() - t0 < (ms || 400)) setTimeout(look, 16);
          else {
            try { master.disconnect(an); } catch (e) {}
            var hz = ctx.sampleRate / an.fftSize, top = [];
            for (var k = 1; k < loud.length; k++) if (loud[k] > 90 && loud[k] >= loud[k - 1] && loud[k] >= loud[k + 1]) top.push({ hz: Math.round(k * hz), level: loud[k] });
            top.sort(function (a2, b2) { return b2.level - a2.level; });
            res({ peak: +peak.toFixed(4), rms: +Math.sqrt(sum / n).toFixed(5), peaks: top.slice(0, 5).map(function (t) { return t.hz; }) });
          }
        };
        look();
      });
    }
  };
})();
