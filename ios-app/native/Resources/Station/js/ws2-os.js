/* KGB — ws2-os.js — the apps on the WS2's tube (games.html).
   window.kgbWs2OS.open(id, box) mounts an app into the console's #ws2App panel; .close() unmounts it.
   Apps: firstflight (an iframe of games/first-flight.html) · movies (site movies + your uploads) · youtube.
   - Movies: js/movies.js lists mp4 files that ship with the site. "ADD MP4" stores a file in THIS browser
     (IndexedDB) — it is not shared with other visitors (that would need server storage).
   - YouTube: paste a link/ID to play; SEARCH works when the Netlify function youtube-search is configured
     (env YOUTUBE_API_KEY), otherwise search is off and the KGB feed + links still work. */
(function () {
  "use strict";
  var current = null;
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
  var ytId = function (s) {
    s = String(s || "").trim();
    var m = s.match(/(?:youtu\.be\/|v=|embed\/|shorts\/)([A-Za-z0-9_-]{11})/) || (/^[A-Za-z0-9_-]{11}$/.test(s) ? [0, s] : null);
    return m ? m[1] : null;
  };
  var head = function (title) { return '<div class="app-head"><b>' + title + '</b><button type="button" class="app-back" data-app-back>○ BACK</button></div>'; };

  /* ---- uploads live in IndexedDB ---- */
  var db = function () {
    return new Promise(function (res, rej) {
      var r = indexedDB.open("kgbWs2Movies", 1);
      r.onupgradeneeded = function () { r.result.createObjectStore("files", { keyPath: "id", autoIncrement: true }); };
      r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); };
    });
  };
  var tx = function (mode, fn) { return db().then(function (d) { return new Promise(function (res, rej) { var t = d.transaction("files", mode), out = fn(t.objectStore("files")); t.oncomplete = function () { res(out && out.result); }; t.onerror = function () { rej(t.error); }; }); }); };

  var apps = {
    firstflight: function (box) {
      box.innerHTML = '<iframe class="app-frame" src="games/first-flight.html" allow="fullscreen; gamepad; autoplay" title="First Flight"></iframe>';
      var fr = box.querySelector(".app-frame"); fr.addEventListener("load", function () { try { fr.contentWindow.focus(); } catch (e) {} });
      box.addEventListener("pointerdown", function (e) { try { fr.focus(); fr.contentWindow.focus(); } catch (er) {} });
      return function () { box.innerHTML = ""; };
    },

    movies: function (box) {
      var urls = [];
      box.innerHTML = head("MOVIES") +
        '<div class="app-body"><video class="app-video" controls playsinline hidden></video>' +
        '<div class="app-bar"><label class="app-btn">ADD MP4<input type="file" accept="video/mp4,video/*" hidden id="appFile"></label><span id="appMsg" class="app-msg"></span></div>' +
        '<ul class="app-list" id="appList"></ul></div>';
      var vid = box.querySelector("video"), list = box.querySelector("#appList"), msg = box.querySelector("#appMsg");
      var play = function (src, title) { vid.src = src; vid.hidden = false; vid.play().catch(function () {}); msg.textContent = title; };
      var paint = function (mine) {
        var site = (window.KGB_MOVIES || []).map(function (m) { return { t: m.title, src: m.src, tag: "KGB" }; });
        var all = site.concat(mine.map(function (f) { var u = URL.createObjectURL(f.blob); urls.push(u); return { t: f.name, src: u, tag: "YOURS", id: f.id }; }));
        list.innerHTML = all.length ? all.map(function (m, i) { return '<li data-i="' + i + '"><b>' + esc(m.t) + "</b><small>" + m.tag + (m.id ? ' · <a data-del="' + m.id + '">REMOVE</a>' : "") + "</small></li>"; }).join("")
          : '<li class="app-empty">No movies yet — ADD MP4, or list files in js/movies.js</li>';
        list._all = all;
      };
      var refresh = function () { return tx("readonly", function (s) { return s.getAll(); }).then(function (m) { urls.forEach(URL.revokeObjectURL); urls = []; paint(m || []); }).catch(function () { paint([]); msg.textContent = "UPLOADS NEED A BROWSER WITH STORAGE"; }); };
      list.addEventListener("click", function (e) {
        var del = e.target.closest("[data-del]");
        if (del) { tx("readwrite", function (s) { return s.delete(Number(del.getAttribute("data-del"))); }).then(refresh); return; }
        var li = e.target.closest("li[data-i]"); if (li) { var m = list._all[Number(li.getAttribute("data-i"))]; play(m.src, m.t); }
      });
      box.querySelector("#appFile").addEventListener("change", function (e) {
        var f = e.target.files[0]; if (!f) return;
        if (!/^video\//.test(f.type)) { msg.textContent = "THAT IS NOT A VIDEO FILE"; return; }
        tx("readwrite", function (s) { return s.add({ name: f.name.replace(/\.[^.]+$/, ""), blob: f }); }).then(function () { msg.textContent = "ADDED · SAVED IN THIS BROWSER"; return refresh(); }).catch(function () { msg.textContent = "COULD NOT SAVE (STORAGE FULL?)"; });
      });
      refresh();
      return function () { vid.pause(); urls.forEach(URL.revokeObjectURL); box.innerHTML = ""; };
    },

    dvd: function (box) {
      box.innerHTML = head("KGB DVD · MUSIC VIDEOS") +
        '<div class="app-body"><div class="app-player" id="dvdBox" hidden></div><span id="dvdMsg" class="app-msg"></span><ul class="app-list" id="dvdList"></ul></div>';
      var D = window.KGB_DVD || { latest: [], discs: [] }, rows = [], seen = {};
      var add = function (title, by, yt, file) { var k = yt || file; if (!k || seen[k]) return; seen[k] = 1; rows.push({ title: title, by: by, yt: yt, file: file }); };
      (D.latest || []).forEach(function (v) { add(v.title, "LATEST", ytId(v.youtube)); });
      (D.discs || []).forEach(function (d) {
        (d.tracks || []).forEach(function (t) {
          if (t.kind !== "video" && t.kind !== "bts") return;
          add(t.title, d.title, ytId(t.youtube), t.file ? "videos/" + (d.folder ? d.folder + "/" : "") + t.file : (t.src || null));
        });
      });
      var list = box.querySelector("#dvdList"), pb = box.querySelector("#dvdBox"), msg = box.querySelector("#dvdMsg");
      msg.textContent = rows.length ? rows.length + " VIDEOS" : "NO MUSIC VIDEOS YET";
      list.innerHTML = rows.length ? rows.map(function (r, i) {
        return '<li data-i="' + i + '">' + (r.yt ? '<img src="https://i.ytimg.com/vi/' + esc(r.yt) + '/mqdefault.jpg" alt="">' : "") + '<span><b>' + esc(r.title) + "</b><small>" + esc(r.by) + "</small></span></li>";
      }).join("") : '<li class="app-empty">Add videos to js/dvd.js (a disc track with kind "video", or latest[])</li>';
      list.addEventListener("click", function (e) {
        var li = e.target.closest("li[data-i]"); if (!li) return;
        var r = rows[Number(li.getAttribute("data-i"))]; pb.hidden = false;
        pb.innerHTML = r.yt ? '<iframe src="https://www.youtube-nocookie.com/embed/' + r.yt + '?autoplay=1&rel=0" allow="autoplay; fullscreen; encrypted-media" allowfullscreen title="' + esc(r.title) + '"></iframe>'
          : '<video src="' + esc(r.file) + '" controls autoplay playsinline style="width:100%;height:100%"></video>';
        msg.textContent = r.title;
      });
      return function () { box.innerHTML = ""; };
    },

    youtube: function (box) {
      box.innerHTML = head("YOUTUBE") +
        '<div class="app-body"><div class="app-player" id="ytBox" hidden></div>' +
        '<form class="app-bar" id="ytForm"><input id="ytQ" type="text" placeholder="SEARCH OR PASTE A LINK" autocomplete="off"><button class="app-btn" type="submit">GO</button></form>' +
        '<span id="ytMsg" class="app-msg"></span><ul class="app-list" id="ytList"></ul></div>';
      var q = box.querySelector("#ytQ"), list = box.querySelector("#ytList"), msg = box.querySelector("#ytMsg"), pb = box.querySelector("#ytBox");
      var play = function (id) { pb.hidden = false; pb.innerHTML = '<iframe src="https://www.youtube-nocookie.com/embed/' + id + '?autoplay=1&rel=0" allow="autoplay; fullscreen; encrypted-media" allowfullscreen title="YouTube"></iframe>'; };
      var paint = function (rows) {
        list.innerHTML = rows.length ? rows.map(function (r) { return '<li data-id="' + esc(r.id) + '"><img src="https://i.ytimg.com/vi/' + esc(r.id) + '/mqdefault.jpg" alt=""><span><b>' + esc(r.title) + "</b><small>" + esc(r.by || "") + "</small></span></li>"; }).join("") : '<li class="app-empty">Nothing found</li>';
      };
      var feed = ((window.KGB_DVD && window.KGB_DVD.latest) || []).map(function (v) { return { id: ytId(v.youtube), title: v.title, by: "KGB" }; }).filter(function (v) { return v.id; });
      paint(feed); msg.textContent = feed.length ? "KGB VIDEOS" : "PASTE A YOUTUBE LINK";
      list.addEventListener("click", function (e) { var li = e.target.closest("li[data-id]"); if (li) play(li.getAttribute("data-id")); });
      box.querySelector("#ytForm").addEventListener("submit", function (e) {
        e.preventDefault();
        var v = q.value.trim(); if (!v) return;
        var id = ytId(v); if (id) { play(id); return; }
        msg.textContent = "SEARCHING…";
        fetch("/.netlify/functions/youtube-search?q=" + encodeURIComponent(v)).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); }).then(function (r) {
          if (!r.ok) { msg.textContent = r.j && r.j.offline ? "SEARCH IS NOT SET UP YET — PASTE A LINK" : "SEARCH FAILED"; return; }
          msg.textContent = (r.j.items || []).length + " RESULTS"; paint(r.j.items || []);
        }).catch(function () { msg.textContent = "SEARCH IS NOT SET UP YET — PASTE A LINK"; });
      });
      q.addEventListener("keydown", function (e) { e.stopPropagation(); });
      return function () { box.innerHTML = ""; };
    }
  };

  window.kgbWs2OS = {
    has: function (id) { return !!apps[id]; },
    open: function (id, box) { this.close(); current = apps[id](box); },
    close: function () { if (current) { try { current(); } catch (e) {} current = null; } }
  };

  /* ---- fullscreen: the screen alone, locked to 4:3, with a CRT look over it ---- */
  var scr = document.getElementById("ws2Screen"), btn = document.getElementById("ws2Full");
  if (scr && btn) {
    var crt = document.createElement("div"); crt.className = "ws2-crt"; crt.setAttribute("aria-hidden", "true"); scr.appendChild(crt);
    var fit = function () {
      var on = document.fullscreenElement === scr;
      btn.querySelector("span").textContent = on ? "EXIT FULLSCREEN" : "FULLSCREEN";
      if (!on) { scr.style.removeProperty("--fs"); return; }
      scr.style.setProperty("--fs", String(Math.min(window.innerWidth, window.innerHeight * 4 / 3) / 600));
    };
    btn.addEventListener("click", function () {
      if (document.fullscreenElement) { document.exitFullscreen(); return; }
      if (scr.requestFullscreen) scr.requestFullscreen().catch(function () {});
    });
    document.addEventListener("fullscreenchange", function () { fit(); if (document.fullscreenElement === scr) scr.focus({ preventScroll: true }); });
    window.addEventListener("resize", fit);
  }
})();
