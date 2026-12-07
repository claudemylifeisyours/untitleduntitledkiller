/* ============================================================
   KGB — games.js (games.html only) — FLAPPY JESSE, the engine.
   A plain-canvas flappy in the site palette, mounted on the WS2's tube
   by js/ws2.js (which starts it, feeds it the pad / keyboard / controller,
   and stops it at power-off).

     window.kgbFlappy.mount(canvas, hooks)  hooks: onOver(score, best), onUnlock(reason)
     window.kgbFlappy.start() / stop() / flap()

   THE SCREEN: the game lives in a virtual space VH (580) units tall and as
   wide as the tube's aspect makes it, so it fills whatever screen it is on
   (the 4:3 tube, a phone) at any pixel density (canvas backing store =
   CSS size × devicePixelRatio, capped at 2) — nothing is stretched.
   TIME: physics run on a fixed 1/120s step fed by real elapsed time
   (clamped, so a stalled tab does not launch the bird into orbit), so the
   game plays the same at 30, 60 or 144 Hz. Units are per SECOND.

   Prizes: WIN_SCORE (10) pipes reveals a discount code from js/discounts.js —
   one code per game per browser session. UNLOCK_SCORE (16) grants the
   "tdk" unlock (js/unlocks.js): THE DARK KNIGHT DEMO on the KGB DVD player.

   ✏️ EDIT: the bird sprite is images/flappy-bird.png — a placeholder
   drawing. Drop any square transparent PNG over it.
   ============================================================ */
