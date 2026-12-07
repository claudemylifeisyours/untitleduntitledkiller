/* ============================================================
   KGB — unlocks.js — things a visitor EARNS rather than buys.
   The WS2 console (games.html) grants them; the KGB DVD player
   (music.html) reads them: a disc in js/dvd.js with "unlock": "<key>"
   only shows up in the rack once that key is held.

     window.kgbUnlocks.has("tdk")        → true once earned
     window.kgbUnlocks.grant("tdk")      → stores it (localStorage "kgbUnlocks"),
                                           fires "kgb:unlock" on document, returns
                                           true the FIRST time only
     window.kgbUnlocks.konami(onHit)     → a detector: feed it "up|down|left|right|a|b"
                                           (from any input: keys, pad, on-screen);
                                           calls onHit() when ↑↑↓↓←→←→BA lands

   Keys: "tdk" = The Dark Knight Demo (SXTEEN WAYS) — a digital token: it
   plays on the DVD player and nowhere else, never downloads.

   Plain script + CommonJS export (node tests): no build step on this site.
   ============================================================ */
(function (root) {
  "use strict";
  var KEY = "kgbUnlocks";
  var KONAMI = ["up", "up", "down", "down", "left", "right", "left", "right", "b", "a"];

  var make = function (storage) {
    var read = function () {
      try { var v = JSON.parse(storage.getItem(KEY) || "[]"); return Array.isArray(v) ? v : []; }
      catch (e) { return []; }
    };
    var write = function (list) { try { storage.setItem(KEY, JSON.stringify(list)); } catch (e) {} };
    var api = {
      KONAMI: KONAMI.slice(),
      list: function () { return read(); },
      has: function (key) { return read().indexOf(key) !== -1; },
      grant: function (key) {
        var list = read();
        if (list.indexOf(key) !== -1) return false;
        list.push(key); write(list);
        if (typeof document !== "undefined" && document.dispatchEvent) {
          try { document.dispatchEvent(new CustomEvent("kgb:unlock", { detail: { key: key } })); } catch (e) {}
        }
        return true;
      },
      revoke: function (key) { write(read().filter(function (k) { return k !== key; })); },
      /* the code: a rolling buffer of the last ten inputs; anything that is not one of the
         six words resets it, so button-mashing never lands it by accident */
      konami: function (onHit) {
        var buf = [];
        return function (input) {
          if (KONAMI.indexOf(input) === -1) { buf = []; return false; }
          buf.push(input);
          if (buf.length > KONAMI.length) buf.shift();
          var hit = buf.length === KONAMI.length && buf.every(function (v, i) { return v === KONAMI[i]; });
          if (hit) { buf = []; if (onHit) onHit(); }
          return hit;
        };
      }
    };
    return api;
  };

  var memory = function () { var m = {}; return { getItem: function (k) { return k in m ? m[k] : null; }, setItem: function (k, v) { m[k] = String(v); } }; };
  var storage = memory();
  try { if (typeof localStorage !== "undefined") { localStorage.getItem(KEY); storage = localStorage; } } catch (e) {}

  var api = make(storage);
  api.make = make;                                   // tests build one on a throwaway store
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.kgbUnlocks = api;
})(typeof window !== "undefined" ? window : null);
