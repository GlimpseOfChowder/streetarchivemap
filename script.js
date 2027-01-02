/* =====================================================================
   STREET ARCHIVE — app logic
   Data: everything live comes from the Supabase database (js/backend.js,
   settings in js/config.js). data/crews.js + data/events.js are optional
   hand-written extras. Rows from the database are tagged _src: "sheet" —
   an old name from the Google Sheet days; it just means "from the database".
   Hosted free on GitHub Pages.
   ===================================================================== */
(function () {
  "use strict";
  // Dec 27: this file's version. If a saved (older) page loaded a newer script.js, reload once so page + script match.
  var BUILD = "20270102e";
  (function () {
    var tag = document.querySelector("script[src*='script.js?v=']"), v = tag && (tag.getAttribute("src").match(/[?&]v=(\w+)/) || [])[1];
    try {
      if (v && v !== BUILD && !sessionStorage.getItem("sa-vfix")) { sessionStorage.setItem("sa-vfix", "1"); location.reload(); }
      else if (v === BUILD) sessionStorage.removeItem("sa-vfix");
    } catch (e) {}
  })();

  /* ---------------- load the map data from Supabase (js/backend.js) ----------------
     Waits up to ~6 s; if the database is slow or down we use the last copy saved
     in this browser, then the built-in data files only. */
  var BOOT_CFG = window.SA_CONFIG || {};
  var BE = window.SA_BACKEND;          // null = no database configured
  var API = BE ? "supabase" : "";
  function cacheGet() { try { return JSON.parse(localStorage.getItem("sa:remote") || "null"); } catch (e) { return null; } }
  function cacheSet(d) {
    try { d._at = Date.now(); d._uid = BE && BE.user ? ((BE.user() || {}).id || "") : ""; localStorage.setItem("sa:remote", JSON.stringify(d)); localStorage.removeItem("sa:dirty"); } catch (e) {}
  }
  // Dec 16: reopening / refreshing within 2 minutes reuses the saved copy instead of asking the database again (fewer requests + log lines).
  // Not when someone else signed in, or after this browser changed anything (backend.js marks "sa:dirty").
  // Dec 28: 🪫 "Save data" mode (update-93). Marc switches it on in Admin → Goal bar only if we're near the free limits.
  // The switch arrives with the goal bar (every ~10 min) and is saved here; it applies from the next time the app opens.
  var SD_ADMIN = false;   // true while the admin panel is open: admins always see real photos when reviewing
  var SAVE_DATA = false; try { SAVE_DATA = localStorage.getItem("sa:saveData") === "1"; } catch (e) {}
  function cacheFresh(uid) {
    var c = cacheGet(), dirty = false; try { dirty = !!localStorage.getItem("sa:dirty"); } catch (e) {}
    return c && !dirty && c._at && Date.now() - c._at < (SAVE_DATA ? 10 : 2) * 60 * 1000 && c._uid === uid && Array.isArray(c.events) ? c : null;
  }
  var started = false;
  function go(remote, note) {
    if (started) return; started = true;
    var b = document.getElementById("boot"); if (b) { b.classList.add("done"); setTimeout(function () { b.remove(); }, 400); }
    start(remote || { crews: [], events: [] }, note);
  }
  if (!API) go(null);
  else {
    var timer = setTimeout(function () { var c = cacheGet(); go(c, c ? "Showing saved data — live list is slow to load." : "Couldn't load submitted meets right now."); }, 6000);
    BE.ready.then(function () {
      var fresh = cacheFresh(BE.user ? ((BE.user() || {}).id || "") : "");
      if (fresh) { clearTimeout(timer); go(fresh); return; }
      return BE.load().then(function (d) {
        if (!d || !Array.isArray(d.events)) throw new Error("bad data");
        cacheSet(d); clearTimeout(timer); go(d);
      });
    }).catch(function () { clearTimeout(timer); var c = cacheGet(); go(c, c ? "Offline — showing saved data." : ""); });
  }

  function start(REMOTE, bootNote) {
  var CFG = window.SA_CONFIG || {};
  var MAX_TURF_KM = 7;   // biggest turf circle (km radius) — matches the top tier below and turf_km() in the database
  // Turf size grows with the crew (update-20: the database sets it from the active member count).
  var TURF_TIERS = [[51, 7], [41, 5], [33, 4], [25, 3], [17, 2], [13, 1.5], [10, 1.1], [6, 0.8], [0, 0.5]];   // update-60   // [members at least, km]
  function turfKm(n) { for (var i = 0; i < TURF_TIERS.length; i++) if ((n || 0) >= TURF_TIERS[i][0]) return TURF_TIERS[i][1]; return 0.5; }
  function nextTier(n) { for (var i = TURF_TIERS.length - 1; i >= 0; i--) if (TURF_TIERS[i][0] > (n || 0)) return TURF_TIERS[i]; return null; }
  // a crew with a fixed turf size (set by Street Archive, update-57) ignores the tiers
  function crewTurfKm(id, n) { var c = crewById[id]; return (c && c.fixedKm) || turfKm(n == null ? MEMBERS_N[id] : n); }
  function turfSizeText(n, isNew, fixed) {
    if (isNew) return "Turf starts at <b>0.5 km</b> and grows as members join: 0.8 km at 6 members, 1.1 km at 10, 1.5 km at 13, 2 km at 17, 3 km at 25, 4 km at 33, 5 km at 41, 7 km at 51.";
    if (fixed) return "Turf size: <b>" + fixed + " km</b>.";
    var nx = nextTier(n);
    return "Turf size: <b>" + turfKm(n) + " km</b> with " + n + " member" + (n === 1 ? "" : "s") + "." +
      (nx ? " Grows to " + nx[1] + " km at " + nx[0] + " members." : " That's the biggest turf there is 🏆");
  }
  // Opened from the Google Play app? (Play's rules don't allow tip links inside it.) Remembered for this visit only.
  var IN_PLAY_APP = false;
  try {
    if (/^android-app:\/\/com\.streetarchivemap\.app/i.test(document.referrer || "")) sessionStorage.setItem("sa:play", "1");
    IN_PLAY_APP = sessionStorage.getItem("sa:play") === "1";
  } catch (e) {}
  // "Keep Street Archive alive" goal bar. Hidden for everyone until this is true (planned for January).
  // To preview it before then, open the site with #goaltest once, e.g. https://streetarchivemap.com/#goaltest (remembered in localStorage "sa-goaltest").
  var GOAL_BAR_LIVE = Date.now() >= Date.parse("2026-12-24T00:00:00+08:00");   // Dec 24: switched on early for the holidays (was planned for Jan 1, 2027)
  // Media people + album links (update 34). Turn on ONLY after supabase/update-34-media.sql has been run.
  // Preview on one device first: open the site with #mediatest (remembered in localStorage "sa-mediatest"); #mediatestoff ends it.
  var MEDIA_LIVE = true;    // switched on Dec 4, 2026 (v20261204f)
  var MEDIA_ON = MEDIA_LIVE;
  try {
    if (/mediatestoff/.test(location.hash)) localStorage.removeItem("sa-mediatest");
    else if (/mediatest/.test(location.hash)) localStorage.setItem("sa-mediatest", "1");
    MEDIA_ON = MEDIA_LIVE || localStorage.getItem("sa-mediatest") === "1";
  } catch (e) {}
  window.SA_MEDIA = MEDIA_ON;   // js/backend.js only asks for the media columns when this is on
  var TIP_SHOWN = false;      // set by the tip block at the bottom: tip link allowed here (not in the Play app)
  var goalApply = null;       // set by the goal bar block at the bottom; the Admin "Goal" box uses it to refresh the bar
  function peso(n) { return "₱" + Number(n || 0).toLocaleString("en-US"); }
  var CREWS = mergeById((window.SA_CREWS || []).slice(), (REMOTE.crews || []).map(remoteCrew).filter(Boolean));
  var RAW_EVENTS = mergeById((window.SA_EVENTS || []).slice(), (REMOTE.events || []).map(remoteEvent).filter(Boolean));
  var PLACES = (REMOTE.places || []).map(remotePlace).filter(Boolean);

  // Local data files win if the same id exists in both places.
  function mergeById(local, remote) {
    var ids = {}; local.forEach(function (x) { ids[x.id] = 1; });
    return local.concat(remote.filter(function (x) { return x.id && !ids[x.id]; }));
  }
  function num(v) { var n = parseFloat(v); return isFinite(n) ? n : null; }
  function str(v) { return v == null ? "" : String(v).trim(); }
  function goodLogo(v) { v = str(v); return /^https:\/\//i.test(v) || /^club_logos\/[\w.\-]+$/i.test(v) ? v : ""; }
  // Small copy of an uploaded photo ("-t.jpg", update 28). Anything else (Google photos, club_logos/) is left alone.
  // Car photos use the lighter "-s.jpg" (update-58); if it isn't there yet, the error handler below tries "-t.jpg", then the full photo.
  var SD_AV = "data:image/svg+xml," + encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 40'><rect width='40' height='40' fill='#262c38'/><circle cx='20' cy='15' r='7' fill='#4a5263'/><path d='M7 37c2-8 8-11 13-11s11 3 13 11z' fill='#4a5263'/></svg>");
  var SD_CAR = "data:image/svg+xml," + encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 160 100'><rect width='160' height='100' fill='#1a1f29'/><text x='80' y='60' font-size='30' text-anchor='middle'>📷</text></svg>");
  if (SAVE_DATA) document.addEventListener("click", function (ev) {   // save-data mode: tap a 📷 placeholder to load that one car photo
    var im = ev.target && ev.target.closest && ev.target.closest("img"), src = im && im.getAttribute("src") || "";
    if (src.indexOf(SD_CAR + "#") !== 0) return;
    ev.preventDefault(); ev.stopPropagation(); im.src = decodeURIComponent(src.slice(SD_CAR.length + 1));
  }, true);
  function thumb(u) {
    u = str(u);
    if (SAVE_DATA && !SD_ADMIN && /\/storage\/v1\/object\/public\/avatars\//i.test(u)) return SD_AV;   // save-data mode: no profile photos in lists
    if (SAVE_DATA && !SD_ADMIN && /\/storage\/v1\/object\/public\/cars\//i.test(u)) return SD_CAR + "#" + encodeURIComponent(/-[ts]\.jpg$/i.test(u) ? u : u.replace(/\.jpg$/i, "-s.jpg"));   // ...car photos load on tap
    if (!/\/storage\/v1\/object\/public\/(cars|avatars)\/.+\.jpg$/i.test(u) || /-[ts]\.jpg$/i.test(u)) return u;
    return u.replace(/\.jpg$/i, /\/public\/cars\//i.test(u) ? "-s.jpg" : "-t.jpg");
  }
  // If a small copy doesn't exist yet (older uploads), quietly fall back to the full photo.
  document.addEventListener("error", function (e) {
    var t = e.target;
    if (!t || t.tagName !== "IMG" || t.dataset.full) return;
    var m = /^(.+\/storage\/v1\/object\/public\/(?:cars|avatars)\/.+)-([ts])\.jpg$/i.exec(t.getAttribute("src") || "");
    if (!m) return;
    e.stopImmediatePropagation(); e.stopPropagation();
    if (m[2].toLowerCase() === "s") { t.src = m[1] + "-t.jpg"; return; }   // light copy missing → older small copy
    t.dataset.full = "1"; t.src = m[1] + ".jpg";
  }, true);
  function remoteCrew(r) {
    var lat = num(r.lat), lng = num(r.lng);
    if (!str(r.id) || !str(r.name) || lat === null || lng === null) return null;
    var logo = str(r.logo);
    if (logo && !/^https?:/i.test(logo) && !/^club_logos\//.test(logo)) logo = "club_logos/" + logo;
    var links = (Array.isArray(r.links) && r.links.length ? r.links : [r.link]).map(str).filter(Boolean).slice(0, 3);
    return { id: str(r.id), name: str(r.name), area: str(r.area), link: str(r.link), links: links, logo: goodLogo(logo),
      color: /^#[0-9a-f]{6}$/i.test(str(r.color)) ? str(r.color) : "#ff3b3b",
      tags: str(r.tags) ? str(r.tags).split(",").map(str).filter(Boolean) : [],
      turf: { center: [lat, lng], radius: Math.round(Math.min(MAX_TURF_KM, num(r.radius_km) || 3) * 1000) }, verified: !!r.verified, fixedKm: num(r.turf_fixed_km) || null, event_optout: !!r.event_optout, event_look: r.event_look || null,
      club: ["car", "motor", "mixed"].indexOf(str(r.club)) > -1 ? str(r.club) : "car",
      about: String(r.about || "").trim(), join_rules: String(r.join_rules || "").trim(), join_mode: ["invite", "closed"].indexOf(r.join_mode) > -1 ? r.join_mode : "open", founded: num(r.founded) || null, _src: "sheet" };   // update-83, update-85
  }
  function splitTags(v) { return str(v) ? str(v).split(",").map(str).filter(Boolean) : []; }
  function remotePlace(r) {
    var lat = num(r.lat), lng = num(r.lng);
    if (!str(r.id) || !str(r.name) || lat === null || lng === null) return null;
    return { id: str(r.id), name: str(r.name), category: str(r.category) || "mechanic",
      tags: splitTags(r.tags).filter(function (t) { return t.indexOf("spot:") !== 0; }),
      feats: splitTags(r.tags).filter(function (t) { return t.indexOf("spot:") === 0; }).map(function (t) { return t.slice(5); }),   // meet-spot features (Dec 9)
      area: str(r.area), phone: str(r.phone), hours: str(r.hours), link: str(r.link), details: str(r.details),
      photo: /^https:\/\//i.test(str(r.photo)) ? str(r.photo) : "", coords: [lat, lng], _src: "sheet" };
  }
  // A meet's convoy route: up to 8 [lat, lng] points (meet-up point, then stops). Ends at the venue.
  function cleanRoutePts(r) {
    if (!Array.isArray(r)) return null;
    var out = r.slice(0, 8).filter(function (p) { return Array.isArray(p) && isFinite(+p[0]) && isFinite(+p[1]) && p[0] !== null && p[1] !== null; })
      .map(function (p) { return [+p[0], +p[1]]; });
    return out.length ? out : null;
  }
  function remoteEvent(r) {
    var lat = num(r.lat), lng = num(r.lng);
    if (!str(r.id) || !str(r.title) || !str(r.start) || lat === null || lng === null) return null;
    return { id: str(r.id), title: str(r.title), type: str(r.type) || "meet", host: str(r.host),
      start: str(r.start), end: str(r.end) || undefined, place: str(r.place), coords: [lat, lng],
      details: str(r.details), link: str(r.link), visibility: str(r.visibility) || "public",
      audience: ["car", "motor"].indexOf(str(r.audience)) > -1 ? str(r.audience) : "all",
      route: cleanRoutePts(r.route),
      routePath: r.routePath && Array.isArray(r.routePath.p) && r.routePath.p.length > 1 ? { p: r.routePath.p.filter(function (q) { return Array.isArray(q) && isFinite(+q[0]) && isFinite(+q[1]); }), km: +r.routePath.km || 0, min: +r.routePath.min || 0 } : null,   // Dec 31: road path (update-97)
      by: str(r.by), by_id: str(r.by_id), by_media: !!r.by_media, _src: "sheet" };
  }
  var TZ = "Asia/Manila";
  var LABEL_ZOOM = 11;

  /* ---------------- helpers ---------------- */
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function safeUrl(u) { return /^https?:\/\//i.test(u || "") ? u : ""; }
  function parseDate(s) {
    if (!s) return null;
    if (!/([zZ]|[+-]\d\d:?\d\d)$/.test(s)) s += "+08:00"; // default to PH time
    var d = new Date(s);
    return isNaN(d) ? null : d;
  }
  var fmtFull = new Intl.DateTimeFormat("en-PH", { timeZone: TZ, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  var fmtTime = new Intl.DateTimeFormat("en-PH", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
  var fmtDay = new Intl.DateTimeFormat("en-PH", { timeZone: TZ, day: "numeric" });
  var fmtMon = new Intl.DateTimeFormat("en-PH", { timeZone: TZ, month: "short" });
  function countdown(ev) {
    var now = Date.now();
    if (isLive(ev)) return "LIVE NOW";
    var ms = ev.startD - now;
    if (ms < 0) return "ended";
    var m = Math.round(ms / 60000), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
    if (d > 0) return "in " + d + "d " + h + "h";
    if (h > 0) return "in " + h + "h " + mm + "m";
    return "in " + mm + "m";
  }
  function km(a, b) {
    var R = 6371, toR = Math.PI / 180;
    var dLat = (b[0] - a[0]) * toR, dLng = (b[1] - a[1]) * toR;
    var x = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * toR) * Math.cos(b[0] * toR) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(x));
  }
  var store = {
    get: function (k, d) { try { var v = localStorage.getItem("sa:" + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem("sa:" + k, JSON.stringify(v)); } catch (e) {} }
  };
  function toast(title, body, ms) {
    var el = document.createElement("div");
    el.className = "toast";
    el.innerHTML = "<b>" + esc(title) + "</b>" + (body ? "<span class='muted'>" + esc(body) + "</span>" : "");
    $("#toasts").appendChild(el);
    setTimeout(function () { el.remove(); }, ms || 4500);
    return el;
  }
  function initials(name) { return name.split(/\s+/).map(function (w) { return w[0]; }).join("").slice(0, 2).toUpperCase(); }

  /* ---------------- data prep ---------------- */
  var GOING = REMOTE.going || {};   // meet id -> how many are pulling up
  var crewById = {};
  CREWS.forEach(function (c) { crewById[c.id] = c; c.color = c.color || "#ffd400"; });
  // Crew Plus (update-31): cosmetic look while it's paid up — never changes turf size or ranking
  var PLUS_STYLES = { neon: "Neon glow", carbon: "Carbon fiber", checker: "Checkered flag", twotone: "Two-tone", burnout: "Burnout",
                      smoke: "Smoke Show", tacho: "Tachometer", stripes: "Racing Stripes", underglow: "Underglow", chameleon: "Chameleon" };   // last 5 = update-59
  var LOOK_N = Object.keys(PLUS_STYLES).length;   // the 10 regular looks (the ₱499 bundle)
  // Premium looks (update-66): sold one by one, NOT in the ₱499 bundle and NOT unlocked by the ₱149 monthly. Crews only.
  var PREMIUM = { emerald: 299, cosmic: 299, academy: 299, thunder: 299, shield: 299, portal: 299 };
  PLUS_STYLES.emerald = "Steel Sovereign";
  PLUS_STYLES.cosmic = "Cosmic Blue"; PLUS_STYLES.academy = "Gold Academy";   // update-69/70 event looks
  PLUS_STYLES.thunder = "Thunder Strike"; PLUS_STYLES.shield = "Force Field"; PLUS_STYLES.portal = "Mystic Portal";
  var EVENT_LOOKS = ["emerald", "cosmic", "academy", "thunder", "shield", "portal"];
  // 🔥 Ember pack (update-77, Dec 22): premium crew look 'ember' (₱299, own forever), on sale from Mon Dec 28, 6 AM Manila.
  // Members of a crew that owns it also get the Shattered World map skin. Not an event look, not in the event bundle.
  // Add ?embersale=1 to the address to test the shop before then.
  PREMIUM.ember = 299; PLUS_STYLES.ember = "Ember";
  var EMBER_SALE = /[?&]embersale=1\b/.test(location.search) || Date.now() >= Date.parse("2026-12-28T06:00:00+08:00");
  // 🎮 Free Roam pack (update-86, Dec 24): map skin 3 "Free Roam" — free to CLAIM Dec 25 – Jan 1 (Manila), kept forever (user_skins);
  // turf look "freeroam" — Hot Zone siren sweep every day, blocky Territory zone on the crew's meet day — free TRIAL for any crew's
  // leaders until Jan 2, 00:00 (crew_trial_looks). Not in PLUS_STYLES (so it never shows in the regular shop lists).
  // ?frclaim=1 shows the claim card any time (the database still enforces the dates).
  // 🛠 Custom Shop (update-89, Dec 27): 10 shape looks drawn inside the turf. ₱349 each, ₱799 for all 10 (minus singles already paid).
  // Not in the monthly, not on profiles. Shown in the shop from CS_SALE (date set below, or ?customshop=1 to test); crews that own one always see it.
  var SHAPES = { circuit: "Circuit", plate: "Plate", tagged: "Tagged", badge: "Badge", hive: "Hive", pitcrew: "Pit Crew", drift: "Drift", tread: "Tread", parking: "Parking Lot", turbo: "Turbo" };
  var SHAPE_ICON = { circuit: "🏁", plate: "🔖", tagged: "🎨", badge: "🛡", hive: "⬡", pitcrew: "⚙️", drift: "💨", tread: "🛞", parking: "🅿️", turbo: "🌀" };
  var CS_ONE = 349, CS_ALL = 799;
  var SHAPE_TEST = (location.search.match(/[?&]shapetest=(\w+)/) || [])[1];   // test: every crew's own turf wears this shape, on this device only
  var CS_SALE = true;   // Dec 27: Custom Shop is open (was ?customshop=1 only while testing)
  Object.keys(SHAPES).forEach(function (k) { PLUS_STYLES[k] = SHAPES[k]; PREMIUM[k] = CS_ONE; });
  var FR_END = Date.parse("2027-01-05T00:00:00+08:00");   // Dec 31 (update-96): free period extended to the end of Monday, Jan 4 (was Jan 2, 00:00)
  // On sale from Jan 2 (update-87): crews ₱299 (own forever, members get the map), a person ₱99 for the map only. ?frsale=1 = test the shop.
  PREMIUM.freeroam = 299; PLUS_STYLES.freeroam = "Free Roam";
  var FR_SALE = /[?&]frsale=1\b/.test(location.search) || Date.now() >= FR_END;
  var FR_CLAIM_OPEN = /[?&]frclaim=1\b/.test(location.search) || (Date.now() >= Date.parse("2026-12-25T00:00:00+08:00") && Date.now() < FR_END);
  var FR_TRIAL = Date.now() < FR_END;
  var TRIAL = {};
  if (FR_TRIAL) (REMOTE.trials || []).forEach(function (x) { if (crewById[x.crew_id] && x.style === "freeroam") TRIAL[x.crew_id] = "freeroam"; });
  var MYSKINS = {};
  var PP_GROUP = null;   // Dec 27: which group the preview bar shows
  var PP_MEET = false;   // Dec 27: the preview bar's "Meet day" toggle (Free Roam + Custom Shop shapes)
  var FR_PREVIEW_MEET = false;   // Dec 26: true only while "👀 Preview meet day" draws the preview
  var FR_SKIN_TEST = /[?&]frskin=1\b/.test(location.search), FR_MEET_TEST = /[?&]frmeet=1\b/.test(location.search);   // tests: ?frskin=1 shows the map, ?frmeet=1 = every crew has a meet today
  function frMeetDay(id) {   // the crew hosts a meet today (Manila date) or one is happening now
    if (FR_MEET_TEST) return true;
    var day = function (t) { return new Date(t + 8 * 36e5).toISOString().slice(0, 10); }, today = day(Date.now());
    return EVENTS.some(function (e) { return e.host === id && (isLive(e) || day(e.startD.getTime()) === today); });
  }
  var EV_BUNDLE = function () { return Date.now() < Date.parse("2026-12-21T06:00:00+08:00") ? 499 : 999; };   // all 6 event looks (update-70)   // renamed from "Iron Emerald" (Dec 17); the id stays "emerald"
  function regLooks(l) { return (l || []).filter(function (k) { return !PREMIUM[k]; }); }
  function lookOpen(c, k) { return !!(c && c.plus && ((c.plus.monthly && !PREMIUM[k]) || (c.plus.owned || PLUS_OWNED[c.id] || []).indexOf(k) > -1)); }
  // 🟢 Iron & Emerald weekend (Dec 16–20, 2026): every turf wears the new Iron Emerald look for free,
  // switching itself off Monday Dec 21, 6 AM Manila. Add ?emerald=1 to the address to preview it any time.
  var EVENT_EMERALD = (function () {
    var n = Date.now();
    return /[?&]emerald=1\b/.test(location.search) || (n >= Date.parse("2026-12-16T00:00:00+08:00") && n < Date.parse("2026-12-21T06:00:00+08:00"));
  })();
  // Event looks leave the shop when the event ends (Dec 21, 6 AM). Crews that own one still see and wear it.
  // To sell them again later: move this date, or add ?evsale=1 to the address to test.
  var EV_SALE = /[?&]evsale=1\b/.test(location.search) || Date.now() < Date.parse("2026-12-21T06:00:00+08:00");
  function lookShown(k, c) { return !PREMIUM[k] || (k === "ember" || k === "freeroam" || SHAPES[k] ? false : EV_SALE) || !!(c && plusOwned(c.id).indexOf(k) > -1); }
  function sharedEvPicks(list) {   // the different event looks picked by the crews on a shared turf (none if anyone opted out)
    if (!list.every(function (c) { return !c.event_optout; })) return [];
    return list.map(function (c) { return EVENT_LOOKS.indexOf(c.event_look) > -1 ? c.event_look : null; }).filter(function (k, i, a) { return k && a.indexOf(k) === i; });
  }
  var EV_CYCLE = [], evCycleTimer = null;
  function evCycleAdd(shape, styles) {   // "take turns": swap the shared turf's look every few seconds with a quick fade
    EV_CYCLE.push({ shape: shape, styles: styles, n: 0 });
    if (evCycleTimer) return;
    evCycleTimer = setInterval(function () {
      if (document.hidden) return;
      EV_CYCLE.forEach(function (e) {
        var el = e.shape._path; if (!el) return;
        var from = e.styles[e.n % e.styles.length]; e.n++; var to = e.styles[e.n % e.styles.length];
        el.style.transition = "opacity .35s"; el.style.opacity = "0.15";
        setTimeout(function () {
          var st = Object.assign({ dashArray: null }, to); delete st.className;
          e.shape.setStyle(st);
          (from.className || "").split(" ").forEach(function (k) { if (k) el.classList.remove(k); });
          (to.className || "").split(" ").forEach(function (k) { if (k) el.classList.add(k); });
          el.style.opacity = "";
        }, 350);
      });
    }, 4500);
  }
  function sharedEvLook(list) {   // Dec 17: a shared turf wears the look its crews picked — if only one picked, or they agree; different picks = Steel Sovereign; anyone opted out = no event look
    if (!list.every(function (c) { return !c.event_optout; })) return null;
    var picks = list.map(function (c) { return EVENT_LOOKS.indexOf(c.event_look) > -1 ? c.event_look : null; }).filter(function (k, i, a) { return k && a.indexOf(k) === i; });
    return picks.length === 1 ? picks[0] : "emerald";
  }
  function evLookOf(c) { return !c || c.event_optout ? null : (EVENT_LOOKS.indexOf(c.event_look) > -1 ? c.event_look : "emerald"); }
  var TWO_COLOR = { twotone: 1, stripes: 1, underglow: 1 };   // looks that use the second colour (Underglow = the glow colour)
  // Owned looks (update-42): ₱249 per look / ₱499 all looks, forever. A monthly (₱149) unlocks every look until monthly_until.
  var PLUS_OWNED = {};
  (REMOTE.plus_looks || []).forEach(function (l) { if (PLUS_STYLES[l.style]) (PLUS_OWNED[l.crew_id] = PLUS_OWNED[l.crew_id] || []).push(l.style); });
  (REMOTE.plus || []).forEach(function (p) {
    var c = crewById[p.crew_id], until = new Date(p.plus_until), mu = p.monthly_until ? new Date(p.monthly_until) : null;
    if (!c || !PLUS_STYLES[p.style] || !until || until.getTime() <= Date.now()) return;
    var owned = PLUS_OWNED[p.crew_id] || [], monthly = !!(mu && mu.getTime() > Date.now());
    if (p.monthly_until === undefined) monthly = until.getFullYear() < 2900;   // page cached before update-42
    var style = monthly || owned.indexOf(p.style) > -1 || !owned.length ? p.style : owned[0];   // monthly ended: fall back to a look they own
    c.plus = { style: style, color2: /^#[0-9a-f]{6}$/i.test(p.color2 || "") ? p.color2 : "#7c5cff", until: until,
               owned: owned, monthly: monthly, monthlyUntil: monthly ? (mu || until) : null };
  });
  // Profile looks (update-46): a person's avatar with their ring + their name in the look's style
  function mavHtml(cls, avatar, name, look) {
    var m = "<span class='mav " + (cls || "") + "'>" + (avatar ? "<img src='" + esc(thumb(avatar)) + "' alt='' loading='lazy' referrerpolicy='no-referrer'>" : "<b>" + esc(initials(name || "?")) + "</b>") + "</span>";
    if (!look || !PLUS_STYLES[look.style]) return m;
    return "<span class='mav-wrap pring-" + look.style + (cls ? " pw-" + cls : "") + "' style='--c:" + esc(look.c) + ";--c2:" + esc(look.c2) + "'>" + m + "<i class='pring'></i></span>";
  }
  function pnameHtml(name, look) {
    if (!look || !PLUS_STYLES[look.style]) return esc(name);
    return "<span class='pname pname-" + look.style + (look.plain ? " pname-plain" : "") + "' style='--c:" + esc(look.c) + ";--c2:" + esc(look.c2) + "'>" + esc(name) + "</span>";
  }
  function plusBadge(c) { return c && c.plus ? " <span class='plus-badge' title='Crew Plus supporter'>★ Plus</span>" : ""; }
  // which Plus look a crew is wearing, so curious visitors can see what it's called (Dec 4)
  function plusLook(c, st) { st = st || (c && c.plus && c.plus.style); return c && c.plus && PLUS_STYLES[st] ? " <span class='plus-look plus-look-" + st + "'>✦ " + esc(PLUS_STYLES[st]) + " turf</span>" : ""; }
  // update-44: an extra turf can wear its own look (one the crew owns, or any while a 30-day plan runs); otherwise the main look
  function lookOf(t, c) {
    var s = t && t.look;
    return s && PLUS_STYLES[s] && c && c.plus && lookOpen(c, s) ? s : (c && c.plus ? c.plus.style : undefined);   // Dec 27: crews with no Plus (e.g. a Free Roam trial) don't crash
  }

  var ALL_EVENTS = RAW_EVENTS.map(function (e) {
    var ev = Object.assign({}, e);
    ev.startD = parseDate(e.start);
    ev.endD = parseDate(e.end) || (ev.startD && new Date(ev.startD.getTime() + 4 * 36e5));
    return ev;
  }).filter(function (ev) { return ev.startD && ev.coords; });
  var KEEP_AFTER = 6 * 36e5, PAST_DAYS = 14;
  // on the map + Meets list until 6 h after the meet finished
  var EVENTS = ALL_EVENTS.filter(function (ev) { return ev.endD.getTime() + KEEP_AFTER > Date.now(); })
    .sort(function (a, b) { return a.startD - b.startD; });
  // then under "Past meets" in the list for two weeks (newest first)
  var PAST = ALL_EVENTS.filter(function (ev) { var t = ev.endD.getTime() + KEEP_AFTER; return t <= Date.now() && t > Date.now() - PAST_DAYS * 864e5; })
    .sort(function (a, b) { return b.startD - a.startD; });
  var eventById = {};
  EVENTS.concat(PAST).forEach(function (e) { eventById[e.id] = e; });
  function isLive(ev) { var n = Date.now(); return ev.startD <= n && n <= ev.endD; }

  /* ---------------- photo viewer (Dec 14): tap a profile photo, ride photo or shop photo to see it full-screen ----------------
     Lists keep showing the small thumbnail; the full photo (already stored, max 1280 px) loads only when tapped and is
     cached by the phone for a year, so nothing new is stored and data use stays small. */
  var ZOOM_SEL = ".car-card img, .prof-head .mav img, .pop-photo img";
  function fullSrc(u) {
    u = String(u || "");
    if (/\/storage\/v1\/object\/public\/(cars|avatars|places)\/.+-t\.jpg$/i.test(u)) return u.replace(/-t\.jpg$/i, ".jpg");
    if (/googleusercontent\.com\//.test(u)) return u.replace(/=s\d+(-c)?$/, "=s800-c");   // Google profile pictures: ask Google for a bigger size
    return u;
  }
  var LB = null;
  function lbShow(list, i) {
    if (!LB) {
      LB = document.createElement("div"); LB.className = "lb"; LB.hidden = true;
      LB.innerHTML = "<button type='button' class='lb-x' aria-label='Close'>×</button><button type='button' class='lb-nav lb-prev' aria-label='Previous'>‹</button>" +
        "<img class='lb-img' alt=''><button type='button' class='lb-nav lb-next' aria-label='Next'>›</button><div class='lb-cap'></div><div class='lb-n'></div>";
      document.body.appendChild(LB);
      LB.addEventListener("click", function (e) {
        if (e.target.closest(".lb-prev")) return lbStep(-1);
        if (e.target.closest(".lb-next")) return lbStep(1);
        if (e.target.classList.contains("lb-img") && LB._list.length > 1) return;   // tapping the photo itself does nothing when there are more
        lbClose();
      });
      var tx = null;
      LB.addEventListener("touchstart", function (e) { tx = e.touches.length === 1 ? e.touches[0].clientX : null; }, { passive: true });
      LB.addEventListener("touchend", function (e) {
        if (tx === null) return; var dx = e.changedTouches[0].clientX - tx; tx = null;
        if (Math.abs(dx) > 50) lbStep(dx < 0 ? 1 : -1);
      }, { passive: true });
      document.addEventListener("keydown", function (e) {
        if (!LB || LB.hidden) return;
        if (e.key === "Escape") lbClose(); else if (e.key === "ArrowLeft") lbStep(-1); else if (e.key === "ArrowRight") lbStep(1);
      });
    }
    LB._list = list; LB._i = i; lbRender(); LB.hidden = false; document.body.classList.add("lb-open");
  }
  function lbRender() {
    var it = LB._list[LB._i], img = LB.querySelector(".lb-img"), many = LB._list.length > 1;
    img.classList.add("lb-loading"); img.src = it.thumb;   // the small copy shows at once (already on the phone)...
    var full = new Image(); full.onload = function () { if (LB._list[LB._i] === it) { img.src = it.full; img.classList.remove("lb-loading"); } };
    full.onerror = function () { img.classList.remove("lb-loading"); };
    full.src = it.full;                                     // ...then swaps to the sharp one
    LB.querySelector(".lb-cap").textContent = it.cap || "";
    LB.querySelector(".lb-n").textContent = many ? (LB._i + 1) + " / " + LB._list.length : "";
    LB.querySelector(".lb-prev").hidden = !many; LB.querySelector(".lb-next").hidden = !many;
  }
  function lbStep(d) { if (!LB || LB._list.length < 2) return; LB._i = (LB._i + d + LB._list.length) % LB._list.length; lbRender(); }
  function lbClose() { if (!LB) return; LB.hidden = true; LB.querySelector(".lb-img").removeAttribute("src"); document.body.classList.remove("lb-open"); }
  document.addEventListener("click", function (e) {
    var im = e.target.closest && e.target.closest(ZOOM_SEL); if (!im || !im.getAttribute("src")) return;
    if (im.closest("a[href]") || im.closest("[data-profile]")) return;   // links keep their own action
    e.preventDefault(); e.stopPropagation();
    var garage = im.closest(".garage"), imgs = garage ? Array.prototype.slice.call(garage.querySelectorAll(".car-card img[src]")).filter(function (x) { return !x.closest("[hidden]"); }) : [im];
    var list = imgs.map(function (x) {
      var card = x.closest(".car-card"), cap = card ? (card.querySelector(".car-meta b") || {}).textContent : "";
      if (!cap && x.closest(".prof-head")) cap = ((x.closest(".prof-head").querySelector("h2") || {}).textContent || "").trim();
      return { thumb: x.currentSrc || x.src, full: fullSrc(x.getAttribute("data-full") || x.currentSrc || x.src), cap: cap || "" };
    });
    lbShow(list, Math.max(0, imgs.indexOf(im)));
  }, true);

  /* ---------------- 🔥 Respect on rides (update-55, Dec 14) ---------------- */
  function respectBtn(carId, own) {
    return "<button type='button' class='respect' data-respect='" + esc(carId) + "'" + (own ? " data-own='1' title='Respect from others'" : " title='Give respect'") + ">🔥 <b>·</b></button>";
  }
  function fillRespects(root) {
    var bs = $$("[data-respect]", root || document); if (!bs.length || !BE) return;
    var ids = uniqIds(bs.map(function (b) { return b.dataset.respect; }));
    api({ action: "respect_counts", ids: ids }).then(function (r) {
      if (!r || !r.ok) return;
      bs.forEach(function (b) { var c = r.counts[b.dataset.respect] || { n: 0, mine: false }; b.querySelector("b").textContent = c.n; b.classList.toggle("on", c.mine); });
    }).catch(function () {});
  }
  function uniqIds(a) { var seen = {}; return a.filter(function (x) { return x && !seen[x] && (seen[x] = 1); }); }
  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-respect]"); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    if (b.dataset.own) { toast("Respect comes from others", "When people tap 🔥 on your ride, it counts here."); return; }
    if (!BE || !authValid()) { toast("Sign in to give respect"); return; }
    if (b.disabled) return;
    var id = b.dataset.respect, on = !b.classList.contains("on"), all = $$("[data-respect='" + id + "']");
    var n0 = parseInt(b.querySelector("b").textContent, 10) || 0;
    var set = function (st, n) { all.forEach(function (x) { x.classList.toggle("on", st); x.querySelector("b").textContent = n; }); };
    set(on, Math.max(0, n0 + (on ? 1 : -1))); b.disabled = true;
    if (on) { b.classList.remove("pop"); void b.offsetWidth; b.classList.add("pop"); }
    api({ action: on ? "respect_give" : "respect_take", id: id }).then(function (r) {
      if (!r || !r.ok) throw new Error((r && r.error) || "Couldn't save");
    }).catch(function (er) { set(!on, n0); toast("Couldn't save", er.message || ""); }).then(function () { b.disabled = false; });
  });

  /* ---------------- map ---------------- */
  var map = L.map("map", { zoomControl: false, worldCopyJump: true })
    .setView(CFG.center || [15.1, 120.8], CFG.zoom || 9);
  L.control.zoom({ position: "bottomright" }).addTo(map);
  // Dec 20: returning visitors open the map where they last looked (shared links still fly to their crew/meet/place).
  var SAVED_VIEW = null;
  try { SAVED_VIEW = JSON.parse(localStorage.getItem("sa:view") || "null"); } catch (e) {}
  if (SAVED_VIEW && Array.isArray(SAVED_VIEW.c) && isFinite(SAVED_VIEW.c[0]) && isFinite(SAVED_VIEW.c[1]) && isFinite(SAVED_VIEW.z) &&
      Math.abs(SAVED_VIEW.c[0] - 12) < 15 && Math.abs(SAVED_VIEW.c[1] - 122) < 15) {   // only views around the Philippines
    map.setView(SAVED_VIEW.c, Math.max(5, Math.min(17, SAVED_VIEW.z)));
  } else SAVED_VIEW = null;
  var saveViewT = null;
  map.on("moveend", function () {
    clearTimeout(saveViewT);
    saveViewT = setTimeout(function () {
      var c = map.getCenter();
      try { localStorage.setItem("sa:view", JSON.stringify({ c: [+c.lat.toFixed(4), +c.lng.toFixed(4)], z: map.getZoom() })); } catch (e) {}
    }, 800);
  });
  // first visit (no saved view, not from a shared link): point new visitors outside Central Luzon to the 📍 button, once
  if (!SAVED_VIEW && !location.hash) setTimeout(function () {
    try { if (localStorage.getItem("sa:hintLocate")) return; localStorage.setItem("sa:hintLocate", "1"); } catch (e) { return; }
    toast("Not in Central Luzon?", "Tap the locate button on the right (the glowing circle) to jump to your area. The map remembers where you left off.", 9000);
    var lb = document.getElementById("btn-locate"); if (lb) { lb.classList.add("hint-pulse"); setTimeout(function () { lb.classList.remove("hint-pulse"); }, 9000); }
  }, 6500);

  // Basemaps. Night = OpenFreeMap (openfreemap.org: free incl. commercial use, no key, no limits, no account),
  // drawn with MapLibre through the maplibre-gl-leaflet bridge and recoloured below to keep the old CARTO night look.
  // Switched from CARTO on Dec 4, 2026 (CARTO's free commercial tier is only 1M tile requests/month).
  // If MapLibre/OpenFreeMap can't load (offline, no WebGL, service down) Night falls back to Esri's dark grey map.
  // OSM's tile server refuses pages opened straight from disk (file://), so the Street map falls back to Esri there.
  var LOCAL_FILE = location.protocol === "file:";
  var esri = function (path, max) {
    return L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/" + path + "/MapServer/tile/{z}/{y}/{x}",
      { maxZoom: max || 19, attribution: "Tiles &copy; Esri" });
  };
  var OFM_ATTR = '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> &copy; <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';
  var glLibs = null;
  function loadGL() {   // MapLibre + the Leaflet bridge (versioned on unpkg, so sw.js keeps them after the first visit)
    if (glLibs) return glLibs;
    glLibs = new Promise(function (res, rej) {
      var css = document.createElement("link"); css.rel = "stylesheet"; css.href = "https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css";
      document.head.appendChild(css);
      var a = document.createElement("script"); a.src = "https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js";
      a.onerror = rej;
      a.onload = function () {
        var b = document.createElement("script"); b.src = "https://unpkg.com/@maplibre/maplibre-gl-leaflet@0.0.22/leaflet-maplibre-gl.js";
        b.onload = res; b.onerror = rej; document.head.appendChild(b);
      };
      document.head.appendChild(a);
    });
    return glLibs;
  }
  // OpenFreeMap "dark" recoloured to sit close to the old CARTO night map (teal water, grey roads, muted labels)
  var NIGHT_TUNE = { background: "#0d0e11", water: "#1f2b31", waterway: "#2c4250", landuse_residential: "#111216",
    landcover_wood: "#13161a", landuse_park: "#13161a", building: "#16181c", highway_path: "#22262c", highway_minor: "#2a2e35",
    highway_major_casing: "#363a42", highway_major_inner: "#2c3037", highway_major_subtle: "#363a42",
    highway_motorway_casing: "#3e434b", highway_motorway_subtle: "#3e434b", highway_motorway_inner: "#4a5059" };
  function tuneNight(st) {
    (st.layers || []).forEach(function (l) {
      var p = l.paint || (l.paint = {}), c = NIGHT_TUNE[l.id];
      if (c) p[l.type === "background" ? "background-color" : l.type === "fill" ? "fill-color" : "line-color"] = c;
      if (l.type === "symbol" && p["text-color"] !== undefined) {
        p["text-color"] = l.id === "water_name" ? "#4d6a78" : "#8d939c"; p["text-halo-color"] = "#0d0e11";
      }
    });
    return skinOn() ? skinTune(st) : st;
  }
  // 🔥 Shattered World map skin (Dec 22): free for everyone until Mon Dec 28, 6 AM Manila; after that, members of crews
  // that own the Ember pack. Night map only. Anyone can switch it off with the 🔥 button (saved on the device).
  // Add ?skin=1 to the address to preview it any time.
  var SKIN_FREE = /[?&]skin=1\b/.test(location.search) || Date.now() < Date.parse("2026-12-28T06:00:00+08:00");
  // Two skins: 1 = Shattered World · Before (indigo sea, cyan expressways, orange fault lines), 2 = Shattered World · After (black and gold, white expressways)
  var SKINS = {
    1: { name: "Shattered World · Before", icon: "🔥", label: "#d6f6ff", halo: "#071020", waterLabel: "#b9a6ff", seam: "#ff6a00", line: "#ffd24a", country: "#ff6a00",
      tune: { background: "#0b1020", water: "#1a0f3d", waterway: "#3b2a8a", landuse_residential: "#111a2e", landcover_wood: "#111a2e", landuse_park: "#111a2e",
        building: "#18223a", highway_path: "#1f3550", highway_minor: "#1f3550", highway_major_casing: "#0d1a2a", highway_major_inner: "#2f6f8f", highway_major_subtle: "#2f6f8f",
        highway_motorway_casing: "#0d3a4a", highway_motorway_subtle: "#7df9ff", highway_motorway_inner: "#7df9ff" } },
    2: { name: "Shattered World · After", icon: "👑", label: "#f3ead2", halo: "#0b0a07", waterLabel: "#c9a94e", seam: "#f5c542", line: "#fffbea", country: "#f5c542",
      tune: { background: "#0b0a07", water: "#2b2414", waterway: "#3a3220", landuse_residential: "#100f0b", landcover_wood: "#100f0b", landuse_park: "#100f0b",
        building: "#1d1b15", highway_path: "#3a3426", highway_minor: "#3a3426", highway_major_casing: "#1a1711", highway_major_inner: "#9a8148", highway_major_subtle: "#9a8148",
        highway_motorway_casing: "#6b5a2a", highway_motorway_subtle: "#fffaf0", highway_motorway_inner: "#fffaf0" } }
  };
  // 3 = 🎮 Free Roam (update-86): open-world game map — flat greys, white expressways, blue water, no seams. Owned per person.
  SKINS[3] = { name: "Free Roam", icon: "🎮", fr: true, label: "#f2f2f2", halo: "#26292d", waterLabel: "#9cc3e6",
    tune: { background: "#3d434a", water: "#2f5578", waterway: "#2f5578", landuse_residential: "#40464e", landcover_wood: "#4a6a45", landuse_park: "#4a6a45",
      building: "#474d55", highway_path: "#727880", highway_minor: "#727880", highway_major_casing: "#3d434a", highway_major_inner: "#a9aeb4", highway_major_subtle: "#a9aeb4",
      highway_motorway_casing: "#3d434a", highway_motorway_subtle: "#dcdfe2", highway_motorway_inner: "#dcdfe2" } };
  var NIGHT_GL = null, NIGHT_RAW = null, skinShown = null, SKIN_TRY = false;   // SKIN_TRY: "Preview the map" in the Ember pack card
  (function () {   // Jan 1: a map preview from last visit ends on reload — put back the map look the person had before
    var sp = store.get("skinPrev", null);
    if (sp !== null) { store.set("skin", sp); try { localStorage.removeItem("sa:skinPrev"); } catch (e) {} }
  })();
  function skinAvailSW() {   // Shattered World (1 + 2)
    if (SKIN_FREE || SKIN_TRY) return true;
    return Object.keys(MY || {}).some(function (id) { return memberOf(id) && plusOwned(id).indexOf("ember") > -1; });
  }
  function skinAvail(k) {   // no k = any skin at all
    if (k === 3) return !!MYSKINS.freeroam || FR_SKIN_TEST || Object.keys(MY || {}).some(function (id) { return memberOf(id) && plusOwned(id).indexOf("freeroam") > -1; });   // claimed / bought, or your crew owns the pack
    if (k) return skinAvailSW();
    return skinAvailSW() || skinAvail(3);
  }
  function skinList() { return [1, 2, 3].filter(function (k) { return skinAvail(k); }); }
  function skinPick() {   // 1, 2, 3, or 0 = off
    var v = store.get("skin", 1);
    if (v === 0) return 0;
    if (SKINS[v] && skinAvail(v)) return v;
    return skinList()[0] || 0;
  }
  function skinOn() { return skinAvail() ? skinPick() : 0; }
  function skinTune(st) {   // recolour the night map; province borders become glowing seams
    var K = SKINS[skinOn()], ls = st.layers || [], bi = -1;
    ls.forEach(function (l, i) {
      var p = l.paint || (l.paint = {}), c = K.tune[l.id];
      if (c) p[l.type === "background" ? "background-color" : l.type === "fill" ? "fill-color" : "line-color"] = c;
      if (l.type === "symbol" && p["text-color"] !== undefined) { p["text-color"] = l.id === "water_name" ? K.waterLabel : K.label; p["text-halo-color"] = K.halo; }
      if (K.fr) {   // Free Roam: thin dashed grey borders, grey rail/airport lines, no glowing seams
        if (l.type === "line" && /railway|aeroway/.test(l.id)) p["line-color"] = "#5a6068";
        if (/^boundary/.test(l.id)) { p["line-color"] = "#8a9096"; p["line-width"] = 1; p["line-dasharray"] = [3, 2]; p["line-opacity"] = 0.8; }
        return;
      }
      if (l.id === "boundary_state") { bi = i; p["line-color"] = K.line; p["line-width"] = ["interpolate", ["linear"], ["zoom"], 5, 1.5, 10, 3, 14, 4]; p["line-dasharray"] = [3, 1.5]; p["line-opacity"] = 1; }
      if (/^boundary_country/.test(l.id)) { p["line-color"] = K.country; p["line-width"] = 3; }
    });
    if (bi > -1) {
      var b = ls[bi], seam = { id: "seam_glow", type: "line", source: b.source, "source-layer": b["source-layer"], layout: { "line-join": "round", "line-cap": "round" },
        paint: { "line-color": K.seam, "line-width": ["interpolate", ["linear"], ["zoom"], 5, 6, 10, 16, 14, 24], "line-blur": ["interpolate", ["linear"], ["zoom"], 5, 5, 10, 12], "line-opacity": 0.6 } };
      if (b.filter) seam.filter = b.filter; if (b.minzoom != null) seam.minzoom = b.minzoom;
      ls.splice(bi, 0, seam);
    }
    return st;
  }
  function skinSync() {
    var avail = skinAvail(), on = avail ? skinPick() : 0, b = $("#btn-skin");
    if (b) { b.hidden = !avail; b.classList.toggle("active", !!on); b.setAttribute("aria-pressed", on ? "true" : "false");
      b.title = "Map look: " + (on ? SKINS[on].name : "normal") + " (tap to change)"; b.firstElementChild.textContent = SKINS[on || skinList()[0] || 1].icon; }
    var night = BASEMAPS[baseIdx] && BASEMAPS[baseIdx].cls === "style-night", ct = map.getContainer();
    ct.classList.toggle("skin-on", !!on && on !== 3 && night); ct.classList.toggle("skin-gold", on === 2 && night); ct.classList.toggle("skin-fr", on === 3 && night);
    if (NIGHT_GL && NIGHT_RAW && skinShown !== on) {
      // Jan 1 fix: also keep the layer's own style option current — Leaflet rebuilds the night map from it every time you
      // switch back to Night (🗺 button), which used to bring back the look it started with (e.g. Free Roam → plain dark).
      try { var ns = tuneNight(JSON.parse(NIGHT_RAW)); NIGHT_GL.options.style = ns; var mm = NIGHT_GL.getMaplibreMap(); if (mm) { mm.setStyle(ns); skinShown = on; } } catch (e) {}
    }
  }
  function nightLayer() {
    var g = L.layerGroup(), done = false;
    function fallback() { if (done) return; done = true; g.addLayer(esri("Canvas/World_Dark_Gray_Base", 16)); g.addLayer(esri("Canvas/World_Dark_Gray_Reference", 16)); }
    if (LOCAL_FILE) { fallback(); return g; }
    g.on("add", function () {
      if (done || g._busy) return;
      g._busy = true;
      loadGL().then(function () {
        return fetch("https://tiles.openfreemap.org/styles/dark").then(function (r) { if (!r.ok) throw new Error("style"); return r.json(); });
      }).then(function (st) {
        if (done) return;
        NIGHT_RAW = JSON.stringify(st); skinShown = skinOn();
        var gl = L.maplibreGL({ style: tuneNight(st), attribution: OFM_ATTR });
        g.addLayer(gl);   // throws here if the device has no WebGL
        NIGHT_GL = gl; done = true; skinSync();
        gl.on("add", function () { skinShown = null; setTimeout(skinSync, 0); });   // Jan 1: re-check the look whenever Night comes back
      }).catch(function () { glLibs = null; fallback(); }).then(function () { g._busy = false; });
    });
    return g;
  }
  var BASEMAPS = [
    { name: "Night", cls: "style-night", layer: nightLayer() },
    { name: "Street", cls: "", layer: LOCAL_FILE
        ? esri("World_Street_Map")
        : L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
            maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' }) },
    { name: "Satellite", cls: "", layer: esri("World_Imagery") }
  ];
  var baseIdx = store.get("basemap", 0) % BASEMAPS.length;
  function setBase(i, announce) {
    BASEMAPS.forEach(function (b) { if (map.hasLayer(b.layer)) map.removeLayer(b.layer); });
    baseIdx = i;
    BASEMAPS[i].layer.addTo(map);
    map.getContainer().classList.toggle("style-night", BASEMAPS[i].cls === "style-night");
    store.set("basemap", i);
    if (announce) {
      var n = $("#layer-name"); n.textContent = BASEMAPS[i].name; n.classList.add("show");
      clearTimeout(setBase.t); setBase.t = setTimeout(function () { n.classList.remove("show"); }, 1200);
    }
  }
  setBase(baseIdx);
  $("#btn-layer").onclick = function () { setBase((baseIdx + 1) % BASEMAPS.length, true); skinSync(); };
  $("#btn-skin").onclick = function () {
    var nightNow = BASEMAPS[baseIdx].cls === "style-night", cur = skinPick(), list = skinList().concat([0]);
    var next = !nightNow && cur ? cur : list[(list.indexOf(cur) + 1) % list.length];   // each skin you have -> off
    store.set("skin", next);
    if (next && !nightNow) setBase(0);
    skinSync();
    var n = $("#layer-name"); n.textContent = next ? SKINS[next].name : "Normal map"; n.classList.add("show");
    clearTimeout(setBase.t); setBase.t = setTimeout(function () { n.classList.remove("show"); }, 1400);
  };
  skinSync();
  if (SKIN_FREE && !store.get("skinHint", 0)) setTimeout(function () {
    store.set("skinHint", 1);
    toast("🔥 Shattered World is here", "The map wears a free event look for everyone until Monday. Tap 🔥 on the right to see the world After, or go back to the normal map.", 9000);
  }, 7000);

  // Dec 17 (perf): the event looks' SVG animations run on our own ~12 fps clock instead of 60 fps, only when zoomed in,
  // and stop while the map is being dragged/zoomed or the app is in the background.
  var smilT = 0, smilTimer = null, mapMoving = false;
  function smilSet() {
    try {
      var sv = typeof turfRenderer !== "undefined" && turfRenderer && turfRenderer._container;
      if (!sv || !sv.pauseAnimations) return;
      sv.pauseAnimations();
      var on = map.getZoom() >= 13 && !mapMoving && !document.hidden && !(typeof turfLayer !== "undefined" && !map.hasLayer(turfLayer));   // turfs switched off = no clock
      if (on && !smilTimer) smilTimer = setInterval(function () { smilT += 0.083; try { sv.setCurrentTime(smilT); } catch (e) {} }, 83);
      if (!on && smilTimer) { clearInterval(smilTimer); smilTimer = null; }
    } catch (e) {}
  }
  map.on("movestart zoomstart", function () { mapMoving = true; map.getContainer().classList.add("map-moving"); smilSet(); });   // Dec 22: glows off while moving (smoother)
  map.on("moveend", function () { mapMoving = false; map.getContainer().classList.remove("map-moving"); smilSet(); });
  document.addEventListener("visibilitychange", smilSet);
  function updateLabels() {
    map.getContainer().classList.toggle("show-labels", map.getZoom() >= LABEL_ZOOM);
    map.getContainer().classList.toggle("turf-anim", map.getZoom() >= 13);   // moving turf looks (update-59) only animate up close
    smilSet();
  }
  map.on("zoomend", updateLabels); updateLabels();

  /* ---------------- turf (GTA-style hatched territory) ---------------- */
  var turfRenderer = L.svg({ padding: 0.5 }).addTo(map);
  try { updateLabels(); } catch (e) {}   // Dec 17: apply the zoom rule to the event animations right away
  var svgNS = "http://www.w3.org/2000/svg";
  var defs = document.createElementNS(svgNS, "defs");
  turfRenderer._container.insertBefore(defs, turfRenderer._container.firstChild);

  function hatch(id, colors) {
    var w = 7 * colors.length + 7 * (colors.length === 1 ? 1 : 0);
    var p = document.createElementNS(svgNS, "pattern");
    p.setAttribute("id", id);
    p.setAttribute("patternUnits", "userSpaceOnUse");
    p.setAttribute("width", w); p.setAttribute("height", w);
    p.setAttribute("patternTransform", "rotate(45)");
    var bg = document.createElementNS(svgNS, "rect");
    bg.setAttribute("width", w); bg.setAttribute("height", w);
    bg.setAttribute("fill", colors[0]); bg.setAttribute("fill-opacity", colors.length > 1 ? "0.08" : "0.13");
    p.appendChild(bg);
    colors.forEach(function (c, i) {
      var r = document.createElementNS(svgNS, "rect");
      r.setAttribute("x", i * 7); r.setAttribute("width", 3); r.setAttribute("height", w);
      r.setAttribute("fill", c); r.setAttribute("fill-opacity", "0.42");
      p.appendChild(r);
    });
    defs.appendChild(p);
    return "url(#" + id + ")";
  }

  // Dec 31: a turf's Crew Plus look as a standalone SVG picture (same artwork as the main map), for the 🏙️ 3D view.
  // W x H px; poly = [[x,y],...] in px for polygon turfs (else a circle filling the picture). Returns { svg, anim } or null.
  var L3_SEQ = 0;
  function lookSvg(i, W, H, poly) {
    var t = turfs[i]; if (!t || !t._l3) return null;
    var keep = defs, tmp = document.createElementNS(svgNS, "defs"), st;
    defs = tmp;
    try { st = plusTurf("l3d" + (++L3_SEQ) + "-", t._l3.c, t._l3.k); } catch (e) { st = null; } finally { defs = keep; }
    if (!st) return null;
    var k = W / 320, wgt = (st.weight || 0) * k, pad = wgt / 2 + 1, sh = SHAPES[t._l3.k] || /turf-fr-meet/.test(st.className || "");
    var geo = poly ? "<path d='M" + poly.map(function (p) { return p[0].toFixed(1) + " " + p[1].toFixed(1); }).join("L") + "Z'"
                   : "<circle cx='" + W / 2 + "' cy='" + H / 2 + "' r='" + (Math.min(W, H) / 2 - pad) + "'";
    var xs = new XMLSerializer(), d = "";
    for (var n = tmp.firstChild; n; n = n.nextSibling) d += xs.serializeToString(n);
    // Dec 31: the glows / smoke the main map adds with CSS (styles.css .turf-neon, .turf-smoke …), rebuilt as SVG filters
    var cc = t._l3.c.color, c2c = (t._l3.c.plus && t._l3.c.plus.color2) || cc, cls = st.className || "", fx = "", ds = function (dx, dy, sd, col) {
      return "<feDropShadow dx='" + (dx * k).toFixed(1) + "' dy='" + (dy * k).toFixed(1) + "' stdDeviation='" + (sd * k).toFixed(1) + "' flood-color='" + col + "'/>"; };
    if (/turf-smoke/.test(cls)) {   // same strength the main map uses on a big on-screen turf (sa-smoke-3), stroke as fitSmoke sets it
      wgt = 28 * W / 512; pad = wgt / 2 + 46 * W / 512;
      fx = "<feTurbulence type='fractalNoise' baseFrequency='" + (0.013 * 512 / W).toFixed(4) + "' numOctaves='3' seed='4' result='n'/><feDisplacementMap in='SourceGraphic' in2='n' scale='" + (42 * W / 512).toFixed(1) +
        "' xChannelSelector='R' yChannelSelector='G' result='d'/><feGaussianBlur in='d' stdDeviation='" + (4.5 * W / 512).toFixed(1) + "' result='b'/>" + ds(0, 0, 4, cc).replace("/>", " in='b'/>").replace("<feDropShadow", "<feDropShadow") ;
      geo = poly ? geo : "<circle cx='" + W / 2 + "' cy='" + H / 2 + "' r='" + (Math.min(W, H) / 2 - pad) + "'";
    }
    else if (/turf-neon/.test(cls)) fx = ds(0, 0, 6, cc);
    else if (/turf-tacho/.test(cls)) fx = ds(0, 0, 3, cc);
    else if (/turf-underglow/.test(cls)) fx = ds(0, 7, 8, c2c) + ds(0, 2, 3, c2c);
    else if (/turf-chameleon/.test(cls)) fx = ds(0, 0, 5, "#7c5cff");
    else if (/turf-burnout/.test(cls)) fx = ds(0, 0, 3, "#000");
    if (fx) d += "<filter id='l3fx' x='-25%' y='-25%' width='150%' height='150%'>" + fx + "</filter>";
    var dash = st.dashArray ? " stroke-dasharray='" + String(st.dashArray).split(/[ ,]+/).map(function (v) { return (+v * k).toFixed(1); }).join(" ") + "'" : "";
    var svg = "<svg xmlns='" + svgNS + "' width='" + W + "' height='" + H + "' viewBox='0 0 " + W + " " + H + "'>" +
      "<style>text{font-family:Rajdhani,Arial Narrow,sans-serif}</style><defs>" + d + "</defs>" +
      (sh ? "" : geo + " fill='#0b0d12' fill-opacity='0.45'/>") +   // the dark backing disc the main map puts under Plus turfs (lighter here)
      geo + (fx ? " filter='url(#l3fx)'" : "") + " fill='" + (st.fillColor || "none") + "' fill-opacity='" + (st.fillOpacity == null ? 1 : st.fillOpacity) + "'" +
      (wgt ? " stroke='" + st.color + "' stroke-width='" + wgt.toFixed(1) + "' stroke-opacity='" + (st.opacity == null ? 1 : st.opacity) + "'" + dash : " stroke='none'") + "/></svg>";
    return { svg: svg, anim: /<animate/.test(d), shape: !!sh, rFrac: poly ? 1 : (Math.min(W, H) / 2 - pad) / (Math.min(W, H) / 2), edge: /^#/.test(st.color || "") ? st.color : t._l3.c.color };
  }
  function svgEl(tag, attrs, parent) { var e = document.createElementNS(svgNS, tag); Object.keys(attrs).forEach(function (k) { e.setAttribute(k, attrs[k]); }); if (parent) parent.appendChild(e); return e; }
  function plusTurf(id, c, look) {
    var col = c.color, c2 = c.plus.color2, st = look || c.plus.style;
    if (st === "neon") {
      var g = svgEl("radialGradient", { id: id }, defs);
      svgEl("stop", { offset: "55%", "stop-color": col, "stop-opacity": "0.04" }, g); svgEl("stop", { offset: "100%", "stop-color": col, "stop-opacity": "0.3" }, g);
      return { fillColor: "url(#" + id + ")", weight: 3, opacity: 1, className: "turf-plus turf-neon" };
    }
    if (st === "carbon") {
      var p = svgEl("pattern", { id: id, patternUnits: "userSpaceOnUse", width: 12, height: 12 }, defs);
      svgEl("rect", { width: 12, height: 12, fill: "#16191f", "fill-opacity": "0.72" }, p);
      svgEl("rect", { width: 6, height: 6, fill: "#2b3039", "fill-opacity": "0.8" }, p); svgEl("rect", { x: 6, y: 6, width: 6, height: 6, fill: "#2b3039", "fill-opacity": "0.8" }, p);
      svgEl("rect", { width: 6, height: 2, fill: "#3b414c" }, p); svgEl("rect", { x: 6, y: 6, width: 6, height: 2, fill: "#3b414c" }, p);
      return { fillColor: "url(#" + id + ")", weight: 2.5, opacity: 0.95, className: "turf-plus turf-carbon" };
    }
    if (st === "checker") {
      var q = svgEl("pattern", { id: id, patternUnits: "userSpaceOnUse", width: 20, height: 20, patternTransform: "rotate(20)" }, defs);
      svgEl("rect", { width: 20, height: 20, fill: col, "fill-opacity": "0.06" }, q);
      svgEl("rect", { width: 10, height: 10, fill: col, "fill-opacity": "0.28" }, q); svgEl("rect", { x: 10, y: 10, width: 10, height: 10, fill: col, "fill-opacity": "0.28" }, q);
      return { fillColor: "url(#" + id + ")", weight: 2.5, opacity: 1, dashArray: "10 6", className: "turf-plus turf-checker" };
    }
    if (st === "twotone") {
      var lg = svgEl("linearGradient", { id: id + "-s" }, defs);
      svgEl("stop", { offset: "0", "stop-color": col }, lg); svgEl("stop", { offset: "1", "stop-color": c2 }, lg);
      return { fillColor: hatch(id, [col, c2]), color: "url(#" + id + "-s)", weight: 3, opacity: 1, className: "turf-plus turf-twotone" };
    }
    // ---- update-59 looks ----
    var stops = function (el, list) { list.forEach(function (x) { svgEl("stop", { offset: x[0], "stop-color": x[1], "stop-opacity": x[2] == null ? "1" : String(x[2]) }, el); }); return el; };
    var glowFill = function (from) { stops(svgEl("radialGradient", { id: id }, defs), [[from, col, 0.03], ["100%", col, 0.2]]); return "url(#" + id + ")"; };
    if (st === "emerald") {   // Iron Emerald: gunmetal armour plates + emerald energy inside (Dec 17 event, then premium)
      stops(svgEl("radialGradient", { id: id }, defs), [["35%", "#3ddc84", 0.02], ["85%", "#3ddc84", 0.2], ["100%", "#0f5132", 0.42]]);
      stops(svgEl("linearGradient", { id: id + "-s", x1: "0", y1: "0", x2: "1", y2: "1" }, defs), [["0", "#9aa4ad"], ["0.45", "#4b545c"], ["0.7", "#b9c2c9"], ["1", "#3a4249"]]);
      return { fillColor: "url(#" + id + ")", color: "url(#" + id + "-s)", weight: 7, opacity: 1, dashArray: "26 3", className: "turf-plus turf-emerald" };
    }
    // ---- update-69 event looks: whole look lives in a bbox pattern so it can hold shapes + SMIL animation ----
    var bboxPat = function () { return svgEl("pattern", { id: id, patternUnits: "objectBoundingBox", patternContentUnits: "objectBoundingBox", width: 1, height: 1 }, defs); };
    var anim = function (el, attrs) { var a = svgEl(attrs.tag || "animate", Object.assign({ repeatCount: "indefinite" }, attrs), el); a.removeAttribute("tag"); return a; };
    if (st === "cosmic") {   // Cosmic Blue: team-suit blue, white/black/blue ring, twinkling cosmic sparks
      stops(svgEl("radialGradient", { id: id + "-g" }, defs), [["0", "#2b59c3", 0.14], ["0.8", "#1e40af", 0.42], ["0.9", "#0b1e4d", 0.72], ["0.9", "#3b82f6", 0.95], ["0.935", "#3b82f6", 0.95], ["0.935", "#05070c", 0.95], ["1", "#05070c", 0.95]]);
      var cp = bboxPat(); svgEl("rect", { width: 1, height: 1, fill: "url(#" + id + "-g)" }, cp);
      for (var si = 0; si < 22; si++) {
        var a0 = si * 2.39996, d0 = 0.08 + 0.33 * Math.sqrt(((si * 7919) % 97) / 97), sz = 0.0035 + ((si * 31) % 7) * 0.0009;
        var dot = svgEl("circle", { cx: (0.5 + Math.cos(a0) * d0).toFixed(3), cy: (0.5 + Math.sin(a0) * d0).toFixed(3), r: sz.toFixed(4), fill: "#fff", opacity: "0.5" }, cp);
        anim(dot, { attributeName: "opacity", values: "0.15;1;0.15", dur: (2 + (si % 5) * 0.6) + "s", begin: ((si * 0.37) % 3).toFixed(2) + "s" });
      }
      return { fillColor: "url(#" + id + ")", color: "#ffffff", weight: 4, opacity: 1, className: "turf-plus turf-cosmic" };
    }
    if (st === "academy") {   // Gold Academy: yellow/navy split ring + two visor sweeps that only cross for a moment
      stops(svgEl("linearGradient", { id: id + "-s", x1: "0", y1: "0", x2: "1", y2: "1" }, defs), [["0", "#ffcc00"], ["0.5", "#ffcc00"], ["0.5", "#1d4ed8"], ["1", "#1d4ed8"]]);
      stops(svgEl("radialGradient", { id: id + "-g" }, defs), [["0", "#1e40af", 0.3], ["0.82", "#1e3a8a", 0.62], ["0.92", "#0f1d47", 0.85], ["0.92", "#ffcc00", 0.35], ["0.935", "#ffcc00", 0.35], ["0.935", "#05070c", 0.9], ["1", "#05070c", 0.9]]);
      var ap = bboxPat(); svgEl("rect", { width: 1, height: 1, fill: "url(#" + id + "-g)" }, ap);
      [["0", "0", "1", "1", "-1.1 -1.1;1.1 1.1;1.1 1.1"], ["1", "0", "0", "1", "1.1 -1.1;-1.1 1.1;-1.1 1.1"]].forEach(function (v, k) {
        var sw = stops(svgEl("linearGradient", { id: id + "-w" + k, x1: v[0], y1: v[1], x2: v[2], y2: v[3] }, defs), [["0.44", "#fff3b0", 0], ["0.5", "#fff3b0", 0.45], ["0.56", "#fff3b0", 0]]);
        anim(sw, { tag: "animateTransform", attributeName: "gradientTransform", type: "translate", values: v[4], keyTimes: "0;0.16;1", dur: "8s", begin: "0s" });
        svgEl("rect", { width: 1, height: 1, fill: "url(#" + id + "-w" + k + ")" }, ap);
      });
      return { fillColor: "url(#" + id + ")", color: "url(#" + id + "-s)", weight: 6, opacity: 1, className: "turf-plus turf-academy" };
    }
    if (st === "thunder") {   // Thunder Strike: storm-blue turf, lightning flickers around the ring + now and then across it
      stops(svgEl("radialGradient", { id: id + "-g" }, defs), [["0", "#60a5fa", 0.05], ["0.8", "#1d4ed8", 0.35], ["1", "#0b1440", 0.75]]);
      var tp = bboxPat(); svgEl("rect", { width: 1, height: 1, fill: "url(#" + id + "-g)" }, tp);
      var bolt = function (a0, a1, r0, seed) {   // jagged arc hugging the ring
        var d = "", n = 9;
        for (var k = 0; k <= n; k++) { var aa = a0 + (a1 - a0) * k / n, rr = r0 + (k % 2 ? -1 : 1) * (0.025 + (((k + seed) * 7919) % 7) / 7 * 0.04); d += (k ? "L" : "M") + (0.5 + Math.cos(aa) * rr).toFixed(4) + " " + (0.5 + Math.sin(aa) * rr).toFixed(4); }
        return d;
      };
      [[-0.6, 0.5], [1.4, 2.5], [3.0, 4.0], [4.5, 5.5]].forEach(function (v, k) {
        var pth = svgEl("path", { d: bolt(v[0], v[1], 0.47, k * 3), fill: "none", stroke: "#e0f2fe", "stroke-width": "0.014", "stroke-linejoin": "round", opacity: "0" }, tp);
        anim(pth, { attributeName: "opacity", values: "0;0;1;0.3;1;0.6;0;0", keyTimes: "0;0.45;0.48;0.52;0.56;0.66;0.72;1", dur: (3 + k * 0.7) + "s", begin: (k * 0.9) + "s" });
      });
      var inner = svgEl("path", { d: "M0.56 0.12 L0.48 0.3 L0.57 0.34 L0.46 0.52 L0.54 0.55 L0.44 0.74", fill: "none", stroke: "#bfdbfe", "stroke-width": "0.008", opacity: "0" }, tp);
      anim(inner, { attributeName: "opacity", values: "0;0;0.8;0;0.6;0;0", keyTimes: "0;0.7;0.72;0.75;0.77;0.8;1", dur: "7s" });
      return { fillColor: "url(#" + id + ")", color: "#93c5fd", weight: 3, opacity: 1, className: "turf-plus turf-thunder" };
    }
    if (st === "shield") {   // Force Field: hex shield panels, a cyan shimmer sweeps across
      stops(svgEl("radialGradient", { id: id + "-g" }, defs), [["0", "#22d3ee", 0.04], ["0.85", "#0891b2", 0.28], ["1", "#083344", 0.7]]);
      var hx = svgEl("pattern", { id: id + "-h", patternUnits: "userSpaceOnUse", width: "0.06", height: "0.1039" }, defs);
      svgEl("path", { d: "M0.03 0 L0.06 0.0173 L0.06 0.052 L0.03 0.0693 L0 0.052 L0 0.0173 Z M0.03 0.0693 L0.03 0.1039", fill: "none", stroke: "#67e8f9", "stroke-opacity": "0.35", "stroke-width": "0.0025" }, hx);
      var sh = stops(svgEl("linearGradient", { id: id + "-w", x1: "0", y1: "0", x2: "1", y2: "0" }, defs), [["0.38", "#a5f3fc", 0], ["0.5", "#a5f3fc", 0.35], ["0.62", "#a5f3fc", 0]]);
      anim(sh, { tag: "animateTransform", attributeName: "gradientTransform", type: "translate", values: "-1.1 0;1.1 0;1.1 0", keyTimes: "0;0.45;1", dur: "5s" });
      var fp = bboxPat();
      ["-g", "-h", "-w"].forEach(function (x) { svgEl("rect", { width: 1, height: 1, fill: "url(#" + id + x + ")" }, fp); });
      return { fillColor: "url(#" + id + ")", color: "#67e8f9", weight: 4, opacity: 1, className: "turf-plus turf-shield" };
    }
    if (st === "portal") {   // Mystic Portal: a slowly spinning ring of orange sparks, embers drifting inward
      stops(svgEl("radialGradient", { id: id + "-g" }, defs), [["0", "#fb923c", 0.02], ["0.8", "#c2410c", 0.22], ["1", "#431407", 0.7]]);
      var pp = bboxPat(); svgEl("rect", { width: 1, height: 1, fill: "url(#" + id + "-g)" }, pp);
      var ring = svgEl("g", {}, pp);
      for (var pk = 0; pk < 70; pk++) {
        var pa = pk * 2.39996, prr = 0.46 + ((((pk * 31) % 13) / 13) - 0.5) * 0.05;
        svgEl("circle", { cx: (0.5 + Math.cos(pa) * prr).toFixed(4), cy: (0.5 + Math.sin(pa) * prr).toFixed(4), r: (0.0035 + (pk % 4) * 0.002).toFixed(4), fill: pk % 3 ? "#fb923c" : "#fff7ed", opacity: (0.55 + (pk % 5) * 0.09).toFixed(2) }, ring);
      }
      anim(ring, { tag: "animateTransform", attributeName: "transform", type: "rotate", from: "0 0.5 0.5", to: "360 0.5 0.5", dur: "14s" });   // spins on the shared ~12 fps clock (smilSet)
      for (var ek = 0; ek < 12; ek++) {
        var ea = ek * 0.5236 + 0.2, em = svgEl("circle", { r: "0.006", fill: "#fdba74", opacity: "0" }, pp);
        var x0 = (0.5 + Math.cos(ea) * 0.44).toFixed(3), y0 = (0.5 + Math.sin(ea) * 0.44).toFixed(3), x1 = (0.5 + Math.cos(ea + 0.6) * 0.14).toFixed(3), y1 = (0.5 + Math.sin(ea + 0.6) * 0.14).toFixed(3);
        var dur = (3 + (ek % 4) * 0.6) + "s", bg = ((ek * 0.47) % 3).toFixed(2) + "s";
        anim(em, { attributeName: "cx", values: x0 + ";" + x1, dur: dur, begin: bg });
        anim(em, { attributeName: "cy", values: y0 + ";" + y1, dur: dur, begin: bg });
        anim(em, { attributeName: "opacity", values: "0;0.9;0", dur: dur, begin: bg });
      }
      return { fillColor: "url(#" + id + ")", color: "#fdba74", weight: 3, opacity: 0.95, dashArray: "8 6", className: "turf-plus turf-portal" };
    }
    if (SHAPES[st]) return shapeTurf();
    function shapeTurf() {   // 🛠 Custom Shop shapes (update-89): everything is drawn in a bbox pattern (0..1, centre .5, radius .5)
      var sp = bboxPat(), meet = !!(FR_PREVIEW_MEET || (c.id && frMeetDay(c.id))), C = col, c2s = c.plus && c.plus.color2 || col;
      var P = function (r, a) { return [(0.5 + Math.cos(a) * r).toFixed(4), (0.5 + Math.sin(a) * r).toFixed(4)]; };
      var E = function (tag, at) { return svgEl(tag, at, sp); };
      var name = String(c.name || "").toUpperCase().slice(0, 14);
      var spin = function (el, dur) { anim(el, { tag: "animateTransform", attributeName: "transform", type: "rotate", from: "0 0.5 0.5", to: "360 0.5 0.5", dur: dur }); };
      var base = { fillColor: "url(#" + id + ")", color: C, weight: 0, opacity: 0, className: "turf-plus turf-shape turf-" + st + (meet ? " turf-shape-meet" : "") };
      if (st === "pitcrew") {
        var g = E("g", {}), N = 18, d = "";
        for (var k = 0; k < N; k++) { var a = k / N * 2 * Math.PI, w = Math.PI / N; [[0.43, a - w * 0.95], [0.49, a - w * 0.55], [0.49, a + w * 0.55], [0.43, a + w * 0.95]].forEach(function (p, j) { var q = P(p[0], p[1]); d += (k === 0 && j === 0 ? "M" : "L") + q[0] + " " + q[1]; }); }
        svgEl("path", { d: d + "Z", fill: C, "fill-opacity": "0.16", stroke: "#14171b", "stroke-width": "0.016", "stroke-linejoin": "round" }, g);
        svgEl("path", { d: d + "Z", fill: "none", stroke: C, "stroke-width": "0.008", "stroke-linejoin": "round" }, g);
        svgEl("circle", { cx: 0.5, cy: 0.5, r: 0.31, fill: "none", stroke: C, "stroke-opacity": "0.55", "stroke-width": "0.006", "stroke-dasharray": "0.026 0.019" }, g);
        for (var b = 0; b < 6; b++) { var q2 = P(0.37, b / 6 * 2 * Math.PI + 0.26); svgEl("circle", { cx: q2[0], cy: q2[1], r: 0.0175, fill: "#14171b", stroke: c2s, "stroke-width": "0.006" }, g); }
        svgEl("circle", { cx: 0.5, cy: 0.5, r: 0.1, fill: "none", stroke: C, "stroke-opacity": "0.7", "stroke-width": "0.008" }, g);
        spin(g, meet ? "8s" : "40s");
        return base;
      }
      if (st === "circuit") {
        // Dec 27: no full-circle backdrop, so the round turf edge doesn't show behind the shape
        var pts = [], dd = "";
        for (var k2 = 0; k2 <= 180; k2++) { var a2 = k2 / 180 * 2 * Math.PI, r2 = 0.5 * (0.7 + 0.13 * Math.sin(3 * a2 + 0.6) + 0.07 * Math.cos(5 * a2) + 0.04 * Math.sin(7 * a2 + 1)); pts.push(P(r2, a2)); dd += (k2 ? "L" : "M") + pts[k2][0] + " " + pts[k2][1]; }
        E("path", { d: dd + "Z", fill: C, "fill-opacity": "0.12" });
        E("path", { d: dd + "Z", fill: "none", stroke: "#f2f2f2", "stroke-width": "0.055", "stroke-linejoin": "round" });
        E("path", { d: dd + "Z", fill: "none", stroke: "#1d2026", "stroke-width": "0.047", "stroke-linejoin": "round" });
        E("path", { d: dd + "Z", fill: "none", stroke: C, "stroke-width": "0.005", "stroke-dasharray": "0.022 0.022" });
        var s0 = pts[0], s2 = pts[2], ang = Math.atan2(s2[1] - s0[1], s2[0] - s0[0]) * 180 / Math.PI, W = 0.047, sz = W / 4, ch = E("g", { transform: "translate(" + s0[0] + " " + s0[1] + ") rotate(" + (ang + 90) + ")" });
        for (var ci = 0; ci < 4; ci++) for (var cj = 0; cj < 2; cj++) svgEl("rect", { x: (-W / 2 + ci * sz).toFixed(4), y: (-sz + cj * sz).toFixed(4), width: sz.toFixed(4), height: sz.toFixed(4), fill: (ci + cj) % 2 ? "#fff" : "#111" }, ch);
        (meet ? [0, 0.33, 0.66] : [0]).forEach(function (off) {
          var car = E("circle", { r: 0.016, fill: c2s, stroke: "#111", "stroke-width": "0.005" });
          var mp = svgEl("animateMotion", { dur: meet ? "6s" : "14s", repeatCount: "indefinite", path: dd + "Z", begin: (-off * (meet ? 6 : 14)).toFixed(2) + "s" }, car);
        });
        return base;
      }
      if (st === "tagged") {
        var seed = (c.id || "x").split("").reduce(function (t, ch2) { return (t * 31 + ch2.charCodeAt(0)) % 2147483647; }, 11) || 11;
        var rnd = function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
        var nz = []; for (var z = 0; z < 24; z++) nz.push(rnd());
        var rad = function (a) { var t = a / (2 * Math.PI) * 24, i = Math.floor(t) % 24, f = t - Math.floor(t), n = nz[i] * (1 - f) + nz[(i + 1) % 24] * f; return 0.5 * (0.70 + 0.08 * Math.sin(3 * a + 1) + 0.05 * Math.sin(7 * a + 0.4) + 0.08 * n); };
        var td = ""; for (var k3 = 0; k3 <= 160; k3++) { var a3 = k3 / 160 * 2 * Math.PI, q3 = P(Math.min(rad(a3), 0.475), a3); td += (k3 ? "L" : "M") + q3[0] + " " + q3[1]; }
        E("path", { d: td + "Z", fill: C, "fill-opacity": "0.30", stroke: C, "stroke-width": "0.006", "stroke-linejoin": "round" });
        [[0.35, 0.43, 0.035], [2.4, 0.45, 0.025], [4.1, 0.44, 0.03], [5.4, 0.43, 0.022]].forEach(function (v) { var q = P(v[1], v[0]); E("circle", { cx: q[0], cy: q[1], r: v[2], fill: C, "fill-opacity": "0.38" }); });
        [[1.25, 0.08], [1.42, 0.12], [1.58, 0.065], [1.75, 0.1], [1.9, 0.055]].forEach(function (v) {
          var p = P(rad(v[0]) - 0.008, v[0]), x = +p[0], y0 = +p[1], ymax = 0.5 + Math.sqrt(Math.max(0, 0.25 - (x - 0.5) * (x - 0.5))) - 0.015, y1 = Math.min(y0 + v[1], ymax);
          var dr = E("path", { d: "M" + (x - 0.008).toFixed(4) + " " + y0.toFixed(4) + "L" + (x - 0.008).toFixed(4) + " " + y1.toFixed(4) + "A0.008 0.008 0 0 0 " + (x + 0.008).toFixed(4) + " " + y1.toFixed(4) + "L" + (x + 0.008).toFixed(4) + " " + y0.toFixed(4) + "Z", fill: C, "fill-opacity": "0.55" });
          if (meet) anim(dr, { attributeName: "opacity", values: "0.3;1;0.3", dur: "2.4s" });
        });
        for (var sp2 = 0; sp2 < 60; sp2++) { var q4 = P(0.4 + rnd() * 0.085, rnd() * 6.283); E("circle", { cx: q4[0], cy: q4[1], r: (0.002 + rnd() * 0.006).toFixed(4), fill: C, "fill-opacity": (0.25 + rnd() * 0.5).toFixed(2) }); }
        if (name) E("text", { x: 0.5, y: 0.36, "text-anchor": "middle", "font-family": "Rajdhani, sans-serif", "font-weight": "700", "font-size": "0.085", fill: "#f2f2f2", "fill-opacity": "0.2", transform: "rotate(-8 0.5 0.5)" }).textContent = name;
        return base;
      }
      if (st === "plate") {
        E("rect", { x: 0.075, y: 0.2625, width: 0.85, height: 0.475, rx: 0.045, fill: "#f2f2f2", "fill-opacity": "0.1", stroke: "#14171b", "stroke-width": "0.02" });
        var pr = E("rect", { x: 0.075, y: 0.2625, width: 0.85, height: 0.475, rx: 0.045, fill: C, "fill-opacity": "0.16", stroke: C, "stroke-width": "0.01" });
        E("rect", { x: 0.105, y: 0.2925, width: 0.79, height: 0.415, rx: 0.03, fill: "none", stroke: c2s, "stroke-opacity": "0.6", "stroke-width": "0.005" });
        [[0.14, 0.33], [0.86, 0.33], [0.14, 0.67], [0.86, 0.67]].forEach(function (v) { var bl = E("circle", { cx: v[0], cy: v[1], r: 0.015, fill: "#14171b", stroke: C, "stroke-width": "0.005" }); if (meet) anim(bl, { attributeName: "fill", values: "#14171b;" + C + ";#14171b", dur: "1.2s" }); });
        E("text", { x: 0.5, y: 0.355, "text-anchor": "middle", "font-family": "Rajdhani, sans-serif", "font-weight": "700", "font-size": "0.045", "letter-spacing": "0.012", fill: c2s, "fill-opacity": "0.9" }).textContent = (String(c.area || "").toUpperCase().slice(0, 18) || "STREET ARCHIVE") + " · PH";
        E("text", { x: 0.5, y: 0.64, "text-anchor": "middle", "font-family": "Rajdhani, sans-serif", "font-weight": "700", "font-size": name.length > 10 ? "0.085" : "0.115", "letter-spacing": "0.008", fill: "#f2f2f2", "fill-opacity": "0.85", stroke: "#14171b", "stroke-width": "0.006", "paint-order": "stroke" }).textContent = name || "CREW";
        return base;
      }
      if (st === "hive") {
        // Dec 27: no full-circle backdrop, so the round turf edge doesn't show behind the shape
        var hs = 0.5 / 7.5, outerG = E("g", {});
        var hx = function (x, y) { var d2 = ""; for (var k4 = 0; k4 < 6; k4++) { var a4 = Math.PI / 3 * k4; d2 += (k4 ? "L" : "M") + (x + Math.cos(a4) * hs * 0.93).toFixed(4) + " " + (y + Math.sin(a4) * hs * 0.93).toFixed(4); } return d2 + "Z"; };
        for (var i = -10; i <= 10; i++) for (var j = -10; j <= 10; j++) {
          var x = 0.5 + i * hs * 1.5, y = 0.5 + j * hs * Math.sqrt(3) + (i % 2 ? hs * Math.sqrt(3) / 2 : 0), dist = Math.hypot(x - 0.5, y - 0.5); if (dist > 0.5 - hs) continue;
          var out = dist > 0.5 - hs * 2.6;
          svgEl("path", { d: hx(x, y), fill: C, "fill-opacity": out ? "0.38" : "0.12", stroke: C, "stroke-opacity": out ? "0.95" : "0.5", "stroke-width": out ? "0.005" : "0.003" }, out ? outerG : sp);
        }
        anim(outerG, { attributeName: "opacity", values: "0.55;1;0.55", dur: meet ? "1.2s" : "3s" });
        return base;
      }
      if (st === "badge") {
        var tt = 0.17, wd = 0.34, bd = "M" + (0.5 - wd) + " " + tt + " L" + (0.5 + wd) + " " + tt + " L" + (0.5 + wd) + " 0.59 Q" + (0.5 + wd) + " 0.81 0.5 0.975 Q" + (0.5 - wd) + " 0.81 " + (0.5 - wd) + " 0.59 Z";
        E("path", { d: bd, fill: C, "fill-opacity": "0.2", stroke: "#14171b", "stroke-width": "0.02", "stroke-linejoin": "round" });
        var bp = E("path", { d: bd, fill: "none", stroke: C, "stroke-width": "0.01", "stroke-linejoin": "round" });
        if (meet) anim(bp, { attributeName: "stroke-opacity", values: "0.5;1;0.5", dur: "1.4s" });
        var k5 = 0.86, bd2 = "M" + (0.5 - wd * k5) + " " + (0.5 - (0.5 - tt) * k5) + " L" + (0.5 + wd * k5) + " " + (0.5 - (0.5 - tt) * k5) + " L" + (0.5 + wd * k5) + " 0.58 Q" + (0.5 + wd * k5) + " 0.78 0.5 0.915 Q" + (0.5 - wd * k5) + " 0.78 " + (0.5 - wd * k5) + " 0.58 Z";
        E("path", { d: bd2, fill: "none", stroke: C, "stroke-opacity": "0.6", "stroke-width": "0.005" });
        E("rect", { x: 0.5 - wd * 0.95, y: tt - 0.01, width: wd * 1.9, height: 0.08, fill: C, "fill-opacity": "0.85" });
        E("text", { x: 0.5, y: tt + 0.05, "text-anchor": "middle", "font-family": "Rajdhani, sans-serif", "font-weight": "700", "font-size": "0.05", "letter-spacing": "0.012", fill: "#14171b" }).textContent = c.founded ? "EST. " + c.founded : (name || "CREW");
        [[0.35, 0.64], [0.65, 0.64]].forEach(function (v) { var st2 = ""; for (var k6 = 0; k6 < 10; k6++) { var a6 = -Math.PI / 2 + k6 * Math.PI / 5, r6 = k6 % 2 ? 0.0125 : 0.03; st2 += (k6 ? "L" : "M") + (v[0] + Math.cos(a6) * r6).toFixed(4) + " " + (v[1] + Math.sin(a6) * r6).toFixed(4); } E("path", { d: st2 + "Z", fill: c2s, "fill-opacity": "0.85" }); });
        return base;
      }
      if (st === "drift") {
        // Dec 27: no full-circle backdrop, so the round turf edge doesn't show behind the shape
        var lem = function (off) { var d3 = ""; for (var k7 = 0; k7 <= 200; k7++) { var t = k7 / 200 * 2 * Math.PI, den = 1 + Math.sin(t) * Math.sin(t), x = Math.cos(t) / den, y = Math.sin(t) * Math.cos(t) / den, nx = -Math.sin(t), ny = Math.cos(2 * t), L = Math.hypot(nx, ny) || 1; d3 += (k7 ? "L" : "M") + (0.5 + x * 0.45 + nx / L * off).toFixed(4) + " " + (0.5 + y * 0.575 + ny / L * off).toFixed(4); } return d3; };
        var smoke = E("path", { d: lem(0), fill: "none", stroke: "#f2f2f2", "stroke-opacity": meet ? "0.28" : "0.16", "stroke-width": "0.11" });
        if (meet) anim(smoke, { attributeName: "stroke-opacity", values: "0.12;0.32;0.12", dur: "2s" });
        [-0.019, -0.0095, 0.0095, 0.019].forEach(function (o, i2) { E("path", { d: lem(o), fill: "none", stroke: i2 % 3 ? C : "#14171b", "stroke-opacity": i2 % 3 ? "0.85" : "0.7", "stroke-width": i2 % 3 ? "0.0065" : "0.009", "stroke-linecap": "round" }); });
        return base;
      }
      if (st === "tread") {
        E("circle", { cx: 0.5, cy: 0.5, r: 0.44, fill: "none", stroke: "#1b1d22", "stroke-opacity": "0.92", "stroke-width": "0.085" });
        var tg = E("g", {});
        for (var k8 = 0; k8 < 48; k8++) { var a8 = k8 / 48 * 2 * Math.PI, p1 = P(0.465, a8), p2 = P(0.485, a8 + 0.03); svgEl("line", { x1: p1[0], y1: p1[1], x2: p2[0], y2: p2[1], stroke: "#3a3e46", "stroke-width": "0.008" }, tg); }
        svgEl("circle", { cx: 0.5, cy: 0.5, r: 0.3975, fill: "none", stroke: C, "stroke-width": "0.0225" }, tg);
        svgEl("circle", { cx: 0.5, cy: 0.5, r: 0.375, fill: "#0b0d12", "fill-opacity": "0.28", stroke: C, "stroke-opacity": "0.5", "stroke-width": "0.004" }, tg);
        var N2 = 10, r0 = 0.095, r1 = 0.37, dl = 2 * Math.PI / N2 * 1.05;
        for (var k9 = 0; k9 < N2; k9++) { var a9 = k9 / N2 * 2 * Math.PI; [1, -1].forEach(function (sg) { var A = P(r0, a9), B = P(r1, a9 + sg * dl); svgEl("line", { x1: A[0], y1: A[1], x2: B[0], y2: B[1], stroke: "#14171b", "stroke-width": "0.017", "stroke-linecap": "round" }, tg); svgEl("line", { x1: A[0], y1: A[1], x2: B[0], y2: B[1], stroke: C, "stroke-width": "0.009", "stroke-linecap": "round" }, tg); }); }
        svgEl("circle", { cx: 0.5, cy: 0.5, r: 0.085, fill: C, "fill-opacity": "0.35", stroke: C, "stroke-width": "0.006" }, tg);
        for (var kn = 0; kn < 5; kn++) { var qn = P(0.055, kn / 5 * 2 * Math.PI - 1.57); svgEl("circle", { cx: qn[0], cy: qn[1], r: 0.011, fill: "#14171b", stroke: c2s, "stroke-width": "0.004" }, tg); }
        if (meet) spin(tg, "3s");
        return base;
      }
      if (st === "parking") {
        // Dec 27: no full-circle backdrop, so the round turf edge doesn't show behind the shape
        var swd = 0.065, sl = 0.13, rows = [-0.31, -0.18, 0.04, 0.17], filled = meet ? [[0, 0], [0, 1], [0, 3], [0, 4], [1, 0], [1, 2], [1, 3], [1, 5], [2, 0], [2, 1], [2, 3], [2, 4], [3, 1], [3, 2], [3, 4]] : [[0, 1], [0, 4], [1, 2], [1, 5], [2, 0], [2, 3], [3, 2], [3, 4], [1, 0]];
        rows.forEach(function (fy, ri) {
          var y = 0.5 + fy, half = Math.sqrt(Math.max(0, 0.215 - Math.pow(Math.max(Math.abs(fy), Math.abs(fy + 0.13)), 2))), n = Math.floor(half * 2 / swd), x0 = 0.5 - n * swd / 2;
          for (var i3 = 0; i3 <= n; i3++) E("line", { x1: (x0 + i3 * swd).toFixed(4), y1: y.toFixed(4), x2: (x0 + i3 * swd).toFixed(4), y2: (y + sl).toFixed(4), stroke: "#f2f2f2", "stroke-opacity": "0.85", "stroke-width": "0.005" });
          E("line", { x1: x0.toFixed(4), y1: (ri % 2 ? y : y + sl).toFixed(4), x2: (x0 + n * swd).toFixed(4), y2: (ri % 2 ? y : y + sl).toFixed(4), stroke: "#f2f2f2", "stroke-opacity": "0.85", "stroke-width": "0.005" });
          filled.filter(function (f) { return f[0] === ri && f[1] < n; }).forEach(function (f) { E("rect", { x: (x0 + f[1] * swd + swd * 0.18).toFixed(4), y: (y + sl * 0.12).toFixed(4), width: (swd * 0.64).toFixed(4), height: (sl * 0.76).toFixed(4), rx: (swd * 0.18).toFixed(4), fill: C, "fill-opacity": "0.85", stroke: "#14171b", "stroke-width": "0.004" }); });
        });
        [[0.35, 0.485, 1], [0.65, 0.485, 1], [0.425, 0.85, -1]].forEach(function (v) { var x = v[0], y = v[1], dr2 = v[2]; E("path", { d: "M" + (x - dr2 * 0.06) + " " + y + "L" + (x + dr2 * 0.025) + " " + y + "M" + (x + dr2 * 0.025) + " " + (y - 0.02) + "L" + (x + dr2 * 0.06) + " " + y + "L" + (x + dr2 * 0.025) + " " + (y + 0.02) + "Z", stroke: c2s, "stroke-width": "0.008", fill: c2s }); });
        return base;
      }
      if (st === "turbo") {
        var hd = ""; for (var k10 = 0; k10 <= 120; k10++) { var t2 = k10 / 120, a10 = -1.2 + t2 * 5.6, q10 = P(0.5 * (0.58 + 0.36 * t2), a10); hd += (k10 ? "L" : "M") + q10[0] + " " + q10[1]; }
        var e2 = P(0.29, 4.4);
        E("path", { d: hd + "L" + e2[0] + " " + e2[1] + "Z", fill: c2s, "fill-opacity": "0.18", stroke: "#14171b", "stroke-width": "0.018", "stroke-linejoin": "round" });
        E("path", { d: hd + "L" + e2[0] + " " + e2[1] + "Z", fill: "none", stroke: C, "stroke-width": "0.008", "stroke-linejoin": "round" });
        E("circle", { cx: 0.5, cy: 0.5, r: 0.26, fill: "#0b0d12", "fill-opacity": "0.45", stroke: C, "stroke-opacity": "0.7", "stroke-width": "0.006" });
        var wg = E("g", {});
        for (var k11 = 0; k11 < 11; k11++) { var a11 = k11 / 11 * 2 * Math.PI, bd3 = ""; for (var j2 = 0; j2 <= 12; j2++) { var t3 = j2 / 12, q11 = P(0.06 + 0.185 * t3, a11 + t3 * 1.1); bd3 += (j2 ? "L" : "M") + q11[0] + " " + q11[1]; } svgEl("path", { d: bd3, fill: "none", stroke: C, "stroke-width": k11 % 2 ? "0.006" : "0.01", "stroke-linecap": "round" }, wg); }
        svgEl("circle", { cx: 0.5, cy: 0.5, r: 0.06, fill: C, "fill-opacity": "0.4", stroke: C, "stroke-width": "0.006" }, wg);
        spin(wg, meet ? "1.5s" : "6s");
        if (meet) { var glow = E("circle", { cx: 0.5, cy: 0.5, r: 0.26, fill: "#ff6a00", "fill-opacity": "0.12" }); anim(glow, { attributeName: "fill-opacity", values: "0.05;0.22;0.05", dur: "1.4s" }); }
        return base;
      }
      return base;
    }
    if (st === "freeroam") {   // 🎮 Free Roam (update-86): Hot Zone siren sweep every day; blocky Territory zone on the crew's meet day
      if (FR_PREVIEW_MEET || (c.id && frMeetDay(c.id))) {
        var tz = bboxPat(), N = 16, g = 1 / N, cells = {}, zfill = "", zedge = "", f4 = function (v) { return v.toFixed(4); };
        for (var gi = 0; gi < N; gi++) for (var gj = 0; gj < N; gj++) {
          if ([[0, 0], [1, 0], [0, 1], [1, 1]].every(function (q) { return Math.hypot((gi + q[0]) * g - 0.5, (gj + q[1]) * g - 0.5) <= 0.5; })) cells[gi + "," + gj] = 1;
        }
        Object.keys(cells).forEach(function (k) {
          var a = k.split(","), i = +a[0], j = +a[1], x = f4(i * g), y = f4(j * g), x2 = f4((i + 1) * g), y2 = f4((j + 1) * g);
          zfill += "M" + x + " " + y + "H" + x2 + "V" + y2 + "H" + x + "Z";
          if (!cells[i + "," + (j - 1)]) zedge += "M" + x + " " + y + "H" + x2;
          if (!cells[i + "," + (j + 1)]) zedge += "M" + x + " " + y2 + "H" + x2;
          if (!cells[(i - 1) + "," + j]) zedge += "M" + x + " " + y + "V" + y2;
          if (!cells[(i + 1) + "," + j]) zedge += "M" + x2 + " " + y + "V" + y2;
        });
        var zf = svgEl("path", { d: zfill, fill: "#ff2d3d", "fill-opacity": "0.3", "shape-rendering": "crispEdges" }, tz);
        anim(zf, { attributeName: "fill-opacity", values: "0.16;0.38;0.16", dur: "1.6s" });
        svgEl("path", { d: zedge, fill: "none", stroke: "#14171b", "stroke-width": "0.016", "stroke-linecap": "square" }, tz);
        svgEl("path", { d: zedge, fill: "none", stroke: "#ffffff", "stroke-width": "0.008", "stroke-linecap": "square" }, tz);
        var zd = svgEl("path", { d: zedge, fill: "none", stroke: "#ff2d3d", "stroke-width": "0.008", "stroke-dasharray": "0.03 0.03", "stroke-linecap": "square" }, tz);
        anim(zd, { attributeName: "stroke-dashoffset", values: "0;0.06", dur: "1s" });
        return { fillColor: "url(#" + id + ")", color: col, weight: 0, opacity: 0, className: "turf-plus turf-freeroam turf-fr-meet" };
      }
      stops(svgEl("radialGradient", { id: id + "-g" }, defs), [["0", col, 0.03], ["0.85", col, 0.1], ["1", col, 0.2]]);
      var hp = bboxPat(); svgEl("rect", { width: 1, height: 1, fill: "url(#" + id + "-g)" }, hp);
      var hsw = svgEl("g", {}, hp), HR = 0.485;
      [["#ff2d3d", 0], ["#2f7bff", Math.PI]].forEach(function (v) {
        for (var hk = 0; hk < 12; hk++) {
          var a0 = v[1] - hk * 0.07, a1 = a0 - 0.075, op = 1 - hk / 12;
          var hd = "M" + (0.5 + Math.cos(a0) * HR).toFixed(4) + " " + (0.5 + Math.sin(a0) * HR).toFixed(4) + "A" + HR + " " + HR + " 0 0 0 " + (0.5 + Math.cos(a1) * HR).toFixed(4) + " " + (0.5 + Math.sin(a1) * HR).toFixed(4);
          if (hk < 4) svgEl("path", { d: hd, fill: "none", stroke: v[0], "stroke-width": "0.04", "stroke-opacity": (op * 0.25).toFixed(2) }, hsw);
          svgEl("path", { d: hd, fill: "none", stroke: v[0], "stroke-width": "0.014", "stroke-opacity": op.toFixed(2), "stroke-linecap": "round" }, hsw);
        }
      });
      anim(hsw, { tag: "animateTransform", attributeName: "transform", type: "rotate", from: "0 0.5 0.5", to: "360 0.5 0.5", dur: "10s" });   // slow; runs on the shared ~12 fps clock (smilSet)
      return { fillColor: "url(#" + id + ")", color: col, weight: 1.5, opacity: 0.55, className: "turf-plus turf-freeroam" };
    }
    if (st === "ember") {   // 🔥 Ember (update-77): charred centre, glowing rim, cracked molten edge, embers drifting up
      stops(svgEl("radialGradient", { id: id + "-g" }, defs), [["0", "#1a0a05", 0.18], ["0.6", "#7c2d12", 0.28], ["0.86", "#ea580c", 0.5], ["0.96", "#fbbf24", 0.7], ["1", "#dc2626", 0.75]]);
      var ep = bboxPat(); svgEl("rect", { width: 1, height: 1, fill: "url(#" + id + "-g)" }, ep);
      for (var ei = 0; ei < 14; ei++) {
        var ex = (0.2 + ((ei * 0.379) % 0.6)).toFixed(3), ey = 0.62 + ((ei * 0.211) % 0.28);
        var es = svgEl("circle", { cx: ex, cy: ey.toFixed(3), r: (0.006 + (ei % 3) * 0.003).toFixed(3), fill: ei % 2 ? "#fbbf24" : "#ff6a00", opacity: "0" }, ep);
        var edur = (2.6 + (ei % 5) * 0.5) + "s", ebg = ((ei * 0.53) % 3).toFixed(2) + "s";
        anim(es, { attributeName: "cy", values: ey.toFixed(3) + ";" + (ey - 0.4).toFixed(3), dur: edur, begin: ebg });
        anim(es, { attributeName: "opacity", values: "0;0.95;0", dur: edur, begin: ebg });
      }
      stops(svgEl("linearGradient", { id: id + "-s", x1: "0", y1: "0", x2: "1", y2: "1" }, defs), [["0", "#fbbf24"], ["0.5", "#ff6a00"], ["1", "#dc2626"]]);
      return { fillColor: "url(#" + id + ")", color: "url(#" + id + "-s)", weight: 4, opacity: 1, dashArray: "18 3 5 3", className: "turf-plus turf-ember" };
    }
    if (st === "smoke") {
      if (!document.getElementById("sa-smoke-1")) {   // shared filters: wavy, blurred edge like tire smoke — 3 strengths, picked by on-screen size (fitSmoke)
        [["0.05", 10, 2.2], ["0.025", 22, 3], ["0.013", 42, 4.5]].forEach(function (v, i) {
          var f = svgEl("filter", { id: "sa-smoke-" + (i + 1), x: "-25%", y: "-25%", width: "150%", height: "150%" }, defs);
          svgEl("feTurbulence", { type: "fractalNoise", baseFrequency: v[0], numOctaves: "3", seed: "4", result: "n" }, f);
          svgEl("feDisplacementMap", { "in": "SourceGraphic", in2: "n", scale: String(v[1]), xChannelSelector: "R", yChannelSelector: "G", result: "d" }, f);
          svgEl("feGaussianBlur", { "in": "d", stdDeviation: String(v[2]) }, f);
        });
      }
      return { fillColor: glowFill("50%"), color: "#e9edf2", weight: 11, opacity: 0.5, className: "turf-plus turf-smoke" };
    }
    if (st === "tacho") {   // white gauge ticks, red "redline" on the upper right
      stops(svgEl("linearGradient", { id: id + "-s", x1: "0", y1: "1", x2: "1", y2: "0" }, defs), [["0", "#e9ecf2"], ["0.8", "#e9ecf2"], ["0.8", "#ff2d2d"], ["1", "#ff2d2d"]]);
      return { fillColor: glowFill("60%"), color: "url(#" + id + "-s)", weight: 9, opacity: 0.95, dashArray: "2 8", className: "turf-plus turf-tacho" };
    }
    if (st === "stripes") {   // two GT stripes in the second colour
      var sc = c2 || "#f2f4f8", lg2 = svgEl("linearGradient", { id: id, x1: "0", y1: "0", x2: "1", y2: "0", gradientTransform: "rotate(-28 .5 .5)" }, defs);
      stops(lg2, [["0.33", col, 0.1], ["0.33", sc, 0.55], ["0.45", sc, 0.55], ["0.45", col, 0.1], ["0.55", col, 0.1], ["0.55", sc, 0.55], ["0.67", sc, 0.55], ["0.67", col, 0.1]]);
      return { fillColor: "url(#" + id + ")", color: col, weight: 3, opacity: 1, className: "turf-plus turf-stripes" };
    }
    if (st === "underglow") {   // second colour = the LED glow, crew colour = the outline
      stops(svgEl("radialGradient", { id: id }, defs), [["55%", c2 || col, 0.03], ["100%", c2 || col, 0.24]]);
      return { fillColor: "url(#" + id + ")", color: col, weight: 3, opacity: 0.9, className: "turf-plus turf-underglow" };
    }
    if (st === "chameleon") {   // colour-shift paint, starting from the crew colour
      var hues = [["0", col], ["0.35", "#7c5cff"], ["0.65", "#ff4fd8"], ["1", "#ffb020"]];
      stops(svgEl("linearGradient", { id: id + "-s", x1: "0", y1: "0", x2: "1", y2: "1" }, defs), hues);
      stops(svgEl("linearGradient", { id: id, x1: "0", y1: "0", x2: "1", y2: "1" }, defs), hues.map(function (h) { return [h[0], h[1], 0.15]; }));
      return { fillColor: "url(#" + id + ")", color: "url(#" + id + "-s)", weight: 4, opacity: 1, className: "turf-plus turf-chameleon" };
    }
    var r = svgEl("radialGradient", { id: id }, defs);   // burnout
    svgEl("stop", { offset: "0", "stop-color": col, "stop-opacity": "0.02" }, r); svgEl("stop", { offset: "100%", "stop-color": col, "stop-opacity": "0.22" }, r);
    return { fillColor: "url(#" + id + ")", weight: 9, opacity: 0.85, dashArray: "3 5", className: "turf-plus turf-burnout" };
  }

  // Smoke Show turfs (Dec 16): the smoke effect is in screen pixels, so a big circle (desktop, zoomed in) looked like a plain ring.
  // Pick a stronger smoke + wider haze for bigger circles; re-checked after every zoom and preview.
  function fitSmoke() {
    $$(".turf-plus").forEach(function (p) {
      if (!p.classList.contains("turf-smoke")) { p.style.removeProperty("--smoke"); p.style.removeProperty("stroke-width"); return; }
      var r = 50; try { r = p.getBBox().width / 2; } catch (e) {}
      var k = r < 70 ? 1 : r < 170 ? 2 : 3;
      p.style.setProperty("--smoke", "url(#sa-smoke-" + k + ")");
      p.style.setProperty("stroke-width", [11, 18, 28][k - 1] + "px");
    });
  }
  // Every turf location: each crew's main turf + any extra locations it added (same name & logo).
  // Turfs that share (roughly) the same centre are drawn as one (striped in both crews' colours).
  var EXTRA_TURFS = (REMOTE.turfs || []).filter(function (x) { return crewById[x.crew_id] && num(x.lat) !== null && num(x.lng) !== null; });
  var turfPoints = [];
  CREWS.forEach(function (c) { if (c.turf) turfPoints.push({ crew: c, turf: c.turf, area: c.area, main: true }); });
  EXTRA_TURFS.forEach(function (x) {
    var c = crewById[x.crew_id];
    turfPoints.push({ crew: c, turf: { center: [num(x.lat), num(x.lng)], radius: Math.round(Math.min(MAX_TURF_KM, num(x.radius_km) || 3) * 1000) }, area: str(x.area) || c.area, main: false, id: x.id, look: str(x.plus_style) || null });
  });
  var turfs = [];
  turfPoints.forEach(function (pt) {
    var c = pt.crew, tf = pt.turf;
    if (tf.center) {
      var g = turfs.find(function (t) { return t.center && km(t.center, tf.center) < 0.6; });
      if (g) {
        if (g.crews.indexOf(c) < 0) g.crews.push(c);
        if (pt.main) g.mains.push(c.id);
        g.radius = Math.max(g.radius, tf.radius || 3000); return;
      }
      turfs.push({ center: tf.center, radius: tf.radius || 3000, crews: [c], area: pt.area, mains: pt.main ? [c.id] : [], tid: pt.main ? null : pt.id, look: pt.main ? null : pt.look });
    } else if (tf.polygon) {
      turfs.push({ polygon: tf.polygon, crews: [c], area: pt.area, mains: pt.main ? [c.id] : [] });
    }
  });

  var turfLayer = L.layerGroup().addTo(map);
  var blipLayer = L.layerGroup().addTo(map);
  var crewMarker = {}; // crew id -> marker
  var CLUB = { car: { icon: "🚗", label: "Car club" }, motor: { icon: "🏍️", label: "Motor club" }, mixed: { icon: "🚗🏍️", label: "Car & motor club" } };
  function clubOf(c) { return CLUB[c.club] || CLUB.car; }
  function clubTag(c) { var k = clubOf(c); return "<span class='club-tag'>" + k.icon + " " + esc(k.label) + "</span>"; }

  turfs.forEach(function (t, i) {
    var colors = t.crews.map(function (c) { return c.color; });
    var style = {
      renderer: turfRenderer,
      color: colors[0],
      weight: 2, opacity: 0.8,
      fillColor: hatch("turf-" + i, colors), fillOpacity: 1
    };
    // Crew Plus look on a crew's own turf (shared spots keep the normal mixed stripes so nobody takes them over)
    var solo = t.crews.length === 1 ? t.crews[0] : null;
    t._l3 = null;   // Dec 31: the look this turf wears, for the 🏙️ 3D view (lookSvg)
    if (solo && solo.plus) { Object.assign(style, plusTurf("plus-" + i, solo, lookOf(t, solo))); t._l3 = { c: solo, k: lookOf(t, solo) }; }
    if (solo && SHAPE_TEST && SHAPES[SHAPE_TEST]) Object.assign(style, plusTurf("shp-" + i, { id: solo.id, name: solo.name, area: solo.area, founded: solo.founded, color: solo.color, plus: { style: SHAPE_TEST, color2: solo.color } }, SHAPE_TEST));
    var frT = solo && TRIAL[solo.id] ? solo : null;   // update-86: Free Roam turf trial (any crew, until Jan 2)
    if (frT) { Object.assign(style, plusTurf("fr-" + i, { id: solo.id, color: solo.color, plus: { style: "freeroam", color2: solo.color } }, "freeroam")); t._l3 = { c: { id: solo.id, color: solo.color, plus: { style: "freeroam", color2: solo.color } }, k: "freeroam" }; }
    var evT = !EVENT_EMERALD ? null : solo ? evLookOf(solo) : sharedEvLook(t.crews);   // shared turfs: see sharedEvLook
    var evAll = EVENT_EMERALD && !solo ? sharedEvPicks(t.crews) : [], evStyles = null;
    if (evAll.length > 1) {   // Dec 17: crews on a shared turf picked different looks -> the turf takes turns showing each one
      evStyles = evAll.map(function (k, j) { return plusTurf("ev-" + i + "-" + j, { color: colors[0], plus: { style: k, color2: "#3ddc84" } }, k); });
      t._l3 = { c: { color: colors[0], plus: { style: evAll[0], color2: "#3ddc84" } }, k: evAll[0] };
      evT = null; Object.assign(style, evStyles[0]);
    }
    if (evT) { Object.assign(style, plusTurf("ev-" + i, { color: colors[0], plus: { style: evT, color2: "#3ddc84" } }, evT)); t._l3 = { c: { color: colors[0], plus: { style: evT, color2: "#3ddc84" } }, k: evT }; }   // event: every turf
    var shape = t.center ? L.circle(t.center, Object.assign({ radius: t.radius }, style))
                         : L.polygon(t.polygon, style);
    var turfPopOpts = { maxWidth: Math.min(300, window.innerWidth - 50), maxHeight: Math.max(260, Math.round(window.innerHeight * 0.62)), autoPanPaddingTopLeft: [12, 80], autoPanPaddingBottomRight: [12, 90] };
    shape.bindPopup(function () { return turfPopup(t); }, turfPopOpts);
    if (t.center && ((solo && solo.plus) || frT || evT || evStyles)) {   // Dec 17: event turfs too, so smaller ones sit on top of bigger ones
      // Crew Plus turfs sit on top of other crews' turfs: a dark "cut-out" disc hides the stripes underneath,
      // so the Plus look reads clearly where turfs overlap (raisePlusTurfs puts both on top).
      var frLook = solo && (frT || (solo.plus && (lookOf(t, solo) === "freeroam" || SHAPES[lookOf(t, solo)])));   // Free Roam + Custom Shop shapes   // Free Roam: lighter backing disc, none on meet days (the blocky zone stands alone)
      var baseOp = frLook ? (frMeetDay(solo.id) || (solo.plus && SHAPES[lookOf(t, solo)]) ? 0 : 0.35) : 0.82;
      t._fr = !!frLook;
      if (baseOp) { t._base = L.circle(t.center, { renderer: turfRenderer, radius: t.radius, stroke: false, fillColor: "#0b0d12", fillOpacity: baseOp, interactive: false }); turfLayer.addLayer(t._base); }
    }
    // Jan 1 fix: Leaflet makes a NEW path element every time the turf layer is switched back on (filter tray 🚩),
    // which dropped the turf-path class and the --c / --c2 colours → Smoke Show lost its smoke, glows went flat.
    // So the decoration is re-applied on every "add", not just once.
    var decoTurf = function () {
      if (!shape._path) return;
      shape._path.classList.add("turf-path");   // Dec 22: Shattered World gives plain turfs an ember glow
      if (solo && solo.plus) { shape._path.style.setProperty("--c", solo.color); shape._path.style.setProperty("--c2", solo.plus.color2 || solo.color); }
    };
    shape.on("add", function () { decoTurf(); clearTimeout(decoTurf.t); decoTurf.t = setTimeout(fitSmoke, 50); });
    turfLayer.addLayer(shape);
    decoTurf();
    if (evStyles) evCycleAdd(shape, evStyles);

    var pos = t.center || shape.getBounds().getCenter();
    var stack = t.crews.map(function (c) {
      var evC = EVENT_EMERALD ? evLookOf(c) : null;   // update-67/69: the crew's event look, or none if they opted out
      var pl = evC ? " plus plus-" + evC : c.plus ? " plus plus-" + (solo ? lookOf(t, c) : c.plus.style) : "";
      return "<div class='blip-slot" + pl + "' style='--c:" + esc(c.color) + (c.plus ? ";--c2:" + esc(c.plus.color2) : "") + "'>" + (c.plus || evC ? "<span class='plus-ring'></span>" : "") + "<div class='blip' style='--c:" + esc(c.color) + "'>" +
        (c.logo ? "<img src='" + esc(thumb(c.logo)) + "' alt='' onerror=\"this.replaceWith(Object.assign(document.createElement('div'),{className:'initials',textContent:'" + esc(initials(c.name)) + "'}))\">"
                : "<div class='initials'>" + esc(initials(c.name)) + "</div>") + "</div>" +
        "<span class='club-badge" + (c.club === "mixed" ? " mixed" : "") + "' title='" + esc(clubOf(c).label) + "'>" + clubOf(c).icon + "</span></div>";
    }).join("");
    var w = 46 + (t.crews.length - 1) * 30;
    var all = t.crews.map(function (c) { return c.name; }), names = all.join(" & ");
    // map label: "A" · "A & B" · "A, B & 2 more" (same style as the pulling-up list); full names stay in the tooltip
    var label = all.length <= 2 ? names : all[0] + ", " + all[1] + " & " + (all.length - 2) + " more";
    var icon = L.divIcon({
      className: "blip-wrap", iconSize: [w, 46], iconAnchor: [w / 2, 23], popupAnchor: [0, -22],
      html: "<div class='blip-stack'>" + stack + "</div><div class='blip-name" + (all.length > 1 ? " many" : "") + (solo && solo.plus ? " plus-name-" + lookOf(t, solo) : "") + "' style='--c:" + esc(colors[0]) + "'>" + esc(label) + "</div>"
    });
    var m = L.marker(pos, { icon: icon, title: names, riseOnHover: true })
      .bindPopup(function () { var ps = nearPlaces(pos); return ps.length ? spotPopup(nearTurfs(pos), ps) : turfPopup(t); }, turfPopOpts);
    blipLayer.addLayer(m);
    t._shape = shape; t._marker = m;
    // "Show on map" / share links go to a crew's main turf
    t.crews.forEach(function (c) { if (t.mains.indexOf(c.id) > -1 || !crewMarker[c.id]) { crewMarker[c.id] = m; c._turf = t; c._pos = pos; } });
  });

  function raisePlusTurfs() {
    // biggest first, so a smaller Plus turf always ends up above a bigger one it overlaps (both stay visible)
    turfs.filter(function (t) { return (t._base || t._fr) && turfLayer.hasLayer(t._shape); })
      .sort(function (a, b) { return b.radius - a.radius; })
      .forEach(function (t) { if (t._base) t._base.bringToFront(); t._shape.bringToFront(); });
  }
  raisePlusTurfs(); fitSmoke(); map.on("zoomend", fitSmoke);
  if (EVENT_EMERALD) setTimeout(function () {   // once a day while the event runs
    var day = new Date().toISOString().slice(0, 10);
    if (store.get("evDoom6", "") === day) return;
    store.set("evDoom6", day);
    toast("🟢 Doomsday premiere week", "6 free event looks until Monday 6 AM. Crew leaders pick theirs in Manage. Event deal: all 6 to keep for ₱499 until Monday.", 8000);
  }, 2500);

  function turfPopup(t, only) {   // only = one crew from a shared turf (opened from the list, with "‹ Back")
    var area = t.area || t.crews[0].area || "";
    if (!only && t.crews.length > 1) return spotPopup([t], [], area);   // shared turf: list of crews, tap one to open it (Dec 6)
    if (only) t = Object.assign({}, t, { crews: [only] });
    var many = false;
    var html = "<div class='pop" + (many ? " pop-many" : "") + "'>";
    // several crews share this spot: short title, then one collapsible row per crew (one open at a time)
    html += "<h3>" + esc(many ? t.crews.length + " crews" + (area ? " in " + area : " here") : t.crews[0].name) + "</h3>";
    if (!many) html += "<div class='sub'>" + esc(area) + "</div>";
    else html += "<div class='sub'>Tap a crew to see more</div>";
    t.crews.forEach(function (c) {
      var link = safeUrl(c.link);
      var head = "<div class='crew-row' style='--c:" + esc(c.color) + "'>" +
        (c.logo ? "<img src='" + esc(thumb(c.logo)) + "' alt=''>" : "") +
        "<div>" + (link && !many ? "<a href='" + esc(link) + "' target='_blank' rel='noopener'>" + esc(c.name) + " ↗</a>" : "<b>" + esc(c.name) + "</b>") +
        (c.verified ? " <span class='verified' title='Verified crew'>✔</span>" : "") + plusBadge(c) + "<br>" + clubTag(c) +
        (MEMBERS_N[c.id] ? " <span class='muted small'>· " + crewTurfKm(c.id) + " km turf</span>" : "") + (c.plus ? "<br>" + plusLook(c, many ? null : lookOf(t, c)) : "") +
        (!many ? crewTagsHtml(c, "<br>", "") : "") +
        "</div></div>" + (!many ? crewAboutHtml(c, true) : "");
      if (!many) { html += head + crewButtons(c) + adminButtons("crew", c); return; }
      html += "<details class='crew-acc' data-crew-acc><summary>" + head + "</summary><div class='crew-acc-body'>" +
        (link ? "<a class='crew-acc-link' href='" + esc(link) + "' target='_blank' rel='noopener'>Open " + esc(c.name) + "'s page ↗</a>" : "") +
        crewTagsHtml(c, "<div>", "</div>") +
        crewButtons(c) + adminButtons("crew", c) + reportLink("crew", c, "") + "</div></details>";
    });
    var ids = t.crews.map(function (c) { return c.id; });
    var ups = EVENTS.filter(function (e) { return ids.indexOf(e.host) > -1; }).slice(0, 3);
    if (ups.length) {
      html += "<div class='upcoming'><b>Upcoming</b>";
      ups.forEach(function (e) {
        html += "<div><a data-goto-meet='" + esc(e.id) + "'>" + esc(e.title) + "</a> <span class='muted'>· " + esc(countdown(e)) + "</span></div>";
      });
      html += "</div>";
    }
    html += "<div class='actions'><button class='btn sm' data-share='crew=" + esc(t.crews[0].id) + "'>Share</button><button class='btn sm' data-qr='crew=" + esc(t.crews[0].id) + "'>QR code</button>" + btn3d("crew", t.crews[0].id) + "</div>";
    if (!many) html += reportLink("crew", t.crews[0], "");
    return html + "</div>";
  }
  document.addEventListener("toggle", function (e) {   // shared-turf popup: opening one crew closes the others
    var d = e.target; if (!d || !d.matches || !d.matches("[data-crew-acc]") || !d.open) return;
    var box = d.closest(".pop"); if (box) box.querySelectorAll("[data-crew-acc][open]").forEach(function (x) { if (x !== d) x.open = false; });
    var pop = d.closest(".leaflet-popup-content"); if (pop) setTimeout(function () { d.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, 30);
  }, true);

  // A crew pin and a shop pin on the same spot (Dec 6): tapping either one lists both, like a shared turf
  var SPOT_M = 60;   // metres
  function nearTurfs(ll) {
    return turfs.filter(function (t) { return t._marker && blipLayer.hasLayer(t._marker) && map.distance(ll, t._marker.getLatLng()) < SPOT_M; });
  }
  function nearPlaces(ll, any) {
    if (!any && !map.hasLayer(placeLayer)) return [];
    var out = [];
    PLACES.forEach(function (p) { if (map.distance(ll, p.coords) < SPOT_M) out.push({ p: p, br: null }); });
    BRANCHES.forEach(function (b) { if (map.distance(ll, b.coords) < SPOT_M) out.push({ p: placeById[b.place_id], br: b }); });
    return out;
  }
  function spotPopup(ts, ps, area) {
    var crews = [];
    ts.forEach(function (t) { t.crews.forEach(function (c) { if (crews.indexOf(c) < 0) crews.push(c); }); });
    var title = (crews.length ? crews.length + (crews.length === 1 ? " crew" : " crews") : "") + (crews.length && ps.length ? " & " : "") +
      (ps.length ? ps.length + (ps.length === 1 ? " place" : " places") : "") + (!ps.length && area ? " in " + area : " here");
    var html = "<div class='pop pop-many pop-spot'><h3>" + esc(title) + "</h3><div class='sub'>" + (ps.length ? "Tap one to see more" : "Tap a crew to see more") + "</div>";
    crews.forEach(function (c) {   // each row opens that crew's normal card in this popup ("‹ Back" returns here)
      html += "<button type='button' class='spot-row' data-spot-crew='" + esc(c.id) + "'><div class='crew-row' style='--c:" + esc(c.color) + "'>" +
        (c.logo ? "<img src='" + esc(thumb(c.logo)) + "' alt=''>" : "") + "<div><b>" + esc(c.name) + "</b>" +
        (c.verified ? " <span class='verified' title='Verified crew'>✔</span>" : "") + plusBadge(c) + "<br>" + clubTag(c) +
        (MEMBERS_N[c.id] ? " <span class='muted small'>· " + crewTurfKm(c.id) + " km turf</span>" : "") + "</div></div><span class='spot-chev'>›</span></button>";
    });
    ps.forEach(function (x) {
      var k = catOf(x.p), area = x.br ? x.br.area : x.p.area;
      html += "<button type='button' class='spot-row' data-spot-place='" + esc(x.p.id) + "'" + (x.br ? " data-spot-br='" + esc(x.br.id) + "'" : "") + "><div class='crew-row'>" +
        "<span class='spot-ico' style='--c:" + k.color + "'>" + placeSvg(x.p, 18) + "</span><div><b>" + esc(x.p.name) + "</b><br>" +
        "<span class='muted small'>" + esc(k.label) + (area ? " · " + esc(area) : "") + "</span></div></div><span class='spot-chev'>›</span></button>";
    });
    var ids = crews.map(function (c) { return c.id; });
    var ups = EVENTS.filter(function (e) { return ids.indexOf(e.host) > -1; }).slice(0, 3);
    if (ups.length) html += "<div class='upcoming'><b>Upcoming</b>" + ups.map(function (e) {
      return "<div><a data-goto-meet='" + esc(e.id) + "'>" + esc(e.title) + "</a> <span class='muted'>· " + esc(countdown(e)) + "</span></div>"; }).join("") + "</div>";
    return html + "</div>";
  }

  function spotRemeasure() { var pp = map._popup; if (pp && pp.isOpen() && pp._updateLayout) { pp._updateLayout(); pp._updatePosition(); pp._adjustPan(); } }
  document.addEventListener("click", function (e) {   // combined crew + shop popup: open one, or go back to the list
    var back = e.target.closest("[data-spot-back]"), row = !back && e.target.closest("[data-spot-crew], [data-spot-place]");
    if (!back && !row) return;
    var box = e.target.closest(".leaflet-popup-content"); if (!box) return;
    e.preventDefault(); e.stopPropagation();
    if (back) { if (box._spotList) box.innerHTML = box._spotList; box._spotList = null; spotRemeasure(); return; }
    var html = "";
    if (row.dataset.spotCrew) {
      var c = crewById[row.dataset.spotCrew], ll = map._popup && map._popup.getLatLng();
      var t = c && (turfs.filter(function (x) { return x.crews.indexOf(c) > -1 && x._marker && ll && map.distance(ll, x._marker.getLatLng()) < SPOT_M; })[0] || c._turf);
      if (t) html = turfPopup(t, c);
    } else {
      var p = placeById[row.dataset.spotPlace], br = row.dataset.spotBr ? BRANCHES.filter(function (b) { return b.id === row.dataset.spotBr; })[0] : null;
      if (p) html = placePopup(p, br);
    }
    if (!html) return;
    box._spotList = box.innerHTML;
    box.innerHTML = "<button type='button' class='spot-back' data-spot-back>‹ Back</button>" + html;
    box.scrollTop = 0; spotRemeasure();
  });

  // Car club / motor club filters (car & motor clubs show while either one is on). Crews only: meets have their own 🏁 button (Dec 16).
  var showClub = { car: true, motor: true };
  function turfVisible(t) {
    return t.crews.some(function (c) { var k = c.club || "car"; return k === "mixed" ? (showClub.car || showClub.motor) : showClub[k]; });
  }
  function applyClubFilter() {
    turfs.forEach(function (t) {
      if (!t._marker) return;
      var on = turfVisible(t);
      if (on) { if (t._base && !turfLayer.hasLayer(t._base)) turfLayer.addLayer(t._base); if (!turfLayer.hasLayer(t._shape)) turfLayer.addLayer(t._shape); if (!blipLayer.hasLayer(t._marker)) blipLayer.addLayer(t._marker); }
      else { if (t._base) turfLayer.removeLayer(t._base); turfLayer.removeLayer(t._shape); blipLayer.removeLayer(t._marker); }
    });
    raisePlusTurfs();
    ["car", "motor"].forEach(function (k) { var b = $("#btn-" + k); b.classList.toggle("active", showClub[k]); b.setAttribute("aria-pressed", showClub[k] ? "true" : "false"); });
  }
  ["car", "motor"].forEach(function (k) {
    $("#btn-" + k).onclick = function () {
      showClub[k] = !showClub[k]; map.closePopup(); applyClubFilter();
    };
  });

  // 🏁 Meets on/off (Dec 16) — separate from the car/motor club buttons
  function setMeetsShown(on) {
    if (on) map.addLayer(meetLayer); else { map.removeLayer(meetLayer); if (typeof hideRouteLine === "function") hideRouteLine(); }
    var b = $("#btn-meets"); if (b) { b.classList.toggle("active", on); b.setAttribute("aria-pressed", on ? "true" : "false"); }
  }
  $("#btn-meets").onclick = function () { map.closePopup(); setMeetsShown(!map.hasLayer(meetLayer)); };
  $("#btn-turf").onclick = function () {
    var on = map.hasLayer(turfLayer);
    if (on) map.removeLayer(turfLayer); else map.addLayer(turfLayer);
    this.classList.toggle("active", !on);
    smilSet();
  };

  /* ---------------- places: mechanic shops, car washes & more ---------------- */
  var PLACE_CATS = {
    mechanic:  { label: "Mechanic",     color: "#4da3ff", icon: "M22.7 19 13.6 9.9c.9-2.3.4-5-1.5-6.9-2-2-5-2.4-7.4-1.3L9 6 6 9 1.6 4.7C.4 7.1.9 10.1 2.9 12.1c1.9 1.9 4.6 2.4 6.9 1.5l9.1 9.1c.4.4 1 .4 1.4 0l2.3-2.3c.5-.4.5-1.1.1-1.4Z" },
    carwash:   { label: "Car wash",     color: "#2dd4bf", icon: "M12 2.7c-.3 0-.5.1-.7.4C9.2 6.1 6 10.5 6 14a6 6 0 0 0 12 0c0-3.5-3.2-7.9-5.3-10.9-.2-.3-.4-.4-.7-.4Z" },
    detailing: { label: "Detailing",    color: "#c084fc", icon: "M12 2l2.4 6.6L21 11l-6.6 2.4L12 20l-2.4-6.6L3 11l6.6-2.4L12 2Zm7 13 1 2.6 2.6 1-2.6 1L19 22l-1-2.4-2.6-1 2.6-1L19 15Z" },
    tint:      { label: "Tint & Wrap",  color: "#94a3b8", icon: "M3 5h18v4H3V5Zm0 6h18v8H3v-8Zm2 2v4h14v-4H5Z" },
    tires:     { label: "Tires & Mags", color: "#f97316", icon: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm0 4a6 6 0 1 1 0 12 6 6 0 0 1 0-12Zm0 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z" },
    parts:     { label: "Parts",        color: "#facc15", icon: "M21 7.5 12 2 3 7.5v9L12 22l9-5.5v-9ZM12 4.3l6.4 3.9L12 12 5.6 8.2 12 4.3Z" },
    cafe:      { label: "Coffee shop",  color: "#c08b5c", icon: "M4 8h13v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V8Zm13 1.5h1.5a2.5 2.5 0 0 1 0 5H16.6c.2-.5.3-1 .4-1.6h1.5a.9.9 0 0 0 0-1.8H17V9.5ZM3 20h15v2H3v-2ZM7.5 2h2v4h-2V2Zm4 0h2v4h-2V2Z" },   // Dec 18 (update-74)
    food:      { label: "Food spot",    color: "#f59e0b", icon: "M5 2h2v7h1V2h2v7h1V2h2v8a3 3 0 0 1-2 2.8V22H9v-9.2A3 3 0 0 1 5 10V2Zm11 0c2.2 0 4 2.2 4 6v5h-2v9h-2V2Z" },
    gas:       { label: "Gas station",  color: "#e2e8f0", icon: "M4 3h10v18H4V3Zm2 2v5h6V5H6Zm9 4 2-2 1.5 1.5L17 10v7a1 1 0 0 0 2 0v-6h2v6a3 3 0 0 1-6 0V9Z" },
    meetspot:  { label: "Parking / open lot", color: "#a3e635", icon: "M7 3h6a6 6 0 0 1 0 12h-2v6H7V3Zm4 4v4h2a2 2 0 0 0 0-4h-2Z" },   // the old "Meet spot" type (Dec 18)
    mall:      { label: "Mall",         color: "#ff8fab", icon: "M6 7V6a6 6 0 0 1 12 0v1h3l-1.2 14.1A2 2 0 0 1 17.8 23H6.2a2 2 0 0 1-2-1.9L3 7h3Zm2 0h8V6a4 4 0 0 0-8 0v1Zm-1 4a1 1 0 0 0 2 0V9H7v2Zm8 0a1 1 0 0 0 2 0V9h-2v2Z" },   // Dec 18 (update-73)
    motoshop:  { label: "Motor shop",   color: "#f43f5e", icon: "M5 18a3 3 0 1 1 0-6 3 3 0 0 1 0 6Zm14 0a3 3 0 1 1 0-6 3 3 0 0 1 0 6ZM5 16a1 1 0 1 0 0-2 1 1 0 0 0 0 2Zm14 0a1 1 0 1 0 0-2 1 1 0 0 0 0 2ZM14 5h3l2.5 6.2A4.5 4.5 0 0 0 15 14h-4l-2-4H5.5L7 8h4l1 2h2.2L13.4 7H14V5Z" }
  };
  var PLACE_TAGS = ["JDM", "Euro", "American", "Korean", "Diesel", "Tuning / ECU", "Engine", "Transmission", "Suspension",
    "Brakes", "Bodywork / Paint", "Electrical", "Aircon", "Exhaust", "Wheels / Alignment", "Ceramic coating", "PPF",
    "Interior", "Motorcycle", "24/7"];
  // Which specialties make sense for each type of place (the submit form only shows these).
  var TAGS_BY_CAT = {
    mechanic:  ["JDM", "Euro", "American", "Korean", "Diesel", "Tuning / ECU", "Engine", "Transmission", "Suspension",
                "Brakes", "Bodywork / Paint", "Electrical", "Aircon", "Exhaust", "Wheels / Alignment", "Motorcycle", "24/7"],
    carwash:   ["Ceramic coating", "24/7"],
    detailing: ["Ceramic coating", "PPF", "Interior", "Bodywork / Paint", "Motorcycle"],
    tint:      ["PPF", "Ceramic coating", "Motorcycle"],
    tires:     ["Wheels / Alignment", "Brakes", "Suspension", "Motorcycle", "24/7"],
    parts:     ["JDM", "Euro", "American", "Korean", "Diesel", "Engine", "Suspension", "Exhaust", "Brakes", "Electrical", "Motorcycle"],
    motoshop:  ["Tuning / ECU", "Engine", "Suspension", "Brakes", "Electrical", "Exhaust", "Wheels / Alignment", "Bodywork / Paint", "24/7"],
    meetspot:  [],
    mall:      [],
    cafe:      [],
    food:      [],
    gas:       []
  };
  // Spot features (Dec 9): a separate group from specialties — is this a good place for a meet? Stored in tags as "spot:<key>".
  var SPOT_FEATS = [["welcome", "✅", "Meet spot"], ["lowered", "🛞", "Lowered-friendly"], ["bigpark", "🅿️", "Big parking"], ["motor", "🏍️", "Motor parking"],
    ["late", "🌙", "Open late"], ["guarded", "🛡️", "Guarded"], ["cr", "🚻", "Restrooms"], ["photo", "📸", "Photo spot"],
    ["ev", "⚡", "EV charging"]];   // Dec 23: EV chargers, any place type (gas stations, malls, hotels, dealers…)
  var FEAT = {}; SPOT_FEATS.forEach(function (f) { FEAT[f[0]] = { icon: f[1], label: f[2] }; });
  function featsOf(p) { return (p.feats || []).filter(function (k) { return FEAT[k]; }); }
  var HANGOUT = { meetspot: 1, mall: 1, cafe: 1, food: 1, gas: 1 };   // Dec 20: places people hang out at (vs shops)
  function featLabel(k, cat) { return k === "welcome" && !HANGOUT[cat] ? "Meets welcome" : FEAT[k].label; }   // a shop isn't a "meet spot", it just welcomes meets
  function catOf(p) { return PLACE_CATS[p.category] || PLACE_CATS.mechanic; }
  function placeSvg(p, size) { return "<svg viewBox='0 0 24 24' width='" + size + "' height='" + size + "'><path d='" + catOf(p).icon + "'/></svg>"; }
  var placeById = {};
  PLACES.forEach(function (p) { placeById[p.id] = p; });
  var placeLayer = L.layerGroup().addTo(map);
  var placeMarker = {}, branchMarker = {};
  // Shop branches: same shop, more pins (each can have its own phone / hours).
  var BRANCHES = (REMOTE.branches || []).filter(function (b) { return placeById[b.place_id] && num(b.lat) !== null && num(b.lng) !== null; })
    .map(function (b) { return { id: str(b.id), place_id: str(b.place_id), area: str(b.area), phone: str(b.phone), hours: str(b.hours), coords: [num(b.lat), num(b.lng)] }; });
  function branchesOf(pid) { return BRANCHES.filter(function (b) { return b.place_id === pid; }); }
  function placeSpots(p) { return [p.coords].concat(branchesOf(p.id).map(function (b) { return b.coords; })); }
  function nearestKm(spots) { return Math.min.apply(null, spots.map(function (s) { return km(myPos, s); })); }
  function placeIcon(p, ll) {
    var nudge = ll && turfs.some(function (t) { return t._marker && map.distance(ll, t._marker.getLatLng()) < SPOT_M; }) ? 22 : 0;   // sits on a crew pin: move to its top-right corner
    return L.divIcon({ className: "blip-wrap", iconSize: [30, 30], iconAnchor: [15 - nudge, 15 + nudge], popupAnchor: [nudge, -14 - nudge],
      html: "<div class='place-blip' style='--c:" + catOf(p).color + "'>" + placeSvg(p, 15) + "</div>" });
  }
  var POPUP_OPTS = { maxWidth: Math.min(320, window.innerWidth - 50), autoPanPaddingTopLeft: [12, 80], autoPanPaddingBottomRight: [12, 90] };
  PLACES.forEach(function (p) {
    var m = L.marker(p.coords, { icon: placeIcon(p, p.coords), title: p.name, zIndexOffset: 200 }).bindPopup(function () { var ts = nearTurfs(p.coords); return ts.length ? spotPopup(ts, nearPlaces(p.coords, true)) : placePopup(p); }, POPUP_OPTS);
    placeLayer.addLayer(m); placeMarker[p.id] = m;
  });
  BRANCHES.forEach(function (b) {
    var p = placeById[b.place_id];
    var m = L.marker(b.coords, { icon: placeIcon(p, b.coords), title: p.name + " · " + b.area, zIndexOffset: 200 }).bindPopup(function () { var ts = nearTurfs(b.coords); return ts.length ? spotPopup(ts, nearPlaces(b.coords, true)) : placePopup(p, b); }, POPUP_OPTS);
    placeLayer.addLayer(m); branchMarker[b.id] = m;
  });
  var MYPLACES = {};   // shops you added (you can manage their branches)
  function canManagePlace(p) { return p._src === "sheet" && authValid() && (ROLE.admin || !!MYPLACES[p.id]); }
  function placePopup(p, br) {
    var c = catOf(p), here = br ? br.coords : p.coords, dest = here[0] + "," + here[1], link = safeUrl(p.link);
    var phone = (br && br.phone) || p.phone, hours = (br && br.hours) || p.hours, list = branchesOf(p.id);
    var html = "<div class='pop'>" + (p.photo ? "<div class='pop-photo' style=\"--img:url('" + esc(thumb(p.photo)) + "')\"><img src='" + esc(thumb(p.photo)) + "' alt='' loading='lazy' onerror=\"this.parentNode.remove()\"></div>" : "") +
      "<span class='tag' style='background:" + c.color + "22;color:" + c.color + "'>" + esc(c.label) + "</span>";
    html += "<h3>" + esc(p.name) + "</h3>";
    if (br ? br.area : p.area) html += "<div class='sub'>📍 " + esc(br ? br.area : p.area) + (list.length ? " · " + (br ? "branch" : "main") : "") + "</div>";
    if (p.tags.length) {   // first few specialties, the rest behind "+N more"
      var SHOW = 4, extra = p.tags.length - SHOW;
      html += "<div class='ptags'>" + p.tags.map(function (t, i) { return "<span class='tag tag-type" + (i >= SHOW ? " ptag-more" : "") + "'>" + esc(t) + "</span>"; }).join("") +
        (extra > 1 ? "<button type='button' class='tag ptags-toggle' data-ptags-more>+" + extra + " more</button>" : "") + "</div>";
      if (extra === 1) html = html.replace(" ptag-more'", "'");   // just one more: show it instead of a button
    }
    var fs = featsOf(p);
    if (fs.length) html += "<div class='pfeats'><span class='pfeats-h'>What's there</span>" + fs.map(function (k) { return "<span class='tag tag-feat'>" + FEAT[k].icon + " " + esc(featLabel(k, p.category)) + "</span>"; }).join("") + "</div>";
    if (hours) html += "<p>🕒 " + esc(hours) + "</p>";
    if (p.details) html += "<p>" + esc(p.details) + "</p>";
    html += "<div class='actions'>";
    if (phone) html += "<a class='btn sm btn-accent' href='tel:" + esc(phone.replace(/[^\d+]/g, "")) + "'>📞 Call</a>";
    if (link) html += "<a class='btn sm' target='_blank' rel='noopener' href='" + esc(link) + "'>Page ↗</a>";
    html += "<button class='btn sm' data-share='place=" + esc(p.id) + "'>Share</button>" + chatShareBtn("place", p.id) + btn3d("place", p.id);
    html += dirMenu(dest);
    html += "</div>";
    // all locations of this shop (+ add / edit / remove for whoever added it, or the admin)
    var mine = canManagePlace(p);
    if (list.length || mine) {
      html += "<div class='locs'><h5>Locations · " + (1 + list.length) + "</h5><ul>" +
        "<li class='" + (br ? "" : "here") + "'><span class='lname'>" + esc(p.area || "Main") + " <small class='muted'>main</small></span>" +
        (br ? "<button class='btn sm' data-loc-go='" + esc(p.id) + "'>Show</button>" : "") + "</li>" +
        list.map(function (b) {
          return "<li class='" + (br && br.id === b.id ? "here" : "") + "'><span class='lname'>" + esc(b.area) + "</span>" +
            (br && br.id === b.id ? "" : "<button class='btn sm' data-loc-go='" + esc(p.id) + "' data-branch='" + esc(b.id) + "'>Show</button>") +
            (mine ? "<button class='btn sm' data-branch-edit='" + esc(b.id) + "'>Edit</button><button class='btn sm btn-danger' data-branch-del='" + esc(b.id) + "'>Remove</button>" : "") + "</li>";
        }).join("") + "</ul>" +
        (mine && list.length < 9 ? "<button class='btn sm add-branch' data-branch-new='" + esc(p.id) + "'>+ Add branch</button>" : "") + "</div>";
    }
    return html + adminButtons("place", p) + reportLink("place", p) + "</div>";
  }
  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-ptags-more]"); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    var box = b.parentNode, open = box.classList.toggle("open");
    b.textContent = open ? "Show less" : "+" + box.querySelectorAll(".ptag-more").length + " more";
  });
  function focusPlace(id, branchId) {
    var p = placeById[id], m = branchId ? branchMarker[branchId] : placeMarker[id]; if (!p || !m) return;
    if (!map.hasLayer(placeLayer)) { map.addLayer(placeLayer); $("#btn-places").classList.add("active"); }
    closePanelOnMobile(); map.closePopup();
    map.flyTo(m.getLatLng(), Math.max(map.getZoom(), 15), { duration: 0.8 });
    map.once("moveend", function () { m.openPopup(); });
    history.replaceState(null, "", "#place=" + encodeURIComponent(id));
  }
  $("#btn-places").onclick = function () {
    var on = map.hasLayer(placeLayer);
    if (on) map.removeLayer(placeLayer); else map.addLayer(placeLayer);
    this.classList.toggle("active", !on);
  };
  var placeCat = "all", placeTag = "", placeFeat = "";
  function renderPlaceFilters() {
    var cats = Object.keys(PLACE_CATS).filter(function (k) { return PLACES.some(function (p) { return p.category === k; }); });
    $("#place-filters").innerHTML = "<button class='chip" + (placeCat === "all" ? " active" : "") + "' data-pc='all'>All</button>" +
      cats.map(function (k) { return "<button class='chip" + (placeCat === k ? " active" : "") + "' data-pc='" + k + "'>" + esc(PLACE_CATS[k].label) + "</button>"; }).join("");
    $$("#place-filters .chip").forEach(function (c) { c.onclick = function () { placeCat = c.dataset.pc; renderPlaceFilters(); renderPlaces(); }; });
    var used = {}; PLACES.forEach(function (p) { p.tags.forEach(function (t) { used[t] = 1; }); });
    $("#place-tag").innerHTML = "<option value=''>All specialties</option>" + Object.keys(used).sort().map(function (t) {
      return "<option" + (t === placeTag ? " selected" : "") + ">" + esc(t) + "</option>"; }).join("");
    $("#place-tag").hidden = !Object.keys(used).length;
    var fu = {}; PLACES.forEach(function (p) { featsOf(p).forEach(function (k) { fu[k] = 1; }); });
    $("#place-feat").innerHTML = "<option value=''>Any spot feature</option>" + SPOT_FEATS.filter(function (f) { return fu[f[0]]; }).map(function (f) {
      return "<option value='" + f[0] + "'" + (f[0] === placeFeat ? " selected" : "") + ">" + f[1] + " " + esc(f[2]) + "</option>"; }).join("");
    $("#place-feat").hidden = !Object.keys(fu).length;
    lfRender();
  }
  // Dec 18: 🛞 Lowered-friendly switch at the top of Places — filters the list AND the map to spots tagged Lowered-friendly.
  // Share link: streetarchivemap.com/#lowered
  var LF_ON = false;
  function lfCount() { return PLACES.filter(function (p) { return featsOf(p).indexOf("lowered") > -1; }).length; }
  function lfRender() {
    var b = $("#lf-toggle"); if (!b) return;
    var n = lfCount();
    b.classList.toggle("on", LF_ON); b.setAttribute("aria-pressed", LF_ON ? "true" : "false");
    $("#lf-label").textContent = LF_ON ? "On · showing only these" : "Show only these";
    // Dec 29: the small line under "Lowered-friendly spots" was removed (title is enough)
  }
  function lfMap() {   // only Lowered-friendly places (and their branches) on the map while the switch is on
    PLACES.forEach(function (p) {
      var show = !LF_ON || featsOf(p).indexOf("lowered") > -1;
      [placeMarker[p.id]].concat(branchesOf(p.id).map(function (bb) { return branchMarker[bb.id]; })).forEach(function (m) {
        if (!m) return;
        if (show && !placeLayer.hasLayer(m)) placeLayer.addLayer(m);
        if (!show && placeLayer.hasLayer(m)) placeLayer.removeLayer(m);
      });
    });
  }
  function lfSet(on) {
    if (on && !lfCount()) { toast("🛞 No Lowered-friendly spots yet", "Know one? Tap + Add a spot.", 5000); return; }
    LF_ON = !!on;
    placeFeat = LF_ON ? "lowered" : (placeFeat === "lowered" ? "" : placeFeat);
    renderPlaceFilters(); renderPlaces(); lfMap();
    if (LF_ON) {
      if (!map.hasLayer(placeLayer)) { map.addLayer(placeLayer); $("#btn-places").classList.add("active"); }
      var pts = []; PLACES.forEach(function (p) { if (featsOf(p).indexOf("lowered") > -1) placeSpots(p).forEach(function (q) { pts.push(q); }); });
      if (pts.length === 1) map.flyTo(pts[0], Math.max(map.getZoom(), 14), { duration: 0.8 });
      else if (pts.length) map.flyToBounds(L.latLngBounds(pts), { padding: [60, 60], maxZoom: 14, duration: 0.8 });
    }
  }
  $("#lf-toggle").onclick = function () { lfSet(!LF_ON); };
  $("#lf-add").onclick = function () {   // straight to "Add a place" as a Meet spot with 🛞 Lowered-friendly ticked + tips
    openModal(); showKind("place");
    var sel = $("#pcategory"); if (sel) { sel.value = "mall"; sel.dispatchEvent(new Event("change")); }
    var lf = $("#pfeat-chips input[value='lowered']"); if (lf) lf.checked = true;
    $("#lf-note").hidden = false;
  };
  $("#place-tag").onchange = function () { placeTag = this.value; renderPlaces(); };
  $("#place-feat").onchange = function () { placeFeat = this.value; if (LF_ON && placeFeat !== "lowered") { LF_ON = false; lfMap(); } else if (!LF_ON && placeFeat === "lowered") { LF_ON = true; lfMap(); } lfRender(); renderPlaces(); };
  /* grouped lists: open / closed state of each group (kept while the page is open) */
  var OPEN_GRP = { crews: {}, places: {} };
  function grpHtml(kind, key, head, items, open) {
    return "<li class='grp" + (open ? " open" : "") + "' data-grp='" + esc(kind + "|" + key) + "'>" +
      "<button type='button' class='grp-head' aria-expanded='" + (open ? "true" : "false") + "'>" + head +
      "<span class='grp-n'>" + items.length + "</span><span class='chev'>›</span></button>" +
      "<ul class='grp-list'>" + items.join("") + "</ul></li>";
  }
  function bindGroups(listEl) {
    $$(".grp-head", listEl).forEach(function (b) {
      b.onclick = function () {
        var g = b.parentNode, k = g.dataset.grp.split("|"), open = !g.classList.contains("open");
        g.classList.toggle("open", open); b.setAttribute("aria-expanded", open ? "true" : "false");
        OPEN_GRP[k[0]][k.slice(1).join("|")] = open;
      };
    });
  }
  function renderPlaces() {
    var list = PLACES.filter(function (p) { return (!placeTag || p.tags.indexOf(placeTag) > -1) && (!placeFeat || featsOf(p).indexOf(placeFeat) > -1); });
    var dist = function (p) { return myPos ? nearestKm(placeSpots(p)) : 0; };
    list.sort(function (a, b) { return myPos ? dist(a) - dist(b) : a.name.localeCompare(b.name); });
    var cats = Object.keys(PLACE_CATS).filter(function (k) { return list.some(function (p) { return p.category === k; }); });
    $("#place-hint").hidden = !list.length || cats.length < 2;
    $("#place-list").innerHTML = list.length ? cats.map(function (k) {
      var c = PLACE_CATS[k], inCat = list.filter(function (p) { return p.category === k; });
      var open = OPEN_GRP.places[k] !== undefined ? OPEN_GRP.places[k] : (cats.length === 1 || !!placeTag || !!placeFeat);
      var head = "<span class='grp-ico' style='--c:" + c.color + "'><svg viewBox='0 0 24 24' width='15' height='15'><path d='" + c.icon + "'/></svg></span>" +
        "<span>" + esc(c.label) + (myPos ? " <span class='grp-sub'>· nearest " + dist(inCat[0]).toFixed(0) + " km</span>" : "") + "</span>";
      return grpHtml("places", k, head, inCat.map(function (p) {
        var nb = branchesOf(p.id).length;
        return "<li class='card' data-goto-place='" + esc(p.id) + "' style='--c:" + c.color + "'>" +
          (p.photo ? "<div class='place-thumb' style='--c:" + c.color + "'><img src='" + esc(thumb(p.photo)) + "' alt='' loading='lazy'></div>"
                   : "<div class='place-ico' style='--c:" + c.color + "'>" + placeSvg(p, 20) + "</div>") +
          "<div class='meta'><h4>" + esc(p.name) + "</h4><p>" + esc(p.area || c.label) + (nb ? " · +" + nb + " branch" + (nb > 1 ? "es" : "") : "") +
          (myPos ? " · " + dist(p).toFixed(0) + " km" : "") + "</p>" +
          (p.tags.length ? "<p>" + esc(p.tags.slice(0, 3).join(" · ")) + (p.tags.length > 3 ? " · +" + (p.tags.length - 3) + " more" : "") + "</p>" : "") +
          (featsOf(p).length ? "<p class='card-feats' title='" + esc(featsOf(p).map(function (k) { return featLabel(k, p.category); }).join(", ")) + "'>" + featsOf(p).map(function (k) { return FEAT[k].icon; }).join(" ") + "</p>" : "") + "</div></li>";
      }), open);
    }).join("") : "<li class='empty'>" + (PLACES.length ? "Nothing matches that filter." : "No places yet.<br>Know a good mechanic, car wash, coffee shop or meet spot? Tap <b>+</b> → <b>Add a place</b>.") + "</li>";
    bindGroups($("#place-list"));
  }

  /* ---------------- meets ---------------- */
  var AUD = { all: { icon: "🚗🏍️", label: "Everyone" }, car: { icon: "🚗", label: "Cars" }, motor: { icon: "🏍️", label: "Motors" } };
  function audOf(e) { return AUD[e.audience] || AUD.all; }
  var FLAG = "<svg viewBox='0 0 24 24'><path d='M5 3h2v18H5V3Zm3 1h11l-2 4 2 4H8V4Z'/></svg>";
  var meetLayer = L.layerGroup().addTo(map);
  var meetMarker = {};
  EVENTS.forEach(function (e) {
    if (e.audience !== "car" && e.audience !== "motor") e.audience = "all";
    var icon = L.divIcon({
      className: "blip-wrap", iconSize: [34, 34], iconAnchor: [17, 17], popupAnchor: [0, -14],
      html: "<div class='meet-blip" + (isLive(e) ? " live" : "") + "'><div class='pulse'></div><div class='core'>" + FLAG + "</div>" +
        (e.audience !== "all" ? "<span class='meet-aud'>" + AUD[e.audience].icon + "</span>" : "") + "</div>"
    });
    var m = L.marker(e.coords, { icon: icon, title: e.title, zIndexOffset: 500 })
      .bindPopup(function () { return meetPopup(e); }, { maxWidth: Math.min(320, window.innerWidth - 50), autoPanPaddingTopLeft: [12, 80], autoPanPaddingBottomRight: [12, 90] });
    meetLayer.addLayer(m);
    meetMarker[e.id] = m;
  });

  var TYPE_LABEL = { meet: "Meet", cruise: "Cruise / Ride", show: "Show", track: "Track day" };
  // "Directions" → Google Maps or Waze, from wherever you are now.
  function dirMenu(dest) {
    return "<button type='button' class='btn sm dir-btn' data-dir>Directions</button><div class='dir-opts' hidden>" +
      "<a class='btn sm' target='_blank' rel='noopener' href='https://www.google.com/maps/dir/?api=1&destination=" + dest + "'>Google Maps</a>" +
      "<a class='btn sm' target='_blank' rel='noopener' href='https://waze.com/ul?ll=" + dest + "&navigate=yes'>Waze</a></div>";
  }
  // Google Maps from your location → meet-up point → stops → venue (Waze can't do stops).
  function routeUrl(e) {
    return "https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=" + e.coords[0] + "," + e.coords[1] +
      "&waypoints=" + e.route.map(function (p) { return p[0] + "," + p[1]; }).join("%7C");
  }
  function routeSummary(e) {
    var n = e.route.length - 1, rp = e.routePath;
    return "Meet-up point" + (n ? " + " + n + " stop" + (n > 1 ? "s" : "") : "") + " → venue" + (rp && rp.km ? " · " + rp.km + " km · " + durTxt(rp.min) : "");
  }
  function durTxt(m) { m = Math.max(1, Math.round(+m || 0)); return m < 60 ? "~" + m + " min" : "~" + Math.floor(m / 60) + " hr" + (m % 60 ? " " + m % 60 + " min" : ""); }
  // Dec 31 (update-97): the line follows the roads when the meet has a stored road path; otherwise straight lines between stops
  function routePts(e) { return e.routePath && e.routePath.p && e.routePath.p.length > 1 ? e.routePath.p : e.route.concat([e.coords]); }
  function meetPopup(e) {
    var host = crewById[e.host];
    var reminders = store.get("reminders", {});
    var link = safeUrl(e.link);
    var dest = e.coords[0] + "," + e.coords[1];
    var html = "<div class='pop'>";
    html += "<span class='tag tag-type'>" + esc(TYPE_LABEL[e.type] || "Meet") + "</span>" + "<span class='tag tag-aud'>" + audOf(e).icon + " " + esc(audOf(e).label) + "</span>" + (e.sample ? "<span class='tag tag-sample'>Sample</span>" : "") + (e.visibility === "crew" ? "<span class='tag tag-sample'>Crew only</span>" : "") + (isLive(e) ? "<span class='tag tag-live'>Live</span>" : "");
    html += "<h3>" + esc(e.title) + "</h3>";
    html += "<div class='sub'><span class='when'>" + esc(fmtFull.format(e.startD)) + (e.end ? " – " + esc(fmtTime.format(e.endD)) : "") + "</span> · <span class='countdown'>" + esc(countdown(e)) + "</span></div>";
    if (!meetOver(e)) html += "<div class='pop-wx' data-wx='" + esc(e.id) + "' hidden></div>";   // Dec 22: weather (filled when the popup opens)
    if (host) html += "<div class='crew-row' style='--c:" + esc(host.color) + "'>" + (host.logo ? "<img src='" + esc(thumb(host.logo)) + "' alt=''>" : "") + "<div>Hosted by <a data-goto-crew='" + esc(host.id) + "' href='#'>" + esc(host.name) + "</a></div></div>";
    if (e.place) html += "<p>📍 " + esc(e.place) + "</p>";
    if (e.route) html += "<p class='route-sum' data-route-for='" + esc(e.id) + "'>🏁 Convoy route: " + esc(routeSummary(e)) + "</p>" +
      (e.routePath ? "<p class='route-credit'>Road route © openrouteservice.org</p>" : "");
    if (e.details) {   // long descriptions are cut to a few lines on phones, with "Show more" (Dec 6)
      var longD = e.details.length > 180 || (e.details.match(/\n/g) || []).length > 3;
      html += "<p class='pop-details" + (longD ? " clamp" : "") + "'>" + esc(e.details) + "</p>" + (longD ? "<a href='#' class='more-details' data-more-details>Show more</a>" : "");
    }
    if (e.by_id) html += "<div class='posted-by'>Posted by <a href='#' data-profile='" + esc(e.by_id) + "'>" + (e.by_media ? "📷 " : "") + esc(e.by || "a member") + "</a></div>";
    html += rsvpBlock(e);
    html += albumBlock(e);
    html += "<div class='actions'>";
    if (!meetOver(e)) {
      html += "<button class='btn sm" + (reminders[e.id] ? " btn-accent" : "") + "' data-remind='" + esc(e.id) + "'>" + (reminders[e.id] ? "🔔 Reminder on" : "🔔 Remind me") + "</button>";
      html += "<button class='btn sm' data-ics='" + esc(e.id) + "'>📅 Calendar</button>";
    }
    if (e.route && !meetOver(e)) {
      html += "<a class='btn sm btn-accent' target='_blank' rel='noopener' href='" + routeUrl(e) + "'>🏁 Ride the route</a>";
      html += "<button class='btn sm' data-route-fit='" + esc(e.id) + "'>🗺 Show route</button>";
    }
    html += "<button class='btn sm' data-share='meet=" + esc(e.id) + "'>Share</button>" + chatShareBtn("meet", e.id) + (meetOver(e) ? "" : btn3d("meet", e.id));
    if (!meetOver(e) && e.visibility !== "crew") html += "<button class='btn sm' data-card='" + esc(e.id) + "'>🖼 Share card</button>";   // Dec 22
    html += "<button class='btn sm' data-qr='meet=" + esc(e.id) + "'>QR code</button>";
    if (link) html += "<a class='btn sm' target='_blank' rel='noopener' href='" + esc(link) + "'>Event page ↗</a>";
    html += dirMenu(dest);
    html += "</div>" + adminButtons("meet", e) + crewAdminRow(e) + reportLink("meet", e) + "<div>";
    return html + "</div></div>";
  }

  /* ---------------- convoy route line (shown while that meet's popup is open) ---------------- */
  var routeShown = null, routePinned = false;
  function routeLayer(pts, color) {
    var g = L.layerGroup();
    if (pts.length > 1) {
      L.polyline(pts, { color: "#000", weight: 7, opacity: 0.45, interactive: false, className: "route-casing" }).addTo(g);
      L.polyline(pts, { color: color, weight: 4, dashArray: "10 8", interactive: false, className: "route-line" }).addTo(g);   // Free Roam map: purple GPS line (styles.css .skin-fr)
    }
    return g;
  }
  function routeDot(p, i, color) {
    return L.marker(p, { interactive: false, keyboard: false, zIndexOffset: 400, icon: L.divIcon({ className: "route-dot-wrap", iconSize: [24, 24], iconAnchor: [12, 12],
      html: "<span class='route-dot' style='--c:" + esc(color) + "'>" + (i ? i : "🏁") + "</span>" }) });
  }
  // Crew colour for the route line — very dark colours (e.g. black) would vanish on the dark map, so they use yellow.
  function routeColor(c) {
    var m = /^#([0-9a-f]{6})$/i.exec(c || ""); if (!m) return "#ffd400";
    var n = parseInt(m[1], 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    return (0.299 * r + 0.587 * g + 0.114 * b) < 70 ? "#ffd400" : c;
  }
  function showRouteLine(e) {
    hideRouteLine();
    if (!e || !e.route) return;
    var color = routeColor((crewById[e.host] || {}).color);
    routeShown = routeLayer(routePts(e), color);
    e.route.forEach(function (p, i) { routeDot(p, i, color).addTo(routeShown); });
    routeShown.addTo(map);
  }
  function hideRouteLine() { routePinned = false; if (routeShown) { map.removeLayer(routeShown); routeShown = null; } }
  // short screens (Facebook's in-app browser, landscape phones): tidy the map chrome while a popup is open
  map.on("popupopen", function (ev) {
    document.body.classList.add("pop-open");
    // phones: keep the whole popup between the top bar and the bottom sheet (Dec 6)
    if (window.innerWidth <= 700 && ev.popup && ev.popup._adjustPan) {
      var sheet = $("#panel"), below = sheet ? Math.max(0, window.innerHeight - sheet.getBoundingClientRect().top) : 90;
      ev.popup.options.autoPanPaddingTopLeft = [12, 72];
      ev.popup.options.autoPanPaddingBottomRight = [12, Math.min(below, window.innerHeight * 0.5) + 16];
      var fit = function () { if (ev.popup.isOpen && ev.popup.isOpen()) ev.popup._adjustPan(); };
      setTimeout(fit, 60); setTimeout(fit, 700);   // again once the map has stopped moving and the pulling-up list has loaded
    }
  });
  document.addEventListener("click", function (ev) {   // "Show more" / "Show less" on a long meet description
    var t = ev.target.closest("[data-more-details]"); if (!t) return;
    ev.preventDefault(); ev.stopPropagation();
    var p = t.previousElementSibling; if (!p) return;
    var open = p.classList.toggle("open"); t.textContent = open ? "Show less" : "Show more";
    var pp = map._popup;   // re-measure only: popup.update() would rebuild the popup and undo "Show more"
    if (pp && pp.isOpen() && pp._updateLayout) { pp._updateLayout(); pp._updatePosition(); if (window.innerWidth <= 700) pp._adjustPan(); }
  });
  map.on("popupclose", function () { setTimeout(function () { if (!map._popup || !map.hasLayer(map._popup)) document.body.classList.remove("pop-open"); }, 0); });
  function setTray(open) {
    var hc = $(".hud-controls"), b = $("#btn-more");
    hc.classList.toggle("open", open); b.setAttribute("aria-expanded", open ? "true" : "false"); b.classList.toggle("active", open);
  }
  $("#btn-more").onclick = function () { setTray(!$(".hud-controls").classList.contains("open")); };
  // Dec 30: a yellow dot on the filter button while anything in the tray is switched off (so hidden pins are never a mystery)
  function trayDot() { var off = $$("#hud-tray .round").some(function (b) { return !b.hidden && !b.classList.contains("active"); }); $("#btn-more").classList.toggle("has-off", off); }
  try { new MutationObserver(trayDot).observe($("#hud-tray"), { subtree: true, attributes: true, attributeFilter: ["class", "hidden"] }); } catch (e) {}
  map.on("click", function () { setTray(false); });
  setTimeout(trayDot, 1500);
  map.on("popupopen", function (ev) {
    var el = ev.popup.getElement(), r = el && el.querySelector("[data-route-for]");
    if (r) showRouteLine(eventById[r.dataset.routeFor]); else hideRouteLine();
  });
  map.on("popupclose", function () { setTimeout(function () { if (!routePinned && (!map._popup || !map.hasLayer(map._popup))) hideRouteLine(); }, 0); });
  map.on("click", function () { if (routePinned) hideRouteLine(); });
  document.addEventListener("click", function (ev) {
    var d = ev.target.closest("[data-dir]"); if (!d) return;
    ev.preventDefault();
    var o = d.parentNode.querySelector(".dir-opts"); if (!o) return;
    o.hidden = !o.hidden; d.classList.toggle("open", !o.hidden);
  });
  document.addEventListener("click", function (ev) {
    var t = ev.target.closest("[data-route-fit]"); if (!t) return;
    ev.preventDefault();
    var e = eventById[t.dataset.routeFit]; if (!e || !e.route) return;
    routePinned = true; map.closePopup(); showRouteLine(e); routePinned = true;
    closePanelOnMobile();
    toast("🏁 " + e.title, "Convoy route shown — tap the map to hide it.", 3500);
    map.fitBounds(L.latLngBounds(routePts(e).concat(e.route)), { padding: [50, 50], maxZoom: 16 });
  });

  // Dec 28: 📸 media only — a meet they tapped "I'm pulling up" on ended (last 7 days) and they haven't posted their album yet.
  // Once a day at most; "Not this one" hides that meet for good. One tiny read (signed-in media only).
  var albumNudged = false;
  function albumNudge(tries) {
    if (albumNudged || !MEDIA_ON || !BE || !authValid() || !(MYBASICS && MYBASICS.media)) return;
    if ($("#car-nudge") && (tries || 0) < 3) { setTimeout(function () { albumNudge((tries || 0) + 1); }, 22000); return; }   // don't stack on the ride-photo card
    albumNudged = true;
    var seen = store.get("albumNudge", {}), day = new Date().toISOString().slice(0, 10), now = Date.now(), off = seen.off || {};
    if (seen.day === day) return;
    var cands = Object.keys(MYRSVP || {}).map(function (id) { return eventById[id]; }).filter(function (e) {
      if (!e || e._src !== "sheet" || off[e.id] || !e.startD) return false;
      var end = e.endD ? e.endD.getTime() : e.startD.getTime() + 6 * 36e5;
      return end < now && end > now - 7 * 864e5;
    }).sort(function (a, b) { return b.startD - a.startD; });
    if (!cands.length) return;
    api({ action: "my_album_meets", ids: cands.map(function (e) { return e.id; }) }).then(function (r) {
      var have = r && r.ok ? r.items : null; if (!have) return;
      var e = cands.filter(function (x) { return have.indexOf(x.id) < 0; })[0];
      if (!e || $("#album-nudge")) return;
      seen.day = day; store.set("albumNudge", seen);
      var el = document.createElement("div"); el.id = "album-nudge"; el.className = "toast car-nudge";
      el.innerHTML = "<b>📸 " + esc(e.title) + " is done. Got shots?</b><span class='muted'>You pulled up, so post your album link on the meet and everyone checking it can find your photos.</span>" +
        "<div class='cn-btns'><button type='button' class='btn sm btn-accent' data-an-add>📸 Add album</button><button type='button' class='btn sm' data-an-no>Not this one</button></div>";
      $("#toasts").appendChild(el);
      el.querySelector("[data-an-add]").onclick = function () {
        el.remove(); focusMeet(e.id);
        var n = 0, t = setInterval(function () {   // the album box loads with the meet; open the paste box when it's there
          var b = document.querySelector("[data-album-add='" + e.id + "']");
          if (b) { clearInterval(t); b.click(); setTimeout(function () { var i = document.querySelector(".album-form input"); if (i) i.focus(); }, 50); }
          else if (++n > 25) clearInterval(t);
        }, 200);
      };
      el.querySelector("[data-an-no]").onclick = function () { el.remove(); off[e.id] = 1; seen.off = off; store.set("albumNudge", seen); };
      setTimeout(function () { if (el.isConnected) el.remove(); }, 25000);
    }).catch(function () {});
  }
  /* ---------------- popup / list click delegation ---------------- */
  document.addEventListener("click", function (ev) {
    var t = ev.target.closest("[data-goto-meet],[data-goto-crew],[data-goto-place],[data-remind],[data-ics],[data-share]");
    if (!t) return;
    ev.preventDefault();
    if (t.dataset.gotoMeet) focusMeet(t.dataset.gotoMeet);
    else if (t.dataset.gotoCrew) focusCrew(t.dataset.gotoCrew);
    else if (t.dataset.gotoPlace) focusPlace(t.dataset.gotoPlace);
    else if (t.dataset.remind) toggleReminder(t.dataset.remind, t);
    else if (t.dataset.ics) downloadIcs(eventById[t.dataset.ics]);
    else if (t.dataset.share) share(t.dataset.share);
  });

  function closePanelOnMobile() { if (mq.matches) setSheet("peek"); }
  function focusMeet(id) {
    var e = eventById[id], m = meetMarker[id];
    if (!e) { toast("That meet has ended", "Past meets show in the Meets tab for 2 weeks after they end."); return; }
    if (!map.hasLayer(meetLayer)) setMeetsShown(true);
    if (m && !meetLayer.hasLayer(m)) meetLayer.addLayer(m);
    closePanelOnMobile();
    map.flyTo(e.coords, Math.max(map.getZoom(), 14), { duration: 0.8 });
    map.once("moveend", function () {
      if (m) m.openPopup();
      else L.popup({ maxWidth: Math.min(320, window.innerWidth - 50), autoPanPaddingTopLeft: [12, 80], autoPanPaddingBottomRight: [12, 90] })
        .setLatLng(e.coords).setContent(meetPopup(e)).openOn(map);   // past meet: no pin on the map any more
    });
    history.replaceState(null, "", "#meet=" + encodeURIComponent(id));
  }
  function focusCrew(id) {
    var c = crewById[id], m = crewMarker[id]; if (!c || !m) return;
    // a hidden club type comes back on when you jump to one of its crews
    if (c._turf && !turfVisible(c._turf)) { if (c.club === "motor") showClub.motor = true; else showClub.car = true; applyClubFilter(); }
    closePanelOnMobile();
    map.flyTo(c._pos, Math.max(map.getZoom(), 12), { duration: 0.8 });
    map.once("moveend", function () { m.openPopup(); });
    history.replaceState(null, "", "#crew=" + encodeURIComponent(id));
  }

  function share(hash) {
    var url = location.href.split("#")[0] + "#" + hash;
    var title = "Street Archive";
    if (navigator.share) { navigator.share({ title: title, url: url }).catch(function () {}); return; }
    copy(url, "Link copied", "Paste it in your GC or FB post.");
  }
  function copy(text, okTitle, okBody) {
    (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject())
      .then(function () { toast(okTitle, okBody); })
      .catch(function () { window.prompt("Copy this:", text); });
  }

  /* ---------------- calendar export (.ics + Google) ---------------- */
  function icsDate(d) { return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, ""); }
  function downloadIcs(e) {
    if (!e) return;
    var host = crewById[e.host];
    var desc = [e.details, host ? "Host: " + host.name : "", e.link].filter(Boolean).join("\\n");
    var lines = [
      "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Street Archive//EN", "BEGIN:VEVENT",
      "UID:" + e.id + "@street-archive", "DTSTAMP:" + icsDate(new Date()),
      "DTSTART:" + icsDate(e.startD), "DTEND:" + icsDate(e.endD),
      "SUMMARY:" + e.title.replace(/[,;]/g, "\\$&"),
      "LOCATION:" + (e.place || "").replace(/[,;]/g, "\\$&"),
      "GEO:" + e.coords[0] + ";" + e.coords[1],
      "DESCRIPTION:" + desc.replace(/[,;]/g, "\\$&"),
      "BEGIN:VALARM", "TRIGGER:-PT" + (CFG.reminderMinutesBefore || 60) + "M", "ACTION:DISPLAY", "DESCRIPTION:" + e.title, "END:VALARM",
      "END:VEVENT", "END:VCALENDAR"
    ];
    var ics = lines.join("\r\n");
    var ua = navigator.userAgent || "";
    var isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    var isAndroid = /Android/i.test(ua);
    var g = "https://calendar.google.com/calendar/render?action=TEMPLATE&text=" + encodeURIComponent(e.title) +
      "&dates=" + icsDate(e.startD) + "/" + icsDate(e.endD) + "&location=" + encodeURIComponent((e.place || "") + " (" + e.coords.join(",") + ")") +
      "&details=" + encodeURIComponent(desc.replace(/\\n/g, "\n"));
    function saveIcsFile() {
      var blob = new Blob([ics], { type: "text/calendar" });
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = e.id + ".ics";
      document.body.appendChild(a); a.click(); a.remove();
    }
    var head, alt;
    if (isIOS) {
      // iOS can't "download" a calendar file from a page. Opening a real .ics URL
      // (served by our Supabase "ics" function) brings up the native "Add to Calendar" sheet.
      if (BE && e._src === "sheet" && e.visibility !== "crew") window.location.href = BE.icsUrl(e.id);
      else window.location.href = "data:text/calendar;charset=utf-8," + encodeURIComponent(ics);
      head = "Opening your Calendar…";
      alt = "Using Google Calendar? <a target='_blank' rel='noopener' style='color:var(--acc)' href='" + esc(g) + "'>Add it there instead</a>";
    } else if (isAndroid) {
      // Chrome won't let a web app open the Calendar app directly, so we open Google Calendar's
      // "new event" page already filled in. Saving there syncs to the Calendar app on the phone.
      window.open(g, "_blank", "noopener");
      head = "Tap Save in Google Calendar";
      alt = "It syncs to your Calendar app. Other calendar app? <a href='#' data-ics-file style='color:var(--acc)'>Download the file</a>";
    } else {
      window.open(g, "_blank", "noopener");
      head = "Opened Google Calendar";
      alt = "Use Outlook or Apple Calendar? <a href='#' data-ics-file style='color:var(--acc)'>Download the file</a>";
    }
    var el = document.createElement("div");
    el.className = "toast";
    el.innerHTML = "<b>" + head + "</b><span class='muted'>" + alt + "</span>";
    var f = el.querySelector("[data-ics-file]");
    if (f) f.addEventListener("click", function (ev) { ev.preventDefault(); saveIcsFile(); });
    $("#toasts").appendChild(el); setTimeout(function () { el.remove(); }, 8000);
  }

  /* ---------------- reminders (free, in-browser) ---------------- */
  function toggleReminder(id, btn) {
    var r = store.get("reminders", {}), signed = !!(BE && authValid());
    if (r[id]) {
      delete r[id]; store.set("reminders", r); toast("Reminder removed");
      if (signed) api({ action: "reminder_set", meet_id: id, on: false }).catch(function () {});
    } else {
      r[id] = { fired: false }; store.set("reminders", r);
      if (signed) {
        api({ action: "reminder_set", meet_id: id, on: true }).catch(function () {});
        if (pushOn) toast("Reminder set 🔔", "We'll send a notification to this phone about an hour before it starts.", 5000);
        else { toast("Reminder set 🔔", "Turn on notifications so it reaches your phone even when the app is closed.", 6000); maybeAskPush("remind"); }
      } else {
        if ("Notification" in window && Notification.permission === "default") Notification.requestPermission();
        toast("Reminder set 🔔", "We'll ping you " + (CFG.reminderMinutesBefore || 60) + " min before while Street Archive is open. Sign in to get it on your phone even when it's closed.", 7000);
      }
    }
    if (btn) {
      var on = !!store.get("reminders", {})[id];
      btn.classList.toggle("btn-accent", on);
      btn.textContent = on ? "🔔 Reminder on" : "🔔 Remind me";
    }
    renderMeets();
  }
  function checkReminders() {
    var r = store.get("reminders", {}), changed = false, lead = (CFG.reminderMinutesBefore || 60) * 60000;
    Object.keys(r).forEach(function (id) {
      var e = eventById[id];
      if (!e) { delete r[id]; changed = true; return; }
      if (!r[id].fired && e.startD - Date.now() <= lead) {
        r[id].fired = true; changed = true;
        var body = (e.place || "") + " · " + fmtTime.format(e.startD);
        if ("Notification" in window && Notification.permission === "granted" && !pushOn) {
          try { new Notification("🏁 " + e.title + " " + countdown(e), { body: body, icon: "club_logos/site_logo.png", tag: e.id }); } catch (x) {}
        }
        toast("🏁 " + e.title, countdown(e) + " · " + body, 10000);
      }
    });
    if (changed) store.set("reminders", r);
  }
  setInterval(checkReminders, 30000);

  /* ---------------- iPhone: keep the page from zooming (only the map should zoom) ---------------- */
  // Safari ignores "no zoom" for accessibility, so a pinch / double-tap that lands outside the
  // map can zoom the whole page and push the buttons off-screen. Block the page-level pinch
  // (the map's own pinch zoom still works) and snap back if the page ends up zoomed anyway.
  (function () {
    document.addEventListener("gesturestart", function (e) { e.preventDefault(); }, { passive: false });
    var vv = window.visualViewport, meta = document.querySelector("meta[name=viewport]"), t = null;
    if (!vv || !meta) return;
    function resetZoom() {
      var a = document.activeElement;
      if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return;      // let typing finish first
      if (vv.scale > 1.01) {
        var c = meta.getAttribute("content");
        meta.setAttribute("content", c.replace(/,?\s*maximum-scale=[\d.]+/, "") + ", maximum-scale=1.0001");
        setTimeout(function () { meta.setAttribute("content", c); }, 60);
      }
    }
    vv.addEventListener("resize", function () { clearTimeout(t); t = setTimeout(resetZoom, 600); });
    document.addEventListener("focusout", function () { clearTimeout(t); t = setTimeout(resetZoom, 400); });
  })();

  /* ---------------- side panel (desktop) / bottom sheet (mobile) ---------------- */
  var panel = $("#panel");
  var mq = window.matchMedia("(max-width: 720px)");
  var sheet = "peek";
  function sheetPx(state) {
    var h = panel.offsetHeight || window.innerHeight - 64;
    if (state === "full") return h;
    if (state === "half") return Math.round(window.innerHeight * 0.5);
    return 74; // peek: handle + tabs
  }
  function setSheet(state) {
    sheet = state;
    panel.style.transform = "";
    document.documentElement.style.setProperty("--sheet-visible", sheetPx(state) + "px");
    document.body.classList.toggle("sheet-full", state === "full");
  }
  function setPanel(open) {
    if (mq.matches) { setSheet(open ? "full" : "peek"); return; }
    panel.classList.toggle("collapsed", !open);
    document.body.classList.toggle("panel-closed", !open);
  }
  $("#panel-toggle").onclick = function () { setPanel(panel.classList.contains("collapsed")); };
  function applyLayout() {
    if (mq.matches) { panel.classList.remove("collapsed"); document.body.classList.remove("panel-closed"); setSheet(sheet); }
    else { document.documentElement.style.removeProperty("--sheet-visible"); document.body.classList.remove("sheet-full"); panel.style.transform = ""; }
  }
  (mq.addEventListener ? mq.addEventListener("change", applyLayout) : mq.addListener(applyLayout));
  window.addEventListener("resize", function () { if (mq.matches) setSheet(sheet); });
  applyLayout();

  // Drag the sheet by its handle or tab bar; snaps to peek / half / full.
  (function () {
    var startY = 0, startVis = 0, lastY = 0, lastT = 0, vel = 0, dragging = false, moved = false;
    function down(e) {
      if (!mq.matches) return;
      dragging = true; moved = false;
      startY = lastY = e.clientY; lastT = Date.now(); vel = 0;
      startVis = sheetPx(sheet);
      panel.classList.add("dragging");
    }
    function move(e) {
      if (!dragging) return;
      var dy = e.clientY - startY;
      if (Math.abs(dy) > 6) moved = true;
      var now = Date.now();
      vel = (e.clientY - lastY) / Math.max(1, now - lastT); lastY = e.clientY; lastT = now;
      var vis = Math.min(sheetPx("full"), Math.max(60, startVis - dy));
      panel.style.transform = "translateY(" + (panel.offsetHeight - vis) + "px)";
    }
    function up(e) {
      if (!dragging) return;
      dragging = false; panel.classList.remove("dragging");
      if (!moved) { panel.style.transform = ""; return; }
      // One swipe is enough: up opens fully, down collapses.
      var dy = e.clientY - startY, target;
      if (Math.abs(vel) > 0.3 || Math.abs(dy) > 40) target = dy < 0 ? "full" : "peek";
      else target = sheet;
      setSheet(target);
      suppressClick = true; setTimeout(function () { suppressClick = false; }, 50);
    }
    var suppressClick = false;
    [$("#sheet-handle"), $(".tabs")].forEach(function (el) { el.addEventListener("pointerdown", down); });
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    $(".tabs").addEventListener("click", function (e) { if (suppressClick) { e.stopPropagation(); e.preventDefault(); } }, true);
    $("#sheet-handle").addEventListener("click", function () { if (!suppressClick) setSheet(sheet === "peek" ? "full" : "peek"); });

    // Swipe the list itself: pulling down while it's scrolled to the top
    // (or swiping up while peeking) moves the sheet instead of scrolling,
    // so the phone's pull-to-refresh never kicks in.
    var tb = null, ty0 = 0, tx0 = 0, tyLast = 0, txLast = 0, ttLast = 0, tvel = 0, txVel = 0, tmode = null, tTarget = null;
    $$(".tab-body").forEach(function (body) {
      body.addEventListener("touchstart", function (e) {
        if (!mq.matches || e.touches.length > 1) { tmode = "scroll"; return; }
        tb = body; tmode = null; tvel = 0; txVel = 0; tTarget = e.target;
        ty0 = tyLast = e.touches[0].clientY; tx0 = txLast = e.touches[0].clientX; ttLast = Date.now();
        startVis = sheetPx(sheet);
      }, { passive: true });
      body.addEventListener("touchmove", function (e) {
        if (tmode === "scroll" || tb !== body) return;
        var y = e.touches[0].clientY, dy = y - ty0, dx = e.touches[0].clientX - tx0;
        if (tmode === null) {
          if (Math.abs(dy) < 3 && Math.abs(dx) < 3) return;
          var atTop = body.scrollTop <= 0;
          if (Math.abs(dx) > Math.abs(dy)) {
            // sideways: chip rows / dropdowns keep their own scrolling; anywhere else flips tabs
            tmode = (tTarget && tTarget.closest && tTarget.closest(".chips, .sug-row, select, input, textarea")) ? "scroll" : "tab";
            if (tmode === "tab") body.classList.add("tab-dragging");
          }
          else if (sheet !== "full" || (dy > 0 && atTop)) tmode = e.cancelable ? "sheet" : "scroll";
          else tmode = "scroll";
          if (tmode === "sheet") panel.classList.add("dragging");
        }
        if (tmode === "tab") {
          if (e.cancelable) e.preventDefault();
          var nowX = Date.now();
          txVel = (e.touches[0].clientX - txLast) / Math.max(1, nowX - ttLast); txLast = e.touches[0].clientX; ttLast = nowX;
          var i = tabIndex(), edge = (dx > 0 && i === 0) || (dx < 0 && i === TAB_ORDER.length - 1);
          var move = dx * (edge ? 0.15 : 0.45);                                 // resist at the first / last tab
          body.style.transform = "translateX(" + move + "px)";
          body.style.opacity = String(1 - Math.min(0.35, Math.abs(move) / 400));
          return;
        }
        if (tmode !== "sheet") return;
        e.preventDefault();
        var now = Date.now();
        tvel = (y - tyLast) / Math.max(1, now - ttLast); tyLast = y; ttLast = now;
        var vis = Math.min(sheetPx("full"), Math.max(60, startVis - dy));
        panel.style.transform = "translateY(" + (panel.offsetHeight - vis) + "px)";
      }, { passive: false });
      function tend() {
        if (tmode === "tab") {
          var dx = txLast - tx0, i = tabIndex(), next = i + (dx < 0 ? 1 : -1);
          body.classList.remove("tab-dragging");
          body.style.transform = ""; body.style.opacity = "";
          if ((Math.abs(dx) > 60 || Math.abs(txVel) > 0.45) && next >= 0 && next < TAB_ORDER.length) switchTab(TAB_ORDER[next], dx < 0 ? "left" : "right");
        }
        if (tmode === "sheet") {
          panel.classList.remove("dragging");
          var dy = tyLast - ty0;
          setSheet((Math.abs(tvel) > 0.3 || Math.abs(dy) > 50) ? (dy < 0 ? "full" : "peek") : sheet);
        }
        tmode = null; tb = null;
      }
      body.addEventListener("touchend", tend);
      body.addEventListener("touchcancel", tend);
    });
  })();

  var TAB_ORDER = MEDIA_ON ? ["meets", "crews", "feed", "places", "media"] : ["meets", "crews", "feed", "places"];
  if (MEDIA_ON && $(".tab[data-tab='media']")) { $(".tab[data-tab='media']").hidden = false; $(".tabs").classList.add("four"); }
  $(".tabs").classList.add(MEDIA_ON ? "five" : "fourf");   // Feed button sits in the middle (Dec 6)
  if (MEDIA_ON && $("#admin-tabs [data-t='media']")) $("#admin-tabs [data-t='media']").hidden = false;
  function tabIndex() { var a = $(".tab.active"); return Math.max(0, TAB_ORDER.indexOf(a ? a.dataset.tab : "meets")); }
  // from = "left" means the new tab slides in from the right (you swiped left)
  function switchTab(name, from) {
    var btn = $(".tab[data-tab='" + name + "']"); if (!btn) return;
    btn.onclick();
    var body = $("#tab-" + name);
    if (from && body) {
      body.classList.remove("slide-from-left", "slide-from-right"); void body.offsetWidth;
      body.classList.add(from === "left" ? "slide-from-right" : "slide-from-left");
    }
  }
  $$(".tab").forEach(function (b) {
    b.onclick = function () {
      $$(".tab").forEach(function (x) { x.classList.toggle("active", x === b); });
      $("#tab-meets").hidden = b.dataset.tab !== "meets";
      $("#tab-crews").hidden = b.dataset.tab !== "crews";
      $("#tab-places").hidden = b.dataset.tab !== "places";
      if ($("#tab-media")) $("#tab-media").hidden = b.dataset.tab !== "media";
      if ($("#tab-feed")) $("#tab-feed").hidden = b.dataset.tab !== "feed";
      if (b.dataset.tab === "media") loadMedia();
      if (b.dataset.tab === "feed") loadFeed();
      if (b.dataset.tab === "crews") loadRanks(renderRanks);   // 🏆 rankings (update-56)
      if (b.dataset.tab === "meets") markSeen();
      if (mq.matches && sheet === "peek") setSheet("full");
    };
  });

  var meetFilter = "all", myPos = null;
  $$("#meet-filters .chip").forEach(function (c) {
    c.onclick = function () {
      meetFilter = c.dataset.f;
      $$("#meet-filters .chip").forEach(function (x) { x.classList.toggle("active", x === c); });
      if (meetFilter === "near" && !myPos) locate();
      renderMeets();
    };
  });

  var seen = store.get("seen", null);
  var firstVisit = seen === null;
  seen = seen || [];
  function isNew(e) { return !firstVisit && seen.indexOf(e.id) === -1; }
  function markSeen() {
    store.set("seen", EVENTS.map(function (e) { return e.id; }).concat(seen).slice(0, 500));
    setTimeout(function () { $("#new-badge").hidden = true; }, 4000);
  }

  // Dec 22: 📸 badges on past meets that have album links (one small read; refreshed at most once an hour,
  // or straight away after this person adds / removes an album)
  var ALBUMN = {}, albumNAt = 0;
  function loadAlbumN() {
    if (!MEDIA_ON || !BE || !BE.albumCounts || Date.now() - albumNAt < 36e5) return;
    albumNAt = Date.now();
    BE.albumCounts({ ids: PAST.map(function (e) { return e.id; }) }).then(function (r) {
      if (!r || !r.ok) return;
      var changed = JSON.stringify(r.counts) !== JSON.stringify(ALBUMN);
      ALBUMN = r.counts;
      if (changed) { var d = $(".past-meets"), open = d && d.open; renderMeets(); if (open) { d = $(".past-meets"); if (d) d.open = true; } }
    });
  }
  function renderMeets() {
    var list = EVENTS.slice(), rem = store.get("reminders", {});
    if (meetFilter === "week") list = list.filter(function (e) { return e.startD - Date.now() < 7 * 864e5; });
    if (meetFilter === "saved") list = list.filter(function (e) { return rem[e.id]; });
    if (meetFilter === "near") {
      if (!myPos) { $("#meet-list").innerHTML = "<li class='empty'>Finding your location…</li>"; return; }
      list.sort(function (a, b) { return km(myPos, a.coords) - km(myPos, b.coords); });
    }
    if (meetFilter === "all" && PAST.length) loadAlbumN();
    var withAlb = PAST.filter(function (e) { return ALBUMN[e.id]; }).length;
    var past = meetFilter === "all" && PAST.length ? "<li class='past-wrap'><details class='past-meets'><summary><span>Past meets <b>" + PAST.length + "</b>" +
      (withAlb ? "<span class='past-albums'>📸 " + withAlb + " with photos</span>" : "") + "</span><span class='chev'>›</span></summary><ul class='list'>" +
      PAST.map(function (e) {
        var host = crewById[e.host], an = ALBUMN[e.id] || 0;
        return "<li class='card past" + (an ? " has-album" : "") + "' data-goto-meet='" + esc(e.id) + "' style='--c:" + esc(host ? host.color : "var(--acc)") + "'>" +
          (an ? "<span class='album-n'>📸 " + an + (an > 1 ? " albums" : " album") + "</span>" : "") +
          "<div class='date'><b>" + esc(fmtDay.format(e.startD)) + "</b><span>" + esc(fmtMon.format(e.startD)) + "</span></div>" +
          "<div class='meta'><h4>" + esc(e.title) + "</h4><p>" + audOf(e).icon + " " + esc(fmtTime.format(e.startD)) +
          (GOING[e.id] ? " · <span class='going-n'>👥 " + GOING[e.id] + " pulled up</span>" : "") + "</p><p>" + [host ? esc(host.name) : "", esc(e.place || "")].filter(Boolean).join(" · ") + "</p></div></li>";
      }).join("") + "</ul></details></li>" : "";
    if (!list.length) {
      $("#meet-list").innerHTML = "<li class='empty'>" + (meetFilter === "saved" ? "No reminders yet. Open a meet and tap 🔔." : "No meets here yet.<br>Hit <b>+ Submit</b> to post one.") + "</li>" + past;
      return;
    }
    $("#meet-list").innerHTML = list.map(function (e) {
      var host = crewById[e.host];
      var dist = myPos ? " · " + km(myPos, e.coords).toFixed(0) + " km" : "";
      return "<li class='card' data-goto-meet='" + esc(e.id) + "' style='--c:" + esc(host ? host.color : "var(--acc)") + "'>" +
        "<div class='date'><b>" + esc(fmtDay.format(e.startD)) + "</b><span>" + esc(fmtMon.format(e.startD)) + "</span></div>" +
        "<div class='meta'><h4>" + (isNew(e) ? "<span class='tag tag-new'>New</span>" : "") + (e.sample ? "<span class='tag tag-sample'>Sample</span>" : "") + (rem[e.id] ? "🔔 " : "") + esc(e.title) + "</h4>" +
        "<p>" + audOf(e).icon + " <span class='countdown'>" + esc(countdown(e)) + "</span> · " + esc(fmtTime.format(e.startD)) + dist +   // Dec 28: short facts first so the 🚗 count never gets cut off
        (GOING[e.id] ? " · <span class='going-n'>👥 " + GOING[e.id] + "</span>" : "") + (MYRSVP && MYRSVP[e.id] !== undefined ? " <span class='going-me'>✓ going</span>" : "") + "</p>" +
        "<p>" + [host ? esc(host.name) : "", esc(e.place || "")].filter(Boolean).join(" · ") + "</p></div></li>";
    }).join("") + past;
  }

  /* ---------------- areas: official list of PH provinces / cities / municipalities ---------------- */
  var PH = window.SA_PH || {};
  var AREA_LC = {}, PROV_LC = {}, CITY_PROV = {};   // lower-case lookups
  Object.keys(PH).forEach(function (prov) {
    AREA_LC[prov.toLowerCase()] = prov; PROV_LC[prov.toLowerCase()] = prov;
    PH[prov].forEach(function (c) {
      AREA_LC[(c + ", " + prov).toLowerCase()] = c + ", " + prov;
      [c, c.replace(/ City$/, "")].forEach(function (n) {
        n = n.toLowerCase(); CITY_PROV[n] = CITY_PROV[n] === undefined ? prov : (CITY_PROV[n] === prov ? prov : null);   // null = name used in 2+ provinces
      });
    });
  });
  function canonicalArea(v) { return AREA_LC[String(v || "").trim().replace(/\s+/g, " ").replace(/\s*,\s*/g, ", ").toLowerCase()] || ""; }
  var areaListReady = false;
  function fillAreaList() {   // the suggestion list is big, so it's built the first time someone types an area
    if (areaListReady || !$("#ph-areas")) return; areaListReady = true;
    var h = [];
    Object.keys(PH).sort().forEach(function (prov) {
      h.push("<option value='" + esc(prov) + "'>Whole province</option>");
      PH[prov].forEach(function (c) { h.push("<option value='" + esc(c + ", " + prov) + "'></option>"); });
    });
    $("#ph-areas").innerHTML = h.join("");
  }
  document.addEventListener("focusin", function (e) { if (e.target.getAttribute && e.target.getAttribute("list") === "ph-areas") fillAreaList(); });
  // Which province an area belongs to — works for picked areas and older typed ones ("Tarlac City", "Manila", "Clark, Pampanga").
  function regionOf(area) {
    var parts = String(area || "").split(",").map(function (s) { return s.trim(); }).filter(Boolean);
    if (!parts.length) return "Other";
    var last = parts[parts.length - 1].toLowerCase(), first = parts[0].toLowerCase();
    if (PROV_LC[last]) return PROV_LC[last];
    if (CITY_PROV[last]) return CITY_PROV[last];
    if (CITY_PROV[first]) return CITY_PROV[first];
    return parts[parts.length - 1];
  }
  var crewClub = "all";   // all / car / motor (mixed clubs show in both)
  /* ---------------- 🏆 crew rankings (update-56, Dec 15) ---------------- */
  var RANKS = null, rankBoard = "active";
  var RANK_INFO = {
    active: { label: "Active", unit: "pts", note: "10 pts per public meet hosted this month, 2 pts for every person who pulls up to it, and 1 pt for each member who pulls up to another crew's meet." },
    growing: { label: "Growing", unit: "new", note: "Members who joined this month and are still in the crew." },
    respected: { label: "Respected 🔥", unit: "🔥", note: "🔥 given this month to rides of the crew's members." }
  };
  function monthName(iso) { var d = new Date(String(iso).slice(0, 10) + "T00:00:00Z"); return isNaN(d) ? "" : d.toLocaleString("en-US", { month: "long", timeZone: "UTC" }); }
  function loadRanks(cb) {
    if (!BE) return;
    api({ action: "crew_rankings" }).then(function (r) { if (r && r.ok) { RANKS = r.data; if (cb) cb(); } }).catch(function () {});
  }
  function rankSub(e) {   // short line under a crew: only the parts that aren't zero
    var p = [];
    if (e.meets) p.push(e.meets + (e.meets === 1 ? " meet hosted" : " meets hosted"));
    if (e.came != null) { if (e.came) p.push(e.came + " came"); if (e.out) p.push(e.out + " at other meets"); }
    else if (e.pullups) p.push(e.pullups + " pull-ups");
    return p.join(" · ");
  }
  function renderRanks() {
    var box = $("#crew-rank"); if (!box) return;
    if (!RANKS) { box.innerHTML = ""; return; }
    // Dec 16: the Crews tab's 🚗 / 🏍️ filter also filters the rankings (mixed clubs count in both); ranks renumbered within the filter
    var clubOk = function (x) {
      if (crewClub === "all") return true;
      var k = (crewById[x.crew_id] || {}).club || x.club || "car";
      return k === "mixed" || k === crewClub;
    };
    var pick = function (rows) {
      rows = (rows || []).filter(clubOk);
      return rows.slice(0, 10).map(function (x) {
        return Object.assign({}, x, { rank: 1 + rows.filter(function (y) { return y.value > x.value; }).length });
      });
    };
    var mon = monthName(RANKS.month), list = pick((RANKS.boards || {})[rankBoard]), top = pick((RANKS.boards || {}).active)[0], info = RANK_INFO[rankBoard];
    var clubTxt = crewClub === "car" ? " · 🚗" : crewClub === "motor" ? " · 🏍️" : "";
    var open = box.querySelector("details") && box.querySelector("details").open;
    var mine = {}; Object.keys(MY || {}).forEach(function (k) { if (MY[k] && MY[k].status === "active") mine[k] = 1; });
    box.innerHTML = "<details class='rank-box'" + (open ? " open" : "") + "><summary><span class='rank-h'>🏆 Crew rankings <small>· " + esc(mon) + clubTxt + "</small></span>" +
      (top ? "<span class='rank-top'>#1 " + esc(top.name) + "</span>" : "<span class='rank-top muted'>Be the first</span>") + "<span class='chev'>›</span></summary>" +
      "<div class='chips rank-chips'>" + Object.keys(RANK_INFO).map(function (k) {
        return "<button type='button' class='chip" + (k === rankBoard ? " active" : "") + "' data-rank-board='" + k + "'>" + esc(RANK_INFO[k].label) + "</button>"; }).join("") + "</div>" +
      (list.length ? "<ol class='rank-list'>" + list.map(function (x) {
        var lg = goodLogo(x.logo || "");
        return "<li class='rank-row" + (mine[x.crew_id] ? " mine" : "") + "' data-goto-crew='" + esc(x.crew_id) + "' style='--c:" + esc(x.color || "#ffd60a") + "'>" +
          "<span class='rank-n'>" + x.rank + "</span>" + (lg ? "<img src='" + esc(thumb(lg)) + "' alt=''>" : "<b class='rank-ini'>" + esc(initials(x.name)) + "</b>") +
          "<span class='rank-name'>" + esc(x.name) + (rankBoard === "active" && x.extra ? "<small>" + rankSub(x.extra) + "</small>" : "") + "</span>" +
          "<span class='rank-v'>" + x.value + " <small>" + esc(info.unit) + "</small></span></li>";
      }).join("") + "</ol>" : "<p class='muted small rank-empty'>No crew has points here yet this month. Host a meet, pull up, or 🔥 some rides to get on the board.</p>") +
      "<p class='rank-note muted small'>" + esc(info.note) + " Resets on the 1st. The #1 most active crew becomes Crew of the Month." +
      (RANKS.last && RANKS.last.name ? " Last winner: <b>" + esc(RANKS.last.name) + "</b> (" + esc(monthName(RANKS.last.month)) + ")." : "") + "</p></details>";
  }
  document.addEventListener("click", function (e) {   // crew meets: "Show all" past meets
    var b = e.target.closest("[data-cm-all]"); if (!b) return;
    e.preventDefault(); $$(".cm-more", b.parentNode).forEach(function (li) { li.hidden = false; }); b.remove();
  });
  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-rank-board]"); if (!b) return;
    e.preventDefault(); rankBoard = b.dataset.rankBoard; renderRanks();
  });
  function crewOfMonthBadge(id) {   // "🏆 Crew of the Month" on that crew's panel, for the month after it won
    var l = RANKS && RANKS.last; if (!l || l.crew_id !== id) return "";
    if (Date.now() - new Date(String(l.month).slice(0, 10) + "T00:00:00+08:00").getTime() > 62 * 864e5) return "";
    return "<span class='tag tag-cotm'>🏆 Crew of the Month · " + esc(monthName(l.month)) + "</span>";
  }
  function renderCrews() {
    var nClub = { all: CREWS.length, car: 0, motor: 0 };   // counts sit on the filter chips now, not the tab (Dec 6)
    CREWS.forEach(function (c) { if (c.club !== "motor") nClub.car++; if (c.club === "motor" || c.club === "mixed") nClub.motor++; });
    var hasMotor = CREWS.some(function (c) { return c.club === "motor" || c.club === "mixed"; });
    $("#crew-filters").hidden = !hasMotor;
    $("#crew-filters").innerHTML = [["all", "All"], ["car", "🚗 Cars"], ["motor", "🏍️ Motors"]].map(function (x) {
      return "<button class='chip" + (crewClub === x[0] ? " active" : "") + "' data-club='" + x[0] + "'>" + x[1] + " <span class='chip-n'>" + nClub[x[0]] + "</span></button>"; }).join("");
    $$("#crew-filters .chip").forEach(function (b) { b.onclick = function () { crewClub = b.dataset.club; renderCrews(); renderRanks(); }; });
    var groups = {};   // key -> { name, items: { crewId: { crew, areas: [], spots: [] } } }
    function add(c, area, spot) {
      var name = regionOf(area), key = name.toLowerCase();
      var g = groups[key] || (groups[key] = { name: name, items: {} });
      var it = g.items[c.id] || (g.items[c.id] = { crew: c, areas: [], spots: [] });
      if (area && it.areas.indexOf(area) < 0) it.areas.push(area);
      if (spot) it.spots.push(spot);
    }
    CREWS.forEach(function (c) {
      if (crewClub !== "all" && c.club !== crewClub && c.club !== "mixed") return;
      add(c, c.area, c.turf && c.turf.center);
      EXTRA_TURFS.forEach(function (x) { if (x.crew_id === c.id) add(c, str(x.area) || c.area, [num(x.lat), num(x.lng)]); });
    });
    var near = function (spots) { return myPos && spots.length ? nearestKm(spots) : Infinity; };
    var keys = Object.keys(groups).map(function (k) {
      var g = groups[k], items = Object.keys(g.items).map(function (id) { return g.items[id]; });
      items.forEach(function (it) { it.d = near(it.spots); });
      items.sort(function (a, b) { return myPos ? a.d - b.d : a.crew.name.localeCompare(b.crew.name); });
      return { key: k, name: g.name, items: items, d: Math.min.apply(null, items.map(function (it) { return it.d; })) };
    });
    keys.sort(function (a, b) { return myPos ? a.d - b.d : (a.key === "other") - (b.key === "other") || b.items.length - a.items.length || a.name.localeCompare(b.name); });
    $("#crew-hint").hidden = keys.length < 2;
    $("#crew-list").innerHTML = keys.map(function (g) {
      var open = OPEN_GRP.crews[g.key] !== undefined ? OPEN_GRP.crews[g.key] : keys.length === 1;
      var head = "<span>" + esc(g.name) + (myPos && isFinite(g.d) ? " <span class='grp-sub'>· " + g.d.toFixed(0) + " km</span>" : "") + "</span>";
      return grpHtml("crews", g.key, head, g.items.map(function (it) {
        var c = it.crew, n = EVENTS.filter(function (e) { return e.host === c.id; }).length;
        return "<li class='card' data-goto-crew='" + esc(c.id) + "' style='--c:" + esc(c.color) + "'>" +
          (c.logo ? "<img class='logo' src='" + esc(thumb(c.logo)) + "' alt=''>" : "<div class='logo'></div>") +
          "<div class='meta'><h4>" + esc(c.name) + "</h4><p>" + esc(it.areas.join(" · ") || c.area || "") + (isFinite(it.d) ? " · " + it.d.toFixed(0) + " km" : "") + "</p>" +
          "<p>" + clubOf(c).icon + " " + esc(clubOf(c).label) + " · " + (n ? n + " upcoming meet" + (n > 1 ? "s" : "") : "No meets posted") + "</p></div></li>";
      }), open);
    }).join("") || "<li class='empty'>No crews yet.</li>";
    bindGroups($("#crew-list"));
  }

  /* ---------------- search ---------------- */
  var sInput = $("#search"), sBox = $("#search-results"), hlIdx = -1;
  function searchItems(q) {
    q = q.toLowerCase();
    var out = [];
    CREWS.forEach(function (c) { if ((c.name + " " + (c.area || "") + " " + (c.tags || []).join(" ")).toLowerCase().indexOf(q) > -1) out.push({ kind: "Crew", label: c.name, sub: c.area, go: function () { focusCrew(c.id); } }); });
    EXTRA_TURFS.forEach(function (x) {
      var c = crewById[x.crew_id];
      if (x.area && (c.name + " " + x.area).toLowerCase().indexOf(q) > -1 && (c.area || "").toLowerCase().indexOf(q) < 0)
        out.push({ kind: "Crew", label: c.name, sub: x.area, go: function () { map.flyTo([num(x.lat), num(x.lng)], 13); } });
    });
    PLACES.forEach(function (p) { if ((p.name + " " + (p.area || "") + " " + p.tags.join(" ") + " " + featsOf(p).map(function (k) { return featLabel(k, p.category) + " " + FEAT[k].label; }).join(" ") + " " + catOf(p).label).toLowerCase().indexOf(q) > -1) out.push({ kind: catOf(p).label, label: p.name, sub: p.area, go: function () { focusPlace(p.id); } }); });
    BRANCHES.forEach(function (b) {
      var p = placeById[b.place_id];
      if ((p.name + " " + b.area).toLowerCase().indexOf(q) > -1 && (p.area || "").toLowerCase().indexOf(q) < 0)
        out.push({ kind: catOf(p).label, label: p.name, sub: b.area + " (branch)", go: function () { focusPlace(p.id, b.id); } });
    });
    EVENTS.forEach(function (e) { if ((e.title + " " + (e.place || "")).toLowerCase().indexOf(q) > -1) out.push({ kind: "Meet", label: e.title, sub: fmtFull.format(e.startD), go: function () { focusMeet(e.id); } }); });
    return out.slice(0, 8);
  }
  function showResults(items) {
    hlIdx = -1;
    if (!items.length) { sBox.hidden = true; return; }
    sBox.innerHTML = "";
    items.forEach(function (it) {
      var b = document.createElement("button");
      b.innerHTML = "<span class='sr-main'><span class='sr-label'>" + esc(it.label) + "</span>" + (it.sub ? "<span class='sr-sub'>" + esc(it.sub) + "</span>" : "") + "</span><small>" + esc(it.kind) + "</small>";
      b.onclick = function () { sBox.hidden = true; if (it.kind !== "Place" || !/^Search places/.test(it.label)) sInput.blur(); it.go(); };
      sBox.appendChild(b);
    });
    sBox.hidden = false;
  }
  // Place suggestions as you type come from Photon (photon.komoot.io): free,
  // OpenStreetMap data, built for search-as-you-type. We wait until the user
  // pauses typing, cancel stale requests and cache answers to stay "fair use".
  // Nominatim (no search-as-you-type allowed) is only the Enter-key fallback.
  var PH_BBOX = "116.9,4.5,126.7,21.3";
  var photonCache = {}, photonCtl = null;
  function photon(q, cb) {
    var key = q.toLowerCase();
    if (photonCache[key]) { cb(photonCache[key]); return; }
    if (photonCtl) photonCtl.abort();
    photonCtl = window.AbortController ? new AbortController() : null;
    var c = map.getCenter();
    fetch("https://photon.komoot.io/api/?limit=6&lang=en&bbox=" + PH_BBOX + "&lat=" + c.lat.toFixed(3) + "&lon=" + c.lng.toFixed(3) +
          "&q=" + encodeURIComponent(q), photonCtl ? { signal: photonCtl.signal } : {})
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (j) {
        var seen = {};
        var out = (j.features || []).map(function (f) {
          var pr = f.properties || {}, xy = (f.geometry || {}).coordinates || [];
          var name = pr.name || [pr.housenumber, pr.street].filter(Boolean).join(" ") || pr.city || "";
          var sub = [];
          [pr.name ? pr.street : "", pr.district || pr.locality, pr.city, pr.state].forEach(function (x) { if (x && x !== name && sub.indexOf(x) < 0) sub.push(x); });
          return { name: name, sub: sub.slice(0, 3).join(", "), lat: +xy[1], lng: +xy[0], area: pr.osm_key === "place" || pr.osm_key === "boundary" };
        }).filter(function (x) {
          var k = x.name + "|" + x.sub;
          if (!x.name || !isFinite(x.lat) || seen[k]) return false;
          seen[k] = 1; return true;
        });
        photonCache[key] = out; cb(out);
      })
      .catch(function (e) { if (!e || e.name !== "AbortError") cb(null); });
  }
  function debounce(fn, ms) { var t; return function () { var a = arguments; clearTimeout(t); t = setTimeout(function () { fn.apply(null, a); }, ms); }; }
  var lastGeo = 0;
  function placeRow(q) {
    return { kind: "Place", label: "Search places for “" + q + "”", sub: "", go: function () { searchPlaces(q); } };
  }
  function geocode(q, cb) {
    if (Date.now() - lastGeo < 1100) { cb(null); return; }
    lastGeo = Date.now();
    var b = map.getBounds(); // prefer results near what's on screen
    fetch("https://nominatim.openstreetmap.org/search?format=json&limit=6&countrycodes=ph&viewbox=" +
          [b.getWest(), b.getNorth(), b.getEast(), b.getSouth()].map(function (n) { return n.toFixed(4); }).join(",") +
          "&q=" + encodeURIComponent(q))
      .then(function (r) { return r.json(); })
      .then(cb).catch(function () { cb([]); });
  }
  function searchPlaces(q) {
    geocode(q, function (res) {
        if (res === null) return;
        if (!res.length) { toast("No places found", "Try a city or landmark name."); return; }
        if (res.length === 1) { map.flyTo([+res[0].lat, +res[0].lon], 14); return; }
        showResults(res.map(function (p) {
          return { kind: "Place", label: p.display_name.split(",").slice(0, 2).join(","), sub: "", go: function () { map.flyTo([+p.lat, +p.lon], 14); } };
        }));
        sInput.focus();
    });
  }
  var suggestPlacesMain = debounce(function (q) {
    photon(q, function (res) {
      if (sInput.value.trim() !== q) return;                 // user kept typing
      var local = searchItems(q);
      if (!res) { showResults(local.concat([placeRow(q)])); return; }  // Photon down: Enter → Nominatim
      showResults(local.concat(res.map(function (p) {
        return { kind: "Place", label: p.name, sub: p.sub, go: function () { map.flyTo([p.lat, p.lng], p.area ? 13 : 16); } };
      })));
    });
  }, 350);
  sInput.addEventListener("input", function () {
    var q = sInput.value.trim();
    if (q.length < 2) { sBox.hidden = true; return; }
    showResults(searchItems(q).concat([placeRow(q)]));
    if (q.length >= 3) suggestPlacesMain(q);
  });
  sInput.addEventListener("keydown", function (e) {
    var btns = $$("button", sBox);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault(); if (!btns.length) return;
      hlIdx = (hlIdx + (e.key === "ArrowDown" ? 1 : -1) + btns.length) % btns.length;
      btns.forEach(function (b, i) { b.classList.toggle("hl", i === hlIdx); });
    } else if (e.key === "Enter") { var b = btns[Math.max(hlIdx, 0)]; if (b) b.click(); }
    else if (e.key === "Escape") { sBox.hidden = true; }
  });
  document.addEventListener("click", function (e) { if (!e.target.closest(".search")) sBox.hidden = true; });

  /* ---------------- locate me ---------------- */
  var meMarker = null;
  // Dec 31: faster "locate me" — a precise GPS fix takes 3–6 s, so we first jump to the last known / quick (Wi-Fi/cell) position,
  // then quietly refine when the precise fix arrives. The button pulses while it's looking.
  function locate() {
    if (!navigator.geolocation) { toast("Location not supported on this browser"); return; }
    var btn = $("#btn-locate"), flown = false;
    if (btn) btn.classList.add("finding");
    function show(p, fly) {
      myPos = [p.coords.latitude, p.coords.longitude];
      if (!meMarker) meMarker = L.marker(myPos, { icon: L.divIcon({ className: "", html: "<div class='me-dot'></div>", iconSize: [18, 18], iconAnchor: [9, 9] }), zIndexOffset: 1000 }).addTo(map);
      else meMarker.setLatLng(myPos);
      if (fly) { map.flyTo(myPos, Math.max(map.getZoom(), 12)); flown = true; }
      else if (map.distance(map.getCenter(), myPos) > 150) map.panTo(myPos);
      renderMeets(); renderPlaces(); renderCrews();
    }
    if (myPos) { map.flyTo(myPos, Math.max(map.getZoom(), 12)); flown = true; }   // instant: where we last saw you
    navigator.geolocation.getCurrentPosition(function (p) { if (!flown) show(p, true); },   // quick fix (cached / Wi-Fi), usually < 1 s
      function () {}, { enableHighAccuracy: false, maximumAge: 120000, timeout: 4000 });
    navigator.geolocation.getCurrentPosition(function (p) {   // precise GPS fix
      if (btn) btn.classList.remove("finding");
      show(p, !flown);
    }, function () {
      if (btn) btn.classList.remove("finding");
      if (flown) return;
      toast("Couldn't get your location", "Allow location access in your browser settings.");
      if (meetFilter === "near") { meetFilter = "all"; $$("#meet-filters .chip").forEach(function (x) { x.classList.toggle("active", x.dataset.f === "all"); }); renderMeets(); }
    }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 15000 });
  }
  $("#btn-locate").onclick = locate;

  // Dec 30: 🧭 Nearby radar — lives in js/radar.js, downloaded only the first time someone taps the button.
  window.SA_APP = {
    data: function () {
      return { pos: myPos, places: PLACES, crews: CREWS,
        meets: EVENTS.filter(function (e) { return !meetOver(e) && e.coords; }) };
    },
    setPos: function (ll) { myPos = ll; },
    km: km, esc: esc, catOf: catOf, featsOf: featsOf, placeSpots: placeSpots,
    when: function (e) { try { return fmtFull.format(e.startD); } catch (er) { return ""; } },
    focusMeet: focusMeet, focusPlace: function (id) { focusPlace(id); }, focusCrew: focusCrew,
    // Dec 31: 🏙️ 3D view (js/view3d.js) — same MapLibre engine the Night map already uses
    loadGL: loadGL, attr: OFM_ATTR, thumb: thumb, toast: toast,
    turfs: function () {   // Dec 31: turf outlines for the 3D view; i = index for lookSvg, look = Crew Plus look key (or null)
      return turfs.map(function (t, i) { return { i: i, center: t.center, radius: t.radius, polygon: t.polygon, color: (t.crews[0] && t.crews[0].color) || "#ff3b3b",
        look: t._l3 ? t._l3.k : null, crews: t.crews.map(function (c) { return c.id; }), pos: t._marker ? [t._marker.getLatLng().lat, t._marker.getLatLng().lng] : t.center, shape: !!(t._l3 && (SHAPES[t._l3.k] || (t._l3.k === "freeroam" && t._l3.c.id && frMeetDay(t._l3.c.id)))) }; });
    },
    lookSvg: lookSvg,
    focusTurf: function (i) {   // Dec 31: a crew pin on an extra turf in 3D → that turf on the normal map (not the crew's main one)
      var t = turfs[i]; if (!t || !t._marker) return false;
      map.setView(t._marker.getLatLng(), Math.max(map.getZoom(), 14)); setTimeout(function () { try { t._marker.openPopup(); } catch (e) {} }, 350); return true;
    },
    outNow: function () { return { me: OUT.me, list: OUT.list }; },   // Jan 1: Potpot dots + bubbles for the 3D view
    convoy: function () { return CV.id ? { id: CV.id, me: CV.me, list: CV.list } : null; },   // Dec 31: live convoy dots for the 3D view
    skin: function () { var k = skinOn(); return k ? { k: k, fr: !!SKINS[k].fr, name: SKINS[k].name } : null; },   // Dec 31: map skin for the 3D view
    center: function () { var c = map.getCenter(); return [c.lat, c.lng]; },
    nightStyle: function () {
      if (NIGHT_RAW) return Promise.resolve(tuneNight(JSON.parse(NIGHT_RAW)));
      return fetch("https://tiles.openfreemap.org/styles/dark").then(function (r) { if (!r.ok) throw new Error("style"); return r.json(); })
        .then(function (st) { NIGHT_RAW = JSON.stringify(st); return tuneNight(st); });
    },
    open3d: function (target) {
      if (window.SA_3D) { window.SA_3D.open(target); return; }
      var s = document.createElement("script"); s.src = "js/view3d.js?v=" + BUILD;
      s.onload = function () { if (window.SA_3D) window.SA_3D.open(target); };
      s.onerror = function () { toast("Couldn't open the 3D view", "Check your connection and try again."); };
      document.head.appendChild(s);
    }
  };
  var radarLoading = false;
  // Dec 31: 🧭 opens the 3D view; phones that can't draw 3D get the lighter radar list instead
  var HAS3D = null;   // checked once (each check makes a WebGL context; phones only allow a few)
  function has3d() {
    if (HAS3D === true || HAS3D === false) return HAS3D;   // (may run before the var line on first load — popups are built early)
    try { var c = document.createElement("canvas"), g = c.getContext("webgl") || c.getContext("experimental-webgl"); HAS3D = !!(window.WebGLRenderingContext && g);
      if (g && g.getExtension("WEBGL_lose_context")) g.getExtension("WEBGL_lose_context").loseContext(); } catch (e) { HAS3D = false; }
    return HAS3D;
  }
  if ($("#btn-radar")) $("#btn-radar").onclick = function () { if (has3d()) window.SA_APP.open3d(); else openRadar(); };
  function openRadar() {
    if (window.SA_RADAR) { window.SA_RADAR.open(); return; }
    if (radarLoading) return; radarLoading = true;
    var s = document.createElement("script"); s.src = "js/radar.js?v=" + BUILD;
    s.onload = function () { radarLoading = false; if (window.SA_RADAR) window.SA_RADAR.open(); };
    s.onerror = function () { radarLoading = false; toast("Couldn't open Nearby", "Check your connection and try again."); };
    document.head.appendChild(s);
  }
  window.SA_APP.openRadar = openRadar;

  /* ---------------- Google sign-in (needed to post when configured) ---------------- */
  var CLIENT_ID = (CFG.googleClientId || "").trim();
  var AUTH_ON = !!(API && CLIENT_ID);
  // Signed-in state lives in Supabase (it renews sessions automatically).
  var auth = BE ? BE.user() : null; // { id, name, email, picture }
  function authValid() { return !!(BE && BE.isSignedIn()); }
  function gis() { return window.google && google.accounts && google.accounts.id ? google.accounts.id : null; }
  function whenGis(cb, tries) {
    if (gis()) return cb();
    if ((tries || 0) > 50) return; // ~10 s, script blocked/offline
    setTimeout(function () { whenGis(cb, (tries || 0) + 1); }, 200);
  }
  function onCredential(resp) {
    if (!resp || !resp.credential) { toast("Sign-in failed", "Please try again."); return; }
    BE.signInWithGoogle(resp.credential).then(function (u) {
      auth = u;
      renderAccount(); updateGate(); loadRole(); loadMyCrews(); loadMySkins(); MYCARS = null; loadMyRsvps(); loadMyBasics(); checkPush(); loadMyPlaces(); loadAlerts(); loadMyFollows();
      toast("Signed in", "Welcome, " + ((auth && auth.name) || "").split(" ")[0] + "!");
      // crew-only meets you belong to appear after a refresh of the data
      BE.load().then(function (d) { cacheSet(d); }).catch(function () {});
    }).catch(function (e) { toast("Sign-in failed", (e && e.message) || "Please try again."); });
  }
  function signOut() {
    forgetPushDevice().then(function () { return BE.signOut(); }).then(function () {
      auth = null;
      var g = gis(); if (g) g.disableAutoSelect();
      renderAccount(); updateGate(); $("#acct-menu").hidden = true;
      ROLE = { admin: false, trusted: false }; $("#acct-admin").hidden = true; document.body.classList.remove("is-admin");
      MY = {}; MYPLACES = {}; adminWaiting = 0; renderMyCrews(); MYRSVP = {}; MYCARS = null; MYFOLLOWS = {}; renderMeets(); renderHostOptions("");
      // forget crew-only meets on this device
      var c = cacheGet(); if (c && c.events) { c.events = c.events.filter(function (x) { return x.visibility !== "crew"; }); cacheSet(c); }
      toast("Signed out");
      if (EVENTS.some(function (x) { return x.visibility === "crew"; })) setTimeout(function () { location.reload(); }, 800);
    });
  }
  function renderGisButton(el, wide) {
    whenGis(function () {
      el.innerHTML = "";
      gis().renderButton(el, { theme: "filled_black", size: "large", shape: "pill", text: "signin_with", width: wide ? 260 : undefined });
    });
  }
  function renderAccount() {
    var box = $("#account"); if (!AUTH_ON) { box.hidden = true; return; }
    box.hidden = false;
    var btn = $("#acct-btn");
    if (authValid() && auth) {
      btn.innerHTML = auth.picture ? "<img src='" + esc(thumb(auth.picture)) + "' alt='' referrerpolicy='no-referrer'>" : "<b>" + esc(initials(auth.name || "?")) + "</b>";
      btn.title = auth.email;
      $("#acct-name").textContent = auth.name || "";
      $("#acct-email").textContent = auth.email || "";
      $("#acct-in").hidden = false; $("#acct-out").hidden = true;
      $("#acct-expired").hidden = true;
    } else {
      btn.innerHTML = "<svg viewBox='0 0 24 24'><path d='M12 12a5 5 0 1 0 0-10 5 5 0 0 0 0 10Zm0 2c-4.4 0-9 2.2-9 5v3h18v-3c0-2.8-4.6-5-9-5Z'/></svg>";
      btn.title = "Sign in";
      $("#acct-in").hidden = true; $("#acct-out").hidden = false;
      renderGisButton($("#gsi-menu-btn"), true);
    }
  }
  function updateGate() {
    var need = AUTH_ON && !authValid();
    try { if (OUT) { outBtn(); if (!need && !OUT.polled) { OUT.polled = 1; setTimeout(outPoll, 0); } } } catch (e) {}   // Jan 1: Potpot button shows as soon as sign-in is known
    $("#signin-gate").hidden = !need;
    $("#submit-form").hidden = need;
    if (need) {
      $("#gate-msg").textContent = LOCAL_FILE ? "Sign-in only works on the live site (or localhost) — not when opening the file directly." :
        "Sign in with Google to post. It keeps fake meets out — your email is only seen by the admin, never shown on the map.";
      renderGisButton($("#gsi-modal-btn"), true);
    }
  }
  function loadMine() {
    var list = $("#acct-posts");
    if (!authValid()) { list.innerHTML = "<li class='muted'>Session expired — sign in again to see your posts.</li>"; return; }
    list.innerHTML = "<li class='muted'>Loading…</li>";
    BE.call({ action: "mine" })
      .then(function (res) {
        if (res.auth) { list.innerHTML = "<li class='muted'>Please sign in again.</li>"; return; }
        var items = res.items || [], pn = $("#acct-posts-n");
        if (pn) pn.textContent = items.length;
        list.innerHTML = items.length ? items.map(function (it) {
          var go = it.approved && it.kind === "meet" && eventById[it.id] ? " data-goto-meet='" + esc(it.id) + "'"
                 : it.approved && it.kind === "crew" && crewById[it.id] ? " data-goto-crew='" + esc(it.id) + "'"
                 : it.approved && it.kind === "place" && placeById[it.id] ? " data-goto-place='" + esc(it.id) + "'" : "";
          return "<li class='my-post'><div class='mp-main'" + go + ">" +
            "<span class='tag " + (it.approved ? "tag-live" : it.flagged ? "tag-flagged" : "tag-sample") + "'" +
            (it.flagged ? " title='Hidden after reports — the admin will check it'" : "") + ">" +
            (it.archived ? "Archived" : it.approved ? "Live" : it.flagged ? "Under review" : "Pending") + "</span>" +
            esc(it.label) + " <span class='muted'>· " + esc(KIND_NAME[it.kind] || it.kind) + "</span></div>" +
            "<div class='mp-btns'><button class='btn sm' data-edit='" + esc(it.id) + "' data-kind='" + esc(it.kind) + "'>Edit</button>" +
            "<button class='btn sm btn-danger' data-del='" + esc(it.id) + "' data-kind='" + esc(it.kind) + "'>Delete</button></div></li>";
        }).join("") : "<li class='muted'>No posts yet. Tap + to add a meet or your crew.</li>";
      }).catch(function () { list.innerHTML = "<li class='muted'>Couldn't load your posts.</li>"; });
  }
  if (AUTH_ON) {
    BE.googleNonce().then(function (nonce) {
      whenGis(function () {
        gis().initialize({ client_id: CLIENT_ID, callback: onCredential, nonce: nonce, auto_select: false, cancel_on_tap_outside: true });
        renderAccount(); updateGate();
      });
    });
    function syncAuth() {
      var was = auth && auth.id;
      auth = BE.user(); applyBasics(); renderAccount(); updateGate();
      if ((auth && auth.id) !== was) { MYBASICS = null; loadRole(); loadMyCrews(); loadMySkins(); MYCARS = null; loadMyRsvps(); loadMyBasics(); checkPush(); loadMyPlaces(); loadAlerts(); loadMyFollows(); }   // signed in / out / switched account
    }
    BE.onAuthChange(syncAuth);
    // Back from Facebook: the sign-in may finish before or after this script started listening, so check once it's ready.
    BE.ready.then(function () {
      if (((BE.user() || {}).id || "") !== ((auth || {}).id || "")) syncAuth();
      loadMySkins();   // update-86: once at start (signed in or not) — owned map skins + the Free Roam claim card
      var r = BE.takeOAuthResult();
      if (!r) return;
      if (r.ok) {
        toast("Signed in", "Welcome, " + ((auth && auth.name) || "").split(" ")[0] + "!");
        BE.load().then(function (d) { cacheSet(d); }).catch(function () {});
      } else if (r.via === "google") toast(r.error === "cancelled" ? "Google sign-in cancelled" : "Google sign-in failed", r.error === "cancelled" ? "" : "Please try again.", 6000);
      else if (r.error === "no_email") toast("Facebook sign-in failed", "Your Facebook has no email \u2014 use Google instead, or add an email to Facebook.", 9000);
      else if (r.error === "cancelled") toast("Facebook sign-in cancelled");
      else toast("Facebook sign-in failed", "Please try again, or use Google.", 6000);
    });
    // "Continue with Facebook" buttons (account menu + the sign-in gate). Inside the Facebook / Instagram app Google is often blocked, so Facebook goes first there.
    if (/FBAN|FBAV|FB_IAB|Instagram/.test(navigator.userAgent)) document.body.classList.add("in-fb");
    // Facebook sign-in only works for everyone once the Meta app is Published (Business verification pending, Dec 2026).
    // Until then the buttons are hidden. To turn them on: set FB_LOGIN_LIVE = true, bump the version, upload.
    // (Testing before then: add #fbtest to the address once, e.g. https://streetarchivemap.com/#fbtest)
    var FB_LOGIN_LIVE = false;
    if (/fbtestoff/.test(location.hash)) { try { localStorage.removeItem("sa-fbtest"); } catch (e) {} }   // #fbtestoff hides it again
    else if (/fbtest/.test(location.hash)) { try { localStorage.setItem("sa-fbtest", "1"); } catch (e) {} }
    var fbOn = FB_LOGIN_LIVE; try { fbOn = fbOn || localStorage.getItem("sa-fbtest") === "1"; } catch (e) {}
    if (!fbOn) document.querySelectorAll("[data-fblogin]").forEach(function (b) { b.hidden = true; });
    
    document.addEventListener("click", function (e) {   // in-app browser tip: copy this page's link to paste into Chrome / Safari
      var c = e.target.closest("[data-copy-link]"); if (!c) return;
      e.preventDefault();
      var u = location.origin + location.pathname + location.hash;
      var done = function () { toast("Link copied", "Open Chrome or Safari and paste it in the address bar."); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(u).then(done, function () { prompt("Copy this link:", u); });
      else prompt("Copy this link:", u);
    });
    document.addEventListener("click", function (e) {   // Dec 22: full-page Google sign-in (when the pop-up fails)
      var b = e.target.closest("[data-gfull]"); if (!b) return;
      e.preventDefault(); b.disabled = true; b.textContent = "Opening Google\u2026";
      BE.signInGoogleRedirect().catch(function (err) { b.disabled = false; b.textContent = "Trouble signing in? Use full-page Google sign-in"; toast("Google sign-in failed", (err && err.message) || "Please try again."); });
    });
    document.addEventListener("click", function (e) {
      var b = e.target.closest("[data-fblogin]"); if (!b) return;
      e.preventDefault();
      if (LOCAL_FILE) { toast("Facebook sign-in", "Only works on the live site (or localhost) \u2014 not when opening the file directly."); return; }
      var t = b.querySelector(".t"), was = t ? t.textContent : "";
      b.disabled = true; if (t) t.textContent = "Opening Facebook\u2026";
      var reset = function () { b.disabled = false; if (t) t.textContent = was; };
      BE.signInFacebook().catch(function (err) { reset(); toast("Facebook sign-in failed", (err && err.message) || "Please try again."); });
      setTimeout(reset, 10000);
    });
    $("#acct-btn").onclick = function (e) {
      e.stopPropagation();
      var m = $("#acct-menu"); m.hidden = !m.hidden;
      if (!m.hidden && auth && auth.email) { loadMine(); loadMyCrews(); loadAdminCounts(); }
    };
    $("#acct-signout").onclick = signOut;
    document.addEventListener("click", function (e) { if (!e.target.closest("#account")) $("#acct-menu").hidden = true; });
  }
  renderAccount();

  /* ---------------- admin tools (Users tab → tick "admin") ---------------- */
  var ROLE = { admin: false, trusted: false };
  function api(body) { return BE.call(body); }
  function loadRole() {
    if (!AUTH_ON || !authValid()) { ROLE = { admin: false, trusted: false }; $("#acct-admin").hidden = true; return; }
    api({ action: "whoami" }).then(function (r) {
      if (!r || !r.ok) return;
      ROLE = { admin: !!r.admin, trusted: !!r.trusted };
      $("#acct-admin").hidden = !ROLE.admin;
      loadAdminCounts();
      if (!editing) renderHostOptions();
      if (ROLE.admin) document.body.classList.add("is-admin");
      refreshPushButton(); maybeAskPush();
    }).catch(function () {});
  }
  // "⚑ Report" at the bottom of a popup (not for your own posts / data-file entries)
  function reportLink(k, item, label) {
    if (item._src !== "sheet") return "";
    return "<div class='report-row' data-report-box><a href='#' data-report='" + esc(item.id) + "' data-kind='" + k + "'>⚑ Report" +
      (label ? " " + esc(label) : "") + "</a></div>";
  }
  var REPORT_REASONS = ["Fake / spam", "Wrong info or location", "Offensive", "Already over / closed"];
  document.addEventListener("click", function (e) {
    var a = e.target.closest("[data-report]");
    if (a) {
      e.preventDefault(); e.stopPropagation();
      if (!authValid()) { toast("Sign in to report", "Tap the account button at the top right."); return; }
      var box = a.closest("[data-report-box]");
      box.innerHTML = "<span class='muted small'>What's wrong?</span>" + REPORT_REASONS.map(function (r) {
        return "<button class='btn sm' data-report-send='" + esc(a.dataset.report) + "' data-kind='" + esc(a.dataset.kind) + "' data-reason='" + esc(r) + "'>" + esc(r) + "</button>";
      }).join("");
      return;
    }
    var b = e.target.closest("[data-report-send]"); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    var row = b.closest("[data-report-box]");
    $$("button", row).forEach(function (x) { x.disabled = true; });
    api({ action: "report", kind: b.dataset.kind, id: b.dataset.reportSend, reason: b.dataset.reason }).then(function (r) {
      if (r.auth) throw new Error("Please sign in again.");
      if (!r.ok) throw new Error(r.error);
      row.innerHTML = "<span class='muted small'>Reported — thanks. If others report it too, it's hidden until the admin checks.</span>";
    }).catch(function (err) {
      row.innerHTML = "<span class='muted small'>" + esc(err.message || "Couldn't send the report.") + "</span>";
    });
  });

  function crewAdminRow(e) {
    if (ROLE.admin || e._src !== "sheet" || !e.host || !runsCrew(e.host)) return "";
    return "<div class='admin-row'><span>Crew admin</span>" +
      "<button class='btn sm btn-accent' data-edit='" + esc(e.id) + "' data-kind='meet'>Edit</button>" +
      "<button class='btn sm' data-manage='" + esc(e.host) + "'>Manage crew meets</button></div>";
  }
  function adminButtons(k, item) {
    if (!ROLE.admin) return "";
    if (item._src !== "sheet") return "<div class='admin-row muted'>Admin: this " + k + " is in the site's data files — edit it on GitHub.</div>";
    return "<div class='admin-row'><span>Admin</span>" +
      "<button class='btn sm btn-accent' data-edit='" + esc(item.id) + "' data-kind='" + k + "'>Edit</button>" +
      "<button class='btn sm' data-admin-act='admin_archive' data-kind='" + k + "' data-id='" + esc(item.id) + "' data-label='" + esc(item.name || item.title) + "'>Archive</button>" +
      "<button class='btn sm btn-danger' data-admin-act='admin_delete' data-kind='" + k + "' data-id='" + esc(item.id) + "' data-label='" + esc(item.name || item.title) + "'>Delete</button></div>";
  }
  var adminDirty = false, adminTab = "pending", adminKind = "all", adminItems = [];
  function adminDo(btn) {
    var act = btn.dataset.adminAct, label = btn.dataset.label || btn.dataset.id;
    if (act === "admin_delete" && !window.confirm("Permanently delete “" + label + "”? This can't be undone.\n(Tip: Archive hides it but keeps it.)")) return;
    btn.disabled = true;
    api({ action: act, kind: btn.dataset.kind, id: btn.dataset.id }).then(function (r) {
      if (!r.ok) throw new Error(r.error || "Failed");
      var verb = { admin_approve: "Approved", admin_archive: "Archived", admin_restore: "Restored", admin_delete: "Deleted", admin_reviewed: "Marked as reviewed" }[act];
      toast(verb + ": " + label);
      adminDirty = true;
      if (!$("#admin-panel").hidden) loadAdmin();
      else setTimeout(function () { location.reload(); }, 1200);
    }).catch(function (e) { btn.disabled = false; toast("Couldn't do that", e.message); });
  }
  var joinReqs = [], feedbackItems = [], plusItems = [], fbFilter = { kind: "all", area: "all" };
  document.addEventListener("change", function (e) {
    var s = e.target.closest("[data-fb-filter]"); if (!s) return;
    fbFilter[s.dataset.fbFilter] = s.value; renderAdmin();
  });
  var mediaAdmin = { waiting: [], approved: [] }, mediaAccOpen = false;   // "Featured media" list starts folded
  document.addEventListener("toggle", function (e) { if (e.target.matches && e.target.matches("[data-media-acc]")) mediaAccOpen = e.target.open; }, true);
  document.addEventListener("click", function (e) {   // Admin -> Media: Approve / Decline / Remove
    var b = e.target.closest("[data-media-decide]"); if (!b) return;
    e.preventDefault();
    var ok = b.dataset.ok === "1";
    if (!b.classList.contains("confirm")) { b.classList.add("confirm"); var was = b.textContent; b.textContent = "Tap again";
      setTimeout(function () { if (b.isConnected) { b.classList.remove("confirm"); b.textContent = was; } }, 4000); return; }
    b.disabled = true;
    var listed = b.dataset.listed !== "0";
    api({ action: "media_decide", user_id: b.dataset.mediaDecide, ok: ok, listed: listed }).then(function (r) {
      if (!r.ok) throw new Error(r.error);
      toast(ok ? (listed ? "Approved 📷 · in the Media tab" : "Approved 📷 · unlisted") : "Done"); MEDIALIST = null; loadAdmin();
    }).catch(function (err) { b.disabled = false; toast("Couldn't save", err.message); });
  });
  // 📊 Stats (update-50): visits + active users per day, plus sign-ups / joins / rides / pull-ups / follows
  var adminStats = null;
  function renderStats() {
    var list = $("#admin-list");
    if (!adminStats) {
      list.innerHTML = "<li class='muted'>Loading…</li>";
      api({ action: "admin_stats", days: 14 }).then(function (r) {
        if (!r || !r.ok) throw new Error((r && r.error) || "Couldn't load");
        adminStats = r.data; if (adminTab === "stats") renderStats();
      }).catch(function (e) { list.innerHTML = "<li class='muted'>Couldn't load: " + esc(e.message || "") + "</li>"; });
      return;
    }
    var s = adminStats, t = s.totals || {}, days = s.days || [], d0 = days[0] || {};
    var card = function (n, label) { return "<div class='st-card'><b>" + esc(String(n)) + "</b><span>" + esc(label) + "</span></div>"; };
    var max = Math.max.apply(null, days.map(function (x) { return x.visits; }).concat([1]));
    var fmt = function (iso) { var d = new Date(iso + "T00:00:00"); return d.toLocaleDateString("en-PH", { weekday: "short", month: "short", day: "numeric" }); };
    list.innerHTML = "<li class='stats-box'><div class='st-cards'>" +
      card(d0.visits || 0, "Visits today") + card(d0.active || 0, "Active today") + card(t.active_7d || 0, "Active · 7 days") +
      card(t.active_30d || 0, "Active · 30 days") + card(t.accounts || 0, "Accounts") + card(t.crews || 0, "Crews") + "</div>" +
      "<div class='st-scroll'><table class='st-table'><thead><tr><th>Day</th><th>Visits</th><th>Active</th><th>Sign-ups</th><th>Joins</th><th>Rides</th><th>Pull-ups</th><th>Follows</th></tr></thead><tbody>" +
      days.map(function (x) {
        return "<tr><td>" + esc(fmt(x.day)) + "</td><td class='st-v'><i style='width:" + Math.round(x.visits / max * 100) + "%'></i><span>" + x.visits + "</span></td><td>" + x.active +
          "</td><td>" + x.signups + "</td><td>" + x.joins + "</td><td>" + x.cars + "</td><td>" + x.rsvps + "</td><td>" + x.follows + "</td></tr>";
      }).join("") + "</tbody></table></div>" +
      "<p class='muted small'>Visits = phones/computers that opened the app (each counted once a day, signed in or not; " + (d0.visits ? Math.round((d0.visits_phone || 0) / d0.visits * 100) + "% on phones today" : "phones vs desktop shown once there are visits") +
      "). Active = signed-in accounts that opened it. Visit counting started the night of Dec 6, 2026, so earlier days show 0. Manila time.</p></li>";
  }
  function loadAdmin() {
    var list = $("#admin-list");
    if (!adminItems.length) list.innerHTML = "<li class='muted'>Loading…</li>";
    Promise.all([api({ action: "admin_list" }), api({ action: "join_requests" }), api({ action: "feedback_list" }), api({ action: "plus_admin" }).catch(function () { return null; }),
                 MEDIA_ON ? api({ action: "media_requests" }).catch(function () { return null; }) : null]).then(function (rr) {
      var r = rr[0];
      if (!r.ok) throw new Error(r.error);
      adminItems = r.items || [];
      joinReqs = (rr[1] && rr[1].ok && rr[1].items) || [];
      feedbackItems = (rr[2] && rr[2].ok && rr[2].items) || [];
      plusItems = (rr[3] && rr[3].ok && rr[3].items) || [];
      mediaAdmin = rr[4] && rr[4].ok ? rr[4] : { waiting: [], approved: [] };
      renderAdmin(); loadAdminCounts();
    }).catch(function (e) { list.innerHTML = "<li class='muted'>Couldn't load: " + esc(e.message || "") + "</li>"; });
  }
  var ADM_OPEN = {};   // which Live sections are open (kept while the panel re-renders)
  document.addEventListener("toggle", function (e) { var d = e.target; if (d.matches && d.matches("[data-adm-grp]")) ADM_OPEN[d.dataset.admGrp] = d.open; }, true);
  function renderAdmin() {
    var counts = { pending: 0, flagged: 0, live: 0, archived: 0 };
    adminItems.forEach(function (i) { counts[i.status]++; });
    counts.requests = joinReqs.length;
    counts.feedback = feedbackItems.filter(function (f) { return f.status === "new"; }).length;
    counts.payments = plusItems.filter(function (o) { return o.status === "pending"; }).length;
    counts.media = mediaAdmin.waiting.length;
    counts.edits = adminItems.filter(function (i) { return i.status === "live" && i.edited; }).length;   // Dec 21: edits to live posts get their own tab
    $$("#admin-tabs .chip").forEach(function (c) {
      c.classList.toggle("active", c.dataset.t === adminTab);
      var n = counts[c.dataset.t] || 0, cb = c.querySelector("b"); if (cb) cb.textContent = n;
      if (c.classList.contains("need")) { c.classList.toggle("has", n > 0); c.classList.toggle("zero", !n); }   // Dec 21: yellow = waiting on you
    });
    $$("[data-adm-tool='stats']").forEach(function (b) { b.classList.toggle("on", adminTab === "stats"); });
    $("#admin-kinds").hidden = adminTab === "requests" || adminTab === "feedback" || adminTab === "payments" || adminTab === "media" || adminTab === "stats";
    if (adminTab === "stats") { renderStats(); return; }
    if (adminTab === "media") {   // media applications: check their work (socials), then Approve
      var mrow = function (m, waiting) {
        return "<li class='admin-item'><div class='ai-main'><span class='tag tag-type'>📷 Media</span><a href='#' data-profile='" + esc(m.id) + "'><b>" + esc(m.media_name || m.name) + "</b></a>" +
          (m.media_name ? " · " + esc(m.name) : "") + "<div class='muted'>" + esc([mediaKindsLabel(m.kinds), m.area].filter(Boolean).join(" · ") || "—") + "</div>" +
          socialRow(m.links, m.media_name || m.name) + (m.at ? "<div class='muted small'>applied " + esc(m.at) + "</div>" : "") + "</div><div class='ai-btns'>" +
          (waiting === true ? "<button class='btn sm btn-accent' data-media-decide='" + esc(m.id) + "' data-ok='1'>Approve</button>" +
              "<button class='btn sm' data-media-decide='" + esc(m.id) + "' data-ok='1' data-listed='0' title='Album rights, but not in the Media tab'>Approve, unlisted</button>" +
              "<button class='btn sm' data-media-decide='" + esc(m.id) + "' data-ok='0'>Decline</button>"
            : waiting === "unlisted" ? "<button class='btn sm btn-accent' data-media-decide='" + esc(m.id) + "' data-ok='1'>List in Media tab</button>" +
              "<button class='btn sm btn-danger' data-media-decide='" + esc(m.id) + "' data-ok='0'>Remove</button>"
            : "<button class='btn sm' data-media-decide='" + esc(m.id) + "' data-ok='1' data-listed='0'>Unlist</button>" +
              "<button class='btn sm btn-danger' data-media-decide='" + esc(m.id) + "' data-ok='0'>Remove</button>") + "</div></li>";
      };
      var unl = mediaAdmin.unlisted || [];
      $("#admin-list").innerHTML = "<li class='muted small'>Check their socials first. Approve = 📷 badge + a spot in the Media tab. Approve, unlisted = for people just starting out: badge and albums, but not in the Media tab (list them later). Both can add album links to meets they pulled up to, or to any public meet up to 30 days after it.</li>" +
        (mediaAdmin.waiting.length ? mediaAdmin.waiting.map(function (m) { return mrow(m, true); }).join("") : "<li class='muted'>No applications waiting.</li>") +
        (mediaAdmin.approved.length ? "<li class='admin-acc-li'><details class='admin-acc' data-media-acc" + (mediaAccOpen ? " open" : "") + "><summary>Featured media <b>" + mediaAdmin.approved.length + "</b></summary>" +
          "<ul class='admin-acc-list'>" + mediaAdmin.approved.map(function (m) { return mrow(m, false); }).join("") + "</ul></details></li>" : "") +
        (unl.length ? "<li class='admin-acc-li'><details class='admin-acc'><summary>Unlisted media <b>" + unl.length + "</b> <span class='muted small'>· albums only, not in the Media tab</span></summary>" +
          "<ul class='admin-acc-list'>" + unl.map(function (m) { return mrow(m, "unlisted"); }).join("") + "</ul></details></li>" : "");
      return;
    }
    if (adminTab === "payments") {   // Crew Plus orders: match the GCash message code, then Confirm
      var pend = plusItems.filter(function (o) { return o.status === "pending"; }), done = plusItems.filter(function (o) { return o.status !== "pending"; }).slice(0, 20);
      var row = function (o) {
        var what = o.plan === "shape" ? "<b>🛠 Own " + esc(SHAPES[o.style] || o.style) + " (Custom Shop)</b>" : o.plan === "shape_bundle" ? "<b>🛠 All 10 Custom Shop shapes</b>" : o.plan === "p_skin" ? "<b>🎮 Free Roam map (person)</b>" : o.plan === "p_look" ? "<b>♾ Own " + esc(PLUS_STYLES[o.style] || o.style) + " (profile)</b>" : o.plan === "p_bundle" ? "<b>♾ All looks (profile)</b>" : o.plan === "p_crew" ? "<b>Crew's looks on their profile</b>"
          : o.plan === "look" ? "<b>♾ Own " + esc(PLUS_STYLES[o.style] || o.style) + "</b>" : o.plan === "premium" ? "<b>✦ Own " + esc(PLUS_STYLES[o.style] || o.style) + " (event look)</b>" : o.plan === "ev_bundle" ? "<b>✦ All 6 event looks</b>" : o.plan === "bundle" ? "<b>♾ All looks</b>" : esc(o.days) + " days";
        return "<li class='admin-item'><div class='ai-main'><span class='tag tag-type'>" + (o.profile ? "Profile look" : "Crew Plus") + "</span>" + (o.gift ? "<span class='tag tag-type'>🎁 Gift</span>" : "") + "<b>" + esc(o.code) + "</b> · " + esc(o.crew) +
          "<div class='muted'>₱" + esc(o.amount) + " · " + what + (o.plan === "p_crew" ? "" : " · " + esc(PLUS_STYLES[o.style] || o.style)) + (o.gcash_name ? " · GCash name: <b>" + esc(o.gcash_name) + "</b>" : "") + "</div>" +
          "<div class='muted small'>by " + esc(o.by || "—") + " · " + esc(o.at) + (o.status !== "pending" ? " · <b>" + esc(o.status) + "</b>" : "") + "</div></div>" +
          (o.status === "pending" ? "<div class='ai-btns'><button class='btn sm btn-accent' data-plus-decide='" + esc(o.id) + "' data-ok='1' data-code='" + esc(o.code) + "'>Confirm paid</button>" +
            "<button class='btn sm' data-plus-decide='" + esc(o.id) + "' data-ok='0' data-code='" + esc(o.code) + "'>Cancel</button></div>" : "") + "</li>";
      };
      $("#admin-list").innerHTML = "<li class='muted small'>When a GCash payment comes in, find its code here (it's in the GCash message) and tap Confirm paid. It turns on by itself.</li>" +
        (pend.length ? pend.map(row).join("") : "<li class='muted'>No payments waiting.</li>") +
        (done.length ? "<li class='muted small'><b>Recent</b></li>" + done.map(row).join("") : "");
      return;
    }
    if (adminTab === "feedback") {
      var FB_KIND = { bug: "🐞 Broken", hard: "😕 Hard to use", idea: "💡 Idea", wrong: "📍 Wrong info", other: "💬 Other" };
      var FB_AREA = { map: "Map", meets: "Meets", crews: "Crews", shops: "Shops", posting: "Posting / forms", profile: "Sign-in & profile", notifications: "Notifications", install: "Installing" };
      var FB_SEV = { blocked: "Couldn't do it", annoying: "Annoying", minor: "Minor" };
      var opts = function (map, cur, all) { return "<option value='all'>" + all + "</option>" + Object.keys(map).map(function (k) { return "<option value='" + k + "'" + (cur === k ? " selected" : "") + ">" + esc(map[k]) + "</option>"; }).join(""); };
      var fl = feedbackItems.filter(function (f) { return (fbFilter.kind === "all" || f.kind === fbFilter.kind) && (fbFilter.area === "all" || f.area === fbFilter.area); })
        .sort(function (a, b) { return (a.status === "new" ? 0 : 1) - (b.status === "new" ? 0 : 1); });
      $("#admin-list").innerHTML = "<li class='fb-filter'><select data-fb-filter='kind'>" + opts(FB_KIND, fbFilter.kind, "All types") + "</select>" +
        "<select data-fb-filter='area'>" + opts(FB_AREA, fbFilter.area, "All areas") + "</select></li>" + (fl.length ? fl.map(function (f) {
        return "<li class='admin-item fb-item" + (f.status === "done" ? " fb-done" : "") + "'><div class='ai-main'>" +
          "<span class='tag tag-type'>" + (FB_KIND[f.kind] || esc(f.kind)) + "</span>" + (f.status === "new" ? "<span class='tag tag-new'>New</span>" : "<span class='tag tag-sample'>Done</span>") +
          (f.area ? "<span class='tag tag-sample'>" + esc(FB_AREA[f.area] || f.area) + "</span>" : "") +
          (f.severity ? "<span class='tag " + (f.severity === "blocked" ? "tag-new" : "tag-sample") + "'>" + esc(FB_SEV[f.severity] || f.severity) + "</span>" : "") +
          (f.message ? "<p class='fb-msg'>" + esc(f.message).replace(/\n/g, "<br>") + "</p>" : "<p class='fb-msg muted'>(no message)</p>") +
          "<div class='muted small'>" + (f.user_id ? "from <a href='#' data-profile='" + esc(f.user_id) + "'>" + esc(f.by || "a member") + "</a>" : "from a visitor (not signed in)") +
          (f.contact ? " · contact: <b>" + esc(f.contact) + "</b>" : "") + " · " + esc(f.at) + "</div>" +
          (f.page || f.device ? "<div class='muted small'>" + esc([f.page, f.device].filter(Boolean).join(" · ")) + "</div>" : "") +
          "</div><div class='ai-btns'>" +
          (f.status === "new" ? "<button class='btn sm btn-accent' data-fb-act='done' data-id='" + esc(f.id) + "'>Mark done</button>" : "<button class='btn sm' data-fb-act='reopen' data-id='" + esc(f.id) + "'>Reopen</button>") +
          "<button class='btn sm btn-danger' data-fb-act='delete' data-id='" + esc(f.id) + "'>Delete</button></div></li>";
      }).join("") : "<li class='muted'>" + (feedbackItems.length ? "Nothing matches these filters." : "No feedback yet.") + "</li>");
      return;
    }
    if (adminTab === "requests") {
      $("#admin-list").innerHTML = joinReqs.length ? joinReqs.map(function (q) {
        return "<li class='admin-item'><div class='ai-main'><span class='tag tag-type'>Join</span><b>" + esc(q.name) + "</b> → " + esc(q.crew) +
          "<div class='muted small'>asked " + esc(q.at) + "</div>" + (q.note ? "<div class='small'>💬 " + esc(q.note) + "</div>" : "") + "</div><div class='ai-btns'>" +
          "<button class='btn sm' data-manage='" + esc(q.crew_id) + "'>Open crew</button></div></li>";
      }).join("") : "<li class='muted'>No join requests.</li>";
      return;
    }
    // second row: what kind of post (counts are for the selected status)
    var inTab = adminItems.filter(function (i) { return adminTab === "edits" ? i.status === "live" && !!i.edited : i.status === adminTab; });
    // Dec 21: in Live, meets that already happened (12+ hours ago) sit under "Past meets" instead of crowding All / Meets
    var pastCut = Date.now() - 12 * 3600e3;
    var isPast = function (i) { if (adminTab !== "live" || i.kind !== "meet" || !i.start) return false; var d = parseDate(i.start); return !!d && d.getTime() < pastCut; };
    var kc = { all: 0, meet: 0, crew: 0, place: 0, edited: 0, past: 0 };
    inTab.forEach(function (i) { if (isPast(i)) { kc.past++; return; } kc.all++; kc[i.kind]++; if (i.edited) kc.edited++; });
    if (adminKind !== "all" && !kc[adminKind]) adminKind = "all";
    $$("#admin-kinds .chip").forEach(function (c) {
      var k = c.dataset.k;
      c.classList.toggle("active", k === adminKind);
      c.querySelector("b").textContent = kc[k];
      c.hidden = (k === "edited" && !kc.edited) || (k === "past" && !kc.past);
    });
    var items = inTab.filter(function (i) {
      if (adminKind === "past") return isPast(i);
      if (isPast(i)) return false;
      return adminKind === "all" || (adminKind === "edited" ? !!i.edited : i.kind === adminKind);
    });
    var rowHtml = function (i) {
      var btns = [];
      if (i.status === "pending") btns.push(["admin_approve", "Approve", "btn-accent"], ["admin_archive", "Archive", ""]);
      var more = [];   // Dec 21: tucked behind ⋯ so Delete isn't on every row
      if (i.status === "live") more.push(["admin_archive", "Archive", ""]);
      if (i.status === "archived") btns.push(["admin_restore", "Restore", ""]);
      if (i.status === "flagged") btns.push(["admin_restore", "Keep it", "btn-accent"], ["admin_archive", "Take down", ""]);
      more.push(["admin_delete", "Delete", "btn-danger"]);
      var review = i.status === "pending" || i.status === "flagged";   // links only matter while reviewing
      var editBtn = (i.kind === "meet" && i.status === "archived")
        ? "<button class='btn sm btn-accent' data-edit='" + esc(i.id) + "' data-kind='meet' data-repost='1' title='Change the date and put it back on the map'>Repost…</button>"
        : "<button class='btn sm' data-edit='" + esc(i.id) + "' data-kind='" + esc(i.kind) + "'>Edit</button>";
      if (i.edited && i.status === "live") btns.unshift(["admin_reviewed", "Looks OK", ""]);
      var when = i.kind === "meet" && i.start ? (function () { var d = parseDate(i.start); return d ? fmtFull.format(d) : i.start; })() : "";
      return "<li class='admin-item'>" +
        "<div class='ai-main'><span class='tag tag-type'>" + esc(KIND_NAME[i.kind] || i.kind) + "</span>" + (i.crewOnly ? "<span class='tag tag-crewonly'>🔒 Crew only</span>" : "") +
        (i.edited ? "<span class='tag tag-edited' title='Changed by the poster'>Edited " + esc(i.edited) + "</span>" : "") +
        (i.pin_flag ? "<span class='tag tag-edited' title='The poster kept a pin the site thought was wrong'>📍 Check pin: " + esc({ water: "in the water", empty: "nothing nearby", area: "whole-town spot" }[i.pin_flag] || i.pin_flag) + "</span>" : "") + "<b>" + esc(i.label) + "</b>" +
        (i.reports && i.reports.length ? "<div class='ai-reports'>⚑ " + i.reports.length + " report" + (i.reports.length > 1 ? "s" : "") + ": " +
          esc(i.reports.join(" · ")) + "</div>" : "") +
        "<div class='muted'>" + esc([when, i.where].filter(Boolean).join(" · ")) + "</div>" + editChanges(i) +
        (!review ? "" : i.links && i.links.length ? "<div class='ai-links'>" + (i.logo ? "<img class='ai-logo' src='" + esc(thumb(i.logo)) + "' alt=''>" : "") + i.links.map(function (u) {
          var s = safeUrl(u); if (!s) return "";
          var host = s.replace(/^https?:\/\/(www\.|m\.)?/i, "").split(/[\/?#]/)[0];
          return "<a class='btn sm' href='" + esc(s) + "' target='_blank' rel='noopener'>🔗 " + esc(host) + " ↗</a>";
        }).join("") + "</div>" : (i.kind === "crew" ? "<div class='ai-links muted small'>" + (i.logo ? "<img class='ai-logo' src='" + esc(thumb(i.logo)) + "' alt=''>" : "") + "⚠ No crew page link</div>" : "")) +
        "<div class='muted small'>by " + (i.by_id ? "<a href='#' data-profile='" + esc(i.by_id) + "'>" + esc(i.by || "—") + "</a>" : esc(i.by || "—")) + " · " + esc(i.submitted_at) +
        (i.lat !== "" && i.lat != null ? " · <a href='https://www.google.com/maps?q=" + esc(i.lat) + "," + esc(i.lng) + "' target='_blank' rel='noopener'>map</a>" : "") + "</div></div>" +
        "<div class='ai-btns'>" + editBtn + btns.map(aBtn).join("") +
        "<details class='ai-more'><summary aria-label='More'>⋯</summary><div class='ai-more-menu'>" + more.map(aBtn).join("") + "</div></details></div></li>";
      function aBtn(b) {
        return "<button class='btn sm " + b[2] + "' data-admin-act='" + b[0] + "' data-kind='" + esc(i.kind) + "' data-id='" + esc(i.id) + "' data-label='" + esc(i.label) + "'>" + b[1] + "</button>";
      }
    };
    if (adminTab === "edits") {   // Dec 21: posts the poster changed after they went live — check, then "Looks OK"
      $("#admin-kinds").hidden = true;
      $("#admin-list").innerHTML = inTab.length ? inTab.map(rowHtml).join("") : "<li class='muted'>No edits to check.</li>";
      return;
    }
    // Dec 21: Live = folding sections (Edited, Meets, Crews, Shops, Past meets) instead of one long mixed list
    if (adminTab === "live") {
      $("#admin-kinds").hidden = true;
      var groups = [["edited", "✏️ Edited, check these", function (i) { return !!i.edited && !isPast(i); }],
        ["meet", "Meets", function (i) { return i.kind === "meet" && !isPast(i); }], ["crew", "Crews", function (i) { return i.kind === "crew"; }],
        ["place", "Shops", function (i) { return i.kind === "place"; }], ["past", "Past meets", isPast]];
      $("#admin-list").innerHTML = inTab.length ? groups.map(function (g) {
        var list = inTab.filter(g[2]); if (!list.length) return "";
        var open = ADM_OPEN[g[0]] != null ? ADM_OPEN[g[0]] : (g[0] === "edited" || g[0] === "meet");
        return "<li class='adm-grp-li'><details class='adm-grp' data-adm-grp='" + g[0] + "'" + (open ? " open" : "") + "><summary><span>" + g[1] + "</span><b>" + list.length + "</b><i class='chev'>›</i></summary>" +
          "<ul class='admin-list'>" + list.map(rowHtml).join("") + "</ul></details></li>";
      }).join("") : "<li class='muted'>Nothing live.</li>";
      return;
    }
    $("#admin-list").innerHTML = items.length ? items.map(rowHtml).join("") : "<li class='muted'>Nothing " + adminTab + (adminKind === "all" ? "" : " here") + ".</li>";
  }
  function openAdmin() {
    $("#acct-menu").hidden = true;
    $("#admin-panel").hidden = false; adminDirty = false; SD_ADMIN = true;
    loadAdmin(); loadGoalAdmin();
  }
  function closeAdmin() {
    $("#admin-panel").hidden = true; SD_ADMIN = false;
    if (adminDirty) { toast("Refreshing the map…"); setTimeout(function () { location.reload(); }, 600); }
  }
  // Admin "Goal" box: the month's total and the goal for the "Keep Street Archive alive" bar
  // 📣 Post an update (update-52): shows in everyone's Feed from the Street Archive account
  function loadUpdatesAdmin() {
    var ul = $("#upd-list"); if (!ul) return;
    api({ action: "updates_list" }).then(function (r) {
      if (!r || !r.ok) throw new Error((r && r.error) || "Couldn't load");
      $("#upd-n").textContent = r.items.length ? r.items.length : ""; if ($("#upd-n-t")) $("#upd-n-t").textContent = r.items.length ? r.items.length : "";
      ul.innerHTML = r.items.length ? r.items.map(function (u) {
        return "<li class='admin-item'><div class='ai-main'><b>" + esc(u.title) + "</b><div class='muted small'>" + esc(new Date(u.created_at).toLocaleString("en-PH", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })) +
          (u.link ? " · " + esc(u.link) : "") + "</div></div><div class='ai-btns'><button type='button' class='btn sm btn-danger' data-upd-del='" + esc(u.id) + "'>Delete</button></div></li>";
      }).join("") : "<li class='muted small'>No updates posted yet.</li>";
    }).catch(function (e) { ul.innerHTML = "<li class='muted small'>" + esc(e.message || "Couldn't load") + "</li>"; });
  }
  if ($("#upd-post")) {
    $("#upd-admin").addEventListener("toggle", function () { if (this.open) loadUpdatesAdmin(); });
    $("#upd-post").onclick = function () {
      var btn = this, t = $("#upd-title").value.trim(); if (!t) { toast("Add a title first"); return; }
      btn.disabled = true;
      api({ action: "update_post", title: t, body: $("#upd-body").value, link: $("#upd-link").value.trim() }).then(function (r) {
        if (!r || !r.ok) throw new Error((r && r.error) || "Couldn't post");
        $("#upd-title").value = ""; $("#upd-body").value = ""; $("#upd-link").value = "";
        var pn = $("#upd-notify");
        if (pn && pn.checked && r.id) api({ action: "update_notify", id: r.id }).then(function (n) {   // Dec 28: phone notification too
          toast(n && n.ok && n.sent ? "Update posted + sent to phones 📲" : "Update posted 📢", n && n.ok && n.sent ? "It's in everyone's Feed, and phones with notifications on are getting it now." : "It's in everyone's Feed. The phone notification didn't go out.");
        }).catch(function () { toast("Update posted 📢", "It's in everyone's Feed. The phone notification didn't go out."); });
        else toast("Update posted 📢", "It's in everyone's Feed now.");
        loadUpdatesAdmin(); checkFeedDot();
      }).catch(function (e) { toast("Couldn't post", (e && e.message) || ""); }).then(function () { btn.disabled = false; });
    };
    $("#upd-list").addEventListener("click", function (e) {
      var b = e.target.closest("[data-upd-del]"); if (!b) return;
      if (!b.classList.contains("confirm")) { b.classList.add("confirm"); b.textContent = "Tap again to delete"; return; }
      b.disabled = true;
      api({ action: "update_delete", id: b.dataset.updDel }).then(function (r) { if (!r || !r.ok) throw new Error((r && r.error) || ""); toast("Update deleted"); loadUpdatesAdmin(); })
        .catch(function (err) { b.disabled = false; toast("Couldn't delete", (err && err.message) || ""); });
    });
  }
  function loadGoalAdmin() {
    if (!$("#goal-admin")) return;
    api({ action: "goal_get" }).then(function (r) {
      if (!r.ok) {
        $("#goal-sum").textContent = "not set up";
        $("#goal-save").disabled = true;
        $("#goal-msg").textContent = "Run supabase/update-30-goal-bar.sql in the Supabase SQL editor first. (" + (r.error || "") + ")";
        return;
      }
      $("#goal-raised").value = r.raised; $("#goal-goal").value = r.goal; $("#goal-save").disabled = false;
      var sd = $("#save-data"); if (sd) { sd.checked = !!r.saveData; sd.disabled = false; }
      sdSum(!!r.saveData);
      $("#goal-sum").textContent = peso(r.raised) + " raised"; if ($("#goal-sum-t")) $("#goal-sum-t").textContent = peso(r.raised);
      $("#goal-msg").textContent = (GOAL_BAR_LIVE ? "The bar is ON for everyone." : "The bar turns ON for everyone by itself on Jan 1, 2027. Preview it now by opening the site with #goaltest. Only \"Raised this month\" is shown to visitors (no goal amount); it shows as ₱0 again from the 1st of each month until you update it here.") +
        " Type the new total when tips come in; start a new month by setting \u201cRaised\u201d back to 0.";
    }).catch(function () {});
  }
  function sdSum(on) { ["#sd-sum", "#sd-sum-t"].forEach(function (k) { var e = $(k); if (e) e.textContent = on ? "ON" : "OFF"; }); }
  if ($("#save-data")) $("#save-data").onchange = function () {   // Dec 28: 🪫 save-data mode switch
    var box = this, on = box.checked;
    if (on && !window.confirm("Turn on Save data mode for everyone?\n\nProfile photos and car photos in lists are replaced with simple placeholders, and map data refreshes less often. Use it only if we're close to Supabase's free limits.")) { box.checked = false; return; }
    box.disabled = true;
    api({ action: "save_data_set", on: on }).then(function (r) {
      box.disabled = false;
      if (!r || !r.ok) { box.checked = !on; toast("Couldn't save", (r && r.error) || ""); return; }
      try { if (on) localStorage.setItem("sa:saveData", "1"); else localStorage.removeItem("sa:saveData"); } catch (e) {}
      store.set("sdAt", 0); sdSum(on);
      toast(on ? "🪫 Save data mode is ON" : "Save data mode is OFF", on ? "Everyone gets it within about 10 minutes, the next time they open the app." : "Photos come back for everyone within about 10 minutes.", 7000);
    }).catch(function (e) { box.disabled = false; box.checked = !on; toast("Couldn't save", (e && e.message) || ""); });
  };
  if ($("#goal-save")) $("#goal-save").onclick = function () {
    var btn = this; btn.disabled = true;
    api({ action: "goal_set", raised: $("#goal-raised").value, goal: $("#goal-goal").value }).then(function (r) {
      btn.disabled = false;
      if (!r.ok) { toast("Couldn't save the goal", r.error || ""); return; }
      $("#goal-raised").value = r.raised; $("#goal-goal").value = r.goal;
      $("#goal-sum").textContent = peso(r.raised) + " raised"; if ($("#goal-sum-t")) $("#goal-sum-t").textContent = peso(r.raised);
      store.set("goal", { raised: r.raised, goal: r.goal, at: new Date().toISOString(), ts: Date.now() });
      if (goalApply) goalApply({ raised: r.raised, goal: r.goal, at: new Date().toISOString() });
      toast("Saved", peso(r.raised) + " raised this month");
    }).catch(function (e) { btn.disabled = false; toast("Couldn't save the goal", (e && e.message) || ""); });
  };

  if (AUTH_ON) {
    $("#acct-admin").onclick = openAdmin;
    $$("[data-admin-close]").forEach(function (b) { b.onclick = closeAdmin; });
    $("#admin-panel").addEventListener("click", function (e) { if (e.target.id === "admin-panel") closeAdmin(); });
    document.addEventListener("click", function (e) {   // Dec 21: close any open ⋯ menu when tapping elsewhere (or picking an action)
      $$(".ai-more[open]").forEach(function (d) { if (!d.contains(e.target) || e.target.closest("[data-admin-act]")) d.open = false; });
    });
    $$("[data-adm-tool]").forEach(function (b) {   // Dec 21: Update / Goal / Stats as one row of buttons
      b.onclick = function () {
        var t = b.dataset.admTool;
        if (t === "stats") { adminTab = adminTab === "stats" ? "pending" : "stats"; if (adminTab === "stats") adminStats = null; renderAdmin(); return; }
        $$(".adm-pane").forEach(function (d) { if (d.id !== t) d.open = false; });
        var d = $("#" + t); if (d) d.open = !d.open;
        $$("[data-adm-tool]").forEach(function (x) { if (x.dataset.admTool !== "stats") x.classList.toggle("on", !!($("#" + x.dataset.admTool) || {}).open); });
      };
    });
    $$("#admin-tabs .chip").forEach(function (c) { c.onclick = function () { adminTab = c.dataset.t; if (adminTab === "stats") adminStats = null; renderAdmin(); }; });
    $$("#admin-kinds .chip").forEach(function (c) { c.onclick = function () { adminKind = c.dataset.k; renderAdmin(); }; });
    document.addEventListener("click", function (e) {
      var b = e.target.closest("[data-admin-act]"); if (!b) return;
      e.preventDefault(); e.stopPropagation(); adminDo(b);
    });
    BE.ready.then(loadRole);
  }

  /* ---------------- crews: members, join requests, crew admins ---------------- */
  var MY = {};            // crew_id -> { role, status, requests, name, logo }
  var crewBadge = 0, adminWaiting = 0;
  function updateBadge() {
    $("#acct-btn").classList.toggle("has-badge", authValid() && (crewBadge + adminWaiting) > 0);
    var ab = $("#acct-admin"); if (ab) ab.textContent = "Admin panel" + (adminWaiting ? " · " + adminWaiting : "");
  }
  function loadAdminCounts() {
    if (!ROLE.admin || !authValid()) { adminWaiting = 0; updateBadge(); return Promise.resolve(); }
    return api({ action: "admin_counts" }).then(function (r) {
      if (r && r.ok) { adminWaiting = r.pending + r.reported + r.requests + (r.feedback || 0) + (r.media || 0) + (r.edited || 0); updateBadge(); }
    }).catch(function () {});
  }
  // Keep lists fresh without reloading the page: re-check when you come back to the
  // tab/app, and every 90 s while it's on screen. Only small counts/lists, never the whole map.
  var lastRefresh = 0;
  function refreshLive(force) {
    if (!AUTH_ON || !authValid() || document.visibilityState === "hidden") return;
    if (!force && Date.now() - lastRefresh < 20000) return;
    lastRefresh = Date.now();
    loadMyCrews();
    loadAdminCounts();
    if (!$("#crew-panel").hidden && panelCrew) loadCrewPanel();
    if (ROLE.admin && !$("#admin-panel").hidden) loadAdmin();
    if (!$("#acct-menu").hidden) loadMine();
  }
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") refreshLive(); });
  window.addEventListener("focus", function () { refreshLive(); });
  setInterval(function () { refreshLive(true); }, 90000);
  var MEMBERS_N = {};     // crew_id -> active member count
  if (REMOTE.members) MEMBERS_N = REMOTE.members;   // came with the map data (update-61)
  else if (BE) BE.memberCounts().then(function (n) { MEMBERS_N = n || {}; }).catch(function () {});
  function runsCrew(id) { var m = MY[id]; return !!(m && m.status === "active" && (m.role === "owner" || m.role === "admin")); }
  function memberOf(id) { var m = MY[id]; return !!(m && m.status === "active"); }
  function loadMyPlaces() {
    if (!AUTH_ON || !authValid()) { MYPLACES = {}; return; }
    api({ action: "mine" }).then(function (r) {
      MYPLACES = {}; ((r && r.items) || []).forEach(function (x) { if (x.kind === "place") MYPLACES[x.id] = 1; });
    }).catch(function () {});
  }
  // update-86: Free Roam map — which skins this person owns, and the free claim card (Dec 25 – Jan 1)
  function loadMySkins() {
    if (!AUTH_ON || !BE || !authValid()) { MYSKINS = {}; skinSync(); setTimeout(frClaimCard, 6000); return Promise.resolve(); }
    return api({ action: "my_skins" }).then(function (r) {
      MYSKINS = {}; if (r && r.ok) (r.items || []).forEach(function (k) { MYSKINS[k] = 1; });
      skinSync(); setTimeout(frClaimCard, 4000);
    }).catch(function () {});
  }
  function frClaimCard() {
    if (!FR_CLAIM_OPEN || MYSKINS.freeroam || $("#fr-card") || !AUTH_ON) return;
    var day = new Date(Date.now() + 8 * 36e5).toISOString().slice(0, 10), seen = store.get("frCard", "");
    if (seen === day && !/[?&]frclaim=1\b/.test(location.search)) return;
    var signed = authValid(), el = document.createElement("div"); el.id = "fr-card"; el.className = "toast car-nudge fr-card";
    el.innerHTML = "<b>🎁 Happy Holidays!</b><span class='muted'>Thank you for being one of the first on Street Archive. As a small token of my appreciation, here's a gift: the <em class='fr-em'>Free Roam map</em> 🎮, an open-world game look for the whole map. " +
      (signed ? "Claim it by Monday, Jan 4 and it's yours to keep. Hope to see you on the map in the new year!" : "Sign in and claim it by Monday, Jan 4, and it's yours to keep. Hope to see you on the map in the new year!") + "</span>" +
      "<div class='cn-btns'>" + (signed ? "<button type='button' class='btn sm btn-accent' data-fr-claim>🎮 Claim it</button>" : "") +
      "<button type='button' class='btn sm' data-fr-later>Later</button></div>";
    $("#toasts").appendChild(el);
    var close = function () { el.remove(); store.set("frCard", day); };
    el.querySelector("[data-fr-later]").onclick = close;
    var cb = el.querySelector("[data-fr-claim]");
    if (cb) cb.onclick = function () {
      cb.disabled = true;
      api({ action: "claim_skin", skin: "freeroam" }).then(function (r) {
        if (!r.ok) throw new Error(r.error);
        el.remove(); MYSKINS.freeroam = 1; store.set("skin", 3);
        if (BASEMAPS[baseIdx].cls !== "style-night") setBase(0);
        skinSync();
        toast("🎮 Free Roam is yours. Happy Holidays!", "It's on now. Tap 🎮 on the right to switch map looks anytime.", 7000);
      }).catch(function (err) { cb.disabled = false; toast("Couldn't claim it", err.message); });
    };
    // Dec 25: no auto-close — people were still reading when it vanished. It stays until Claim it / Later.
  }
  function loadMyCrews() {
    if (!AUTH_ON || !authValid()) { MY = {}; skinSync(); renderMyCrews(); return Promise.resolve(); }
    return api({ action: "my_crews" }).then(function (r) {
      if (!r.ok) return;
      MY = {}; (r.items || []).forEach(function (x) { MY[x.crew_id] = x; });
      skinSync(); renderMyCrews(); if (!editing) renderHostOptions(); updateVisibilityField();
    }).catch(function () {});
  }
  var ROLE_LABEL = { owner: "Owner", admin: "Crew admin", member: "Member" };
  function renderMyCrews() {
    var box = $("#acct-crews"), list = $("#acct-crew-list"); if (!box) return;
    var ids = Object.keys(MY);
    box.hidden = !ids.length;
    var badge = 0;
    list.innerHTML = ids.map(function (id) {
      var m = MY[id], c = crewById[id];
      badge += runsCrew(id) ? m.requests : 0;
      var tag = m.status === "pending" ? "<span class='tag tag-sample'>Requested</span>" : "<span class='tag tag-type'>" + esc(ROLE_LABEL[m.role] || m.role) + "</span>";
      return "<li class='my-post'><div class='mp-main'" + (c ? " data-goto-crew='" + esc(id) + "'" : "") + ">" + tag + esc(m.name) + "</div>" +
        "<div class='mp-btns'>" + (runsCrew(id) || ROLE.admin ? "<button class='btn sm" + (runsCrew(id) && m.requests ? " btn-accent" : "") + "' data-manage='" + esc(id) + "'>Manage" +
          (runsCrew(id) && m.requests ? " · " + m.requests : "") + "</button>" : "") + "</div></li>";
    }).join("");
    var cn = $("#acct-crews-n"), rq = $("#acct-crews-req");
    if (cn) cn.textContent = ids.length;
    if (rq) { rq.hidden = !badge; rq.textContent = badge + " new"; }
    crewBadge = badge; updateBadge();
    refreshPushButton(); maybeAskPush();
  }
  // update-84: member titles (set by crew leaders). "Aspirant" = accepted, but doesn't grow the turf yet.
  var TITLE_PRESETS = ["Aspirant", "Founder", "President", "Vice President", "Secretary", "Treasurer", "Road Marshal", "Photographer", "Media", "Honorary member"];
  function titleTag(t) {
    if (!t) return "";
    return "<span class='tag tag-title" + (t.trim().toLowerCase() === "aspirant" ? " aspirant" : "") + "'>" + esc(t) + "</span>";
  }
  function titleSheet(uidv, name, cur) {
    var o = $("#title-sheet");
    if (!o) {
      o = document.createElement("div"); o.id = "title-sheet"; o.className = "modal join-modal";
      o.innerHTML = "<div class='modal-card join-card'><button class='modal-x' data-ts-close aria-label='Close'>×</button><h2></h2>" +
        "<p class='muted small'>Shown next to their name in your member list and on their profile. Aspirants are accepted but don't grow your turf yet.</p>" +
        "<div class='chips ts-presets'></div><label class='js-note'>Or type your own <span class='muted'>(up to 24 characters)</span><input maxlength='24' class='ts-custom' placeholder='e.g. Build Captain'></label>" +
        "<div class='crew-actions'><button type='button' class='btn sm' data-ts-clear>Remove title</button><button type='button' class='btn sm btn-accent' data-ts-save>Save</button></div></div>";
      document.body.appendChild(o);
      o.addEventListener("click", function (e) {
        if (e.target === o || e.target.closest("[data-ts-close]")) { o.hidden = true; return; }
        var p = e.target.closest("[data-ts-pick]"); if (p) { o.querySelector(".ts-custom").value = p.dataset.tsPick; o.querySelectorAll("[data-ts-pick]").forEach(function (x) { x.classList.toggle("on", x === p); }); }
      });
    }
    o.querySelector("h2").textContent = "Title for " + name;
    o.querySelector(".ts-presets").innerHTML = TITLE_PRESETS.map(function (t) { return "<button type='button' class='chip" + (t === cur ? " on" : "") + "' data-ts-pick='" + esc(t) + "'>" + esc(t) + "</button>"; }).join("");
    var inp = o.querySelector(".ts-custom"); inp.value = cur || "";
    var go = function (val) {
      o.hidden = true;
      var b = document.createElement("button"); b.dataset.mact = "title"; b.dataset.uid = uidv; b.dataset.title = val; b.style.display = "none";
      $("#crew-panel-body").appendChild(b); b.click(); setTimeout(function () { b.remove(); }, 1000);
    };
    o.querySelector("[data-ts-save]").onclick = function () { go(inp.value.trim().slice(0, 24)); };
    o.querySelector("[data-ts-clear]").onclick = function () { go(""); };
    o.hidden = false;
  }
  document.addEventListener("click", function (e) {
    var t = e.target.closest("[data-mtitle]"); if (!t) return;
    e.preventDefault(); e.stopPropagation(); titleSheet(t.dataset.mtitle, t.dataset.name || "this member", t.dataset.cur || "");
  });
  // update-83: crew About + How to join (popup = short version)
  function crewAboutHtml(c, short) {
    if (!c || (!c.about && !c.join_rules)) return "";
    return "<div class='crew-about" + (short ? " short" : "") + "'>" + (c.about ? "<p class='ca-about'>" + esc(c.about) + "</p>" : "") +
      (c.join_rules ? "<div class='ca-rules'><b>📋 How to join</b><p>" + esc(c.join_rules) + "</p></div>" : "") + "</div>";
  }
  // Request to join: show the crew's requirements (if any) and an optional note for its leaders, then send
  function joinSheet(id) {
    var c = crewById[id] || {}, o = $("#join-sheet");
    if (!o) {
      o = document.createElement("div"); o.id = "join-sheet"; o.className = "modal join-modal";
      o.innerHTML = "<div class='modal-card join-card'><button class='modal-x' data-js-close aria-label='Close'>×</button><h2></h2><div class='js-rules'></div>" +
        "<label class='js-note'>Message to the crew's leaders <span class='muted'>(optional)</span><textarea maxlength='200' rows='3'></textarea></label>" +
        "<div class='crew-actions'><button type='button' class='btn sm' data-js-close>Cancel</button><button type='button' class='btn sm btn-accent' data-js-send></button></div></div>";
      document.body.appendChild(o);
      o.addEventListener("click", function (e) { if (e.target === o || e.target.closest("[data-js-close]")) o.hidden = true; });
    }
    o.querySelector("h2").textContent = "Join " + (c.name || "this crew");
    o.querySelector(".js-rules").innerHTML = c.join_rules ? "<div class='ca-rules'><b>📋 How to join</b><p>" + esc(c.join_rules) + "</p></div>" : "";
    var ta = o.querySelector("textarea"); ta.value = "";
    ta.placeholder = c.join_rules ? "e.g. I pulled up to your Dec 13 meet, drive a 2001 Civic EK…" : "e.g. Who you are, what you drive…";
    var send = o.querySelector("[data-js-send]"); send.textContent = c.join_rules ? "I understand, send request" : "Send request";
    send.onclick = function () {
      o.hidden = true;
      var b = document.createElement("button"); b.dataset.join = id; b.dataset.sent = "1"; b.dataset.note = ta.value.trim(); b.style.display = "none";
      document.body.appendChild(b); b.click(); setTimeout(function () { b.remove(); }, 1000);
    };
    o.hidden = false; setTimeout(function () { ta.focus(); }, 50);
  }
  // update-85: who can ask to join. Invite codes from a link (#crew=id&invite=code) are kept on this device until used.
  var INVITE = (function () { try { return JSON.parse(localStorage.getItem("sa:invites") || "{}") || {}; } catch (e) { return {}; } })();
  function saveInvites() { try { localStorage.setItem("sa:invites", JSON.stringify(INVITE)); } catch (e) {} }
  var JOIN_MODES = { open: "Anyone can ask to join", invite: "Members only", closed: "Not recruiting" };
  // Style tags row with the join lock first (Dec 24). A custom "Members only"-type tag is hidden when the lock already says it.
  var LOCK_TAG_RE = /^(members?[\s-]*only|invite[\s-]*only|not\s+recruiting|closed|private)$/i;
  function crewTagsHtml(c, open, close) {
    var mode = c.join_mode || "open", lock = mode === "closed" ? "Not recruiting" : mode === "invite" ? "Members only" : "";
    var tags = (c.tags || []).filter(function (x) { return !(lock && LOCK_TAG_RE.test(String(x).trim())); });
    if (!lock && !tags.length) return "";
    return open + (lock ? "<span class='tag tag-lock'>" + lock + "</span>" : "") + tags.map(function (x) { return "<span class='tag tag-type'>" + esc(x) + "</span>"; }).join("") + close;
  }
  function joinBtnHtml(id, inPopup) {   // inPopup: the lock is already a tag above, so show nothing here
    var mode = (crewById[id] || {}).join_mode || "open";
    if (inPopup && (mode === "closed" || (mode === "invite" && !INVITE[id]))) return "";
    if (mode === "closed") return "<span class='tag tag-lock' title='This crew is not taking new members right now'>Not recruiting</span>";
    if (mode === "invite" && !INVITE[id]) return "<span class='tag tag-lock' title='Official members join with the crew invite link'>Members only</span>";
    return "<button class='btn sm btn-accent' data-join='" + esc(id) + "'>" + (mode === "invite" ? "Request to join (invited)" : "Request to join") + "</button>";
  }
  // Buttons under a crew in its map popup.
  function crewButtons(c) {
    if (c._src !== "sheet" || !BE) return "";
    var n = MEMBERS_N[c.id] || 0, m = MY[c.id], id = esc(c.id), b = "";
    if (!authValid() || !m) b = joinBtnHtml(c.id, true);
    else if (m.status === "pending") b = "<span class='muted small'>Request sent</span><button class='btn sm' data-leave='" + id + "' data-what='cancel'>Cancel</button>";
    else if (runsCrew(c.id)) b = "<button class='btn sm btn-accent' data-manage='" + id + "'>Manage crew" + (m.requests ? " · " + m.requests + " new" : "") + "</button>";
    else b = "<span class='tag tag-live'>✓ " + esc(ROLE_LABEL[m.role] || "Member") + "</span><button class='btn sm' data-leave='" + id + "' data-what='leave'>Leave</button>";
    if (ROLE.admin && !runsCrew(c.id)) b += "<button class='btn sm' data-manage='" + id + "'>Manage</button>";
    if (!AUTH_ON) b = "";
    return "<div class='crew-btns'><a href='#' class='crew-count' data-crew-view='" + id + "'>👥 " + n + " member" + (n === 1 ? "" : "s") + " <span class='chev-r'>›</span></a>" + b + "</div>";
  }
  document.addEventListener("click", function (e) {
    var cv = e.target.closest("[data-crew-view]");
    if (cv) { e.preventDefault(); e.stopPropagation(); openCrewPanel(cv.dataset.crewView); }
  });
  document.addEventListener("click", function (e) {
    var j = e.target.closest("[data-join]"), l = e.target.closest("[data-leave]"), mg = e.target.closest("[data-manage]");
    if (!j && !l && !mg) return;
    e.preventDefault(); e.stopPropagation();
    if (!authValid()) { toast("Sign in first", "Tap the account button at the top right, then ask to join."); return; }
    if (mg) { openCrewPanel(mg.dataset.manage); return; }
    if (j && !j.dataset.sent) { joinSheet(j.dataset.join); return; }   // update-83: show How to join + optional note first
    if (j) {
      j.disabled = true;
      var jid = j.dataset.join, inv = (crewById[jid] || {}).join_mode === "invite" ? INVITE[jid] : "";
      api({ action: "join_crew", crew_id: jid, note: j.dataset.note || "", invite: inv || undefined }).then(function (r) {
        if (!r.ok) { if (r.badInvite) { delete INVITE[jid]; saveInvites(); } throw new Error(r.error); }
        if (INVITE[jid]) { delete INVITE[jid]; saveInvites(); }
        toast(r.status === "active" ? "You're in ✅" : "Request sent ✅", r.status === "active" ? "" : "The crew's admins (or the site admin) will accept it.", 5000);
        if (r.status !== "active") setTimeout(function () { maybeAskPush("join"); }, 1200);
        return loadMyCrews();
      }).then(function () { map.closePopup(); }).catch(function (err) { j.disabled = false; toast("Couldn't send", err.message); });
      return;
    }
    if (!l.classList.contains("confirm")) {
      l.classList.add("confirm"); l.dataset.txt = l.textContent; l.textContent = l.dataset.what === "cancel" ? "Tap again to cancel" : "Tap again to leave";
      setTimeout(function () { if (l.isConnected) { l.classList.remove("confirm"); l.textContent = l.dataset.txt; } }, 4000);
      return;
    }
    l.disabled = true;
    api({ action: "leave_crew", crew_id: l.dataset.leave }).then(function (r) {
      if (!r.ok) throw new Error(r.error);
      toast(l.dataset.what === "cancel" ? "Request cancelled" : "You left the crew");
      var hadCrewOnly = EVENTS.some(function (x) { return x.host === l.dataset.leave && x.visibility === "crew"; });
      return loadMyCrews().then(function () { map.closePopup(); if (hadCrewOnly) setTimeout(function () { location.reload(); }, 800); });
    }).catch(function (err) { l.disabled = false; toast("Couldn't do that", err.message); });
  });

  // ---- Manage crew panel ----
  var panelCrew = null, crewDirty = false;
  /* ---------- Crew Plus box (crew owner/admins) ---------- */
  // labels only — the real prices are fixed in the database (update-42): ₱149 = all looks for 30 days, ₱249 = own one look, ₱499 = own all 5
  var PLUS_PRICE = 149, PLUS_LOOK = 249, PLUS_BUNDLE = 499, plusPick = { style: "neon", color2: "#7c5cff" };
  function plusOwned(id) { var c = crewById[id]; return (c && c.plus && c.plus.owned) || PLUS_OWNED[id] || []; }
  // ---- Preview a look on the map (Dec 4): only on this device, nothing is saved or bought ----
  var PLUSPREV = null, plusKeepPick = false;   // { crewId, style, tid, items: [{ t, icon, opts, cls }] }
  var PREV_SEQ = 0;
  function stopPlusPreview() {
    if (!PLUSPREV) return;
    $$("[id^='plusprev-']").forEach(function (el) { el.remove(); });   // old preview gradients
    PLUSPREV.items.forEach(function (it) {
      it.t._shape.setStyle(Object.assign({ dashArray: null }, it.opts));
      if (it.t._shape._path) { it.t._shape._path.setAttribute("class", it.cls || ""); it.t._shape._path.style.setProperty("--c", it.c0); }
      it.t._marker.setIcon(it.icon);
    });
    PLUSPREV = null; fitSmoke();
    var chip = $("#plus-prev-chip"); if (chip) chip.remove();
    $$(".plus-prev-note").forEach(function (n) { n.hidden = true; });
  }
  // tid = preview on that one extra turf only (per-turf looks, update-44); otherwise every turf wearing the main look
  function previewPlus(crewId, style, color2, tid) {
    var c = crewById[crewId]; if (!c || !PLUS_STYLES[style]) return;
    stopPlusPreview();
    var col1 = crewCol(c), fake = Object.assign({}, c, { color: col1, plus: { style: style, color2: color2 || "#7c5cff" } });
    PLUSPREV = { crewId: crewId, style: style, tid: tid || null, items: [] };
    turfs.forEach(function (t, i) { try { previewOne(t, i); } catch (er) { if (window.console) console.warn("preview", er); } });
    function previewOne(t, i) {
      if (t.crews.indexOf(c) < 0 || !t._marker || !t._shape) return;
      if (tid ? t.tid !== tid : (c.plus && t.crews.length === 1 && lookOf(t, c) !== c.plus.style)) return;   // own-look turfs keep theirs
      var it = { t: t, icon: t._marker.options.icon, opts: Object.assign({}, t._shape.options), cls: t._shape._path ? t._shape._path.getAttribute("class") : "", c0: c.color };
      PLUSPREV.items.push(it);
      var solo = t.crews.length === 1;
      if (solo) {   // turf look (shared spots keep the normal mixed stripes, same as real Plus)
        var keepM = FR_PREVIEW_MEET, st; if (PP_MEET) FR_PREVIEW_MEET = true;
        try { st = plusTurf("plusprev-" + i + "-" + style + "-" + (++PREV_SEQ), fake); } finally { FR_PREVIEW_MEET = keepM; }
        // start from a clean style so nothing carries over from the previous look (e.g. Checkered's dashes)
        t._shape.setStyle(Object.assign({}, it.opts, { color: col1, fillOpacity: 1, dashArray: null, weight: 2, opacity: 0.8 }, st));
        if (t._shape._path) { t._shape._path.setAttribute("class", "leaflet-interactive " + (st.className || "")); t._shape._path.style.setProperty("--c", col1); t._shape._path.style.setProperty("--c2", fake.plus.color2); }
      }
      var el = t._marker.getElement(); if (!el) return;   // pin look
      var slot = el.querySelectorAll(".blip-slot")[t.crews.indexOf(c)];
      if (slot) {
        slot.className = "blip-slot plus plus-" + style;
        slot.style.setProperty("--c", col1); slot.style.setProperty("--c2", fake.plus.color2);
        var bl = slot.querySelector(".blip"); if (bl) bl.style.setProperty("--c", col1);
        if (!slot.querySelector(".plus-ring")) slot.insertAdjacentHTML("afterbegin", "<span class='plus-ring'></span>");
      }
      var nm = el.querySelector(".blip-name");
      if (nm && solo) { nm.className = nm.className.replace(/\s*plus-name-\w+/g, "") + " plus-name-" + style; nm.style.setProperty("--c", col1); }
    }
    $$(".plus-prev-note").forEach(function (n) { n.hidden = false; n.querySelector("b").textContent = PLUS_STYLES[style]; });
    fitSmoke();
    // the floating bar is for when they're looking at the map ("See it on the map"); inside the panel the note above does the job (Dec 16)
    if ($("#crew-panel").hidden) showPlusPreviewChip();
  }
  function showPlusPreviewChip() {
    if (!PLUSPREV) return;
    var chip = $("#plus-prev-chip");
    if (!chip) { chip = document.createElement("div"); chip.id = "plus-prev-chip"; document.body.appendChild(chip); }
    var ae = document.activeElement;   // don't rebuild while they're dragging the colour picker in the bar
    if (ae && chip.contains(ae) && ae.matches("[data-plus-c2],[data-plus-c1]")) return;
    var oldRow = chip.querySelector(".pp-looks"), keepX = oldRow ? oldRow.scrollLeft : 0;   // phones: don't jump back to the first look (Dec 16)
    var short = { neon: "Neon", carbon: "Carbon", checker: "Checker", twotone: "Two-tone", burnout: "Burnout", smoke: "Smoke", tacho: "Tacho", stripes: "Stripes", underglow: "Underglow", chameleon: "Chameleon", emerald: "✦ Steel Sovereign", cosmic: "✦ Cosmic Blue", academy: "✦ Gold Academy", thunder: "✦ Thunder Strike", shield: "✦ Force Field", portal: "✦ Mystic Portal", ember: "🔥 Ember", freeroam: "🎮 Free Roam", circuit: "🏁 Circuit", plate: "🔖 Plate", tagged: "🎨 Tagged", badge: "🛡 Badge", hive: "⬡ Hive", pitcrew: "⚙️ Pit Crew", drift: "💨 Drift", tread: "🛞 Tread", parking: "🅿️ Parking", turbo: "🌀 Turbo" };
    // Dec 27: looks are grouped (Looks / Premium / Shapes) so the bar stays a sensible size on desktop and phones
    var cPP = crewById[PLUSPREV.crewId], grpOf = function (k) { return SHAPES[k] ? "shape" : PREMIUM[k] ? "prem" : "reg"; };
    var avail = Object.keys(PLUS_STYLES).filter(function (k) { return lookShown(k, cPP) || (SHAPES[k] && (CS_SALE || SHAPES[PLUSPREV.style])); });
    var GRP = [["reg", "Looks"], ["prem", "✦ Premium"], ["shape", "🛠 Custom"]].filter(function (g) { return avail.some(function (k) { return grpOf(k) === g[0]; }); });
    var curG = PP_GROUP && GRP.some(function (g) { return g[0] === PP_GROUP; }) ? PP_GROUP : grpOf(PLUSPREV.style);
    if (!GRP.some(function (g) { return g[0] === curG; }) && GRP.length) curG = GRP[0][0];
    chip.innerHTML = "<div class='pp-head'><span class='pp-eye' title='Preview — only you see this'>👀</span>" +
      (GRP.length > 1 ? "<div class='pp-tabs'>" + GRP.map(function (g) { return "<button type='button' class='pp-tab" + (g[0] === curG ? " on" : "") + "' data-pp-group='" + g[0] + "'>" + g[1] + "</button>"; }).join("") + "</div>" : "") + "</div>" +
      "<div class='pp-looks'>" + avail.filter(function (k) { return grpOf(k) === curG; }).map(function (k) {
        return "<button type='button' class='pp-look" + (k === PLUSPREV.style ? " on" : "") + "' data-plus-prev-pick='" + k + "'>" + short[k] + "</button>";
      }).join("") + "</div>" +
      "<div class='pp-acts'><label class='pp-c2' title='Crew colour'><input type='color' data-plus-c1 value='" + esc(crewCol(cPP || {})) + "' aria-label='Crew colour'></label>" +
      (TWO_COLOR[PLUSPREV.style] ? "<label class='pp-c2' title='Second colour'><input type='color' data-plus-c2 value='" + esc(plusPick.color2) + "' aria-label='Second colour'></label>" : "") +
      (SHAPES[PLUSPREV.style] || PLUSPREV.style === "freeroam" ? "<button type='button' class='pp-look pp-meet" + (PP_MEET ? " on" : "") + "' data-pp-meet title='See the meet-day version'>🎉 Meet day</button>" : "") +
      "<button type='button' class='pp-get' data-plus-prev-get>Get it</button></div><button type='button' class='pp-x' data-plus-prev-stop aria-label='Stop preview'>✕</button>";
    var row = chip.querySelector(".pp-looks"), on = row && row.querySelector(".pp-look.on");
    if (row) {
      row.scrollLeft = keepX;
      if (on && (on.offsetLeft < row.scrollLeft || on.offsetLeft + on.offsetWidth > row.scrollLeft + row.clientWidth))
        row.scrollLeft = Math.max(0, on.offsetLeft - (row.clientWidth - on.offsetWidth) / 2);   // opened from the panel: show the picked look
    }
  }
  document.addEventListener("click", function (e) {
    var stopBtn = e.target.closest("[data-plus-prev-stop]");
    if (stopBtn) {
      e.preventDefault();
      // ✕ on the floating chip (Dec 16): stop, then go back to the crew's Crew Plus box they came from
      var back = stopBtn.closest("#plus-prev-chip") && PLUSPREV && $("#crew-panel").hidden ? PLUSPREV.crewId : null;
      PP_MEET = false; PP_GROUP = null; stopPlusPreview();
      if (back) { PLUSOPEN[back] = true; openCrewPanel(back); }
      return;
    }
    var ppg = e.target.closest("[data-pp-group]");
    if (ppg && PLUSPREV) { e.preventDefault(); PP_GROUP = ppg.dataset.ppGroup; var lr = $("#plus-prev-chip .pp-looks"); if (lr) lr.scrollLeft = 0; showPlusPreviewChip(); var lr2 = $("#plus-prev-chip .pp-looks"); if (lr2) lr2.scrollLeft = 0; return; }
    if (e.target.closest("[data-pp-meet]") && PLUSPREV) {   // Dec 27: flip the meet-day version on/off
      e.preventDefault(); PP_MEET = !PP_MEET;
      previewPlus(PLUSPREV.crewId, PLUSPREV.style, plusPick.color2, PLUSPREV.tid); showPlusPreviewChip(); return;
    }
    var pp = e.target.closest("[data-plus-prev-pick]");
    if (pp && PLUSPREV) {
      e.preventDefault();
      if (PLUSPREV.tid) {   // previewing one turf: keep it on that turf, and match its dropdown when that look is unlocked
        var tsel = $("[data-turf-look='" + PLUSPREV.tid + "']"), k = pp.dataset.plusPrevPick;
        if (tsel && tsel.querySelector("option[value='" + k + "']")) { tsel.value = k; var sb2 = $("[data-turf-looks-save]"); if (sb2) sb2.hidden = false; }
        previewPlus(PLUSPREV.crewId, k, plusPick.color2, PLUSPREV.tid); return;
      }
      plusPick.style = pp.dataset.plusPrevPick; if (SHAPES[plusPick.style]) CSPICK[PLUSPREV.crewId] = plusPick.style; PP_GROUP = null;
      previewPlus(PLUSPREV.crewId, plusPick.style, plusPick.color2); return;
    }
    if (e.target.closest("[data-plus-prev-get]") && PLUSPREV) {   // back to the crew's Crew Plus box with this look picked
      e.preventDefault(); var cid = PLUSPREV.crewId; plusPick.style = PLUSPREV.style; if (SHAPES[PLUSPREV.style]) CSPICK[cid] = PLUSPREV.style; PLUSOPEN[cid] = true; plusKeepPick = true;
      openCrewPanel(cid); return;
    }
    var go = e.target.closest("[data-plus-prev-go]"); if (!go || !PLUSPREV) return;
    e.preventDefault();
    var c = crewById[PLUSPREV.crewId];
    $("#crew-panel").hidden = true; panelCrew = null; closePanelOnMobile();
    showPlusPreviewChip();
    if (c && c._pos) map.flyTo(c._pos, Math.max(map.getZoom(), 12));
  });
  function plusLead(id) { return runsCrew(id) || ROLE.admin; }   // owner / crew admin / site admin; other members preview, suggest and gift (update-64)
  function premBtnStyle(id) { var k = plusPick.style; return PREMIUM[k] && k !== "ember" && k !== "freeroam" && !SHAPES[k] && plusOwned(id).indexOf(k) < 0 ? k : ""; }   // update-69
  function premBtnText(id) { var k = premBtnStyle(id); return k ? (plusLead(id) ? "✦ Own " : "🎁 Gift ") + PLUS_STYLES[k] + " · ₱" + PREMIUM[k] : ""; }
  function plusLookBtnText(id) { return plusOwned(id).indexOf(plusPick.style) > -1 || PREMIUM[plusPick.style] ? "" : (plusLead(id) ? "♾ Own " : "🎁 Gift ") + (PLUS_STYLES[plusPick.style] || "this look") + " · ₱" + PLUS_LOOK; }
  var LOOKIDEAS = {};   // crew id -> [{ style, n, last_name, mine }]
  function memberActs(id) {   // under the swatches, for members who don't run the crew
    var c = crewById[id]; if (!c) return "";
    var st = plusPick.style, can = lookOpen(c, st);
    var idea = (LOOKIDEAS[id] || []).filter(function (x) { return x.style === st; })[0];
    return can ? "<p class='small'>✓ Your crew can already use <b>" + esc(PLUS_STYLES[st]) + "</b>. Ask a leader to switch to it.</p>"
      : "<button type='button' class='btn sm' data-plus-suggest='" + esc(id) + "'" + (idea && idea.mine ? " disabled" : "") + ">" + (idea && idea.mine ? "💡 Suggested ✓" : "💡 Suggest to leaders") + "</button>" +
        (idea && idea.n ? " <span class='muted small'>" + idea.n + (idea.n > 1 ? " members want" : " member wants") + " this</span>" : "");
  }
  function ideasLine(id, lead) {
    var l = (LOOKIDEAS[id] || []).filter(function (x) { return lookShown(x.style, crewById[id]); }); if (!l.length) return "";
    return "<p class='small plus-ideas'>💡 " + (lead ? "Your members want: " : "Members suggested: ") + l.slice(0, 4).map(function (x) {
      return "<button type='button' class='chip' data-plus-pick='" + esc(x.style) + "'>" + esc(PLUS_STYLES[x.style] || x.style) + " <b>" + x.n + "</b></button>";
    }).join(" ") + "</p>";
  }
  function plusSwatches(cur, c) {
    return "<div class='plus-styles'>" + Object.keys(PLUS_STYLES).filter(function (k) { return lookShown(k, c); }).map(function (k) {
      var own = (c.plus && c.plus.owned ? c.plus.owned : PLUS_OWNED[c.id] || []).indexOf(k) > -1, open = own || (c.plus && c.plus.monthly && !PREMIUM[k]);
      return "<button type='button' class='plus-sw plus-sw-" + k + (k === cur ? " on" : "") + (open ? "" : " locked") + (PREMIUM[k] ? " premium" : "") + (SHAPES[k] ? " is-shape" : "") + "' data-plus-pick='" + k + "' style='--c:" + esc(crewCol(c)) + ";--c2:" + esc(plusPick.color2) + "'><i>" + (SHAPES[k] ? SHAPE_ICON[k] : "") + "</i><span>" + esc(PLUS_STYLES[k]) +
        (own ? " <b class='plus-own'>✓</b>" : PREMIUM[k] ? " <b class='plus-prem'>✦ ₱" + PREMIUM[k] + "</b>" : "") + "</span></button>";
    }).join("") + "</div>" +
      (plusLead(c.id) ? "<label class='plus-c2'>Crew colour <input type='color' data-plus-c1 value='" + esc(crewCol(c)) + "'>" +
        "<button type='button' class='btn sm' data-plus-c1-save" + (crewCol(c) !== c.color ? "" : " hidden") + ">Save colour</button></label>" : "") +
      "<label class='plus-c2' data-plus-c2-row" + (TWO_COLOR[cur] ? "" : " hidden") + ">Second colour <input type='color' data-plus-c2 value='" + esc(plusPick.color2) + "'></label>";
  }
  // crew colour being tried in the Crew Plus box / preview bar (not saved until "Save colour")
  function crewCol(c) { return plusPick.color1 && plusPick.c1crew === c.id ? plusPick.color1 : c.color; }
  var PLUSOPEN = {};   // remembers if the Crew Plus box was opened/closed per crew (kept across re-renders)
  document.addEventListener("toggle", function (e) {
    var d = e.target; if (!d.matches) return;
    var box = d.closest("[data-plus-crew]"), cid = box && box.dataset.plusCrew;
    var pk = d.matches("[data-ember-acc]") ? "ember" : d.matches("[data-frpack-acc]") ? "fr" : d.matches("[data-cs-acc]") ? "cs" : "";
    if (pk) { if (cid) PACKOPEN[cid + ":" + pk] = d.open; return; }   // Dec 31: packs remember open/closed (all start closed)
    if (!d.matches("[data-plus-acc]")) return;
    if (cid) {
      if (!d.open) {   // Dec 22: closing Crew Plus after opening it folds the Ember pack card too
        ["ember", "fr", "cs"].forEach(function (k) { PACKOPEN[cid + ":" + k] = false; });
        $$("[data-ember-acc],[data-frpack-acc],[data-cs-acc]", box).forEach(function (x) { x.open = false; });
      }
      PLUSOPEN[cid] = d.open;
    }
  }, true);
  var PACKOPEN = {};   // Dec 31: Ember / Free Roam / Custom Shop cards open or closed per crew ("id:ember" …) — closed the first time
  function renderPlusBox(id) {
    var box = $("#plus-box"), c = crewById[id]; if (!box || !c) return;
    var canBuy = TIP_SHOWN && !!CFG.gcashQr;   // not inside the Play app (Google's rules); needs the GCash QR
    function wrap(tag, body, open) {
      return "<details class='plus-acc' data-plus-acc" + (open ? " open" : "") + "><summary><span>★ Crew Plus</span>" + tag +
        "<span class='chev'>›</span></summary><div class='plus-body'>" + body + "</div></details>";
    }
    if (c.plus && !plusKeepPick) { plusPick.style = c.plus.style; plusPick.color2 = c.plus.color2; }
    if (plusPick.c1crew !== id || !plusKeepPick) { plusPick.color1 = null; plusPick.c1crew = id; }
    plusKeepPick = false;
    var lead = plusLead(id);
    Promise.all([api({ action: "plus_orders", crew_id: id }), api({ action: "look_suggestions", crew_id: id }).catch(function () { return null; })]).then(function (rr) {
      var r = rr[0]; LOOKIDEAS[id] = rr[1] && rr[1].ok ? rr[1].items : [];
      var orders = r && r.ok ? r.items : [], pend = orders.filter(function (o) { return o.status === "pending"; });
      var h = "", tag;
      var owned = plusOwned(id), reg = regLooks(owned), monthly = !!(c.plus && c.plus.monthly), allOwned = reg.length >= LOOK_N;
      var prem = EV_SALE ? EVENT_LOOKS.filter(function (k) { return owned.indexOf(k) < 0; }) : [];   // premium looks still for sale
      // fair upgrade (update-43): never more than ₱499 in total — the database charges ₱499 minus what was already paid for looks
      var paid = orders.filter(function (o) { return o.status === "confirmed" && (o.plan === "look" || o.plan === "bundle"); })
        .reduce(function (t, o) { return t + (+o.amount_php || 0); }, 0);
      var bundlePrice = reg.length ? Math.max(1, PLUS_BUNDLE - (paid || reg.length * PLUS_LOOK)) : PLUS_BUNDLE;
      var evPaid = orders.filter(function (o) { return o.status === "confirmed" && (o.plan === "premium" || o.plan === "ev_bundle"); }).reduce(function (t, o) { return t + (+o.amount_php || 0); }, 0);
      var evBundle = Math.max(1, EV_BUNDLE() - evPaid);   // update-70: all 6 event looks, ₱499 during the event then ₱999
      var names = function (l) { return l.map(function (k) { return PLUS_STYLES[k]; }).join(", "); };
      if (owned.length) h += "<p class='small'>♾ Your crew owns <b>" + esc(allOwned ? "all " + LOOK_N + " looks" + (owned.length > reg.length ? " + " + names(owned.filter(function (k) { return PREMIUM[k]; })) : "") : names(owned)) + "</b> forever." +
        (monthly ? " All " + LOOK_N + " regular looks are unlocked until <b>" + esc(fmtFull.format(c.plus.monthlyUntil)) + "</b>." : "") + "</p>";
      else if (c.plus) h += "<p class='small'>All " + LOOK_N + " regular looks unlocked until <b>" + esc(fmtFull.format(c.plus.monthlyUntil || c.plus.until)) + "</b>.</p>";
      else h += "<p class='small'>Give your crew a special look on the map: glowing pin, styled turf and a ★ Plus badge. Same turf size as everyone, just a cooler look.</p>";
      if (!lead) h += "<p class='small plus-member'>Preview any look on your crew's turf. Your crew's leaders choose the look — you can <b>suggest</b> one, or <b>gift</b> it to the crew.</p>";
      h += ideasLine(id, lead);
      if (!allOwned) h += reg.length
        ? "<p class='small plus-upsell'>♾ Unlock the other " + (LOOK_N - reg.length) + " look" + (LOOK_N - reg.length > 1 ? "s" : "") + " forever for <b>₱" + bundlePrice + "</b> — you never pay more than ₱" + PLUS_BUNDLE + " in total.</p>"
        : "<ul class='plus-prices small'><li><b>₱" + PLUS_LOOK + "</b> · own one look forever</li><li><b>₱" + PLUS_BUNDLE + "</b> · own all " + LOOK_N + " looks forever</li>" +
          "<li><b>₱" + PLUS_PRICE + "</b> · try the " + LOOK_N + " looks for 30 days</li></ul>";
      if (prem.length) h += "<p class='small plus-prem-note'>✦ <b>Event looks:</b> " + prem.map(function (k) { return esc(PLUS_STYLES[k]); }).join(", ") +
        " · ₱299 each, or <b>all 6 for ₱" + evBundle + "</b>" + (EV_BUNDLE() === 499 ? " (event price)" : "") + ". Own them forever. Not part of the " + LOOK_N + "-look deal or the 30 days. Tap one to preview.</p>";
      h += "<p class='muted small'>" + (c.plus ? "Tap a look to preview it on the map — ✓ = yours." : "Tap a look to preview it on your crew's turf:") + "</p>" + plusSwatches(plusPick.style, c) +
        "<div class='plus-prev-note'" + (PLUSPREV && PLUSPREV.crewId === id ? "" : " hidden") + ">👀 Previewing <b>" + (PLUSPREV && PLUSPREV.crewId === id ? esc(PLUS_STYLES[PLUSPREV.style]) : "") + "</b> on your turf — only you see this. " +
        "<button type='button' class='btn sm' data-plus-prev-go>See it on the map</button> <button type='button' class='btn sm' data-plus-prev-stop>Stop preview</button></div>";
      if (lead && c.plus) h += "<div class='crew-actions'><button class='btn sm btn-accent' data-plus-save='" + esc(id) + "'>Save look</button></div>" + turfLooksBox(c);
      if (!lead) h += "<div class='crew-actions plus-macts' data-plus-macts='" + esc(id) + "'>" + memberActs(id) + "</div>" +
        "<p class='small' data-plus-prof-row" + (PREMIUM[plusPick.style] ? " hidden" : "") + "><button type='button' class='btn sm' data-plus-to-profile>👤 Wear this look on my profile</button></p>";
      if (canBuy && (!allOwned || prem.length) && !pend.length) {
        var lt = plusLookBtnText(id), g = lead ? "♾ " : "🎁 Gift ";
        h += (lead ? "" : "<p class='small plus-gift-note'>🎁 <b>Gifts</b> go to " + esc(c.name) + ": they unlock looks for the crew, and its leaders choose which look the crew wears. No refunds once confirmed.</p>") +
          "<label class='plus-gname'>Your GCash name (so we can match the payment)<input data-plus-gname maxlength='60' placeholder='e.g. Juan D.'></label>" +
          "<div class='crew-actions plus-buys'>" +
          (prem.length ? "<button class='btn sm btn-accent plus-buy-prem' data-plus-buy='" + esc(id) + "' data-plan='ev_bundle' data-style='emerald' data-price='" + evBundle + "'>" + (lead ? "✦ All 6 event looks" : "🎁 Gift all 6 event looks") + " · ₱" + evBundle + (EV_BUNDLE() === 499 ? " · event price" : "") + "</button>" : "") +
          (prem.length ? "<button class='btn sm btn-accent plus-buy-prem' data-plus-buy='" + esc(id) + "' data-plan='premium' data-style='" + esc(premBtnStyle(id)) + "' data-price='299'" + (premBtnStyle(id) ? "" : " hidden") + ">" + esc(premBtnText(id)) + "</button>" : "") +
          (allOwned ? "" : (reg.length ? "" : "<button class='btn sm btn-accent' data-plus-buy='" + esc(id) + "' data-plan='look' data-price='" + PLUS_LOOK + "'" + (lt ? "" : " hidden") + ">" + esc(lt) + "</button>") +
          "<button class='btn sm btn-accent' data-plus-buy='" + esc(id) + "' data-plan='bundle' data-price='" + bundlePrice + "'>" + g + (reg.length ? "Unlock all " + LOOK_N : (lead ? "All " : "all ") + LOOK_N + " looks") + " · ₱" + bundlePrice + "</button>" +
          (owned.length ? "" : "<button class='btn sm' data-plus-buy='" + esc(id) + "' data-plan='monthly' data-price='" + PLUS_PRICE + "'>" + (lead ? "" : "🎁 Gift ") + "30 days · ₱" + PLUS_PRICE + "</button>")) + "</div>";
      } else if (!canBuy && (!allOwned || prem.length)) h += "<p class='muted small'>Get Crew Plus on the website: streetarchivemap.com</p>";
      if (pend.length) h += pend.map(plusOrderCard).join("");
      tag = pend.length ? "<span class='plus-tag wait'>Waiting for payment</span>"
        : allOwned ? "<span class='plus-tag on'>♾ All looks" + (owned.length > reg.length ? " ✦" : "") + "</span>" : owned.length ? "<span class='plus-tag on'>♾ " + owned.length + " look" + (owned.length > 1 ? "s" : "") + "</span>"
        : c.plus ? "<span class='plus-tag on'>Active</span>" : "<span class='plus-tag'>from ₱" + PLUS_PRICE + "</span>";
      var evCur = evLookOf(c);
      var ev = EVENT_EMERALD && lead ? "<div class='ev-opt'>🟢 <b>Doomsday weekend</b> · pick your crew's free event look until Mon 6 AM. Everyone on the map sees it." +
        "<div class='ev-picks'>" + EVENT_LOOKS.map(function (k) {
          return "<button type='button' class='ev-pick plus-sw-" + k + (k === evCur ? " on" : "") + "' data-ev-look='" + k + "' data-ev-crew='" + esc(id) + "'><i></i>" + esc(PLUS_STYLES[k]) + "</button>";
        }).join("") + "<button type='button' class='ev-pick ev-normal" + (evCur ? "" : " on") + "' data-ev-look='normal' data-ev-crew='" + esc(id) + "'><i></i>Our normal look</button></div></div>" : "";
      box.innerHTML = ev + wrap(tag, h, PLUSOPEN[id] != null ? PLUSOPEN[id] : pend.length > 0) + emberCard(id, owned, lead, canBuy, pend) + frPackCard(id, owned, lead, canBuy, pend) + customShopCard(id, owned, lead, canBuy, pend, orders);
    }).catch(function () { box.innerHTML = wrap("", "<p class='muted small'>Couldn't load Crew Plus right now.</p>", false); });
  }
  // 🔥 Ember pack card (Dec 22): its own section under Crew Plus — turf look + both Shattered World maps, ₱299, own forever.
  // Shows from Mon Dec 28, 6 AM (EMBER_SALE), or any time for crews that already own it. No announcements.
  function emberCard(id, owned, lead, canBuy, pend) {
    var own = owned.indexOf("ember") > -1;
    if (!EMBER_SALE && !own) return "";
    var wait = pend.some(function (o) { return o.plan === "premium" && o.style === "ember"; });
    var h = "<details class='ember-pack' data-ember-acc" + (PACKOPEN[id + ":ember"] ? " open" : "") + "><summary class='ep-head'><span class='ep-flame'>🔥</span><div class='ep-t'><b>Ember pack</b><small>Turf look + map skins · yours forever</small></div>" +
      (own ? "<span class='plus-tag on'>✓ Owned</span>" : "<span class='ep-price'>₱299</span>") + "<span class='chev'>›</span></summary>" +
      "<ul class='ep-list small'><li><b>Ember turf</b> · charred centre, molten edge, embers rising. Everyone on the map sees it.</li>" +
      "<li><b>Shattered World maps</b> · Before and After, for every member of your crew. Each member can switch it on or off.</li></ul>" +
      "<div class='crew-actions ep-prev'><button type='button' class='btn sm' data-plus-pick='ember'>👀 Preview the turf</button><button type='button' class='btn sm' data-skin-try>🗺 Preview the map</button></div>";
    if (own) h += "<p class='small muted'>" + (lead ? "To wear it, pick Ember in the looks above and tap Save look." : "Your crew's leaders can switch your turf to Ember.") + " Members get the maps with the 🔥 button on the right of the map.</p>";
    else if (wait) h += "<p class='small'>⏳ Your Ember order is waiting for payment. The details are in Crew Plus above.</p>";
    else if (canBuy) h += "<label class='plus-gname'>Your GCash name (so we can match the payment)<input data-ember-gname maxlength='60' placeholder='e.g. Juan D.'></label>" +
      "<div class='crew-actions'><button class='btn sm plus-buy-ember' data-ember data-plus-buy='" + esc(id) + "' data-plan='premium' data-style='ember' data-price='299'>" +
      (lead ? "🔥 Get the Ember pack · ₱299" : "🎁 Gift the Ember pack · ₱299") + "</button></div>" +
      (lead ? "" : "<p class='small muted'>A gift unlocks it for the whole crew. No refunds once confirmed.</p>");
    else h += "<p class='muted small'>Get it on the website: streetarchivemap.com</p>";
    return h + "</details>";
  }
  // 🛠 Custom Shop card (update-89): the 10 shape looks — preview any, buy one (₱349) or all 10 (₱799 minus singles already paid)
  var CSPICK = {};
  function customShopCard(id, owned, lead, canBuy, pend, orders) {
    var mine = Object.keys(SHAPES).filter(function (k) { return owned.indexOf(k) > -1; });
    if (!CS_SALE && !mine.length) return "";
    var pick = CSPICK[id] && SHAPES[CSPICK[id]] ? CSPICK[id] : (Object.keys(SHAPES).filter(function (k) { return mine.indexOf(k) < 0; })[0] || "circuit");
    var paidS = (orders || []).filter(function (o) { return o.status === "confirmed" && o.plan === "shape"; }).reduce(function (t, o) { return t + (+o.amount_php || 0); }, 0);
    var all = Math.max(1, CS_ALL - paidS), allOwned = mine.length >= 10;
    var wait = pend.some(function (o) { return o.plan === "shape" || o.plan === "shape_bundle"; });
    var h = "<details class='ember-pack cs-pack' data-cs-acc" + (PACKOPEN[id + ":cs"] ? " open" : "") + "><summary class='ep-head'><span class='ep-flame'>🛠</span><div class='ep-t'><b>Custom Shop</b><small>10 shape looks for your turf · yours forever</small></div>" +
      (allOwned ? "<span class='plus-tag on'>✓ All 10</span>" : mine.length ? "<span class='plus-tag on'>✓ " + mine.length + "</span>" : "<span class='ep-price'><small>from</small> ₱" + CS_ONE + "</span>") + "<span class='chev'>›</span></summary>" +
      "<p class='small muted'>Your turf, drawn as a shape: in your crew colour, same size as now. Each has a meet-day version. Tap one to preview it on your turf.</p>" +
      "<div class='cs-grid'>" + Object.keys(SHAPES).map(function (k) {
        return "<button type='button' class='cs-shape" + (k === pick ? " on" : "") + "' data-cs-pick='" + k + "' data-cs-crew='" + esc(id) + "'><i>" + SHAPE_ICON[k] + "</i><span>" + esc(SHAPES[k]) + (mine.indexOf(k) > -1 ? " ✓" : "") + "</span></button>";
      }).join("") + "</div>" +
      "<div class='crew-actions ep-prev'><button type='button' class='btn sm' data-cs-prev='" + esc(id) + "'>👀 Preview on the map</button><button type='button' class='btn sm' data-cs-prev='" + esc(id) + "' data-cs-meet='1'>👀 Meet day</button></div>";
    CSPICK[id] = pick;
    if (mine.length) h += "<p class='small muted'>" + (lead ? "To wear an owned shape, pick it in the looks above and tap Save look." : "Your crew's leaders can switch your turf to an owned shape.") + "</p>";
    if (allOwned) return h + "</details>";
    if (wait) h += "<p class='small'>⏳ Your Custom Shop order is waiting for payment. The details are in Crew Plus above.</p>";
    else if (canBuy) {
      h += "<label class='plus-gname'>Your GCash name (so we can match the payment)<input data-cs-gname maxlength='60' placeholder='e.g. Juan D.'></label><div class='crew-actions'>";
      if (mine.indexOf(pick) < 0) h += "<button class='btn sm' data-cs-buy data-plus-buy='" + esc(id) + "' data-plan='shape' data-style='" + pick + "' data-price='" + CS_ONE + "'>" + (lead ? "" : "🎁 Gift ") + SHAPE_ICON[pick] + " " + esc(SHAPES[pick]) + " · ₱" + CS_ONE + "</button>";
      h += "<button class='btn sm btn-accent' data-cs-buy data-plus-buy='" + esc(id) + "' data-plan='shape_bundle' data-style='" + pick + "' data-price='" + all + "'>" + (lead ? "🛠 All 10 shapes · ₱" : "🎁 Gift all 10 · ₱") + all + (paidS ? " (₱" + paidS + " already paid)" : "") + "</button></div>" +
        (lead ? "" : "<p class='small muted'>A gift unlocks it for the whole crew. No refunds once confirmed.</p>");
    } else h += "<p class='muted small'>Get it on the website: streetarchivemap.com</p>";
    return h + "</details>";
  }
  document.addEventListener("click", function (e) {   // Custom Shop: pick a shape = preview it on the crew's turf + update the buy button
    var b = e.target.closest("[data-cs-pick]"); if (!b) return;
    e.preventDefault();
    var id = b.dataset.csCrew, k = b.dataset.csPick; CSPICK[id] = k;
    var box = b.closest(".cs-pack"); if (box) $$(".cs-shape", box).forEach(function (x) { x.classList.toggle("on", x === b); });
    var one = box && box.querySelector("[data-plan='shape']");
    if (one) { one.dataset.style = k; one.textContent = (plusLead(id) ? "" : "🎁 Gift ") + SHAPE_ICON[k] + " " + SHAPES[k] + " · ₱" + CS_ONE; one.hidden = plusOwned(id).indexOf(k) > -1; }
    PP_MEET = false; var c = crewById[id]; previewPlus(id, k, (c && c.plus && c.plus.color2) || (c && c.color));
  });
  document.addEventListener("click", function (e) {   // Dec 27: Custom Shop — see the picked shape on the map (normal or meet day), only on this device
    var b = e.target.closest("[data-cs-prev]"); if (!b) return;
    e.preventDefault();
    var id = b.dataset.csPrev, c = crewById[id], k = CSPICK[id] || "circuit", meet = !!b.dataset.csMeet;
    if (!c || !c.turf) { toast("No turf to preview", "This crew doesn't have a turf on the map yet."); return; }
    PP_MEET = meet; previewPlus(id, k, (c.plus && c.plus.color2) || c.color);
    $("#crew-panel").hidden = true; panelCrew = null; closePanelOnMobile();
    showPlusPreviewChip();
    if (c._pos) map.flyTo(c._pos, Math.max(map.getZoom(), 13));
    toast("👀 " + SHAPES[k] + (meet ? " · meet day" : ""), meet ? "On days your crew hosts a meet, the shape comes alive like this. Only you see this preview." : "This is how your turf would look to everyone. Only you see this preview.", 6000);
  });
  // 🎮 Free Roam pack card (update-87): under Crew Plus, from Jan 2 (FR_SALE) or for crews that own it. ₱299, own forever.
  function frPackCard(id, owned, lead, canBuy, pend) {
    var own = owned.indexOf("freeroam") > -1;
    if (!FR_SALE && !own) return "";
    var wait = pend.some(function (o) { return o.plan === "premium" && o.style === "freeroam"; });
    var h = "<details class='ember-pack fr-pack' data-frpack-acc" + (PACKOPEN[id + ":fr"] ? " open" : "") + "><summary class='ep-head'><span class='ep-flame'>🎮</span><div class='ep-t'><b>Free Roam pack</b><small>Turf look + map skin · yours forever</small></div>" +
      (own ? "<span class='plus-tag on'>✓ Owned</span>" : "<span class='ep-price'>₱299</span>") + "<span class='chev'>›</span></summary>" +
      "<ul class='ep-list small'><li><b>Free Roam turf</b> · a red / blue siren sweep every day; on your meet days it turns into a blocky claimed zone. Everyone on the map sees it.</li>" +
      "<li><b>Free Roam map</b> · the open-world game look, for every member of your crew. Each member can switch it on or off.</li></ul>" +
      "<div class='crew-actions ep-prev'><button type='button' class='btn sm' data-plus-pick='freeroam'>👀 Preview the turf</button><button type='button' class='btn sm' data-fr-meetprev='" + esc(id) + "'>👀 Meet day</button><button type='button' class='btn sm' data-frskin-try>🗺 Preview the map</button></div>";
    if (own) h += "<p class='small muted'>" + (lead ? "To wear it, pick Free Roam in the looks above and tap Save look." : "Your crew's leaders can switch your turf to Free Roam.") + " Members get the map with the 🎮 button on the right of the map.</p>";
    else if (wait) h += "<p class='small'>⏳ Your Free Roam order is waiting for payment. The details are in Crew Plus above.</p>";
    else if (canBuy) h += "<label class='plus-gname'>Your GCash name (so we can match the payment)<input data-fr-gname maxlength='60' placeholder='e.g. Juan D.'></label>" +
      "<div class='crew-actions'><button class='btn sm plus-buy-ember' data-frpack data-plus-buy='" + esc(id) + "' data-plan='premium' data-style='freeroam' data-price='299'>" +
      (lead ? "🎮 Get the Free Roam pack · ₱299" : "🎁 Gift the Free Roam pack · ₱299") + "</button></div>" +
      (lead ? "" : "<p class='small muted'>A gift unlocks it for the whole crew. No refunds once confirmed.</p>");
    else h += "<p class='muted small'>Get it on the website: streetarchivemap.com</p>";
    return h + "</details>";
  }
  document.addEventListener("click", function (e) {   // Dec 26: preview the meet-day Territory look on your own turf (only on this device)
    var b = e.target.closest("[data-fr-meetprev]"); if (!b) return;
    e.preventDefault();
    var id = b.dataset.frMeetprev, c = crewById[id];
    if (!c || !c.turf) { toast("No turf to preview", "This crew doesn't have a turf on the map yet."); return; }
    PP_MEET = true; previewPlus(id, "freeroam", (c.plus && c.plus.color2) || c.color);
    $("#crew-panel").hidden = true; panelCrew = null; closePanelOnMobile();
    showPlusPreviewChip();
    if (c._pos) map.flyTo(c._pos, Math.max(map.getZoom(), 13));
    toast("👀 Meet-day preview", "On days your crew hosts a meet, your Free Roam turf turns into this claimed zone. Only you see this preview.", 7000);
  });
  document.addEventListener("click", function (e) {   // Free Roam pack: try the map on this device until the next reload
    var t = e.target.closest("[data-frskin-try]"); if (!t) return;
    e.preventDefault(); FR_SKIN_TEST = true; if (store.get("skinPrev", null) === null && skinPick() !== 3) store.set("skinPrev", store.get("skin", 1)); store.set("skin", 3);   // Jan 1: reload puts back the old map look
    if (BASEMAPS[baseIdx].cls !== "style-night") setBase(0);
    skinSync(); toast("🎮 Free Roam preview", "Only on this device, until you reload.", 4000);
  });
  document.addEventListener("click", function (e) {   // Ember pack: try the map skin on this device until the next reload
    var t = e.target.closest("[data-skin-try]"); if (!t) return;
    e.preventDefault(); SKIN_TRY = true;
    var cur = skinPick();   // Jan 1 QA fix: someone already on Free Roam (or normal) saw no change — always switch to Before for the preview
    if (cur !== 1 && cur !== 2) { if (store.get("skinPrev", null) === null) store.set("skinPrev", store.get("skin", 1)); store.set("skin", 1); }
    if (BASEMAPS[baseIdx].cls !== "style-night") setBase(0);
    skinSync();
    toast("Previewing the Shattered World map", "Tap 🔥 on the right of the map to see After. It goes back to normal when you reload.", 7000);
  });
  // Looks per turf (update-44): main turf wears the look above; each extra turf can pick any unlocked look
  function turfLooksBox(c) {
    var mine = turfs.filter(function (t) { return t.tid && t.crews.length === 1 && t.crews[0] === c; });
    if (!c.plus || !mine.length) return "";
    var open = Object.keys(PLUS_STYLES).filter(function (k) { return lookOpen(c, k); });
    if (open.length < 2) return "<p class='muted small plus-turfs'>Own more looks to give each of your " + (mine.length + 1) + " turfs its own look.</p>";
    return "<div class='plus-turfs'><p class='small'><b>Looks per turf</b> · mix your looks across your spots.</p>" +
      "<div class='pt-row'><span>📍 " + esc(c.area || "Main turf") + " <i class='muted'>(main)</i></span><span class='muted small'>Look above</span></div>" +
      mine.map(function (t) {
        var cur = t.look && open.indexOf(t.look) > -1 ? t.look : "";
        return "<label class='pt-row'><span>📍 " + esc(t.area || "Turf") + "</span><select data-turf-look='" + esc(t.tid) + "' data-crew='" + esc(c.id) + "' data-orig='" + cur + "'>" +
          "<option value=''>Same as main</option>" + open.map(function (k) { return "<option value='" + k + "'" + (k === cur ? " selected" : "") + ">" + esc(PLUS_STYLES[k]) + "</option>"; }).join("") + "</select></label>";
      }).join("") +
      "<div class='crew-actions'><button class='btn sm btn-accent' data-turf-looks-save='" + esc(c.id) + "' hidden>Save turf looks</button></div></div>";
  }
  document.addEventListener("change", function (e) {
    var sel = e.target.closest && e.target.closest("[data-turf-look]"); if (!sel) return;
    var c = crewById[sel.dataset.crew]; if (!c || !c.plus) return;
    PP_MEET = false; previewPlus(c.id, sel.value || c.plus.style, c.plus.color2, sel.dataset.turfLook);
    var b = $("[data-turf-looks-save]");
    if (b) b.hidden = !$$("[data-turf-look]").some(function (s) { return s.value !== s.dataset.orig; });
  });
  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-turf-looks-save]"); if (!b) return;
    e.preventDefault();
    var todo = $$("[data-turf-look]").filter(function (s) { return s.value !== s.dataset.orig; });
    if (!todo.length) return;
    b.disabled = true;
    todo.reduce(function (p, s) {
      return p.then(function () { return api({ action: "turf_look", id: s.dataset.turfLook, style: s.value }).then(function (r) { if (!r.ok) throw new Error(r.error || ""); }); });
    }, Promise.resolve()).then(function () {
      toast("Turf looks saved ★", "Refreshing the map…"); setTimeout(function () { location.reload(); }, 900);
    }).catch(function (er) { b.disabled = false; toast("Couldn't save", (er && er.message) || ""); });
  });
  /* ---------- ★ Profile looks box (own profile, update-46) ---------- */
  var PLOOK = null;   // { r, owned, bought, unlocks, orders, pick: { style, c, c2 } }
  var PLOOK_WANT = null;   // update-64: "Wear this look on my profile" from a crew's Crew Plus box
  function renderPlookBox(r) {
    var box = $("#plook-box"); if (!box || !BE) return;
    api({ action: "plook_mine" }).then(function (m) {
      if (!m || !m.ok) throw new Error((m && m.error) || "");
      var lk = r.profile.look;
      PLOOK = { r: r, owned: m.owned, bought: m.bought, unlocks: m.unlocks, orders: m.orders,
                pick: { style: lk ? lk.style : (m.owned[0] || "neon"), c: lk ? lk.c : "#ffd60a", c2: lk ? lk.c2 : "#7c5cff", plain: !!(lk && lk.plain) } };
      var want = PLOOK_WANT; PLOOK_WANT = null;
      if (want && PLUS_STYLES[want] && !PREMIUM[want]) {
        PLOOK.pick.style = want; drawPlookBox(true); plookPreview();
        setTimeout(function () { var b = $("#plook-box"); if (b) b.scrollIntoView({ block: "start", behavior: "smooth" }); }, 150);
      } else drawPlookBox();
    }).catch(function () { box.innerHTML = ""; });
  }
  function plookOpen() { var d = $("#plook-box details"); return d ? d.open : null; }
  function drawPlookBox(keepOpen) {
    var box = $("#plook-box"); if (!box || !PLOOK) return;
    var P = PLOOK, owned = P.owned, pk = P.pick, cur = P.r.profile.look, canBuy = TIP_SHOWN && !!CFG.gcashQr;
    var pend = P.orders.filter(function (o) { return o.status === "pending"; });
    var paid = P.orders.filter(function (o) { return o.status === "confirmed" && (o.plan === "p_look" || o.plan === "p_bundle"); }).reduce(function (t, o) { return t + (+o.amount_php || 0); }, 0);
    var bundle = P.bought.length ? Math.max(1, PLUS_BUNDLE - (paid || P.bought.length * PLUS_LOOK)) : PLUS_BUNDLE;
    var crews = (P.r.crews || []).filter(function (c) { return (c.role === "owner" || c.role === "admin") && (PLUS_OWNED[c.id] || []).length && P.unlocks.indexOf(c.id) < 0; });
    var h = owned.length ? "<p class='small'>♾ You own <b>" + (owned.length >= LOOK_N ? "all " + LOOK_N + " looks" : owned.map(function (k) { return PLUS_STYLES[k]; }).join(", ")) + "</b>. Tap one to preview, then Save.</p>"
      : "<p class='small'>Wear a look on your profile: a ring around your photo and a styled name, on your profile, the pulling-up lists, follower lists and the Media tab, plus a <b>★ Supporter</b> badge. Tap a look to preview it.</p>" +
        "<ul class='plus-prices small'><li><b>₱" + PLUS_LOOK + "</b> · own one look forever</li><li><b>₱" + PLUS_BUNDLE + "</b> · own all " + LOOK_N + " forever</li></ul>";
    h += "<div class='plus-styles'>" + regLooks(Object.keys(PLUS_STYLES)).map(function (k) {
      var own = owned.indexOf(k) > -1;
      return "<button type='button' class='plus-sw plus-sw-" + k + (k === pk.style ? " on" : "") + (own ? "" : " locked") + "' data-plook-pick='" + k + "' style='--c:" + esc(pk.c) + ";--c2:" + esc(pk.c2) + "'><i></i><span>" + esc(PLUS_STYLES[k]) + (own ? " <b class='plus-own'>✓</b>" : "") + "</span></button>";
    }).join("") + "</div>" +
      "<label class='plus-c2'>Colour <input type='color' data-plook-c value='" + esc(pk.c) + "'></label>" +
      "<label class='plus-c2'" + (TWO_COLOR[pk.style] ? "" : " hidden") + " data-plook-c2-row>Second colour <input type='color' data-plook-c2 value='" + esc(pk.c2) + "'></label>" +
      "<label class='alerts-toggle plook-font'><input type='checkbox' data-plook-font" + (pk.plain ? "" : " checked") + "> <span>Use the look's font for my name <small class='muted'>(off = normal font, same colour and glow)</small></span></label>" +
      "<p class='muted small'>👀 Tapping a look previews it on your profile above. Only you see it until you save.</p>";
    if (owned.indexOf(pk.style) > -1) h += "<div class='crew-actions'><button class='btn sm btn-accent' data-plook-save>Save look</button>" + (cur ? "<button class='btn sm' data-plook-off>Take it off</button>" : "") + "</div>";
    else if (cur) h += "<div class='crew-actions'><button class='btn sm' data-plook-off>Take off my look</button></div>";
    var buys = "";
    if (owned.length < LOOK_N) {
      if (!P.bought.length && owned.indexOf(pk.style) < 0) buys += "<button class='btn sm btn-accent' data-plook-buy='p_look' data-price='" + PLUS_LOOK + "'>♾ Own " + esc(PLUS_STYLES[pk.style]) + " · ₱" + PLUS_LOOK + "</button>";
      buys += "<button class='btn sm btn-accent' data-plook-buy='p_bundle' data-price='" + bundle + "'>♾ " + (P.bought.length ? "Unlock all " + LOOK_N : "All " + LOOK_N + " looks") + " · ₱" + bundle + "</button>";
    }
    crews.forEach(function (c) { buys += "<button class='btn sm' data-plook-buy='p_crew' data-crew='" + esc(c.id) + "' data-price='49'>Wear " + esc(c.name) + "'s looks · ₱49</button>"; });
    var frBuy = FR_SALE && !skinAvail(3);   // update-87: the Free Roam map for yourself (if you didn't claim it and your crew doesn't own the pack)
    if (frBuy) { buys += "<button class='btn sm' data-plook-buy='p_skin' data-skin='freeroam' data-price='99'>🎮 Free Roam map · ₱99</button>"; h += "<p class='small'>🎮 <b>Free Roam map</b> · the open-world game look for the whole map, on your account forever, ₱99.</p>"; }
    if (buys && canBuy && !pend.length) h += "<label class='plus-gname'>Your GCash name (so we can match the payment)<input data-plook-gname maxlength='60' placeholder='e.g. Juan D.'></label><div class='crew-actions plus-buys'>" + buys + "</div>" +
      (crews.length ? "<p class='muted small'>Crew add-on: as a crew leader you can wear your crew's owned looks on your own profile for ₱49, once.</p>" : "");
    else if (buys && !canBuy) h += "<p class='muted small'>Get profile looks on the website: streetarchivemap.com</p>";
    h += pend.map(function (o) {
      return "<div class='plus-order'><div><b>Waiting for payment</b> · order <b class='plus-code'>" + esc(o.code) + "</b></div>" +
        "<ol class='small'><li>Scan the QR with GCash (or any bank app via InstaPay).</li><li>Send <b>₱" + esc(o.amount_php) + "</b>.</li><li>Put <b>" + esc(o.code) + "</b> in the message.</li></ol>" +
        (CFG.gcashQr && TIP_SHOWN ? "<img class='plus-qr' src='" + esc(CFG.gcashQr) + "' alt='GCash QR for Street Archive'><a class='btn sm' href='" + esc(CFG.gcashQr) + "' download='street-archive-gcash-qr.png'>⬇ Save QR</a>" : "") +
        "<p class='muted small'>" + (o.plan === "p_skin" ? "Your Free Roam map" : "Your look") + " turns on once we see your payment (usually within a day).</p>" +
        "<div class='crew-actions'><button class='btn sm btn-danger' data-plook-cancel='" + esc(o.id) + "'>Cancel order</button></div><p class='muted small'>Only cancel if you haven't paid yet.</p></div>";
    }).join("");
    var tag = pend.length ? "<span class='plus-tag wait'>Waiting for payment</span>" : owned.length >= LOOK_N ? "<span class='plus-tag on'>♾ All looks</span>"
      : owned.length ? "<span class='plus-tag on'>♾ " + owned.length + " look" + (owned.length > 1 ? "s" : "") + "</span>" : "<span class='plus-tag'>from ₱" + PLUS_LOOK + "</span>";
    var open = keepOpen != null ? keepOpen : pend.length > 0;
    box.innerHTML = "<details class='plus-acc'" + (open ? " open" : "") + "><summary><span>★ Profile looks</span>" + tag + "<span class='chev'>›</span></summary><div class='plus-body'>" + h + "</div></details>";
  }
  function plookPreview() {   // swap the ring + name at the top of my profile (this device only)
    if (!PLOOK) return;
    var head = $("#profile-body .prof-head"); if (!head) return;
    var p = PLOOK.r.profile, look = { style: PLOOK.pick.style, c: PLOOK.pick.c, c2: PLOOK.pick.c2, plain: PLOOK.pick.plain };
    var av = head.querySelector(".mav-wrap, .mav"); if (av) av.outerHTML = mavHtml("lg", p.avatar, p.name, look);
    var h2 = head.querySelector("h2"); if (h2) h2.innerHTML = pnameHtml(p.name || "Member", look);
    fitProfileName();
  }
  document.addEventListener("click", function (e) {
    var t = e.target.closest("[data-plook-pick],[data-plook-save],[data-plook-off],[data-plook-buy],[data-plook-cancel]"); if (!t || !PLOOK) return;
    e.preventDefault();
    if (t.dataset.plookPick) { PLOOK.pick.style = t.dataset.plookPick; drawPlookBox(true); plookPreview(); return; }
    if (t.hasAttribute("data-plook-save") || t.hasAttribute("data-plook-off")) {
      var off = t.hasAttribute("data-plook-off"); t.disabled = true;
      api({ action: "plook_set", style: off ? "" : PLOOK.pick.style, color: PLOOK.pick.c, color2: PLOOK.pick.c2, plain: PLOOK.pick.plain }).then(function (r) {
        if (!r || !r.ok) throw new Error((r && r.error) || "Couldn't save");
        toast(off ? "Look taken off" : "Look saved ★"); GOINGLIST = {}; MEDIALIST = null; openProfile();
      }).catch(function (er) { t.disabled = false; toast("Couldn't save", er.message); });
      return;
    }
    if (t.dataset.plookBuy) {
      var gn = $("[data-plook-gname]");
      if (gn && !gn.value.trim()) { toast("Add your GCash name first", "So we can match your payment."); gn.focus(); return; }
      if (!t.classList.contains("confirm")) {
        var was = t.textContent; t.classList.add("confirm"); t.textContent = "Tap again to order · ₱" + t.dataset.price;
        setTimeout(function () { if (t.isConnected) { t.classList.remove("confirm"); t.textContent = was; } }, 4000);
        return;
      }
      t.disabled = true;
      api({ action: "plook_order", plan: t.dataset.plookBuy, style: t.dataset.skin || PLOOK.pick.style, crew_id: t.dataset.crew || "", gcash_name: gn ? gn.value : "" }).then(function (r) {
        if (!r || !r.ok) throw new Error((r && r.error) || "Couldn't create the order");
        toast("Order " + r.order.code + " created", "Send ₱" + r.order.amount_php + " by GCash with the code in the message.", 9000);
        renderPlookBox(PLOOK.r);
      }).catch(function (er) { t.disabled = false; toast("Couldn't create the order", er.message); });
      return;
    }
    if (t.dataset.plookCancel) {
      if (!t.classList.contains("confirm")) { t.classList.add("confirm"); t.textContent = "Tap again to cancel"; setTimeout(function () { if (t.isConnected) { t.classList.remove("confirm"); t.textContent = "Cancel order"; } }, 4000); return; }
      t.disabled = true;
      api({ action: "plus_cancel", id: t.dataset.plookCancel }).then(function (r) {
        if (!r || !r.ok) throw new Error((r && r.error) || "Couldn't cancel");
        toast("Order cancelled"); renderPlookBox(PLOOK.r);
      }).catch(function (er) { t.disabled = false; toast("Couldn't cancel", er.message); });
    }
  });
  document.addEventListener("input", function (e) {
    if (!PLOOK || !e.target.matches) return;
    if (e.target.matches("[data-plook-c]")) { PLOOK.pick.c = e.target.value; plookPreview(); }
    else if (e.target.matches("[data-plook-c2]")) { PLOOK.pick.c2 = e.target.value; plookPreview(); }
    else if (e.target.matches("[data-plook-font]")) { PLOOK.pick.plain = !e.target.checked; plookPreview(); }
  });
  document.addEventListener("click", function (e) {   // update-69: crew leaders pick their free event look (or their normal look)
    var b = e.target.closest("[data-ev-look]"); if (!b || b.classList.contains("on")) return;
    e.preventDefault(); $$("[data-ev-look]").forEach(function (x) { x.disabled = true; });
    var lk = b.dataset.evLook;
    api({ action: "event_look", crew_id: b.dataset.evCrew, look: lk }).then(function (r) {
      if (!r.ok) { $$("[data-ev-look]").forEach(function (x) { x.disabled = false; }); toast("Couldn't save", r.error || ""); return; }
      toast(lk === "normal" ? "Back to your normal look" : PLUS_STYLES[lk] + " is on", "Refreshing the map…"); setTimeout(function () { location.reload(); }, 900);
    }).catch(function (er) { $$("[data-ev-look]").forEach(function (x) { x.disabled = false; }); toast("Couldn't save", (er && er.message) || ""); });
  });
  document.addEventListener("click", function (e) {   // update-67: crew leaders switch the event look off/on for their crew
    var b = e.target.closest("[data-ev-opt]"); if (!b) return;
    e.preventDefault(); b.disabled = true;
    var out = b.dataset.out === "1";
    api({ action: "event_optout", crew_id: b.dataset.evOpt, out: out }).then(function (r) {
      if (!r.ok) { b.disabled = false; toast("Couldn't save", r.error || ""); return; }
      toast(out ? "Back to your normal look" : "Steel Sovereign is back on", "Refreshing the map…"); setTimeout(function () { location.reload(); }, 900);
    }).catch(function (er) { b.disabled = false; toast("Couldn't save", (er && er.message) || ""); });
  });
  function plusOrderCard(o) {
    return "<div class='plus-order'><div><b>Waiting for payment</b> · order <b class='plus-code'>" + esc(o.code) + "</b>" + (o.plan === "shape" ? " · 🛠 " + esc(SHAPES[o.style] || "shape") + " forever" : o.plan === "shape_bundle" ? " · 🛠 All 10 Custom Shop shapes forever" : o.plan === "look" || o.plan === "premium" ? " · " + (o.plan === "premium" ? "✦ " : "♾ ") + esc(PLUS_STYLES[o.style] || "look") + " forever" : o.plan === "bundle" ? " · ♾ All looks forever" : o.plan === "ev_bundle" ? " · ✦ All 6 event looks forever" : " · 30 days") + "</div>" +
      "<ol class='small'><li>Scan the QR with GCash (or any bank app via InstaPay).</li><li>Send <b>₱" + esc(o.amount_php) + "</b>.</li>" +
      "<li>Put <b>" + esc(o.code) + "</b> in the message.</li></ol>" +
      (CFG.gcashQr && TIP_SHOWN ? "<img class='plus-qr' src='" + esc(CFG.gcashQr) + "' alt='GCash QR for Street Archive'>" +
        "<a class='btn sm' href='" + esc(CFG.gcashQr) + "' download='street-archive-gcash-qr.png'>⬇ Save QR</a>" : "") +
      "<p class='muted small'>We'll turn it on once we see your payment (usually within a day). " + esc(PLUS_STYLES[o.style] || "") + " look.</p>" +
      "<div class='crew-actions'><button class='btn sm btn-danger' data-plus-cancel='" + esc(o.id) + "'>Cancel order</button></div>" +
      "<p class='muted small'>Only cancel if you haven't paid yet.</p></div>";
  }
  document.addEventListener("click", function (e) {
    var pick = e.target.closest("[data-plus-pick]");
    if (pick) {
      e.preventDefault(); plusPick.style = pick.dataset.plusPick;
      $$("[data-plus-pick]").forEach(function (b) { b.classList.toggle("on", b === pick); });
      var c2 = $("[data-plus-c2-row]"); if (c2) c2.hidden = !TWO_COLOR[plusPick.style];
      var pbox = pick.closest("[data-plus-crew]");
      if (pbox) {
        PP_MEET = false; previewPlus(pbox.dataset.plusCrew, plusPick.style, plusPick.color2);
        var note = pbox.querySelector(".plus-prev-note");   // Dec 16: make sure the "Previewing …" bar shows on the first tap
        if (note && PLUSPREV) { note.hidden = false; note.querySelector("b").textContent = PLUS_STYLES[plusPick.style]; note.scrollIntoView({ block: "nearest", behavior: "smooth" }); }
      }
      var lb = $("[data-plus-buy][data-plan='look']");
      if (lb) { var t = plusLookBtnText(lb.dataset.plusBuy); lb.textContent = t; lb.hidden = !t; lb.classList.remove("confirm"); }
      var pb = $("[data-plus-buy][data-plan='premium']:not([data-ember]):not([data-frpack])");   // Dec 27: never touch the Free Roam pack button
      if (pb) { var pk = premBtnStyle(pb.dataset.plusBuy); pb.dataset.style = pk; pb.textContent = premBtnText(pb.dataset.plusBuy); pb.hidden = !pk; pb.classList.remove("confirm"); }
      var ma = $("[data-plus-macts]"); if (ma) ma.innerHTML = memberActs(ma.dataset.plusMacts);
      var pr = $("[data-plus-prof-row]"); if (pr) pr.hidden = !!PREMIUM[plusPick.style];
      return;
    }
    var sug = e.target.closest("[data-plus-suggest]");
    if (sug) {
      e.preventDefault(); var sid = sug.dataset.plusSuggest, sst = plusPick.style; sug.disabled = true;
      api({ action: "look_suggest", crew_id: sid, style: sst }).then(function (r) {
        if (!r.ok) { sug.disabled = false; toast("Couldn't send", r.error || ""); return; }
        var l = LOOKIDEAS[sid] = LOOKIDEAS[sid] || [], x = l.filter(function (y) { return y.style === sst; })[0];
        if (!x) { x = { style: sst, n: 0, mine: false }; l.push(x); }
        if (!x.mine) { x.mine = true; x.n++; }
        var ma = $("[data-plus-macts]"); if (ma) ma.innerHTML = memberActs(sid);
        toast("💡 Sent to your leaders", PLUS_STYLES[sst] + " — they'll get a notification.");
      }).catch(function (er) { sug.disabled = false; toast("Couldn't send", (er && er.message) || ""); });
      return;
    }
    if (e.target.closest("[data-plus-to-profile]")) {
      e.preventDefault(); PLOOK_WANT = plusPick.style; stopPlusPreview();
      $("#crew-panel").hidden = true; panelCrew = null; openProfile();
      return;
    }
    var csave = e.target.closest("[data-plus-c1-save]");
    if (csave) {
      e.preventDefault(); var cbox = csave.closest("[data-plus-crew]"), ccid = cbox && cbox.dataset.plusCrew; if (!ccid || !plusPick.color1) return;
      csave.disabled = true;
      api({ action: "crew_color", crew_id: ccid, color: plusPick.color1 }).then(function (r) {
        csave.disabled = false;
        if (!r.ok) { toast("Couldn't save", r.error || ""); return; }
        toast("Crew colour saved", "Refreshing the map…"); setTimeout(function () { location.reload(); }, 900);
      }).catch(function (er) { csave.disabled = false; toast("Couldn't save", (er && er.message) || ""); });
      return;
    }
    var save = e.target.closest("[data-plus-save]");
    if (save) {
      e.preventDefault(); save.disabled = true;
      var sc = crewById[save.dataset.plusSave], colQ = sc && plusPick.color1 && plusPick.c1crew === sc.id && plusPick.color1 !== sc.color
        ? api({ action: "crew_color", crew_id: sc.id, color: plusPick.color1 }) : Promise.resolve({ ok: true });
      colQ.then(function (cr) { if (cr && !cr.ok) throw new Error(cr.error || "Couldn't save the colour"); return api({ action: "plus_style", crew_id: save.dataset.plusSave, style: plusPick.style, color2: plusPick.color2 }); }).then(function (r) {
        save.disabled = false;
        if (!r.ok) { toast("Couldn't save", r.error || ""); return; }
        toast("Look saved ★", "Refreshing the map…"); setTimeout(function () { location.reload(); }, 900);
      }).catch(function (er) { save.disabled = false; toast("Couldn't save", (er && er.message) || ""); });
      return;
    }
    var buy = e.target.closest("[data-plus-buy]");
    if (buy) {
      e.preventDefault();
      var gn = buy.hasAttribute("data-ember") ? $("[data-ember-gname]") : buy.hasAttribute("data-frpack") ? $("[data-fr-gname]") : buy.hasAttribute("data-cs-buy") ? $("[data-cs-gname]") : $("[data-plus-gname]");
      if (gn && !gn.value.trim()) { toast("Add your GCash name first", "So we can match your payment to your crew."); gn.focus(); return; }
      if (!buy.classList.contains("confirm")) {   // second tap needed, so a stray tap doesn't create an order
        var was = buy.textContent; buy.classList.add("confirm"); buy.textContent = "Tap again to order · ₱" + (buy.dataset.price || PLUS_PRICE);
        setTimeout(function () { if (buy.isConnected) { buy.classList.remove("confirm"); buy.textContent = was; } }, 4000);
        return;
      }
      buy.classList.remove("confirm"); buy.disabled = true;
      api({ action: "plus_order", crew_id: buy.dataset.plusBuy, style: buy.dataset.style || plusPick.style, color2: plusPick.color2, gcash_name: gn ? gn.value : "", plan: buy.dataset.plan || "monthly" }).then(function (r) {
        buy.disabled = false;
        if (!r.ok) { toast("Couldn't create the order", r.error || ""); return; }
        toast("Order " + r.order.code + " created", "Send ₱" + r.order.amount_php + " by GCash with the code in the message.", 9000);
        renderPlusBox(buy.dataset.plusBuy);
      }).catch(function (er) { buy.disabled = false; toast("Couldn't create the order", (er && er.message) || ""); });
    }
  });
  document.addEventListener("click", function (e) {   // crew panel: buyer cancels a waiting order (two taps)
    var b = e.target.closest("[data-plus-cancel]"); if (!b) return;
    e.preventDefault();
    if (!b.classList.contains("confirm")) { b.classList.add("confirm"); b.textContent = "Tap again to cancel"; setTimeout(function () { if (b.isConnected) { b.classList.remove("confirm"); b.textContent = "Cancel order"; } }, 4000); return; }
    b.disabled = true;
    api({ action: "plus_cancel", id: b.dataset.plusCancel }).then(function (r) {
      if (!r.ok) { b.disabled = false; toast("Couldn't cancel", r.error || ""); return; }
      var box = b.closest("[data-plus-crew]"); toast("Order cancelled", ""); if (box) renderPlusBox(box.dataset.plusCrew);
    }).catch(function (er) { b.disabled = false; toast("Couldn't cancel", (er && er.message) || ""); });
  });
  document.addEventListener("click", function (e) {   // Admin -> Payments: Confirm paid / Cancel
    var b = e.target.closest("[data-plus-decide]"); if (!b) return;
    e.preventDefault();
    var ok = b.dataset.ok === "1";
    if (!b.classList.contains("confirm")) { b.classList.add("confirm"); b.textContent = ok ? "Tap again: " + b.dataset.code + " paid" : "Tap again to cancel"; setTimeout(function () { if (b.isConnected) { b.classList.remove("confirm"); b.textContent = ok ? "Confirm paid" : "Cancel"; } }, 4000); return; }
    b.disabled = true;
    api({ action: "plus_decide", id: b.dataset.plusDecide, confirm: ok }).then(function (r) {
      if (!r.ok) { b.disabled = false; toast("Couldn't save", r.error || ""); return; }
      toast(ok ? "Confirmed ★" : "Order cancelled", ok && r.until ? (new Date(r.until).getFullYear() >= 2900 ? "♾ Look(s) owned — never expires" : "Active until " + fmtFull.format(new Date(r.until))) : "");
      adminDirty = true; loadAdmin();
    }).catch(function (er) { b.disabled = false; toast("Couldn't save", (er && er.message) || ""); });
  });
  document.addEventListener("input", function (e) {
    if (e.target.matches && e.target.matches("[data-plus-c1]")) {   // try a crew colour (Dec 16)
      var cid = PLUSPREV ? PLUSPREV.crewId : (e.target.closest("[data-plus-crew]") || {}).dataset && e.target.closest("[data-plus-crew]").dataset.plusCrew;
      var cc = crewById[cid]; if (!cc) return;
      plusPick.color1 = e.target.value; plusPick.c1crew = cid;
      previewPlus(cid, PLUSPREV ? PLUSPREV.style : plusPick.style, plusPick.color2, PLUSPREV ? PLUSPREV.tid : null);
      $$("[data-plus-pick]").forEach(function (b) { b.style.setProperty("--c", plusPick.color1); });
      $$("[data-plus-c1]").forEach(function (x) { if (x !== e.target) x.value = plusPick.color1; });
      $$("[data-plus-c1-save]").forEach(function (b) { b.hidden = plusPick.color1 === cc.color; });
      return;
    }
    if (!e.target.matches || !e.target.matches("[data-plus-c2]")) return;
    plusPick.color2 = e.target.value;
    if (PLUSPREV) previewPlus(PLUSPREV.crewId, PLUSPREV.style, plusPick.color2, PLUSPREV.tid);
    $$("[data-plus-pick]").forEach(function (b) { b.style.setProperty("--c2", plusPick.color2); });
  });

  function openCrewPanel(id) {
    panelCrew = id; crewDirty = false;
    $("#acct-menu").hidden = true; map.closePopup();
    if (!$("#admin-panel").hidden) $("#admin-panel").hidden = true;  // keep adminDirty
    var c = crewById[id];
    $("#crew-panel-title").textContent = c ? c.name : (MY[id] && MY[id].name) || "Crew";
    $("#crew-panel").hidden = false;
    loadCrewPanel();
  }
  function closeCrewPanel() {
    $("#crew-panel").hidden = true; panelCrew = null; stopPlusPreview();   // Dec 16: closing the panel ends the look preview
    if (crewDirty) { toast("Refreshing the map…"); setTimeout(function () { location.reload(); }, 600); }
  }
  function loadCrewPanel() {
    var id = panelCrew; if (!id) return;
    $("#crew-panel-body").innerHTML = "<p class='muted'>Loading…</p>";
    BE.crewPanel({ crew_id: id }).then(function (r) {
      if (!r.ok) throw new Error(r.error);
      if (panelCrew === id) renderCrewPanel(id, r);
    }).catch(function (e) { $("#crew-panel-body").innerHTML = "<p class='muted'>Couldn't load: " + esc(e.message || "") + "</p>"; });
  }
  function renderCrewPanel(id, r) {
    var mine = MY[id] || {}, iOwn = mine.status === "active" && mine.role === "owner";
    var site = ROLE.admin, canMembers = runsCrew(id) || site;
    var hasOwner = r.members.some(function (m) { return m.role === "owner" && m.status === "active"; });
    var me = auth && auth.id;
    var av = function (m) { return m.avatar ? "<img src='" + esc(thumb(m.avatar)) + "' alt='' referrerpolicy='no-referrer'>" : "<b>" + esc(initials(m.name || "?")) + "</b>"; };
    var btn = function (act, uidv, label, cls) {
      return "<button class='btn sm " + (cls || "") + "' data-mact='" + act + "' data-uid='" + esc(uidv) + "'>" + label + "</button>";
    };
    var pending = r.members.filter(function (m) { return m.status === "pending"; });
    var active = r.members.filter(function (m) { return m.status === "active"; });
    var rank = { owner: 0, admin: 1, member: 2 };
    active.sort(function (a, b) { return rank[a.role] - rank[b.role]; });
    var h = "", c = crewById[id] || {}, link = safeUrl(c.link);
    var extras = EXTRA_TURFS.filter(function (x) { return x.crew_id === id; });
    h += "<div class='crew-head' style='--c:" + esc(c.color || "#ffd400") + "'>" + (c.logo ? "<img src='" + esc(thumb(c.logo)) + "' alt=''>" : "") +
      "<div><div class='muted small'>" + clubOf(c).icon + " " + esc(clubOf(c).label) + (c.founded ? " · Est. " + c.founded : "") + " · " + esc([c.area].concat(extras.map(function (x) { return x.area; })).filter(Boolean).join(" · ")) +
      (c.verified ? " · <span class='verified'>✔</span> Verified crew" : "") + (c.plus ? " ·" + plusBadge(c) + plusLook(c) : "") + "</div>" +
      socialRow(c.links && c.links.length ? c.links : [link], c.name) + "</div>" +
      (c.turf ? "<button class='btn sm' data-goto-crew='" + esc(id) + "'>Show on map</button>" : "") + "</div>";
    h += crewAboutHtml(c, false);   // update-83
    if (!canMembers && AUTH_ON) {
      var mm = MY[id];
      h += "<div class='crew-actions'>" + (!authValid() || !mm ? joinBtnHtml(id)
        : mm.status === "pending" ? "<span class='muted small'>Your request is waiting for the crew's admins.</span>"
        : "<span class='tag tag-live'>✓ You're a " + esc((ROLE_LABEL[mm.role] || "member").toLowerCase()) + "</span>") + "</div>";
    }
    if (chatOn() && memberOf(id)) h += "<div class='crew-actions'><button class='btn sm btn-accent' data-chat-open='" + esc(id) + "'>💬 Crew chat</button></div>";   // Dec 21
    if (canMembers && !hasOwner) h += "<p class='crew-note'>This crew has no leader yet. When its leader asks to join, tap <b>Accept as owner</b>.</p>";
    if (canMembers && c.turf) {
      h += "<h5>Turf locations <b>" + (1 + extras.length) + "</b></h5><p class='turf-size-note'>" + turfSizeText(active.length, false, c.fixedKm) + "</p><ul class='member-list'>" +
        "<li><span class='mname'>" + esc(c.area || "Main turf") + "<small>Main · " + crewTurfKm(c.id, active.length) + " km</small></span>" +
        "<button class='btn sm' data-turf-show='" + esc(c.turf.center.join(",")) + "'>Show</button></li>" +
        extras.map(function (x) {
          return "<li><span class='mname'>" + esc(x.area || "Extra turf") + "<small>" + crewTurfKm(c.id, active.length) + " km</small></span><span class='mbtns'>" +
            "<button class='btn sm' data-turf-show='" + esc(x.lat + "," + x.lng) + "'>Show</button>" +
            "<button class='btn sm' data-turf-edit='" + esc(x.id) + "'>Edit</button>" +
            "<button class='btn sm btn-danger' data-turf-del='" + esc(x.id) + "'>Remove</button></span></li>";
        }).join("") + "</ul>" +
        (extras.length < 9 ? "<div class='crew-actions'><button class='btn sm' data-turf-new='" + esc(id) + "'>+ Add turf location</button></div>" : "");
    }
    h += "<div class='crew-actions'>" +
      (canMembers ? "<button class='btn sm btn-accent' data-crew-newmeet='" + esc(id) + "'>+ Crew meet</button>" : "") +
      (canMembers ? "<button class='btn sm' data-edit='" + esc(id) + "' data-kind='crew'>Edit crew details</button>" : "") + "</div>";
    if (canMembers) {   // update-85
      var jm = c.join_mode || "open";
      h += "<div class='join-mode-box'><b>" + (jm === "closed" ? "🔒" : jm === "invite" ? "🔗" : "🚪") + " " + JOIN_MODES[jm] + "</b>" +
        (jm === "invite" ? "<p class='muted small'>Only your official members can ask to join, using your invite link or QR. Send it in your GC — you still accept or decline each request.</p>" +
          "<div class='crew-actions'><button class='btn sm btn-accent' data-invite-copy='" + esc(id) + "'>🔗 Copy invite link</button><button class='btn sm' data-invite-qr='" + esc(id) + "'>📱 Invite QR</button><button class='btn sm' data-invite-reset='" + esc(id) + "'>New link</button></div>"
        : "<p class='muted small'>" + (jm === "closed" ? "No one can ask to join right now." : "Anyone signed in can ask to join.") + " Change it in <b>Edit crew details</b>.</p>") + "</div>";
    }
    if (canMembers && FR_TRIAL) {   // update-86: Free Roam turf trial
      var frOn = !!TRIAL[id];
      h += "<div class='fr-trial'><b>🎮 Free Roam turf · free trial" + (frOn ? " · ON" : "") + "</b><p class='muted small'>A slow red / blue siren sweep around your turf. On days your crew hosts a meet, it turns into a blocky claimed zone. Free for every crew until Monday, Jan 4.</p>" +
        "<div class='crew-actions'><button class='btn sm" + (frOn ? "" : " btn-accent") + "' data-fr-trial='" + esc(id) + "' data-on='" + (frOn ? "0" : "1") + "'>" + (frOn ? "Turn it off" : "🎮 Try it on our turf") + "</button>" +
        (c.turf ? "<button class='btn sm' data-fr-meetprev='" + esc(id) + "'>👀 Preview meet day</button>" : "") + "</div></div>";
    }
    if ((canMembers || memberOf(id)) && crewById[id]) h += "<div class='plus-box' id='plus-box' data-plus-crew='" + esc(id) + "'><p class='muted small plus-loading'>Loading Crew Plus…</p></div>";
    if (canMembers) {
      h += "<h5>Join requests <b>" + pending.length + "</b></h5>";
      h += pending.length ? "<ul class='member-list'>" + pending.map(function (m) {
        var pullTxt = m.pastMeets ? "🚗 Pulled up to " + m.pulled + " of your meets" : "";
        return "<li class='req-li'><span class='mav'>" + av(m) + "</span><a href='#' class='mname' data-profile='" + esc(m.user_id) + "'>" + esc(m.name) + "<small>asked " + esc(m.since.slice(0, 10)) +
          (pullTxt ? " · <b class='req-pull" + (m.pulled ? " on" : "") + "'>" + pullTxt + "</b>" : "") + "</small></a>" +
          (m.note ? "<p class='req-note'>💬 " + esc(m.note) + "</p>" : "") + "<span class='mbtns'>" +
          (site && !hasOwner ? btn("make_owner", m.user_id, "Accept as owner", "btn-accent") + btn("accept", m.user_id, "Accept as member", "") : btn("accept", m.user_id, "Accept", "btn-accent") + btn("accept_aspirant", m.user_id, "Accept as aspirant", "")) +
          btn("decline", m.user_id, "Decline", "btn-danger") + "</span></li>";
      }).join("") + "</ul>" : "<p class='muted small'>No one waiting.</p>";
    }
    var peek = active.slice(0, 5).map(function (m) { return "<span class='mav'>" + av(m) + "</span>"; }).join("");
    h += "<details class='mem-grp'" + (active.length <= 4 ? " open" : "") + "><summary><span>Members <b>" + active.length + "</b></span>" +
      (active.length ? "<span class='mem-peek'>" + peek + (active.length > 5 ? "<span class='mem-more'>+" + (active.length - 5) + "</span>" : "") + "</span>" : "") +
      "<span class='chev'>›</span></summary><ul class='member-list'>" + active.map(function (m) {
      var b = "";
      if (canMembers && m.user_id !== me && m.role !== "owner") {
        if (m.role === "member") b += btn("promote", m.user_id, "Make admin", "");
        if (m.role === "admin" && (iOwn || site)) b += btn("demote", m.user_id, "Make member", "");
        if (m.role === "member" || iOwn || site) b += btn("remove", m.user_id, "Remove", "btn-danger");
      }
      if (site && m.role !== "owner") b += btn("make_owner", m.user_id, "Make owner", "");
      if (canMembers) b = "<button class='btn sm' data-mtitle='" + esc(m.user_id) + "' data-cur='" + esc(m.title || "") + "' data-name='" + esc(m.name) + "'>🏷 Title</button>" + b;   // update-84
      return "<li>" + (m.look ? mavHtml("", m.avatar, m.name, m.look) : "<span class='mav'>" + av(m) + "</span>") + "<a href='#' class='mname' data-profile='" + esc(m.user_id) + "'>" + pnameHtml(m.name, m.look) + (m.user_id === me ? " <small>(you)</small>" : "") + "</a>" +
        "<span class='tag " + (m.role === "member" ? "tag-sample" : "tag-type") + "'>" + esc(ROLE_LABEL[m.role]) + "</span>" + titleTag(m.title) + "<span class='mbtns'>" + b + "</span></li>";
    }).join("") + (active.length ? "" : "<li class='muted small'>No members yet.</li>") + "</ul></details>";
    // crew garage: everyone's cars
    var names = {}; active.forEach(function (m) { names[m.user_id] = m.name; });
    var cars = (r.cars || []).filter(function (x) { return names[x.owner] && (!Array.isArray(x.crew_ids) || x.crew_ids.indexOf(id) > -1); });
    if (cars.length) {
      // Only the first few rides load their photos; the rest wait for "Show all" (saves a lot of free-plan data on big crews).
      var GARAGE_FIRST = 6;
      h += "<h5>Crew garage <b>" + cars.length + "</b></h5><div class='garage crew-garage'>" + cars.map(function (x, i) {
        var later = i >= GARAGE_FIRST;
        return "<div class='car-card'" + (later ? " data-garage-more hidden" : "") + ">" +
          (x.photo_url ? "<img " + (later ? "data-src" : "src") + "='" + esc(thumb(x.photo_url)) + "' alt='' loading='lazy'>" : "<div class='car-ph'>" + (x.vehicle === "motorcycle" ? "🏍️" : "🚗") + "</div>") +
          "<div class='car-meta'><b>" + esc(nickOf(x) || carName(x)) + "</b>" + (nickOf(x) ? "<small>" + esc(carName(x)) + "</small>" : "") +
          "<a href='#' class='car-owner' data-profile='" + esc(x.owner) + "'>" + esc(names[x.owner]) + "</a>" + respectBtn(x.id, !!(auth && auth.id === x.owner)) + "</div></div>";
      }).join("") + "</div>" +
      (cars.length > GARAGE_FIRST ? "<button type='button' class='btn sm garage-all' data-garage-all>Show all " + cars.length + " rides</button>" : "");
    }
    if (!canMembers) {
      var up = r.meets.filter(function (m) { var d = parseDate(m.start); return m.status === "live" && d && d.getTime() > Date.now() - 12 * 36e5; });
      if (up.length) h += "<h5>Upcoming meets</h5><ul class='member-list'>" + up.reverse().map(function (m) {
        var d = parseDate(m.start);
        return "<li><a href='#' class='mname' data-goto-meet='" + esc(m.id) + "'>" + esc(m.title) + "<small>" + esc(d ? fmtFull.format(d) : "") + "</small></a>" +
          (m.visibility === "crew" ? "<span class='tag tag-type'>Crew only</span>" : "") + (GOING[m.id] ? "<span class='going-n small'>👥 " + GOING[m.id] + "</span>" : "") + "</li>";
      }).join("") + "</ul>";
    }
    if (canMembers) {
      h += "<h5>Crew meets</h5>";
      // Dec 15: grouped so the list doesn't pile up — upcoming/pending on top, past + archived folded away (nothing gets archived)
      var cmRow = function (m) {
        var d = parseDate(m.start), st = { pending: "Pending", live: "Live", archived: "Archived", flagged: "Reported" }[m.status] || m.status;
        var de = parseDate(m.end) || (d && new Date(d.getTime() + 4 * 36e5)), now = Date.now(), cls = "tag-sample";
        var ended = m.status === "live" && de && de.getTime() < now;
        if (m.status === "live") { if (ended) st = "Ended"; else if (d && d.getTime() <= now) { st = "Live now"; cls = "tag-live"; } else { st = "Upcoming"; cls = "tag-up"; } }
        var b = "";
        if (m.status === "pending") b += "<button class='btn sm btn-accent' data-cmeet='admin_approve' data-id='" + esc(m.id) + "'>Approve</button>";
        if (m.status !== "flagged") b += "<button class='btn sm' data-edit='" + esc(m.id) + "' data-kind='meet'>Edit</button>";
        if ((m.status === "live" && !ended) || m.status === "pending") b += "<button class='btn sm' data-cmeet='admin_archive' data-id='" + esc(m.id) + "'>Archive</button>";   // ended meets stay: they count for attendance + rankings
        b += "<button class='btn sm btn-danger' data-cmeet='admin_delete' data-id='" + esc(m.id) + "'>Delete</button>";
        return { ended: ended, html: "<li><span class='mname'>" + esc(m.title) + "<small>" + esc(d ? fmtFull.format(d) : "") + (m.by ? " · by " + (m.by_media ? "📷 " : "") + esc(m.by) : "") + "</small></span>" +
          "<span class='tag " + cls + "'>" + st + "</span>" +
          (m.visibility === "crew" ? "<span class='tag tag-type'>Crew only</span>" : "") + "<span class='mbtns'>" + b + "</span></li>" };
      };
      var cmNow = [], cmPast = [], cmOff = [];
      r.meets.forEach(function (m) {
        var x = cmRow(m);
        if (m.status === "archived" || m.status === "flagged") cmOff.push(x.html);
        else if (x.ended) cmPast.push(x.html); else cmNow.unshift(x.html);   // upcoming: soonest first
      });
      var PAST_SHOW = 5;
      h += (cmNow.length ? "<ul class='member-list'>" + cmNow.join("") + "</ul>" : (r.meets.length ? "<p class='muted small'>No upcoming meets. Tap <b>+ Crew meet</b> to post one.</p>" : "<p class='muted small'>No meets yet.</p>")) +
        (cmPast.length ? "<details class='cm-fold'><summary>Past meets <b>" + cmPast.length + "</b><span class='chev'>›</span></summary><ul class='member-list'>" +
          cmPast.map(function (x, k) { return k >= PAST_SHOW ? x.replace("<li>", "<li class='cm-more' hidden>") : x; }).join("") + "</ul>" +
          (cmPast.length > PAST_SHOW ? "<button type='button' class='btn sm cm-all' data-cm-all>Show all " + cmPast.length + "</button>" : "") + "</details>" : "") +
        (cmOff.length ? "<details class='cm-fold'><summary>Archived <b>" + cmOff.length + "</b><span class='chev'>›</span></summary><ul class='member-list'>" + cmOff.join("") + "</ul></details>" : "");
    }

    $("#crew-panel-body").innerHTML = h;
    (function addCotm() {   // update-56: Crew of the Month badge
      var put = function () { var bd = crewOfMonthBadge(id), hd = $("#crew-panel-body .crew-head > div"); if (bd && hd && !hd.querySelector(".tag-cotm")) hd.insertAdjacentHTML("afterbegin", bd + "<br>"); };
      if (RANKS) put(); else loadRanks(put);
    })();
    fillRespects($("#crew-panel-body"));
    if ($("#plus-box")) renderPlusBox(id);
  }
  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-mact]"), cm = e.target.closest("[data-cmeet]"), nm = e.target.closest("[data-crew-newmeet]");
    if (!b && !cm && !nm) return;
    e.preventDefault(); e.stopPropagation();
    if (nm) {
      var cid = nm.dataset.crewNewmeet;
      $("#crew-panel").hidden = true; crewDirty = false; panelCrew = null;
      openModal(); showKind("meet");
      form.elements.host.value = cid;
      form.elements.visibility.value = memberOf(cid) ? "crew" : "public";
      updateVisibilityField();
      return;
    }
    var el = b || cm, danger = /remove|decline|admin_delete/.test(b ? b.dataset.mact : cm.dataset.cmeet);
    if (danger && !el.classList.contains("confirm")) {
      el.classList.add("confirm"); el.dataset.txt = el.textContent; el.textContent = "Tap again";
      setTimeout(function () { if (el.isConnected) { el.classList.remove("confirm"); el.textContent = el.dataset.txt; } }, 4000);
      return;
    }
    el.disabled = true;
    var req = b ? { action: "member", act: b.dataset.mact, crew_id: panelCrew, user_id: b.dataset.uid, title: b.dataset.title }
                : { action: cm.dataset.cmeet, kind: "meet", id: cm.dataset.id };
    api(req).then(function (r) {
      if (!r.ok) throw new Error(r.error || "Not allowed");
      crewDirty = crewDirty || !!cm || (b && b.dataset.uid === (auth && auth.id));
      var done = { accept_aspirant: "Accepted as aspirant", title: b && b.dataset.title ? "Title set: " + b.dataset.title : "Title removed", accept: "Accepted", decline: "Declined", remove: "Removed", promote: "Now a crew admin", demote: "Now a member",
                   make_owner: "Now the owner", admin_approve: "Approved", admin_archive: "Archived", admin_delete: "Deleted" }[b ? b.dataset.mact : cm.dataset.cmeet];
      toast(done || "Done");
      loadMyCrews(); loadCrewPanel();
      if (ROLE.admin && !$("#admin-panel").hidden) loadAdmin();
    }).catch(function (err) { el.disabled = false; el.classList.remove("confirm"); if (el.dataset.txt) el.textContent = el.dataset.txt; toast("Couldn't do that", err.message); });
  });
  $("#crew-panel").addEventListener("click", function (e) {
    if (e.target.closest("[data-profile]") && panelCrew) NAV_PENDING = { kind: "crew", id: panelCrew, label: $("#crew-panel-title").textContent || "crew" };   // "‹ Back to <crew>" on the profile
    if (e.target.closest("[data-goto-meet],[data-goto-crew],[data-profile]")) { $("#crew-panel").hidden = true; panelCrew = null; stopPlusPreview(); }
  }, true);
  $$("[data-crew-close]").forEach(function (b) { b.onclick = closeCrewPanel; });
  if (AUTH_ON) {
    $("#crew-panel").addEventListener("click", function (e) { if (e.target.id === "crew-panel") closeCrewPanel(); });
    BE.ready.then(loadMyCrews);   // after the saved sign-in is restored (not just when Google's script loads)
  }

  // "Who can see it" on the meet form. Crew-only needs a host crew you're a member of:
  // picking "Crew members only" fills in your crew as host (your first one if you have several).
  function myMemberCrews() { return Object.keys(MY).filter(memberOf); }
  function updateVisibilityField(changed) {
    var sel = form && form.elements.visibility; if (!sel) return;
    var hostSel = form.elements.host, opt = sel.querySelector("option[value=crew]");
    var mine = myMemberCrews();
    opt.disabled = !mine.length;
    opt.textContent = mine.length ? "Crew members only" : "Crew members only (join a crew first)";
    if (sel.value === "crew" && !memberOf(hostSel.value)) {
      if (changed === "visibility" && mine.length) hostSel.value = mine[0];   // chose crew-only: host = your crew
      else sel.value = "public";                                              // changed host to a crew you're not in
    }
    var host = hostSel.value, hostName = (crewById[host] || MY[host] || {}).name || "this crew";
    $("#vis-hint").textContent = sel.value === "crew"
      ? "Only members of " + hostName + " will see it." + (mine.length > 1 ? " Change the host crew above to pick another of your crews." : "")
      : (!mine.length ? "Join a crew to post meets only its members can see." : "");
  }

  /* ---------------- profiles, My Garage, "Pulling up", badges ---------------- */
  var MYRSVP = {};      // meet id -> car id ("" = no car) for meets you're pulling up to
  var MYCARS = null;    // your cars (loaded with your profile / when choosing a car)
  var FOUNDING_BEFORE = new Date("2027-03-01T00:00:00+08:00");
  var KIND_LABEL = { daily: "Daily", project: "Project", track: "Track build", show: "Show build", other: "Other" };
  function carName(c) { return [c.year, c.make, c.model].filter(Boolean).join(" "); }
  function nickOf(c) { return window.SA_nick ? SA_nick(c.nickname) : (c.nickname || ""); }
  var MYBASICS = null;   // { name, avatar } from your profile
  function applyBasics() {
    if (!auth || !MYBASICS) return;
    if (MYBASICS.name) auth.name = MYBASICS.name;
    if (MYBASICS.avatar && !/(fbcdn\.net|fbsbx\.com|facebook\.com)/i.test(MYBASICS.avatar)) auth.picture = MYBASICS.avatar;   // Facebook photo links expire
    renderAccount();
    if (MEDIA_ON) Object.keys(ALBUMS).forEach(refreshAlbums);   // "Add your album link" depends on the Media tag
  }
  function loadMyBasics() {
    if (!AUTH_ON || !authValid()) { MYBASICS = null; return Promise.resolve(); }
    return api({ action: "my_basics" }).then(function (r) { if (r && r.ok) { MYBASICS = r; applyBasics(); setTimeout(carPhotoNudge, 6000); setTimeout(albumNudge, 9000); } }).catch(function () {});
  }
  // Dec 23: reminder to add a photo to a ride that has none (photo uploads were broken Dec 22-23).
  // At most once a day, each ride at most 3 times, "Later" waits 3 days. One tiny read per visit (signed in only).
  var carNudged = false;
  function carPhotoNudge() {
    if (carNudged || !BE || !BE.carsNoPhoto || !authValid()) return;
    carNudged = true;
    var day = new Date().toISOString().slice(0, 10), seen = store.get("carNudge", {});
    if (seen.day === day || (seen.until && Date.now() < seen.until)) return;
    BE.carsNoPhoto().then(function (r) {
      var car = r && r.ok ? (r.items || []).filter(function (c) { return ((seen.n || {})[c.id] || 0) < 3; })[0] : null;
      if (!car || $("#car-nudge")) return;
      seen.n = seen.n || {}; seen.n[car.id] = (seen.n[car.id] || 0) + 1; seen.day = day; store.set("carNudge", seen);
      var name = nickOf(car) || [car.year, car.make, car.model].filter(Boolean).join(" ") || "your ride";
      var el = document.createElement("div"); el.id = "car-nudge"; el.className = "toast car-nudge";
      el.innerHTML = "<b>📸 Add a photo of " + esc(name) + "?</b><span class='muted'>Rides with photos get way more 🔥 respect. Sorry if uploading didn't work earlier, it's fixed now.</span>" +
        "<div class='cn-btns'><button type='button' class='btn sm btn-accent' data-cn-add>📷 Add photo</button><button type='button' class='btn sm' data-cn-later>Later</button></div>";
      $("#toasts").appendChild(el);
      el.querySelector("[data-cn-add]").onclick = function () { el.remove(); openCarForm(car); $("#car-photo").click(); };
      el.querySelector("[data-cn-later]").onclick = function () { el.remove(); seen.until = Date.now() + 3 * 864e5; store.set("carNudge", seen); };
      setTimeout(function () { if (el.isConnected) el.remove(); }, 20000);
    }).catch(function () {});
  }
  function loadMyRsvps() {
    if (!AUTH_ON || !authValid()) { MYRSVP = {}; return Promise.resolve(); }
    return api({ action: "my_rsvps" }).then(function (r) { if (r && r.ok) { MYRSVP = r.items; renderMeets(); } }).catch(function () {});
  }
  function loadMyCars() {
    if (MYCARS || !authValid()) return Promise.resolve(MYCARS || []);
    return BE.profile({}).then(function (r) { MYCARS = r && r.ok ? r.cars : []; return MYCARS; });
  }
  function meetOver(e) { return e.endD && e.endD.getTime() < Date.now(); }
  function rsvpBlock(e) {
    if (e._src !== "sheet" || !BE) return "";
    var n = GOING[e.id] || 0, mine = MYRSVP[e.id] !== undefined, over = meetOver(e), id = esc(e.id);
    var h = "<div class='rsvp' data-rsvp-box='" + id + "'><div class='rsvp-top'>" +
      "<span class='rsvp-n'>👥 <b>" + n + "</b> " + (over ? "pulled up" : "pulling up") + "</span>" +
      (n ? "<a href='#' data-going='" + id + "'>See who</a>" : "") + "</div>";
    if (GOINGLIST[e.id] && GOINGLIST[e.id].length !== Math.min(n, 100)) delete GOINGLIST[e.id];   // someone joined / left since
    if (n) {   // which crews are rolling in (filled in once the list loads)
      h += "<div class='rsvp-crews' data-crews-for='" + id + "'>" + (GOINGLIST[e.id] ? crewsSummary(e.id) : "") + "</div>";
      if (!GOINGLIST[e.id]) setTimeout(function () { fillCrews(e.id); }, 0);
    }
    if (!over) h += mine
      ? "<button class='btn sm btn-accent rsvp-btn' data-unrsvp='" + id + "'>✓ You're pulling up</button>"
      : "<button class='btn sm rsvp-btn' data-rsvp='" + id + "'>I'm pulling up</button>";
    if (mine && convoyOpen(e)) h += "<button class='btn sm convoy-btn' data-convoy='" + id + "'>📡 Live convoy</button>";   // Dec 31
    return h + "<div class='rsvp-extra'></div></div>";
  }

  /* ---------------- 📡 Live convoy (Dec 31, update-98) ----------------
     People pulling up to a meet can share their live position from 2 h before the start until 2 h after the end.
     Only others pulling up to the same meet see it. Positions are polled every 10 s (no realtime needed); sharing sends
     at most one update every 5 s (and only after moving ~20 m or every 20 s). The app must stay open on screen. */
  /* ---------------- Potpot (car horn icon) (first called "Out now") (Jan 1, 2027 · update-99) ----------------
     Jan 2 (update-102): works like Instagram's map. Who sees you: Friends (mutuals + crew mates) / Public (everyone signed in) /
     Private (people you pick). Stays on until you stop it, or 24 h after you last opened the app. Position updates while the
     app is open (after ~50 m, at most every 30 s, and at least every 5 min); if the app is closed your dot hides after 2 h.
     Optional 60-character bubble. Exact spot or rough area (~500 m, rounded on the server). Blocks respected. Polled every 30 s. */
  var HORN = "<span class='horn-ic'><svg viewBox='0 0 24 24' aria-hidden='true'><path d='M10 3a8 8 0 1 0 0 16 8 8 0 0 0 0-16Zm0 2a6 6 0 0 1 5.9 5H13a3 3 0 0 0-6 0H4.1A6 6 0 0 1 10 5Zm0 4a1.6 1.6 0 1 1 0 3.2A1.6 1.6 0 0 1 10 9Zm-5.9 3H7a3 3 0 0 0 2 2.8v2.1A6 6 0 0 1 4.1 12Zm6.9 4.9v-2.1a3 3 0 0 0 2-2.8h2.9a6 6 0 0 1-4.9 4.9Z'/><path d='M19.2 6.3l1.2-1.6A9.5 9.5 0 0 1 23 11a9.5 9.5 0 0 1-2.6 6.3l-1.2-1.6A7.5 7.5 0 0 0 21 11a7.5 7.5 0 0 0-1.8-4.7Z' opacity='.9'/></svg></span>";   // car horn = steering wheel + sound waves (there's no car-horn emoji)
  var OUT = { mine: null, list: [], me: null, watch: null, last: null, lastSent: 0, timer: null, layer: null, people: null, pick: null };
  var OUT_AUD = { friends: { ic: "👥", t: "Friends", d: "Mutuals (you follow each other) + your crew mates" },
                  public: { ic: "🌏", t: "Public", d: "Everyone signed in to Street Archive" },
                  private: { ic: "⭐", t: "Private", d: "Only people you pick" } };
  function outLayer() { if (!OUT.layer) OUT.layer = L.layerGroup().addTo(map); return OUT.layer; }
  function outState(p) { return p.state === "moving" ? "🚗 On the move" : p.state === "parked" ? "🅿️ Parked" : ""; }   // Jan 2 (update-104): no speed on purpose
  function outAgo(s) { s = +s || 0; return s < 90 ? "just now" : s < 3600 ? Math.round(s / 60) + " min ago" : Math.round(s / 3600) + " h ago"; }
  function outPoll() {
    if (!BE || !authValid() || document.hidden) return;
    api({ action: "out_list" }).then(function (r) {
      if (!r || r.ok === false) return;
      OUT.list = r.list || []; OUT.me = r.me;
      var mine = OUT.list.filter(function (x) { return x.id === OUT.me; })[0] || null;
      if (OUT.mine && !mine) outWatch(false);   // stopped (here or on another device), or 24 h passed
      OUT.mine = mine; outBtn(); drawOut(); outFeedSync();
      if (mine && OUT.watch == null) outResume();   // Jan 2: app opened again while sharing → keep the spot fresh
    }).catch(function () {});
  }
  function outResume() {   // start following the phone again, but only if location is already allowed (never pops a permission ask by itself)
    if (!navigator.geolocation || OUT.resuming) return;
    OUT.resuming = true;
    var go = function () { OUT.resuming = false; if (OUT.mine && OUT.watch == null) outWatch(true); };
    try {
      if (navigator.permissions && navigator.permissions.query) navigator.permissions.query({ name: "geolocation" }).then(function (p) { if (p.state === "granted") go(); else OUT.resuming = false; }, function () { OUT.resuming = false; });
      else OUT.resuming = false;
    } catch (e) { OUT.resuming = false; }
  }
  function outBtn() {
    var b = $("#btn-out"); if (!b || !OUT) return;
    b.hidden = !(BE && authValid());
    b.classList.toggle("active", !!OUT.mine); b.setAttribute("aria-pressed", OUT.mine ? "true" : "false");
    b.title = OUT.mine ? "You're sharing your location · " + (OUT_AUD[OUT.mine.aud] || OUT_AUD.friends).t + " (tap to change or stop)" : "Potpot: share your location on the map";
  }
  function outDotHtml(p, me) {
    return "<div class='cv-dot on-dot" + (me ? " me" : "") + (p.exact ? "" : " rough") + "'>" +
      (p.av ? "<img src='" + esc(thumb(p.av)) + "' alt=''>" : "<b>" + esc(initials(p.name || "?")) + "</b>") + "</div>" +
      (p.msg ? "<span class='on-bubble'>" + esc(p.msg) + "</span>" : "") +
      "<span class='cv-name'>" + (p.state ? "<i class='on-st on-" + p.state + "'>" + (p.state === "moving" ? "🚗" : "🅿️") + "</i>" : "") + esc(me ? "You" : (p.name || "Someone")) + (p.exact ? "" : " · nearby") + "</span>";
  }
  function drawOut() {
    var g = outLayer(), openId = null;
    g.eachLayer(function (m) { if (m.isPopupOpen && m.isPopupOpen()) openId = m._pid; });   // Jan 2: the 30 s refresh used to close an open popup
    g.clearLayers();
    OUT.list.forEach(function (p) {
      var me = p.id === OUT.me;
      var m = L.marker([p.lat, p.lng], { keyboard: false, zIndexOffset: 850, icon: L.divIcon({ className: "cv-wrap on-wrap", iconSize: [40, 40], iconAnchor: [20, 20], html: outDotHtml(p, me) }) });
      m.bindPopup(function () {
        return "<div class='pop on-pop'><h3>" + HORN + " " + esc(me ? "You're sharing your location" : (p.name || "Someone") + " is sharing their location") + "</h3>" +
          (p.msg ? "<p class='on-msg'>“" + esc(p.msg) + "”</p>" : "") +
          "<p class='muted small'>" + (outState(p) ? "<b class='on-st-t'>" + outState(p) + "</b> · " : "") + (p.exact ? "Exact spot" : "Rough area (within about 500 m)") + " · updated " + outAgo(p.age) +
          (me ? " · " + (OUT_AUD[p.aud] || OUT_AUD.friends).ic + " " + (OUT_AUD[p.aud] || OUT_AUD.friends).t : "") + "</p>" +
          "<div class='actions'>" + (me ? "<button class='btn sm' data-out-open>Change or stop</button>" :
            (dmOn() ? "<button class='btn sm btn-accent' data-dm-user='" + esc(p.id) + "'>💬 Message</button>" : "") +
            "<a href='#' class='btn sm' data-profile='" + esc(p.id) + "'>View profile</a>" + (p.msg ? "<button class='btn sm' data-out-report='" + esc(p.id) + "'>🚩 Report bubble</button>" : "")) +
          "</div></div>";
      }, { maxWidth: 280 });
      m._pid = p.id;
      m.addTo(g);
      if (openId && openId === p.id) m.openPopup();
    });
  }
  function outFeedHtml() {   // Jan 1: 📰 Potpot posts in the Feed (only people who ticked "Also post it in the Feed")
    var L2 = (OUT.list || []).filter(function (p) { return p.feed; });
    if (!L2.length) return "";
    return "<div class='feed-h'>" + HORN + " On the road now</div><ul class='feed-list on-feed'>" + L2.map(function (p) {
      var me = p.id === OUT.me;
      return "<li class='feed-item feed-person'><a href='#' data-profile='" + esc(p.id) + "'>" + mavHtml("", p.av || "", p.name || "?") + "</a>" +
        "<div class='feed-txt'><span class='feed-line'>" + (me ? "<b>You</b> <span class='feed-act'>are on the road</span>" :
          "<a href='#' data-profile='" + esc(p.id) + "'><b>" + esc(p.name || "Someone") + "</b></a> <span class='feed-act'>is on the road</span>") + "</span>" +
        (p.msg ? "<span class='on-msg'>“" + esc(p.msg) + "”</span>" : "") +
        "<small class='feed-foot'>" + (outState(p) ? outState(p) + " · " : "") + (p.exact ? "📍 Exact spot" : "〰️ Rough area") + " · " + outAgo(p.age) +
        "<a href='#' data-out-see='" + esc(p.id) + "'>📍 See on map</a>" + (me || !dmOn() ? "" : "<a href='#' data-dm-user='" + esc(p.id) + "'>💬 Message</a>") +
        (me || !p.msg ? "" : "<a href='#' data-out-report='" + esc(p.id) + "'>🚩 Report</a>") + "</small></div></li>";
    }).join("") + "</ul>";
  }
  function outFeedSync() { var b = $("#on-feed-box"); if (b) b.innerHTML = outFeedHtml(); }
  function outSee(id) {
    var p = (OUT.list || []).filter(function (x) { return x.id === id; })[0]; if (!p) { toast("Not sharing anymore", ""); return; }
    closePanelOnMobile(); map.closePopup();
    map.flyTo([p.lat, p.lng], Math.max(map.getZoom(), 15), { duration: 0.8 });
    map.once("moveend", function () { outLayer().eachLayer(function (m) { var q = m.getLatLng(); if (Math.abs(q.lat - p.lat) < 1e-7 && Math.abs(q.lng - p.lng) < 1e-7) m.openPopup(); }); });
  }
  function outAud() { var c = $("input[name=out-aud]:checked"); return c ? c.value : "friends"; }
  function outWarn() {   // the warning under Exact / Rough changes with who can see you
    var w = $("#out-warn"); if (!w) return;
    var ex = ($("input[name=out-ex]:checked") || {}).value !== "0", aud = outAud();
    w.textContent = ex && aud === "public" ? "⚠️ Public + Exact shows exactly where you are to EVERYONE signed in. Never use it at home — pick Rough area or Friends there."
      : ex ? "⚠️ Exact spot shows exactly where you are. Don't use it at home — pick Rough area there." : "〰️ Rough area shows a spot within about 500 m of you.";
    w.classList.toggle("hot", ex && aud === "public");
    var pk = $("#out-pick-row"); if (pk) pk.hidden = aud !== "private";
  }
  function outPickTxt() { var n = OUT.pick ? OUT.pick.length : (OUT.people || []).filter(function (x) { return x.on; }).length; return n ? "⭐ " + n + " " + (n === 1 ? "person" : "people") + " picked · Change" : "⭐ Pick people"; }
  function outSheet() {
    var s = $("#out-sheet"); if (!s) { s = document.createElement("div"); s.id = "out-sheet"; s.className = "out-sheet"; document.body.appendChild(s); }
    var on = OUT.mine, ex = on ? on.exact : store.get("outExact", 1) !== 0, aud = on ? (on.aud || "friends") : store.get("outAud", "friends");
    var feed = on ? on.feed : store.get("outFeed", 0) === 1;
    s.innerHTML = "<div class='os-card'><div class='os-h'><b>" + HORN + " Potpot</b><button type='button' class='btn sm' data-out-x aria-label='Close'>✕</button></div>" +
      (on ? "<p class='small'>You're sharing your location · <b>" + OUT_AUD[aud].ic + " " + OUT_AUD[aud].t + "</b></p>" :
            "<p class='small muted'>Share where you are on the map. It stays on until you stop it, or 24 hours after you last open the app. If you close the app, your dot hides after 2 hours.</p>") +
      "<div class='os-l'>Who can see you</div><div class='os-aud'>" + ["friends", "public", "private"].map(function (k) {
        return "<label class='os-aud-o'><input type='radio' name='out-aud' value='" + k + "'" + (aud === k ? " checked" : "") + "><span><b>" + OUT_AUD[k].ic + " " + OUT_AUD[k].t + "</b><small>" + OUT_AUD[k].d + "</small></span></label>";
      }).join("") + "</div>" +
      "<div id='out-pick-row' class='os-pick'" + (aud === "private" ? "" : " hidden") + "><button type='button' class='btn sm' data-out-pick>" + outPickTxt() + "</button></div>" +
      "<label class='os-l'>Bubble (optional)<input id='out-msg' maxlength='60' placeholder=\"e.g. bored, carmeet anyone? 🚗\" value='" + esc(on ? on.msg : store.get("outMsg", "")) + "'></label>" +
      "<div class='os-ex'><label><input type='radio' name='out-ex' value='1'" + (ex ? " checked" : "") + "> 📍 Exact spot</label>" +
      "<label><input type='radio' name='out-ex' value='0'" + (ex ? "" : " checked") + "> 〰️ Rough area (~500 m)</label></div>" +
      "<p class='os-warn small' id='out-warn'></p>" +
      "<label class='os-feed small'><input type='checkbox' id='out-feed'" + (feed ? " checked" : "") + "> 📰 Also post it in the Feed <span class='muted'>(same people only)</span></label>" +
      "<div class='crew-actions'><button type='button' class='btn sm btn-accent' data-out-go>" + (on ? "Update" : HORN + " Potpot!") + "</button>" +
      (on ? "<button type='button' class='btn sm' data-out-stop>⏹ Stop sharing</button>" : "") + "</div></div>";
    s.hidden = false; outWarn();
    if (!OUT.people) api({ action: "out_people" }).then(function (r) { if (r && r.ok) { OUT.people = r.items; var b = $("[data-out-pick]"); if (b) b.textContent = outPickTxt(); } }).catch(function () {});
  }
  function outPicker() {   // ⭐ Private: tick the people who can see you (people you follow, your followers, your crew mates)
    var o = $("#out-pick"); if (!o) { o = document.createElement("div"); o.id = "out-pick"; o.className = "modal"; document.body.appendChild(o); }
    var list = OUT.people || [], chosen = {};
    (OUT.pick || list.filter(function (x) { return x.on; }).map(function (x) { return x.id; })).forEach(function (id) { chosen[id] = 1; });
    var row = function (p) { return "<label class='op-row' data-name='" + esc(String(p.name || "").toLowerCase()) + "'><input type='checkbox' value='" + esc(p.id) + "'" + (chosen[p.id] ? " checked" : "") + ">" + mavHtml("sm", p.av || "", p.name || "?") + "<span>" + esc(p.name || "Member") + "</span></label>"; };
    o.innerHTML = "<div class='modal-card op-card'><button class='modal-x' data-op-x aria-label='Close'>×</button><h2>⭐ Who can see you</h2>" +
      "<p class='muted small'>People you follow, your followers and your crew mates. Only the people you tick see your dot.</p>" +
      "<input type='search' class='op-q' placeholder='🔍 Search' autocomplete='off'>" +
      "<div class='op-list'>" + (list.length ? list.map(row).join("") : "<p class='muted small'>Follow people or join a crew first — they'll show up here.</p>") + "</div>" +
      "<div class='crew-actions'><button type='button' class='btn sm btn-accent' data-op-done>Done</button></div></div>";
    o.hidden = false;
    o.querySelector(".op-q").addEventListener("input", function () { var q = this.value.trim().toLowerCase(); $$("#out-pick .op-row").forEach(function (r) { r.hidden = q && r.dataset.name.indexOf(q) < 0; }); });
  }
  document.addEventListener("click", function (e) {
    var o = e.target.closest("#out-pick"); if (!o) return;
    if (e.target === o || e.target.closest("[data-op-x]")) { o.hidden = true; return; }
    if (e.target.closest("[data-op-done]")) {
      OUT.pick = $$("#out-pick .op-list input:checked").map(function (i) { return i.value; });
      o.hidden = true; var b = $("[data-out-pick]"); if (b) b.textContent = outPickTxt();
    }
  });
  document.addEventListener("change", function (e) { if (e.target.closest && e.target.closest("#out-sheet") && (e.target.name === "out-aud" || e.target.name === "out-ex")) outWarn(); });
  function outWatch(on) {
    if (on) {
      if (OUT.watch == null && navigator.geolocation) OUT.watch = navigator.geolocation.watchPosition(function (p) {
        var ll = [p.coords.latitude, p.coords.longitude], now = Date.now(); myPos = ll;
        if (!OUT.mine) return;
        // Jan 2: send after moving ~50 m (at most every 30 s), and at least every 5 min while the app is open, so the dot stays fresh
        var moved = !OUT.last || km(OUT.last, ll) >= 0.05;
        if (OUT.last && (now - OUT.lastSent < 30000 || (!moved && now - OUT.lastSent < 300000))) return;
        OUT.last = ll; OUT.lastSent = now;
        api({ action: "out_ping", lat: ll[0], lng: ll[1] }).then(function (r) { if (r && r.active === false) { OUT.mine = null; outWatch(false); outBtn(); } }).catch(function () {});
      }, function () {}, { enableHighAccuracy: true, maximumAge: 20000, timeout: 20000 });
    } else {
      if (OUT.watch != null && navigator.geolocation) navigator.geolocation.clearWatch(OUT.watch);
      OUT.watch = null; OUT.last = null;
    }
  }
  function outGo() {
    var msg = ($("#out-msg") && $("#out-msg").value || "").trim().slice(0, 60);
    var ex = ($("input[name=out-ex]:checked") || {}).value !== "0", aud = outAud();
    var fd = !!($("#out-feed") && $("#out-feed").checked);
    var viewers = OUT.pick ? OUT.pick.slice() : null;
    if (aud === "private" && !(viewers ? viewers.length : (OUT.people || []).some(function (x) { return x.on; }))) { toast("Pick people first", "Tap ⭐ Pick people to choose who can see you."); return; }
    store.set("outMsg", msg); store.set("outExact", ex ? 1 : 0); store.set("outFeed", fd ? 1 : 0); store.set("outAud", aud);
    if (!navigator.geolocation) { toast("Location isn't available", "This browser can't share your location."); return; }
    var go = $("[data-out-go]"), was = go ? go.innerHTML : ""; if (go) { go.disabled = true; go.textContent = "Finding you…"; }
    navigator.geolocation.getCurrentPosition(function (p) {
      var ll = [p.coords.latitude, p.coords.longitude]; myPos = ll;
      api({ action: "out_set", lat: ll[0], lng: ll[1], exact: ex, msg: msg, feed: fd, audience: aud, viewers: viewers }).then(function () {
        OUT.last = ll; OUT.lastSent = Date.now();
        if (viewers) { OUT.people = null; OUT.pick = null; }
        var s = $("#out-sheet"); if (s) s.hidden = true;
        toast("Potpot! 🚗💨", (ex ? "Your spot" : "Your rough area") + " shows to " + (aud === "public" ? "everyone signed in" : aud === "private" ? "the people you picked" : "your mutuals and crew mates") + (fd ? ", on the map and in the Feed." : ".") + " Stop it any time from the horn button.", 6000);
        outPoll(); outWatch(true);
        map.flyTo(ll, Math.max(map.getZoom(), 14));
      }).catch(function (er) { toast("Couldn't start Potpot", (er && er.message) || ""); if (go) { go.disabled = false; go.innerHTML = was; } });
    }, function () { toast("Couldn't get your location", "Allow location for this site, then try again."); if (go) { go.disabled = false; go.innerHTML = was; } },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 15000 });
  }
  document.addEventListener("click", function (ev) {
    var t = ev.target.closest("#btn-out,[data-out-open],[data-out-x],[data-out-go],[data-out-stop],[data-out-report],[data-out-see],[data-out-pick]"); if (!t) return;
    ev.preventDefault();
    if (t.dataset.outSee) { outSee(t.dataset.outSee); return; }
    if (t.hasAttribute("data-out-pick")) { if (OUT.people) outPicker(); else api({ action: "out_people" }).then(function (r) { OUT.people = (r && r.items) || []; outPicker(); }).catch(function () { toast("Couldn't load your people", ""); }); return; }
    if (t.id === "btn-out" || t.hasAttribute("data-out-open")) {
      if (!authValid()) { toast("Sign in first", "Tap the account button at the top right."); return; }
      map.closePopup(); outSheet(); return;
    }
    if (t.hasAttribute("data-out-x")) { $("#out-sheet").hidden = true; return; }
    if (t.hasAttribute("data-out-go")) { outGo(); return; }
    if (t.hasAttribute("data-out-stop")) {
      api({ action: "out_stop" }).then(function () { OUT.mine = null; outWatch(false); $("#out-sheet").hidden = true; outPoll(); outBtn(); toast("Stopped", "You're off the map."); }).catch(function () {});
      return;
    }
    if (t.dataset.outReport) {
      t.disabled = true;
      api({ action: "out_report", user_id: t.dataset.outReport }).then(function () { t.textContent = "Reported — thanks"; toast("Reported", "Thanks — an admin will check it."); }).catch(function () { t.disabled = false; });
    }
  });
  document.addEventListener("visibilitychange", function () { if (!document.hidden) outPoll(); });
  outBtn(); setTimeout(function () { outBtn(); outPoll(); }, 400);   // Jan 1: no 2.5 s wait for the button
  OUT.timer = setInterval(function () { outBtn(); outPoll(); }, 30000);

  function convoyOpen(e) {
    var s = e && e.startD && e.startD.getTime(); if (!s) return false;
    var en = (e.endD && e.endD.getTime()) || s + 4 * 36e5, n = Date.now();
    return n >= s - 2 * 36e5 && n <= en + 2 * 36e5;
  }
  var CV = { id: null, sharing: false, watch: null, last: null, lastSent: 0, timer: null, layer: null, list: [], me: null, lock: null };
  function convoyStart(id) {
    if (CV.id && CV.id !== id) convoyEnd();
    if (CV.id === id) { convoyPoll(); return; }
    CV.id = id; CV.list = []; CV.layer = L.layerGroup().addTo(map);
    var e = eventById[id];
    map.closePopup(); closePanelOnMobile();
    if (e && e.route) { showRouteLine(e); routePinned = true; }
    convoyBar(); convoyPoll(); CV.timer = setInterval(convoyPoll, 10000);
  }
  function convoyEnd() {
    convoyShare(false);
    clearInterval(CV.timer); if (CV.layer) map.removeLayer(CV.layer);
    if (routePinned) hideRouteLine();
    CV = { id: null, sharing: false, watch: null, last: null, lastSent: 0, timer: null, layer: null, list: [], me: null, lock: null };
    var b = $("#convoy-bar"); if (b) b.remove();
  }
  function convoyPoll() {
    if (!CV.id || document.hidden) return;
    var id = CV.id;
    api({ action: "convoy_list", meet_id: id }).then(function (r) {
      if (CV.id !== id) return;
      if (!r || r.ok === false) { toast("Live convoy", (r && r.error) || "Couldn't load the convoy."); convoyEnd(); return; }
      CV.list = r.list || []; CV.me = r.me;
      if (!r.open && CV.sharing) { convoyShare(false); toast("Live convoy ended", "Location sharing stopped — the meet's run window is over."); }
      drawConvoy(); convoyBar();
    }).catch(function () {});
  }
  function drawConvoy() {
    if (!CV.layer) return;
    CV.layer.clearLayers();
    CV.list.forEach(function (p) {
      var me = p.id === CV.me, moving = p.h != null && p.s > 1;
      L.marker([p.lat, p.lng], { interactive: false, keyboard: false, zIndexOffset: 900, icon: L.divIcon({ className: "cv-wrap", iconSize: [40, 40], iconAnchor: [20, 20],
        html: "<div class='cv-dot" + (me ? " me" : "") + (p.age > 120 ? " stale" : "") + "'>" +
          (p.av ? "<img src='" + esc(thumb(p.av)) + "' alt=''>" : "<b>" + esc(initials(p.name || "?")) + "</b>") +
          (moving ? "<i class='cv-arrow' style='transform:rotate(" + Math.round(p.h) + "deg)'></i>" : "") + "</div>" +
          "<span class='cv-name'>" + esc(me ? "You" : (p.name || "Someone")) + (p.age > 120 ? " · " + Math.round(p.age / 60) + " min ago" : "") + "</span>" }) }).addTo(CV.layer);
    });
  }
  function convoyBar() {
    if (!CV.id) return;
    var b = $("#convoy-bar"); if (!b) { b = document.createElement("div"); b.id = "convoy-bar"; document.body.appendChild(b); }
    var e = eventById[CV.id] || {}, n = CV.list.length;
    b.innerHTML = "<div class='cv-t'><b>📡 Live convoy</b><small>" + esc(e.title || "") + " · " + n + (n === 1 ? " on the road" : " on the road") + "</small></div>" +
      "<button type='button' class='btn sm" + (CV.sharing ? " btn-accent" : "") + "' data-cv-share>" + (CV.sharing ? "⏹ Stop sharing" : "📍 Share my location") + "</button>" +
      (n ? "<button type='button' class='btn sm' data-cv-fit>👀 Show all</button>" : "") +
      (has3d() ? "<button type='button' class='btn sm' data-cv-3d>🏙️ 3D</button>" : "") +
      "<button type='button' class='btn sm' data-cv-x aria-label='Close live convoy'>✕</button>";
  }
  function convoyShare(on) {
    if (on) {
      if (!navigator.geolocation) { toast("Location isn't available", "This browser can't share your location."); return; }
      if (!store.get("cvOk", 0)) {
        if (!confirm("Share your live location with the people pulling up to this meet?\n\nOnly they can see it, and only until you stop or the meet ends. Keep Street Archive open on screen — a passenger's phone works best.")) return;
        store.set("cvOk", 1);
      }
      CV.sharing = true; CV.last = null; CV.lastSent = 0;
      CV.watch = navigator.geolocation.watchPosition(convoySend, function () { toast("Couldn't get your location", "Allow location for this site, then try again."); convoyShare(false); },
        { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
      convoyLock();
    } else {
      if (CV.watch != null && navigator.geolocation) navigator.geolocation.clearWatch(CV.watch);
      if (CV.sharing && CV.id) api({ action: "convoy_stop", meet_id: CV.id }).then(convoyPoll).catch(function () {});
      CV.watch = null; CV.sharing = false;
      try { if (CV.lock) CV.lock.release(); } catch (er) {} CV.lock = null;
    }
    convoyBar();
  }
  function convoyLock() { try { if (navigator.wakeLock) navigator.wakeLock.request("screen").then(function (l) { CV.lock = l; }).catch(function () {}); } catch (er) {} }   // keep the screen on while sharing
  document.addEventListener("visibilitychange", function () { if (!document.hidden && CV.id) { convoyPoll(); if (CV.sharing) convoyLock(); } });
  function convoySend(p) {
    if (!CV.sharing || !CV.id) return;
    var ll = [p.coords.latitude, p.coords.longitude], now = Date.now();
    myPos = ll;
    if (CV.last && now - CV.lastSent < 5000) return;
    if (CV.last && km(CV.last, ll) < 0.02 && now - CV.lastSent < 20000) return;
    CV.last = ll; CV.lastSent = now;
    var first = !CV.list.some(function (x) { return x.id === CV.me; });
    api({ action: "convoy_ping", meet_id: CV.id, lat: ll[0], lng: ll[1], heading: p.coords.heading, speed: p.coords.speed })
      .then(function () {
        if (first) { convoyPoll(); return; }
        CV.list.forEach(function (x) { if (x.id === CV.me) { x.lat = ll[0]; x.lng = ll[1]; x.h = p.coords.heading; x.s = p.coords.speed; x.age = 0; } });   // move your own dot right away
        drawConvoy();
      })
      .catch(function (er) { toast("Live convoy stopped", (er && er.message) || ""); convoyShare(false); });
  }
  document.addEventListener("click", function (ev) {
    var t = ev.target.closest("[data-convoy],[data-cv-share],[data-cv-x],[data-cv-3d],[data-cv-fit]"); if (!t) return;
    ev.preventDefault(); ev.stopPropagation();
    if (t.dataset.convoy) { if (!authValid()) { toast("Sign in first", "Tap the account button at the top right."); return; } convoyStart(t.dataset.convoy); return; }
    if (t.hasAttribute("data-cv-share")) { convoyShare(!CV.sharing); return; }
    if (t.hasAttribute("data-cv-x")) { convoyEnd(); return; }
    var e = eventById[CV.id], pts = CV.list.map(function (p) { return [p.lat, p.lng]; });
    if (t.hasAttribute("data-cv-fit")) { if (pts.length) map.fitBounds(L.latLngBounds(pts.concat(e ? [e.coords] : [])), { padding: [70, 70], maxZoom: 16 }); return; }
    if (t.hasAttribute("data-cv-3d")) { var me = CV.list.filter(function (p) { return p.id === CV.me; })[0]; window.SA_APP.open3d({ at: me ? [me.lat, me.lng] : (pts[0] || (e && e.coords)), kind: "meet", id: CV.id }); }
  }, true);
  // "Pulling up" list + the crews they rep (one load per meet, reused by "See who")
  var GOINGLIST = {}, goingLoading = {}, CREWSOPEN = {};
  document.addEventListener("click", function (ev) {   // crew garage: "Show all N rides"
    var b = ev.target.closest("[data-garage-all]"); if (!b) return;
    ev.preventDefault();
    var g = b.previousElementSibling; if (!g) return;
    g.querySelectorAll("[data-garage-more]").forEach(function (c) {
      c.hidden = false; c.removeAttribute("data-garage-more");
      var im = c.querySelector("img[data-src]"); if (im) { im.src = im.getAttribute("data-src"); im.removeAttribute("data-src"); }
    });
    b.remove();
  });
  document.addEventListener("click", function (ev) {   // "+3 more" / "Show less" on the crews rolling in
    var t = ev.target.closest("[data-crews-more]"); if (!t) return;
    ev.preventDefault(); ev.stopPropagation();
    var id = t.dataset.crewsMore; CREWSOPEN[id] = !CREWSOPEN[id];
    var h = crewsSummary(id);
    document.querySelectorAll("[data-crews-for='" + id + "']").forEach(function (el) { el.innerHTML = h; });
  });
  function loadGoing(id) {
    if (GOINGLIST[id]) return Promise.resolve(GOINGLIST[id]);
    if (!goingLoading[id]) goingLoading[id] = BE.going({ meet_id: id }).then(function (r) {
      if (!r.ok) throw new Error(r.error);
      GOINGLIST[id] = r.items; return r.items;
    }).then(function (x) { delete goingLoading[id]; return x; }, function (e) { delete goingLoading[id]; throw e; });
    return goingLoading[id];
  }
  // crews a person reps at this meet: the ones their ride is set to (if it's set), otherwise all their crews
  function repCrews(g) {
    var list = (g.crews || []).filter(function (c) { return crewById[c]; });
    if (Array.isArray(g.car_crews)) list = list.filter(function (c) { return g.car_crews.indexOf(c) > -1; });
    return list;
  }
  function repLabel(g) {   // "Hotcakes" · "Hotcakes & OUTCAST" · "Hotcakes, OUTCAST & 2 more"
    var l = repCrews(g).map(function (c) { return crewById[c].name; });
    if (l.length <= 2) return l.join(" & ");
    return l[0] + ", " + l[1] + " & " + (l.length - 2) + " more";
  }
  function crewsSummary(id) {
    var items = GOINGLIST[id] || [], n = {};
    items.forEach(function (g) { repCrews(g).forEach(function (c) { n[c] = (n[c] || 0) + 1; }); });
    var ids = Object.keys(n).sort(function (a, b) { return n[b] - n[a] || crewById[a].name.localeCompare(crewById[b].name); });
    var e = eventById[id], over = e && meetOver(e);
    var nMedia = MEDIA_ON ? items.filter(function (g) { return g.media; }).length : 0;
    var mediaLine = nMedia ? "<div class='media-coming'><span class='mi'>📷</span>" + nMedia + " media " + (over ? "came" : "coming") + "</div>" : "";
    var nFol = items.filter(function (g) { return MYFOLLOWS[g.user_id]; }).length;   // update-45
    if (nFol) mediaLine = "<div class='media-coming follow-coming'><span class='mi'>👥</span>" + nFol + (nFol === 1 ? " person" : " people") + " you follow " + (over ? "pulled up" : (nFol === 1 ? "is pulling up" : "are pulling up")) + "</div>" + mediaLine;
    if (!ids.length) return mediaLine;
    var all = CREWSOPEN[id] || ids.length <= 5, show = all ? ids : ids.slice(0, 4);
    return mediaLine + "<span class='muted small'>" + (over ? "Crews that pulled up" : "Crews rolling in") + "</span><div class='crew-chips'>" + show.map(function (c) {
      return "<a href='#' class='crew-chip' data-goto-crew='" + esc(c) + "' style='--c:" + esc(routeColor(crewById[c].color)) + "'>" + esc(crewById[c].name) + (n[c] > 1 ? " <b>×" + n[c] + "</b>" : "") + "</a>";
    }).join("") + (ids.length > show.length ? "<button type='button' class='crew-chip more' data-crews-more='" + esc(id) + "' title='Show all crews'>+" + (ids.length - show.length) + " more</button>"
      : CREWSOPEN[id] ? "<button type='button' class='crew-chip more' data-crews-more='" + esc(id) + "'>Show less</button>" : "") + "</div>";
  }
  function fillCrews(id) {
    loadGoing(id).then(function () {
      var h = crewsSummary(id);
      document.querySelectorAll("[data-crews-for='" + id + "']").forEach(function (el) { el.innerHTML = h; });
    }).catch(function () {});
  }
  function refreshRsvpBox(id) {
    delete GOINGLIST[id];
    var e = eventById[id], box = document.querySelector("[data-rsvp-box='" + id + "']");
    if (e && box) box.outerHTML = rsvpBlock(e);
    renderMeets();
  }
  function sendRsvp(id, carId) {
    return api({ action: "rsvp", meet_id: id, car_id: carId || null }).then(function (r) {
      if (!r.ok) throw new Error(r.error);
      if (MYRSVP[id] === undefined) GOING[id] = (GOING[id] || 0) + 1;
      MYRSVP[id] = carId || "";
      refreshRsvpBox(id);
      if (MEDIA_ON && MYBASICS && MYBASICS.media) toast("See you there 🚗", "After the meet, post your album link right here on the meet 📸", 5000);   // Dec 28: media only
      else toast("See you there 🚗", "Tap 🔔 Remind me so you don't miss it.", 3500);
    });
  }
  document.addEventListener("click", function (ev) {
    var t = ev.target.closest("[data-rsvp],[data-unrsvp],[data-rsvp-car],[data-going],[data-profile]");
    if (!t) return;
    ev.preventDefault(); ev.stopPropagation();
    if (t.dataset.profile) {
      var pop0 = t.closest(".leaflet-popup"), rb = pop0 && pop0.querySelector("[data-rsvp-box]"), ev0 = rb && eventById[rb.dataset.rsvpBox];   // any profile link in a meet popup
      if (ev0) NAV_PENDING = { kind: "meet", id: ev0.id, label: ev0.title || "meet" };
      openProfile(t.dataset.profile); return;
    }
    if (t.dataset.going) {
      var box = t.closest("[data-rsvp-box]").querySelector(".rsvp-extra");
      if (box.dataset.open === "going") { box.innerHTML = ""; box.dataset.open = ""; return; }
      box.dataset.open = "going"; box.innerHTML = "<span class='muted small'>Loading…</span>";
      loadGoing(t.dataset.going).then(function (items) {
        items = items.slice().sort(function (a, b) { return (MYFOLLOWS[b.user_id] ? 1 : 0) - (MYFOLLOWS[a.user_id] ? 1 : 0); });   // people I follow first
        box.innerHTML = items.length ? "<ul class='going-list'>" + items.map(function (g) {
          var sub = [g.car, repLabel(g)].filter(Boolean).join(" · ");
          return "<li><a href='#' data-profile='" + esc(g.user_id) + "'>" + mavHtml("sm", g.avatar, g.name, g.look) +
            "<span class='gname'>" + pnameHtml(g.name, g.look) + "</span></a>" + (MYFOLLOWS[g.user_id] ? "<span class='tag tag-type ftag'>Following</span>" : "") +
            (MEDIA_ON && g.media ? "<small class='media-sub'><span class='mi'>📷</span>" + esc(g.media_name || "Media") + "</small>" : "") +
            (sub ? "<small>" + esc(sub) + "</small>" : "") + "</li>";
        }).join("") + "</ul>" : "<span class='muted small'>No one yet.</span>";
      }).catch(function (e) { box.innerHTML = "<span class='muted small'>" + esc(e.message || "Couldn't load") + "</span>"; });
      return;
    }
    if (!authValid()) { toast("Sign in first", "Tap the account button at the top right."); return; }
    var id = t.dataset.rsvp || t.dataset.unrsvp || t.dataset.rsvpCar;
    if (t.dataset.unrsvp) {
      if (!t.classList.contains("confirm")) {
        t.classList.add("confirm"); t.textContent = "Tap again to cancel";
        setTimeout(function () { if (t.isConnected) { t.classList.remove("confirm"); t.textContent = "✓ You're pulling up"; } }, 4000);
        return;
      }
      t.disabled = true;
      api({ action: "unrsvp", meet_id: id }).then(function (r) {
        if (!r.ok) throw new Error(r.error);
        delete MYRSVP[id]; GOING[id] = Math.max(0, (GOING[id] || 1) - 1); refreshRsvpBox(id);
      }).catch(function (e) { t.disabled = false; toast("Couldn't cancel", e.message); });
      return;
    }
    if (t.dataset.rsvpCar !== undefined) {   // picked a car
      t.closest(".rsvp-extra").querySelectorAll("button").forEach(function (b) { b.disabled = true; });
      sendRsvp(id, t.dataset.car).catch(function (e) { toast("Couldn't save", e.message); refreshRsvpBox(id); });
      return;
    }
    // "I'm pulling up": ask which car if you have more than one
    t.disabled = true;
    loadMyCars().then(function (cars) {
      if (cars.length <= 1) return sendRsvp(id, cars[0] ? cars[0].id : "");
      var box = t.closest("[data-rsvp-box]").querySelector(".rsvp-extra");
      box.dataset.open = "cars";
      box.innerHTML = "<span class='muted small'>Bringing which ride?</span><div class='rsvp-cars'>" + cars.map(function (c) {
        return "<button class='btn sm' data-rsvp-car='" + esc(id) + "' data-car='" + esc(c.id) + "'>" + esc(nickOf(c) || carName(c)) + "</button>";
      }).join("") + "<button class='btn sm' data-rsvp-car='" + esc(id) + "' data-car=''>Not sure yet</button></div>";
    }).catch(function (e) { t.disabled = false; toast("Couldn't save", e.message); });
  });

  // ---- profile panel ----
  var profileId = null;
  // Back button across panels (Dec 7): crew members list / another profile / admin / a meet's "pulling up" list -> profile -> "‹ Back to ..."
  var NAV = [], NAV_PENDING = null;
  function navFrom(newId) {
    if (NAV_PENDING) { var x = NAV_PENDING; NAV_PENDING = null; return x; }
    if (!$("#profile-panel").hidden && profileId && profileId !== newId) {
      var nm = $("#profile-body .prof-head h2"); return { kind: "profile", id: profileId, label: nm ? nm.textContent.trim() : "profile" };
    }
    if (!$("#admin-panel").hidden) return { kind: "admin", label: "Admin" };
    return null;
  }
  function renderNavBack() {
    var b = $("#profile-back"), top = NAV[NAV.length - 1];
    b.hidden = !top; if (top) b.textContent = "‹ Back to " + (top.label.length > 28 ? top.label.slice(0, 27) + "…" : top.label);
  }
  function navBack() {
    var top = NAV.pop(); if (!top) return;
    if (top.kind === "profile") { openProfile(top.id, { back: true }); return; }
    $("#profile-panel").hidden = true; profileId = null;
    if (top.kind === "crew") openCrewPanel(top.id);
    else if (top.kind === "admin") openAdmin();
    else if (top.kind === "meet") { var mm = meetMarker[top.id]; if (mm && map.hasLayer(mm)) mm.openPopup(); else focusMeet(top.id); }
    if (top.kind !== "profile") NAV = [];
  }
  function openProfile(id, opt) {
    var newId = id || (auth && auth.id);
    if (!opt || !opt.back) {
      var from = navFrom(newId);
      if (from) { NAV.push(from); if (NAV.length > 10) NAV.shift(); }
      else if ($("#profile-panel").hidden) NAV = [];   // fresh open (not a refresh of the profile on screen): no history
    }
    profileId = newId;
    if (!profileId) return;
    renderNavBack();
    $("#acct-menu").hidden = true; map.closePopup();
    ["#crew-panel", "#admin-panel"].forEach(function (s) { if (!$(s).hidden) $(s).hidden = true; });
    $("#profile-panel").hidden = false;
    $("#profile-body").innerHTML = "<p class='muted'>Loading…</p>";
    BE.profile({ user_id: profileId }).then(function (r) {
      if (!r.ok) throw new Error(r.error);
      if (r.me) MYCARS = r.cars;
      renderProfile(r);
    }).catch(function (e) { $("#profile-body").innerHTML = "<p class='muted'>Couldn't load: " + esc(e.message || "") + "</p>"; });
  }
  function badgesFor(r) {
    var b = [], st = r.stats;
    if (r.profile.admin) b.push(["⭐", "Street Archive admin"]);
    if (r.profile.supporter) b.push(["★", "Supporter"]);
    if (MEDIA_ON && r.profile.media) b.push(["📷", r.profile.media_name || "Media"]);
    if (new Date(r.profile.joined) < FOUNDING_BEFORE) b.push(["🏁", "Founding member"]);
    if (st.rotw) b.push(["🏆", "Ride of the Week" + (st.rotw > 1 ? " ×" + st.rotw : "")]);
    if (r.crews.some(function (c) { return c.role === "owner"; })) b.push(["👑", "Crew owner"]);
    else if (r.crews.some(function (c) { return c.role === "admin"; })) b.push(["🛡️", "Crew admin"]);
    if (r.crews.some(function (c) { return c.verified; })) b.push(["✔", "Verified crew"]);
    if (st.posted >= 5) b.push(["🎤", "Organizer · 5+ meets"]); else if (st.posted >= 1) b.push(["📣", "Meet host"]);
    if (st.attended >= 10) b.push(["🏆", "Veteran · 10+ meets"]); else if (st.attended >= 5) b.push(["🔥", "Regular · 5+ meets"]); else if (st.attended >= 1) b.push(["🚗", "First meet"]);
    if (st.cars >= 3) b.push(["🔧", "Collector · 3+ rides"]); else if (st.cars >= 1) b.push(["🔧", "Garage"]);
    return b;
  }
  // A social link shown as a small round icon (tooltip = where it goes) instead of the long address.
  var SOCIAL = [
    [/(^|\.)(facebook\.com|fb\.com|fb\.me|m\.me)$/, "Facebook", "FB", "#1877f2"],
    [/(^|\.)instagram\.com$/, "Instagram", "IG", "linear-gradient(45deg,#f9ce34,#ee2a7b 55%,#6228d7)"],
    [/(^|\.)tiktok\.com$/, "TikTok", "TT", "#111"],
    [/(^|\.)(youtube\.com|youtu\.be)$/, "YouTube", "YT", "#ff0033"],
    [/(^|\.)(x\.com|twitter\.com)$/, "X", "X", "#111"],
    [/(^|\.)threads\.net$/, "Threads", "@", "#111"]
  ];
  function socialIcon(url, label) {
    var host = ""; try { host = new URL(url).hostname.toLowerCase(); } catch (e) { return ""; }
    var s = SOCIAL.filter(function (x) { return x[0].test(host); })[0];
    var name = s ? s[1] : host.replace(/^www\./, "");
    return "<a class='soc' href='" + esc(url) + "' target='_blank' rel='noopener' title='" + esc((label ? label + " on " : "") + name) + "' aria-label='" + esc(name) + "' style='--sb:" + (s ? s[3] : "#2a3142") + "'>" +
      (s ? "<b>" + s[2] + "</b>" : "<svg viewBox='0 0 24 24' width='16' height='16'><path d='M10.6 13.4a1 1 0 0 1 0-1.4l3.5-3.5a1 1 0 1 1 1.4 1.4L12 13.4a1 1 0 0 1-1.4 0Zm-3.4 5.1a4 4 0 0 1-2.9-6.8l2.1-2.1a1 1 0 0 1 1.4 1.4l-2.1 2.1a2 2 0 0 0 2.9 2.9l2.1-2.1a1 1 0 1 1 1.4 1.4l-2.1 2.1a4 4 0 0 1-2.8 1.1Zm9.2-5.6a1 1 0 0 1-.7-1.7l2.1-2.1a2 2 0 0 0-2.9-2.9l-2.1 2.1a1 1 0 0 1-1.4-1.4l2.1-2.1a4 4 0 0 1 5.7 5.7l-2.1 2.1a1 1 0 0 1-.7.3Z'/></svg>") + "</a>";
  }
  function socialRow(links, label, oneEach) {
    var seen = {}, list = (links || []).map(safeUrl).filter(Boolean);
    if (oneEach) list = list.filter(function (u) {   // Media tab (Dec 21): one icon per site (no FB FB FB)
      var host = ""; try { host = new URL(u).hostname.toLowerCase(); } catch (e) {}
      var s = SOCIAL.filter(function (x) { return x[0].test(host); })[0], k = s ? s[1] : host;
      return seen[k] ? false : (seen[k] = true);
    });
    list = list.slice(0, 3);
    return list.length ? "<div class='soc-row'>" + list.map(function (u) { return socialIcon(u, label); }).join("") + "</div>" : "";
  }
  function renderProfile(r) {
    var p = r.profile, h = "";
    var joined = new Date(p.joined), link = safeUrl(p.link);
    h += "<div class='prof-head'>" + mavHtml("lg", p.avatar, p.name, p.look) +
      "<div><h2>" + pnameHtml(p.name || "Member", p.look) + "</h2><div class='muted small'>" + (isNaN(joined) ? "" : "Member since " + esc(fmtMon.format(joined)) + " " + joined.getFullYear() + " · ") + r.stats.attended + " meet" + (r.stats.attended === 1 ? "" : "s") + " attended</div>" +
      socialRow(p.links && p.links.length ? p.links : [link]) + "</div></div>";
    h += "<div class='follow-box' data-follow-box='" + esc(p.id) + "'></div>";   // followers / following / Follow (update-45)
    var badges = badgesFor(r);
    if (badges.length) h += "<div class='badges'>" + badges.map(function (x) { return "<span class='badge-chip' title='" + esc(x[1]) + "'>" + x[0] + " " + esc(x[1]) + "</span>"; }).join("") + "</div>";
    if (MEDIA_ON && p.media) { var bb = bookBtn(p.links && p.links.length ? p.links : [p.link]); if (bb) h += "<div class='media-book'>" + bb + "</div>"; }
    if (MEDIA_ON && p.media && (p.media_area || (p.media_kinds || []).length))
      h += "<p class='media-line'><span class='mi'>📷</span><span>" + esc(mediaKindsLabel(p.media_kinds) || "Media") + (p.media_area ? " · " + esc(p.media_area) : "") + "</span></p>";
    if (p.bio) h += "<p class='prof-bio'>" + esc(p.bio).replace(/\n/g, "<br>") + "</p>";
    if (r.me) h += "<div class='crew-actions'><button class='btn sm' data-prof-edit>Edit profile</button><button class='btn sm btn-accent' data-car-new>+ Add a ride</button></div>" +
      "<div id='plook-box' class='plus-box'></div>";
    // crews
    h += "<h5>Crews <b>" + r.crews.length + "</b></h5>";
    h += r.crews.length ? "<div class='prof-crews'>" + r.crews.map(function (c) {
      return "<a href='#' class='prof-crew' data-goto-crew='" + esc(c.id) + "' style='--c:" + esc(c.color || "#ffd400") + "'>" +
        (c.logo ? "<img src='" + esc(thumb(goodLogo(c.logo) || "")) + "' alt=''>" : "") + "<span>" + esc(c.name) + (c.verified ? " <span class='verified'>✔</span>" : "") +
        "<small>" + esc(c.title ? c.title + (c.role !== "member" ? " · " + (ROLE_LABEL[c.role] || "") : "") : (ROLE_LABEL[c.role] || "Member")) + "</small></span></a>";
    }).join("") + "</div>" : "<p class='muted small'>" + (r.me ? "Not in a crew yet — open a crew on the map and tap Request to join." : "Not in a crew yet.") + "</p>";
    // garage
    h += "<h5>Garage <b>" + r.cars.length + "</b></h5>";
    h += r.cars.length ? "<div class='garage'>" + r.cars.map(function (c) {
      return "<div class='car-card'>" + (c.photo_url ? "<img src='" + esc(thumb(c.photo_url)) + "' alt='' loading='lazy'>" : "<div class='car-ph'>" + (c.vehicle === "motorcycle" ? "🏍️" : "🚗") +
          (r.me ? "<button type='button' class='btn sm car-ph-add' data-car-edit='" + esc(c.id) + "' data-car-photo='1'>📷 Add a photo</button>" : "") + "</div>") +   // owner only (Dec 7)
        "<div class='car-meta'><b>" + esc(nickOf(c) || carName(c)) + "</b>" + (nickOf(c) ? "<small>" + esc(carName(c)) + "</small>" : "") +
        "<div class='car-tags'><span class='tag tag-type'>" + esc(KIND_LABEL[c.kind] || c.kind) + "</span>" + respectBtn(c.id, r.me) + "</div>" +
        (c.mods ? "<p>" + esc(c.mods).replace(/\n/g, "<br>") + "</p>" : "") +
        (r.me ? "<div class='mbtns'><button class='btn sm' data-car-edit='" + esc(c.id) + "'>Edit</button><button class='btn sm btn-danger' data-car-del='" + esc(c.id) + "'>Remove</button></div>" : "") +
        "</div></div>";
    }).join("") + "</div>" : "<p class='muted small'>" + (r.me ? "Show off your build — tap + Add a ride." : "No rides added yet.") + "</p>";
    // meets
    if (r.me && r.going.length) {
      h += "<h5>Pulling up to</h5><ul class='member-list'>" + r.going.map(function (m) {
        var d = parseDate(m.start);
        return "<li><a href='#' class='mname' data-goto-meet='" + esc(m.id) + "'>" + esc(m.title) + "<small>" + esc(d ? fmtFull.format(d) : "") + "</small></a></li>";
      }).join("") + "</ul>";
    }
    if (MEDIA_ON && p.media) {   // media portfolio: past public meets they pulled up to (archived ones too), with their album links
      var cov = r.covered || [];
      h += "<h5>Meets covered <b>" + (r.covered_total || cov.length) + "</b></h5>";
      h += cov.length ? "<ul class='member-list covered-list'>" + cov.map(function (c) {
        var d = parseDate(c.start), u = safeUrl(c.url);
        return "<li><span class='mname'>" + esc(c.title) + "<small>" + esc(d ? fmtFull.format(d) : "") + "</small></span>" +
          (u ? "<a class='btn sm' href='" + esc(u) + "' target='_blank' rel='noopener'>📷 Album · " + esc(albumSite(u)) + "</a>" : "<span class='tag tag-sample'>Attended</span>") + "</li>";
      }).join("") + "</ul>" : "<p class='muted small'>" + (r.me ? "Tap “I'm pulling up” on meets you shoot — they'll show here after, and you can add your album link." : "No meets covered yet.") + "</p>";
    }
    if (r.meets.length) {
      h += "<h5>Upcoming meets they're hosting</h5><ul class='member-list'>" + r.meets.map(function (m) {
        var d = parseDate(m.start);
        return "<li><a href='#' class='mname' data-goto-meet='" + esc(m.id) + "'>" + esc(m.title) + "<small>" + esc(d ? fmtFull.format(d) : "") + "</small></a>" +
          (m.visibility === "crew" ? "<span class='tag tag-type'>Crew only</span>" : "") + "</li>";
      }).join("") + "</ul>";
    }
    $("#profile-title").textContent = r.me ? "My profile" : "Profile";
    $("#profile-body").innerHTML = h;
    fillRespects($("#profile-body"));
    loadFollowBox(p.id, r.me);
    fitProfileName();
    if (r.me) renderPlookBox(r);
    $("#profile-body").dataset.json = JSON.stringify({ name: p.name, bio: p.bio, link: p.link, links: p.links && p.links.length ? p.links : (p.link ? [p.link] : []), avatar: p.avatar,
      media: !!p.media, media_area: p.media_area || "", media_kinds: p.media_kinds || [], media_name: p.media_name || "", media_request: !!p.media_request, media_hidden: !!p.media_hidden });
  }
  /* ---------- followers / following + block (update-45) ---------- */
  var MYFOLLOWS = {};   // user id -> true, people I follow (for "people you follow are pulling up")
  // update-50: count this device once a day, and this account once a day (for the admin Stats view; no personal data)
  var trackBusy = false;
  function trackVisit() {
    if (!BE || trackBusy) return;
    var d = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);   // Manila date
    var uid = authValid() && auth && auth.id ? auth.id : "";
    var dev = store.get("visitDay", "") !== d, acct = !!uid && store.get("seenDay", "") !== uid + ":" + d;
    if (!dev && !acct) return;
    trackBusy = true;
    api({ action: "track_visit", visit: dev, phone: /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) }).then(function (r) {
      if (r && r.ok) { if (dev) store.set("visitDay", d); if (acct) store.set("seenDay", uid + ":" + d); }
    }).catch(function () {}).then(function () { trackBusy = false; });
  }
  function loadMyFollows() {
    MYFOLLOWS = {};
    setTimeout(trackVisit, 1200);
    if (!BE || !authValid()) return;
    api({ action: "my_follows" }).then(function (r) {
      if (!r || !r.ok) return;
      r.ids.forEach(function (id) { MYFOLLOWS[id] = true; });
      setTimeout(checkFeedDot, 3000);
      Object.keys(GOINGLIST).forEach(function (id) { document.querySelectorAll("[data-crews-for='" + id + "']").forEach(function (el) { el.innerHTML = crewsSummary(id); }); });
    }).catch(function () {});
  }
  var FOLLOWST = {};   // profile id -> last loaded state
  function loadFollowBox(id, me) {
    var box = document.querySelector("[data-follow-box='" + id + "']"); if (!box || !BE) return;
    api({ action: "follow_state", user_id: id }).then(function (r) {
      if (!r || !r.ok) return;
      r.me = me; FOLLOWST[id] = r; renderFollowBox(id);
    }).catch(function () {});
  }
  function renderFollowBox(id) {
    var box = document.querySelector("[data-follow-box='" + id + "']"), st = FOLLOWST[id]; if (!box || !st) return;
    var n = function (x, one, many) { return "<b>" + x + "</b> " + (x === 1 ? one : many); };
    var h = "<div class='follow-row'><button type='button' class='fcount' data-follow-list='followers' data-user='" + esc(id) + "'>" + n(st.followers, "follower", "followers") + "</button>" +
      "<button type='button' class='fcount' data-follow-list='following' data-user='" + esc(id) + "'>" + n(st.following, "following", "following") + "</button>";
    if (!st.me) {
      h += st.iBlocked ? "<span class='tag tag-type'>Blocked</span>"
        : "<button type='button' class='btn sm " + (st.iFollow ? "" : "btn-accent") + " follow-btn' data-follow-toggle='" + esc(id) + "'>" + (st.iFollow ? "✓ Following" : "+ Follow") + "</button>";
      if (authValid() && !st.iBlocked && dmOn()) h += "<button type='button' class='btn sm fmsg' data-dm-user='" + esc(id) + "'>💬 Message</button>";   // Jan 2: DMs
      if (authValid()) h += "<button type='button' class='btn sm fmore' data-follow-more='" + esc(id) + "' aria-label='More'>⋯</button>";
    }
    h += "</div><div class='follow-extra' data-follow-extra='" + esc(id) + "'></div>";
    box.innerHTML = h;
  }
  function followListHtml(id, which, items) {
    var mine = FOLLOWST[id] && FOLLOWST[id].me && which === "followers";
    if (!items.length) return "<p class='muted small'>" + (which === "followers" ? "No followers yet." : "Not following anyone yet.") + "</p>";
    return "<ul class='going-list follow-list'>" + items.map(function (u) {
      return "<li><a href='#' data-profile='" + esc(u.id) + "'>" + mavHtml("sm", u.avatar, u.name, u.look) +
        "<span class='gname'>" + pnameHtml(u.name, u.look) + "</span></a>" +
        (mine ? "<button type='button' class='btn sm fremove' data-follow-remove='" + esc(u.id) + "'>Remove</button>" : "") + "</li>";
    }).join("") + "</ul>";
  }
  document.addEventListener("click", function (e) {
    var t = e.target.closest("[data-follow-list],[data-follow-toggle],[data-follow-more],[data-follow-remove],[data-follow-block],[data-follow-unblock]");
    if (!t) return;
    e.preventDefault(); e.stopPropagation();
    var box = t.closest("[data-follow-box]"), id = box ? box.dataset.followBox : "", st = FOLLOWST[id] || {};
    var extra = box && box.querySelector("[data-follow-extra]");
    if (t.dataset.followList) {   // tap a count: show the list right under it (tap again to hide)
      var which = t.dataset.followList;
      if (extra.dataset.open === which) { extra.innerHTML = ""; extra.dataset.open = ""; return; }
      extra.dataset.open = which; extra.innerHTML = "<span class='muted small'>Loading…</span>";
      api({ action: "follow_list", user_id: id, which: which }).then(function (r) {
        if (!r || !r.ok) throw new Error((r && r.error) || "Couldn't load");
        if (extra.dataset.open === which) extra.innerHTML = followListHtml(id, which, r.items);
      }).catch(function (er) { extra.innerHTML = "<span class='muted small'>" + esc(er.message || "Couldn't load") + "</span>"; });
      return;
    }
    if (!authValid()) { toast("Sign in first", "Tap the account button at the top right."); return; }
    if (t.dataset.followToggle) {
      var on = !st.iFollow; t.disabled = true;
      api({ action: on ? "follow" : "unfollow", user_id: id }).then(function (r) {
        if (!r || !r.ok) throw new Error((r && r.error) || "Couldn't save");
        st.iFollow = on; st.followers = Math.max(0, st.followers + (on ? 1 : -1));
        if (on) MYFOLLOWS[id] = true; else delete MYFOLLOWS[id];
        renderFollowBox(id);
      }).catch(function (er) { t.disabled = false; toast("Couldn't save", er.message); });
      return;
    }
    if (t.dataset.followMore) {   // small menu: block / unblock
      if (extra.dataset.open === "more") { extra.innerHTML = ""; extra.dataset.open = ""; return; }
      extra.dataset.open = "more";
      extra.innerHTML = "<div class='follow-menu'>" + (st.iBlocked
        ? "<button type='button' class='btn sm' data-follow-unblock='" + esc(id) + "'>Unblock</button><span class='muted small'>They can follow you again after you unblock.</span>"
        : "<button type='button' class='btn sm btn-danger' data-follow-block='" + esc(id) + "'>Block</button><span class='muted small'>Removes follows both ways and stops them following you. They won't be told.</span>") + "</div>";
      return;
    }
    if (t.dataset.followBlock || t.dataset.followUnblock) {
      var blk = !!t.dataset.followBlock;
      if (blk && !t.classList.contains("confirm")) {
        t.classList.add("confirm"); t.textContent = "Tap again to block";
        setTimeout(function () { if (t.isConnected) { t.classList.remove("confirm"); t.textContent = "Block"; } }, 4000);
        return;
      }
      t.disabled = true;
      api({ action: blk ? "block" : "unblock", user_id: id }).then(function (r) {
        if (!r || !r.ok) throw new Error((r && r.error) || "Couldn't save");
        toast(blk ? "Blocked" : "Unblocked");
        if (blk) delete MYFOLLOWS[id];
        loadFollowBox(id, false);
      }).catch(function (er) { t.disabled = false; toast("Couldn't save", er.message); });
      return;
    }
    if (t.dataset.followRemove) {   // remove one of my followers
      if (!t.classList.contains("confirm")) {
        t.classList.add("confirm"); t.textContent = "Tap again";
        setTimeout(function () { if (t.isConnected) { t.classList.remove("confirm"); t.textContent = "Remove"; } }, 4000);
        return;
      }
      t.disabled = true;
      api({ action: "remove_follower", user_id: t.dataset.followRemove }).then(function (r) {
        if (!r || !r.ok) throw new Error((r && r.error) || "Couldn't remove");
        var li = t.closest("li"); if (li) li.remove();
        st.followers = Math.max(0, st.followers - 1);
        var c = box.querySelector("[data-follow-list='followers'] b"); if (c) c.textContent = st.followers;
      }).catch(function (er) { t.disabled = false; toast("Couldn't remove", er.message); });
    }
  }, true);
  // keep the name at the top of a profile on ONE line: shrink the text until it fits (Dec 5)
  function fitProfileName() {
    var h2 = $("#profile-body .prof-head h2"); if (!h2) return;
    var t = h2.querySelector(".pname") || h2;
    t.style.fontSize = "";
    var go = function () {
      var size = parseFloat(getComputedStyle(t).fontSize) || 25, n = 0;
      while (h2.scrollWidth > h2.clientWidth + 1 && size > 14 && n++ < 30) { size -= 1; t.style.fontSize = size + "px"; }
    };
    go();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { t.style.fontSize = ""; go(); });   // again once the look's font has loaded
  }
  // Admin -> Edited: what the owner changed since the last "Looks OK" (update-48)
  var EDIT_FIELD = { name: "Name", title: "Title", area: "Area", place: "Venue", details: "Details", start_at: "Starts", end_at: "Ends",
    link: "Link", links: "Links", logo_url: "Logo", photo_url: "Photo", tags: "Tags", color: "Turf colour", club_type: "Club type",
    category: "Category", phone: "Phone", hours: "Hours", host_crew: "Host crew", visibility: "Who can see it", audience: "Who it's for",
    type: "Type", route: "Convoy route", lat: "Location", lng: "Location" };
  function editVal(k, v) {
    if (v === null || v === undefined || v === "" || (Array.isArray(v) && !v.length)) return "<i class='muted'>empty</i>";
    if (k === "logo_url" || k === "photo_url") return "<img class='ai-chg-img' src='" + esc(thumb(String(v))) + "' alt=''>";
    if (k === "color") return "<span class='ai-chg-sw' style='background:" + esc(String(v)) + "'></span>" + esc(String(v));
    if (k === "start_at" || k === "end_at") { var d = new Date(v); return isNaN(d) ? esc(String(v)) : esc(fmtFull.format(d)); }
    if (k === "host_crew") return esc((crewById[v] && crewById[v].name) || String(v));
    if (k === "route") return Array.isArray(v) ? v.length + " stops" : "set";
    var t = Array.isArray(v) ? v.join(", ") : typeof v === "object" ? JSON.stringify(v) : String(v);
    return esc(t.length > 90 ? t.slice(0, 90) + "…" : t);
  }
  function editChanges(i) {
    if (!i.edited) return "";
    var ch = i.changes;
    if (!ch || !Object.keys(ch).length) return "<div class='ai-changes muted small'>No details for this edit (made before Dec 6, or changed back to how it was).</div>";
    var seenLoc = false;
    return "<ul class='ai-changes'>" + Object.keys(ch).map(function (k) {
      if (k === "lat" || k === "lng") { if (seenLoc) return ""; seenLoc = true; return "<li><b>Location</b> moved on the map</li>"; }
      return "<li><b>" + esc(EDIT_FIELD[k] || k) + "</b> <span class='ai-from'>" + editVal(k, ch[k].from) + "</span> → <span class='ai-to'>" + editVal(k, ch[k].to) + "</span></li>";
    }).join("") + "</ul>";
  }
  /* ---------- Feed tab (update-49): what people you follow did + "People you may know" ---------- */
  var FEED_NEWEST = null;
  function checkFeedDot() {   // tiny check: is there anything newer than the last time I opened the Feed?
    var dot = $("#feed-dot"); if (!dot || !authValid()) { if (dot) dot.hidden = true; return; }
    api({ action: "feed_newest" }).then(function (r) {
      if (!r || !r.ok || !r.at) return;
      FEED_NEWEST = r.at;
      var seenAt = store.get("feedSeen", "");
      dot.hidden = !!seenAt && new Date(r.at) <= new Date(seenAt) || ($(".tab.active") || {}).dataset && $(".tab.active").dataset.tab === "feed";
      if (CHAT_UNREAD > 0 || DM_UNREAD > 0 || DM_REQ > 0) dot.hidden = false;   // unread crew chat (Dec 21) / DMs (Jan 2)
    }).catch(function () {});
  }
  function agoText(at) {
    var s = (Date.now() - new Date(at).getTime()) / 1000;
    if (s < 3600) return Math.max(1, Math.round(s / 60)) + "m";
    if (s < 86400) return Math.round(s / 3600) + "h";
    if (s < 172800) return "yesterday";
    return Math.round(s / 86400) + "d";
  }
  function groupFeed(items) {   // Dec 17: "X joined A", "X joined B" back to back -> one line "X joined 2 crews: A · B"
    var out = [];
    items.forEach(function (it) {
      var prev = out[out.length - 1];
      if (it.kind === "crew" && it.user && prev && prev.kind === "crew" && prev.user && prev.user.id === it.user.id) {
        prev.group = prev.group || [{ ref: prev.ref, title: prev.title }]; prev.group.push({ ref: it.ref, title: it.title }); return;
      }
      out.push(Object.assign({}, it));
    });
    return out;
  }
  function feedLine(it) {
    if (it.kind === "newcrew") {   // a new crew on the map (everyone sees these)
      var x0 = it.extra || {}, lg = goodLogo(x0.logo || "");
      return "<li class='feed-item feed-new'><a href='#' data-goto-crew='" + esc(it.ref) + "' class='feed-crewlogo' style='--c:" + esc(x0.color || "#ffd60a") + "'>" +
        (lg ? "<img src='" + esc(thumb(lg)) + "' alt='' loading='lazy'>" : "<b>" + esc(initials(it.title || "?")) + "</b>") + "</a>" +
        "<div class='feed-txt'>🗺️ New crew on the map: <a href='#' data-goto-crew='" + esc(it.ref) + "'><b>" + esc(it.title) + "</b></a>" +
        "<small>" + esc([x0.club === "motor" ? "Motor club" : x0.club === "mixed" ? "Car & motor club" : "Car club", x0.area, agoText(it.at)].filter(Boolean).join(" · ")) + "</small></div></li>";
    }
    if (it.kind === "newplace") {   // a new place on the map (Dec 9, update-54; Dec 20: sentence + feature chips, shops never called "meet spot")
      var xp = it.extra || {}, pc = PLACE_CATS[xp.category] || PLACE_CATS.mechanic, ph = xp.photo && /^https:\/\//i.test(xp.photo) ? xp.photo : "";
      var fk = (xp.tags || []).map(String).filter(function (t) { return t.indexOf("spot:") === 0 && FEAT[t.slice(5)]; }).map(function (t) { return t.slice(5); });
      var isMeet = fk.indexOf("welcome") > -1 && HANGOUT[xp.category];
      var what = isMeet ? "new meet spot · " + pc.label.toLowerCase() : "new " + pc.label.toLowerCase() + " on the map";
      var shown = fk.filter(function (k) { return !(isMeet && k === "welcome"); });
      var chips = shown.map(function (k, j) { return "<span class='feed-chip feed-fchip'" + (j >= 4 ? " hidden" : "") + ">" + FEAT[k].icon + " " + esc(featLabel(k, xp.category)) + "</span>"; }).join("") +
        (shown.length > 4 ? "<button type='button' class='feed-chip feed-fchip feed-more' data-chips-more>+" + (shown.length - 4) + " more</button>" : "");
      return "<li class='feed-item feed-new feed-person'><a href='#' data-goto-place='" + esc(it.ref) + "' class='feed-placeico' style='--c:" + pc.color + "'>" +
        (ph ? "<img src='" + esc(thumb(ph)) + "' alt='' loading='lazy'>" : "<svg viewBox='0 0 24 24' width='20' height='20'><path d='" + pc.icon + "'/></svg>") + "</a>" +
        "<div class='feed-txt'><span class='feed-line'><a href='#' data-goto-place='" + esc(it.ref) + "' class='feed-obj'>" + esc(it.title) + "</a> <span class='feed-act'>" + (isMeet ? "✅ " : "") + esc(what) + "</span></span>" +
        (chips ? "<span class='feed-chips'>" + chips + "</span>" : "") +
        "<small class='feed-foot'>📍 " + esc([xp.area, agoText(it.at)].filter(Boolean).join(" · ")) + "</small></div></li>";
    }
    if (it.kind === "newmeet") {   // a new upcoming meet, shown to everyone (Dec 17, update-68)
      var xm = it.extra || {}, ml = goodLogo(xm.logo || ""), sd = xm.start ? new Date(xm.start) : null;
      var when = sd && !isNaN(sd) ? new Intl.DateTimeFormat("en-PH", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila" }).format(sd) : "";
      var aud = xm.audience === "car" ? "🚗 Cars" : xm.audience === "motor" ? "🏍️ Motors" : "";
      return "<li class='feed-item feed-new'><a href='#' data-goto-meet='" + esc(it.ref) + "' class='feed-crewlogo' style='--c:" + esc(xm.color || "#ffd60a") + "'>" +
        (ml ? "<img src='" + esc(thumb(ml)) + "' alt='' loading='lazy'>" : "<b>🏁</b>") + "</a>" +
        "<div class='feed-txt'>🏁 New meet: <a href='#' data-goto-meet='" + esc(it.ref) + "'><b>" + esc(it.title) + "</b></a>" +
        (when ? "<span class='feed-feats'>📅 " + esc(when) + (xm.place ? " · 📍 " + esc(xm.place) : "") + "</span>" : "") +
        "<small>" + esc([xm.crew ? "by " + xm.crew : "", aud, agoText(it.at)].filter(Boolean).join(" · ")) + "</small></div></li>";
    }
    if (!it.user) return "";
    if (it.kind === "news") {   // official update from Street Archive (update-52): shown to everyone
      var xn = it.extra || {}, ln = safeUrl(xn.link || ""), body = esc(xn.body || "").replace(/\n/g, "<br>");
      return "<li class='feed-item feed-news'><a href='#' data-profile='" + esc(it.user.id) + "'>" + mavHtml("", it.user.avatar, it.user.name, it.user.look) + "</a>" +
        "<div class='feed-txt'><span class='news-kicker'>📢 <a href='#' data-profile='" + esc(it.user.id) + "'><b>" + esc(it.user.name) + "</b></a> · Update</span>" +
        "<b class='news-title'>" + esc(it.title) + "</b>" + (body ? "<p class='news-body'>" + body + "</p>" : "") +
        (ln ? "<a class='btn sm news-link' href='" + esc(ln) + "' target='_blank' rel='noopener'>Open ↗</a>" : "") +
        "<small>" + esc(agoText(it.at)) + "</small></div></li>";
    }
    var who = "<a href='#' data-profile='" + esc(it.user.id) + "'><b>" + pnameHtml(it.user.name, it.user.look) + "</b></a>", x = it.extra || {}, h = "", pic = "";
    var foot = "", ico = "";
    if (it.kind === "car") {   // Dec 17: sentence style — "Name added a ride" + photo; the ride's name isn't repeated
      ico = x.vehicle === "motorcycle" ? "🏍️" : "🚗";
      h = " <span class='feed-act'>added a ride</span>";
      foot = respectBtn(it.ref, !!(auth && auth.id === it.user.id));
      if (x.photo) pic = "<a href='#' data-profile='" + esc(it.user.id) + "' class='feed-pic'><img src='" + esc(thumb(x.photo)) + "' alt='' loading='lazy'></a>";
    } else if (it.kind === "rsvp") { ico = "🏁"; h = " <span class='feed-act'>is pulling up to</span> <a href='#' data-goto-meet='" + esc(it.ref) + "' class='feed-obj'>" + esc(it.title) + "</a>"; }
    else if (it.kind === "meet") { ico = "📣"; h = " <span class='feed-act'>posted a meet</span> <a href='#' data-goto-meet='" + esc(it.ref) + "' class='feed-obj'>" + esc(it.title) + "</a>"; }
    else if (it.kind === "crew") {   // several joins in a row by the same person are grouped (see groupFeed) and shown as crew chips
      var cs = it.group || [{ ref: it.ref, title: it.title }];
      ico = "👥";
      h = " <span class='feed-act'>joined " + (cs.length > 1 ? cs.length + " crews" : "a crew") + "</span><span class='feed-chips'>" + cs.map(function (g) {
        var cc = crewById[g.ref] || {}, lg = goodLogo(cc.logo || "");
        return "<a href='#' class='feed-chip' data-goto-crew='" + esc(g.ref) + "'><i style='--c:" + esc(cc.color || "#ffd60a") + "'>" + (lg ? "<img src='" + esc(thumb(lg)) + "' alt='' loading='lazy'>" : "") + "</i>" + esc(g.title) + "</a>";
      }).join("") + "</span>";
    }
    else return "";
    return "<li class='feed-item feed-person'><a href='#' data-profile='" + esc(it.user.id) + "'>" + mavHtml("", it.user.avatar, it.user.name, it.user.look) + "</a>" +
      "<div class='feed-txt'><span class='feed-line'>" + who + h + "</span><small class='feed-foot'>" + ico + " · " + esc(agoText(it.at)) + foot + "</small></div>" + pic + "</li>";
  }
  function loadFeed() {
    var box = $("#feed-body"); if (!box) return;
    if (!BE || !authValid()) {
      box.innerHTML = "<div class='feed-empty'><p><b>Follow your people.</b></p><p class='muted small'>Sign in to follow friends and see when they add a ride, post a meet or pull up to one.</p></div>";
      return;
    }
    box.innerHTML = "<p class='muted small'>Loading…</p>";
    Promise.all([api({ action: "feed" }), api({ action: "suggestions" }).catch(function () { return { ok: true, items: [] }; }),
                 api({ action: "rotw" }).catch(function () { return null; }),
                 api({ action: "crew_rankings" }).catch(function () { return null; })]).then(function (res) {
      var f = res[0], sg = res[1], h = (dmOn() ? "<div id='dm-sec'></div>" : "") + (chatOn() ? "<div id='chat-sec'></div>" : ""), w = res[2] && res[2].ok ? res[2].item : null;
      if (res[3] && res[3].ok) RANKS = res[3].data;
      var cm = RANKS && RANKS.last, cmDay = new Date(Date.now() + 8 * 36e5).getUTCDate();
      if (cm && cm.name && cmDay <= 10 && monthName(cm.month) === new Date(Date.UTC(new Date().getUTCFullYear(), new Date(Date.now() + 8 * 36e5).getUTCMonth() - 1, 1)).toLocaleString("en-US", { month: "long", timeZone: "UTC" })) {
        var cl = goodLogo(cm.logo || "");   // 🏆 Crew of the Month (update-56): first 10 days of the next month
        h += "<div class='rotw-card cotm-card' data-goto-crew='" + esc(cm.crew_id) + "'>" + (cl ? "<img class='cotm-logo' src='" + esc(thumb(cl)) + "' alt='' style='--c:" + esc(cm.color || "#ffd60a") + "'>" : "") +
          "<div class='rotw-txt'><span class='rotw-k'>🏆 Crew of the Month · " + esc(monthName(cm.month)) + "</span><b>" + esc(cm.name) + "</b><small>" + cm.points + " pts · most active crew last month</small></div></div>";
      }
      if (w) {   // 🏆 Ride of the Week (update-55)
        var wc = w.car || {}, wn = (wc.nickname || [wc.year, wc.make, wc.model].filter(Boolean).join(" ")) || "Ride";
        var wp = /^https:\/\//i.test(wc.photo || "") ? wc.photo : "";
        h += "<div class='rotw-card'>" + (wp ? "<div class='car-card rotw-pic'><img src='" + esc(thumb(wp)) + "' alt='' loading='lazy'></div>" : "") +
          "<div class='rotw-txt'><span class='rotw-k'>🏆 Ride of the Week</span><b>" + esc(wn) + "</b>" +
          "<a href='#' data-profile='" + esc(w.user.id) + "'>" + pnameHtml(w.user.name, w.user.look) + "</a>" +
          "<small>" + w.respects + " 🔥 respect last week" + (w.car_id ? "" : " · ride removed") + "</small></div></div>";
      }
      if (!f || !f.ok) throw new Error((f && f.error) || "Couldn't load");
      var sug = (sg && sg.ok ? sg.items : []).filter(function (x) { return !MYFOLLOWS[x.user.id]; });
      SUG_HTML = sug.length ? sug.map(function (x) { return sugCard(x.user, x.reason); }).join("") : "<p class='muted small sug-empty'>No suggestions right now. Search for someone above.</p>";
      h += "<div class='feed-h sug-h'><span>People you may know</span><input type='search' id='people-q' class='people-q' placeholder='🔍 Search' autocomplete='off' maxlength='40'></div>" +   // Dec 20: search
        (Object.keys(MYFOLLOWS).length ? "" : "<p class='sug-intro'>👥 <b>New:</b> follow people to see their rides, meets and crews right here in your Feed.</p>") +   // nobody followed yet (Dec 8)
        "<div class='sug-row' id='sug-row'>" + SUG_HTML + "</div>";
      h += "<div id='on-feed-box'>" + outFeedHtml() + "</div>";   // Jan 1: Potpot posts
      h += "<div class='feed-h'>What's new</div>";
      var lines = groupFeed(f.items).map(feedLine).filter(Boolean);
      h += lines.length ? "<ul class='feed-list'>" + lines.join("") + "</ul>"
        : "<div class='feed-empty'><p class='muted small'>" + (Object.keys(MYFOLLOWS).length ? "Nothing new from people you follow in the last 30 days." :
          "You're not following anyone yet. Follow people from their profile, or from the suggestions above.") + "</p></div>";
      if (lines.length && !Object.keys(MYFOLLOWS).length) h += "<p class='muted small feed-tip'>Follow people to see their rides, meets and crews here too.</p>";
      box.innerHTML = h;
      if (chatOn()) { renderChatSec(); loadChats(true); }   // 💬 Crew chats (Dec 21)
      if (dmOn()) { renderDmSec(); loadDms(true); }   // 💬 DMs (Jan 2)
      fillRespects(box);
      var newest = f.items[0] ? f.items[0].at : FEED_NEWEST;
      if (newest) store.set("feedSeen", newest);
      var dot = $("#feed-dot"); if (dot) dot.hidden = true;
    }).catch(function (e) { box.innerHTML = "<p class='muted small'>" + esc(e.message || "Couldn't load the feed") + "</p>"; });
  }
  // "People you may know" row on desktop: mouse wheel scrolls it sideways, and you can drag it with the mouse (Dec 6)
  (function () {
    var drag = null;
    document.addEventListener("wheel", function (e) {
      var row = e.target.closest && e.target.closest(".sug-row"); if (!row || row.scrollWidth <= row.clientWidth) return;
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      var max = row.scrollWidth - row.clientWidth;
      if ((e.deltaY < 0 && row.scrollLeft <= 0) || (e.deltaY > 0 && row.scrollLeft >= max - 1)) return;   // at the end: let the page scroll
      row.scrollLeft += e.deltaY; e.preventDefault();
    }, { passive: false });
    document.addEventListener("mousedown", function (e) {
      var row = e.button === 0 && e.target.closest && e.target.closest(".sug-row"); if (!row || e.target.closest("button")) return;
      drag = { row: row, x: e.clientX, left: row.scrollLeft, moved: false };
    });
    window.addEventListener("mousemove", function (e) {
      if (!drag) return;
      var dx = e.clientX - drag.x;
      if (Math.abs(dx) > 4) { drag.moved = true; drag.row.classList.add("dragging"); }
      if (drag.moved) { drag.row.scrollLeft = drag.left - dx; e.preventDefault(); }
    });
    window.addEventListener("mouseup", function () {
      if (!drag) return;
      var d = drag; drag = null; d.row.classList.remove("dragging");
      if (d.moved) document.addEventListener("click", function stop(ev) { ev.stopPropagation(); ev.preventDefault(); document.removeEventListener("click", stop, true); }, true);
    });
  })();
  var SUG_HTML = "", peopleT = null, peopleSeq = 0;
  function sugCard(u, reason) {
    var on = !!MYFOLLOWS[u.id] || (auth && auth.id === u.id);
    return "<div class='sug-card'><a href='#' data-profile='" + esc(u.id) + "'>" + mavHtml("", u.avatar, u.name, u.look) +
      "<b class='sug-name'>" + pnameHtml(u.name, u.look) + "</b></a><small>" + esc(reason || "") + "</small>" +
      (on ? "<button type='button' class='btn sm' disabled>✓ Following</button>" : "<button type='button' class='btn sm btn-accent' data-sug-follow='" + esc(u.id) + "'>+ Follow</button>") + "</div>";
  }
  document.addEventListener("input", function (e) {   // Dec 20: search people by name (results replace the suggestions while typing)
    if (e.target.id !== "people-q") return;
    var q = e.target.value.trim(), row = $("#sug-row"); if (!row) return;
    clearTimeout(peopleT);
    if (q.length < 2) { row.innerHTML = SUG_HTML; return; }
    peopleT = setTimeout(function () {
      var my = ++peopleSeq;
      row.innerHTML = "<p class='muted small sug-empty'>Searching…</p>";
      api({ action: "people_search", q: q }).then(function (r) {
        if (my !== peopleSeq) return;
        var items = (r && r.ok && r.items) || [];
        row.innerHTML = items.length ? items.map(function (u) { return sugCard(u, ""); }).join("") : "<p class='muted small sug-empty'>No one named “" + esc(q) + "” yet.</p>";
      }).catch(function () { if (my === peopleSeq) row.innerHTML = "<p class='muted small sug-empty'>Couldn't search right now.</p>"; });
    }, 350);
  });
  document.addEventListener("click", function (e) {   // Dec 20: "+N more" on a Feed place shows the rest of its features
    var b = e.target.closest("[data-chips-more]"); if (!b) return;
    e.preventDefault();
    $$("span.feed-fchip[hidden]", b.parentNode).forEach(function (x) { x.hidden = false; });
    b.remove();
  });
  document.addEventListener("click", function (e) {   // one-tap Follow on a suggestion
    var b = e.target.closest("[data-sug-follow]"); if (!b) return;
    e.preventDefault(); b.disabled = true;
    var id = b.dataset.sugFollow;
    api({ action: "follow", user_id: id }).then(function (r) {
      if (!r || !r.ok) throw new Error((r && r.error) || "Couldn't follow");
      MYFOLLOWS[id] = true; b.textContent = "✓ Following"; b.classList.remove("btn-accent");
    }).catch(function (er) { b.disabled = false; toast("Couldn't follow", er.message); });
  });
  function closeProfile() { $("#profile-panel").hidden = true; profileId = null; NAV = []; NAV_PENDING = null; }
  // jump to a meet / crew from a profile
  $("#profile-panel").addEventListener("click", function (e) {
    if (e.target.id === "profile-panel") { closeProfile(); return; }
    if (e.target.closest("[data-goto-meet],[data-goto-crew]")) closeProfile();
  }, true);

  /* ---------------- Media people + album links after meets (update 34, behind MEDIA_ON) ---------------- */
  var MEDIA_KINDS = [["photo", "Photo"], ["video", "Video"], ["drone", "Drone"], ["reels", "Reels"]];
  function mediaKindsLabel(kinds) {
    return MEDIA_KINDS.filter(function (k) { return (kinds || []).indexOf(k[0]) > -1; }).map(function (k) { return k[1]; }).join(", ");
  }
  function albumSite(u) {
    var h = ""; try { h = new URL(u).hostname.toLowerCase(); } catch (e) { return "Album"; }
    if (/(^|\.)(facebook\.com|fb\.com|fb\.watch)$/.test(h)) return "Facebook";
    if (/(^|\.)instagram\.com$/.test(h)) return "Instagram";
    if (/(^|\.)drive\.google\.com$/.test(h)) return "Google Drive";
    if (/(^|\.)(photos\.google\.com|photos\.app\.goo\.gl)$/.test(h)) return "Google Photos";
    if (/(^|\.)(youtube\.com|youtu\.be)$/.test(h)) return "YouTube";
    if (/(^|\.)tiktok\.com$/.test(h)) return "TikTok";
    return "Album";
  }
  // "Book" button for media: a direct chat link worked out from their own social links (no extra field to fill in).
  // Facebook page/profile -> Messenger (m.me), otherwise Instagram -> IG DM (ig.me). Share/group links can't be turned into a chat.
  function bookLink(links) {
    var fb = "", ig = "", fbPage = "";
    (links || []).forEach(function (raw) {
      var u; try { u = new URL(raw); } catch (e) { return; }
      var h = u.hostname.toLowerCase().replace(/^(www|m|web|mobile)\./, ""), parts = u.pathname.split("/").filter(Boolean);
      if (!fbPage && /^(facebook\.com|fb\.com|fb\.me)$/.test(h)) fbPage = raw;   // e.g. a facebook.com/share/… link: opens their page
      if (!fb && /^(facebook\.com|fb\.com)$/.test(h)) {
        if (parts[0] === "profile.php" && /^\d+$/.test(u.searchParams.get("id") || "")) fb = u.searchParams.get("id");
        else if (parts[0] === "people" && /^\d+$/.test(parts[2] || "")) fb = parts[2];
        else if (parts.length && /^[A-Za-z0-9.]{3,80}$/.test(parts[0]) && !/^(share|groups|events|watch|reel|photo|photos|story\.php|permalink\.php|pages|p|hashtag|marketplace)$/i.test(parts[0])) fb = parts[0];
      }
      if (!ig && h === "instagram.com" && parts.length && /^[A-Za-z0-9._]{1,30}$/.test(parts[0]) && !/^(p|reel|reels|stories|explore|tv)$/i.test(parts[0])) ig = parts[0];
    });
    if (fb) return { url: "https://m.me/" + encodeURIComponent(fb), via: "Messenger" };
    if (ig) return { url: "https://ig.me/m/" + encodeURIComponent(ig), via: "Instagram" };
    if (fbPage) return { url: fbPage, via: "Facebook (tap Message on their page)" };
    return null;
  }
  function bookBtn(links, cls) {
    var b = bookLink(links);
    return b ? "<a class='btn sm btn-accent book-btn " + (cls || "") + "' href='" + esc(b.url) + "' target='_blank' rel='noopener' title='Message them on " + b.via + " to book'><svg class='book-ic' viewBox='0 0 24 24' aria-hidden='true'><path d='M12 3C6.5 3 2 6.9 2 11.7c0 2.6 1.3 4.9 3.4 6.5L4.6 22l4.2-2.3c1 .3 2.1.4 3.2.4 5.5 0 10-3.9 10-8.7S17.5 3 12 3Z'/></svg>Book</a>" : "";
  }
  // Media tab: one small read when the tab is first opened (names, areas, links, 160 px avatars)
  var MEDIALIST = null, mediaKind = "";
  var MEDIA_TOOLS_AT = 10;   // show the Photo/Video/Drone/Reels chips and search once this many media are listed
  function loadMedia() {
    if (!MEDIA_ON || !BE || !BE.mediaList) return;
    if (MEDIALIST) { renderMedia(); return; }
    $("#media-list").innerHTML = "<li class='muted small'>Loading…</li>";
    BE.mediaList().then(function (r) {
      if (!r.ok) throw new Error(r.error);
      MEDIALIST = r.items; renderMedia();
    }).catch(function (e) { $("#media-list").innerHTML = "<li class='muted small'>Couldn't load: " + esc(e.message || "") + "</li>"; });
  }
  function mediaArea(a) {   // drop links typed into the area box; "pampanga, metro manila" -> "Pampanga, Metro Manila"
    a = String(a || "").split(/[,·]/).map(function (x) { return x.trim(); })
      .filter(function (x) { return x && !/https?:|www\.|\.(com|net|ph|me)\b|\//i.test(x); }).join(", ");
    return a === a.toLowerCase() ? a.replace(/\b[a-z]/g, function (ch) { return ch.toUpperCase(); }) : a;
  }
  function renderMedia() {
    // filters + search only once the list is big enough to need them (early on: just show everyone)
    var showTools = !!MEDIALIST && MEDIALIST.length >= MEDIA_TOOLS_AT;
    $("#media-filters").hidden = !showTools; $("#media-search").hidden = !showTools;
    var q = showTools ? ($("#media-search").value || "").trim().toLowerCase() : "", kind = showTools ? mediaKind : "";
    var list = (MEDIALIST || []).filter(function (m) {
      return (!kind || m.kinds.indexOf(kind) > -1) && (!q || (m.name + " " + m.media_name + " " + m.area).toLowerCase().indexOf(q) > -1);
    });
    $("#media-count").textContent = MEDIALIST && MEDIALIST.length ? MEDIALIST.length : "";
    $("#media-list").innerHTML = list.length ? list.map(function (m) {
      // Dec 21: cleaner row — name, what they shoot · area, small icons; Book on the right
      return "<li class='media-row'><a href='#' class='media-av' data-profile='" + esc(m.id) + "'>" + mavHtml("", m.avatar, m.name, m.look) + "</a>" +
        "<div class='media-mid'><a href='#' class='media-who' data-profile='" + esc(m.id) + "'><b>" + pnameHtml(m.media_name || m.name || "Media", m.look) + "</b>" +
        "<small>" + esc([mediaKindsLabel(m.kinds), mediaArea(m.area)].filter(Boolean).join(" · ")) + "</small></a>" + socialRow(m.links, m.media_name || m.name, true) + "</div>" +
        bookBtn(m.links) + "</li>";
    }).join("") : "<li class='muted small'>" + (MEDIALIST && MEDIALIST.length ? "No one matches." :
      "No featured media yet.") + "</li>";
    $("#media-list").innerHTML += "<li class='muted small media-hint'>Featured media are reviewed by Street Archive. Shoot meets? Apply in Edit profile → 📷 Apply as media.</li>";
  }
  if (MEDIA_ON && $("#tab-media")) {
    $("#media-search").addEventListener("input", renderMedia);
    $$("#media-filters .chip").forEach(function (c) {
      c.onclick = function () {
        mediaKind = c.dataset.k || "";
        $$("#media-filters .chip").forEach(function (x) { x.classList.toggle("active", x === c); });
        renderMedia();
      };
    });
  }
  document.addEventListener("click", function (e) {   // approved media: stop being listed
    var b = e.target.closest("[data-media-leave]"); if (!b) return;
    e.preventDefault();
    if (!b.classList.contains("confirm")) { b.classList.add("confirm"); b.textContent = "Tap again to stop being listed";
      setTimeout(function () { if (b.isConnected) { b.classList.remove("confirm"); b.textContent = "Stop being listed as media"; } }, 4000); return; }
    b.disabled = true;
    api({ action: "media_leave" }).then(function (r) {
      if (!r.ok) throw new Error(r.error);
      toast("You're no longer listed as media"); if (MYBASICS) MYBASICS.media = false; MEDIALIST = null; openProfile(profileId);
    }).catch(function (err) { b.disabled = false; toast("Couldn't change it", err.message); });
  });
  // profile edit: show the media fields only when the switch is on
  document.addEventListener("change", function (e) {
    if (e.target && e.target.name === "media_request" && e.target.closest("#prof-form")) {
      var box = e.target.closest(".media-edit").querySelector(".media-fields"); if (box) box.hidden = !e.target.checked;
    }
  });

  // Album links on a meet: shown once the meet has started (loaded per meet, only when its card is opened)
  var ALBUMS = {}, albumsLoading = {};
  function albumBlock(e) {
    if (!MEDIA_ON || !BE || !BE.albums || e._src !== "sheet" || e.startD > Date.now()) return "";
    var id = e.id;
    if (!ALBUMS[id] && !albumsLoading[id]) setTimeout(function () { loadAlbums(id); }, 0);
    return "<div class='albums' data-albums-for='" + esc(id) + "'>" + albumInner(e) + "</div>";
  }
  function loadAlbums(id) {
    albumsLoading[id] = BE.albums({ meet_id: id }).then(function (r) {
      delete albumsLoading[id];
      if (!r.ok) return;
      ALBUMS[id] = r.items; refreshAlbums(id);
    }, function () { delete albumsLoading[id]; });
  }
  function refreshAlbums(id) {
    var e = eventById[id]; if (!e) return;
    document.querySelectorAll("[data-albums-for='" + id + "']").forEach(function (el) { el.innerHTML = albumInner(e); });
  }
  function canAddAlbum(e) {
    if (!authValid() || !auth) return false;
    if (e.by_id === auth.id) return true;
    if (!(MYBASICS && MYBASICS.media)) return false;
    // update-79: media who pulled up, or any public meet that started within the last 30 days
    return MYRSVP[e.id] !== undefined || (e.visibility !== "crew" && e.startD && e.startD.getTime() > Date.now() - 30 * 864e5);
  }
  function albumInner(e) {
    var items = ALBUMS[e.id], me = auth && authValid() ? auth.id : "";
    if (!items) return "";
    var mine = items.filter(function (a) { return a.user_id === me; })[0];
    var h = items.length ? "<div class='muted small'>📸 Albums</div><div class='album-btns'>" + items.map(function (a) {
      var del = me && (a.user_id === me || e.by_id === me || ROLE.admin);
      return "<span class='album-btn'><a class='btn sm' href='" + esc(safeUrl(a.url)) + "' target='_blank' rel='noopener'>📷 " + esc(a.name) + "'s album · " + esc(albumSite(a.url)) + "</a>" +
        (del ? "<button type='button' class='album-x' data-album-del='" + esc(a.id) + "' data-meet='" + esc(e.id) + "' title='Remove this album'>✕</button>" : "") + "</span>";
    }).join("") + "</div>" : "";
    if (canAddAlbum(e) && items.length < 20)
      h += "<button type='button' class='btn sm album-add' data-album-add='" + esc(e.id) + "'>" + (mine ? "✏️ Change your album link" : "📸 Add your album link") + "</button>";
    return h;
  }
  document.addEventListener("click", function (ev) {
    var add = ev.target.closest("[data-album-add]"), save = ev.target.closest("[data-album-save]"), del = ev.target.closest("[data-album-del]");
    if (!add && !save && !del) return;
    ev.preventDefault(); ev.stopPropagation();
    if (add) {
      var id = add.dataset.albumAdd, mine = (ALBUMS[id] || []).filter(function (a) { return auth && a.user_id === auth.id; })[0];
      add.outerHTML = "<div class='album-form'><input type='url' maxlength='300' placeholder='Paste your FB / IG / Drive / YouTube / TikTok album link' value='" + esc(mine ? mine.url : "") + "'>" +
        "<button type='button' class='btn sm btn-accent' data-album-save='" + esc(id) + "'>Save</button></div>";
      return;
    }
    if (save) {
      var mid = save.dataset.albumSave, inp = save.parentNode.querySelector("input");
      save.disabled = true; save.textContent = "Saving…";
      api({ action: "album_save", meet_id: mid, url: inp.value }).then(function (r) {
        if (!r.ok) throw new Error(r.error);
        toast("Album added 📸"); delete ALBUMS[mid]; loadAlbums(mid); albumNAt = 0; loadAlbumN();
      }).catch(function (err) { save.disabled = false; save.textContent = "Save"; toast("Couldn't save", err.message); });
      return;
    }
    if (!del.classList.contains("confirm")) {   // tap twice to remove
      del.classList.add("confirm"); del.textContent = "Remove?";
      setTimeout(function () { if (del.isConnected) { del.classList.remove("confirm"); del.textContent = "✕"; } }, 4000);
      return;
    }
    var meetId = del.dataset.meet;
    api({ action: "album_delete", id: del.dataset.albumDel }).then(function (r) {
      if (!r.ok) throw new Error(r.error);
      toast("Album removed"); delete ALBUMS[meetId]; loadAlbums(meetId); albumNAt = 0; loadAlbumN();
    }).catch(function (err) { toast("Couldn't remove", err.message); });
  });

  // edit profile (inline form)
  document.addEventListener("click", function (e) {
    var ed = e.target.closest("[data-prof-edit]"), sv = e.target.closest("[data-prof-save]"), cn = e.target.closest("[data-prof-cancel]");
    if (!ed && !sv && !cn) return;
    e.preventDefault();
    if (cn) { openProfile(profileId); return; }
    if (ed) {
      var cur = JSON.parse($("#profile-body").dataset.json || "{}");
      avatarChoice = { blob: null, url: cur.avatar || "", old: cur.avatar || "", changed: false };
      var gpic = auth && auth.googlePicture;
      $("#profile-body").innerHTML = "<form id='prof-form' class='prof-form'>" +
        "<div class='avatar-edit'><span class='mav lg' id='avatar-preview'>" + avatarHtml(cur.avatar, cur.name) + "</span><div>" +
        "<label class='btn sm avatar-pick'>📷 Change photo<input id='avatar-file' type='file' accept='image/*' hidden></label>" +
        (gpic ? "<button type='button' class='btn sm' data-avatar-google>Use my Google photo</button>" : "") +
        "<div id='avatar-note' class='muted small'>Square photos look best — we'll crop it for you.</div></div></div>" +
        "<label>Name<input name='name' maxlength='40' value='" + esc(cur.name || "") + "'></label>" +
        "<label>Bio <span class='muted'>(optional)</span><textarea name='bio' rows='3' maxlength='300' placeholder='Your build, your crew, what you drive…'>" + esc(cur.bio || "") + "</textarea></label>" +
        "<label>Socials <span class='muted'>(up to 3 — Instagram, FB, TikTok…)</span>" +
        [0, 1, 2].map(function (i) { var l = (cur.links || [])[i] || (i === 0 ? cur.link || "" : "");
          return "<input name='link" + (i + 1) + "' maxlength='200' class='" + (i ? "link-more" : "") + "' placeholder='" + ["@yourhandle or https://…", "https://facebook.com/… (optional)", "https://tiktok.com/@… (optional)"][i] + "' value='" + esc(l) + "'>"; }).join("") + "</label>" +
        (MEDIA_ON ? "<fieldset class='media-edit'>" + (cur.media
            ? (cur.media_hidden ? "<div class='media-status'>📷 You're approved as media. You can add album links to meets. You'll show in the Media tab once you're featured.</div>"
                               : "<div class='media-status'>📷 You're a featured media person</div>")
            : (cur.media_request ? "<div class='media-status wait'>⏳ Your media application is waiting for review</div>" : "") +
              "<label class='media-switch'><input type='checkbox' name='media_request'" + (cur.media_request ? " checked" : "") + "> 📷 Apply as media (I shoot meets)</label>") +
          "<div class='media-fields'" + (cur.media || cur.media_request ? "" : " hidden") + ">" +
          "<label>Media page name <span class='muted'>(optional — e.g. your FB/IG page)</span><input name='media_name' maxlength='40' placeholder='e.g. Cheeky Minute, Afro.Visuals, Otousan' value='" + esc(cur.media_name || "") + "'></label>" +
          "<label>Area <span class='muted'>(where you're based / usually shoot)</span><input name='media_area' maxlength='60' list='ph-areas' autocomplete='off' placeholder='Pick a city or province, e.g. Tarlac City, Tarlac' value='" + esc(cur.media_area || "") + "'></label>" +
          "<div class='muted small'>What you shoot</div><div class='chips media-kinds'>" + MEDIA_KINDS.map(function (k) {
            return "<label class='chip chip-check'><input type='checkbox' name='media_kind' value='" + k[0] + "'" + ((cur.media_kinds || []).indexOf(k[0]) > -1 ? " checked" : "") + "><span>" + k[1] + "</span></label>";
          }).join("") + "</div><p class='muted small'>" + (cur.media ? (cur.media_hidden ? "You can add your album link to any public meet up to 30 days after it." : "Your socials above are shown in the Media tab. You can add your album link to any public meet up to 30 days after it.") :
            "Media are reviewed by Street Archive before they're listed. Add your socials above so we can see your work.") + "</p>" +
          (cur.media ? "<button type='button' class='btn sm media-leave' data-media-leave>Stop being listed as media</button>" : "") + "</div></fieldset>" : "") +
        "<p class='muted small'>Your email is never shown.</p>" +
        "<div class='modal-actions'><button type='button' class='btn' data-prof-cancel>Cancel</button><button type='button' class='btn btn-accent' data-prof-save>Save</button></div></form>";
      return;
    }
    var f = $("#prof-form"); sv.disabled = true; sv.textContent = avatarChoice && avatarChoice.blob ? "Uploading photo…" : "Saving…";
    var up = avatarChoice && avatarChoice.blob ? api({ action: "upload_avatar", blob: avatarChoice.blob }) : Promise.resolve({ ok: true, url: avatarChoice ? avatarChoice.url : undefined });
    up.then(function (u) {
      if (!u.ok) throw new Error(u.error || "Photo upload failed");
      var d = { action: "save_profile", name: f.elements.name.value, bio: f.elements.bio.value,
                links: [f.elements.link1.value, f.elements.link2.value, f.elements.link3.value].filter(function (x) { return x.trim(); }) };
      if (avatarChoice && avatarChoice.changed) { d.avatar = u.url || ""; d.old_avatar = avatarChoice.old; }
      if (MEDIA_ON && f.elements.media_area) {
        d.media_request = f.elements.media_request ? f.elements.media_request.checked : null;   // null = already approved
        d.media_area = f.elements.media_area.value;
        d.media_name = f.elements.media_name.value;
        d.media_kinds = $$("#prof-form input[name=media_kind]:checked").map(function (i) { return i.value; });
      }
      return api(d).then(function (r) { return [r, d]; });
    }).then(function (rd) {
      var r = rd[0], d = rd[1];
      if (!r.ok) throw new Error(r.error);
      toast("Profile saved ✅");
      MYBASICS = { name: f.elements.name.value.trim(), avatar: d.avatar !== undefined ? d.avatar : (MYBASICS && MYBASICS.avatar) || "",
                   media: !!(MYBASICS && MYBASICS.media) };
      if (d.media_request !== undefined) MEDIALIST = null;
      if (d.media_request && !JSON.parse($("#profile-body").dataset.json || "{}").media_request) toast("Application sent 📷", "Street Archive will review it soon.");
      if (auth) { auth.name = MYBASICS.name; if (d.avatar !== undefined) auth.picture = d.avatar || auth.googlePicture || ""; renderAccount(); }
      avatarChoice = null;
      openProfile(profileId);
    }).catch(function (err) { sv.disabled = false; sv.textContent = "Save"; toast("Couldn't save", err.message); });
  });

  // ---- car form (add / edit) ----
  var carEditing = null, carBlob = null;
  function openCarForm(car) {
    carEditing = car || null; carBlob = null;
    var f = $("#car-form"); f.reset();
    $("#car-title").textContent = car ? "Edit ride" : "Add a ride";
    var vr = f.querySelector("[name=vehicle][value='" + (car && car.vehicle === "motorcycle" ? "motorcycle" : "car") + "']"); if (vr) vr.checked = true;
    if (car) ["year", "make", "model", "nickname", "kind", "mods"].forEach(function (k) { f.elements[k].value = k === "nickname" ? nickOf(car) : car[k] == null ? "" : car[k]; });
    var prev = $("#car-preview");
    prev.innerHTML = car && car.photo_url ? "<img src='" + esc(car.photo_url) + "' alt=''>" : "";
    $("#car-photo-note").textContent = car && car.photo_url ? "Pick a new photo, or adjust the current one." : "One photo — you'll frame it before it uploads.";
    $("#car-adjust").hidden = !(car && car.photo_url);
    // which crew garages it shows in (null = all of my crews)
    var mine = myMemberCrews(), sel = car && Array.isArray(car.crew_ids) ? car.crew_ids : null;
    $("#car-crews").hidden = !mine.length;
    $("#car-crew-list").innerHTML = mine.map(function (id) {
      var on = sel === null || sel.indexOf(id) > -1;
      return "<label class='chip chip-check'><input type='checkbox' name='car_crew' value='" + esc(id) + "'" + (on ? " checked" : "") + "><span>" + esc((crewById[id] || {}).name || id) + "</span></label>";
    }).join("");
    $("#car-panel").hidden = false;
  }
  // all of my crews ticked → null (also shows in crews I join later); otherwise the ticked list
  function carCrewIds() {
    var boxes = $$("#car-crew-list input[name=car_crew]");
    if (!boxes.length) return undefined;
    var on = boxes.filter(function (b) { return b.checked; }).map(function (b) { return b.value; });
    return on.length === boxes.length ? null : on;
  }
  function closeCarForm() { $("#car-panel").hidden = true; carEditing = null; carBlob = null; }
  /* ---------------- photo cropper: pick the part of the photo to show ---------------- */
  // src: a File from the phone, or the address of a photo already uploaded.
  // opt: { aspect: width/height, width: output px, round: show a circle guide, maxKB, title }
  function loadImg(src) {
    return new Promise(function (resolve, reject) {
      var img = new Image(), u = typeof src === "string" ? src : URL.createObjectURL(src);
      if (typeof src === "string") img.crossOrigin = "anonymous";
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject(new Error(typeof src === "string" ? "Couldn't open that photo — pick it again from your phone." : "That file doesn't look like a photo (try a JPG or PNG).")); };
      img.src = u;
    });
  }
  function cropImage(src, opt) {
    return loadImg(src).then(function (img) {
      return new Promise(function (resolve, reject) {
        var panel = $("#crop-panel"), stage = $("#crop-stage"), el = $("#crop-img"), zoom = $("#crop-zoom");
        var IW = img.naturalWidth, IH = img.naturalHeight, W = 0, H = 0, base = 1, s = 1, x = 0, y = 0, pts = {};
        stage.style.setProperty("--ar", opt.aspect); stage.classList.toggle("crop-round", !!opt.round);
        $("#crop-title").textContent = opt.title || "Adjust photo";
        el.src = img.src; panel.hidden = false;
        function layout() { W = stage.clientWidth; H = stage.clientHeight; base = Math.max(W / IW, H / IH); }
        function draw() {
          var w = IW * base * s, h = IH * base * s;
          x = Math.min(0, Math.max(W - w, x)); y = Math.min(0, Math.max(H - h, y));   // the photo always fills the frame
          el.style.width = w + "px"; el.style.height = h + "px"; el.style.transform = "translate(" + x + "px," + y + "px)";
        }
        function zoomTo(ns, cx, cy) {
          ns = Math.max(1, Math.min(4, ns));
          if (cx == null) { cx = W / 2; cy = H / 2; }
          x = cx - (cx - x) * ns / s; y = cy - (cy - y) * ns / s; s = ns; zoom.value = s; draw();
        }
        requestAnimationFrame(function () { layout(); s = 1; zoom.value = 1; x = (W - IW * base) / 2; y = (H - IH * base) / 2; draw(); });
        function down(e) { try { stage.setPointerCapture(e.pointerId); } catch (x) {} pts[e.pointerId] = { x: e.clientX, y: e.clientY }; }
        function move(e) {
          var p = pts[e.pointerId]; if (!p) return;
          var ids = Object.keys(pts);
          if (ids.length === 1) { x += e.clientX - p.x; y += e.clientY - p.y; draw(); }
          else if (ids.length === 2) {
            var o = pts[ids[0] == e.pointerId ? ids[1] : ids[0]], r = stage.getBoundingClientRect();
            var d0 = Math.hypot(p.x - o.x, p.y - o.y), d1 = Math.hypot(e.clientX - o.x, e.clientY - o.y);
            if (d0 > 0) zoomTo(s * d1 / d0, (e.clientX + o.x) / 2 - r.left, (e.clientY + o.y) / 2 - r.top);
          }
          pts[e.pointerId] = { x: e.clientX, y: e.clientY };
        }
        function up(e) { delete pts[e.pointerId]; }
        function wheel(e) { e.preventDefault(); var r = stage.getBoundingClientRect(); zoomTo(s * (e.deltaY < 0 ? 1.1 : 1 / 1.1), e.clientX - r.left, e.clientY - r.top); }
        function slide() { zoomTo(+zoom.value); }
        function resize() { var fx = -x / (IW * base * s), fy = -y / (IH * base * s); layout(); x = -fx * IW * base * s; y = -fy * IH * base * s; draw(); }
        stage.addEventListener("pointerdown", down); stage.addEventListener("pointermove", move);
        stage.addEventListener("pointerup", up); stage.addEventListener("pointercancel", up);
        stage.addEventListener("wheel", wheel, { passive: false }); zoom.addEventListener("input", slide); window.addEventListener("resize", resize);
        function finish(ok) {
          stage.removeEventListener("pointerdown", down); stage.removeEventListener("pointermove", move);
          stage.removeEventListener("pointerup", up); stage.removeEventListener("pointercancel", up);
          stage.removeEventListener("wheel", wheel); zoom.removeEventListener("input", slide); window.removeEventListener("resize", resize);
          panel.hidden = true; $("[data-crop-ok]").onclick = $("[data-crop-cancel]").onclick = null;
          if (!ok) { el.removeAttribute("src"); return resolve(null); }
          var k = base * s, sx = -x / k, sy = -y / k, sw = W / k, sh = H / k;
          var outW = Math.max(1, Math.round(Math.min(opt.width, sw))), outH = Math.max(1, Math.round(outW / opt.aspect));
          (function encode(w, h, q) {
            var c = document.createElement("canvas"); c.width = w; c.height = h;
            var g = c.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
            try {
              c.toBlob(function (b) {
                if (!b) return reject(new Error("Couldn't read that photo."));
                if (b.size > (opt.maxKB || 450) * 1024 && w > 200) return q > 0.55 ? encode(w, h, q - 0.1) : encode(Math.round(w * 0.8), Math.round(h * 0.8), q);
                el.removeAttribute("src"); resolve(b);
              }, "image/jpeg", q);
            } catch (err) { el.removeAttribute("src"); reject(new Error("Couldn't edit that photo here — pick it again from your phone.")); }
          })(outW, outH, 0.86);
        }
        $("[data-crop-ok]").onclick = function () { finish(true); };
        $("[data-crop-cancel]").onclick = function () { finish(false); };
      });
    });
  }
  var CROP_CAR = { aspect: 16 / 10, width: 1280, maxKB: 450, title: "Frame your ride" };
  var CROP_AVATAR = { aspect: 1, width: 400, round: true, maxKB: 280, title: "Adjust your photo" };
  var CROP_LOGO = { aspect: 1, width: 400, round: true, maxKB: 280, title: "Adjust the crew logo" };
  var CROP_SHOP = { aspect: 16 / 10, width: 960, maxKB: 260, title: "Frame the shop photo" };

  // shrink a photo on the device: max 1280 px, JPEG, under ~450 KB
  function shrinkImage(file) {
    return new Promise(function (resolve, reject) {
      var img = new Image(), u = URL.createObjectURL(file);
      img.onload = function () {
        URL.revokeObjectURL(u);
        var max = 1280, w = img.naturalWidth, h = img.naturalHeight;
        function attempt(maxSide, q) {
          var k = Math.min(1, maxSide / Math.max(w, h)), c = document.createElement("canvas");
          c.width = Math.round(w * k); c.height = Math.round(h * k);
          c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
          c.toBlob(function (b) {
            if (!b) return reject(new Error("Couldn't read that photo."));
            if (b.size > 450 * 1024 && (q > 0.5 || maxSide > 800)) return attempt(q > 0.5 ? maxSide : Math.round(maxSide * 0.8), q > 0.5 ? q - 0.1 : q);
            resolve(b);
          }, "image/jpeg", q);
        }
        attempt(max, 0.82);
      };
      img.onerror = function () { URL.revokeObjectURL(u); reject(new Error("That file doesn't look like a photo (try a JPG or PNG).")); };
      img.src = u;
    });
  }
  function useCarCrop(src) {
    $("#car-photo-note").textContent = "Opening photo…";
    return cropImage(src, CROP_CAR).then(function (b) {
      if (!b) { $("#car-photo-note").textContent = carBlob ? "New photo ready — tap Save" : (carEditing && carEditing.photo_url ? "Pick a new photo, or adjust the current one." : "One photo — you'll frame it before it uploads."); return; }
      carBlob = b;
      $("#car-preview").innerHTML = "<img src='" + URL.createObjectURL(b) + "' alt=''>";
      $("#car-photo-note").textContent = "Ready · " + Math.round(b.size / 1024) + " KB — tap Save";
    }).catch(function (e) { $("#car-photo-note").textContent = e.message; });
  }
  $("#car-photo").addEventListener("change", function () {
    var file = this.files && this.files[0], input = this; if (!file) return;
    useCarCrop(file).then(function () { input.value = ""; });
  });
  $("#car-adjust").onclick = function () { if (carEditing && carEditing.photo_url) useCarCrop(carEditing.photo_url); };
  $("#car-form").addEventListener("submit", function (e) {
    e.preventDefault();
    var f = this, btn = $("#car-save");
    if (!f.elements.make.value.trim()) { toast("Add the make", "e.g. Honda, Toyota, Mitsubishi"); return; }
    btn.disabled = true; btn.textContent = carBlob ? "Uploading photo…" : "Saving…";
    var up = carBlob ? api({ action: "upload_car_photo", blob: carBlob }) : Promise.resolve({ ok: true, url: carEditing ? carEditing.photo_url : "" });
    up.then(function (r) {
      if (!r.ok) throw new Error(r.error || "Photo upload failed");
      btn.textContent = "Saving…";
      return api({ action: "save_car", id: carEditing && carEditing.id, year: f.elements.year.value, make: f.elements.make.value, model: f.elements.model.value,
                   nickname: f.elements.nickname.value, kind: f.elements.kind.value, mods: f.elements.mods.value,
                   vehicle: (f.querySelector("[name=vehicle]:checked") || {}).value || "car",
                   crew_ids: carCrewIds(),
                   photo_url: r.url || "", old_photo: carEditing ? carEditing.photo_url : "" });
    }).then(function (r) {
      if (!r.ok) throw new Error(r.error);
      var moto = (f.querySelector("[name=vehicle]:checked") || {}).value === "motorcycle";
      toast(carEditing ? "Ride updated ✅" : "Added to your garage " + (moto ? "🏍️" : "🚗"));
      closeCarForm(); MYCARS = null; openProfile(auth && auth.id);
    }).catch(function (err) { toast("Couldn't save", err.message); })
      .then(function () { btn.disabled = false; btn.textContent = "Save"; });
  });
  document.addEventListener("click", function (e) {
    var nw = e.target.closest("[data-car-new]"), ed = e.target.closest("[data-car-edit]"), dl = e.target.closest("[data-car-del]"), cl = e.target.closest("[data-car-close]");
    if (!nw && !ed && !dl && !cl) return;
    e.preventDefault();
    if (cl) { closeCarForm(); return; }
    if (nw) { openCarForm(null); return; }
    var id = (ed || dl).dataset.carEdit || (ed || dl).dataset.carDel;
    var car = (MYCARS || []).filter(function (c) { return c.id === id; })[0];
    if (ed) { if (car) { openCarForm(car); if (ed.dataset.carPhoto) $("#car-photo").click(); } return; }   // "Add a photo": straight to the photo picker
    if (!dl.classList.contains("confirm")) {
      dl.classList.add("confirm"); dl.textContent = "Tap again";
      setTimeout(function () { if (dl.isConnected) { dl.classList.remove("confirm"); dl.textContent = "Remove"; } }, 4000);
      return;
    }
    dl.disabled = true;
    api({ action: "delete_car", id: id }).then(function (r) {
      if (!r.ok) throw new Error(r.error);
      toast("Removed from your garage"); MYCARS = null; openProfile(auth && auth.id);
    }).catch(function (err) { dl.disabled = false; toast("Couldn't remove", err.message); });
  });
  if (AUTH_ON) {
    $$("[data-profile-close]").forEach(function (b) { b.onclick = closeProfile; });
    $("#profile-back").onclick = navBack;
    $("#car-panel").addEventListener("click", function (e) { if (e.target.id === "car-panel") closeCarForm(); });
    $("#acct-profile").onclick = function () { openProfile(auth && auth.id); };
    BE.ready.then(loadMyRsvps);
    BE.ready.then(loadMyBasics);
    BE.ready.then(checkPush);
    BE.ready.then(loadMyPlaces);
    BE.ready.then(loadMyFollows);   // returning signed-in users: follow list + Feed dot (Dec 6 fix)
    BE.ready.then(function () { loadAlerts(); });   // Jan 1 QA fix: returning signed-in users never got the "📍 Meet alerts" button (only ran on sign-in)
  }

  /* ---------------- profile photo: crop to a square on the phone, upload ---------------- */
  var avatarChoice = null;   // { blob, url, old, changed } while editing your profile
  function avatarHtml(url, name) { return url ? "<img src='" + esc(thumb(url)) + "' alt='' referrerpolicy='no-referrer'>" : "<b>" + esc(initials(name || "?")) + "</b>"; }
  function squareImage(file, size) {
    return new Promise(function (resolve, reject) {
      var img = new Image(), u = URL.createObjectURL(file);
      img.onload = function () {
        URL.revokeObjectURL(u);
        var s = Math.min(img.naturalWidth, img.naturalHeight), c = document.createElement("canvas");
        c.width = c.height = size;
        c.getContext("2d").drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, size, size);
        c.toBlob(function (b) { b ? resolve(b) : reject(new Error("Couldn't read that photo.")); }, "image/jpeg", 0.85);
      };
      img.onerror = function () { URL.revokeObjectURL(u); reject(new Error("That file doesn't look like a photo (try a JPG or PNG).")); };
      img.src = u;
    });
  }
  /* ---------------- crew logo upload ---------------- */
  var logoChoice = null;   // { blob } = a new logo picked but not uploaded yet (uploads when the form is saved)
  function renderLogoPreview() {
    var el = $("#logo-preview"); if (!el || !form) return;
    var v = (form.elements.logo.value || "").trim();
    var src = logoChoice && logoChoice.blob ? URL.createObjectURL(logoChoice.blob) : (v ? (/^https?:/i.test(v) ? v : "club_logos/" + v) : "");
    el.innerHTML = src ? "<img src='" + esc(src) + "' alt=''>" : "<b>" + esc(initials(form.elements.name.value || "?")) + "</b>";
    $("#logo-clear").hidden = !src;
  }
  document.addEventListener("change", function (e) {
    if (e.target.id !== "logo-file") return;
    var file = e.target.files && e.target.files[0]; if (!file) return;
    $("#logo-note").textContent = "Opening logo…";
    cropImage(file, CROP_LOGO).then(function (b) {
      e.target.value = "";
      if (!b) { $("#logo-note").textContent = "Crew logo — square images look best."; return; }
      logoChoice = { blob: b }; renderLogoPreview();
      $("#logo-note").textContent = "New logo ready · " + Math.round(b.size / 1024) + " KB — it uploads when you save";
    }).catch(function (err) { e.target.value = ""; $("#logo-note").textContent = err.message; });
  });
  document.addEventListener("click", function (e) {
    if (!e.target.closest("#logo-clear")) return;
    logoChoice = null; form.elements.logo.value = ""; renderLogoPreview();
    $("#logo-note").textContent = "No logo — your crew's initials show instead.";
  });
  document.addEventListener("input", function (e) { if (e.target.name === "name" && e.target.form === form) renderLogoPreview(); });
  document.addEventListener("reset", function (e) { if (e.target === form) { logoChoice = null; setTimeout(renderLogoPreview, 0); } }, true);

  /* ---------------- shop photo upload ---------------- */
  var shopChoice = null;   // { blob } = a new shop photo picked but not uploaded yet (uploads when the form is saved)
  var SHOP_NOTE = "Optional — storefront or logo, we'll help you frame it.";
  function renderShopPhoto() {
    var el = $("#pphoto-preview"); if (!el || !form) return;
    var v = (form.elements.pphoto.value || "").trim();
    var src = shopChoice && shopChoice.blob ? URL.createObjectURL(shopChoice.blob) : (/^https:/i.test(v) ? v : "");
    el.innerHTML = src ? "<img src='" + esc(src) + "' alt=''>" : "<span>🏪</span>";
    $("#pphoto-clear").hidden = !src;
  }
  document.addEventListener("change", function (e) {
    if (e.target.id !== "pphoto-file") return;
    var file = e.target.files && e.target.files[0]; if (!file) return;
    $("#pphoto-note").textContent = "Opening photo…";
    cropImage(file, CROP_SHOP).then(function (b) {
      e.target.value = "";
      if (!b) { $("#pphoto-note").textContent = SHOP_NOTE; return; }
      shopChoice = { blob: b }; renderShopPhoto();
      $("#pphoto-note").textContent = "Photo ready · " + Math.round(b.size / 1024) + " KB — it uploads when you submit";
    }).catch(function (err) { e.target.value = ""; $("#pphoto-note").textContent = err.message; });
  });
  document.addEventListener("click", function (e) {
    if (!e.target.closest("#pphoto-clear")) return;
    shopChoice = null; form.elements.pphoto.value = ""; renderShopPhoto();
    $("#pphoto-note").textContent = "No photo — the shop's type icon shows instead.";
  });
  document.addEventListener("reset", function (e) { if (e.target === form) { shopChoice = null; setTimeout(function () { renderShopPhoto(); var n = $("#pphoto-note"); if (n) n.textContent = SHOP_NOTE; }, 0); } }, true);

  /* ---------------- phone notifications (web push) ---------------- */
  var PUSH_KEY = (CFG.vapidPublicKey || "").trim();
  var IS_IOS = /iPad|iPhone|iPod/.test(navigator.userAgent || "") || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  var IS_STANDALONE = (window.matchMedia && matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true;
  var pushOn = false, pushChecked = false;
  function pushSupported() { return !!PUSH_KEY && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window; }
  function runsAnything() { return !!ROLE.admin || Object.keys(MY).some(runsCrew); }
  function b64ToBytes(s) {
    s = s.replace(/-/g, "+").replace(/_/g, "/"); s += "===".slice((s.length + 3) % 4);
    var raw = atob(s), a = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) a[i] = raw.charCodeAt(i);
    return a;
  }
  function pushSub() {
    return navigator.serviceWorker.ready.then(function (reg) {
      return reg.pushManager.getSubscription().then(function (s) { return { reg: reg, sub: s }; });
    });
  }
  function savePushSub(sub) {
    var j = sub.toJSON();
    return api({ action: "push_save", endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth });
  }
  function refreshPushButton() {
    var b = $("#acct-push"); if (!b) return;
    var show = AUTH_ON && authValid() && !!PUSH_KEY && (pushSupported() || IS_IOS);
    b.hidden = !show; if (!show) return;
    b.textContent = pushOn ? "🔔 Notifications on" : "🔕 Notifications off";
    b.title = pushOn ? "Tap to stop notifications on this device" : "Get a notification on this device when something needs you";
    b.classList.toggle("btn-accent", !pushOn && runsAnything());
  }
  // After sign-in: is this device already set up? (re-saving keeps it linked to whoever is signed in now)
  function checkPush() {
    pushOn = false; pushChecked = false;
    if (!pushSupported() || !authValid() || Notification.permission !== "granted") { pushChecked = true; refreshPushButton(); maybeAskPush(); return; }
    pushSub().then(function (x) { return x.sub ? savePushSub(x.sub).then(function (r) { return !!(r && r.ok); }) : false; })
      .then(function (on) { pushOn = on; }).catch(function () {})
      .then(function () { pushChecked = true; refreshPushButton(); maybeAskPush(); });
  }
  function enablePush() {
    hidePushAsk();
    if (IS_IOS && !IS_STANDALONE) { toast("Add Street Archive to your Home Screen first", "On iPhone, notifications only work in the installed app: tap Share → Add to Home Screen, open it from there, then turn them on.", 9000); return; }
    if (!pushSupported()) { toast("This browser can't show notifications", "Try Chrome, or the installed app."); return; }
    if (Notification.permission === "denied") { toast("Notifications are blocked", "Allow notifications for Street Archive in your phone's settings, then try again.", 9000); return; }
    Notification.requestPermission().then(function (p) {
      if (p !== "granted") throw new Error("Notifications weren't allowed.");
      return pushSub();
    }).then(function (x) {
      return x.sub || x.reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(PUSH_KEY) });
    }).then(savePushSub).then(function (r) {
      if (!r || !r.ok) throw new Error((r && r.error) || "Couldn't save");
      pushOn = true; refreshPushButton();
      toast("Notifications on 🔔", ROLE.admin ? "You'll get a ping here for join requests, posts waiting for approval and your meet reminders." : runsAnything() ? "You'll get a ping here when someone asks to join your crew, plus your meet reminders." : "You'll get a ping here for your meet reminders, and when you're accepted or your post is approved.", 6000);
      refreshAlertsStatus();
    }).catch(function (e) { toast("Couldn't turn on notifications", (e && e.message) || ""); });
  }
  function forgetPushDevice() {   // stop notifications for this account on this device
    if (!pushOn || !pushSupported()) return Promise.resolve();
    return pushSub().then(function (x) {
      if (!x.sub) return;
      return api({ action: "push_remove", endpoint: x.sub.endpoint }).catch(function () {}).then(function () { return x.sub.unsubscribe(); });
    }).catch(function () {}).then(function () { pushOn = false; refreshPushButton(); });
  }
  function maybeAskPush(why) {   // why: "join" / "post" = you're waiting on an answer
    if (!pushChecked || pushOn || !authValid() || !(why || runsAnything()) || !pushSupported() || (IS_IOS && !IS_STANDALONE)) return;
    if (Notification.permission === "denied" || (!why && Date.now() < store.get("pushAskSnooze", 0)) || $("#push-ask")) return;
    var el = document.createElement("div"); el.className = "toast"; el.id = "push-ask";
    el.innerHTML = "<b>Get notified on this device?</b><span class='muted'>" +
      (why === "join" ? "We'll ping you as soon as the crew accepts you." : why === "post" ? "We'll ping you as soon as it's approved and on the map." :
       why === "remind" ? "So your meet reminder reaches this phone even when the app is closed." : why === "alerts" ? "So new meets near you reach this phone." :
       ROLE.admin ? "When someone asks to join a crew or a post needs your approval." : "When someone asks to join your crew.") +
      "</span><div class='toast-btns'><button class='btn sm btn-accent' data-push-on>Turn on</button><button class='btn sm' data-push-later>Not now</button></div>";
    $("#toasts").appendChild(el);
  }
  function hidePushAsk() { var el = $("#push-ask"); if (el) el.remove(); }

  /* ---------------- meet alerts (new meets near me) + reminders that reach the phone ---------------- */
  var ALERTS = null, alertPoint = null;
  function loadAlerts() {
    var b = $("#acct-alerts"); if (b) b.hidden = !(AUTH_ON && authValid() && !!PUSH_KEY);
    if (!BE || !authValid()) { ALERTS = null; return; }
    api({ action: "alerts_get" }).then(function (r) {
      if (!r || !r.ok) return;
      ALERTS = r.alerts;
      // reminders saved on another phone show as "Reminder on" here too
      var rem = store.get("reminders", {}), changed = false;
      (r.reminders || []).forEach(function (id) { if (eventById[id] && !rem[id]) { rem[id] = { fired: false }; changed = true; } });
      if (changed) { store.set("reminders", rem); renderMeets(); }
      if (b) b.classList.toggle("btn-accent", !!(ALERTS && ALERTS.nearby));
    }).catch(function () {});
  }
  function refreshAlertsStatus() {
    var st = $("#alerts-status"); if (!st) return;
    st.innerHTML = pushOn ? "🔔 Notifications are on for this phone."
      : (IS_IOS && !IS_STANDALONE) ? "On iPhone, add Street Archive to your Home Screen first, then turn on notifications from there."
      : "🔕 Notifications are off on this phone. <a href='#' data-push-on>Turn them on</a> so alerts can reach you.";
  }
  function openAlerts() {
    $("#acct-menu").hidden = true;
    var a = ALERTS || {};
    $("#alerts-on").checked = ALERTS ? !!a.nearby : true;
    $("#alerts-area").value = a.area || "";
    $("#alerts-radius").value = String(a.radius_km || 30);
    alertPoint = ALERTS ? { lat: a.lat, lng: a.lng, area: a.area } : null;
    refreshAlertsStatus();
    var fp = $("#alerts-follow");
    if (fp) api({ action: "follow_pings_get" }).then(function (r) { if (r && r.ok) fp.checked = r.on; }).catch(function () {});
    var dg = $("#alerts-digest");
    if (dg) api({ action: "digest_pings_get" }).then(function (r) { if (r && r.ok) dg.checked = r.on; }).catch(function () {});
    $("#alerts-panel").hidden = false;
  }
  function areaPoint(area) {   // centre of a city / province, from the same search the map uses
    return new Promise(function (res) {
      setTimeout(function () { res(null); }, 9000);
      photon(area.replace(/, Metro Manila$/, ", Metro Manila, Philippines"), function (list) {
        var l = list || [], hit = l.filter(function (x) { return x.area; })[0] || l[0]; res(hit ? { lat: hit.lat, lng: hit.lng, area: area } : null);
      });
    });
  }
  document.addEventListener("change", function (e) {   // "Weekend digest" saves right away (update-55)
    if (!e.target.matches || !e.target.matches("#alerts-digest")) return;
    var on = e.target.checked;
    api({ action: "digest_pings_set", on: on }).then(function (r) {
      if (!r || !r.ok) throw new Error((r && r.error) || "Couldn't save");
      toast(on ? "Weekend digest: on" : "Weekend digest: off");
    }).catch(function (er) { e.target.checked = !on; toast("Couldn't save", er.message); });
  });
  document.addEventListener("change", function (e) {   // "Pings from people I follow" saves right away (update-45)
    if (!e.target.matches || !e.target.matches("#alerts-follow")) return;
    var on = e.target.checked;
    api({ action: "follow_pings_set", on: on }).then(function (r) {
      if (!r || !r.ok) throw new Error((r && r.error) || "Couldn't save");
      toast(on ? "Pings from people you follow: on" : "Pings from people you follow: off");
    }).catch(function (er) { e.target.checked = !on; toast("Couldn't save", er.message); });
  });
  document.addEventListener("click", function (e) {
    if (e.target.closest("#acct-alerts")) { openAlerts(); return; }
    if (e.target.closest("[data-alerts-close]") || e.target.id === "alerts-panel") { $("#alerts-panel").hidden = true; return; }
    if (e.target.closest("#alerts-here")) {
      if (!navigator.geolocation) { toast("Location isn't available on this device"); return; }
      $("#alerts-status").textContent = "Finding you…";
      navigator.geolocation.getCurrentPosition(function (p) {
        alertPoint = { lat: p.coords.latitude, lng: p.coords.longitude, area: "Near my location" };
        $("#alerts-area").value = "Near my location"; refreshAlertsStatus();
      }, function () { $("#alerts-status").textContent = "Couldn't get your location — type your area instead."; }, { timeout: 10000, maximumAge: 600000 });
      return;
    }
    if (e.target.closest("#alerts-save")) {
      var btn = $("#alerts-save"), typed = $("#alerts-area").value.trim(), on = $("#alerts-on").checked;
      var ready;
      if (alertPoint && typed === alertPoint.area) ready = Promise.resolve(alertPoint);
      else if (!typed) ready = Promise.resolve(on ? null : (alertPoint || { lat: 14.6, lng: 121, area: "" }));
      else {
        var ca = canonicalArea(typed);
        if (!ca) { toast("Pick your area from the list", "Start typing your city, municipality or province and choose it from the suggestions."); return; }
        $("#alerts-area").value = ca;
        ready = areaPoint(ca);
      }
      btn.disabled = true; btn.textContent = "Saving…";
      ready.then(function (pt) {
        if (!pt) throw new Error(typed ? "Couldn't find that area on the map — try the province, or use your location." : "Pick your area first.");
        return api({ action: "alerts_save", nearby: on, area: pt.area, lat: pt.lat, lng: pt.lng, radius_km: $("#alerts-radius").value }).then(function (r) {
          if (!r || !r.ok) throw new Error((r && r.error) || "Couldn't save");
          ALERTS = { nearby: on, area: pt.area, lat: pt.lat, lng: pt.lng, radius_km: +$("#alerts-radius").value };
          $("#acct-alerts").classList.toggle("btn-accent", on);
          $("#alerts-panel").hidden = true;
          toast(on ? "Meet alerts on 📍" : "Meet alerts off", on ? "New meets within " + ALERTS.radius_km + " km of " + (pt.area || "you") + " will ping this phone." : "", 5000);
          if (on && !pushOn) maybeAskPush("alerts");
        });
      }).catch(function (err) { toast("Couldn't save", err.message); })
        .then(function () { btn.disabled = false; btn.textContent = "Save"; });
    }
  });
  document.addEventListener("click", function (e) {
    if (e.target.closest("[data-push-on]")) enablePush();
    else if (e.target.closest("[data-push-later]")) { store.set("pushAskSnooze", Date.now() + 7 * 86400e3); hidePushAsk(); }
    else if (e.target.closest("#acct-push")) { if (pushOn) forgetPushDevice().then(function () { toast("Notifications off on this device"); }); else enablePush(); }
  });

  document.addEventListener("change", function (e) {
    if (e.target.id !== "avatar-file") return;
    var file = e.target.files && e.target.files[0]; if (!file || !avatarChoice) return;
    $("#avatar-note").textContent = "Opening photo…";
    cropImage(file, CROP_AVATAR).then(function (b) {
      e.target.value = "";
      if (!b) { $("#avatar-note").textContent = "Pick a photo — you'll frame it before it uploads."; return; }
      avatarChoice.blob = b; avatarChoice.changed = true;
      $("#avatar-preview").innerHTML = "<img src='" + URL.createObjectURL(b) + "' alt=''>";
      $("#avatar-note").textContent = "New photo ready · " + Math.round(b.size / 1024) + " KB — tap Save";
    }).catch(function (err) { $("#avatar-note").textContent = err.message; });
  });
  document.addEventListener("click", function (e) {
    var g = e.target.closest("[data-avatar-google]"); if (!g || !avatarChoice) return;
    e.preventDefault();
    avatarChoice.blob = null; avatarChoice.url = (auth && auth.googlePicture) || ""; avatarChoice.changed = true;
    $("#avatar-preview").innerHTML = avatarHtml(avatarChoice.url, auth && auth.name);
    $("#avatar-note").textContent = "Your Google photo — tap Save";
  });

  /* ---------------- extra turf locations: add / edit / remove ---------------- */
  var turfEditing = null, savedPicked = null;
  function turfMode(branch) {
    $$("#turf-panel .turf-only").forEach(function (el) { el.hidden = branch; });
    $$("#turf-panel .branch-only").forEach(function (el) { el.hidden = !branch; });
    $("#turf-desc").textContent = branch ? "Another location of this shop. It shows on the map with the same name and type — add its own phone or hours if they're different."
      : "Another spot your crew holds. It shows on the map with your crew's name and logo.";
    $("#turf-form").elements.area.required = branch;
  }
  function openBranchForm(placeId, b) {
    map.closePopup();
    turfEditing = { mode: "branch", place_id: placeId, id: b ? b.id : null };
    savedPicked = picked;
    picked = b ? b.coords.slice() : null;
    var f = $("#turf-form"); f.reset(); turfMode(true);
    f.elements.area.value = b ? b.area : ""; f.elements.phone.value = b ? b.phone : ""; f.elements.hours.value = b ? b.hours : "";
    $("#turf-title").textContent = (b ? "Edit branch" : "Add branch") + " · " + ((placeById[placeId] || {}).name || "");
    $("#turf-coords").textContent = picked ? picked.join(", ") : "No location yet";
    if (picked) setPin(picked, true);
    $("#turf-panel").hidden = false;
  }
  function fillTurfSize(crewId) {
    var id = crewId || (editing && editing.kind === "crew" ? editing.id : "");
    $$("[data-turf-size]").forEach(function (el) { el.innerHTML = id ? turfSizeText(MEMBERS_N[id] || 0, false, (crewById[id] || {}).fixedKm) : turfSizeText(0, true); });
  }
  function openTurfForm(crewId, turf) {
    turfEditing = { mode: "crew", crew_id: crewId, id: turf ? turf.id : null };
    turfMode(false);
    $("#crew-panel").hidden = true;
    savedPicked = picked;                      // don't disturb a half-filled post form
    picked = turf ? [num(turf.lat), num(turf.lng)] : null;
    var f = $("#turf-form"); f.reset();
    f.elements.area.value = turf ? turf.area || "" : "";
    f.elements.radius.value = turf ? num(turf.radius_km) : 3; fillTurfSize(crewId);
    $("#turf-title").textContent = (turf ? "Edit turf location" : "Add turf location") + " · " + ((crewById[crewId] || {}).name || "");
    $("#turf-coords").textContent = picked ? picked.join(", ") : "No location yet";
    if (picked) setPin(picked, true);
    $("#turf-panel").hidden = false;
  }
  function closeTurfForm(reopenCrew) {
    $("#turf-panel").hidden = true; $("#turf-panel").classList.remove("picking");
    if (pickMarker) { map.removeLayer(pickMarker); pickMarker = null; }
    picked = savedPicked; savedPicked = null;
    var cid = turfEditing && turfEditing.crew_id; turfEditing = null;
    if (reopenCrew && cid) openCrewPanel(cid);
  }
  $("#turf-pick").onclick = function () { startPick($("#turf-panel")); };
  $$("[data-turf-close]").forEach(function (b) { b.onclick = function () { closeTurfForm(true); }; });
  // Another spot of the same crew / shop within 300 m? (stops double-saves and copies of the same location)
  function spotTaken(ll, ed) {
    var here = L.latLng(ll[0], ll[1]), spots = [];
    if (ed.mode === "branch") {
      var p = placeById[ed.place_id]; if (p) spots.push({ c: p.coords, area: p.area || "the main location" });
      BRANCHES.forEach(function (b) { if (b.place_id === ed.place_id && b.id !== ed.id) spots.push({ c: b.coords, area: b.area }); });
    } else {
      var cr = crewById[ed.crew_id]; if (cr && cr.turf) spots.push({ c: cr.turf.center, area: (cr.area || "your main turf") + " (main)" });
      EXTRA_TURFS.forEach(function (t) { if (t.crew_id === ed.crew_id && t.id !== ed.id) spots.push({ c: [num(t.lat), num(t.lng)], area: t.area }); });
    }
    return spots.filter(function (s) { return s.c && isFinite(s.c[0]) && here.distanceTo(L.latLng(s.c[0], s.c[1])) < 300; })[0] || null;
  }
  var turfSending = false;
  $("#turf-form").addEventListener("submit", function (e) {
    e.preventDefault();
    if (turfSending) return;                  // already saving (double tap / Enter key)
    if (!picked) { toast("Pick the location first", "Tap “📍 Pick location on map”."); return; }
    var dup = spotTaken(picked, turfEditing);
    if (dup) { toast("That spot is already listed", (dup.area || "Another location") + " is right there. Pick a different spot, or edit the existing one."); return; }
    var f = this, btn = $("#turf-save"); btn.disabled = true; btn.textContent = "Saving…"; turfSending = true;
    var isBranch = turfEditing.mode === "branch";
    var ta = f.elements.area.value.trim();
    if (ta) {
      if (!canonicalArea(ta)) { turfSending = false; btn.disabled = false; btn.textContent = "Save"; toast("Pick the area from the list", "Start typing the city, municipality or province and choose it from the suggestions."); f.elements.area.focus(); return; }
      f.elements.area.value = canonicalArea(ta);
    }
    api(isBranch
      ? { action: "save_branch", id: turfEditing.id, place_id: turfEditing.place_id, area: f.elements.area.value, phone: f.elements.phone.value, hours: f.elements.hours.value, lat: picked[0], lng: picked[1] }
      : { action: "save_turf", id: turfEditing.id, crew_id: turfEditing.crew_id, area: f.elements.area.value, radius: f.elements.radius.value, lat: picked[0], lng: picked[1] })
      .then(function (r) {
        if (!r.ok) throw new Error(r.error);
        toast(isBranch ? "Branch saved ✅" : "Turf saved ✅", "Refreshing the map…", 2500);
        btn.textContent = "Saved ✅";             // stays locked until the page reloads
        setTimeout(function () { location.reload(); }, 900);
      }).catch(function (err) { turfSending = false; btn.disabled = false; btn.textContent = "Save"; toast("Couldn't save", err.message); });
  });
  document.addEventListener("click", function (e) {
    var go = e.target.closest("[data-loc-go]"), bn = e.target.closest("[data-branch-new]"), be = e.target.closest("[data-branch-edit]"), bd = e.target.closest("[data-branch-del]");
    if (!go && !bn && !be && !bd) return;
    e.preventDefault(); e.stopPropagation();
    if (go) { focusPlace(go.dataset.locGo, go.dataset.branch || null); return; }
    if (!authValid()) { toast("Please sign in again"); return; }
    if (bn) { openBranchForm(bn.dataset.branchNew, null); return; }
    var b = BRANCHES.filter(function (x) { return x.id === (be || bd).dataset.branchEdit || x.id === (be || bd).dataset.branchDel; })[0];
    if (!b) return;
    if (be) { openBranchForm(b.place_id, b); return; }
    if (!bd.classList.contains("confirm")) {
      bd.classList.add("confirm"); bd.textContent = "Tap again";
      setTimeout(function () { if (bd.isConnected) { bd.classList.remove("confirm"); bd.textContent = "Remove"; } }, 4000);
      return;
    }
    bd.disabled = true;
    api({ action: "delete_branch", id: b.id }).then(function (r) {
      if (!r.ok) throw new Error(r.error);
      toast("Branch removed", "Refreshing the map…", 2500);
      setTimeout(function () { location.reload(); }, 900);
    }).catch(function (err) { bd.disabled = false; toast("Couldn't remove", err.message); });
  });
  document.addEventListener("click", function (e) {
    var nw = e.target.closest("[data-turf-new]"), ed = e.target.closest("[data-turf-edit]"), dl = e.target.closest("[data-turf-del]"), sh = e.target.closest("[data-turf-show]");
    if (!nw && !ed && !dl && !sh) return;
    e.preventDefault(); e.stopPropagation();
    if (sh) { var ll = sh.dataset.turfShow.split(",").map(Number); $("#crew-panel").hidden = true; panelCrew = null; closePanelOnMobile(); map.flyTo(ll, 13); return; }
    if (nw) { openTurfForm(nw.dataset.turfNew, null); return; }
    var x = EXTRA_TURFS.filter(function (t) { return t.id === (ed || dl).dataset.turfEdit || t.id === (ed || dl).dataset.turfDel; })[0];
    if (!x) return;
    if (ed) { openTurfForm(x.crew_id, x); return; }
    if (!dl.classList.contains("confirm")) {
      dl.classList.add("confirm"); dl.textContent = "Tap again";
      setTimeout(function () { if (dl.isConnected) { dl.classList.remove("confirm"); dl.textContent = "Remove"; } }, 4000);
      return;
    }
    dl.disabled = true;
    api({ action: "delete_turf", id: x.id }).then(function (r) {
      if (!r.ok) throw new Error(r.error);
      toast("Turf removed", "Refreshing the map…", 2500);
      setTimeout(function () { location.reload(); }, 900);
    }).catch(function (err) { dl.disabled = false; toast("Couldn't remove", err.message); });
  });

  /* ---------------- installable app: Android install button, iPhone guide, in-app browsers ---------------- */
  (function () {
    var ua = navigator.userAgent || "";
    var isIOS = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    var isAndroid = /Android/.test(ua);
    var inApp = /FBAN|FBAV|FB_IAB|FBIOS|Instagram|Messenger|Line\/|TikTok|musical_ly/i.test(ua);
    var standalone = (window.matchMedia && matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true;
    var deferred = null;

    if ("serviceWorker" in navigator && (location.protocol === "https:" || /^(localhost|127\.0\.0\.1)$/.test(location.hostname))) {
      var reg = function () { navigator.serviceWorker.register("sw.js").catch(function () {}); };
      if (document.readyState === "complete") reg(); else window.addEventListener("load", reg);
    }
    if (standalone) return;                                  // already running as the app

    function canOffer() { return !!deferred || isIOS || inApp || isAndroid; }
    function showButtons() { $$("[data-install]").forEach(function (b) { b.hidden = !canOffer(); }); }
    window.addEventListener("beforeinstallprompt", function (e) { e.preventDefault(); deferred = e; showButtons(); maybeBanner(); });
    window.addEventListener("appinstalled", function () {
      deferred = null; $("#install-banner").hidden = true; showButtons();
      toast("Installed ✅", "Open Street Archive from your home screen.", 6000);
    });
    showButtons();

    function guide() {
      var h;
      if (inApp) {
        h = "<p>You're viewing this inside another app (like Facebook or Messenger), which can't install apps.</p>" +
          "<ol class='steps'><li>Tap <b>⋯</b> or <b>⋮</b> in the top corner.</li>" +
          "<li>Choose <b>Open in " + (isIOS ? "Safari" : "Chrome") + "</b> (or “Open in external browser”).</li>" +
          "<li>Then tap <b>📲 Install</b> in Street Archive's account menu.</li></ol>";
      } else if (isIOS) {
        h = "<p>On iPhone, apps from websites are added from the Share menu — it takes 10 seconds:</p>" +
          "<ol class='steps'><li>Tap the <b>Share</b> button <svg class='ios-share' viewBox='0 0 24 24' width='18' height='18' aria-label='Share icon'><path d='M12 3v12M7.5 7.5 12 3l4.5 4.5M7 10H5.5A1.5 1.5 0 0 0 4 11.5v8A1.5 1.5 0 0 0 5.5 21h13a1.5 1.5 0 0 0 1.5-1.5v-8a1.5 1.5 0 0 0-1.5-1.5H17' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'/></svg> — at the bottom in Safari, or next to the address bar in Chrome.</li>" +
          "<li>Scroll down and tap <b>Add to Home Screen</b> ⊞.<br><span class='muted small'>Don't see it? Tap “Edit Actions…” at the bottom and add it.</span></li>" +
          "<li>Tap <b>Add</b>. Street Archive now opens full screen from your Home Screen.</li></ol>" +
          "<p class='muted small'>You'll sign in once more inside the app — iPhone keeps apps separate from Safari.</p>";
      } else if (isAndroid) {
        h = "<ol class='steps'><li>Tap <b>⋮</b> (top-right in Chrome).</li><li>Tap <b>Install app</b> or <b>Add to Home screen</b>.</li><li>Tap <b>Install</b>.</li></ol>";
      } else {
        h = "<p>In Chrome or Edge, click the <b>install icon</b> at the right end of the address bar, or open the browser menu and choose <b>Install Street Archive</b>.</p>" +
          "<p class='muted small'>On a phone it's even better — open this site on your phone and tap Install.</p>";
      }
      $("#install-body").innerHTML = h;
      $("#install-panel").hidden = false;
    }
    function install() {
      $("#acct-menu").hidden = true;
      if (deferred) {
        deferred.prompt();
        deferred.userChoice.then(function (c) { if (c && c.outcome === "accepted") $("#install-banner").hidden = true; deferred = null; showButtons(); });
        return;
      }
      guide();
    }
    document.addEventListener("click", function (e) { if (e.target.closest("[data-install]")) { e.preventDefault(); install(); } });
    $$("[data-install-close]").forEach(function (b) { b.onclick = function () { $("#install-panel").hidden = true; }; });
    $("#install-panel").addEventListener("click", function (e) { if (e.target.id === "install-panel") $("#install-panel").hidden = true; });

    // A small banner on phones, a few seconds after opening (not again for a week after "×").
    var shown = false;
    function maybeBanner() {
      if (shown || !mq.matches || !canOffer()) return;
      var until = +store.get("installSnooze", 0);
      if (until && Date.now() < until) return;
      shown = true;
      setTimeout(function () {
        $("#ib-title").textContent = inApp ? "Open in your browser to install" : "Get the Street Archive app";
        $("#ib-sub").textContent = inApp ? "Facebook / Messenger can't install apps." : isIOS ? "Add it to your Home Screen — full screen, no browser bars." : "Full screen, one tap from your home screen.";
        $("#ib-go").textContent = deferred ? "Install" : "How?";
        $("#install-banner").hidden = false;
      }, 5000);
    }
    $("#ib-go").onclick = function () { $("#install-banner").hidden = true; install(); };
    $("#ib-close").onclick = function () { $("#install-banner").hidden = true; store.set("installSnooze", Date.now() + 7 * 864e5); };
    if (isIOS || inApp) maybeBanner();
    else if (isAndroid) setTimeout(function () { if (!deferred) maybeBanner(); }, 2500);   // browsers that never offer the install prompt
  })();

  /* ---------------- feedback (anyone can send; admin reads it in the Admin panel) ---------------- */
  function deviceInfo() {
    var ua = navigator.userAgent || "";
    var os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "Other";
    var br = /FBAN|FBAV/.test(ua) ? "Facebook app" : /Instagram/.test(ua) ? "Instagram app" : /SamsungBrowser/.test(ua) ? "Samsung Internet" : /Edg\//.test(ua) ? "Edge" :
             /CriOS|Chrome\//.test(ua) ? "Chrome" : /FxiOS|Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Other browser";
    var standalone = (window.matchMedia && matchMedia("(display-mode: standalone)").matches) || navigator.standalone;
    return os + " · " + br + " · " + window.innerWidth + "×" + window.innerHeight + (standalone ? " · installed app" : "") + (authValid() ? " · signed in" : "");
  }
  function pageInfo() {
    var tab = $(".tab.active"), parts = [];
    if (tab) parts.push(tab.dataset.tab + " tab");
    if (location.hash) parts.push(location.hash);
    if (/\/beta\//.test(location.pathname)) parts.push("beta");
    return parts.join(" · ");
  }
  // best guess of where they were, so "Where?" is already picked
  function fbArea() {
    if (!$("#modal").hidden) return "posting";
    if ($("#profile-panel") && !$("#profile-panel").hidden) return "profile";
    var h = location.hash;
    if (/^#crew=/.test(h)) return "crews";
    if (/^#meet=/.test(h)) return "meets";
    if (/^#place=/.test(h)) return "shops";
    var tab = $(".tab.active"); return { meets: "meets", crews: "crews", places: "shops" }[tab && tab.dataset.tab] || "map";
  }
  function fbSync() {
    var f = $("#fb-form"), k = f.elements.kind.value;
    $("#fb-sev").hidden = !(k === "bug" || k === "hard");
    $("#fb-msg-label").innerHTML = k === "other" ? "Message" : "Anything else? <span class='muted'>(optional)</span>";
  }
  function openFeedback(kind) {
    var area = fbArea();
    $("#acct-menu").hidden = true; map.closePopup();
    var f = $("#fb-form"); f.reset();
    if (kind) f.elements.kind.value = kind;
    f.elements.area.value = area; fbSync();
    $("#fb-count").textContent = "0 / 1000";
    $("#fb-sent").hidden = true; f.hidden = false;
    $("#feedback-panel").hidden = false;
  }
  $$("#fb-form input[name=kind]").forEach(function (i) { i.addEventListener("change", fbSync); });
  function closeFeedback() { $("#feedback-panel").hidden = true; }
  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-feedback]"); if (!b) return;
    e.preventDefault(); openFeedback(b.dataset.feedback || "");
  });
  $$("[data-fb-close]").forEach(function (b) { b.onclick = closeFeedback; });
  $("#feedback-panel").addEventListener("click", function (e) { if (e.target.id === "feedback-panel") closeFeedback(); });
  $("#fb-form").elements.message.addEventListener("input", function () { $("#fb-count").textContent = this.value.length + " / 1000"; });
  $("#fb-form").addEventListener("submit", function (e) {
    e.preventDefault();
    var f = this, btn = $("#fb-send");
    var fk = f.elements.kind.value, fm = f.elements.message.value.trim();
    if (!fk) { toast("Pick what it's about first", "Broken, hard to use, idea…"); return; }
    if (fk === "other" && fm.length < 3) { toast("Write a short message first"); f.elements.message.focus(); return; }
    btn.disabled = true; btn.textContent = "Sending…";
    BE.sendFeedback({ kind: fk, area: f.elements.area.value, severity: (fk === "bug" || fk === "hard") ? f.elements.severity.value : "",
      message: f.elements.message.value, contact: f.elements.contact.value, page: pageInfo(), device: deviceInfo() })
      .then(function (r) {
        if (!r.ok) throw new Error(r.error);
        f.hidden = true; $("#fb-sent").hidden = false;
      }).catch(function (err) { toast("Couldn't send", err.message || "Try again in a moment."); })
      .then(function () { btn.disabled = false; btn.textContent = "Send"; });
  });
  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-fb-act]"); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    if (b.dataset.fbAct === "delete" && !b.classList.contains("confirm")) {
      b.classList.add("confirm"); b.textContent = "Tap again";
      setTimeout(function () { if (b.isConnected) { b.classList.remove("confirm"); b.textContent = "Delete"; } }, 4000);
      return;
    }
    b.disabled = true;
    api({ action: "feedback_action", act: b.dataset.fbAct, id: b.dataset.id }).then(function (r) {
      if (!r.ok) throw new Error(r.error);
      loadAdmin();
    }).catch(function (err) { b.disabled = false; toast("Couldn't do that", err.message); });
  });

  /* ---------------- submit modal ---------------- */
  var modal = $("#modal"), form = $("#submit-form"), kind = "meet", picked = null, pickMarker = null;
  // Host crew list: only crews you're a member of (the site admin sees every crew).
  // `keep` = a host to keep in the list anyway (e.g. editing an older meet).
  function renderHostOptions(keep) {
    var sel = $("#host-select"); if (!sel) return;
    var cur = keep !== undefined ? keep : sel.value;
    var list = CREWS.filter(function (c) { return c._src !== "sheet" || ROLE.admin || memberOf(c.id) || c.id === cur; });
    sel.innerHTML = "<option value=''>— Open / independent —</option>" +
      list.map(function (c) { return "<option value='" + esc(c.id) + "'>" + esc(c.name) + "</option>"; }).join("") +
      (!ROLE.admin && !myMemberCrews().length ? "<option value='' disabled>Join a crew to host meets for it</option>" : "");
    if (cur && !sel.querySelector("option[value='" + String(cur).replace(/'/g, "") + "']")) {
      var o = document.createElement("option"); o.value = cur; o.textContent = (crewById[cur] || {}).name || cur; sel.appendChild(o);
    }
    sel.value = cur || "";
  }
  renderHostOptions("");

  var audTouched = false;
  form.elements.host.addEventListener("change", function () {
    updateVisibilityField("host");
    var c = crewById[form.elements.host.value];
    if (!audTouched) form.elements.audience.value = c ? ({ car: "car", motor: "motor" }[c.club] || "all") : "all";
  });
  form.elements.audience.addEventListener("change", function () { audTouched = true; });
  document.addEventListener("reset", function (e) { if (e.target === form) audTouched = false; }, true);
  form.elements.visibility.addEventListener("change", function () { updateVisibilityField("visibility"); });
  // update-82: approved media with a media name can post a meet under that name
  function mediaPostRow() {
    var row = $("#media-post-row"); if (!row) return;
    var nm = MYBASICS && MYBASICS.media && MYBASICS.media_name;
    row.hidden = !nm; if (nm) $("#media-post-name").textContent = MYBASICS.media_name;
  }
  function openModal() { mediaPostRow(); if (editing) { editing = null; form.reset(); renderTagChips(); picked = null; $("#pick-coords").textContent = "No location yet"; } setFormMode(false); updateVisibilityField();
    if (authValid()) loadMyCrews();   // pick up crews you joined since the page loaded
    modal.hidden = false; updateGate(); resetDates(); }
  function closeModal() {
    if ($("#lf-note")) $("#lf-note").hidden = true;
    if (editing && adminDirty) { setTimeout(function () { location.reload(); }, 300); }
    if (routing) endRoute(true);
    modal.hidden = true; modal.classList.remove("picking"); $("#pick-hint").hidden = true; map.off("click", onPick);
    map.getContainer().classList.remove("picking-map");
    if (pickMarker) { map.removeLayer(pickMarker); pickMarker = null; }
  }
  $("#btn-submit").onclick = openModal;
  $$("[data-close]", modal).forEach(function (b) { b.onclick = closeModal; });
  modal.addEventListener("click", function (e) { if (e.target === modal) closeModal(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !modal.hidden) closeModal(); });

  $$(".seg-btn").forEach(function (b) {
    b.onclick = function () { showKind(b.dataset.kind); $("#out").hidden = true; };
  });

  /* ---------------- edit a post (poster or admin; reuses the submit form) ---------------- */
  var editing = null; // { kind, id, repost } while editing an existing post
  var KIND_NAME = { meet: "meet", crew: "crew", place: "shop" };
  function setFormMode(edit, k) {
    $("#modal-title").textContent = edit ? "Edit " + KIND_NAME[k || "meet"] : "Put it on the map";
    $(".seg").hidden = !!edit;
    $$(".only-sheet").forEach(function (el) { el.hidden = true; });
    $("#submit-go").textContent = edit ? "Save changes" : (API ? "Submit for approval" : "Generate entry");
  }
  /* ---------------- one crew per name: point people to the existing crew (extra turf / join) ---------------- */
  function crewKey(s) { return String(s || "").normalize("NFKD").toLowerCase().replace(/[^\p{L}\p{N}]/gu, ""); }
  function dupeCrew(name) {
    var k = crewKey(name), self = editing && editing.kind === "crew" ? editing.id : "";
    if (!k) return null;
    return CREWS.filter(function (c) { return c.id !== self && crewKey(c.name) === k; })[0] || null;
  }
  function checkCrewDupe() {
    var box = $("#crew-dupe"); if (!box) return;
    var c = kind === "crew" || (editing && editing.kind === "crew") ? dupeCrew(form.elements.name.value) : null;
    box.hidden = !c;
    if (!c) return;
    var runs = runsCrew(c.id) || ROLE.admin;
    box.innerHTML = "<b>" + esc(c.name) + "</b> is already on the map" + (c.area ? " (" + esc(c.area) + ")" : "") + ". " +
      (runs ? "It's your crew — open it and use <b>+ Add turf location</b> to add this spot."
            : "If it's your crew, ask to join it — the owner can add this spot as an extra turf location.") +
      " <button type='button' class='btn sm' data-dupe-open='" + esc(c.id) + "'>Open " + esc(c.name) + "</button>";
  }
  form.elements.name.addEventListener("input", checkCrewDupe);
  document.addEventListener("reset", function (e) { if (e.target === form) setTimeout(checkCrewDupe, 0); }, true);
  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-dupe-open]"); if (!b) return;
    e.preventDefault(); var id = b.dataset.dupeOpen;
    closeModal();
    if (runsCrew(id) || ROLE.admin) openCrewPanel(id); else focusCrew(id);
  });

  function showKind(k) {
    kind = k;
    if (k === "crew") { renderLogoPreview(); fillTurfSize(); }
    if (k === "place") renderShopPhoto();
    $$(".seg-btn").forEach(function (x) { x.classList.toggle("active", x.dataset.kind === k); });
    $(".kind-meet").hidden = k !== "meet"; $(".kind-crew").hidden = k !== "crew"; $(".kind-place").hidden = k !== "place";
    $(".route-meet").hidden = k !== "meet";
    checkCrewDupe();
    $("#btn-pick").textContent = k === "meet" ? "📍 Pick the venue on map" : "📍 Pick location on map";
  }
  function openEdit(k, id, repost) {
    if (!authValid()) { toast("Please sign in again"); return; }
    $("#acct-menu").hidden = true;
    if (!$("#admin-panel").hidden) $("#admin-panel").hidden = true; // keep adminDirty so the map refreshes after
    $("#crew-panel").hidden = true;
    map.closePopup();
    toast("Opening…", "", 1200);
    api({ action: "get", kind: k, id: id }).then(function (r) {
      if (!r.ok) throw new Error(r.error || "Couldn't load it");
      fillEdit(r.item, !!repost);
    }).catch(function (e) { toast("Couldn't open that post", e.message); });
  }
  function fillEdit(m, repost) {
    form.reset(); $("#out").hidden = true;
    editing = { kind: m.kind, id: m.id, repost: repost, photo: m.photo || "" };
    showKind(m.kind);
    setFormMode(true, m.kind);
    var set = function (n, v) { var el = form.elements[n]; if (el) el.value = v == null ? "" : v; };
    if (m.kind === "meet") {
      renderHostOptions(m.host || "");
      set("title", m.title); set("type", m.type || "meet"); set("host", m.host || ""); set("audience", m.audience || "all"); audTouched = true;
      set("start_date", (m.start || "").slice(0, 10)); set("start_time", (m.start || "").slice(11, 16));
      set("end_date", (m.end || "").slice(0, 10)); set("end_time", (m.end || "").slice(11, 16));
      set("place", m.place); set("details", m.details); set("link", m.link);
      route = cleanRoutePts(m.route) || []; routeInfo();
      set("visibility", m.visibility || "public"); updateVisibilityField();
      mediaPostRow(); if (form.elements.post_as_media) form.elements.post_as_media.checked = !!m.post_as_media;
      if (m.by_id && auth && m.by_id !== auth.id) $("#media-post-row").hidden = true;   // an admin editing someone else's meet keeps their choice
      $$("#submit-form input[type=date]").forEach(function (d) { d.min = ""; }); // past/ongoing meets are editable
    } else if (m.kind === "crew") {
      set("name", m.name); set("area", m.area); set("color", m.color || "#ff3b3b"); set("radius", m.radius || 3);
      var ls = m.links && m.links.length ? m.links : (m.link ? [m.link] : []);
      set("club", m.club || "car");
      set("logo", (m.logo || "").replace(/^club_logos\//, "")); set("pagelink", ls[0] || ""); set("pagelink2", ls[1] || ""); set("pagelink3", ls[2] || ""); set("tags", m.tags);
      set("about", m.about || ""); set("join_rules", m.join_rules || ""); set("join_mode", m.join_mode || "open"); set("founded", m.founded || "");
      logoChoice = null; renderLogoPreview(); $("#logo-note").textContent = "Crew logo — square images look best, we'll crop it for you.";
    } else {
      set("pname", m.name); set("pcategory", m.category || "mechanic"); renderTagChips();
      var mt = Array.isArray(m.tags) ? m.tags : String(m.tags || "").split(",").map(function (t) { return t.trim(); });
      $$("#ptag-chips input").forEach(function (i) { i.checked = mt.indexOf(i.value) > -1; });
      $$("#pfeat-chips input").forEach(function (i) { i.checked = mt.indexOf("spot:" + i.value) > -1 || (m.feats || []).indexOf(i.value) > -1; });
      set("parea", m.area); set("hours", m.hours); set("phone", m.phone); set("plink", m.link); set("pdetails", m.details);
      set("pphoto", m.photo || ""); shopChoice = null; renderShopPhoto(); $("#pphoto-note").textContent = SHOP_NOTE;
    }
    picked = (m.coords && isFinite(m.coords[0]) && m.coords[0] !== null) ? [m.coords[0], m.coords[1]] : null;
    if (picked) setPin(picked);
    $("#pick-coords").textContent = picked ? picked.join(", ") + " (tap 📍 to move)" : "No location yet";
    if (repost) {
      $("#modal-title").textContent = "Repost meet";
      $("#submit-go").textContent = "Repost";
      // suggest a fresh date: same weekday/time, next occurrence from today
      var today = phTodayISO();
      if (form.elements.start_date.value < today) {
        var len = 0;
        if (m.end) { var sD = parseDate(m.start), eD = parseDate(m.end); if (sD && eD) len = Math.round((eD - sD) / 864e5); }
        form.elements.start_date.value = today;
        form.elements.end_date.value = len > 0 ? (function (d) { for (var k = 0; k < len; k++) d = addDay(d); return d; })(today) : "";
      }
      $$("#submit-form input[type=date]").forEach(function (d) { d.min = today; });
    }
    modal.hidden = false; updateGate(); updateDtHint();
  }
  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-edit]"); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    openEdit(b.dataset.kind || "meet", b.dataset.edit, b.dataset.repost === "1");
  });
  // Delete your own post: tap once, then tap again to confirm.
  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-del]"); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    if (!b.classList.contains("confirm")) {
      b.classList.add("confirm"); b.dataset.txt = b.textContent; b.textContent = "Tap again to delete";
      setTimeout(function () { if (b.isConnected) { b.classList.remove("confirm"); b.textContent = b.dataset.txt; } }, 4000);
      return;
    }
    b.disabled = true; b.textContent = "Deleting…";
    api({ action: "delete", kind: b.dataset.kind, id: b.dataset.del }).then(function (r) {
      if (!r.ok) throw new Error(r.error || "Couldn't delete");
      toast("Deleted", "Refreshing the map…", 2500);
      setTimeout(function () { location.reload(); }, 1200);
    }).catch(function (err) { b.disabled = false; b.classList.remove("confirm"); b.textContent = b.dataset.txt; toast("Couldn't delete", err.message); });
  });

  // Picking a spot: tap the map, drag the pin, search a place/address, paste
  // coordinates or a Google Maps link, or use the phone's GPS.
  var pickBefore = null, pickHost = null;
  // ---- Odd-pin check (update-76, Dec 21): warn when a pin is in the water, has nothing real nearby,
  // or came from a whole-town search result. If they keep it anyway, the post goes to Pending for an admin.
  var PIN_AREA = null, PIN_CHK = { key: "", flag: null, name: "", wait: null }, PIN_OK = false;
  var WATERY = { bay: 1, water: 1, strait: 1, sea: 1, ocean: 1, coastline: 1, reef: 1, lake: 1, river: 1, lagoon: 1 };
  function pinCheck(ll) {
    var key = ll[0].toFixed(4) + "," + ll[1].toFixed(4);
    if (PIN_CHK.key === key) return PIN_CHK.wait || Promise.resolve();
    PIN_CHK = { key: key, flag: null, name: "", wait: null };
    var mine = PIN_CHK;
    mine.wait = fetch("https://photon.komoot.io/reverse?lat=" + ll[0] + "&lon=" + ll[1] + "&radius=0.3&limit=1&lang=en")
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (j) {
        if (PIN_CHK !== mine) return;
        var f = (j.features || [])[0], pr = f ? f.properties || {} : null;
        if (!pr) mine.flag = "empty";
        else if (((pr.osm_key === "natural" || pr.osm_key === "place") && WATERY[pr.osm_value]) || pr.osm_key === "water" || pr.osm_key === "waterway") { mine.flag = "water"; mine.name = pr.name || ""; }
        pinWarn();
      })
      .catch(function () {})   // check unavailable: don't get in the way
      .then(function () { mine.wait = null; });
    return mine.wait;
  }
  function pinOdd() { return PIN_CHK.flag || (PIN_AREA ? "area" : null); }
  function pinWarn() {
    var odd = pinOdd(), m = $("#pick-msg"); if (!m || routing) return;
    m.classList.toggle("warn", !!odd);
    if (!odd) return;
    m.textContent = odd === "water" ? "⚠ This pin is in the water" + (PIN_CHK.name ? " (" + PIN_CHK.name + ")" : "") + ". Drag it to the exact meet spot."
      : odd === "area" ? "⚠ That's the middle of " + PIN_AREA + ", not an exact spot. Zoom in and tap where people should go."
      : "⚠ Nothing's mapped near this pin. Double-check it's the exact spot.";
  }
  function setPinFrom(ll, area) { setPin(ll, true); PIN_AREA = area || null; pinWarn(); }
  function setPin(ll, fly) {
    if (routing) { addRoutePt(ll, fly); return; }
    PIN_AREA = null; PIN_OK = false; $("#pick-done").textContent = "Use this spot";
    picked = [+(+ll[0]).toFixed(6), +(+ll[1]).toFixed(6)];
    if (pickMarker) pickMarker.setLatLng(picked);
    else {
      pickMarker = L.marker(picked, { draggable: true }).addTo(map);
      pickMarker.on("dragend", function () { var p = pickMarker.getLatLng(); setPin([p.lat, p.lng]); });
    }
    $(pickHost && pickHost.id === "turf-panel" ? "#turf-coords" : "#pick-coords").textContent = picked.join(", ");
    if (fly) map.flyTo(picked, Math.max(map.getZoom(), 17));
    $("#pick-done").hidden = false;
    $("#pick-msg").textContent = "Pin set — drag it or tap the map to adjust"; $("#pick-msg").classList.remove("warn");
    pinCheck(picked);
  }
  function startPick(host) {
    pickHost = host && host.nodeType ? host : modal;
    pickBefore = picked ? picked.slice() : null;
    pickHost.classList.add("picking"); $("#pick-hint").hidden = false;
    $("#pick-done").hidden = !picked; $("#pick-results").hidden = true; $("#pick-q").value = "";
    $("#pick-msg").textContent = picked ? "Drag the pin or tap the map to move it" : "Search above, or tap the map to drop the pin";
    map.getContainer().classList.add("picking-map");
    map.on("click", onPick);
  }
  function onPick(e) { map.closePopup(); setPin([e.latlng.lat, e.latlng.lng]); }
  function endPick() {
    map.off("click", onPick);
    (pickHost || modal).classList.remove("picking"); $("#pick-hint").hidden = true;
    map.getContainer().classList.remove("picking-map");
  }
  // Coordinates or a Google Maps URL pasted in the box.
  function parseCoords(q) {
    var m = q.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/) || q.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/) ||
            q.match(/(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/);
    if (!m) return null;
    var lat = +m[1], lng = +m[2];
    return (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) ? [lat, lng] : null;
  }
  function pickSearch() {
    var q = $("#pick-q").value.trim(), box = $("#pick-results");
    if (q.length < 2) return;
    var c = parseCoords(q);
    if (c) { box.hidden = true; setPin(c, true); return; }
    if (/goo\.gl|maps\.app/.test(q)) {
      $("#pick-msg").textContent = "Short Google links can't be read. In Google Maps, long-press the spot and copy the numbers (e.g. 14.5547, 121.0244) instead.";
      return;
    }
    $("#pick-msg").textContent = "Searching…";
    photon(q, function (pres) {
      if (pres && pres.length) { showPickResults(pres); $("#pick-msg").textContent = "Pick a result, then fine-tune the pin"; return; }
      nominatimPick(q);
    });
  }
  function nominatimPick(q) {
    var box = $("#pick-results");
    geocode(q, function (res) {
      if (res === null) { $("#pick-msg").textContent = "Search is busy — try again in a second."; return; }
      if (!res.length) { box.hidden = true; $("#pick-msg").textContent = "Nothing found. Try a street, barangay, mall or landmark nearby, then tap the map."; return; }
      box.innerHTML = "";
      res.forEach(function (p) {
        var parts = p.display_name.split(","), b = document.createElement("button");
        b.type = "button";
        b.innerHTML = "<b>" + esc(parts[0]) + "</b><span>" + esc(parts.slice(1, 4).join(",").trim()) + "</span>";
        b.onclick = function () { box.hidden = true; setPinFrom([+p.lat, +p.lon], (p.class === "boundary" || p.class === "place") ? parts[0] : null); };
        box.appendChild(b);
      });
      box.hidden = false;
      $("#pick-msg").textContent = "Pick a result, then fine-tune the pin";
    });
  }
  function showPickResults(res) {
    var box = $("#pick-results");
    box.innerHTML = "";
    res.forEach(function (p) {
      var b = document.createElement("button");
      b.type = "button";
      b.innerHTML = "<b>" + esc(p.name) + "</b><span>" + esc(p.sub) + "</span>";
      b.onclick = function () { box.hidden = true; setPinFrom([p.lat, p.lng], p.area ? p.name : null); };
      box.appendChild(b);
    });
    box.hidden = !res.length;
  }
  var suggestPick = debounce(function (q) {
    photon(q, function (res) {
      if ($("#pick-q").value.trim() !== q || !res) return;
      showPickResults(res);
      $("#pick-msg").textContent = res.length ? "Pick a result, then fine-tune the pin" : "No matches yet — keep typing, or try a landmark nearby";
    });
  }, 350);
  $("#pick-q").addEventListener("input", function () {
    var q = this.value.trim();
    if (q.length < 3 || parseCoords(q) || /^https?:|goo\.gl/.test(q)) { if (q.length < 3) $("#pick-results").hidden = true; return; }
    suggestPick(q);
  });
  $("#pick-go").onclick = pickSearch;
  $("#pick-q").addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); pickSearch(); } });
  $("#pick-here").onclick = function () {
    if (!navigator.geolocation) return;
    $("#pick-msg").textContent = "Finding you…";
    navigator.geolocation.getCurrentPosition(function (pos) { setPin([pos.coords.latitude, pos.coords.longitude], true); },
      function () { $("#pick-msg").textContent = "Couldn't get your location — allow location access, or search instead."; },
      { enableHighAccuracy: true, timeout: 10000 });
  };
  $("#btn-pick").onclick = startPick;
  $("#pick-done").onclick = function () {
    if (routing) { endRoute(false); return; }
    var finish = function () { endPick(); if ($("#route-info").classList.contains("warn")) routeInfo(); };
    if (PIN_CHK.wait && picked) { $("#pick-msg").textContent = "Checking the spot…"; PIN_CHK.wait.then(function () { $("#pick-done").onclick(); }); return; }
    if (picked && pinOdd() && !PIN_OK && pickHost === modal) {   // odd pin: ask once, then let them keep it
      PIN_OK = true; pinWarn(); $("#pick-done").textContent = "It's correct, use it";
      $("#pick-msg").textContent += " If it's right, tap again — an admin will check it before it goes live.";
      return;
    }
    finish();
  };
  $("#pick-cancel").onclick = function () {
    if (routing) { endRoute(true); return; }
    if (pickBefore) setPin(pickBefore);
    else { picked = null; if (pickMarker) { map.removeLayer(pickMarker); pickMarker = null; } $(pickHost && pickHost.id === "turf-panel" ? "#turf-coords" : "#pick-coords").textContent = "No location yet"; }
    endPick();
  };

  /* ---------------- convoy route: tap meet-up point, then stops; it ends at the venue pin ---------------- */
  var route = [], routing = false, routeBefore = null, routeDraft = null, MAX_ROUTE = 8;
  function routeInfo() {
    $("#route-info").classList.remove("warn");
    var rr = routeRoad && routeRoad.key === routeKey() ? routeRoad : null;
    $("#route-info").textContent = route.length ? "🏁 " + routeSummary({ route: route, routePath: rr }) + " (tap to edit)" : "No route — people go straight to the venue.";
    $("#btn-route").textContent = route.length ? "🏁 Edit route" : "🏁 Add a route";
    $("#route-clear").hidden = !route.length;
  }
  // Dec 31: road preview in the route editor (one routing call when the host taps Done, not on every tap)
  var routeRoad = null;   // { key, p, km, min } for the current stops + venue
  function routeKey() { return JSON.stringify(route.concat(picked ? [picked] : [])); }
  function fetchRoad() {
    if (!route.length || !picked || !API) return;
    var key = routeKey(); if (routeRoad && routeRoad.key === key) return;
    api({ action: "route_path", route: route.slice(), lat: picked[0], lng: picked[1] }).then(function (r) {
      if (key !== routeKey()) return;
      routeRoad = r && r.ok && r.path ? Object.assign({ key: key }, r.path) : null;
      routeInfo(); if (routing) drawRouteDraft(); else showRoadDraft();
    }).catch(function () {});
  }
  function showRoadDraft() {   // after Done: keep the road preview on the map for a few seconds
    if (!routeRoad || routeRoad.key !== routeKey()) return;
    if (routeDraft) map.removeLayer(routeDraft);
    routeDraft = routeLayer(routeRoad.p, "#ffd400"); route.forEach(function (p, i) { routeDot(p, i, "#ffd400").addTo(routeDraft); }); routeDraft.addTo(map);
    clearTimeout(showRoadDraft.t); showRoadDraft.t = setTimeout(function () { if (!routing && routeDraft) { map.removeLayer(routeDraft); routeDraft = null; } }, 6000);
  }
  function drawRouteDraft() {
    if (routeDraft) map.removeLayer(routeDraft);
    var road = routeRoad && routeRoad.key === routeKey() ? routeRoad.p : null;
    routeDraft = routeLayer(road || route.concat(picked ? [picked] : []), "#ffd400");
    route.forEach(function (p, i) { routeDot(p, i, "#ffd400").addTo(routeDraft); });
    routeDraft.addTo(map);
  }
  function routeMsg() {
    var left = MAX_ROUTE - route.length;
    $("#pick-msg").textContent = !route.length ? "Tap the map (or search) for the meet-up point." :
      left ? (route.length === 1 ? "Meet-up point set. " : "Stop " + (route.length - 1) + " added. ") + "Tap to add stops in order, or Done." + (picked ? "" : " (Pick the venue pin too — the route ends there.)")
           : "That's the max (" + MAX_ROUTE + " points) — tap Done.";
  }
  function addRoutePt(ll, fly) {
    if (route.length >= MAX_ROUTE) { routeMsg(); return; }
    route.push([+(+ll[0]).toFixed(6), +(+ll[1]).toFixed(6)]);
    drawRouteDraft(); routeMsg();
    if (fly) map.flyTo(ll, Math.max(map.getZoom(), 15));
    $("#pick-done").hidden = false; $("#pick-undo").hidden = false;
  }
  function startRoute() {
    routeBefore = route.slice(); routing = true;
    startPick(modal);
    $("#pick-hint").classList.add("routing");
    $("#pick-done").textContent = "Done"; $("#pick-done").hidden = !route.length; $("#pick-undo").hidden = !route.length;
    routeMsg(); drawRouteDraft();
    var pts = route.concat(picked ? [picked] : []);
    if (pts.length > 1) map.fitBounds(L.latLngBounds(pts), { padding: [60, 60], maxZoom: 16 });
    else if (pts.length) map.flyTo(pts[0], Math.max(map.getZoom(), 14));
  }
  function endRoute(cancel) {
    if (cancel) route = routeBefore || [];
    routing = false; routeBefore = null;
    $("#pick-hint").classList.remove("routing");
    $("#pick-done").textContent = "Use this spot"; $("#pick-undo").hidden = true;
    if (routeDraft) { map.removeLayer(routeDraft); routeDraft = null; }
    endPick(); routeInfo();
    if (!cancel) fetchRoad();
  }
  $("#btn-route").onclick = function () {
    if (!picked && !route.length) {
      var ri = $("#route-info"), bp = $("#btn-pick");
      ri.textContent = "⚠ Pick the venue first (📍 button above) — the route ends there."; ri.classList.add("warn");
      bp.classList.add("nudge"); bp.scrollIntoView({ block: "center", behavior: "smooth" });
      setTimeout(function () { bp.classList.remove("nudge"); }, 1600);
      return;
    }
    startRoute();
  };
  $("#route-info").onclick = function () { if (route.length) startRoute(); };
  $("#route-clear").onclick = function () { route = []; routeInfo(); };
  $("#pick-undo").onclick = function () {
    route.pop(); drawRouteDraft(); routeMsg();
    $("#pick-done").hidden = !route.length; $("#pick-undo").hidden = !route.length;
  };
  document.addEventListener("reset", function (e) { if (e.target === form) { if (routing) endRoute(true); route = []; routeInfo(); } }, true);

  function slug(s) { return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "entry"; }
  $("#pcategory").innerHTML = Object.keys(PLACE_CATS).map(function (k) { return "<option value='" + k + "'>" + esc(PLACE_CATS[k].label) + "</option>"; }).join("");
  function renderTagChips() {
    var cat = $("#pcategory").value, keep = {};
    $$("#ptag-chips input:checked").forEach(function (i) { keep[i.value] = 1; });
    var tags = TAGS_BY_CAT[cat] || PLACE_TAGS;
    $("#ptag-chips").innerHTML = tags.map(function (t) {
      return "<label class='chip chip-check'><input type='checkbox' name='ptag' value='" + esc(t) + "'" + (keep[t] ? " checked" : "") + "><span>" + esc(t) + "</span></label>"; }).join("");
    $("#ptag-box").hidden = !tags.length;   // meet spots have no specialties
    $("#pfeat-hint").textContent = ["meetspot", "mall", "cafe", "food", "gas"].indexOf(cat) > -1 ? "Tap what applies — tick ✅ Meet spot if crews can meet here." : "Optional — tick ✅ Meet spot if crews can meet here.";
  }
  $("#pfeat-chips").innerHTML = SPOT_FEATS.map(function (f) {
    return "<label class='chip chip-check'><input type='checkbox' name='pfeat' value='" + f[0] + "'><span>" + f[1] + " " + esc(f[2]) + "</span></label>"; }).join("");
  $("#pcategory").addEventListener("change", renderTagChips);
  renderTagChips();

  /* ---------------- date / time pickers ---------------- */
  function pad2(n) { return String(n).padStart(2, "0"); }
  function phTodayISO() { // today's date in Manila time, YYYY-MM-DD
    var p = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    return p;
  }
  function addDay(iso) { var d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); }
  // Builds "YYYY-MM-DDTHH:MM" start/end. End date defaults to start date;
  // an end time earlier than the start time means the meet runs past midnight.
  function composeWhen(f) {
    var start = f.start_date && f.start_time ? f.start_date + "T" + f.start_time : "";
    var end = "";
    if (start && f.end_time) {
      var ed = f.end_date || f.start_date;
      if (!f.end_date && f.end_time <= f.start_time) ed = addDay(f.start_date);
      end = ed + "T" + f.end_time;
      if (end <= start) end = "";
    } else if (start && f.end_date) {
      end = f.end_date + "T23:59";
    }
    return { start: start, end: end };
  }
  function updateDtHint() {
    var f = Object.fromEntries(new FormData(form).entries());
    var w = composeWhen(f), el = $("#dt-hint");
    if (!w.start) { el.textContent = ""; return; }
    var s = parseDate(w.start), e = w.end ? parseDate(w.end) : null;
    el.textContent = "📅 " + fmtFull.format(s) + (e ? " → " + (w.end.slice(0, 10) === w.start.slice(0, 10) ? fmtTime.format(e) : fmtFull.format(e)) : "");
  }
  $$("#submit-form input.dt").forEach(function (inp) {
    // open the native picker when tapping anywhere on the field
    inp.addEventListener("click", function () { try { inp.showPicker(); } catch (e) {} });
    inp.addEventListener("change", updateDtHint);
    inp.addEventListener("input", updateDtHint);
  });
  function resetDates() {
    var today = phTodayISO();
    $$("#submit-form input[type=date]").forEach(function (d) { d.min = today; });
    var sd = $("input[name=start_date]");
    if (!sd.value) sd.value = today;
    $("input[name=end_date]").min = sd.value || today;
    updateDtHint();
  }
  $("input[name=start_date]").addEventListener("change", function () { $("input[name=end_date]").min = this.value; });

  var sending = false;
  if (API) {
    $("#submit-go").textContent = "Submit for approval";
    $$(".only-sheet").forEach(function (el) { el.hidden = true; });
  }
  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    var f = Object.fromEntries(new FormData(form).entries());
    var when = composeWhen(f); f.start = when.start; f.end = when.end;
    if (kind === "crew" && dupeCrew(f.name)) { checkCrewDupe(); toast("That crew is already on the map", "Open it and use “+ Add turf location” for this spot, or ask to join it."); return; }
    if (!picked) { toast("Pick a location first", "Tap “📍 Pick location on map”."); return; }
    if (kind === "meet" && (!f.title || !f.start)) { toast("Meet name, start date and start time are required"); return; }
    if (kind === "crew" && !f.name) { toast("Crew name is required"); return; }
    // new crews need at least one page (FB / IG / TikTok) so the admin can check the crew is real
    if (kind === "crew" && !editing && !ROLE.admin && ![f.pagelink, f.pagelink2, f.pagelink3].some(function (x) { return x && x.trim(); })) {
      toast("Add your crew's page", "Paste a link to your crew's FB, IG or TikTok page so we can check it's real before it goes on the map.", 8000);
      var pl = form.elements.pagelink; if (pl) { pl.focus(); pl.scrollIntoView({ block: "center" }); }
      return;
    }
    if (kind === "place" && !f.pname) { toast("Shop / place name is required"); return; }
    if (kind === "place" && !API) { toast("Shops need the database", "Set supabaseUrl / supabaseKey in js/config.js."); return; }
    if (kind === "crew" && f.area && f.area.trim()) {
      var ca = canonicalArea(f.area);
      if (!ca) { toast("Pick the area from the list", "Start typing your city, municipality or province and choose it from the suggestions."); form.elements.area.focus(); return; }
      form.elements.area.value = f.area = ca;
    }
    if (kind === "place" && f.parea && f.parea.trim()) {
      var pa = canonicalArea(f.parea);
      if (!pa) { toast("Pick the area from the list", "Start typing the shop's city, municipality or province and choose it from the suggestions."); form.elements.parea.focus(); return; }
      form.elements.parea.value = f.parea = pa;
    }

    // A new shop photo was picked: upload it first, then save the form with its link.
    if ((editing ? editing.kind : kind) === "place" && shopChoice && shopChoice.blob && API) {
      if (sending) return;
      if (AUTH_ON && !authValid()) { updateGate(); toast("Please sign in again", "Your session expired."); return; }
      sending = true;
      var pb = $("#submit-go"), pbt = pb.textContent; pb.disabled = true; pb.textContent = "Uploading photo…";
      api({ action: "upload_shop_photo", blob: shopChoice.blob }).then(function (r) {
        if (!r || !r.ok) throw new Error((r && r.error) || "Couldn't upload the photo");
        form.elements.pphoto.value = r.url; shopChoice = null;
        sending = false; pb.disabled = false; pb.textContent = pbt;
        if (form.requestSubmit) form.requestSubmit(); else form.dispatchEvent(new Event("submit", { cancelable: true }));
      }).catch(function (err) { sending = false; pb.disabled = false; pb.textContent = pbt; toast("Couldn't upload the photo", (err && err.message) || ""); });
      return;
    }

    // A new crew logo was picked: upload it first, then save the form with its link.
    if ((editing ? editing.kind : kind) === "crew" && logoChoice && logoChoice.blob && API) {
      if (sending) return;
      if (AUTH_ON && !authValid()) { updateGate(); toast("Please sign in again", "Your session expired."); return; }
      sending = true;
      var lb = $("#submit-go"), lbt = lb.textContent; lb.disabled = true; lb.textContent = "Uploading logo…";
      api({ action: "upload_logo", blob: logoChoice.blob }).then(function (r) {
        if (!r || !r.ok) throw new Error((r && r.error) || "Couldn't upload the logo");
        form.elements.logo.value = r.url; logoChoice = null;
        sending = false; lb.disabled = false; lb.textContent = lbt;
        if (form.requestSubmit) form.requestSubmit(); else form.dispatchEvent(new Event("submit", { cancelable: true }));
      }).catch(function (err) { sending = false; lb.disabled = false; lb.textContent = lbt; toast("Couldn't upload the logo", (err && err.message) || ""); });
      return;
    }

    var logo = (f.logo || "").trim();
    var logoPath = /^https?:\/\//i.test(logo) ? logo : (logo ? "club_logos/" + logo : "");

    function payloadFor(k) {
      var pl = k === "meet"
        ? { kind: "meet", title: f.title, type: f.type, audience: f.audience || "all", host: f.host, visibility: f.visibility || "public", start: f.start, end: f.end, place: f.place, details: f.details, link: f.link, route: route.length ? route.slice() : null,
            post_as_media: $("#media-post-row") && !$("#media-post-row").hidden ? f.post_as_media === "1" : undefined }
        : k === "place"
        ? { kind: "place", name: f.pname, category: f.pcategory, area: f.parea, tags: new FormData(form).getAll("ptag").concat(new FormData(form).getAll("pfeat").map(function (k) { return "spot:" + k; })).join(", "),
            hours: f.hours, phone: f.phone, link: f.plink, details: f.pdetails, photo: f.pphoto || "" }
        : { kind: "crew", name: f.name, club: f.club || "car", area: f.area, color: f.color, radius: f.radius, logo: logoPath, link: f.pagelink,
            links: [f.pagelink, f.pagelink2, f.pagelink3].filter(function (x) { return x && x.trim(); }), tags: f.tags,
            about: f.about || "", join_rules: f.join_rules || "", join_mode: f.join_mode || "open", founded: f.founded || "" };
      pl.lat = picked[0]; pl.lng = picked[1];
      return pl;
    }

    // ---- Edit: save changes to an existing post (yours, or any if you're the admin) ----
    if (editing && API) {
      if (sending) return;
      sending = true;
      var sbtn = $("#submit-go"); sbtn.disabled = true; sbtn.textContent = "Saving…";
      var up = payloadFor(editing.kind); up.action = "update"; up.id = editing.id;
      if (editing.kind === "place") up.old_photo = editing.photo || "";
      api(up)
        .then(function (r) {
          if (r.auth) { updateGate(); throw new Error("Please sign in again."); }
          if (!r.ok) throw new Error(r.error || "Couldn't save");
          if (editing.repost) return api({ action: "admin_restore", kind: "meet", id: editing.id }).then(function (r2) {
            if (!r2.ok) throw new Error(r2.error || "Saved, but couldn't put it back on the map");
            return "reposted";
          });
        })
        .then(function (res) {
          editing = null; adminDirty = false; closeModal();
          toast(res === "reposted" ? "Reposted ✅" : "Saved ✅", "Refreshing the map…", 3000);
          setTimeout(function () { location.reload(); }, 900);
        })
        .catch(function (err) { toast("Couldn't save", err.message); })
        .then(function () { sending = false; sbtn.disabled = false; if (editing) sbtn.textContent = editing.repost ? "Repost" : "Save changes"; });
      return;
    }

    // ---- Live mode: send to the Google Sheet for approval ----
    if (API) {
      if (sending) return;
      sending = true;
      var btn = $("#submit-go"); btn.disabled = true; btn.textContent = "Sending…";
      var payload = payloadFor(kind); payload.contact = f.contact; payload.website = f.website;
      payload.action = "submit";
      if (picked && PIN_OK && pinOdd()) payload.pin_flag = pinOdd();   // update-76: kept an odd pin → admin checks it first
      if (AUTH_ON && !authValid()) { sending = false; btn.disabled = false; btn.textContent = "Submit for approval"; updateGate(); toast("Please sign in again", "Your session expired."); return; }
      BE.call(payload)
        .then(function (res) {
          if (res.auth) { updateGate(); throw new Error("Please sign in again."); }
          if (!res.ok) throw new Error(res.error || "Couldn't send");
          closeModal(); form.reset(); picked = null; $("#pick-coords").textContent = "No location yet"; $("#dt-hint").textContent = "";
          if (res.live) { toast("Posted — it's live ✅", "Refreshing the map…", 4000); setTimeout(function () { location.reload(); }, 1800); }
          else { toast("Sent for approval ✅", ({ meet: "Your meet", crew: "Your crew", place: "The shop" }[kind]) + " will show on the map once an admin approves it. Check “My posts” under your account.", 7000); setTimeout(function () { maybeAskPush("post"); }, 1500); }
        })
        .catch(function (err) { toast("Couldn't send", (err && err.message && err.message !== "Failed to fetch") ? err.message : "Check your connection and try again."); })
        .then(function () { sending = false; btn.disabled = false; btn.textContent = "Submit for approval"; });
      return;
    }

    // ---- No Sheet configured: generate a block to paste into the data files ----
    var obj, file;
    if (kind === "meet") {
      obj = { id: slug(f.title) + "-" + f.start.slice(0, 10), title: f.title, type: f.type, host: f.host, start: f.start };
      if (f.end) obj.end = f.end;
      obj.place = f.place; obj.coords = picked; obj.details = f.details; obj.link = f.link;
      file = "data/events.js";
    } else {
      obj = { id: slug(f.name), name: f.name, logo: logoPath, color: f.color, area: f.area, link: f.pagelink,
              tags: (f.tags || "").split(",").map(function (t) { return t.trim(); }).filter(Boolean),
              turf: { center: picked, radius: Math.round((+f.radius || 3) * 1000) } };
      file = "data/crews.js";
    }
    var code = JSON.stringify(obj, null, 2).replace(/"([a-z]+)":/g, "$1:")
      .replace(/\[\s+(-?[\d.]+),\s+(-?[\d.]+)\s+\]/g, "[$1, $2]") + ",";
    $("#out-file").textContent = file;
    $("#out-code").textContent = code;
    $("#out").hidden = false;
    var send = $("#btn-send");
    if (safeUrl(CFG.submitFormUrl)) { send.hidden = false; send.href = CFG.submitFormUrl; } else send.hidden = true;
    $("#out").scrollIntoView({ behavior: "smooth", block: "nearest" });
  });
  $("#btn-copy").onclick = function () { copy($("#out-code").textContent, "Copied", "Paste it into " + $("#out-file").textContent); };

  /* ---------------- boot ---------------- */
  renderMeets();
  renderCrews();
  renderPlaceFilters(); renderPlaces();

  var newCount = EVENTS.filter(isNew).length;
  if (newCount) { $("#new-badge").textContent = newCount; $("#new-badge").title = newCount + " new meet" + (newCount === 1 ? "" : "s"); $("#new-badge").hidden = false; }
  if (!$("#tab-meets").hidden && !newCount) markSeen();
  if (firstVisit) markSeen();

  // Heads-up for anything in the next 24 h
  var soon = EVENTS.filter(function (e) { return isLive(e) || e.startD - Date.now() < 864e5; });
  if (soon.length) setTimeout(function () {
    toast(soon.length === 1 ? "🏁 " + soon[0].title : "🏁 " + soon.length + " meets in the next 24h", soon.length === 1 ? countdown(soon[0]) + " · " + (soon[0].place || "") : "Check the Meets tab.", 7000);
  }, 900);

  // The site's own social pages (footer on desktop, account menu on phones)
  (function () {
    var links = (CFG.siteSocials || []).map(safeUrl).filter(Boolean).slice(0, 4);
    $$("[data-site-soc]").forEach(function (w) {
      w.hidden = !links.length;
      w.innerHTML = links.length ? "<span class='follow-lbl'>Follow us</span>" + links.map(function (u) { return socialIcon(u, "Street Archive"); }).join("") : "";
    });
  })();

  // "Support the developer" (website + home-screen app only — never in the Play app)
  (function () {
    var kofi = safeUrl(CFG.tipUrl), qr = /^[\w\/.\-]+\.(png|jpe?g|webp)$/i.test(CFG.gcashQr || "") ? CFG.gcashQr : "";
    var show = !!(kofi || qr) && !IN_PLAY_APP;
    TIP_SHOWN = show;
    $$("[data-tip]").forEach(function (a) { a.hidden = !show; });
    $$("[data-tip-wrap]").forEach(function (w) { w.hidden = !show; });
    if (!show) return;
    $("#tip-kofi").hidden = !kofi; if (kofi) $("#tip-kofi").href = kofi;
    $("#tip-gcash").hidden = !qr;
    document.addEventListener("click", function (e) {
      if (e.target.closest("[data-tip]")) {
        e.preventDefault();
        if (qr && !$("#tip-qr").getAttribute("src")) { $("#tip-qr").src = qr; $("#tip-qr-save").href = qr; }
        $("#acct-menu").hidden = true; $("#tip-panel").hidden = false;
      } else if (e.target.closest("[data-tip-close]") || e.target.id === "tip-panel") $("#tip-panel").hidden = true;
    });
  })();

  // Dec 28: check the 🪫 Save data switch (one tiny row, at most every 10 min). Works even while the goal bar is hidden.
  (function () {
    if (!BE || !BE.goalGet) return;
    if (Date.now() - (+store.get("sdAt", 0) || 0) < 10 * 60 * 1000) return;
    setTimeout(function () {
      BE.goalGet().then(function (r) {
        if (!r || !r.ok) return;
        store.set("sdAt", Date.now());
        try { if (r.saveData) localStorage.setItem("sa:saveData", "1"); else localStorage.removeItem("sa:saveData"); } catch (e) {}
      }).catch(function () {});
    }, 5000);
  })();
  // "Keep Street Archive alive" goal bar. Off until GOAL_BAR_LIVE = true (or #goaltest on this device). Never shown in the Play app
  // (it follows the tip link's rule). One tiny read of the goal row, remembered for 10 minutes; nothing is requested while it's off.
  (function () {
    // #goaltest turns the preview on for this device, #goaltestoff turns it off again
    if (/goaltestoff/.test(location.hash)) { try { localStorage.removeItem("sa-goaltest"); } catch (e) {} }
    else if (/goaltest/.test(location.hash)) { try { localStorage.setItem("sa-goaltest", "1"); } catch (e) {} }
    var preview = false; try { preview = localStorage.getItem("sa-goaltest") === "1"; } catch (e) {}
    if (!(GOAL_BAR_LIVE || preview) || !TIP_SHOWN || !BE) return;
    var TTL = 10 * 60 * 1000, HIDE_MS = 7 * 24 * 3600 * 1000;
    var fab = $("[data-goal-fab]");
    function paint(g) {
      // Dec 21: no goal amount and no bar — just what this month has raised. A total saved in an earlier month counts as ₱0
      // (it starts fresh on the 1st, Manila time); update the month's total in Admin → Goal.
      var raised = Math.max(0, Math.round(+g.raised || 0));
      var mStart = Date.parse(new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 7) + "-01T00:00:00+08:00");
      if (g.at && Date.parse(g.at) < mStart) raised = 0;
      $$("[data-goal-line]").forEach(function (e) {
        e.innerHTML = raised ? "<b>" + esc(peso(raised)) + "</b> raised this month" : "Be the first to chip in this month";
      });
      $$("[data-goal]").forEach(function (e) { e.hidden = false; });
      if (fab) fab.hidden = false;
    }
    goalApply = paint;
    function hiddenNow() { var t = +store.get("goalHide", 0) || 0; return !!t && Date.now() - t < HIDE_MS; }
    if (fab) fab.classList.toggle("min", hiddenNow());
    // phones: ✕ or tapping the card (which opens the tip panel) shrinks it to a small ☕ for 7 days
    document.addEventListener("click", function (e) {
      if (!fab) return;
      if (e.target.closest("[data-goal-open]")) { store.set("goalHide", 0); fab.classList.remove("min"); return; }   // ☕ brings the full card back
      if (!(e.target.closest("[data-goal-x]") || e.target.closest("[data-goal-card]"))) return;
      store.set("goalHide", Date.now()); fab.classList.add("min");
    });
    var cached = store.get("goal", null);
    if (cached) paint(cached);
    if (cached && Date.now() - (cached.ts || 0) < TTL) return;
    setTimeout(function () {
      BE.goalGet().then(function (r) {
        if (r && r.ok) { var g = { raised: r.raised, goal: r.goal, at: r.at, ts: Date.now() }; store.set("goal", g); paint(g);
          try { if (r.saveData) localStorage.setItem("sa:saveData", "1"); else localStorage.removeItem("sa:saveData"); } catch (e) {} }
        else if (!cached && !GOAL_BAR_LIVE) paint({ raised: 0, goal: 1500 });   // preview before update-30 is run: show the design with 0
      }).catch(function () {});
    }, 1500);
  })();

  // ===== 💬 Crew chat (update-75, Dec 21) =====
  // One group chat per crew, members only (the database enforces it). Text only. Live updates only while a chat is open.
  // Off for everyone until CHAT_LIVE = true; preview on this device with #chattest (turn off with #chattestoff).
  var CHAT_LIVE = true;   // Dec 27: crew chat launched after the usage check
  (function () {
    if (/chattestoff/.test(location.hash)) { try { localStorage.removeItem("sa-chattest"); } catch (e) {} }
    else if (/chattest/.test(location.hash)) { try { localStorage.setItem("sa-chattest", "1"); } catch (e) {} }
  })();
  function chatOn() { var p = false; try { p = localStorage.getItem("sa-chattest") === "1"; } catch (e) {} return !!BE && !!BE.chatSubscribe && (CHAT_LIVE || p); }
  var CHATS = null, CHAT_UNREAD = 0, CHAT_AT = 0, CHAT = null;   // CHAT = the open chat (crew chat, or a DM when CHAT.kind === 'dm')
  var DMS = null, DM_UNREAD = 0, DM_REQ = 0, DM_AT = 0;   // 💬 DMs (Jan 2, update-102)
  function dmOn() { return chatOn() && !!BE.dmSubscribe; }
  function chatTime(at) {
    var d = new Date(at), now = new Date();
    var t = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila" });
    if (d.toDateString() === now.toDateString()) return t;
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "Asia/Manila" }) + ", " + t;
  }
  function chatLogo(c) { var l = goodLogo(c.logo || ""); return l ? "<img src='" + esc(thumb(l)) + "' alt=''>" : "<b>" + esc(initials(c.name || "?")) + "</b>"; }
  function setChatDot() {
    var dot = $("#feed-dot"); if (dot && (CHAT_UNREAD > 0 || DM_UNREAD > 0 || DM_REQ > 0)) dot.hidden = false;
  }
  function loadChats(force) {
    if (!chatOn() || !authValid()) return Promise.resolve(null);
    if (!force && CHATS && Date.now() - CHAT_AT < 120000) { renderChatSec(); return Promise.resolve(CHATS); }
    return api({ action: "chat_list" }).then(function (r) {
      if (!r || !r.ok) return null;
      CHATS = r.items; CHAT_AT = Date.now();
      CHAT_UNREAD = CHATS.reduce(function (t, c) { return t + (c.unread || 0); }, 0);
      renderChatSec(); setChatDot();
      return CHATS;
    }).catch(function () { return null; });
  }
  function renderChatSec() {
    var sec = $("#chat-sec"); if (!sec) return;
    if (!CHATS || !CHATS.length) { sec.innerHTML = ""; return; }
    var shut = store.get("chatShut", false);
    // Dec 29: the whole section is a card (blue chat tint), so it stands out from the Feed headings; when folded it still shows the crews + what's new
    var names = CHATS.map(function (c) { return c.name; }).slice(0, 2).join(", ") + (CHATS.length > 2 ? " +" + (CHATS.length - 2) : "");
    var sub = CHAT_UNREAD ? CHAT_UNREAD + " new message" + (CHAT_UNREAD === 1 ? "" : "s") : names;
    sec.innerHTML = "<div class='chat-sec" + (shut ? " shut" : "") + (CHAT_UNREAD ? " has-new" : "") + "'><button type='button' class='chat-sec-h' data-chat-shut>" +
      "<span class='chat-sec-logos'>" + CHATS.slice(0, 3).map(function (c) { return "<span class='chat-logo'>" + chatLogo(c) + "</span>"; }).join("") + "</span>" +
      "<span class='chat-sec-t'><b>💬 Crew chats</b><small>" + esc(sub) + "</small></span>" +
      (CHAT_UNREAD ? "<b class='chat-badge'>" + (CHAT_UNREAD > 98 ? "99+" : CHAT_UNREAD) + "</b>" : "") + "<i class='chev'>›</i></button>" +
      "<ul class='chat-list'>" + CHATS.map(function (c) {
        var last = c.last_at ? (c.last_mine ? "You: " : (c.last_name ? c.last_name.split(" ")[0] + ": " : "")) + shareText(c.last_body || "") : "Say hi to your crew 👋";
        return "<li><button type='button' class='chat-row" + (c.unread ? " unread" : "") + "' data-chat-open='" + esc(c.id) + "'>" +
          "<span class='chat-logo'>" + chatLogo(c) + "</span><span class='chat-mid'><b>" + esc(c.name) + "</b><small>" + esc(last) + "</small></span>" +
          "<span class='chat-end'>" + (c.last_at ? "<small>" + esc(agoText(c.last_at)) + "</small>" : "") + (c.unread ? "<b class='chat-badge'>" + (c.unread > 98 ? "99+" : c.unread) + "</b>" : "") + "</span></button></li>";
      }).join("") + "</ul></div>";
  }
  document.addEventListener("click", function (e) {
    if (e.target.closest("[data-chat-shut]")) {
      var s = e.target.closest(".chat-sec"); s.classList.toggle("shut"); store.set("chatShut", s.classList.contains("shut")); return;
    }
    var o = e.target.closest("[data-chat-open]"); if (o) { e.preventDefault(); openChat(o.dataset.chatOpen); }
  });

  // --- the chat screen ---
  function chatSheet() {
    var s = $("#chat-sheet"); if (s) return s;
    s = document.createElement("div"); s.id = "chat-sheet"; s.className = "chat-sheet"; s.hidden = true;
    s.setAttribute("role", "dialog"); s.setAttribute("aria-modal", "true");
    s.innerHTML = "<div class='chat-top'><button type='button' class='chat-back' data-chat-close aria-label='Back'>‹</button>" +
      "<span class='chat-logo' id='chat-logo'></span><div class='chat-title'><b id='chat-name'></b><small id='chat-sub'>Crew chat · members only</small></div>" +
      "<button type='button' class='chat-del' id='chat-del' data-dm-clear hidden>🗑 Delete chat</button></div>" +
      "<div class='chat-msgs' id='chat-msgs'></div>" +
      "<form class='chat-form' id='chat-form'><textarea id='chat-in' rows='1' maxlength='1000' placeholder='Message your crew…' autocomplete='off'></textarea>" +
      "<button type='submit' class='chat-send' id='chat-send' aria-label='Send'><svg viewBox='0 0 24 24' aria-hidden='true'><path d='M3.4 20.4 21 12 3.4 3.6 3.4 10l12.6 2-12.6 2z'/></svg></button></form>";
    document.body.appendChild(s);
    var inp = $("#chat-in");
    inp.addEventListener("input", function () { inp.style.height = "auto"; inp.style.height = Math.min(120, inp.scrollHeight) + "px"; });
    inp.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && !e.shiftKey && !("ontouchstart" in window)) { e.preventDefault(); $("#chat-form").requestSubmit(); }
    });
    $("#chat-form").addEventListener("submit", function (e) { e.preventDefault(); sendChat(); });
    $("#chat-msgs").addEventListener("scroll", function () {
      var m = $("#chat-msgs"); if (m.scrollTop < 60 && CHAT && CHAT.more && !CHAT.loading) loadOlder();
    });
    s.addEventListener("click", function (e) {
      if (e.target.closest("[data-chat-close]")) { closeChat(); return; }
      var act = e.target.closest("[data-chat-act]");
      if (act) { chatAct(act.dataset.chatAct, +act.dataset.id); return; }
      var b = e.target.closest(".cm-b");
      $$(".cm.picked").forEach(function (x) { if (!b || !x.contains(b)) x.classList.remove("picked"); });
      if (b) b.closest(".cm").classList.toggle("picked");
      var who = e.target.closest("[data-profile]"); if (who) closeChat();
    });
    window.addEventListener("popstate", function () { if (CHAT && !s.hidden) closeChat(true); });
    return s;
  }
  function openChat(crewId) {
    if (!chatOn()) return;
    if (!authValid()) { toast("Sign in to chat", "Crew chat is for crew members."); return; }
    var info = (CHATS || []).filter(function (c) { return c.id === crewId; })[0] || {};
    var cr = crewById[crewId] || {};
    var s = chatSheet();
    if (CHAT && CHAT.stop) CHAT.stop();
    CHAT = { kind: "crew", id: crewId, items: [], who: {}, lead: false, more: false, loading: false, readT: null };
    $("#chat-sub").textContent = "Crew chat · members only"; $("#chat-in").placeholder = "Message your crew…"; $("#chat-form").hidden = false; $("#chat-del").hidden = true;
    $("#chat-name").textContent = info.name || cr.name || "Crew chat";
    $("#chat-logo").innerHTML = chatLogo({ name: info.name || cr.name, logo: info.logo || cr.logo });
    $("#chat-msgs").innerHTML = "<p class='muted small chat-note'>Loading…</p>";
    s.hidden = false; document.body.classList.add("chat-open");
    try { history.pushState({ chat: crewId }, "", location.pathname + location.search + "#chat=" + encodeURIComponent(crewId)); } catch (e) {}
    var me = (BE.user() || {}).id;
    api({ action: "chat_page", crew_id: crewId }).then(function (r) {
      if (!CHAT || CHAT.id !== crewId) return;
      if (!r || !r.ok) { $("#chat-msgs").innerHTML = "<p class='muted small chat-note'>" + esc((r && r.error) || "Couldn't open this chat.") + "</p>"; $("#chat-form").hidden = true; return; }
      $("#chat-form").hidden = false;
      CHAT.lead = !!r.lead; CHAT.items = r.items || []; CHAT.more = CHAT.items.length >= 50; CHAT.me = me;
      CHAT.items.forEach(function (m) { if (m.user_id) CHAT.who[m.user_id] = { name: m.name, avatar: m.avatar }; });
      drawChat(true); markRead();
      CHAT.stop = BE.chatSubscribe(crewId, onLive);
      setTimeout(loadSeen, 3500);
      if (!("ontouchstart" in window)) $("#chat-in").focus();
    });
  }
  // Dec 28: 📍 share a meet or place into a crew chat. Stored as a normal message: a readable first line + a [[meet:id]] / [[place:id]] tag,
  // drawn as a card with the item's live info (no new tables). Members-only meets can only go to the hosting crew's chat.
  var SHARE_RE = /\[\[(meet|place):([^\]\s]{1,160})\]\]/;
  function shareText(b) { return String(b || "").replace(/\s*\[\[(meet|place|sys):[^\]]*\]\]\s*/g, " ").trim(); }
  // Dec 29 (update-95): automatic posts in crew chats — 👥 pulling up, 🏁 new crew meet, 👋 joined. Drawn as a small centred line.
  var SYS_RE = /\[\[sys:(go|meet|join)\]\]/;
  function chatSysHtml(m, mine) {
    var k = SYS_RE.exec(m.body || "")[1], mt = SHARE_RE.exec(m.body || ""), mid = mt && mt[1] === "meet" ? mt[2] : "";
    var who = "<b>" + (mine ? "You" : esc(m.name || "A member")) + "</b>", e = mid ? eventById[mid] : null;
    var title = e ? e.title : String(m.body || "").split("\n")[0].replace(/^\S+\s+(Pulling up to|New meet:)\s*/, "");
    if (k === "go") return "👥 " + who + (mine ? " are" : " is") + " pulling up to " + (mid ? "<a href='#' data-chat-goto='meet:" + esc(mid) + "'>" + esc(title) + "</a>" : esc(title));
    if (k === "meet") return "🏁 " + who + " posted a new meet" + (mid ? shareCardHtml("meet", mid) : "");
    return "👋 " + who + " joined the crew";
  }
  // Dec 31: "🏙️ 3D" button in meet / crew / place popups → opens the 3D view centred on it
  function btn3d(kind, id) { return has3d() ? "<button type='button' class='btn sm' data-3d='" + kind + ":" + esc(id) + "'>🏙️ 3D view</button>" : ""; }
  document.addEventListener("click", function (ev) {
    var b = ev.target.closest("[data-3d]"); if (!b) return;
    ev.preventDefault(); ev.stopPropagation();
    var v = b.dataset["3d"].split(":"), kind = v[0], id = v.slice(1).join(":"), at = null;
    if (kind === "meet" && eventById[id]) at = eventById[id].coords;
    else if (kind === "crew" && crewById[id]) at = crewById[id]._pos;
    else if (kind === "place" && placeById[id]) at = placeById[id].coords;
    if (!at) return;
    map.closePopup(); closePanelOnMobile();
    window.SA_APP.open3d({ at: at, kind: kind, id: id });
  });
  function chatShareBtn(kind, id) {
    if (!chatOn() || !authValid()) return "";
    return "<button class='btn sm' data-chat-share='" + kind + ":" + esc(id) + "'>💬 Send to crew</button>";
  }
  function chatBodyHtml(body) {
    var mt = SHARE_RE.exec(body || "");
    if (!mt) return esc(body || "").replace(/\n/g, "<br>");
    var kind = mt[1], id = mt[2], note = shareText(String(body).replace(/^📍 Shared an? (meet|place): .*$/m, ""));
    return (note ? esc(note).replace(/\n/g, "<br>") + "<br>" : "") + shareCardHtml(kind, id);
  }
  function shareCardHtml(kind, id) {
    if (kind === "meet") {
      var e = eventById[id];
      if (!e) return "<div class='sh-card gone'><small>🏁 Meet</small><b>This meet isn't on the map anymore</b></div>";
      var over = meetOver(e), n = GOING[e.id] || 0, mine = MYRSVP[e.id] !== undefined;
      return "<div class='sh-card'><small>🏁 " + esc(TYPE_LABEL[e.type] || "Meet") + (over ? " · ended" : "") + "</small><b>" + esc(e.title) + "</b>" +
        "<span>" + esc(fmtFull.format(e.startD)) + (e.place ? " · " + esc(e.place) : "") + (n ? " · " + n + (over ? " pulled up" : " pulling up") : "") + "</span>" +
        "<div class='sh-btns'><button type='button' class='btn sm' data-chat-goto='meet:" + esc(e.id) + "'>Open on map</button>" +
        (!over && e._src === "sheet" && BE ? (mine ? "<span class='sh-going'>✓ You're pulling up</span>" : "<button type='button' class='btn sm btn-accent' data-chat-rsvp='" + esc(e.id) + "'>I'm pulling up</button>") : "") + "</div></div>";
    }
    var p = placeById[id];
    if (!p) return "<div class='sh-card gone'><small>📍 Place</small><b>This place isn't on the map anymore</b></div>";
    return "<div class='sh-card'><small>📍 " + esc(catOf(p).label) + "</small><b>" + esc(p.name) + "</b>" + (p.area ? "<span>" + esc(p.area) + "</span>" : "") +
      "<div class='sh-btns'><button type='button' class='btn sm' data-chat-goto='place:" + esc(p.id) + "'>Open on map</button></div></div>";
  }
  function sendShare(crewId, kind, id) {
    var it = kind === "meet" ? eventById[id] : placeById[id]; if (!it) return;
    var title = String(kind === "meet" ? it.title : it.name).replace(/\s+/g, " ").slice(0, 120);
    var body = "📍 Shared a" + (kind === "meet" ? " meet: " : " place: ") + title + "\n[[" + kind + ":" + id + "]]";
    var name = ((CHATS || []).filter(function (c) { return c.id === crewId; })[0] || {}).name || "your crew";
    api({ action: "chat_send", crew_id: crewId, body: body }).then(function (r) {
      if (!r || !r.ok) { toast("Couldn't send", (r && r.error) || ""); return; }
      CHAT_AT = 0;
      var t = toast("Sent to " + name + " 💬", "Tap to open the chat.", 5000);
      if (t && t.addEventListener) t.addEventListener("click", function () { openChat(crewId); });
    }).catch(function (er) { toast("Couldn't send", (er && er.message) || ""); });
  }
  function pickShareCrew(kind, id) {
    var e = kind === "meet" ? eventById[id] : null;
    loadChats(true).then(function (list) {
      var crews = (list || []).filter(function (c) { return !(e && e.visibility === "crew") || c.id === e.host; });
      if (!crews.length) { toast(e && e.visibility === "crew" ? "Members-only meet" : "No crew chat yet", e && e.visibility === "crew" ? "This meet can only be sent to its own crew's chat." : "Join a crew to use crew chats."); return; }
      if (crews.length === 1) { sendShare(crews[0].id, kind, id); return; }
      var o = $("#chat-pick");
      if (!o) { o = document.createElement("div"); o.id = "chat-pick"; o.className = "modal"; document.body.appendChild(o);
        o.addEventListener("click", function (ev) { var b = ev.target.closest("[data-pick-crew]"); if (b) { o.hidden = true; sendShare(b.dataset.pickCrew, o.dataset.kind, o.dataset.id); } else if (ev.target === o || ev.target.closest("[data-pick-x]")) o.hidden = true; }); }
      o.dataset.kind = kind; o.dataset.id = id;
      o.innerHTML = "<div class='modal-card chat-pick-card'><button class='modal-x' data-pick-x aria-label='Close'>×</button><h2>Send to which crew?</h2>" +
        crews.map(function (c) { return "<button type='button' class='btn chat-pick-row' data-pick-crew='" + esc(c.id) + "'>" + mavHtml("", c.logo, c.name) + "<span>" + esc(c.name) + "</span></button>"; }).join("") + "</div>";
      o.hidden = false;
    });
  }
  document.addEventListener("click", function (ev) {
    var sh = ev.target.closest("[data-chat-share]"), go = ev.target.closest("[data-chat-goto]"), rv = ev.target.closest("[data-chat-rsvp]");
    if (!sh && !go && !rv) return;
    ev.preventDefault(); ev.stopPropagation();
    if (sh) { var v = sh.dataset.chatShare.split(":"); pickShareCrew(v[0], v.slice(1).join(":")); return; }
    if (go) { var g = go.dataset.chatGoto.split(":"), gid = g.slice(1).join(":"); closeChat(); setTimeout(function () { if (g[0] === "meet") focusMeet(gid); else focusPlace(gid); }, 250); return; }
    if (rv) { rv.disabled = true; sendRsvp(rv.dataset.chatRsvp, "").then(function () { if (CHAT) drawChat(false); }).catch(function (er) { rv.disabled = false; toast("Couldn't save", (er && er.message) || ""); }); }
  });
  function closeChat(fromPop) {
    var s = $("#chat-sheet"); if (!s || s.hidden) return;
    if (CHAT && CHAT.stop) CHAT.stop();
    if (CHAT) { clearTimeout(CHAT.seenT); markRead(true); }
    var wasDm = CHAT && CHAT.kind === "dm";
    CHAT = null; s.hidden = true; document.body.classList.remove("chat-open");
    if (!fromPop && /^#(chat|dm|dmu)=/.test(location.hash)) { try { history.back(); } catch (e) {} }
    setTimeout(function () { if (wasDm) loadDms(true); else loadChats(true); }, 600);
  }
  function onLive(ev, row) {
    if (!CHAT || (CHAT.kind === "dm" ? row.thread_id !== CHAT.tid : row.crew_id !== CHAT.id)) return;
    var have = CHAT.items.filter(function (m) { return m.id === row.id; })[0];
    if (ev === "UPDATE" && have) { have.deleted = row.deleted; have.body = row.deleted ? "" : row.body; drawChat(false); return; }
    if (ev !== "INSERT" || have) return;
    var add = function (w) {
      if (!CHAT || CHAT.items.some(function (m) { return m.id === row.id; })) return;
      CHAT.items.push({ id: row.id, user_id: row.user_id, body: row.body, deleted: row.deleted, at: row.created_at, name: w.name, avatar: w.avatar });
      CHAT.items.sort(function (a, b) { return a.id - b.id; });
      drawChat(nearBottom()); markRead();
      if (CHAT.seenT) { clearTimeout(CHAT.seenT); CHAT.seenT = setTimeout(loadSeen, 4000); }
    };
    if (CHAT.kind === "dm" && row.user_id && row.user_id !== CHAT.me) CHAT.otherRead = Math.max(CHAT.otherRead || 0, row.id);   // they wrote, so they've read
    if (CHAT.who[row.user_id]) add(CHAT.who[row.user_id]);
    else BE.chatWho(row.user_id).then(function (w) { if (CHAT) CHAT.who[row.user_id] = w; add(w); });
  }
  function nearBottom() { var m = $("#chat-msgs"); return !m || m.scrollHeight - m.scrollTop - m.clientHeight < 120; }
  function markRead(now) {
    if (!CHAT || !CHAT.items.length) return;
    var id = CHAT.items[CHAT.items.length - 1].id, crew = CHAT.id;
    if (CHAT.readId >= id) return;
    clearTimeout(CHAT.readT);
    var dm = CHAT.kind === "dm" ? CHAT.tid : 0;
    if (dm && CHAT.status === "request" && CHAT.requester !== CHAT.me) return;   // a request isn't marked "Seen" until it's accepted
    var go = function () { if (CHAT && CHAT.id === crew) CHAT.readId = id; api(dm ? { action: "dm_read", thread: dm, id: id } : { action: "chat_read", crew_id: crew, id: id }).catch(function () {}); };
    if (now) go(); else CHAT.readT = setTimeout(go, 2500);
  }
  function drawChat(toBottom) {
    var box = $("#chat-msgs"); if (!box || !CHAT) return;
    var keep = box.scrollHeight - box.scrollTop;
    if (!CHAT.items.length) {
      box.innerHTML = CHAT.kind === "dm" ? "<div class='chat-empty'><b>💬 Say hi to " + esc((CHAT.other.name || "them").split(" ")[0]) + "</b><p class='muted small'>" +
          (CHAT.status === "request" ? "You don't follow each other yet, so your message goes to their <b>message requests</b>. You can send up to 3 messages until they accept." : "Only the two of you can see this chat.") + "</p></div>"
        : "<div class='chat-empty'><b>💬 This is your crew's chat</b><p class='muted small'>Only members of this crew can see it. Plan meets, share spots, hype each other up.</p></div>";
      return;
    }
    var h = CHAT.more ? "<p class='muted small chat-note'>Scroll up for older messages</p>" : "<p class='muted small chat-note'>Messages are kept for 60 days.</p>", prev = null;
    if (CHAT.kind === "dm") CHAT.items.forEach(function (m) { if (!m.name) { var w = m.user_id === CHAT.me ? {} : CHAT.other; m.name = w.name; m.avatar = w.avatar; } });
    CHAT.items.forEach(function (m) {
      var mine = m.user_id && m.user_id === CHAT.me;
      var gap = !prev || prev.user_id !== m.user_id || prev.sys || new Date(m.at) - new Date(prev.at) > 10 * 60000;
      if (!prev || new Date(m.at) - new Date(prev.at) > 30 * 60000) h += "<div class='chat-day'>" + esc(chatTime(m.at)) + "</div>";
      if (!m.deleted && SYS_RE.test(m.body || "")) {   // automatic post (update-95)
        h += "<div class='cm-sys' title='" + esc(chatTime(m.at)) + "'>" + chatSysHtml(m, mine) + "</div>";
        prev = { user_id: m.user_id, at: m.at, sys: true }; return;
      }
      var acts = m.deleted ? "" : (mine || CHAT.lead ? "<button type='button' data-chat-act='del' data-id='" + m.id + "'>Remove</button>" : "") +
        (!mine ? "<button type='button' data-chat-act='report' data-id='" + m.id + "'>Report</button>" : "");
      h += "<div class='cm" + (mine ? " mine" : "") + (gap ? " first" : "") + "'>" +
        (!mine ? "<span class='cm-av'>" + (gap ? "<a href='#' data-profile='" + esc(m.user_id || "") + "'>" + mavHtml("", m.avatar, m.name) + "</a>" : "") + "</span>" : "") +
        "<div class='cm-col'>" + (!mine && gap ? "<span class='cm-name'>" + esc(m.name || "Member") + "</span>" : "") +
        "<div class='cm-b" + (m.deleted ? " gone" : SHARE_RE.test(m.body || "") ? " cm-share" : "") + "' title='" + esc(chatTime(m.at)) + "'>" + (m.deleted ? "Message removed" : chatBodyHtml(m.body)) + "</div>" +
        (acts ? "<div class='cm-acts'><small>" + esc(chatTime(m.at)) + "</small>" + acts + "</div>" : "") + "</div></div>";
      prev = m;
    });
    h += seenHtml();
    if (CHAT.kind === "dm") h = dmBanner() + h;
    box.innerHTML = h;
    box.scrollTop = toBottom ? box.scrollHeight : box.scrollHeight - keep;
  }
  // Dec 29: 👀 "Seen by" under the latest message (like Messenger). Refreshed on open, when a message arrives, and every 30 s while open.
  function seenHtml() {
    if (CHAT && CHAT.kind === "dm") {   // DM: "Seen" under my last message once they've read it
      var lm = CHAT.items.length && CHAT.items[CHAT.items.length - 1];
      return lm && lm.user_id === CHAT.me && (CHAT.otherRead || 0) >= lm.id ? "<div class='chat-seen mine'><span>Seen</span></div>" : "";
    }
    if (!CHAT || !CHAT.seen || !CHAT.items.length) return "";
    var last = CHAT.items[CHAT.items.length - 1];
    var who = CHAT.seen.filter(function (s) { return s.read_id >= last.id && s.user_id !== CHAT.me && s.user_id !== last.user_id; });
    if (!who.length) return "";
    var names = who.map(function (s) { return (s.name || "Member").split(" ")[0]; });
    var txt = names.length <= 2 ? names.join(" and ") : names.slice(0, 2).join(", ") + " and " + (names.length - 2) + " other" + (names.length > 3 ? "s" : "");
    return "<div class='chat-seen" + (last.user_id === CHAT.me ? " mine" : "") + "'>" +
      who.slice(0, 4).map(function (s) { return mavHtml("seen", s.avatar, s.name); }).join("") + "<span>Seen by " + esc(txt) + "</span></div>";
  }
  function loadSeen() {
    if (!CHAT || CHAT.kind === "dm") return; var crew = CHAT.id;
    clearTimeout(CHAT.seenT);
    api({ action: "chat_seen", crew_id: crew }).then(function (r) {
      if (!CHAT || CHAT.id !== crew || !r || !r.ok) return;
      var before = seenHtml(); CHAT.seen = r.items || [];
      if (seenHtml() !== before) {
        var box = $("#chat-msgs"), old = box && box.querySelector(".chat-seen"), nb = nearBottom();
        if (old) old.remove();
        if (box) { box.insertAdjacentHTML("beforeend", seenHtml()); if (nb) box.scrollTop = box.scrollHeight; }
      }
    }).catch(function () {}).then(function () { if (CHAT && CHAT.id === crew) CHAT.seenT = setTimeout(loadSeen, 30000); });
  }
  function loadOlder() {
    if (!CHAT || !CHAT.items.length) return;
    CHAT.loading = true; var crew = CHAT.id;
    api(CHAT.kind === "dm" ? { action: "dm_page", thread: CHAT.tid, before: CHAT.items[0].id } : { action: "chat_page", crew_id: crew, before: CHAT.items[0].id }).then(function (r) {
      if (!CHAT || CHAT.id !== crew) return;
      CHAT.loading = false;
      if (!r || !r.ok) return;
      var old = r.items || []; CHAT.more = old.length >= 50;
      old.forEach(function (m) { if (m.user_id) CHAT.who[m.user_id] = { name: m.name, avatar: m.avatar }; });
      CHAT.items = old.concat(CHAT.items); drawChat(false);
    }).catch(function () { if (CHAT) CHAT.loading = false; });
  }
  function sendChat() {
    var inp = $("#chat-in"), body = (inp.value || "").trim(); if (!body || !CHAT || CHAT.sending) return;
    CHAT.sending = true; $("#chat-send").disabled = true; var crew = CHAT.id, isDm = CHAT.kind === "dm";
    api(isDm ? { action: "dm_send", user_id: CHAT.other.id, body: body } : { action: "chat_send", crew_id: crew, body: body }).then(function (r) {
      if (CHAT) { CHAT.sending = false; } $("#chat-send").disabled = false;
      if (!r || !r.ok) { toast("Couldn't send", (r && r.error) || ""); return; }
      if (isDm && CHAT && CHAT.id === crew) {   // first message creates the chat: start live updates now
        if (!CHAT.tid && r.thread) { $("#chat-del").hidden = false; CHAT.tid = r.thread; if (!CHAT.requester) CHAT.requester = CHAT.me; CHAT.stop = BE.dmSubscribe(r.thread, onLive); }
        if (r.status) CHAT.status = r.status; DM_AT = 0;
        if (CHAT.status === "open") { CHAT.readId = 0; }
      }
      inp.value = ""; inp.style.height = "auto";
      if (CHAT && CHAT.id === crew && !CHAT.items.some(function (m) { return m.id === r.id; })) {   // show it now; the live update may arrive a moment later
        var me = BE.user() || {};
        CHAT.items.push({ id: r.id, user_id: CHAT.me, body: body, deleted: false, at: r.at, name: me.name, avatar: me.picture });
        CHAT.readId = r.id; drawChat(true);
      }
    }).catch(function (e) { if (CHAT) CHAT.sending = false; $("#chat-send").disabled = false; toast("Couldn't send", (e && e.message) || ""); });
  }
  function chatAct(what, id) {
    if (what === "del") {
      if (!confirmSoft("Remove this message for everyone?")) return;
      api({ action: CHAT && CHAT.kind === "dm" ? "dm_delete" : "chat_delete", id: id }).then(function (r) {
        if (!r || !r.ok) { toast("Couldn't remove it", (r && r.error) || ""); return; }
        var m = CHAT && CHAT.items.filter(function (x) { return x.id === id; })[0]; if (m) { m.deleted = true; m.body = ""; drawChat(false); }
      });
    }
    if (what === "report") {
      var why = window.prompt("Report this message to Street Archive? Add a reason (optional):", "");
      if (why === null) return;
      api({ action: CHAT && CHAT.kind === "dm" ? "dm_report" : "chat_report", id: id, reason: why }).then(function (r) {
        toast(r && r.ok ? "Reported" : "Couldn't report it", r && r.ok ? "Thanks — Street Archive will take a look." : (r && r.error) || "");
      });
    }
  }
  function confirmSoft(q) { try { return window.confirm(q); } catch (e) { return true; } }
  // ===== 💬 DMs (Jan 2, update-102): one-to-one chats in the same chat screen. Mutuals / crew mates go straight in; anyone else = a request. =====
  function loadDms(force) {
    if (!dmOn() || !authValid()) return Promise.resolve(null);
    if (!force && DMS && Date.now() - DM_AT < 120000) { renderDmSec(); return Promise.resolve(DMS); }
    return api({ action: "dm_list" }).then(function (r) {
      if (!r || !r.ok) return null;
      DMS = r.items; DM_AT = Date.now();
      DM_UNREAD = DMS.filter(function (d) { return !d.incoming; }).reduce(function (t, d) { return t + (d.unread || 0); }, 0);
      DM_REQ = DMS.filter(function (d) { return d.incoming; }).length;
      renderDmSec(); setChatDot();
      return DMS;
    }).catch(function () { return null; });
  }
  function dmRow(d) {
    var last = d.last_body ? (d.last_mine ? "You: " : "") + String(d.last_body).replace(/\s+/g, " ") : "";
    return "<li" + (d.incoming ? " class='dm-reqi'" : "") + "><button type='button' class='chat-row" + (d.unread ? " unread" : "") + "' data-dm-open='" + esc(d.id) + "' data-dm-with='" + esc(d.other_id) + "'>" +
      "<span class='chat-logo dm-av'>" + mavHtml("", d.avatar || "", d.name || "?") + "</span><span class='chat-mid'><b>" + esc(d.name || "Member") + "</b><small>" +
      esc(d.sent_request && d.status === "request" ? "Request sent · " + last : last) + "</small></span>" +
      "<span class='chat-end'>" + (d.last_at ? "<small>" + esc(agoText(d.last_at)) + "</small>" : "") + (d.unread ? "<b class='chat-badge'>" + (d.unread > 98 ? "99+" : d.unread) + "</b>" : "") + "</span></button></li>";
  }
  function renderDmSec() {
    var sec = $("#dm-sec"); if (!sec) return;
    var inbox = (DMS || []).filter(function (d) { return !d.incoming; }), reqs = (DMS || []).filter(function (d) { return d.incoming; });
    var shut = store.get("dmShut", false), showReq = sec.dataset.req === "1";
    var sub = DM_UNREAD ? DM_UNREAD + " new message" + (DM_UNREAD === 1 ? "" : "s") : reqs.length ? reqs.length + " message request" + (reqs.length === 1 ? "" : "s") :
      inbox.length ? inbox.slice(0, 2).map(function (d) { return (d.name || "").split(" ")[0]; }).join(", ") + (inbox.length > 2 ? " +" + (inbox.length - 2) : "") : "Message anyone from their profile";
    sec.innerHTML = "<div class='chat-sec dm-sec" + (shut ? " shut" : "") + (DM_UNREAD || reqs.length ? " has-new" : "") + "'><button type='button' class='chat-sec-h' data-dm-shut>" +
      "<span class='chat-sec-t'><b>✉️ Messages</b><small>" + esc(sub) + "</small></span>" +
      (DM_UNREAD + reqs.length ? "<b class='chat-badge'>" + Math.min(99, DM_UNREAD + reqs.length) + "</b>" : "") + "<i class='chev'>›</i></button>" +
      "<ul class='chat-list'>" + (reqs.length ? "<li><button type='button' class='chat-row dm-req-row' data-dm-reqs>" +
        "<span class='chat-mid'><b>📨 Message requests (" + reqs.length + ")</b><small>From people you don't follow back</small></span><i class='chev" + (showReq ? " open" : "") + "'>›</i></button></li>" +
        (showReq ? reqs.map(dmRow).join("") : "") : "") +
      (inbox.length ? inbox.map(dmRow).join("") : "<li class='muted small dm-none'>No messages yet. Open someone's profile and tap 💬 Message.</li>") + "</ul></div>";
  }
  function dmBanner() {
    if (!CHAT || CHAT.kind !== "dm" || !CHAT.tid) return "";
    var first = esc((CHAT.other.name || "They").split(" ")[0]);
    if (CHAT.blocked) return "<div class='dm-banner'>🚫 You can't message each other.</div>";
    if (CHAT.status === "request" && CHAT.requester !== CHAT.me)
      return "<div class='dm-banner'><b>📨 " + first + " wants to message you</b><span class='muted small'>You don't follow each other. Reply or accept to move this to your inbox — they won't know you've seen it until you do.</span>" +
        "<div class='sh-btns'><button type='button' class='btn sm btn-accent' data-dm-answer='1'>Accept</button><button type='button' class='btn sm' data-dm-answer='0'>Delete</button>" +
        "<button type='button' class='btn sm' data-dm-block>🚫 Block</button></div></div>";
    if (CHAT.status === "request") return "<div class='dm-banner muted small'>📨 Sent as a message request. " + first + " sees it once they open their requests. You can send up to 3 messages until they accept.</div>";
    return "";
  }
  function openDm(userId, threadId) {
    if (!dmOn()) return;
    if (!authValid()) { toast("Sign in to message", "Tap the account button at the top right."); return; }
    var s = chatSheet();
    if (CHAT && CHAT.stop) CHAT.stop();
    var key = threadId ? "dm:" + threadId : "dmu:" + userId, me = (BE.user() || {}).id;
    CHAT = { kind: "dm", id: key, tid: threadId ? +threadId : 0, other: { id: userId || "" }, items: [], who: {}, lead: false, more: false, loading: false, me: me };
    $("#chat-name").textContent = "Message"; $("#chat-sub").textContent = "Direct message"; $("#chat-logo").innerHTML = ""; $("#chat-del").hidden = true;
    $("#chat-msgs").innerHTML = "<p class='muted small chat-note'>Loading…</p>"; $("#chat-form").hidden = true;
    s.hidden = false; document.body.classList.add("chat-open"); map.closePopup();
    try { history.pushState({ chat: key }, "", location.pathname + location.search + (threadId ? "#dm=" + threadId : "#dmu=" + encodeURIComponent(userId))); } catch (e) {}
    var head = function (o) {
      CHAT.other = { id: o.id, name: o.name || "Member", avatar: o.avatar || "" };
      $("#chat-name").innerHTML = "<a href='#' data-profile='" + esc(o.id) + "'>" + esc(o.name || "Member") + "</a>";
      $("#chat-logo").innerHTML = mavHtml("", o.avatar || "", o.name || "?");
      $("#chat-in").placeholder = "Message " + (o.name || "them").split(" ")[0] + "…";
    };
    var page = function (tid) {
      return api({ action: "dm_page", thread: tid }).then(function (r) {
        if (!CHAT || CHAT.id !== key) return;
        if (!r || !r.ok) { $("#chat-msgs").innerHTML = "<p class='muted small chat-note'>" + esc((r && r.error) || "Couldn't open this chat.") + "</p>"; return; }
        head(r.other || {}); CHAT.tid = r.thread; CHAT.status = r.status; CHAT.requester = r.requester; CHAT.blocked = r.blocked; CHAT.otherRead = r.other_read || 0;
        CHAT.items = r.items || []; CHAT.more = CHAT.items.length >= 50;
        $("#chat-sub").textContent = r.status === "request" ? "Message request" : "Direct message";
        $("#chat-form").hidden = !!r.blocked || r.status === "declined";
        $("#chat-del").hidden = false;
        drawChat(true); markRead();
        CHAT.stop = BE.dmSubscribe(r.thread, onLive);
        if (!("ontouchstart" in window) && !$("#chat-form").hidden) $("#chat-in").focus();
      });
    };
    if (threadId) { page(+threadId); return; }
    api({ action: "dm_open", user_id: userId }).then(function (r) {
      if (!CHAT || CHAT.id !== key) return;
      if (!r || !r.ok) { $("#chat-msgs").innerHTML = "<p class='muted small chat-note'>" + esc((r && r.error) || "Couldn't open this chat.") + "</p>"; return; }
      head(r.other || {});
      if (r.id) { CHAT.id = key; return page(r.id); }
      CHAT.status = r.status; $("#chat-sub").textContent = r.status === "request" ? "New message request" : "Direct message";
      $("#chat-form").hidden = false; drawChat(true);
      if (!("ontouchstart" in window)) $("#chat-in").focus();
    });
  }
  document.addEventListener("click", function (e) {
    if (e.target.closest("[data-dm-shut]")) { var s = e.target.closest(".dm-sec"); s.classList.toggle("shut"); store.set("dmShut", s.classList.contains("shut")); return; }
    if (e.target.closest("[data-dm-reqs]")) { var sec = $("#dm-sec"); sec.dataset.req = sec.dataset.req === "1" ? "" : "1"; renderDmSec(); return; }
    var o = e.target.closest("[data-dm-open]"); if (o) { e.preventDefault(); openDm(o.dataset.dmWith, o.dataset.dmOpen); return; }
    var u = e.target.closest("[data-dm-user]"); if (u) { e.preventDefault(); e.stopPropagation(); openDm(u.dataset.dmUser); return; }
    var an = e.target.closest("[data-dm-answer]");
    if (an && CHAT && CHAT.kind === "dm") {
      var ok = an.dataset.dmAnswer === "1"; an.disabled = true;
      api({ action: "dm_answer", thread: CHAT.tid, accept: ok }).then(function () {
        DM_AT = 0;
        if (ok) { CHAT.status = "open"; $("#chat-sub").textContent = "Direct message"; drawChat(false); markRead(true); toast("Accepted", "This chat is in your inbox now."); }
        else { toast("Request deleted", ""); closeChat(); }
      }).catch(function () { an.disabled = false; });
      return;
    }
    if (e.target.closest("[data-dm-clear]") && CHAT && CHAT.kind === "dm" && CHAT.tid) {   // Jan 2 (update-103): delete the chat for me only
      if (!confirmSoft("Delete this chat? It's removed for you only — " + (CHAT.other.name || "they").split(" ")[0] + " keeps their copy. If either of you sends a new message, the chat comes back.")) return;
      var tid = CHAT.tid;
      api({ action: "dm_clear", thread: tid }).then(function (r) {
        if (!r || !r.ok) { toast("Couldn't delete it", (r && r.error) || ""); return; }
        DM_AT = 0; toast("Chat deleted", ""); closeChat();
      }).catch(function (er) { toast("Couldn't delete it", (er && er.message) || ""); });
      return;
    }
    if (e.target.closest("[data-dm-block]") && CHAT && CHAT.kind === "dm") {
      if (!confirmSoft("Block " + (CHAT.other.name || "this person") + "? They won't be able to message you or see your Potpot, and you won't see theirs.")) return;
      var who = CHAT.other.id;
      api({ action: "block", user_id: who }).then(function () { DM_AT = 0; toast("Blocked", ""); closeChat(); }).catch(function () {});
    }
  });
  // DM badge: a small check a few seconds after load, then every 2 minutes while the app is open
  setTimeout(function () { if (dmOn() && authValid()) loadDms(); }, 4500);
  setInterval(function () { if (dmOn() && authValid() && !document.hidden) loadDms(true); }, 120000);
  // open from a phone notification: #dm=<chat id>, or #dmu=<person> from a share
  setTimeout(function () {
    var m = /^#dm=(\d+)$/.exec(location.hash), u = /^#dmu=(.+)$/.exec(location.hash); if ((!m && !u) || !dmOn()) return;
    var tries = 0;
    (function go() { if (authValid()) { try { history.replaceState(null, "", location.pathname + location.search); } catch (e) {} if (m) openDm("", m[1]); else openDm(decodeURIComponent(u[1])); return; } if (++tries < 20) setTimeout(go, 500); })();
  }, 1200);
  // check for unread crew messages a few seconds after the map loads (one small read, then every 2 minutes at most)
  setTimeout(function () { if (chatOn() && authValid()) loadChats(); }, 4000);
  // Dec 28: open the Feed from an update notification: #feed
  setTimeout(function () {
    if (location.hash !== "#feed") return;
    try { history.replaceState(null, "", location.pathname + location.search); } catch (e) {}
    var t = $(".tab[data-tab='feed']"); if (t) t.click();
  }, 1500);
  // open from a phone notification: #chat=<crew id>
  setTimeout(function () {
    var m = /^#chat=(.+)$/.exec(location.hash); if (!m || !chatOn()) return;
    var id = decodeURIComponent(m[1]), tries = 0;
    (function go() { if (authValid()) { try { history.replaceState(null, "", location.pathname + location.search); } catch (e) {} openChat(id); return; } if (++tries < 20) setTimeout(go, 500); })();
  }, 1200);

  // ===== Dec 22: weather on meets · QR codes · shareable meet cards (no Supabase use) =====
  var SITE_URL = "https://streetarchivemap.com/";
  function meetById(id) { return ALL_EVENTS.filter(function (x) { return x.id === id; })[0] || null; }
  // --- Weather (MET Norway / yr.no: free, also for commercial use, credit "MET Norway"). Only for meets in the next 7 days. Cached 2 hours per meet. ---
  // (Was Open-Meteo, whose free tier is non-commercial only.) The browser's Origin header identifies the site to MET.
  var WX = {};
  function wxInfo(code) {   // MET symbol_code -> [emoji, words]
    var c = String(code || "").replace(/_(day|night|polartwilight)$/, ""), night = /_night$/.test(code || "");
    if (/thunder/.test(c)) return ["⛈", "Thunderstorms"];
    if (/sleet|snow/.test(c)) return ["🌨", "Wintry showers"];
    if (/^heavyrain/.test(c)) return ["🌧", "Heavy rain"];
    if (/^lightrain/.test(c)) return ["🌦", "Light rain"];
    if (c === "rainshowers") return ["🌦", "Rain showers"];
    if (/rain/.test(c)) return ["🌧", "Rain"];
    return ({ clearsky: [night ? "🌙" : "☀️", "Clear"], fair: [night ? "🌙" : "🌤", "Fair"], partlycloudy: ["⛅", "Partly cloudy"], cloudy: ["☁️", "Cloudy"], fog: ["🌫", "Fog"] })[c] || ["🌡", ""];
  }
  function meetWeather(e) {
    if (!e || !e.startD || meetOver(e) || !e.coords) return Promise.resolve(null);
    var ahead = e.startD.getTime() - Date.now();
    if (ahead > 7 * 86400e3) return Promise.resolve({ far: true });
    var key = "wx2:" + e.id, c = WX[e.id] || store.get(key, null);
    if (c && Date.now() - c.ts < 2 * 3600e3) return Promise.resolve(c);
    return fetch("https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=" + (+e.coords[0]).toFixed(3) + "&lon=" + (+e.coords[1]).toFixed(3))
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (j) {
        var ts = (j.properties && j.properties.timeseries) || [], at = e.startD.getTime(), best = null;
        ts.forEach(function (x) { var t = Date.parse(x.time); if (t <= at + 30 * 60e3 && (!best || t > Date.parse(best.time))) best = x; });
        if (!best || at - Date.parse(best.time) > 6 * 3600e3) return null;
        var d = best.data || {}, nx = d.next_1_hours || d.next_6_hours || {};
        var w = { ts: Date.now(), t: Math.round(d.instant.details.air_temperature), s: (nx.summary || {}).symbol_code || "", mm: (nx.details || {}).precipitation_amount };
        WX[e.id] = w; store.set(key, w); return w;
      }).catch(function () { return null; });
  }
  function wxText(w) {
    if (!w || w.far) return "";
    var i = wxInfo(w.s); return i[0] + " " + w.t + "°C" + (i[1] ? " · " + i[1] : "");
  }
  map.on("popupopen", function (ev) {
    var el = ev.popup && ev.popup.getElement && ev.popup.getElement(), box = el && el.querySelector("[data-wx]"); if (!box) return;
    var e = meetById(box.dataset.wx); if (!e) return;
    meetWeather(e).then(function (w) {
      if (!w) return;
      box.innerHTML = w.far ? "<span class='muted'>🌤 Forecast shows up a week before the meet</span>" : wxText(w) + " <span class='muted'>at start time · <a href='https://www.yr.no/' target='_blank' rel='noopener'>MET Norway</a></span>";
      box.hidden = false;
      var pp = map._popup; if (pp && pp.isOpen() && pp._updateLayout) { pp._updateLayout(); pp._updatePosition(); }
    });
  });
  // --- QR codes (small library loaded only when someone opens a QR) ---
  var qrLib = null;
  function loadQR() {
    if (qrLib) return qrLib;
    qrLib = new Promise(function (ok, no) {
      if (window.qrcode) { ok(window.qrcode); return; }
      var s = document.createElement("script"); s.src = "https://unpkg.com/qrcode-generator@1.4.4/qrcode.js";
      s.onload = function () { window.qrcode ? ok(window.qrcode) : no(new Error("QR")); }; s.onerror = function () { qrLib = null; no(new Error("QR")); };
      document.head.appendChild(s);
    });
    return qrLib;
  }
  function drawQR(ctx, text, x, y, size, dark, light) {   // draws a QR code with a quiet border
    var q = window.qrcode(0, "M"); q.addData(text); q.make();
    var n = q.getModuleCount(), pad = 2, cell = size / (n + pad * 2);
    ctx.fillStyle = light; ctx.fillRect(x, y, size, size); ctx.fillStyle = dark;
    for (var r = 0; r < n; r++) for (var c = 0; c < n; c++) if (q.isDark(r, c)) ctx.fillRect(Math.floor(x + (c + pad) * cell), Math.floor(y + (r + pad) * cell), Math.ceil(cell), Math.ceil(cell));
  }
  function loadCardImg(src) {   // share card: images for canvas without "tainting" it (logos come from Supabase storage). Dec 23: renamed — it used to share the name loadImg with the photo cropper's loader and replaced it, which broke every photo upload
    return fetch(src, { mode: "cors" }).then(function (r) { if (!r.ok) throw 0; return r.blob(); })
      .then(function (b) { return createImageBitmap(b); }).catch(function () { return null; });
  }
  function sharePng(canvas, name, title) {
    return new Promise(function (done) { canvas.toBlob(done, "image/png"); }).then(function (blob) {
      var file = new File([blob], name, { type: "image/png" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) return navigator.share({ files: [file], title: title }).catch(function () {});
      var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
      toast("Image saved", "Post it on FB, IG or your GC.");
    });
  }
  function qrSheet(kind, id, invite) {   // invite (update-85): a crew's invite code → scanning it lets people ask to join an invite-only crew
    var item = kind === "meet" ? meetById(id) : crewById[id]; if (!item) return;
    var name = kind === "meet" ? item.title : item.name, url = SITE_URL + "#" + kind + "=" + encodeURIComponent(id) + (invite ? "&invite=" + invite : "");
    var o = $("#qr-sheet");
    if (!o) {
      o = document.createElement("div"); o.id = "qr-sheet"; o.className = "modal qr-modal";
      o.innerHTML = "<div class='modal-card qr-card'><button class='modal-x' data-qr-close aria-label='Close'>×</button><h2>Scan to open</h2><p class='qr-name'></p>" +
        "<canvas class='qr-canvas' width='720' height='860'></canvas><p class='muted small qr-hint'>Print it, put it on your banner, or show it at the meet.</p>" +
        "<div class='crew-actions'><button class='btn sm btn-accent' data-qr-save>⬇ Save QR image</button></div></div>";
      document.body.appendChild(o);
      o.addEventListener("click", function (e) { if (e.target === o || e.target.closest("[data-qr-close]")) o.hidden = true; });
    }
    o.querySelector(".qr-name").textContent = name;
    o.querySelector("h2").textContent = invite ? "Scan to ask to join" : "Scan to open";
    o.querySelector(".qr-hint").textContent = invite ? "Anyone who scans this can ask to join — you still accept or decline each one. Tap New link on your crew page to make old QR codes stop working."
      : "Print it, put it on your banner, or show it at the meet.";
    o.hidden = false;
    var cv = o.querySelector("canvas"), ctx = cv.getContext("2d");
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, 720, 860); ctx.fillStyle = "#111"; ctx.font = "700 34px Rajdhani, sans-serif"; ctx.textAlign = "center"; ctx.fillText("Loading…", 360, 380);
    loadQR().then(function () {
      ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, 720, 860);
      drawQR(ctx, url, 60, 40, 600, "#0b0d12", "#ffffff");
      ctx.fillStyle = "#0b0d12"; ctx.textAlign = "center"; ctx.font = "700 40px Rajdhani, sans-serif";
      ctx.fillText(fitText(ctx, name, 640), 360, 710);
      ctx.font = "600 30px Rajdhani, sans-serif"; ctx.fillStyle = "#555"; ctx.fillText(invite ? "Scan to ask to join · streetarchivemap.com" : "streetarchivemap.com", 360, 760);
      ctx.fillStyle = "#e0b000"; ctx.fillRect(250, 795, 220, 6);
      o.querySelector("[data-qr-save]").onclick = function () { sharePng(cv, "street-archive-" + (invite ? "invite-" : "qr-") + id + ".png", name); };
    }).catch(function () { toast("Couldn't load the QR maker", "Check your connection and try again."); o.hidden = true; });
  }
  function fitText(ctx, t, w) { t = String(t || ""); if (ctx.measureText(t).width <= w) return t; while (t.length > 3 && ctx.measureText(t + "…").width > w) t = t.slice(0, -1); return t + "…"; }
  function wrapText(ctx, t, w, maxLines) {
    var words = String(t || "").split(/\s+/), lines = [], cur = "";
    words.forEach(function (wd) { var test = cur ? cur + " " + wd : wd; if (ctx.measureText(test).width > w && cur) { lines.push(cur); cur = wd; } else cur = test; });
    if (cur) lines.push(cur);
    if (lines.length > maxLines) { lines = lines.slice(0, maxLines); lines[maxLines - 1] = fitText(ctx, lines[maxLines - 1] + "…", w); }
    return lines.map(function (l) { return ctx.measureText(l).width > w ? fitText(ctx, l, w) : l; });
  }
  // --- Shareable meet card: 1080×1350 image for FB / IG posts and stories ---
  function meetCard(id) {
    var e = meetById(id); if (!e) return;
    toast("Making the card…", "", 2000);
    var host = crewById[e.host], cv = document.createElement("canvas"); cv.width = 1080; cv.height = 1350;
    var ctx = cv.getContext("2d"), Y = "#ffd400";
    Promise.all([loadQR(), loadCardImg("club_logos/site_logo.png"), host && host.logo ? loadCardImg(thumb(host.logo)) : Promise.resolve(null), meetWeather(e),
                 document.fonts && document.fonts.load ? document.fonts.load("700 80px Rajdhani").catch(function () {}) : null]).then(function (r) {
      var logo = r[1], hlogo = r[2], w = r[3];
      // background
      var g = ctx.createRadialGradient(540, 420, 80, 540, 520, 900); g.addColorStop(0, "#161c29"); g.addColorStop(1, "#07090d");
      ctx.fillStyle = g; ctx.fillRect(0, 0, 1080, 1350);
      ctx.strokeStyle = "rgba(255,255,255,.035)"; ctx.lineWidth = 2;
      for (var i = -1350; i < 1080; i += 60) { ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + 1350, 1350); ctx.stroke(); }
      ctx.fillStyle = Y; ctx.fillRect(0, 0, 1080, 10);
      if (logo) ctx.drawImage(logo, 64, 56, 200, 200 * logo.height / logo.width);
      // tag
      var tag = (TYPE_LABEL[e.type] || "Meet").toUpperCase() + (e.visibility === "crew" ? " · CREW ONLY" : "");
      ctx.font = "700 30px Rajdhani, sans-serif"; var tw = ctx.measureText(tag).width + 48;
      ctx.fillStyle = "rgba(255,212,0,.14)"; roundRect(ctx, 1016 - tw, 84, tw, 54, 27); ctx.fill();
      ctx.strokeStyle = "rgba(255,212,0,.6)"; ctx.lineWidth = 2; ctx.stroke(); ctx.fillStyle = Y; ctx.textAlign = "center"; ctx.fillText(tag, 1016 - tw / 2, 121);
      // title
      ctx.textAlign = "left"; ctx.fillStyle = "#fff"; ctx.font = "700 96px Rajdhani, sans-serif";
      var tl = wrapText(ctx, e.title.toUpperCase(), 952, 3), y = 360;
      tl.forEach(function (l) { ctx.fillText(l, 64, y); y += 92; });
      // info rows
      y += 30;
      function row(icon, big, small) {
        ctx.fillStyle = "rgba(17,21,28,.92)"; roundRect(ctx, 64, y, 952, 118, 24); ctx.fill(); ctx.strokeStyle = "#273040"; ctx.lineWidth = 2; ctx.stroke();
        ctx.font = "52px sans-serif"; ctx.textAlign = "center"; ctx.fillStyle = "#fff"; ctx.fillText(icon, 128, y + 77);
        ctx.textAlign = "left"; ctx.font = "700 48px Rajdhani, sans-serif"; ctx.fillStyle = "#fff"; ctx.fillText(fitText(ctx, big, 820), 186, y + (small ? 60 : 76));
        if (small) { ctx.font = "600 32px Rajdhani, sans-serif"; ctx.fillStyle = "#aab2c0"; ctx.fillText(fitText(ctx, small, 820), 186, y + 98); }
        y += 136;
      }
      row("📅", fmtFull.format(e.startD), countdown(e));
      if (e.place) row("📍", e.place.split(" · ")[0], e.place.split(" · ").slice(1).join(" · "));
      if (w && !w.far) { var wi = wxInfo(w.s); row(wi[0], w.t + "°C" + (wi[1] ? " · " + wi[1] : ""), "Forecast at start time · MET Norway"); }
      // host
      if (host) {
        var hy = Math.max(y + 20, 1010);
        ctx.save(); ctx.beginPath(); ctx.arc(124, hy + 60, 60, 0, Math.PI * 2); ctx.closePath();
        ctx.fillStyle = "#0b0d12"; ctx.fill(); ctx.lineWidth = 6; ctx.strokeStyle = host.color || Y; ctx.stroke(); ctx.clip();
        if (hlogo) ctx.drawImage(hlogo, 64, hy, 120, 120); else { ctx.fillStyle = "#fff"; ctx.font = "700 42px Rajdhani, sans-serif"; ctx.textAlign = "center"; ctx.fillText(initials(host.name), 124, hy + 75); }
        ctx.restore();
        ctx.textAlign = "left"; ctx.fillStyle = "#8a94a3"; ctx.font = "700 28px Rajdhani, sans-serif"; ctx.fillText("HOSTED BY", 210, hy + 48);
        ctx.fillStyle = "#fff"; ctx.font = "700 46px Rajdhani, sans-serif"; ctx.fillText(fitText(ctx, host.name, 560), 210, hy + 96);
      }
      // QR + footer
      drawQR(ctx, SITE_URL + "#meet=" + encodeURIComponent(e.id), 816, 1036, 200, "#0b0d12", "#ffffff");
      ctx.textAlign = "center"; ctx.fillStyle = "#aab2c0"; ctx.font = "700 24px Rajdhani, sans-serif"; ctx.fillText("SCAN TO PULL UP", 916, 1270);
      ctx.textAlign = "left"; ctx.fillStyle = Y; ctx.font = "700 40px Rajdhani, sans-serif"; ctx.fillText("streetarchivemap.com", 64, 1290);
      return sharePng(cv, "street-archive-" + e.id + ".png", e.title);
    }).catch(function () { toast("Couldn't make the card", "Check your connection and try again."); });
  }
  function roundRect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  document.addEventListener("click", function (ev) {
    var q = ev.target.closest("[data-qr]"), c = ev.target.closest("[data-card]");
    if (q) { ev.preventDefault(); var p = q.dataset.qr.split("="); qrSheet(p[0], decodeURIComponent(p[1])); }
    if (c) { ev.preventDefault(); meetCard(c.dataset.card); }
  });
  // update-86: Free Roam turf trial on / off (crew leaders) — the map redraws turfs on reload
  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-fr-trial]"); if (!b) return;
    e.preventDefault(); b.disabled = true;
    var on = b.dataset.on === "1";
    api({ action: "trial_look", crew_id: b.dataset.frTrial, on: on }).then(function (r) {
      if (!r.ok) throw new Error(r.error);
      toast(on ? "🎮 Free Roam turf is on" : "Free Roam turf is off", "Reloading the map…", 3000);
      setTimeout(function () { location.reload(); }, 1200);
    }).catch(function (err) { b.disabled = false; toast("Couldn't change it", err.message); });
  });
  // update-85: invite link buttons (crew leaders)
  document.addEventListener("click", function (e) {
    var cp = e.target.closest("[data-invite-copy]"), rs = e.target.closest("[data-invite-reset]"), qr = e.target.closest("[data-invite-qr]");
    if (!cp && !rs && !qr) return;
    e.preventDefault();
    if (qr) {
      qr.disabled = true;
      api({ action: "crew_invite", crew_id: qr.dataset.inviteQr }).then(function (r) {
        qr.disabled = false; if (!r.ok) throw new Error(r.error);
        qrSheet("crew", qr.dataset.inviteQr, r.code);
      }).catch(function (err) { qr.disabled = false; toast("Couldn't make the QR", err.message); });
      return;
    }
    var b = cp || rs, id = b.dataset.inviteCopy || b.dataset.inviteReset;
    if (rs && !rs.classList.contains("confirm")) {
      rs.classList.add("confirm"); rs.textContent = "Tap again: old links stop working";
      setTimeout(function () { if (rs.isConnected) { rs.classList.remove("confirm"); rs.textContent = "New link"; } }, 4000);
      return;
    }
    b.disabled = true;
    api({ action: "crew_invite", crew_id: id, reset: !!rs }).then(function (r) {
      b.disabled = false; if (rs) { rs.classList.remove("confirm"); rs.textContent = "New link"; }
      if (!r.ok) throw new Error(r.error);
      copy(SITE_URL + "#crew=" + encodeURIComponent(id) + "&invite=" + r.code, rs ? "New invite link copied" : "Invite link copied", rs ? "Old links won't work anymore. Paste this one in your GC." : "Paste it in your crew's GC.");
    }).catch(function (err) { b.disabled = false; toast("Couldn't get the link", err.message); });
  });
  // Deep links: #meet=id or #crew=id
  function fromHash() {
    if (location.hash === "#admin" || location.hash === "#admin=payments" || location.hash === "#admin=media" || location.hash === "#admin=edited" || /^#manage=/.test(location.hash)) {   // from a phone notification
      if (location.hash === "#admin=payments") adminTab = "payments";
      if (location.hash === "#admin=media") adminTab = "media";
      if (location.hash === "#admin=edited") { adminTab = "edits"; adminKind = "all"; }
      var mid = /^#admin/.test(location.hash) ? "" : decodeURIComponent(location.hash.slice(8));
      var tries = 0;
      (function go() {
        if (mid ? (runsCrew(mid) || ROLE.admin) : ROLE.admin) { if (mid) openCrewPanel(mid); else openAdmin(); return; }
        if (++tries < 20) setTimeout(go, 500);
      })();
      return;
    }
    if (location.hash === "#profile") {   // from a phone notification ("You're featured media")
      var pt = 0;
      (function goP() { if (auth && authValid()) { openProfile(); return; } if (++pt < 20) setTimeout(goP, 500); })();
      return;
    }
    if (location.hash === "#lowered") {   // Dec 18: share link for the 🛞 Lowered-friendly filter
      var pb = $(".tab[data-tab='places']"); if (pb) pb.click();
      setTimeout(function () { lfSet(true); }, 400);
      return;
    }
    var u = location.hash.match(/^#user=([0-9a-f-]{36})$/i);   // from a "new follower" notification (update-45)
    if (u) { openProfile(u[1]); return; }
    var iv = location.hash.match(/^#crew=([^&]+)&invite=(\w{4,40})$/);   // update-85: crew invite link
    if (iv) {
      var ivId = decodeURIComponent(iv[1]); INVITE[ivId] = iv[2]; saveInvites();
      var it = 0;
      (function goI() {
        if (crewById[ivId]) { focusCrew(ivId); toast("You're invited 🔗", "Tap Request to join on " + (crewById[ivId].name || "the crew") + ". Its leaders will accept you.", 6000); return; }
        if (++it < 30) setTimeout(goI, 500);
      })();
      return;
    }
    var m = location.hash.match(/^#(meet|crew|place)=(.+)$/);
    if (!m) return;
    var id = decodeURIComponent(m[2]);
    if (m[1] === "meet") focusMeet(id); else if (m[1] === "place") focusPlace(id); else focusCrew(id);
  }
  window.addEventListener("hashchange", fromHash);
  setTimeout(fromHash, 300);

  // Keep countdowns fresh
  setInterval(renderMeets, 60000);
  checkReminders();
  if (bootNote) setTimeout(function () { toast(bootNote); }, 1500);
  } // end start()
})();