(function () {
  "use strict";

  var PRIZES = window.KGB_GAME_PRIZES || {};
  var codeFor = function (game) { return PRIZES[game] || ""; };
  var WIN_SCORE = 10, UNLOCK_SCORE = 16;

  var wonKey = function (game) { return "kgbPrize_" + game; };
  var hasWon = function (game) {
    try { return sessionStorage.getItem(wonKey(game)) === "1"; } catch (e) { return false; }
  };
  var markWon = function (game) {
    try { sessionStorage.setItem(wonKey(game), "1"); } catch (e) {}
  };

  var copyText = function (text, btn) {
    var done = function () {
      var old = btn.textContent;
      btn.textContent = "Copied ✓";
      setTimeout(function () { btn.textContent = old; }, 1800);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { fallback(); });
    } else { fallback(); }
    function fallback() {
      var ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); done(); } catch (e) {}
      document.body.removeChild(ta);
    }
  };

  // the reveal panel
  var showPrize = function (game, el) {
    var code = codeFor(game);
    var d = window.kgbDiscounts && window.kgbDiscounts.find(code);
    el.innerHTML =
      '<p class="prize-label">YOU WON' + (d ? " " + window.kgbDiscounts.label(d).toUpperCase() : "") + "</p>" +
      '<p class="prize-code">' + code + "</p>" +
      '<button type="button" class="btn btn-solid btn-sm prize-copy">Copy code</button>' +
      '<p class="cart-note">Paste it in the discount box at <a href="checkout.html">checkout</a>.</p>';
    el.hidden = false;
    el.querySelector(".prize-copy").addEventListener("click", function () {
      copyText(code, this);
    });
    markWon(game);
  };

  /* ============ FLAPPY JESSE ============ */
  var canvas, ctx, hooks = {}, flappyMsg, flappyPrize;
  var VH = 580, GROUND_H = 46;                 // the virtual space: always 580 tall …
  var VW = 773, scale = 1;                     // … and as wide as the screen's aspect makes it (4:3 → 773)

  var birdImg = new Image();
  var birdReady = false;
  birdImg.onload = function () { birdReady = true; };
  birdImg.src = "images/flappy-bird.png";

  var state = "idle";   // idle | playing | over
  var active = false;   // mounted on the tube and being shown (the loop only runs then)
  var bird, pipes, score, travelled, best = 0;
  try { best = parseInt(localStorage.getItem("kgbFlappyBest") || "0", 10); } catch (e) {}

  // physics — per SECOND, the same on a 60 Hz laptop and a 200 Hz monitor. Tuned for the wide
  // 4:3 tube (the old per-frame numbers were for a 380-wide portrait canvas and felt slow here):
  // a hop is ~55 units high and takes ~0.66 s, a pipe crosses the glass in ~5 s.
  var GRAVITY = 1000;       // units/s²
  var FLAP_V = -330;        // units/s
  var PIPE_SPEED = 150;     // units/s at score 0 — see speedNow(): it creeps up to 1.3× by 20
  var PIPE_GAP = 200;
  var PIPE_W = 62;
  var SPAWN_EVERY = 270;    // units of travel between pipe pairs (~1.8 s at the start)
  var STEP = 1 / 120;       // the fixed physics step
  var MAX_DT = 0.25;        // a stalled tab never fast-forwards more than this at once (a slow machine at 4 fps still runs in real time)
  var speedNow = function () { return PIPE_SPEED * (1 + Math.min(score, 20) * 0.015); };

  // the console's voice (js/ws2-audio.js). Optional: the engine runs silent without it.
  var sfx = function (name) { var a = window.kgbWs2Audio; if (a && a.sfx) a.sfx(name); };

  var resetGame = function () {
    bird = { x: Math.round(VW * 0.22), y: VH / 2 - 40, vy: 0, size: 44 };
    pipes = [];
    score = 0;
    travelled = SPAWN_EVERY;                   // first pair spawns right away
  };

  // the canvas backing store follows the element's CSS size (× dpr ≤ 2); the virtual width follows the aspect
  var fit = function () {
    if (!canvas) return;
    var cw = canvas.clientWidth || 4, ch = canvas.clientHeight || 3;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = Math.max(1, Math.round(cw * dpr)), h = Math.max(1, Math.round(ch * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    scale = h / VH;
    var vw = w / scale;
    if (bird && Math.abs(vw - VW) > 1) bird.x = Math.round(vw * 0.22);
    VW = vw;
  };

  var flap = function () {
    if (!active) return;
    if (state === "playing") {
      bird.vy = FLAP_V;
      sfx("flap");
    } else if (state === "idle" || state === "over") {
      resetGame();
      state = "playing";
      bird.vy = FLAP_V;
      sfx("flap");
      if (flappyMsg) flappyMsg.textContent = "";
    }
  };

  var gameOver = function () {
    state = "over";
    sfx("hit"); sfx("die");
    if (score > best) {
      best = score;
      try { localStorage.setItem("kgbFlappyBest", String(best)); } catch (e) {}
    }
    if (flappyMsg) {
      flappyMsg.textContent = hasWon("flappy")
        ? "Score: " + score + " · Best: " + best
        : "Score: " + score + " — hit " + WIN_SCORE + " to win. Flap to retry.";
    }
    if (hooks.onOver) hooks.onOver(score, best);
  };

  var step = function (h) {                    // one fixed physics step of h seconds
    bird.vy += GRAVITY * h;
    bird.y += bird.vy * h;

    var v = speedNow();
    travelled += v * h;
    if (travelled >= SPAWN_EVERY) {
      travelled -= SPAWN_EVERY;
      var topH = 44 + Math.random() * (VH - GROUND_H - PIPE_GAP - 100);
      pipes.push({ x: VW + 10, top: topH, gap: PIPE_GAP, w: PIPE_W, passed: false });
    }

    for (var i = pipes.length - 1; i >= 0; i--) {
      var p = pipes[i];
      p.x -= v * h;
      if (p.x + p.w < 0) { pipes.splice(i, 1); continue; }

      if (!p.passed && p.x + p.w < bird.x) {
        p.passed = true;
        score++;
        sfx("point");
        if (score >= WIN_SCORE && !hasWon("flappy") && flappyPrize) {
          if (flappyMsg) flappyMsg.textContent = "WINNER!";
          showPrize("flappy", flappyPrize);
          sfx("win");
        }
        // the secret: a 16 earns THE DARK KNIGHT DEMO (once — grant() says whether it was new)
        if (score >= UNLOCK_SCORE && window.kgbUnlocks && window.kgbUnlocks.grant("tdk")) {
          sfx("unlock");
          if (hooks.onUnlock) hooks.onUnlock("score");
        }
      }

      var bx = bird.x - bird.size / 2 + 4, by = bird.y - bird.size / 2 + 4,
          bs = bird.size - 8;
      if (bx + bs > p.x && bx < p.x + p.w &&
          (by < p.top || by + bs > p.top + p.gap)) {
        gameOver();
        return;
      }
    }

    if (bird.y + bird.size / 2 > VH - GROUND_H || bird.y - bird.size / 2 < 0) {
      gameOver();
    }
  };

  var draw = function () {
    ctx.setTransform(scale, 0, 0, scale, 0, 0);   // draw in virtual units; the transform fits them to the pixels
    ctx.fillStyle = "#f1ece1";
    ctx.fillRect(0, 0, VW, VH);

    pipes.forEach(function (p) {
      ctx.fillStyle = "#16130f";
      ctx.fillRect(p.x, 0, p.w, p.top);
      ctx.fillRect(p.x, p.top + p.gap, p.w, VH - GROUND_H - p.top - p.gap);
      ctx.fillStyle = "#d21f2b";
      ctx.fillRect(p.x - 4, p.top - 14, p.w + 8, 14);
      ctx.fillRect(p.x - 4, p.top + p.gap, p.w + 8, 14);
    });

    ctx.fillStyle = "#16130f";
    ctx.fillRect(0, VH - GROUND_H, VW, GROUND_H);
    ctx.fillStyle = "#d21f2b";
    ctx.fillRect(0, VH - GROUND_H, VW, 6);

    ctx.save();
    ctx.translate(bird.x, bird.y);
    ctx.rotate(Math.max(-0.5, Math.min(0.7, bird.vy * 0.001)));
    if (birdReady) {
      ctx.drawImage(birdImg, -bird.size / 2, -bird.size / 2, bird.size, bird.size);
    } else {
      ctx.fillStyle = "#d21f2b";
      ctx.fillRect(-bird.size / 2, -bird.size / 2, bird.size, bird.size);
      ctx.strokeStyle = "#16130f";
      ctx.lineWidth = 3;
      ctx.strokeRect(-bird.size / 2, -bird.size / 2, bird.size, bird.size);
    }
    ctx.restore();

    ctx.fillStyle = "#16130f";
    ctx.font = "bold 28px 'Courier New', monospace";
    ctx.textAlign = "center";
    if (state === "playing") ctx.fillText(String(score), VW / 2, 46);

    if (state === "idle") {
      ctx.font = "bold 26px 'Courier New', monospace";
      ctx.fillText("FLAPPY JESSE", VW / 2, VH / 2 - 40);
      ctx.font = "15px Verdana, sans-serif";
      ctx.fillText("tap anywhere to start", VW / 2, VH / 2 - 8);
      ctx.fillText("BACK (top right) to leave", VW / 2, VH / 2 + 18);
    } else if (state === "over") {
      ctx.fillStyle = "rgba(22,19,15,0.72)";
      ctx.fillRect(0, 0, VW, VH);
      ctx.fillStyle = "#fffdf5";
      ctx.font = "bold 28px 'Courier New', monospace";
      ctx.fillText("GAME OVER", VW / 2, VH / 2 - 34);
      ctx.font = "bold 18px 'Courier New', monospace";
      ctx.fillText("SCORE " + score + "  ·  BEST " + best, VW / 2, VH / 2);
      ctx.font = "15px Verdana, sans-serif";
      ctx.fillText("tap to go again", VW / 2, VH / 2 + 30);
    }
  };

  var raf = 0, last = 0, acc = 0;
  var loop = function (now) {
    raf = 0;
    if (!active) return;
    if (!last) last = now;
    var dt = Math.min(MAX_DT, (now - last) / 1000);
    last = now;
    if (state === "playing") {
      acc += dt;
      while (acc >= STEP && state === "playing") { step(STEP); acc -= STEP; }
    } else acc = 0;
    draw();
    raf = requestAnimationFrame(loop);
  };

  window.kgbFlappy = {
    mount: function (el, h) {
      canvas = el; ctx = el.getContext("2d"); hooks = h || {};
      flappyMsg = document.getElementById("flappyMsg");
      flappyPrize = document.getElementById("flappyPrize");
      fit(); resetGame();
      el.addEventListener("pointerdown", function (e) { e.preventDefault(); flap(); });
      if ("ResizeObserver" in window) new ResizeObserver(function () { fit(); if (active) draw(); }).observe(el);
      else window.addEventListener("resize", fit);
      if (hasWon("flappy") && flappyPrize) {
        showPrize("flappy", flappyPrize);
        if (flappyMsg) flappyMsg.textContent = "Already won this session — flap for fun.";
      }
    },
    start: function () { if (!canvas) return; active = true; state = "idle"; last = 0; acc = 0; fit(); resetGame(); if (!raf) raf = requestAnimationFrame(loop); },
    stop: function () { active = false; state = "idle"; if (raf) { cancelAnimationFrame(raf); raf = 0; } if (flappyMsg) flappyMsg.textContent = ""; },
    flap: flap,
    get state() { return state; },
    get score() { return score; },
    get best() { return best; },
    get size() { return { w: VW, h: VH, px: canvas ? [canvas.width, canvas.height] : null }; },
    snapshot: function () {                     // for the drivers: where things are, in world units
      return { state: state, score: score, speed: speedNow(), bird: bird ? { x: bird.x, y: bird.y, vy: bird.vy } : null, pipes: (pipes || []).map(function (p) { return { x: p.x, top: p.top }; }) };
    },
    WIN_SCORE: WIN_SCORE, UNLOCK_SCORE: UNLOCK_SCORE, STEP: STEP
  };
})();
