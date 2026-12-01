'use strict';
/* Dial Board tab: a desk-phone soundboard (12 keys, mixer, caller-ID screen). (The Drum Pad tab was cut, owner 2026-12-01.) */

window.hardware = (() => {
  const PAD_LABELS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'];
  const PAGE = 12, BANKS = ['A', 'B', 'C', 'D'];
  let built = false, bank = 0;
  const onDial = () => state.tab === 'dial';
  const el = {}; // cached DOM nodes
  let hwBtns = [], vuLevel = [0, 0];

  const s = () => state.settings;
  const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild; };

  /* ---------------- DOM build ---------------- */
  function build() {
    const root = $('#hw');
    root.innerHTML = `
    <div class="hw-wrap">
      <div class="phone" id="hwPanel">
        <svg class="cord" id="cord" viewBox="0 0 60 420" aria-hidden="true"></svg>
        <div class="handset"><i class="ear"></i><i class="grip"></i><i class="mouth"></i></div>
        <div class="redbar"></div>
        <div class="plate">COMPASS-TEL <small>2500-D · TOUCH-TONE</small></div>
        <div class="kbsw"><button class="kb" id="kbNum" title="Top-row number keys 1-0"><i class="led"></i>KEYS 1-0</button><button class="kb" id="kbPad" title="Numpad keys"><i class="led"></i>NUMPAD</button></div>
        <div class="ph-body">
          <div class="ph-left">
            <div class="lcd">
              <div class="lcd-l0"><span id="lcd0"></span><span class="bars"><i></i><i></i><i></i><i></i></span></div>
              <div class="lcd-l1" id="lcd1"></div>
              <div class="lcd-l2" id="lcd2"></div>
            </div>
            <div class="banks" id="banks"></div>
            <div class="vus"><div class="vu" id="vuHp"><b>HP</b><div></div></div><div class="vu" id="vuSt"><b>STREAM</b><div></div></div></div>
          </div>
          <div class="keys" id="keys"></div>
          <div class="ph-right">
            <div class="faders" id="faders"></div>
            <div class="switches" id="switches"></div>
            <button class="hangup" id="hwStop"><span class="in">HANG UP</span></button>
          </div>
        </div>
      </div>
    </div>`;
    // banks
    BANKS.forEach((b, i) => {
      const x = h(`<button class="bank" data-b="${i}">LINE ${i + 1}</button>`);
      x.addEventListener('click', () => { bank = i; renderKeys(); });
      $('#banks').appendChild(x);
    });
    // faders
    const faders = [['MASTER', 'master', 100], ['HP', 'monVol', 100], ['STREAM', 'strVol', 100], ['MIC', 'micVol', 150]];
    faders.forEach(([label, key, max]) => {
      const f = h(`<div class="fader"><input type="range" min="0" max="${max}" data-k="${key}"><b>${label}</b><i></i></div>`);
      const inp = f.querySelector('input');
      inp.addEventListener('input', () => {
        s()[key] = +inp.value; engine.applyVolumes(); save(); syncMixer();
        if (key === 'master') { $('#master').value = inp.value; $('#masterVal').textContent = inp.value + '%'; }
      });
      $('#faders').appendChild(f);
    });
    // switches
    [['HP', 'monOn'], ['STREAM', 'strOn'], ['MIC', 'micOn']].forEach(([label, key]) => {
      const b = h(`<button class="sw" data-k="${key}"><span class="led"></span>${label}</button>`);
      b.addEventListener('click', () => { s()[key] = !s()[key]; save(); engine.applyDevices(); syncMixer(); });
      $('#switches').appendChild(b);
    });
    $('#hwStop').addEventListener('click', () => engine.stopAll());

    window.addEventListener('keydown', (e) => { // Space = panic on this tab
      if (window.sbVisible && onDial() && e.code === 'Space' && !/INPUT|SELECT|BUTTON/.test(document.activeElement?.tagName) && !document.querySelector('dialog[open]')) { e.preventDefault(); engine.stopAll(); }
    });
    // number keys / numpad drive the dial keys, each source can be switched off
    const DIAL = {};
    for (let n = 1; n <= 9; n++) { DIAL['Digit' + n] = [n - 1, 'num']; DIAL['Numpad' + n] = [n - 1, 'pad']; }
    Object.assign(DIAL, { Digit0: [10, 'num'], Numpad0: [10, 'pad'], NumpadMultiply: [9, 'pad'], NumpadDecimal: [11, 'pad'] });
    window.addEventListener('keydown', (e) => {
      if (!window.sbVisible || !onDial() || e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
      if (document.querySelector('dialog[open]') || /INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName)) return;
      let m = DIAL[e.code];
      if (!m) return;
      if (m[1] === 'num' && e.shiftKey) { // shift+8 = *, shift+3 = #
        if (e.code === 'Digit8') m = [9, 'num']; else if (e.code === 'Digit3') m = [11, 'num']; else return;
      }
      if (!s()[m[1] === 'num' ? 'dialNum' : 'dialPad']) return;
      e.preventDefault();
      pressKey(m[0]);
    });
    [['kbNum', 'dialNum'], ['kbPad', 'dialPad']].forEach(([id, key]) => {
      $('#' + id).addEventListener('click', () => { s()[key] = !s()[key]; save(); syncMixer(); setStatus(`${key === 'dialNum' ? 'Number row' : 'Numpad'} keys ${s()[key] ? 'on' : 'off'}.`); });
    });
    let d = 'M30 0';
    for (let i = 0; i < 26; i++) { const y = 14 + i * 15; d += ' C 6 ' + (y - 2) + ', 6 ' + (y + 12) + ', 30 ' + (y + 8) + ' C 54 ' + (y + 4) + ', 54 ' + (y + 18) + ', 30 ' + (y + 15); }
    $('#cord').innerHTML = '<path d="' + d + '" fill="none" stroke="#a39b83" stroke-width="5" stroke-linecap="round"/><path d="' + d + '" fill="none" stroke="#d6cfb8" stroke-width="1.6" stroke-linecap="round" transform="translate(-1 -1)"/>';
    built = true;
  }

  function pressKey(i) {
    const b = hwBtns[i];
    if (!b) return;
    b.cap.classList.add('press');
    setTimeout(() => b.cap.classList.remove('press'), 130);
    if (b.snd) trigger(b.snd);
  }

  function renderKeys() {
    const keys = $('#keys');
    keys.innerHTML = '';
    hwBtns = [];
    document.querySelectorAll('#banks .bank').forEach((b) => b.classList.toggle('on', +b.dataset.b === bank));
    for (let n = 0; n < PAGE; n++) {
      const snd = state.sounds[bank * PAGE + n];
      const k = h(`<div class="key"><button class="cap ${snd ? '' : 'vacant'}"><span class="in"><span class="dot"></span><span class="num">${PAD_LABELS[n]}</span></span></button><div class="strip"></div></div>`);
      const cap = k.querySelector('.cap');
      k.querySelector('.strip').textContent = snd ? snd.name : '—';
      if (snd) {
        cap.style.setProperty('--c', snd.color || '#8b5cf6');
        cap.addEventListener('pointerdown', (e) => { if (e.button === 0) trigger(snd, { stop: e.shiftKey }); });
        k.addEventListener('contextmenu', (e) => showSoundMenu(e, snd));
      }
      keys.appendChild(k);
      hwBtns.push({ cap, snd });
    }
  }

  /* ---------------- mixer sync + animation loop ---------------- */
  function syncMixer() {
    if (!built) return;
    document.querySelectorAll('#faders input').forEach((i) => { i.value = s()[i.dataset.k]; i.nextElementSibling.nextElementSibling.textContent = i.value; });
    document.querySelectorAll('#switches .sw').forEach((b) => b.classList.toggle('on', !!s()[b.dataset.k]));
    $('#kbNum').classList.toggle('on', s().dialNum !== false);
    $('#kbPad').classList.toggle('on', s().dialPad !== false);
  }

  const meter = (an) => {
    const d = new Uint8Array(an.fftSize); an.getByteTimeDomainData(d);
    let pk = 0; for (let i = 0; i < d.length; i++) pk = Math.max(pk, Math.abs(d[i] - 128));
    return pk / 128;
  };
  function setVu(node, v) {
    const n = 12, lit = Math.round(Math.min(1, v * 1.4) * n);
    if (!node._segs) { node.innerHTML = '<i></i>'.repeat(n); node._segs = [...node.children]; }
    node._segs.forEach((sg, i) => { sg.className = i < lit ? (i > 9 ? 'r' : i > 7 ? 'y' : 'g') : ''; });
  }

  let loopOn = false;
  let stopped = false;
  function loop() {
    if (stopped || !onDial() || !window.sbVisible || window.sbPaused) { loopOn = false; return; } // hidden, off, or Compass minimized: no frames drawn
    // VU
    [[mon, 0, '#vuHp'], [str, 1, '#vuSt']].forEach(([o, i, sel]) => {
      const v = o.enabled ? meter(o.an) : 0;
      vuLevel[i] = Math.max(v, vuLevel[i] * 0.9);
      setVu($(sel + ' div'), vuLevel[i]);
    });
    // key LEDs + LCD
    let nowName = null;
    for (const v of voices.values()) if (!v.preview) { nowName = state.sounds.find((x) => x.id === v.soundId)?.name; break; }
    hwBtns.forEach((b) => b.cap.classList.toggle('lit', !!b.snd && engine.isPlaying(b.snd.id)));
    const call = [...voices.values()].find((v) => !v.preview);
    $('#hwPanel').classList.toggle('onair', !!call);
    const outs = [s().monOn ? 'HP' : null, s().strOn ? 'STREAM' : null, s().micOn ? 'MIC' : null].filter(Boolean).join('+') || 'NO OUTPUT';
    const mm = (n) => String(Math.floor(n)).padStart(2, '0');
    if (call) {
      const el = (performance.now() - call.t0) / 1000;
      $('#lcd0').textContent = 'CONNECTED   LINE ' + (bank + 1);
      $('#lcd1').textContent = (nowName || 'UNKNOWN').toUpperCase().slice(0, 18);
      $('#lcd2').textContent = mm(el / 60) + ':' + mm(el % 60) + '   ' + outs;
    } else {
      const d = new Date();
      $('#lcd0').textContent = (Math.floor(Date.now() / 700) % 2 ? '* ' : '  ') + 'READY   LINE ' + (bank + 1);
      $('#lcd1').textContent = 'UNKNOWN CALLER';
      $('#lcd2').textContent = mm(d.getHours()) + ':' + mm(d.getMinutes()) + '   ' + outs;
    }
    requestAnimationFrame(loop);
  }

  window.addEventListener('sb-resume', () => { if (!stopped && onDial() && window.sbVisible && !loopOn) { loopOn = true; requestAnimationFrame(loop); } }); // Compass is back: the Dial Board draws again
  function show(tab) {
    if (!built) build();
    if (tab === 'dial') {
      syncMixer(); renderKeys();
      if (!loopOn) { loopOn = true; requestAnimationFrame(loop); }
    }
  }

  return {
    show, syncMixer,
    stop() { stopped = true; },
    refresh() { if (built && onDial()) { renderKeys(); syncMixer(); } },
  };
})();
