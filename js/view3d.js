/* Street Archive — 🏙️ 3D view (Dec 31, 2026)
   Opened from the 🧭 Nearby panel. A tilted MapLibre map (the same engine + OpenFreeMap style the Night map uses) with
   3D buildings and floating "beam" pins for meets, places and crews. Turfs: crew-colour glow + light wall; Crew Plus looks as pictures on the ground.
   Turns with the phone's compass when "Follow my phone" is on. Reads data through window.SA_APP; no database calls. */
(function () {
  "use strict";
  var A = window.SA_APP; if (!A) return;
  var touched = false, esc = A.esc, map = null, markers = [], me = null, filter = "all", heading = null, follow = true, raf = 0, watch = null, pos = null;
  var COL = { meet: "#ffd400", lowered: "#5dcaa5", ev: "#7f9cff", place: "#9aa3b5" };
  var LOW_CATS = { mall: 1, food: 1, cafe: 1, gas: 1 };

  var css = document.createElement("style");
  css.textContent =
    "#v3d{position:fixed;inset:0;z-index:3200;background:#0d0e11}#v3d[hidden]{display:none}" +
    "#v3d .v3-map{position:absolute;inset:0}#v3d .v3-lookimg{position:absolute;left:0;top:0;width:2px;height:2px;opacity:.01;pointer-events:none}" +
    "#v3d .v3-top{position:absolute;left:0;right:0;top:0;display:flex;gap:8px;align-items:center;padding:calc(10px + env(safe-area-inset-top)) 12px 10px;background:linear-gradient(#0d0e11ee,#0d0e1100);pointer-events:none}" +
    "#v3d .v3-top>*{pointer-events:auto}" +
    "#v3d .v3-btn{height:40px;min-width:40px;border-radius:20px;border:1px solid rgba(255,255,255,.14);background:rgba(13,16,22,.9);color:#e9ecf2;font:inherit;font-size:13px;font-weight:700;padding:0 14px;cursor:pointer}" +
    "#v3d .v3-btn.on{border-color:#ffd400;color:#ffd400}" +
    "#v3d .v3-title{flex:1;font-weight:800;font-size:15px;color:#e9ecf2;text-shadow:0 1px 4px #000}" +
    "#v3d .v3-bot{position:absolute;left:0;right:0;bottom:0;padding:10px 12px calc(10px + env(safe-area-inset-bottom));background:linear-gradient(#0d0e1100,#0d0e11ee);display:flex;flex-direction:column;gap:6px}" +
    "#v3d .v3-chips{display:flex;gap:6px;flex-wrap:wrap}" +
    "#v3d .v3-chips button{border:1px solid rgba(255,255,255,.14);background:rgba(13,16,22,.9);color:#e9ecf2;border-radius:99px;padding:6px 12px;font:inherit;font-size:12.5px;font-weight:700;cursor:pointer}" +
    "#v3d .v3-chips button.on{border-color:#ffd400;color:#ffd400}" +
    "#v3d .v3-hint{font-size:11px;color:rgba(233,236,242,.55)}#v3d .v3-hint a{color:inherit}" +
    ".v3-pin{display:flex;flex-direction:column;align-items:center;cursor:pointer;--c:#ffd400}" +
    ".v3-head{width:44px;height:44px;border-radius:50%;display:grid;place-items:center;background:#10141c;border:2.5px solid var(--c);box-shadow:0 0 12px var(--c);font-size:20px;overflow:hidden}" +
    ".v3-head img{width:100%;height:100%;object-fit:cover}" +
    ".v3-cv{position:relative;width:40px;height:40px;z-index:5}" +
    // map skins (Dec 31): Free Roam = game-style blips; Shattered World = orange / gold glow
    "#v3d.v3-fr .v3-head{background:var(--c);border-color:#fff;box-shadow:0 0 0 1.5px #14171b,0 2px 6px rgba(0,0,0,.7)}#v3d.v3-fr .v3-head path{fill:#14171b}" +
    "#v3d.v3-fr .v3-beam{background:linear-gradient(#fff,transparent);box-shadow:none;opacity:.6}#v3d.v3-fr .v3-base{border-color:#fff}" +
    "#v3d.v3-fr .v3-tag{background:#fff;border-color:#14171b}#v3d.v3-fr .v3-ini{color:#14171b}" +
    "#v3d.v3-sw .v3-head{box-shadow:0 0 14px #ff6a00}#v3d.v3-sw .v3-beam{box-shadow:0 0 10px #ff6a00}" +
    "#v3d.v3-gold .v3-head{box-shadow:0 0 14px #f5c542}#v3d.v3-gold .v3-beam{box-shadow:0 0 10px #f5c542}" +
    ".v3-beam{width:4px;height:70px;background:linear-gradient(var(--c),transparent);opacity:.85;box-shadow:0 0 10px var(--c)}" +
    ".v3-base{width:20px;height:7px;border-radius:50%;border:1.5px solid var(--c);margin-top:-2px;opacity:.8}" +
    ".v3-name{margin-bottom:3px;padding:2px 7px;border-radius:7px;background:rgba(13,16,22,.88);color:#e9ecf2;font-size:12px;font-weight:700;white-space:nowrap;max-width:230px;overflow:hidden;text-overflow:ellipsis;display:none}" +
    "#v3d.near .v3-name,.v3-pin.meet .v3-name{display:block}" +
    ".v3-me{width:60px;height:60px;position:relative}" +
    ".v3-me i{position:absolute;left:23px;top:23px;width:14px;height:14px;border-radius:50%;background:#3d8bff;border:2px solid #fff;box-shadow:0 0 0 6px rgba(61,139,255,.25)}" +
    ".v3-me b{position:absolute;left:0;top:0;width:60px;height:60px;background:conic-gradient(from -25deg,rgba(61,139,255,.55) 0 50deg,transparent 50deg);border-radius:50%;-webkit-mask:radial-gradient(circle,transparent 9px,#000 10px);mask:radial-gradient(circle,transparent 9px,#000 10px);display:none}" +
    ".v3-me.dir b{display:block}" +
    ".v3-tag{position:absolute;top:-6px;right:-12px;width:22px;height:22px;border-radius:50%;background:#10141c;border:2px solid var(--c);display:grid;place-items:center;font-size:12px}" +
    ".v3-ini{font-size:14px;font-weight:800;color:#e9ecf2}.v3-hw{position:relative}.v3-more{position:absolute;top:-4px;right:-12px;min-width:22px;height:22px;padding:0 5px;border-radius:11px;background:#ffd400;color:#111;font-size:11px;font-weight:800;display:grid;place-items:center;border:2px solid #10141c}" +
    "#v3d .v3-pick{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:min(320px,calc(100% - 32px));background:rgba(13,16,22,.97);border:1px solid rgba(255,255,255,.14);border-radius:16px;padding:14px;display:flex;flex-direction:column;gap:8px;color:#e9ecf2}" +
    "#v3d .v3-pick[hidden]{display:none}#v3d .v3-pick b{font-size:15px}" +
    "#v3d .v3-pick button{display:flex;align-items:center;gap:10px;padding:9px 12px;border-radius:12px;border:1px solid var(--c,rgba(255,255,255,.14));background:rgba(255,255,255,.03);color:#e9ecf2;font:inherit;font-weight:700;cursor:pointer;text-align:left}" +
    "#v3d .v3-pick button img,#v3d .v3-pick button i{width:30px;height:30px;border-radius:50%;object-fit:cover;flex:none;background:var(--c)}#v3d .v3-pick .x{justify-content:center;border-color:rgba(255,255,255,.14);color:rgba(233,236,242,.7)}" +
    "#v3d .v3-sheet{background:rgba(13,16,22,.94);border:1px solid rgba(255,255,255,.12);border-radius:16px;overflow:hidden}" +
    "#v3d .v3-sh-h{display:flex;align-items:center;gap:8px;width:100%;padding:11px 14px;border:0;background:none;color:#e9ecf2;font:inherit;font-size:14px;font-weight:800;cursor:pointer;text-align:left}" +
    "#v3d .v3-sh-h small{color:rgba(233,236,242,.55);font-weight:600;flex:1}#v3d .v3-sh-h i{font-style:normal;transition:transform .2s}" +
    "#v3d .v3-sheet.open .v3-sh-h i{transform:rotate(180deg)}" +
    "#v3d .v3-rows{display:none;max-height:38vh;overflow:auto;border-top:1px solid rgba(255,255,255,.08)}#v3d .v3-sheet.open .v3-rows{display:block}" +
    "#v3d .v3-row{display:flex;align-items:center;gap:10px;width:100%;padding:9px 14px;border:0;border-bottom:1px solid rgba(255,255,255,.06);background:none;color:#e9ecf2;font:inherit;text-align:left;cursor:pointer}" +
    "#v3d .v3-row span.d{width:10px;height:10px;border-radius:50%;flex:none}#v3d .v3-row .m{flex:1;min-width:0;display:flex;flex-direction:column}" +
    "#v3d .v3-row b{font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#v3d .v3-row small{font-size:11.5px;color:rgba(233,236,242,.55);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
    "#v3d .v3-row .a{width:22px;text-align:center;color:#ffd400;font-size:16px;flex:none;transition:transform .25s linear}#v3d .v3-row .k{width:56px;text-align:right;font-size:12.5px;font-weight:800;flex:none}" +
    "#v3d .v3-warn{position:absolute;left:12px;right:12px;top:calc(60px + env(safe-area-inset-top));display:flex;gap:10px;align-items:center;padding:10px 12px;border-radius:12px;background:rgba(40,30,4,.95);border:1px solid rgba(255,212,0,.5);color:#ffe680;font-size:13px;font-weight:700}" +
    "#v3d .v3-warn button{margin-left:auto;border:0;border-radius:8px;background:#ffd400;color:#111;font:inherit;font-weight:800;padding:5px 12px;cursor:pointer}";
  document.head.appendChild(css);

  var el = document.createElement("div"); el.id = "v3d"; el.hidden = true; el.setAttribute("role", "dialog"); el.setAttribute("aria-label", "3D view");
  el.innerHTML = "<div class='v3-map' id='v3-map'></div>" +
    "<div class='v3-top'><button class='v3-btn' data-v3-x aria-label='Close'>✕</button><span class='v3-title'>🧭 Nearby · 3D</span>" +
    "<button class='v3-btn' data-v3-follow>🧭 Follow my phone</button></div>" +
    "<div class='v3-pick' id='v3-pick' hidden></div><div class='v3-warn' id='v3-warn' hidden>🚗 Passengers only — please don't use this while driving.<button type='button' data-v3-warn>OK</button></div>" +
    "<div class='v3-bot'><div class='v3-sheet' id='v3-sheet'><button type='button' class='v3-sh-h' data-v3-list>📋 Nearby <small id='v3-cnt'></small><i>▲</i></button><div class='v3-rows' id='v3-rows'></div></div>" +
    "<div class='v3-chips' id='v3-chips'></div><div class='v3-hint' id='v3-hint'></div></div>";
  document.body.appendChild(el);
  function q(s) { return el.querySelector(s); }

  function items() {
    var d = A.data(), out = [];
    d.meets.forEach(function (e) { out.push({ k: "meet", id: e.id, name: e.title, at: e.coords, icon: "🏁", c: COL.meet }); });
    d.places.forEach(function (p) {
      var f = A.featsOf(p), lo = f.indexOf("lowered") > -1 && !!LOW_CATS[p.category], ev = f.indexOf("ev") > -1;
      A.placeSpots(p).forEach(function (s) {
        // Dec 31: the place's own category icon (gas pump, droplet, wrench…) in its category colour, like the normal map
        var cat = A.catOf(p);
        out.push({ k: "place", lo: lo, ev: ev, id: p.id, name: p.name, at: s, svg: cat.icon, c: cat.color || COL.place, tag: lo ? "🛞" : ev ? "⚡" : "" });
      });
    });
    // Dec 31 fix: a pin on EVERY turf location (extra turfs too, like the normal map), not only the crew's main turf
    var byId = {}, done = {};
    d.crews.forEach(function (c) { byId[c.id] = c; });
    (A.turfs ? A.turfs() : []).forEach(function (t) {
      (t.crews || []).forEach(function (id) {
        var c = byId[id], at = t.pos || t.center; if (!c || !at) return;
        done[id] = 1; out.push({ k: "crew", id: c.id, ti: t.i, name: c.name, at: at, logo: c.logo, c: c.color || "#ff3b3b" });
      });
    });
    d.crews.forEach(function (c) { if (c._pos && !done[c.id]) out.push({ k: "crew", id: c.id, name: c.name, at: c._pos, logo: c.logo, c: c.color || "#ff3b3b" }); });
    return out.filter(function (it) {
      return filter === "all" || (filter === "meet" && it.k === "meet") || (filter === "lowered" && it.lo) || (filter === "ev" && it.ev) ||
        (filter === "place" && it.k === "place") || (filter === "crew" && it.k === "crew");
    });
  }
  // Dec 31: crews that share a spot become ONE pin (both logos, "A & B" label); tapping it asks which crew
  function grouped() {
    var out = [];
    items().forEach(function (it) {
      if (it.k === "crew") {
        var g = out.filter(function (o) { return o.k === "crew" && A.km(o.at, it.at) < 0.06; })[0];
        if (g) { g.group.push(it); g.name = g.group.map(function (x) { return x.name; }).join(" & "); return; }
        it = Object.assign({}, it, { group: [it] });
      }
      out.push(it);
    });
    return out;
  }
  function pick(list) {
    var p = q("#v3-pick");
    p.innerHTML = "<b>Which crew?</b>" + list.map(function (x, i) {
      return "<button type='button' data-v3-pick='" + i + "' style='--c:" + esc(x.c) + "'>" + (x.logo ? "<img src='" + esc(A.thumb(x.logo)) + "' alt=''>" : "<i></i>") + esc(x.name) + "</button>"; }).join("") +
      "<button type='button' class='x' data-v3-pick='x'>Cancel</button>";
    p._list = list; p.hidden = false;
  }
  function drawPins() {
    markers.forEach(function (m) { m.remove(); }); markers = [];
    grouped().forEach(function (it) {
      var d = document.createElement("div"); d.className = "v3-pin " + it.k; d.style.setProperty("--c", it.c); d.title = it.name;
      d.innerHTML = "<span class='v3-name'>" + esc(it.name) + "</span><div class='v3-hw'><div class='v3-head'>" +
        (it.logo ? "<img src='" + esc(A.thumb(it.logo)) + "' alt=''>" : it.svg ? "<svg viewBox='0 0 24 24' width='24' height='24'><path fill='" + esc(it.c) + "' d='" + esc(it.svg) + "'/></svg>" : it.icon || "<b class='v3-ini'>" + esc(String(it.name || "?").split(/\s+/).map(function (w) { return w[0]; }).join("").slice(0, 2).toUpperCase()) + "</b>") + "</div>" +
        (it.group && it.group.length > 1 ? "<span class='v3-more'>+" + (it.group.length - 1) + "</span>" : "") +
        (it.tag ? "<span class='v3-tag'>" + it.tag + "</span>" : "") + "</div><div class='v3-beam'></div><div class='v3-base'></div>";
      d.addEventListener("click", function (ev) {
        ev.stopPropagation();
        if (it.group && it.group.length > 1) { pick(it.group); return; }
        close();
        setTimeout(function () { if (it.k === "meet") A.focusMeet(it.id); else if (it.k === "crew") { if (!(it.ti != null && A.focusTurf && A.focusTurf(it.ti))) A.focusCrew(it.id); } else A.focusPlace(it.id); }, 150);
      });
      markers.push(new maplibregl.Marker({ element: d, anchor: "bottom" }).setLngLat([it.at[1], it.at[0]]).addTo(map));
    });
    q("#v3-chips").innerHTML = [["all", "All"], ["meet", "🏁 Meets"], ["lowered", "🛞 Lowered"], ["ev", "⚡ Chargers"], ["place", "📍 Places"], ["crew", "🚩 Crews"]].map(function (f) {
      return "<button data-v3-f='" + f[0] + "' class='" + (f[0] === filter ? "on" : "") + "'>" + f[1] + "</button>"; }).join("");
  }
  // Dec 31: 🚩 turfs as a soft glow in the crew's colour (+ optional see-through "light wall" along the edge)
  var WALL = window.SA_3D_WALL !== undefined ? !!window.SA_3D_WALL : true;
  function circle(c, r, n) {   // [lat,lng] + metres → closed [lng,lat] ring
    var out = [], lat = c[0] * Math.PI / 180;
    for (var i = 0; i <= n; i++) { var a = i / n * 2 * Math.PI; out.push([c[1] + (r * Math.sin(a)) / (111320 * Math.cos(lat)), c[0] + (r * Math.cos(a)) / 110540]); }
    return out;
  }
  // Dec 31 (20261231k): Crew Plus looks in 3D. Each look turf gets its own picture (the same artwork the main map draws,
  // from A.lookSvg) laid flat on the ground under the buildings. Moving looks are redrawn ~12 times a second, only for the
  // few nearest the middle of the screen (LOOK_ANIM_MAX); the rest stay still. Custom Shop shapes skip the round glow + wall.
  // (MapLibre "canvas" sources drew solid black squares in testing, so each frame goes in as an image source picture instead.)
  var LOOK_PX = 512, LOOK_ANIM_PX = 384, LOOK_ANIM_MAX = 4, LOOK_ANIM_KM = 3, LOOK_FPS = 10, looks = [], lookTimer = null;
  function mPerDeg(lat) { return [111320 * Math.cos(lat * Math.PI / 180), 110540]; }
  function turfGeo() {
    var f = [], w = [];
    looks = [];
    (A.turfs ? A.turfs() : []).forEach(function (t) {
      var ring = t.center ? circle(t.center, t.radius, 72) : (t.polygon || []).map(function (p) { return [p[1], p[0]]; });
      if (ring.length < 4) return;
      if (ring[0][0] !== ring[ring.length - 1][0] || ring[0][1] !== ring[ring.length - 1][1]) ring = ring.concat([ring[0]]);
      var lk = t.look && A.lookSvg ? lookPic(t, ring) : null, col = lk ? lk.edge : t.color;
      if (!(lk && lk.shape)) f.push({ type: "Feature", properties: { c: col, p: lk ? 0 : 1 }, geometry: { type: "Polygon", coordinates: [ring] } });
      if (t.center && !(lk && lk.shape)) w.push({ type: "Feature", properties: { c: col }, geometry: { type: "Polygon", coordinates: [ring, circle(t.center, Math.max(0, t.radius - 22), 72).reverse()] } });
    });
    return { area: { type: "FeatureCollection", features: f }, wall: { type: "FeatureCollection", features: w } };
  }
  function lookPic(t, ring) {   // → { shape, edge } and queues the picture in looks[]; null if the look can't be drawn
    var W = LOOK_PX, H = LOOK_PX, poly = null, coords, at;
    if (t.center) {
      var k = mPerDeg(t.center[0]), pad = 0;
      var probe = A.lookSvg(t.i, W, H); if (!probe) return null;
      if (probe.anim) { W = H = LOOK_ANIM_PX; probe = A.lookSvg(t.i, W, H); }
      var m = /stroke-width='([\d.]+)'/.exec(probe.svg.split("<circle").pop() || ""); pad = m ? +m[1] / 2 + 1 : 1;
      var R = probe.rFrac ? t.radius / probe.rFrac : t.radius * (W / 2) / (W / 2 - pad), dx = R / k[0], dy = R / k[1], c = t.center;
      coords = [[c[1] - dx, c[0] + dy], [c[1] + dx, c[0] + dy], [c[1] + dx, c[0] - dy], [c[1] - dx, c[0] - dy]];
      at = c; var r = probe;
    } else {
      var xs = ring.map(function (p) { return p[0]; }), ys = ring.map(function (p) { return p[1]; });
      var x0 = Math.min.apply(0, xs), x1 = Math.max.apply(0, xs), y0 = Math.min.apply(0, ys), y1 = Math.max.apply(0, ys);
      if (!(x1 > x0 && y1 > y0)) return null;
      var kk = mPerDeg((y0 + y1) / 2), asp = ((y1 - y0) * kk[1]) / ((x1 - x0) * kk[0]);
      if (asp > 1) W = Math.max(64, Math.round(LOOK_PX / asp)); else H = Math.max(64, Math.round(LOOK_PX * asp));
      if (W > LOOK_ANIM_PX || H > LOOK_ANIM_PX) { var pr = A.lookSvg(t.i, 8, 8, [[0, 0], [8, 0], [8, 8]]); if (pr && pr.anim) { var sc = LOOK_ANIM_PX / Math.max(W, H); W = Math.round(W * sc); H = Math.round(H * sc); } }
      poly = ring.map(function (p) { return [(p[0] - x0) / (x1 - x0) * W, (y1 - p[1]) / (y1 - y0) * H]; });
      r = A.lookSvg(t.i, W, H, poly); if (!r) return null;
      coords = [[x0, y1], [x1, y1], [x1, y0], [x0, y0]]; at = [(y0 + y1) / 2, (x0 + x1) / 2];
    }
    looks.push({ id: "sa-look-" + looks.length, svg: r.svg, anim: r.anim, W: W, H: H, coords: coords, at: at });
    return r;
  }
  function addLooks(before) {
    looks.forEach(function (L) {
      try {
        var cv = document.createElement("canvas"); cv.width = L.W; cv.height = L.H; L.cv = cv; L.ctx = cv.getContext("2d");
        var img = new Image(); L.img = img;
        if (L.anim) { img.className = "v3-lookimg"; el.appendChild(img); }   // kept in the page (invisible) so its animation clock keeps running
        img.onload = function () {
          if (!map) return;
          try {
            L.ctx.clearRect(0, 0, L.W, L.H); L.ctx.drawImage(img, 0, 0, L.W, L.H);
            if (!map.getSource(L.id)) {
              map.addSource(L.id, { type: "image", url: cv.toDataURL("image/png"), coordinates: L.coords });
              map.addLayer({ id: L.id, type: "raster", source: L.id, paint: { "raster-opacity": 0.95, "raster-fade-duration": 0 },
                layout: { visibility: turfsOn ? "visible" : "none" } }, before);   // before = the first road layer (see addTurfs)
            }
          } catch (er) {}
        };
        img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(L.svg);
      } catch (er) {}
    });
    if (looks.some(function (L) { return L.anim; }) && !lookTimer) lookTimer = setInterval(lookTick, Math.round(1000 / LOOK_FPS));
  }
  var lookCost = 0;   // smoothed ms per tick; slow phones get fewer/slower moving looks, very slow ones get still pictures
  function lookTick() {   // redraw the nearest moving looks a few times a second (paused while the map moves)
    if (!map || document.hidden || !turfsOn || map.getZoom() < 13 || map.isMoving()) return;
    if (lookCost > 25) return;   // this phone is struggling: leave them as still pictures
    var t0 = performance.now(), c = map.getCenter(), mid = [c.lat, c.lng], max = lookCost > 10 ? 1 : LOOK_ANIM_MAX;
    looks.filter(function (L) { return L.anim && L.img && L.img.complete && map.getSource(L.id); })
      .map(function (L) { return { L: L, d: A.km(mid, L.at) }; })
      .filter(function (o) { return o.d <= LOOK_ANIM_KM; })
      .sort(function (a, b) { return a.d - b.d; }).slice(0, max)
      .forEach(function (o) {
        var L = o.L, src = map.getSource(L.id);
        if (L.busy) return;
        try {
          L.ctx.clearRect(0, 0, L.W, L.H); L.ctx.drawImage(L.img, 0, 0, L.W, L.H);
          if (window.createImageBitmap && src.texture && src.texture.update) {   // fast path: hand the new frame straight to the map's texture
            L.busy = true;
            createImageBitmap(L.cv).then(function (b) {
              L.busy = false; if (!map || !src.texture) return;
              try { src.image = b; src.texture.update(b); map.triggerRepaint(); } catch (er) { L.slow = true; }
            }, function () { L.busy = false; L.slow = true; });
          } else src.updateImage({ url: L.cv.toDataURL("image/png") });   // slower fallback (encodes a picture each frame)
        } catch (er) {}
      });
    lookCost = lookCost * 0.8 + (performance.now() - t0) * 0.2;
  }
  function addTurfs(before) {
    try {
      var g = turfGeo();
      // Dec 31 (20261231n): turf colour + look pictures go UNDER the roads (streets stay crisp on top of the tint);
      // the light wall floats as a band at mid-building height, so buildings look like they pass through it.
      var road = (map.getStyle().layers || []).filter(function (l) { return l.type === "line" && /transportation/.test(l["source-layer"] || ""); })[0];
      var under = road ? road.id : before;
      map.addSource("sa-turfs", { type: "geojson", data: g.area });
      map.addLayer({ id: "sa-turf-fill", type: "fill", source: "sa-turfs", filter: ["==", ["get", "p"], 1], paint: { "fill-color": ["get", "c"], "fill-opacity": 0.07 } }, under);
      map.addLayer({ id: "sa-turf-glow", type: "line", source: "sa-turfs", paint: { "line-color": SKIN3D[skinK].glow || ["get", "c"], "line-width": 10, "line-blur": 8, "line-opacity": 0.45 } }, before);
      map.addLayer({ id: "sa-turf-edge", type: "line", source: "sa-turfs", filter: ["==", ["get", "p"], 1], paint: { "line-color": ["get", "c"], "line-width": 1.6, "line-opacity": 0.9 } }, before);
      if (WALL) {
        map.addSource("sa-turf-wall", { type: "geojson", data: g.wall });
        map.addLayer({ id: "sa-turf-wall", type: "fill-extrusion", source: "sa-turf-wall",
          paint: { "fill-extrusion-color": ["get", "c"], "fill-extrusion-height": 18, "fill-extrusion-base": 12, "fill-extrusion-opacity": 0.55 } }, before);
      }
      addLooks(under);
      hasRoad = false; addRoutes(before); if (hasRoad) hint();
      drawConvoy3d(); if (!cvTimer) cvTimer = setInterval(drawConvoy3d, 2000);
    } catch (er) {}
  }
  // Dec 31 (update-97): convoy routes of upcoming meets — the road path when the meet has one, else straight lines between
  // stops. Drawn on the ground above the roads (buildings can hide parts, like real streets); Free Roam = purple GPS line.
  // Dec 31: 📡 live convoy dots (from the main map's Live convoy, refreshed every 2 s; the main map polls the server)
  var cvMk = {}, cvTimer = null;
  function drawConvoy3d() {
    if (!map) return;
    var cv = A.convoy ? A.convoy() : null, seen = {};
    (cv ? cv.list : []).forEach(function (p) {
      seen[p.id] = 1;
      var me = p.id === cv.me, html = "<div class='cv-dot" + (me ? " me" : "") + (p.age > 120 ? " stale" : "") + "'>" +
        (p.av ? "<img src='" + esc(A.thumb(p.av)) + "' alt=''>" : "<b>" + esc(String(p.name || "?").slice(0, 2).toUpperCase()) + "</b>") + "</div><span class='cv-name'>" + esc(me ? "You" : (p.name || "Someone")) + "</span>";
      var m = cvMk[p.id];
      if (!m) { var d = document.createElement("div"); d.className = "v3-cv"; m = cvMk[p.id] = new maplibregl.Marker({ element: d, anchor: "center" }).setLngLat([p.lng, p.lat]).addTo(map); }
      if (m._html !== html) { m.getElement().innerHTML = html; m._html = html; }
      m.setLngLat([p.lng, p.lat]);
    });
    // Jan 1: 📍 Out now dots with their chat bubble floating above (same people the main map shows)
    var on = A.outNow ? A.outNow() : null;
    (on ? on.list : []).forEach(function (p) {
      var key = "on:" + p.id; seen[key] = 1;
      var me = p.id === on.me, html = "<div class='cv-dot on-dot" + (me ? " me" : "") + (p.exact ? "" : " rough") + "'>" +
        (p.av ? "<img src='" + esc(A.thumb(p.av)) + "' alt=''>" : "<b>" + esc(String(p.name || "?").slice(0, 2).toUpperCase()) + "</b>") + "</div>" +
        (p.msg ? "<span class='on-bubble'>" + esc(p.msg) + "</span>" : "") + "<span class='cv-name'>" + (p.state === "moving" ? "🚗 " : p.state === "parked" ? "🅿️ " : "") + esc(me ? "You" : (p.name || "Someone")) + "</span>";
      var m = cvMk[key];
      if (!m) { var d = document.createElement("div"); d.className = "v3-cv"; m = cvMk[key] = new maplibregl.Marker({ element: d, anchor: "center" }).setLngLat([p.lng, p.lat]).addTo(map); }
      if (m._html !== html) { m.getElement().innerHTML = html; m._html = html; }
      m.setLngLat([p.lng, p.lat]);
    });
    Object.keys(cvMk).forEach(function (id) { if (!seen[id]) { cvMk[id].remove(); delete cvMk[id]; } });
  }
  var hasRoad = false;
  function addRoutes(before) {
    try {
      var d = A.data(), crews = {}, f = [], s = [];
      d.crews.forEach(function (c) { crews[c.id] = c.color; });
      d.meets.forEach(function (e) {
        if (!e.route || !e.route.length || !e.coords) return;
        var pts = e.routePath && e.routePath.p && e.routePath.p.length > 1 ? e.routePath.p : e.route.concat([e.coords]);
        if (e.routePath && pts === e.routePath.p) hasRoad = true;
        var c = skinK === 3 ? "#c04bff" : (crews[e.host] || "#ffd400");
        if (!/^#[0-9a-f]{6}$/i.test(c)) c = "#ffd400";
        var n = parseInt(c.slice(1), 16); if (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) < 70) c = "#ffd400";   // too dark for the night map
        f.push({ type: "Feature", properties: { c: c }, geometry: { type: "LineString", coordinates: pts.map(function (p) { return [p[1], p[0]]; }) } });
        e.route.forEach(function (p) { s.push({ type: "Feature", properties: { c: c }, geometry: { type: "Point", coordinates: [p[1], p[0]] } }); });
      });
      if (!f.length) return;
      // draw ABOVE the 3D buildings (just under the street names) so the whole route stays readable through the city
      var LY = map.getStyle().layers || [], bi = LY.map(function (l) { return l.id; }).indexOf("sa-3d-buildings");
      if (bi > -1 && LY[bi + 1]) before = LY[bi + 1].id;
      map.addSource("sa-routes", { type: "geojson", data: { type: "FeatureCollection", features: f } });
      map.addSource("sa-route-stops", { type: "geojson", data: { type: "FeatureCollection", features: s } });
      map.addLayer({ id: "sa-route-case", type: "line", source: "sa-routes", layout: { "line-join": "round", "line-cap": "round" },
        paint: { "line-color": "#05070c", "line-width": ["interpolate", ["linear"], ["zoom"], 11, 6, 16, 14], "line-opacity": 0.6 } }, before);
      map.addLayer({ id: "sa-route-line", type: "line", source: "sa-routes", layout: { "line-join": "round", "line-cap": "round" },
        paint: { "line-color": ["get", "c"], "line-width": ["interpolate", ["linear"], ["zoom"], 11, 3.5, 16, 8], "line-opacity": 0.95 } }, before);
      map.addLayer({ id: "sa-route-stops", type: "circle", source: "sa-route-stops",
        paint: { "circle-radius": 6, "circle-color": ["get", "c"], "circle-stroke-color": "#fff", "circle-stroke-width": 2 } }, before);
    } catch (er) {}
  }
  var turfsOn = true;
  function turfsShown(on) {
    turfsOn = on;
    ["sa-turf-fill", "sa-turf-glow", "sa-turf-edge", "sa-turf-wall"].concat(looks.map(function (L) { return L.id; })).forEach(function (id) { try { if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", on ? "visible" : "none"); } catch (er) {} });
  }
  var rows = [];
  function kmTxt(d) { return d < 1 ? Math.round(d * 100) * 10 + " m" : (d < 10 ? d.toFixed(1) : Math.round(d)) + " km"; }
  function brg(a, b) {
    var r = Math.PI / 180, y = Math.sin((b[1] - a[1]) * r) * Math.cos(b[0] * r),
      x = Math.cos(a[0] * r) * Math.sin(b[0] * r) - Math.sin(a[0] * r) * Math.cos(b[0] * r) * Math.cos((b[1] - a[1]) * r);
    return (Math.atan2(y, x) / r + 360) % 360;
  }
  function drawList() {
    if (!map) return;
    var c = map.getCenter(), from = pos || [c.lat, c.lng], seen = {};
    rows = items().map(function (it) { return { it: it, d: A.km(from, it.at), b: brg(from, it.at) }; })
      .sort(function (a, b) { return a.d - b.d; })
      .filter(function (r) { var key = r.it.k + ":" + r.it.id; if (seen[key]) return false; seen[key] = 1; return r.d <= 25; })   // one row per place (nearest branch)
      .slice(0, 40);
    q("#v3-cnt").textContent = rows.length ? rows.length + " within 25 km" + (pos ? "" : " of the map centre") : "nothing within 25 km";
    q("#v3-rows").innerHTML = rows.map(function (r, i) {
      var sub = r.it.k === "meet" ? "🏁 Meet" : r.it.k === "crew" ? "🚩 Crew turf" : (r.it.lo ? "🛞 Lowered-friendly" : r.it.ev ? "⚡ EV charging" : "📍 Place");
      return "<button type='button' class='v3-row' data-v3-row='" + i + "'><span class='d' style='background:" + r.it.c + "'></span><span class='m'><b>" + esc(r.it.name) + "</b><small>" + sub + "</small></span>" +
        "<span class='a' data-b='" + r.b.toFixed(1) + "'>↑</span><span class='k'>" + kmTxt(r.d) + "</span></button>";
    }).join("");
    turnArrows();
  }
  function turnArrows() {
    if (!map) return; var h = map.getBearing();
    el.querySelectorAll(".v3-row .a").forEach(function (a) { a.style.transform = "rotate(" + ((+a.dataset.b - h + 360) % 360) + "deg)"; });
  }
  function hint() {
    q("#v3-hint").innerHTML = (heading === null ? "Drag to look around · two fingers to tilt or turn · pinch to zoom" : follow ? "Turn your phone to look around · pinch to zoom" : "Drag to look around · tap 🧭 to follow your phone") +
      " · " + A.attr + (hasRoad ? " · Routes © openrouteservice.org" : "");
    var b = q("[data-v3-follow]"); b.classList.toggle("on", follow && heading !== null); b.hidden = heading === null && !needPerm();
  }
  function needPerm() { return !!(window.DeviceOrientationEvent && typeof DeviceOrientationEvent.requestPermission === "function" && ("ontouchstart" in window)); }

  // compass → map bearing (smoothed)
  function onOrient(e) {
    var h = null;
    if (typeof e.webkitCompassHeading === "number") h = e.webkitCompassHeading;
    else if (e.absolute && typeof e.alpha === "number") h = 360 - e.alpha;
    if (h === null) return;
    var first = heading === null; heading = h; if (first) hint();
    if (!raf) raf = requestAnimationFrame(tick);
  }
  function tick() {
    raf = 0; if (!map) return;
    if (me) me.getElement().classList.toggle("dir", heading !== null);
    if (me && heading !== null) me.getElement().querySelector("b").style.transform = "rotate(" + (heading - map.getBearing()) + "deg)";
    if (!follow || heading === null) return;
    var b = map.getBearing(), diff = ((heading - b + 540) % 360) - 180;
    if (Math.abs(diff) > 0.5) { map.setBearing(b + diff * 0.25); raf = requestAnimationFrame(tick); }
  }
  function startCompass() { window.addEventListener("ondeviceorientationabsolute" in window ? "deviceorientationabsolute" : "deviceorientation", onOrient); }
  function stopCompass() { window.removeEventListener("deviceorientationabsolute", onOrient); window.removeEventListener("deviceorientation", onOrient); }

  function setMe(ll) {
    pos = ll; A.setPos(ll);
    if (!me) { var d = document.createElement("div"); d.className = "v3-me"; d.innerHTML = "<b></b><i></i>"; me = new maplibregl.Marker({ element: d }).setLngLat([ll[1], ll[0]]).addTo(map); }
    else me.setLngLat([ll[1], ll[0]]);
  }

  // Dec 31 (20261231q): map skins in 3D. The map colours already come from A.nightStyle() (same skinTune as the main map);
  // this adds the parts the 3D view draws itself: building colour, sky, pin style and the turf glow colour.
  //   3 = 🎮 Free Roam: grey game-map buildings, round game-style blips (solid colour, white rim, dark icon)
  //   1 = 🔥 Shattered World · Before: indigo buildings, orange glows · 2 = 👑 After: black-gold buildings, gold glows
  var SKIN3D = { 0: { bld: "#2a303b", sky: "#0d0e11" }, 1: { bld: "#1b2745", sky: "#070b18", glow: "#ff6a00" }, 2: { bld: "#27231a", sky: "#080705", glow: "#f5c542" }, 3: { bld: "#59606a", sky: "#2b2f34" } };
  var skinK = 0;
  function open(target) {   // target (optional): { at:[lat,lng], kind, id } — opened from a popup's 🏙️ 3D button
    target = target && target.at ? target : null;
    var sk = A.skin ? A.skin() : null; skinK = sk && SKIN3D[sk.k] ? sk.k : 0;
    el.classList.toggle("v3-fr", skinK === 3); el.classList.toggle("v3-sw", skinK === 1); el.classList.toggle("v3-gold", skinK === 2);
    el.style.background = SKIN3D[skinK].sky;
    el.hidden = false; heading = null; follow = !target; touched = !!target; document.body.classList.add("v3-open");
    try { q("#v3-warn").hidden = !!localStorage.getItem("sa:v3warn"); } catch (er) {}
    q("#v3-hint").textContent = "Loading the 3D map…";
    var start = target ? target.at : (A.data().pos || A.center());
    A.loadGL().then(function () { return A.nightStyle(); }).then(function (style) {
      if (el.hidden) return;
      try {
        map = new maplibregl.Map({ container: "v3-map", style: style, center: [start[1], start[0]], zoom: target ? 16.4 : 15.5, pitch: 62, bearing: 0, maxPitch: 75, attributionControl: false });
      } catch (er) { close(); if (A.openRadar) A.openRadar(); else A.toast("3D isn't available on this phone", ""); return; }
      map.on("load", function () {
        try {   // 3D buildings from the same OpenFreeMap data (only where the map has building heights)
          // Dec 31 (20261231o): buildings, light wall + turf glow go ABOVE every road/rail line (the style's first label,
          // "water_name", sits below the roads, so roads used to draw over the floating ring), and under the road names.
          var LY = map.getStyle().layers || [], lastRoad = -1;
          LY.forEach(function (l, i) { if (l.type === "line" && /transportation/.test(l["source-layer"] || "")) lastRoad = i; });
          var firstLabel = LY.filter(function (l, i) { return l.type === "symbol" && i > lastRoad; })[0];
          map.addLayer({ id: "sa-3d-buildings", type: "fill-extrusion", source: "openmaptiles", "source-layer": "building", minzoom: 13,
            paint: { "fill-extrusion-color": SKIN3D[skinK].bld, "fill-extrusion-height": ["coalesce", ["get", "render_height"], 6],
              "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0], "fill-extrusion-opacity": 0.9 } }, firstLabel && firstLabel.id);
        } catch (er) {}
        addTurfs(map.getLayer("sa-3d-buildings") ? "sa-3d-buildings" : undefined);
        drawPins(); if (A.data().pos) setMe(A.data().pos); drawList();
      });
      map.on("rotate", turnArrows);
      map.on("moveend", function () { if (!pos) drawList(); });
      map.on("zoom", function () { el.classList.toggle("near", map.getZoom() >= 14.5); });
      map.on("dragstart", function () { touched = true; if (follow && heading !== null) { follow = false; hint(); } });
      startCompass(); hint();
      if (navigator.geolocation) watch = navigator.geolocation.watchPosition(function (p) {
        var ll = [p.coords.latitude, p.coords.longitude], firstFix = !pos;
        if (map) {
          var moved = !pos || A.km(pos, ll) > 0.05;
          setMe(ll);
          // Dec 31 fix: setMe() above already stored the position, so the old "no position yet" check never fired —
          // the view stayed where the normal map was. Now the first GPS fix always centres on you (unless you've started dragging).
          if (firstFix && !touched) map.jumpTo({ center: [ll[1], ll[0]] });
          else if (follow && !touched) map.easeTo({ center: [ll[1], ll[0]], duration: 800 });
          if (moved) drawList();
        }
      }, function () {}, { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
    }).catch(function () { close(); A.toast("Couldn't load the 3D map", "Showing the nearby list instead."); if (A.openRadar) A.openRadar(); });
  }
  function close() {
    el.hidden = true; document.body.classList.remove("v3-open"); stopCompass();
    if (watch !== null && navigator.geolocation) navigator.geolocation.clearWatch(watch); watch = null;
    markers = []; me = null; pos = null;
    if (lookTimer) { clearInterval(lookTimer); lookTimer = null; }
    if (cvTimer) { clearInterval(cvTimer); cvTimer = null; } cvMk = {};
    el.querySelectorAll(".v3-lookimg").forEach(function (i) { i.remove(); }); looks = []; turfsOn = true;
    if (map) { try { map.remove(); } catch (er) {} map = null; }   // free the phone's graphics memory
  }
  el.addEventListener("click", function (e) {
    if (e.target.closest("[data-v3-x]")) { close(); return; }
    var pk = e.target.closest("[data-v3-pick]");
    if (pk) {
      var box = q("#v3-pick"), v = pk.dataset.v3Pick; box.hidden = true;
      if (v !== "x" && box._list && box._list[+v]) { var cid = box._list[+v].id, cti = box._list[+v].ti; close(); setTimeout(function () { if (!(cti != null && A.focusTurf && A.focusTurf(cti))) A.focusCrew(cid); }, 150); }
      return;
    }
    var f = e.target.closest("[data-v3-f]"); if (f) { filter = f.dataset.v3F; if (map) { drawPins(); drawList(); turfsShown(filter === "all" || filter === "crew"); } return; }
    if (e.target.closest("[data-v3-list]")) { q("#v3-sheet").classList.toggle("open"); return; }
    if (e.target.closest("[data-v3-warn]")) { q("#v3-warn").hidden = true; try { localStorage.setItem("sa:v3warn", "1"); } catch (er) {} return; }
    var rw = e.target.closest("[data-v3-row]");
    if (rw) {   // fly to it in 3D (tap its pin to open the details)
      var r = rows[+rw.dataset.v3Row]; if (!r || !map) return;
      q("#v3-sheet").classList.remove("open");
      if (follow) { follow = false; hint(); }
      map.flyTo({ center: [r.it.at[1], r.it.at[0]], zoom: 16.5, pitch: 62, duration: 1400 });
      return;
    }
    if (e.target.closest("[data-v3-follow]")) {
      if (heading === null && needPerm()) {
        DeviceOrientationEvent.requestPermission().then(function () { stopCompass(); startCompass(); follow = true; hint(); }).catch(function () {});
        return;
      }
      follow = !follow; if (follow) touched = false; if (follow && map) { map.easeTo(pos ? { center: [pos[1], pos[0]], pitch: 62, duration: 600 } : { pitch: 62, duration: 400 }); if (!raf) raf = requestAnimationFrame(tick); } hint();
    }
  });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !el.hidden) close(); });
  window.SA_3D = { open: open, close: close };
})();
