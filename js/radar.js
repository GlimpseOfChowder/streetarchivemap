/* Street Archive — 🧭 Nearby radar (Dec 30, 2026)
   Loaded only when someone taps the 🧭 button (script.js → loadRadar). Reads the places, meets and crews the app
   already has through window.SA_APP — no database calls, no extra data. Phone compass turns the radar and arrows;
   without a compass it stays north-up. */
(function () {
  "use strict";
  var A = window.SA_APP; if (!A) return;
  var esc = A.esc;
  var RANGES = [1, 5, 10, 25], range = 5, filter = "all", heading = null, pos = null, watch = null, items = [], raf = 0, needPerm = false;
  var KIND_COL = { meet: "#ffd400", lowered: "#5dcaa5", ev: "#7f9cff", place: "#9aa3b5", crew: "#ff6b6b" };

  var css = document.createElement("style");
  css.textContent =
    "#radar{position:fixed;inset:0;z-index:2600;background:rgba(5,7,11,.55);display:flex;justify-content:flex-end}" +
    "#radar[hidden]{display:none}" +
    "#radar .rd-card{width:min(420px,100%);height:100%;background:#0d1016;border-left:1px solid var(--line);display:flex;flex-direction:column;color:var(--text)}" +
    "#radar .rd-top{display:flex;align-items:center;gap:10px;padding:14px 16px 8px}" +
    "#radar .rd-top b{font-size:17px;flex:1}" +
    "#radar .rd-x{width:36px;height:36px;border-radius:50%;border:1px solid var(--line);background:none;color:var(--text);font-size:20px;cursor:pointer}" +
    "#radar .rd-3d{border:1px solid rgba(255,212,0,.5);background:rgba(255,212,0,.1);color:#ffd400;border-radius:99px;padding:7px 12px;font:inherit;font-size:13px;font-weight:700;cursor:pointer}" +
    "#radar .rd-sub{padding:0 16px;font-size:12px;color:var(--muted)}" +
    "#radar .rd-sub button{background:none;border:0;color:var(--acc);font:inherit;font-weight:700;cursor:pointer;padding:0}" +
    "#radar .rd-dial{position:relative;width:240px;height:240px;margin:8px auto 4px}" +
    "#radar .rd-dial svg{width:100%;height:100%;overflow:visible}" +
    "#radar .rd-rot{transition:transform .25s linear;transform-origin:120px 120px}" +
    "#radar .rd-blip{cursor:pointer}" +
    "#radar .rd-chips{display:flex;gap:6px;flex-wrap:wrap;padding:6px 16px}" +
    "#radar .rd-chips button{border:1px solid var(--line);background:rgba(255,255,255,.03);color:var(--text);border-radius:99px;padding:5px 11px;font:inherit;font-size:12.5px;font-weight:600;cursor:pointer}" +
    "#radar .rd-chips button.on{border-color:var(--acc);background:rgba(255,212,0,.12);color:var(--acc)}" +
    "#radar .rd-list{flex:1;overflow:auto;padding:4px 10px 18px}" +
    "#radar .rd-row{display:flex;align-items:center;gap:10px;width:100%;padding:10px 8px;border:0;border-top:1px solid var(--line);background:none;color:var(--text);font:inherit;text-align:left;cursor:pointer}" +
    "#radar .rd-row:hover{background:rgba(255,255,255,.03)}" +
    "#radar .rd-dot{width:10px;height:10px;border-radius:50%;flex:none}" +
    "#radar .rd-mid{flex:1;min-width:0;display:flex;flex-direction:column}" +
    "#radar .rd-mid b{font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
    "#radar .rd-mid small{font-size:12px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
    "#radar .rd-arr{width:26px;height:26px;display:grid;place-items:center;flex:none;transition:transform .25s linear;font-size:18px;color:var(--acc)}" +
    "#radar .rd-km{width:58px;text-align:right;font-size:13px;font-weight:700;flex:none}" +
    "#radar .rd-empty{padding:24px 16px;text-align:center;color:var(--muted);font-size:13px}" +
    "@media (max-width:720px){#radar .rd-card{border-left:0}}";
  document.head.appendChild(css);

  var el = document.createElement("div"); el.id = "radar"; el.hidden = true; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-label", "Nearby");
  el.innerHTML = "<div class='rd-card'><div class='rd-top'><b>🧭 Nearby</b><button type='button' class='rd-3d' data-rd-3d>🏙️ 3D view</button><button type='button' class='rd-x' data-rd-x aria-label='Close'>×</button></div>" +
    "<div class='rd-sub' id='rd-sub'>Finding you…</div><div class='rd-dial' id='rd-dial'></div>" +
    "<div class='rd-chips' id='rd-range'></div><div class='rd-chips' id='rd-filter'></div><div class='rd-list' id='rd-list'></div></div>";
  document.body.appendChild(el);

  function q(s) { return el.querySelector(s); }
  function bearing(a, b) {
    var r = Math.PI / 180, y = Math.sin((b[1] - a[1]) * r) * Math.cos(b[0] * r),
      x = Math.cos(a[0] * r) * Math.sin(b[0] * r) - Math.sin(a[0] * r) * Math.cos(b[0] * r) * Math.cos((b[1] - a[1]) * r);
    return (Math.atan2(y, x) / r + 360) % 360;
  }
  function kmTxt(d) { return d < 1 ? Math.round(d * 1000 / 10) * 10 + " m" : (d < 10 ? d.toFixed(1) : Math.round(d)) + " km"; }

  function collect() {
    var out = [], d = A.data();
    d.meets.forEach(function (e) {
      out.push({ kind: "meet", id: e.id, name: e.title, sub: "🏁 " + A.when(e) + (e.place ? " · " + e.place : ""), at: e.coords });
    });
    d.places.forEach(function (p) {
      // 🛞 Lowered filter: only malls, food spots, coffee shops and gas stations (Dec 31 — Marc)
      var LOW_CATS = { mall: 1, food: 1, cafe: 1, gas: 1 };
      var f = A.featsOf(p), lo = f.indexOf("lowered") > -1 && !!LOW_CATS[p.category], ev = f.indexOf("ev") > -1;
      var spots = A.placeSpots(p), best = spots[0], bd = Infinity;
      spots.forEach(function (s) { var k = A.km(pos, s); if (k < bd) { bd = k; best = s; } });
      var tags = (lo ? "🛞 Lowered-friendly · " : "") + (ev ? "⚡ EV charging · " : "");
      out.push({ kind: lo ? "lowered" : ev ? "ev" : "place", lo: lo, ev: ev, id: p.id, name: p.name, sub: tags + A.catOf(p).label + (p.area ? " · " + p.area : ""), at: best });
    });
    d.crews.forEach(function (c) { if (c._pos) out.push({ kind: "crew", id: c.id, name: c.name, sub: "🚩 Crew turf" + (c.area ? " · " + c.area : ""), at: c._pos, col: c.color }); });
    out.forEach(function (it) { it.d = A.km(pos, it.at); it.b = bearing(pos, it.at); });
    return out.sort(function (a, b) { return a.d - b.d; });
  }
  function shown() {
    return items.filter(function (it) {
      if (it.d > range) return false;
      if (filter === "all") return true;
      if (filter === "meet") return it.kind === "meet";
      if (filter === "lowered") return it.lo;
      if (filter === "ev") return it.ev;
      if (filter === "place") return it.kind !== "meet" && it.kind !== "crew";
      return it.kind === "crew";
    });
  }
  function colOf(it) { return it.kind === "crew" ? (it.col || KIND_COL.crew) : KIND_COL[it.kind]; }

  function draw() {
    var list = shown(), R = 108;
    q("#rd-range").innerHTML = RANGES.map(function (r) { return "<button type='button' data-rd-range='" + r + "' class='" + (r === range ? "on" : "") + "'>" + r + " km</button>"; }).join("");
    q("#rd-filter").innerHTML = [["all", "All"], ["meet", "🏁 Meets"], ["lowered", "🛞 Lowered"], ["ev", "⚡ Chargers"], ["place", "📍 Places"], ["crew", "🚩 Crews"]].map(function (f) {
      return "<button type='button' data-rd-filter='" + f[0] + "' class='" + (f[0] === filter ? "on" : "") + "'>" + f[1] + "</button>"; }).join("");
    var blips = list.slice(0, 60).map(function (it, i) {
      var r = Math.max(6, Math.min(1, it.d / range) * R), a = (it.b - 90) * Math.PI / 180;
      return "<circle class='rd-blip' data-rd-go='" + i + "' cx='" + (120 + r * Math.cos(a)).toFixed(1) + "' cy='" + (120 + r * Math.sin(a)).toFixed(1) + "' r='6' fill='" + colOf(it) + "' stroke='#0d1016' stroke-width='1.5'><title>" + esc(it.name) + "</title></circle>";
    }).join("");
    q("#rd-dial").innerHTML = "<svg viewBox='0 0 240 240' aria-hidden='true'>" +
      "<g class='rd-rot' id='rd-rot'>" +
      "<circle cx='120' cy='120' r='108' fill='rgba(255,255,255,.02)' stroke='rgba(255,255,255,.18)'/>" +
      "<circle cx='120' cy='120' r='72' fill='none' stroke='rgba(255,255,255,.08)'/><circle cx='120' cy='120' r='36' fill='none' stroke='rgba(255,255,255,.08)'/>" +
      "<text x='120' y='22' text-anchor='middle' fill='#ff6b6b' font-size='12' font-weight='700'>N</text>" + blips + "</g>" +
      "<path d='M120 120 L104 14 A108 108 0 0 1 136 14 Z' fill='rgba(255,212,0,.10)'/>" +
      "<circle cx='120' cy='120' r='6' fill='#ffd400' stroke='#0d1016' stroke-width='2'/>" +
      "<text x='120' y='236' text-anchor='middle' fill='rgba(255,255,255,.45)' font-size='10'>" + range + " km</text></svg>";
    q("#rd-list").innerHTML = list.length ? list.slice(0, 60).map(function (it, i) {
      return "<button type='button' class='rd-row' data-rd-go='" + i + "'><span class='rd-dot' style='background:" + colOf(it) + "'></span>" +
        "<span class='rd-mid'><b>" + esc(it.name) + "</b><small>" + esc(it.sub) + "</small></span>" +
        "<span class='rd-arr' data-b='" + it.b.toFixed(1) + "'>↑</span><span class='rd-km'>" + kmTxt(it.d) + "</span></button>";
    }).join("") : "<p class='rd-empty'>Nothing within " + range + " km" + (filter !== "all" ? " for this filter" : "") + ". Try a bigger range.</p>";
    turn();
  }
  function sub() {
    var s = q("#rd-sub");
    if (!pos) { s.textContent = "Finding you…"; return; }
    if (needPerm) { s.innerHTML = "Compass is off · <button type='button' data-rd-perm>Turn on compass</button>"; return; }
    s.textContent = heading === null ? "No compass on this device · map is north-up" : "Turn your phone — the arrows point the way";
  }
  function turn() {   // rotate dial + arrows to where the phone is facing
    var h = heading || 0, rot = q("#rd-rot");
    if (rot) rot.style.transform = "rotate(" + (-h) + "deg)";
    el.querySelectorAll(".rd-arr").forEach(function (a) { a.style.transform = "rotate(" + ((+a.dataset.b - h + 360) % 360) + "deg)"; });
  }
  function onOrient(e) {
    var h = null;
    if (typeof e.webkitCompassHeading === "number") h = e.webkitCompassHeading;          // iPhone
    else if (e.absolute && typeof e.alpha === "number") h = 360 - e.alpha;              // Android
    if (h === null) return;
    var first = heading === null; heading = h;
    if (first) sub();
    if (!raf) raf = requestAnimationFrame(function () { raf = 0; turn(); });
  }
  function startCompass() {
    if ("ondeviceorientationabsolute" in window) window.addEventListener("deviceorientationabsolute", onOrient);
    else window.addEventListener("deviceorientation", onOrient);
  }
  function stopCompass() { window.removeEventListener("deviceorientationabsolute", onOrient); window.removeEventListener("deviceorientation", onOrient); }

  function gotPos(ll) {
    var first = !pos;
    pos = ll; A.setPos(ll); items = collect();
    if (first) {   // start at the smallest range that shows a handful of things
      range = 25;
      for (var i = 0; i < RANGES.length; i++) { var r = RANGES[i]; if (items.filter(function (it) { return it.d <= r; }).length >= 6) { range = r; break; } }
    }
    sub(); draw();
  }
  function open() {
    el.hidden = false; heading = null; sub();
    // listen right away (Android); only offer "Turn on compass" if nothing arrives and the browser wants a permission tap (iPhone)
    needPerm = false; startCompass();
    if (window.DeviceOrientationEvent && typeof DeviceOrientationEvent.requestPermission === "function" && ("ontouchstart" in window))   // phones only — computers have no compass
      setTimeout(function () { if (heading === null && !el.hidden) { needPerm = true; sub(); } }, 1200);
    var known = A.data().pos;
    if (known) gotPos(known);
    if (!navigator.geolocation) { if (!known) q("#rd-sub").textContent = "Location isn't available on this device."; return; }
    watch = navigator.geolocation.watchPosition(function (p) {
      var ll = [p.coords.latitude, p.coords.longitude];
      if (!pos || A.km(pos, ll) > 0.05) gotPos(ll);   // re-sort only after moving ~50 m
    }, function () { if (!pos) q("#rd-sub").textContent = "Allow location access to see what's near you."; }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
  }
  function close() {
    el.hidden = true; stopCompass(); pos = null;
    if (watch !== null && navigator.geolocation) navigator.geolocation.clearWatch(watch); watch = null;
  }
  el.addEventListener("click", function (e) {
    if (e.target === el || e.target.closest("[data-rd-x]")) { close(); return; }
    if (e.target.closest("[data-rd-3d]")) { close(); A.open3d && A.open3d(); return; }
    var r = e.target.closest("[data-rd-range]"); if (r) { range = +r.dataset.rdRange; draw(); return; }
    var f = e.target.closest("[data-rd-filter]"); if (f) { filter = f.dataset.rdFilter; draw(); return; }
    if (e.target.closest("[data-rd-perm]")) {
      DeviceOrientationEvent.requestPermission().then(function () { needPerm = false; stopCompass(); startCompass(); sub(); }).catch(function () { needPerm = false; sub(); });
      return;
    }
    var g = e.target.closest("[data-rd-go]"); if (!g) return;
    var it = shown()[+g.getAttribute("data-rd-go")]; if (!it) return;
    close();
    setTimeout(function () { if (it.kind === "meet") A.focusMeet(it.id); else if (it.kind === "crew") A.focusCrew(it.id); else A.focusPlace(it.id); }, 150);
  });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !el.hidden) close(); });
  window.SA_RADAR = { open: open, close: close };
})();
