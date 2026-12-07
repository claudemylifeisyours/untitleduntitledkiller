/* ============================================================
   Compass Station — ws2.js — the console (from KGB's games.html, WAYS STATION 2).
   Compass Station changes: the labels say COMPASS STATION; a game or an app fills the
   whole phone screen with a BACK button (and SCORES for Flappy Jesse); the on-screen pad
   sits either side of the tube ([data-pad]); no DVD player page, no browser fullscreen.
   A PS2-shaped slab branded WS2 under a 4:3 tube. POWER turns it on
   (boot → the game browser), POWER again turns it off. Everything on it
   is driven by one input stream, whatever it comes from:

     keyboard       arrows · Enter / Space / X (✕) · Esc / Backspace (○) · A / B keys
     the pad        the on-screen controller under the console (every button is real)
     a controller   the Gamepad API, standard mapping: d-pad + left stick, ✕=0 ○=1 □=2 △=3,
                    SELECT=8 START=9 — polled while the console is on

   Inputs are the words "up down left right a b sq tri start select".
   Secrets: the Konami code (js/unlocks.js) on the menu or in a game, and
   a 16 in Flappy Jesse (js/games.js), grant "tdk" — THE DARK KNIGHT DEMO
   appears in the KGB DVD player's rack (music.html#play=tdk loads it).
   ============================================================ */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var root = $("ws2");
  if (!root || !window.kgbFlappy || !window.kgbUnlocks) return;

  var screen = $("ws2Screen"), off = $("ws2Off"), boot = $("ws2Boot"), menu = $("ws2Menu"), list = $("ws2List"),
      game = $("ws2Game"), appBox = $("ws2App"), toast = $("ws2Toast"), pad = $("ws2Pad"), status = $("ws2Status"),
      power = $("ws2Power"), reset = $("ws2Reset"), canvas = $("flappyCanvas");
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var flappy = window.kgbFlappy, unlocks = window.kgbUnlocks;
  var audio = window.kgbWs2Audio || { powerOn: function () {}, powerOff: function () {}, watch: function () {}, setMuted: function () {}, sfx: function () {}, muted: false };
  audio.watch(root);

  var GAMES = [{ id: "flappy", live: true }];                 // the rest of the list is COMING SOON (aria-disabled in the markup)
  var items = Array.prototype.slice.call(list.querySelectorAll(".ws2-item"));
  var st = { power: false, screen: "off", cursor: 0, timer: null, toastTimer: null, naming: false, pendingScore: 0 };

  var say = function (t) { status.textContent = t; };
  var bar = $("stBar"), scoresBtn = $("stScoresBtn"), scores = $("stScores");
  var show = function (name) {                                // exactly one panel on the tube
    st.screen = name;
    // a game or an app fills the phone screen (the tube is too small to play on a phone)
    var full = name === "game" || name === "app";
    root.classList.toggle("is-full", full);
    if (bar) bar.hidden = !full;
    if (scoresBtn) scoresBtn.hidden = name !== "game";
    if (scores && name !== "game") scores.hidden = true;
    off.hidden = name !== "off"; boot.hidden = name !== "boot"; menu.hidden = name !== "menu"; game.hidden = name !== "game"; appBox.hidden = name !== "app";
    root.setAttribute("data-screen", name);
  };
  var paintCursor = function () {
    items.forEach(function (li, i) { li.classList.toggle("is-cursor", i === st.cursor); li.setAttribute("aria-selected", i === st.cursor ? "true" : "false"); });
    var cur = items[st.cursor], bl = cur && cur.closest(".blade");
    Array.prototype.forEach.call(list.querySelectorAll(".blade"), function (b) { b.classList.toggle("is-active", b === bl); });
  };

  /* ---------- power ---------- */
  var turnOn = function () {
    st.power = true;
    audio.powerOn();                                          // the clunk, the degauss, the whine coming up to pitch
    root.setAttribute("data-power", "on");
    power.setAttribute("aria-pressed", "true");
    pad.hidden = false;
    show("boot");
    say("BOOTING…");
    clearTimeout(st.timer);
    st.timer = setTimeout(function () {
      if (!st.power) return;
      st.cursor = 0; paintCursor(); show("menu");
      say(unlocks.has("tdk") ? "COMPASS STATION READY · DARK KNIGHT DEMO UNLOCKED" : "COMPASS STATION READY · PICK A GAME");
      screen.focus({ preventScroll: true });
    }, reduced ? 300 : 2800);
    if (!polling) pollPads();
  };
  var turnOff = function () {
    st.power = false;
    audio.powerOff();
    boards.hide();
    clearTimeout(st.timer); clearTimeout(st.toastTimer);
    flappy.stop(); if (window.kgbWs2OS) window.kgbWs2OS.close();
    toast.hidden = true;
    pad.hidden = true;
    root.setAttribute("data-power", "off");
    power.setAttribute("aria-pressed", "false");
    show("off");
    say("PRESS POWER");
  };
  power.addEventListener("click", function () { if (st.power) turnOff(); else turnOn(); });
  reset.addEventListener("click", function () { if (!st.power) return; flappy.stop(); toast.hidden = true; turnOn(); });

  // the speaker toggle: the buzz is authentic, but nobody should have to reload to kill it
  var sound = $("ws2Sound");
  if (sound) {
    var paintSound = function () {
      var off = audio.muted;
      sound.setAttribute("aria-pressed", off ? "false" : "true");
      sound.setAttribute("aria-label", off ? "Turn console sound on" : "Turn console sound off");
      sound.classList.toggle("is-off", off);
      sound.querySelector("span").textContent = off ? "SOUND OFF" : "SOUND ON";
    };
    sound.addEventListener("click", function () { audio.setMuted(!audio.muted); paintSound(); });
    paintSound();
  }

  /* ---------- the game browser ---------- */
  var launch = function () {
    var li = items[st.cursor];
    if (!li || li.classList.contains("is-off")) { say("NOT ON THIS DISC YET"); return; }
    var id = li.getAttribute("data-game");
    if (id === "sound") { $("ws2Sound").click(); audio.sfx("blip"); return; }
    var os = window.kgbWs2OS;
    if (os && os.has(id)) { show("app"); os.open(id, appBox); say(li.querySelector("b").textContent + " · BACK TO LEAVE"); audio.sfx("blip"); return; }
    if (id === "flappy") { show("game"); flappy.start(); say("FLAPPY JESSE · TAP TO FLAP · BACK TO LEAVE"); audio.sfx("blip"); boards.show(); }
  };
  var back = function () { if (window.kgbWs2OS) window.kgbWs2OS.close(); flappy.stop(); boards.hide(); show("menu"); paintCursor(); say("COMPASS STATION READY · PICK A GAME"); audio.sfx("back"); };

  /* ---------- the unlock ---------- */
  var celebrate = function (reason, fresh) {
    toast.innerHTML =
      '<p class="ws2-toast-kicker">' + (fresh ? "⚡ UNLOCKED" : "ALREADY YOURS") + "</p>" +
      '<h3>THE DARK KNIGHT DEMO</h3>' +
      '<p>SXTEEN WAYS · 9 TRACKS · ' + (reason === "konami" ? "THE CODE" : "16 IN FLAPPY JESSE") + "</p>" +
      '<p class="ws2-toast-note">A digital token: it plays on the KGB DVD player at keepgettingbigger.com.</p>';
    toast.hidden = false;
    say(fresh ? "⚡ DARK KNIGHT DEMO UNLOCKED → KGB DVD PLAYER" : "DARK KNIGHT DEMO IS ALREADY IN YOUR DVD PLAYER");
    clearTimeout(st.toastTimer);
    st.toastTimer = setTimeout(function () { toast.hidden = true; }, 9000);
  };
  var konami = unlocks.konami(function () {
    if (!st.power) return;
    var fresh = unlocks.grant("tdk");
    celebrate("konami", fresh);
  });

  /* ---------- one input stream ---------- */
  var handle = function (input, viaPad) {
    if (!st.power || st.naming) return;                       // the name card owns the keyboard
    konami(input);
    if (st.screen === "menu") {
      var blade = items[st.cursor].closest(".blade"), mine = items.filter(function (li) { return li.closest(".blade") === blade; });
      var blades = Array.prototype.slice.call(list.querySelectorAll(".blade"));
      if (input === "up" || input === "down") {
        var k = mine.indexOf(items[st.cursor]) + (input === "up" ? -1 : 1);
        st.cursor = items.indexOf(mine[(k + mine.length) % mine.length]); paintCursor(); audio.sfx("blip");
      } else if (input === "left" || input === "right") {
        var b = blades[(blades.indexOf(blade) + (input === "left" ? -1 : 1) + blades.length) % blades.length];
        st.cursor = items.indexOf(b.querySelector(".ws2-item")); paintCursor(); audio.sfx("blip");
      }
      else if (input === "a" || input === "start") launch();
    } else if (st.screen === "app") {
      if (input === "select" || (input === "b" && viaPad)) back();                         // apps own the keyboard, mouse and pad; only SELECT / the BACK button leave
    } else if (st.screen === "game") {
      if (input === "a") flappy.flap();
      else if (input === "b" || input === "start") back();
    }
  };
  // the mouse: click a closed blade to open it, hover an entry to light it, click it to launch
  list.addEventListener("click", function (e) {
    if (!st.power || st.screen !== "menu") return;
    var li = e.target.closest(".ws2-item");
    if (li) { st.cursor = items.indexOf(li); paintCursor(); launch(); return; }
    var bl = e.target.closest(".blade"); if (!bl) return;
    var first = bl.querySelector(".ws2-item"); if (first && items.indexOf(first) !== st.cursor) { st.cursor = items.indexOf(first); paintCursor(); audio.sfx("blip"); }
  });
  list.addEventListener("pointermove", function (e) {
    if (!st.power || st.screen !== "menu") return;
    var li = e.target.closest(".ws2-item"); if (!li) return;
    var i = items.indexOf(li); if (i !== st.cursor && li.closest(".blade").classList.contains("is-active")) { st.cursor = i; paintCursor(); }
  });
  // the mouse in a game: click / tap the picture to flap
  if (canvas) canvas.addEventListener("pointerdown", function (e) { if (st.screen === "game" && !st.naming) { e.preventDefault(); flappy.flap(); } });

  // the pad (both halves, either side of the tube)
  document.addEventListener("pointerdown", function (e) {
    var b = e.target.closest && e.target.closest("[data-pad] [data-in]"); if (!b) return;
    e.preventDefault();
    b.classList.add("is-down"); setTimeout(function () { b.classList.remove("is-down"); }, 140);
    handle(b.getAttribute("data-in"), true);
  });

  // the keyboard (only while the console is on; never while typing in a field)
  var KEYS = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right", Enter: "a", " ": "a", x: "a", X: "a", Escape: "b", Backspace: "b", a: "a", A: "a", b: "b", B: "b" };
  document.addEventListener("keydown", function (e) {
    if (!st.power || e.repeat) return;
    if (st.screen === "app") return;                          // a windowed app (First Flight, Movies…) handles its own keys
    if (document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
    var input = KEYS[e.key]; if (!input) return;
    e.preventDefault();
    handle(input);
  });

  // a real controller: polled every frame while the console is on, edge-triggered
  var padState = {}, polling = false;
  var pollPads = function () {
    if (!st.power || !navigator.getGamepads) { polling = false; return; }
    polling = true;
    var pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (var i = 0; i < pads.length; i++) {
      var gp = pads[i]; if (!gp) continue;
      var prev = padState[gp.index] || {};
      var now = {};
      var press = function (name, down) { now[name] = !!down; if (down && !prev[name]) handle(name); };
      var btn = function (n) { return !!(gp.buttons[n] && gp.buttons[n].pressed); };
      press("a", btn(0)); press("b", btn(1)); press("sq", btn(2)); press("tri", btn(3));
      press("select", btn(8)); press("start", btn(9));
      press("up", btn(12) || gp.axes[1] < -0.5); press("down", btn(13) || gp.axes[1] > 0.5);
      press("left", btn(14) || gp.axes[0] < -0.5); press("right", btn(15) || gp.axes[0] > 0.5);
      padState[gp.index] = now;
    }
    requestAnimationFrame(pollPads);
  };
  window.addEventListener("gamepadconnected", function (e) {
    var name = (e.gamepad && e.gamepad.id ? e.gamepad.id : "controller").replace(/\(.*$/, "").trim();
    say("🎮 " + name.toUpperCase() + " CONNECTED" + (st.power ? "" : " · PRESS POWER"));
    if (st.power && !polling) pollPads();
  });
  window.addEventListener("gamepaddisconnected", function () { say(st.power ? "CONTROLLER UNPLUGGED" : "PRESS POWER"); });

  /* ---------- full screen: BACK, SCORES, and the apps' own ○ BACK ---------- */
  $("stBack").addEventListener("click", function () { if (st.power && (st.screen === "game" || st.screen === "app")) back(); });
  if (scoresBtn && scores) {
    scoresBtn.addEventListener("click", function () { scores.hidden = !scores.hidden; scoresBtn.textContent = scores.hidden ? "SCORES" : "CLOSE SCORES"; });
    scores.addEventListener("pointerdown", function (e) { e.stopPropagation(); scores.hidden = true; scoresBtn.textContent = "SCORES"; });
  }
  appBox.addEventListener("click", function (e) { if (e.target.closest("[data-app-back]")) back(); });

  /* ---------- the game on the tube ---------- */
  /* ---------- the leaderboards (js/scores.js) ----------
     TODAY on the left, ALL TIME on the right. Dark until a game starts, then they fade in; a run
     that lands on either board asks for a name once and posts it. Everything here is optional —
     without scores.js (or without the function behind it) the console plays exactly as before. */
  var boards = (function () {
    var api = window.kgbScores;
    var sides = [
      { key: "daily", box: $("ws2BoardDaily"), list: $("ws2ListDaily"), foot: $("ws2FootDaily") },
      { key: "lifetime", box: $("ws2BoardAll"), list: $("ws2ListAll"), foot: $("ws2FootAll") }
    ].filter(function (s) { return s.box && s.list && s.foot; });
    var form = $("ws2Name"), input = $("ws2NameInput"), sub = $("ws2NameSub"), head = $("ws2NameHead"), skip = $("ws2NameSkip");
    var live = false, last = null, pending = 0, busy = false;
    if (!api || !sides.length) {
      return { show: function () {}, hide: function () {}, post: function () {}, get naming() { return false; } };
    }

    var esc = function (t) { return String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); };
    var pad = function (n) { return (n < 10 ? "0" : "") + n; };

    var paint = function (res, mine) {
      last = res;
      sides.forEach(function (side) {
        var rows = (res.boards && res.boards[side.key]) || [];
        if (!rows.length) {
          side.list.innerHTML = '<li class="ws2-board-empty">NOBODY YET<br>GO FIRST</li>';
        } else {
          side.list.innerHTML = rows.map(function (r, i) {
            var you = mine && r.name === mine.name && r.score === mine.score;
            return '<li class="' + (you ? "is-you is-new" : "") + '"><b>' + pad(i + 1) + "</b><span>" + esc(r.name) + "</span><i>" + r.score + "</i></li>";
          }).join("");
        }
        var rank = res.rank && res.rank[side.key];
        side.foot.innerHTML = rank ? "YOU ARE <b>#" + rank + "</b>"
          : res.offline ? "THIS PHONE ONLY" : (side.key === "daily" ? "RESETS AT MIDNIGHT · NYC" : "ALL TIME");
      });
    };

    var refresh = function () {
      var token = ++pending;
      return api.load("flappy").then(function (res) {
        if (token === pending) paint(res, null);           // a posted score that landed later wins
        return res;
      });
    };

    var send = function (score, name) {
      if (busy) return;
      busy = true;
      api.submit("flappy", score, name).then(function (res) {
        busy = false;
        pending++;                                          // this result wins over any in-flight load
        paint(res, res.posted);
        var r = res.rank || {};
        if (r.daily || r.lifetime) audio.sfx("point");
      }, function () { busy = false; });
    };

    var closeForm = function () {
      if (!form) return;
      form.hidden = true;
      st.naming = false;
      screen.focus({ preventScroll: true });
    };

    var askName = function (score) {
      if (!form || !input) return;
      if (sub) sub.textContent = "SCORE " + score + " · PUT A NAME ON IT";
      if (head) head.textContent = "YOU MADE THE BOARD";
      form.hidden = false;
      st.naming = true;
      st.pendingScore = score;
      input.value = api.name || "";
      setTimeout(function () { input.focus(); input.select(); }, 30);
    };

    if (form) {
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        var name = api.setName(input.value);
        if (!name) { input.value = ""; input.placeholder = "A–Z, 0–9"; input.focus(); return; }
        var score = st.pendingScore || 0;
        closeForm();
        if (score >= 1) send(score, name);
      });
      form.addEventListener("keydown", function (e) { e.stopPropagation(); if (e.key === "Escape") { e.preventDefault(); closeForm(); } });
      if (skip) skip.addEventListener("click", closeForm);
    }

    return {
      get naming() { return !!st.naming; },
      show: function () {
        if (live) return;
        live = true;
        sides.forEach(function (s2) { s2.box.classList.add("is-live"); });
        refresh();
      },
      hide: function () {
        live = false;
        sides.forEach(function (s2) { s2.box.classList.remove("is-live"); });
        closeForm();
      },
      post: function (score) {
        if (!live || !(score >= 1)) return;
        if (api.name) send(score, api.name);
        else askName(score);
      }
    };
  })();

  flappy.mount(canvas, {
    onOver: function (score, best) { say("SCORE " + score + " · BEST " + best + " · ✕ AGAIN · ○ BACK"); boards.post(score); },
    onUnlock: function (reason) { celebrate(reason, true); }
  });

  show("off");
  paintCursor();
  if (unlocks.has("tdk")) say("PRESS POWER · DARK KNIGHT DEMO UNLOCKED");
})();
