/* ============================================================
   Compass Station — scores.js — the leaderboards (from KGB) (client side).

   Talks to /.netlify/functions/scores (the service account owns the writes;
   the browser never touches Firestore here). Everything degrades: with no
   function — the local python preview, a drag deploy before the env vars are
   set — the boards fall back to what THIS browser has done, clearly labelled,
   so the page is never broken by a missing backend.

     kgbScores.load(game)            → { boards:{daily,lifetime}, offline, day }
     kgbScores.submit(game, score)   → the same + { rank, posted }
     kgbScores.name / setName(n)     → the arcade handle, remembered locally
   ============================================================ */
(function () {
  "use strict";

  // absolute: Compass Station loads from file:// in the app. If the site refuses the request (CORS), the boards fall
  // back to this phone's own runs, as below.
  var API = "https://keepgettingbigger.com/.netlify/functions/scores";
  var NAME_KEY = "kgbArcadeName";
  var LOCAL_KEY = "kgbScoresLocal";           // this browser's own runs, the offline board
  var TOP_N = 10;

  var read = function (key, fallback) {
    try { var raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback; } catch (e) { return fallback; }
  };
  var write = function (key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
  };

  // the day rolls over in Harlem — the same clock the function uses
  var today = function () {
    try {
      return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    } catch (e) { return new Date().toISOString().slice(0, 10); }
  };

  var clean = function (raw) {
    var name = String(raw == null ? "" : raw).toUpperCase().replace(/\s+/g, " ").trim().slice(0, 12);
    return /^[A-Z0-9][A-Z0-9 .'-]{0,11}$/.test(name) ? name : "";
  };

  /* ---------- this browser's own board ---------- */
  var localAll = function () { var all = read(LOCAL_KEY, {}); return all && typeof all === "object" ? all : {}; };
  var localRows = function (game) {
    var rows = localAll()[game];
    return Array.isArray(rows) ? rows.filter(function (r) { return r && r.name && isFinite(r.score); }) : [];
  };
  var localAdd = function (game, entry) {
    var all = localAll(), rows = localRows(game);
    rows.push(entry);
    rows.sort(function (a, b) { return b.score - a.score; });
    all[game] = rows.slice(0, 60);
    write(LOCAL_KEY, all);
  };
  var localBoards = function (game) {
    var rows = localRows(game), day = today();
    var best = {};                                  // one row per name, as the server does
    var pick = function (list) {
      var seen = {};
      return list.filter(function (r) { if (seen[r.name]) return false; seen[r.name] = 1; return true; }).slice(0, TOP_N);
    };
    void best;
    return {
      daily: pick(rows.filter(function (r) { return String(r.at || "").slice(0, 10) === day || r.day === day; })),
      lifetime: pick(rows.slice())
    };
  };

  /* ---------- the function ---------- */
  var call = function (opts) {
    var url = API + (opts.query || "");
    return fetch(url, opts.init).then(function (res) {
      return res.text().then(function (text) {
        var data = null;
        try { data = JSON.parse(text); } catch (e) {}
        if (!data) throw new Error("no-function");            // a 404 page / the python preview
        if (!res.ok) { var err = new Error(data.error || "scores failed"); err.data = data; err.status = res.status; throw err; }
        return data;
      });
    });
  };

  var offlineResult = function (game, extra) {
    var out = { ok: false, offline: true, game: game, day: today(), boards: localBoards(game) };
    return Object.assign(out, extra || {});
  };

  var api = {
    get name() { var n = read(NAME_KEY, ""); return typeof n === "string" ? clean(n) : ""; },
    setName: function (raw) {
      var name = clean(raw);
      if (name) write(NAME_KEY, name);
      return name;
    },
    clean: clean,
    today: today,

    load: function (game) {
      game = game || "flappy";
      return call({ query: "?game=" + encodeURIComponent(game) })
        .then(function (data) { return { ok: true, offline: false, game: game, day: data.day, boards: data.boards }; })
        .catch(function () { return offlineResult(game); });
    },

    // always kept locally first, so the player's own run shows up even if the post fails
    submit: function (game, score, name) {
      game = game || "flappy";
      score = Math.floor(Number(score));
      var who = clean(name || api.name);
      if (!who || !(score >= 1)) return Promise.resolve(offlineResult(game, { rank: null }));
      var entry = { name: who, score: score, at: new Date().toISOString() };
      localAdd(game, entry);
      return call({
        query: "",
        init: { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ game: game, name: who, score: score }) }
      }).then(function (data) {
        return { ok: true, offline: false, game: game, day: data.day, boards: data.boards, rank: data.rank, posted: data.posted };
      }).catch(function (e) {
        var boards = localBoards(game);
        var rank = {};
        ["daily", "lifetime"].forEach(function (k) {
          var at = boards[k].findIndex(function (r) { return r.name === who && r.score === score; });
          rank[k] = at < 0 ? null : at + 1;
        });
        return offlineResult(game, { rank: rank, posted: entry, error: e && e.data ? e.data.error : null });
      });
    }
  };

  window.kgbScores = api;
})();
