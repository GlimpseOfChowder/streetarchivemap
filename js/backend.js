/* =====================================================================
   STREET ARCHIVE — Supabase backend
   ---------------------------------------------------------------------
   Everything the site needs from the database goes through SA_BACKEND.
   Settings come from js/config.js (supabaseUrl, supabaseKey).
   Security is enforced by the database itself (Row Level Security +
   triggers in supabase/schema.sql) — this file only asks politely.
   ===================================================================== */
(function () {
  "use strict";
  var CFG = window.SA_CONFIG || {};
  // a car nickname that's really empty: blank / invisible characters, or the form's own label typed in ("Nickname (optional)")
  function nick(v) {
    var t = String(v == null ? "" : v).replace(/[\s\u200B-\u200D\u2060\uFEFF\u115F\u1160\u3164\uFFA0]+/g, " ").trim();
    return !t || /^(nickname\s*(\(optional\))?|\(optional\)|optional|n\/?a|none|wala|-+|\.+)$/i.test(t) ? "" : t;
  }
  window.SA_nick = nick;
  var URL_ = (CFG.supabaseUrl || "").replace(/\/+$/, "");
  var KEY = CFG.supabaseKey || "";
  var TZ = "Asia/Manila";

  if (!URL_ || !KEY || !window.supabase || !window.supabase.createClient) {
    window.SA_BACKEND = null; // site runs on the built-in data files only
    return;
  }

  var sb = window.supabase.createClient(URL_, KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: "sa-auth", flowType: "pkce" }
  });

  /* ---------- helpers ---------- */
  var session = null;

  /* ---------- coming back from Facebook (OAuth redirect) ----------
     Before leaving for Facebook we leave a short-lived note in localStorage, so only OUR sign-in
     return is handled (a stray ?code= or ?fbclid= on a normal visit is ignored). The address bar
     is cleaned straight away and the #meet= / #crew= link the person was on is put back. */
  var FB_KEY = "sa-fb-pending", oauthVia = "facebook";
  var oauthCode = "";
  var oauthResult = null;   // { ok } or { ok:false, error:"no_email"|"cancelled"|"failed" } - script.js shows it once
  (function readReturn() {
    var pend = null;
    try { pend = JSON.parse(localStorage.getItem(FB_KEY) || "null"); localStorage.removeItem(FB_KEY); } catch (e) {}
    if (!pend || !pend.ts || Date.now() - pend.ts > 10 * 60 * 1000) return;
    oauthVia = pend.via || "facebook";
    var q = new URLSearchParams(location.search), h = new URLSearchParams(location.hash.replace(/^#/, ""));
    var code = q.get("code"), err = q.get("error") || h.get("error");
    if (!code && !err) return;
    var desc = q.get("error_description") || h.get("error_description") || "";
    if (err) {
      var low = (err + " " + desc).toLowerCase();
      oauthResult = { via: oauthVia, ok: false, error: /access_denied/.test(low) ? "cancelled" : /email/.test(low) ? "no_email" : "failed", detail: desc };
    } else {
      oauthCode = code;
    }
    ["code", "error", "error_code", "error_description"].forEach(function (k) { q.delete(k); });
    var qs = q.toString();
    var keepHash = (h.get("error") || h.get("access_token") || !location.hash) ? (pend.hash || "") : location.hash;
    try { history.replaceState(null, "", location.pathname + (qs ? "?" + qs : "") + keepHash); } catch (e) {}
  })();

  var ready = (oauthCode
      ? sb.auth.exchangeCodeForSession(oauthCode).then(function (r) {
          oauthResult = r.error ? { via: oauthVia, ok: false, error: /email/i.test(r.error.message || "") ? "no_email" : "failed", detail: r.error.message || "" } : { ok: true };
        }).catch(function (e) { oauthResult = { ok: false, error: "failed", detail: (e && e.message) || "" }; })
      : Promise.resolve())
    .then(function () { return sb.auth.getSession(); })
    .then(function (r) { session = r.data.session; return session; })
    .catch(function () { session = null; return null; });
  var listeners = [];
  sb.auth.onAuthStateChange(function (_event, s) {
    session = s;
    listeners.forEach(function (fn) { try { fn(s); } catch (e) {} });
  });

  // "2026-12-12T13:00:00+00:00" -> "2026-12-12T21:00" (Manila wall time, what the site uses)
  var fmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  function toLocal(iso) {
    if (!iso) return "";
    var p = {}; fmt.formatToParts(new Date(iso)).forEach(function (x) { p[x.type] = x.value; });
    return p.year + "-" + p.month + "-" + p.day + "T" + p.hour + ":" + p.minute;
  }
  // "2026-12-12T21:00" (Manila) -> "2026-12-12T21:00:00+08:00"
  function fromLocal(s) { return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s || "") ? s + ":00+08:00" : null; }
  function slug(s) { return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "entry"; }
  function url(s) { s = String(s || "").trim(); return /^https?:\/\/[^\s"'<>]+$/i.test(s) ? s.slice(0, 300) : ""; }
  // Shop photos must be a file uploaded to our own "avatars" bucket.
  function ownPhoto(s) { s = String(s || "").trim(); return /^https:\/\/[a-z0-9]+\.supabase\.co\/storage\/v1\/object\/public\/avatars\/[\w\-\/.]+$/i.test(s) && s.length <= 300 ? s : ""; }
  function avatarsPath(u) { var m = /\/object\/public\/avatars\/(.+)$/.exec(u || ""); return m ? m[1] : ""; }
  // ---------- small "-t.jpg" copies of every uploaded photo (update 28) ----------
  // Lists, cards and map pins show the small copy; only big views load the full photo.
  var THUMB = { cars: 480, avatar: 160, logo: 160, shop: 640 };   // longest side in px
  // Car photos (update-58, Dec 16): a lighter "-s.jpg" copy (480 px, ~25-40 KB) replaced the old 640 px "-t.jpg" (65-140 KB).
  // A new name on purpose, so no browser or CDN keeps serving the heavy cached copy. Avatars/logos/shops keep "-t.jpg".
  function smallName(bucket, path) { return path.replace(/\.jpg$/, bucket === "cars" ? "-s.jpg" : "-t.jpg"); }
  function withThumbs(paths) { var out = []; paths.forEach(function (x) { if (x) out.push(x, x.replace(/\.jpg$/, "-t.jpg"), x.replace(/\.jpg$/, "-s.jpg")); }); return out; }
  function shrink(blob, max, q) {
    return new Promise(function (resolve, reject) {
      var img = new Image(), u = URL.createObjectURL(blob);
      img.onload = function () {
        URL.revokeObjectURL(u);
        var w = img.naturalWidth, h = img.naturalHeight, k = Math.min(1, max / Math.max(w, h));
        var c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
        var g = c.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(img, 0, 0, c.width, c.height);
        c.toBlob(function (b) { b ? resolve(b) : reject(new Error("thumb")); }, "image/jpeg", q || 0.75);
      };
      img.onerror = function () { URL.revokeObjectURL(u); reject(new Error("thumb")); };
      img.src = u;
    });
  }
  // upload the photo, then (best effort) its small copy next to it
  function uploadWithThumb(bucket, path, blob, max) {
    return sb.storage.from(bucket).upload(path, blob, { contentType: "image/jpeg", cacheControl: "31536000", upsert: false }).then(function (r) {
      if (r.error) throw r.error;
      return shrink(blob, max, bucket === "cars" ? 0.68 : 0.74).then(function (t) {
        // upsert:false on purpose (Dec 5): "overwrite" mode needs a storage SELECT permission normal users don't have,
        // so every thumbnail upload failed silently. The path is always new, so plain insert is enough.
        return sb.storage.from(bucket).upload(smallName(bucket, path), t, { contentType: "image/jpeg", cacheControl: "31536000", upsert: false });
      }).catch(function () {}).then(function () {
        return { ok: true, url: sb.storage.from(bucket).getPublicUrl(path).data.publicUrl };
      });
    });
  }
  window.SA_shrink = shrink;
  function clean(s, max) { return String(s == null ? "" : s).replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max || 200); }
  function cleanText(s, max) {   // like clean() but keeps line breaks (crew About / How to join / join notes)
    return String(s == null ? "" : s).replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f]/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, max || 200);
  }
  function tagList(s) { return (Array.isArray(s) ? s : String(s || "").split(",")).map(function (t) { return clean(t, 30); }).filter(Boolean).slice(0, 25); }
  function friendly(err) {
    var m = (err && (err.message || err.details)) || "Something went wrong.";
    if (/profiles_media_name_ok/.test(m)) return "Media page name: plain text only, no links (max 40 characters).";
    if (/profiles_media_area_len/.test(m)) return "Area is too long (max 60 characters).";
    if (/violates check constraint/i.test(m)) return "Some details aren't valid — check the name, times and location.";
    if (/JWT|not authenticated|permission denied/i.test(m)) return "Please sign in again.";
    if (/reports_pkey/.test(m)) return "You already reported this — thanks!";
    return m;
  }
  function uid() { return session && session.user ? session.user.id : null; }
  function table(kind) { return { meet: "meets", crew: "crews", place: "places" }[kind]; }

  /* ---------- reading the map (public data; crew-only meets appear for members) ---------- */
  // The map's data in ONE request (update-61, Dec 16): fewer log lines than the 9 separate ones below.
  // Same shape either way; falls back to the separate requests if map_data() is missing or fails.
  function mapCrew(c) {
    return { id: c.id, name: c.name, area: c.area, color: c.color, radius_km: c.radius_km, turf_fixed_km: c.turf_fixed_km, lat: c.lat, lng: c.lng,
             logo: c.logo_url, link: c.link, links: linksOf(c), tags: (c.tags || []).join(", "), verified: !!c.verified, club: c.club_type || "car", event_optout: !!c.event_optout, event_look: c.event_look || null,
             about: c.about || "", join_rules: c.join_rules || "", join_mode: c.join_mode || "open", founded: c.founded || null };   // update-83, update-85, update-89
  }
  // update-82: media can post a meet under their media name. map_data() already swaps the name; the fallback
  // queries below do the same here (only when the poster is approved media and has a media name).
  function authorOf(m) {
    var a = m.author || {};
    if (a.as_media) return { name: a.display_name || "", media: true };
    if (m.post_as_media && a.is_media && a.media_name) return { name: a.media_name, media: true };
    return { name: a.display_name || "", media: false };
  }
  function mapMeet(m) {
    var au = authorOf(m);
    return { id: m.id, title: m.title, type: m.type, audience: m.audience || "all", route: Array.isArray(m.route) ? m.route : null, routePath: m.route_path && Array.isArray(m.route_path.p) ? m.route_path : null, host: m.host_crew || "", visibility: m.visibility,
             start: toLocal(m.start_at), end: toLocal(m.end_at), place: m.place, lat: m.lat, lng: m.lng,
             details: m.details, link: m.link, by_id: m.created_by || "", by: au.name, by_media: au.media, post_as_media: !!m.post_as_media };
  }
  function mapPlace(p) {
    return { id: p.id, name: p.name, category: p.category, tags: (p.tags || []).join(", "), area: p.area,
             lat: p.lat, lng: p.lng, phone: p.phone, hours: p.hours, link: p.link, details: p.details, photo: p.photo_url || "" };
  }
  function load() {
    return ready.then(function () { return sb.rpc("map_data"); }).then(function (r) {
      var d = r && !r.error ? r.data : null;
      if (!d || !Array.isArray(d.crews) || !Array.isArray(d.meets)) return loadSeparate();
      var going = {}; Object.keys(d.going || {}).forEach(function (k) { going[k] = Number(d.going[k]) || 0; });
      var members = {}; Object.keys(d.members || {}).forEach(function (k) { members[k] = Number(d.members[k]) || 0; });
      return { going: going, members: members, turfs: d.turfs || [], branches: d.branches || [], plus: d.plus || [], plus_looks: d.plus_looks || [], trials: d.trials || [],
               crews: d.crews.map(mapCrew), events: d.meets.map(mapMeet), places: (d.places || []).map(mapPlace) };
    }, function () { return loadSeparate(); });
  }
  function loadSeparate() {
    return ready.then(function () {
      return Promise.all([
        sb.from("crews").select("id,name,area,color,radius_km,turf_fixed_km,lat,lng,logo_url,link,links,tags,verified,club_type,event_optout,event_look,about,join_rules,join_mode,founded").eq("status", "live").then(function (r) {   // turf_fixed_km = update-57
          return r.error ? sb.from("crews").select("id,name,area,color,radius_km,lat,lng,logo_url,link,links,tags,verified,club_type").eq("status", "live") : r;
        }),
        sb.from("meets").select("id,title,type,audience,route,route_path,host_crew,visibility,start_at,end_at,place,lat,lng,details,link,created_by,post_as_media,author:created_by(display_name,is_media,media_name)").eq("status", "live")
          .gte("start_at", new Date(Date.now() - 16 * 864e5).toISOString()),   // Dec 15: only meets the app can still show (past meets list = 14 days); older ones stay in the database
        sb.from("places").select("id,name,category,tags,area,lat,lng,phone,hours,link,details,photo_url").eq("status", "live"),
        sb.rpc("rsvp_counts"),
        sb.from("crew_turfs").select("id,crew_id,area,lat,lng,radius_km,plus_style").then(function (r) {   // plus_style = update-44
          return r.error ? sb.from("crew_turfs").select("id,crew_id,area,lat,lng,radius_km") : r;
        }),
        sb.from("place_branches").select("id,place_id,area,lat,lng,phone,hours"),
        sb.from("crew_plus").select("crew_id,style,color2,plus_until,monthly_until").gt("plus_until", new Date().toISOString()),   // update-31 / 42
        sb.from("crew_plus_looks").select("crew_id,style"),   // looks a crew owns forever (update-42)
        sb.from("crew_trial_looks").select("crew_id,style")   // update-86: Free Roam turf trial (readable only until Jan 2)
      ]);
    }).then(function (res) {
      res.slice(0, 3).forEach(function (r) { if (r.error) throw r.error; });
      var going = {};
      if (!res[3].error) (res[3].data || []).forEach(function (x) { going[x.meet_id] = Number(x.n) || 0; });
      return {
        going: going,
        turfs: res[4] && !res[4].error ? res[4].data : [],
        branches: res[5] && !res[5].error ? res[5].data : [],
        plus: res[6] && !res[6].error ? res[6].data : [],
        plus_looks: res[7] && !res[7].error ? res[7].data : [],
        trials: res[8] && !res[8].error ? res[8].data : [],
        crews: res[0].data.map(mapCrew),
        events: res[1].data.map(mapMeet),
        places: res[2].data.map(mapPlace)
      };
    });
  }

  /* ---------- writing ---------- */
  var DUPE_CREW = "A crew with this name is already on the map. If it's yours, open it and use “+ Add turf location” for this spot — otherwise ask to join it.";
  function insertWithUniqueId(tbl, row, base) {
    var n = 1;
    function attempt() {
      row.id = n === 1 ? base : (base + "-" + n).slice(0, 80);
      return sb.from(tbl).insert(row).select("status").single().then(function (r) {
        if (r.error && r.error.code === "23505" && /crews_name_unique/.test(r.error.message || "")) throw new Error(DUPE_CREW);
        if (r.error && r.error.code === "23505" && n < 20) { n++; return attempt(); } // id taken
        if (r.error) throw r.error;
        return r.data;
      });
    }
    return attempt();
  }

  // Convoy / cruise route: up to 8 [lat, lng] points (meet-up point, then stops). null = no route.
  function cleanRoute(r) {
    if (!Array.isArray(r)) return null;
    var out = r.slice(0, 8).map(function (p) { return Array.isArray(p) ? [Number(p[0]), Number(p[1])] : null; })
      .filter(function (p) { return p && isFinite(p[0]) && isFinite(p[1]) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180; })
      .map(function (p) { return [+p[0].toFixed(6), +p[1].toFixed(6)]; });
    return out.length ? out : null;
  }

  // Turns form fields into a database row (shared by "submit" and "update").
  function buildRow(d) {
    var lat = Number(d.lat), lng = Number(d.lng);
    if (!isFinite(lat) || !isFinite(lng)) return { error: "Pick a location on the map." };
    var row, base;
    if (d.kind === "meet") {
      var start = fromLocal(d.start);
      if (!clean(d.title) || !start) return { error: "Meet name and start time are required." };
      row = { title: clean(d.title, 80), type: d.type || "meet", host_crew: d.host || null,
              start_at: start, end_at: fromLocal(d.end), place: clean(d.place, 120),
              lat: lat, lng: lng, details: clean(d.details, 500), link: url(d.link) };
      if (d.visibility != null) row.visibility = d.visibility === "crew" ? "crew" : "public";
      if (d.post_as_media !== undefined) row.post_as_media = !!d.post_as_media;   // update-82
      row.audience = ["car", "motor", "all"].indexOf(d.audience) > -1 ? d.audience : "all";
      if (d.route !== undefined) row.route = cleanRoute(d.route);
      base = (slug(d.title) + "-" + d.start.slice(0, 10)).slice(0, 70);
    } else if (d.kind === "crew") {
      if (!clean(d.name)) return { error: "Crew name is required." };
      row = { name: clean(d.name, 60), area: clean(d.area, 80),
              color: /^#[0-9a-f]{6}$/i.test(d.color || "") ? d.color : "#ff3b3b",
              radius_km: Math.min(20, Math.max(0.5, Number(d.radius) || 3)), lat: lat, lng: lng,
              logo_url: url(d.logo) || (/^club_logos\/[\w.\-]+$/.test(d.logo || "") ? d.logo : ""),
              link: "", links: cleanLinks(d.links !== undefined ? d.links : d.link, socialLink), tags: tagList(d.tags) };
      row.link = row.links[0] || "";
      row.club_type = ["car", "motor", "mixed"].indexOf(d.club) > -1 ? d.club : "car";
      if (d.about !== undefined) row.about = cleanText(d.about, 500);              // update-83
      if (d.join_rules !== undefined) row.join_rules = cleanText(d.join_rules, 300);
      if (d.founded !== undefined) { var fy = parseInt(d.founded, 10); row.founded = fy >= 1950 && fy <= new Date().getFullYear() ? fy : null; }   // update-89
      if (d.join_mode !== undefined) row.join_mode = ["open", "invite", "closed"].indexOf(d.join_mode) > -1 ? d.join_mode : "open";   // update-85
      base = slug(d.name);
    } else if (d.kind === "place") {
      if (!clean(d.name)) return { error: "Name is required." };
      row = { name: clean(d.name, 60), category: d.category || "mechanic", tags: tagList(d.tags), area: clean(d.area, 80),
              lat: lat, lng: lng, phone: clean(d.phone, 40).replace(/[^\d+\-() ]/g, ""), hours: clean(d.hours, 80),
              link: url(d.link), details: clean(d.details, 500), photo_url: ownPhoto(d.photo) };
      base = slug(d.name);
    } else return { error: "Unknown submission type." };
    return { row: row, base: base };
  }

  // Dec 31 (update-97): road-following convoy route. The `route` edge function asks OpenRouteService for the path
  // (meet-up point → stops → venue); it's stored on the meet as route_path. If it fails, route_path = null and the app
  // draws straight lines between the stops, like before.
  function roadPath(route, lat, lng) {
    if (!route || !route.length) return Promise.resolve(null);
    var pts = route.concat([[+(+lat).toFixed(6), +(+lng).toFixed(6)]]);
    var call = sb.functions.invoke("route", { body: { pts: pts } }).then(function (r) {
      var x = r && !r.error ? r.data : null;
      if (typeof x === "string") { try { x = JSON.parse(x); } catch (e) { x = null; } }
      return x && Array.isArray(x.p) && x.p.length > 1 ? { p: x.p, km: +x.km || 0, min: +x.min || 0 } : null;
    }, function () { return null; });
    return Promise.race([call, new Promise(function (ok) { setTimeout(function () { ok(null); }, 15000); })]);
  }
  function withPath(d, b) {
    if (b.error || d.kind !== "meet" || d.route === undefined) return Promise.resolve(b);
    return roadPath(b.row.route, b.row.lat, b.row.lng).then(function (p) { b.row.route_path = p; return b; });
  }
  function submit(d) {
    return withPath(d, buildRow(d)).then(function (b) { return submit_(d, b); });
  }
  function submit_(d, b) {
    if (b.error) return Promise.resolve({ ok: false, error: b.error });
    if (d.kind === "meet" && b.row.visibility == null) b.row.visibility = "public";
    if (d.pin_flag === "water" || d.pin_flag === "empty" || d.pin_flag === "area") b.row.pin_flag = d.pin_flag;   // update-76
    return insertWithUniqueId(table(d.kind), b.row, b.base).then(function (r) { return { ok: true, live: r.status === "live" }; });
  }

  // Edit an existing post. The database only lets the poster or an admin do this.
  function update(d) {
    var tbl = table(d.kind);
    if (!tbl) return Promise.resolve({ ok: false, error: "Unknown type." });
    return withPath(d, buildRow(d)).then(function (b) { return update_(d, tbl, b); });
  }
  function update_(d, tbl, b) {
    if (b.error) return Promise.resolve({ ok: false, error: b.error });
    return sb.from(tbl).update(b.row).eq("id", d.id).select("id").then(function (r) {
      if (r.error && r.error.code === "23505" && /crews_name_unique/.test(r.error.message || "")) return { ok: false, error: DUPE_CREW };
      var res = expectOne(r);
      // tidy up: remove the shop's previous photo when it was replaced (only works for the uploader's own files)
      if (res.ok && d.kind === "place" && d.old_photo && d.old_photo !== b.row.photo_url && avatarsPath(d.old_photo))
        sb.storage.from("avatars").remove(withThumbs([avatarsPath(d.old_photo)]));
      return res;
    });
  }
  function remove(d) {
    var tbl = table(d.kind);
    if (!tbl) return Promise.resolve({ ok: false, error: "Unknown type." });
    return sb.from(tbl).delete().eq("id", d.id).select(d.kind === "place" ? "id,photo_url" : "id").then(function (r) {
      var res = expectOne(r);
      if (res.ok && d.kind === "place" && r.data[0].photo_url && avatarsPath(r.data[0].photo_url))
        sb.storage.from("avatars").remove(withThumbs([avatarsPath(r.data[0].photo_url)]));
      return res;
    });
  }

  // One post, shaped for the edit form.
  function get(d) {
    var tbl = table(d.kind);
    if (!tbl) return Promise.resolve({ ok: false, error: "Unknown type." });
    return sb.from(tbl).select("*").eq("id", d.id).maybeSingle().then(function (r) {
      if (r.error) throw r.error;
      var x = r.data;
      if (!x) return { ok: false, error: "Not found, or you can't edit it." };
      var it = { kind: d.kind, id: x.id, status: x.status, coords: [x.lat, x.lng] };
      if (d.kind === "meet") {
        it.title = x.title; it.type = x.type; it.audience = x.audience || "all"; it.route = Array.isArray(x.route) ? x.route : null; it.host = x.host_crew || ""; it.visibility = x.visibility;
        it.start = toLocal(x.start_at); it.end = toLocal(x.end_at); it.place = x.place; it.details = x.details; it.link = x.link; it.post_as_media = !!x.post_as_media; it.by_id = x.created_by || "";
      } else if (d.kind === "crew") {
        it.name = x.name; it.area = x.area; it.color = x.color; it.radius = x.radius_km; it.logo = x.logo_url;
        it.link = x.link; it.links = linksOf(x); it.tags = (x.tags || []).join(", "); it.club = x.club_type || "car"; it.about = x.about || ""; it.join_rules = x.join_rules || ""; it.join_mode = x.join_mode || "open"; it.founded = x.founded || "";
      } else {
        it.name = x.name; it.category = x.category; it.area = x.area; it.tags = x.tags || []; it.hours = x.hours;
        it.phone = x.phone; it.link = x.link; it.details = x.details; it.photo = x.photo_url || "";
      }
      return { ok: true, item: it };
    });
  }

  function mine() {
    var me = uid();
    var q = function (tbl, label, kind) {
      return sb.from(tbl).select("id," + label + ",status,created_at").eq("created_by", me).then(function (r) {
        if (r.error) throw r.error;
        return r.data.map(function (x) {
          return { kind: kind, id: x.id, label: x[label], approved: x.status === "live", archived: x.status === "archived",
                   flagged: x.status === "flagged", submitted_at: x.created_at };
        });
      });
    };
    return Promise.all([q("meets", "title", "meet"), q("crews", "name", "crew"), q("places", "name", "place")]).then(function (a) {
      var items = a[0].concat(a[1], a[2]).sort(function (x, y) { return x.submitted_at < y.submitted_at ? 1 : -1; }).slice(0, 50);
      return { ok: true, items: items };
    });
  }

  // Anyone signed in can report a live post; 3 reports hide it until the admin decides.
  function report(d) {
    if (!table(d.kind)) return Promise.resolve({ ok: false, error: "Unknown type." });
    return sb.from("reports").insert({ kind: d.kind, item_id: d.id, reason: clean(d.reason, 200) }).then(function (r) {
      if (r.error) throw r.error;
      return { ok: true };
    });
  }

  /* ---------- profiles & My Garage ---------- */
  // Media features (update 34) are only asked for once script.js switches them on (MEDIA_LIVE or #mediatest),
  // so the site keeps working before supabase/update-34-media.sql has been run.
  function mediaOn() { return !!window.SA_MEDIA; }
  var MEDIA_COLS = ",is_media,media_area,media_kinds,media_name,media_request,media_hidden";   // media_hidden = update-78/81
  function profile(d) {
    var id = d.user_id || uid(), me = id === uid();
    var qs = [
      sb.from("profiles").select("id,display_name,avatar_url,bio,link,links,created_at,is_admin,look_style,look_color,look_color2,look_plain,supporter" + (mediaOn() ? MEDIA_COLS : "")).eq("id", id).maybeSingle(),
      sb.rpc("profile_stats", { uid: id }),
      sb.from("crew_members").select("crew_id,role,status,title,crew:crew_id(name,logo_url,color,verified,status)").eq("user_id", id).eq("status", "active"),
      sb.from("cars").select("*").eq("owner", id).order("created_at"),
      sb.from("meets").select("id,title,start_at,visibility").eq("created_by", id).eq("status", "live").gte("start_at", new Date(Date.now() - 12 * 36e5).toISOString()).order("start_at").limit(10)
    ];
    qs.push(me ? sb.from("rsvps").select("meet_id,meet:meet_id(title,start_at,status)").eq("user_id", id) : Promise.resolve({ data: [] }));
    if (mediaOn()) qs.push(sb.rpc("media_meets", { p_user: id }));   // "Meets covered" (update 37; empty unless approved media)
    return Promise.all(qs).then(function (res) {
      res.forEach(function (r) { if (r.error) throw r.error; });
      var p = res[0].data;
      if (!p) return { ok: false, error: "This profile doesn't exist anymore." };
      var st = (res[1].data && res[1].data[0]) || {};
      return { ok: true, me: me, profile: {
          id: p.id, name: p.display_name, avatar: p.avatar_url, bio: p.bio, link: p.link, links: linksOf(p), joined: p.created_at, admin: !!p.is_admin, look: lk(p), supporter: !!p.supporter,
          media: !!p.is_media, media_area: p.media_area || "", media_kinds: p.media_kinds || [], media_name: p.media_name || "", media_request: !!p.media_request, media_hidden: !!p.media_hidden },
        covered: res[6] ? (res[6].data || []).map(function (c) {
          return { meet_id: c.meet_id, title: c.title, start: toLocal(c.start_at), url: c.album_url || "" }; }) : [],
        covered_total: res[6] && res[6].data && res[6].data[0] ? Number(res[6].data[0].total) || 0 : 0,
        stats: { posted: +st.meets_posted || 0, attended: +st.meets_attended || 0, cars: +st.cars || 0, led: +st.crews_led || 0 },
        crews: res[2].data.filter(function (x) { return x.crew && x.crew.status === "live"; }).map(function (x) {
          return { id: x.crew_id, role: x.role, title: x.title || "", name: x.crew.name, logo: x.crew.logo_url, color: x.crew.color, verified: !!x.crew.verified }; }),
        cars: res[3].data,
        meets: res[4].data.map(function (m) { return { id: m.id, title: m.title, start: toLocal(m.start_at), visibility: m.visibility }; }),
        going: me ? res[5].data.filter(function (x) { return x.meet && x.meet.status === "live" && new Date(x.meet.start_at) > Date.now() - 12 * 36e5; })
          .map(function (x) { return { id: x.meet_id, title: x.meet.title, start: toLocal(x.meet.start_at) }; })
          .sort(function (a, b) { return a.start < b.start ? -1 : 1; }) : [] };
    }).then(function (out) {   // update-55: Ride of the Week wins (badge)
      if (!out || !out.ok) return out;
      return sb.from("ride_of_week").select("week_start", { count: "exact", head: true }).eq("owner", id)
        .then(function (r) { out.stats.rotw = r.count || 0; return out; }, function () { return out; });
    });
  }
  function multiline(s, max) { return String(s == null ? "" : s).replace(/[\u0000-\u0009\u000b-\u001f]/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, max); }
  // up to 3 social links (old rows only have the single "link")
  // equipped profile look (update-46): { style, c, c2 } or null
  function lk(p) { return p && p.look_style ? { style: p.look_style, c: p.look_color || "#ffd60a", c2: p.look_color2 || "#7c5cff", plain: !!p.look_plain } : null; }
  function linksOf(x) { return x && x.links && x.links.length ? x.links : (x && x.link ? [x.link] : []); }
  function cleanLinks(list, fix) {
    var out = [];
    (Array.isArray(list) ? list : [list]).forEach(function (s) { var u = fix(s); if (u && out.indexOf(u) < 0 && out.length < 3) out.push(u.slice(0, 200)); });
    return out;
  }
  function socialLink(s) {
    s = String(s || "").trim();
    if (/^@[\w.]{1,40}$/.test(s)) return "https://instagram.com/" + s.slice(1);   // "@handle" = Instagram
    if (s && !/^https?:/i.test(s) && /^[\w.-]+\.[a-z]{2,}\//i.test(s)) s = "https://" + s;
    return url(s);
  }
  function avatarPath(u) { var m = /\/object\/public\/avatars\/(.+)$/.exec(u || ""); return m ? m[1] : ""; }
  function saveProfile(d) {
    var links = cleanLinks(d.links !== undefined ? d.links : d.link, socialLink);
    var row = { display_name: clean(d.name, 40), bio: multiline(d.bio, 300), link: links[0] || "", links: links };
    if (!row.display_name) return Promise.resolve({ ok: false, error: "Your name can't be empty." });
    if (d.avatar !== undefined) row.avatar_url = d.avatar || "";
    if (d.media_request !== undefined && mediaOn()) {
      // is_media itself is set only by a site admin (update 36); members apply with media_request
      if (d.media_request !== null) row.media_request = !!d.media_request;
      row.media_area = clean(d.media_area, 60);
      row.media_name = clean(d.media_name, 40).replace(/[<>]/g, "");
      row.media_kinds = (Array.isArray(d.media_kinds) ? d.media_kinds : []).filter(function (k, i, a) {
        return MEDIA_KINDS.indexOf(k) > -1 && a.indexOf(k) === i; });
    }
    return sb.from("profiles").update(row).eq("id", uid()).select("id").then(function (r) {
      var res = expectOne(r);
      // tidy up: remove the previous uploaded photo when it was replaced
      if (res.ok && d.avatar !== undefined && d.old_avatar && d.old_avatar !== row.avatar_url && avatarPath(d.old_avatar))
        sb.storage.from("avatars").remove(withThumbs([avatarPath(d.old_avatar)]));
      return res;
    });
  }
  function uploadAvatar(d) {
    return uploadWithThumb("avatars", uid() + "/" + Date.now().toString(36) + ".jpg", d.blob, THUMB.avatar);
  }
  // Crew logos live in the uploader's own folder of the "avatars" bucket.
  function uploadLogo(d) {
    return uploadWithThumb("avatars", uid() + "/crew-" + Date.now().toString(36) + ".jpg", d.blob, THUMB.logo);
  }
  // Shop photos live in the uploader's own folder of the "avatars" bucket too.
  function uploadShopPhoto(d) {
    return uploadWithThumb("avatars", uid() + "/shop-" + Date.now().toString(36) + ".jpg", d.blob, THUMB.shop);
  }
  // Phone notifications: remember / forget this device for the signed-in person.
  // Meet alerts (update-18): your "near me" settings + the meets you asked to be reminded about
  function alertsGet() {
    return Promise.all([
      sb.from("meet_alerts").select("nearby,area,lat,lng,radius_km").eq("user_id", uid()).maybeSingle(),
      sb.from("meet_reminders").select("meet_id").eq("user_id", uid())
    ]).then(function (r) {
      if (r[0].error) throw r[0].error;
      return { ok: true, alerts: r[0].data || null, reminders: (r[1].data || []).map(function (x) { return x.meet_id; }) };
    });
  }
  function alertsSave(d) {
    var lat = Number(d.lat), lng = Number(d.lng), rad = Math.round(Number(d.radius_km) || 30);
    if (!isFinite(lat) || !isFinite(lng)) return Promise.resolve({ ok: false, error: "Pick your area first." });
    var row = { user_id: uid(), nearby: !!d.nearby, area: clean(d.area, 80), lat: Math.round(lat * 100) / 100, lng: Math.round(lng * 100) / 100,
                radius_km: Math.min(150, Math.max(5, rad)), updated_at: new Date().toISOString() };
    return sb.from("meet_alerts").upsert(row, { onConflict: "user_id" }).select("user_id").then(expectOne);
  }
  function reminderSet(d) {
    var q = d.on ? sb.from("meet_reminders").insert({ user_id: uid(), meet_id: d.meet_id })
                 : sb.from("meet_reminders").delete().eq("user_id", uid()).eq("meet_id", d.meet_id);
    return q.then(function (r) {
      if (r.error && r.error.code !== "23505") throw r.error;   // already saved = fine
      return { ok: true };
    });
  }
  function myAlbumMeets(d) {   // Dec 28: which of these meets already have MY album link (for the media album nudge)
    var ids = (d.ids || []).slice(0, 40);
    if (!ids.length) return Promise.resolve({ ok: true, items: [] });
    return sb.from("meet_albums").select("meet_id").eq("user_id", uid()).in("meet_id", ids).then(function (r) {
      if (r.error) throw r.error; return { ok: true, items: (r.data || []).map(function (x) { return x.meet_id; }) };
    });
  }
  function pushSave(d) {
    return sb.rpc("save_push_sub", { p_endpoint: d.endpoint, p_p256dh: d.p256dh, p_auth: d.auth }).then(function (r) {
      if (r.error) throw r.error; return { ok: true };
    });
  }
  function pushRemove(d) {
    return sb.rpc("remove_push_sub", { p_endpoint: d.endpoint }).then(function (r) {
      if (r.error) throw r.error; return { ok: true };
    });
  }
  // Your name + photo as saved in your profile (may differ from Google's).
  function myBasics() {
    return sb.from("profiles").select("display_name,avatar_url" + (mediaOn() ? ",is_media,media_name" : "")).eq("id", uid()).maybeSingle().then(function (r) {
      if (r.error) throw r.error;
      return { ok: true, name: r.data ? r.data.display_name : "", avatar: r.data ? r.data.avatar_url : "", media: !!(r.data && r.data.is_media), media_name: (r.data && r.data.media_name) || "" };
    });
  }
  function uploadCarPhoto(d) {
    return uploadWithThumb("cars", uid() + "/" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) + ".jpg", d.blob, THUMB.cars);
  }
  function photoPath(u) { var m = /\/object\/public\/cars\/(.+)$/.exec(u || ""); return m ? m[1] : ""; }
  function saveCar(d) {
    var y = parseInt(d.year, 10);
    var row = { year: y >= 1950 && y <= 2030 ? y : null, make: clean(d.make, 40), model: clean(d.model, 60), nickname: clean(nick(d.nickname), 40),
                kind: ["daily", "project", "track", "show", "other"].indexOf(d.kind) > -1 ? d.kind : "daily", mods: multiline(d.mods, 500), photo_url: d.photo_url || "",
                vehicle: d.vehicle === "motorcycle" ? "motorcycle" : "car" };
    if (d.crew_ids !== undefined) row.crew_ids = Array.isArray(d.crew_ids) ? d.crew_ids.map(function (x) { return String(x).slice(0, 80); }).slice(0, 30) : null;
    if (!row.make) return Promise.resolve({ ok: false, error: "Add the make (e.g. Honda)." });
    var q = d.id ? sb.from("cars").update(row).eq("id", d.id) : sb.from("cars").insert(row);
    return q.select("id").then(function (r) {
      var res = expectOne(r);
      if (res.ok && d.old_photo && d.old_photo !== row.photo_url && photoPath(d.old_photo)) sb.storage.from("cars").remove(withThumbs([photoPath(d.old_photo)]));
      return res;
    });
  }
  function deleteCar(d) {
    return sb.from("cars").delete().eq("id", d.id).select("id,photo_url").then(function (r) {
      var res = expectOne(r);
      if (res.ok && r.data[0].photo_url && photoPath(r.data[0].photo_url)) sb.storage.from("cars").remove(withThumbs([photoPath(r.data[0].photo_url)]));
      return res;
    });
  }
  /* ---------- "Pulling up" ---------- */
  /* ---------- follows + blocks (update-45) ---------- */
  function followState(d) {   // counts + whether I follow / blocked this person
    var id = d.user_id, me = uid();
    var qs = [
      sb.from("follows").select("follower", { count: "exact", head: true }).eq("followee", id),
      sb.from("follows").select("followee", { count: "exact", head: true }).eq("follower", id),
      me && me !== id ? sb.from("follows").select("followee").eq("follower", me).eq("followee", id).maybeSingle() : Promise.resolve({ data: null }),
      me && me !== id ? sb.from("blocks").select("blocked").eq("blocker", me).eq("blocked", id).maybeSingle() : Promise.resolve({ data: null })
    ];
    return Promise.all(qs).then(function (r) {
      if (r[0].error) throw r[0].error;
      return { ok: true, followers: r[0].count || 0, following: r[1].count || 0, iFollow: !!r[2].data, iBlocked: !!r[3].data };
    });
  }
  function followList(d) {   // who follows them / who they follow (newest first)
    var fol = d.which === "following";
    return sb.from("follows").select(fol ? "id:followee,p:followee(display_name,avatar_url,look_style,look_color,look_color2,look_plain)" : "id:follower,p:follower(display_name,avatar_url,look_style,look_color,look_color2,look_plain)")
      .eq(fol ? "follower" : "followee", d.user_id).order("created_at", { ascending: false }).limit(300).then(function (r) {
        if (r.error) throw r.error;
        return { ok: true, items: (r.data || []).map(function (x) { return { id: x.id, name: (x.p || {}).display_name || "Member", avatar: (x.p || {}).avatar_url || "", look: lk(x.p) }; }) };
      });
  }
  function myFollows() {
    if (!uid()) return Promise.resolve({ ok: true, ids: [] });
    return sb.from("follows").select("followee").eq("follower", uid()).limit(3000).then(function (r) {
      if (r.error) throw r.error; return { ok: true, ids: (r.data || []).map(function (x) { return x.followee; }) };
    });
  }
  function done(r) { return r.error ? { ok: false, error: friendly(r.error) } : { ok: true }; }
  function follow(d) { return sb.from("follows").insert({ follower: uid(), followee: d.user_id }).then(function (r) { return r.error && r.error.code === "23505" ? { ok: true } : done(r); }); }
  function unfollow(d) { return sb.from("follows").delete().eq("follower", uid()).eq("followee", d.user_id).then(done); }
  function removeFollower(d) { return sb.from("follows").delete().eq("follower", d.user_id).eq("followee", uid()).then(done); }
  function block(d) { return sb.from("blocks").insert({ blocker: uid(), blocked: d.user_id }).then(function (r) { return r.error && r.error.code === "23505" ? { ok: true } : done(r); }); }
  function unblock(d) { return sb.from("blocks").delete().eq("blocker", uid()).eq("blocked", d.user_id).then(done); }
  function followPingsGet() {
    return sb.from("profiles").select("follow_pings").eq("id", uid()).maybeSingle().then(function (r) {
      if (r.error) throw r.error; return { ok: true, on: !(r.data && r.data.follow_pings === false) };
    });
  }
  function followPingsSet(d) { return sb.from("profiles").update({ follow_pings: !!d.on }).eq("id", uid()).select("id").then(expectOne); }
  /* ---------- Feed (update-49) ---------- */
  function peopleById(ids) {   // name, photo and look for a set of people
    ids = ids.filter(function (x, i) { return x && ids.indexOf(x) === i; });
    if (!ids.length) return Promise.resolve({});
    return sb.from("profiles").select("id,display_name,avatar_url,look_style,look_color,look_color2,look_plain").in("id", ids.slice(0, 200)).then(function (r) {
      if (r.error) throw r.error;
      var m = {}; (r.data || []).forEach(function (p) { m[p.id] = { id: p.id, name: p.display_name || "Member", avatar: p.avatar_url || "", look: lk(p) }; }); return m;
    });
  }
  function feed() {
    return sb.rpc("following_feed", { p_limit: 60 }).then(function (r) {
      if (r.error) throw r.error;
      var rows = r.data || [];
      return peopleById(rows.map(function (x) { return x.user_id; })).then(function (pp) {
        return { ok: true, items: rows.filter(function (x) { return x.kind === "newcrew" || x.kind === "newplace" || x.kind === "newmeet" || pp[x.user_id]; }).map(function (x) {
          return { kind: x.kind, user: pp[x.user_id] || null, at: x.at, ref: x.ref, title: x.title || "", extra: x.extra || {} }; }) };
      });
    });
  }
  function feedNewest() {
    return sb.rpc("following_feed", { p_limit: 1 }).then(function (r) {
      if (r.error) throw r.error; return { ok: true, at: r.data && r.data[0] ? r.data[0].at : null };
    });
  }
  // update-50: anonymous daily visit count + daily active accounts (once per device / account per day)
  function trackVisit(visit, phone) {
    return sb.rpc("track_visit", { p_visit: !!visit, p_phone: !!phone }).then(function (r) { if (r.error) throw r.error; return { ok: true }; });
  }
  function adminStats(days) {
    return sb.rpc("admin_stats", { p_days: days || 14 }).then(function (r) { if (r.error) throw r.error; return { ok: true, data: r.data }; });
  }
  // update-52: official updates in everyone's Feed (admins post them)
  function updatesList() {
    return sb.from("announcements").select("id,title,body,link,created_at").order("created_at", { ascending: false }).limit(20)
      .then(function (r) { if (r.error) throw r.error; return { ok: true, items: r.data || [] }; });
  }
  function updatePost(d) {
    return sb.rpc("post_announcement", { p_title: d.title || "", p_body: d.body || "", p_link: d.link || "" })
      .then(function (r) { if (r.error) throw r.error; return { ok: true, id: r.data }; });
  }
  function updateNotify(id) {   // Dec 28 (update-92): send an update to everyone's phone, once
    return sb.rpc("notify_announcement", { p_id: Number(id) }).then(function (r) { if (r.error) throw r.error; return { ok: true, sent: !!r.data }; });
  }
  function updateDelete(id) {
    return sb.rpc("delete_announcement", { p_id: Number(id) }).then(function (r) { if (r.error) throw r.error; return { ok: true }; });
  }
  // update-55: 🔥 Respect on rides, 🏆 Ride of the Week, weekend digest switch
  function respectCounts(ids) {
    return sb.rpc("respect_counts", { p_cars: ids.slice(0, 200) }).then(function (r) {
      if (r.error) throw r.error; var m = {}; (r.data || []).forEach(function (x) { m[x.car_id] = { n: x.n, mine: !!x.mine }; }); return { ok: true, counts: m };
    });
  }
  function respectGive(id) { return sb.from("car_respects").insert({ car_id: id, user_id: uid() }).then(function (r) { return r.error && r.error.code === "23505" ? { ok: true } : done(r); }); }
  function respectTake(id) { return sb.from("car_respects").delete().eq("car_id", id).eq("user_id", uid()).then(done); }
  function rotwLatest() {
    return sb.from("ride_of_week").select("week_start,car_id,owner,respects,car").order("week_start", { ascending: false }).limit(1).then(function (r) {
      if (r.error) throw r.error; var w = r.data && r.data[0];
      if (!w || Date.now() - new Date(w.week_start + "T00:00:00+08:00").getTime() > 15 * 864e5) return { ok: true, item: null };   // only the latest week
      return peopleById([w.owner]).then(function (pp) { return { ok: true, item: pp[w.owner] ? Object.assign({}, w, { user: pp[w.owner] }) : null }; });
    });
  }
  function digestPingsGet() {
    return sb.from("profiles").select("digest_pings").eq("id", uid()).maybeSingle().then(function (r) {
      if (r.error) throw r.error; return { ok: true, on: !(r.data && r.data.digest_pings === false) };
    });
  }
  function digestPingsSet(d) { return sb.from("profiles").update({ digest_pings: !!d.on }).eq("id", uid()).select("id").then(expectOne); }
  // update-56: monthly crew rankings + Crew of the Month (cached a few minutes; one small JSON)
  var RANK_CACHE = null;
  function crewRankings() {
    if (RANK_CACHE && Date.now() - RANK_CACHE.t < 5 * 60e3) return Promise.resolve(RANK_CACHE.r);
    return sb.rpc("crew_rankings").then(function (r) {
      if (r.error) throw r.error; var out = { ok: true, data: r.data || {} }; RANK_CACHE = { t: Date.now(), r: out }; return out;
    });
  }
  function peopleSearch(q) {   // Dec 20: find people by name (Feed → People you may know)
    q = String(q || "").trim().replace(/[%_\\,()]/g, " ").replace(/\s+/g, " ").slice(0, 40);
    if (q.length < 2) return Promise.resolve({ ok: true, items: [] });
    return sb.from("profiles").select("id,display_name,avatar_url,look_style,look_color,look_color2,look_plain").ilike("display_name", "%" + q + "%").order("display_name").limit(20).then(function (r) {
      if (r.error) throw r.error;
      var me = uid();
      return { ok: true, items: (r.data || []).filter(function (p) { return p.id !== me && p.display_name; }).map(function (p) { return { id: p.id, name: p.display_name, avatar: p.avatar_url || "", look: lk(p) }; }) };
    });
  }
  // ---- Crew chat (update-75, Dec 21) ----
  function rpcJ(name, args) { return sb.rpc(name, args || {}).then(function (r) { if (r.error) throw r.error; return r.data; }); }
  function chatList() { return rpcJ("my_crew_chats").then(function (d) { return { ok: true, items: d || [] }; }); }
  function chatPage(d) { return rpcJ("crew_chat_page", { p_crew: d.crew_id, p_before: d.before || null }); }
  function chatSend(d) { return rpcJ("crew_chat_send", { p_crew: d.crew_id, p_body: d.body }); }
  function chatRead(d) { return rpcJ("crew_chat_read", { p_crew: d.crew_id, p_id: d.id || 0 }).then(function () { return { ok: true }; }); }
  // 📡 Live convoy (Dec 31, update-98)
  function num_(v) { v = Number(v); return isFinite(v) ? v : null; }
  function convoyPing(d) { return rpcJ("convoy_ping", { p_meet: d.meet_id, p_lat: +d.lat, p_lng: +d.lng, p_heading: num_(d.heading), p_speed: num_(d.speed) }); }
  function convoyList(d) { return rpcJ("convoy_list", { p_meet: d.meet_id }); }
  function convoyStop(d) { return rpcJ("convoy_stop", { p_meet: d.meet_id }); }
  // 📍 Out now (Jan 1, update-99)
  function outSet(d) {   // Jan 2 (update-102): who sees you + your picked list
    var a = { p_lat: +d.lat, p_lng: +d.lng, p_exact: !!d.exact, p_msg: String(d.msg || "").slice(0, 60), p_feed: !!d.feed,
              p_audience: ["friends", "public", "private"].indexOf(d.audience) > -1 ? d.audience : "friends" };
    if (Array.isArray(d.viewers)) a.p_viewers = d.viewers.slice(0, 100);
    return rpcJ("out_now_set", a);
  }
  // 💬 DMs (Jan 2, update-102)
  function dmList() { return rpcJ("my_dms").then(function (x) { return { ok: true, items: x || [] }; }); }
  function dmSubscribe(thread, fn) {
    var ch = sb.channel("dm-" + thread + "-" + Date.now())
      .on("postgres_changes", { event: "*", schema: "public", table: "dm_messages", filter: "thread_id=eq." + thread }, function (p) { try { fn(p.eventType, p.new || {}); } catch (e) {} })
      .subscribe();
    return function () { try { sb.removeChannel(ch); } catch (e) {} };
  }
  function outPing(d) { return rpcJ("out_now_ping", { p_lat: +d.lat, p_lng: +d.lng }); }
  function chatSeen(d) { return rpcJ("crew_chat_seen", { p_crew: d.crew_id }); }   // Dec 29 (update-95)
  function chatDelete(d) { return rpcJ("crew_chat_delete", { p_id: d.id }); }
  function chatReport(d) { return rpcJ("crew_chat_report", { p_id: d.id, p_reason: d.reason || "" }); }
  // live updates for one crew chat while it's open; returns a function that stops them
  function chatSubscribe(crew, fn) {
    var ch = sb.channel("chat-" + crew + "-" + Date.now())
      .on("postgres_changes", { event: "*", schema: "public", table: "crew_messages", filter: "crew_id=eq." + crew }, function (p) { try { fn(p.eventType, p.new || {}); } catch (e) {} })
      .subscribe();
    return function () { try { sb.removeChannel(ch); } catch (e) {} };
  }
  function chatWho(id) {   // name + photo for someone whose message just arrived live
    return sb.from("profiles").select("id,display_name,avatar_url").eq("id", id).maybeSingle().then(function (r) {
      return r.data ? { name: r.data.display_name || "Member", avatar: r.data.avatar_url || "" } : { name: "Member", avatar: "" };
    });
  }
  function suggestions() {
    return sb.rpc("follow_suggestions").then(function (r) {
      if (r.error) throw r.error;
      var rows = r.data || [];
      return peopleById(rows.map(function (x) { return x.user_id; })).then(function (pp) {
        return { ok: true, items: rows.filter(function (x) { return pp[x.user_id]; }).map(function (x) { return { user: pp[x.user_id], reason: x.reason }; }) };
      });
    });
  }
  function myRsvps() {
    return sb.from("rsvps").select("meet_id,car_id").eq("user_id", uid()).then(function (r) {
      if (r.error) throw r.error;
      var m = {}; r.data.forEach(function (x) { m[x.meet_id] = x.car_id || ""; });
      return { ok: true, items: m };
    });
  }
  function rsvp(d) {
    return sb.from("rsvps").upsert({ meet_id: d.meet_id, user_id: uid(), car_id: d.car_id || null }, { onConflict: "meet_id,user_id" })
      .select("meet_id").then(expectOne);
  }
  function unrsvp(d) { return sb.from("rsvps").delete().eq("meet_id", d.meet_id).eq("user_id", uid()).select("meet_id").then(expectOne); }
  function going(d) {
    return ready.then(function () {
      return sb.from("rsvps").select("user_id,created_at,profile:user_id(display_name,avatar_url,look_style,look_color,look_color2,look_plain" + (mediaOn() ? ",is_media,media_name" : "") + "),car:car_id(year,make,model,nickname,crew_ids)")
        .eq("meet_id", d.meet_id).order("created_at").limit(100);
    }).then(function (r) {
      if (r.error) throw r.error;
      var rows = r.data, ids = rows.map(function (x) { return x.user_id; });
      // which crews each person is in (active members only) — the site shows the ones the ride is set to rep
      var memQ = ids.length ? sb.from("crew_members").select("crew_id,user_id").eq("status", "active").in("user_id", ids) : Promise.resolve({ data: [] });
      return memQ.then(function (m) {
        var crewsOf = {};
        ((m && m.data) || []).forEach(function (x) { (crewsOf[x.user_id] = crewsOf[x.user_id] || []).push(x.crew_id); });
        return { ok: true, items: rows.map(function (x) {
          var c = x.car;
          return { user_id: x.user_id, name: (x.profile || {}).display_name || "Someone", avatar: (x.profile || {}).avatar_url || "", look: lk(x.profile), media: !!(x.profile || {}).is_media,
                   media_name: (x.profile || {}).is_media ? (x.profile || {}).media_name || "" : "",
                   car: c ? (nick(c.nickname) ? nick(c.nickname) + " · " : "") + [c.year, c.make, c.model].filter(Boolean).join(" ") : "",
                   crews: crewsOf[x.user_id] || [], car_crews: c && Array.isArray(c.crew_ids) ? c.crew_ids : null };
        }) };
      });
    });
  }

  /* ---------- Media people + album links after meets (update 34) ---------- */
  var MEDIA_KINDS = ["photo", "video", "drone", "reels"];
  // allowed album hosts — same list as album_url_ok() in update-34 (the database checks it again)
  var ALBUM_HOST = /^https:\/\/([a-z0-9-]+\.)*(facebook\.com|fb\.com|fb\.watch|instagram\.com|drive\.google\.com|photos\.google\.com|photos\.app\.goo\.gl|youtube\.com|youtu\.be|tiktok\.com)(\/[^\s"'<>]*)?$/i;
  function mediaList() {   // the Media tab: everyone with the tag (small rows, tiny avatars)
    return ready.then(function () {
      return sb.from("profiles").select("id,display_name,avatar_url,links,link,media_area,media_kinds,media_name,look_style,look_color,look_color2,look_plain").eq("is_media", true).eq("media_hidden", false).order("display_name").limit(300);   // update-78: hidden test accounts stay out of the Media tab
    }).then(function (r) {
      if (r.error) throw r.error;
      return { ok: true, items: r.data.map(function (p) {
        return { id: p.id, name: p.display_name, avatar: p.avatar_url, links: linksOf(p), area: p.media_area || "", kinds: p.media_kinds || [], media_name: p.media_name || "", look: lk(p) }; }) };
    });
  }
  function albums(d) {     // album links of one meet
    return ready.then(function () {
      return sb.from("meet_albums").select("id,user_id,url,created_at,profile:user_id(display_name,is_media,media_name)").eq("meet_id", d.meet_id).order("created_at").limit(20);
    }).then(function (r) {
      if (r.error) throw r.error;
      return { ok: true, items: r.data.map(function (a) { return { id: a.id, user_id: a.user_id, url: a.url, name: ((a.profile || {}).is_media && (a.profile || {}).media_name) || (a.profile || {}).display_name || "Someone" }; }) };
    });
  }
  function carsNoPhoto() {   // Dec 23: your rides without a photo (for the "add a photo" reminder; one tiny read)
    if (!uid()) return Promise.resolve({ ok: true, items: [] });
    return sb.from("cars").select("id,year,make,model,nickname,kind,mods,vehicle,crew_ids,photo_url").eq("owner", uid())
      .or("photo_url.is.null,photo_url.eq.").order("created_at", { ascending: false }).limit(3).then(function (r) {
        if (r.error) throw r.error; return { ok: true, items: r.data || [] };
      });
  }
  function albumCounts(d) {   // Dec 22: how many album links each past meet has (one small read, for the 📸 badges)
    var ids = (d && d.ids || []).slice(0, 100);
    if (!ids.length) return Promise.resolve({ ok: true, counts: {} });
    return ready.then(function () { return sb.from("meet_albums").select("meet_id").in("meet_id", ids).limit(1000); }).then(function (r) {
      if (r.error) throw r.error;
      var c = {}; r.data.forEach(function (a) { c[a.meet_id] = (c[a.meet_id] || 0) + 1; });
      return { ok: true, counts: c };
    });
  }
  function albumSave(d) {
    var u = String(d.url || "").trim();
    if (/^http:\/\//i.test(u)) u = "https://" + u.slice(7);
    if (u && !/^https?:\/\//i.test(u)) u = "https://" + u;
    if (!ALBUM_HOST.test(u) || u.length > 300) return Promise.resolve({ ok: false, error: "Paste a Facebook, Instagram, Google Drive / Photos, YouTube or TikTok link." });
    return sb.from("meet_albums").upsert({ meet_id: d.meet_id, user_id: uid(), url: u }, { onConflict: "meet_id,user_id" }).select("id").then(expectOne);
  }
  function mediaRequests() {   // site admin: Admin -> Media (waiting applications + who's approved)
    return Promise.all([
      sb.from("profiles").select("id,display_name,avatar_url,links,link,media_area,media_kinds,media_name,media_requested_at").eq("media_request", true).order("media_requested_at").limit(100),
      mediaList(),
      sb.from("profiles").select("id,display_name,avatar_url,links,link,media_area,media_kinds,media_name").eq("is_media", true).eq("media_hidden", true).order("display_name").limit(200)   // update-81: unlisted media
    ]).then(function (res) {
      if (res[0].error) throw res[0].error;
      var map = function (p) { return { id: p.id, name: p.display_name, avatar: p.avatar_url, links: linksOf(p), area: p.media_area || "", kinds: p.media_kinds || [],
        media_name: p.media_name || "", at: p.media_requested_at ? toLocal(p.media_requested_at) : "" }; };
      return { ok: true, waiting: res[0].data.map(map), approved: res[1].items || [], unlisted: res[2] && !res[2].error ? res[2].data.map(map) : [] };
    });
  }
  function mediaDecide(d) {
    return sb.rpc("admin_media_decide2", { p_user: d.user_id, p_ok: !!d.ok, p_listed: d.listed !== false }).then(function (r) {   // update-81
      if (r.error) throw r.error;
      return r.data ? { ok: true } : { ok: false, error: "That profile no longer exists." };
    });
  }
  function mediaLeave() { return sb.rpc("media_leave").then(function (r) { if (r.error) throw r.error; return { ok: true }; }); }
  function albumDelete(d) { return sb.from("meet_albums").delete().eq("id", d.id).select("id").then(expectOne); }

  /* ---------- extra turf locations (crew owners / admins) ---------- */
  // the same crew / shop already has a location in this spot (update 25)
  function spotOne(r) {
    if (r.error && r.error.code === "23505" && /one_per_spot/.test(r.error.message || "")) return { ok: false, error: "That spot is already listed. Pick a different spot, or edit the existing one." };
    return expectOne(r);
  }
  function saveTurf(d) {
    var lat = Number(d.lat), lng = Number(d.lng);
    if (!isFinite(lat) || !isFinite(lng)) return Promise.resolve({ ok: false, error: "Pick the location on the map." });
    var row = { area: clean(d.area, 80), lat: lat, lng: lng, radius_km: Math.min(20, Math.max(0.5, Number(d.radius) || 3)) };
    var q = d.id ? sb.from("crew_turfs").update(row).eq("id", d.id) : sb.from("crew_turfs").insert(Object.assign({ crew_id: d.crew_id }, row));
    return q.select("id").then(spotOne);
  }
  function deleteTurf(d) { return sb.from("crew_turfs").delete().eq("id", d.id).select("id").then(expectOne); }

  /* ---------- shop branches (whoever added the shop, or the site admin) ---------- */
  function saveBranch(d) {
    var lat = Number(d.lat), lng = Number(d.lng);
    if (!isFinite(lat) || !isFinite(lng)) return Promise.resolve({ ok: false, error: "Pick the branch location on the map." });
    var row = { area: clean(d.area, 80), lat: lat, lng: lng, phone: clean(d.phone, 40).replace(/[^\d+\-() ]/g, ""), hours: clean(d.hours, 80) };
    if (!row.area) return Promise.resolve({ ok: false, error: "Add the branch's area (e.g. Angeles, Pampanga)." });
    var q = d.id ? sb.from("place_branches").update(row).eq("id", d.id) : sb.from("place_branches").insert(Object.assign({ place_id: d.place_id }, row));
    return q.select("id").then(spotOne);
  }
  function deleteBranch(d) { return sb.from("place_branches").delete().eq("id", d.id).select("id").then(expectOne); }

  /* ---------- feedback ---------- */
  // Works signed in or not; only the admin can read it back.
  function sendFeedback(d) {
    var msg = multiline(d.message || "", 1000);
    var kind = ["bug", "hard", "idea", "wrong", "other"].indexOf(d.kind) > -1 ? d.kind : "other";
    var area = ["map", "meets", "crews", "shops", "posting", "profile", "notifications", "install"].indexOf(d.area) > -1 ? d.area : "";
    var sev = (kind === "bug" || kind === "hard") && ["blocked", "annoying", "minor"].indexOf(d.severity) > -1 ? d.severity : "";
    if (msg.length < 3 && (kind === "other" || (!area && !sev))) return Promise.resolve({ ok: false, error: "Tell us a little more." });
    return ready.then(function () {
      return sb.from("feedback").insert({ kind: kind, area: area, severity: sev, message: msg,
        contact: clean(d.contact, 200), page: clean(d.page, 300), device: clean(d.device, 300) });
    }).then(function (r) { if (r.error) throw r.error; return { ok: true }; })
      .catch(function (e) { return { ok: false, error: friendly(e) }; });
  }
  function feedbackList() {
    return sb.from("feedback").select("id,kind,area,severity,message,contact,page,device,status,created_at,user_id,author:user_id(display_name)")
      .order("created_at", { ascending: false }).limit(200).then(function (r) {
        if (r.error) throw r.error;
        return { ok: true, items: r.data.map(function (x) {
          return { id: x.id, kind: x.kind, area: x.area || "", severity: x.severity || "", message: x.message, contact: x.contact, page: x.page, device: x.device, status: x.status,
                   at: toLocal(x.created_at).replace("T", " "), user_id: x.user_id || "", by: x.author && x.author.display_name ? x.author.display_name : "" };
        }) };
      });
  }
  function feedbackAction(d) {
    var q = sb.from("feedback");
    var r = d.act === "delete" ? q.delete().eq("id", d.id) : q.update({ status: d.act === "reopen" ? "new" : "done" }).eq("id", d.id);
    return r.select("id").then(expectOne);
  }

  /* ---------- Crew Plus (update-31): cosmetic crew styles, paid by GCash, confirmed by a site admin ---------- */
  function plusOrderCreate(d) {
    return sb.rpc("create_plus_order", { p_crew: d.crew_id, p_style: d.style || "neon", p_color2: d.color2 || "", p_gcash_name: d.gcash_name || "",
                                          p_plan: ["look", "bundle", "monthly", "premium", "ev_bundle", "shape", "shape_bundle"].indexOf(d.plan) > -1 ? d.plan : "monthly" }).then(function (r) {   // Dec 16 fix: "look"/"bundle" were being sent as "monthly". Dec 27 fix: same for Custom Shop "shape"/"shape_bundle"
      if (r.error) return { ok: false, error: r.error.message || "Couldn't create the order." };
      var o = (r.data || [])[0]; return o ? { ok: true, order: o } : { ok: false, error: "Couldn't create the order." };
    });
  }
  // update-64: members suggest looks to their leaders; everyone in the crew sees what was suggested
  function lookSuggest(d) {
    return sb.rpc("suggest_crew_look", { p_crew: d.crew_id, p_style: d.style }).then(function (r) {
      return r.error ? { ok: false, error: r.error.message || "Couldn't send." } : { ok: true, result: r.data };
    });
  }
  function lookSuggestions(d) {
    return sb.rpc("crew_look_suggestions_for", { p_crew: d.crew_id }).then(function (r) {
      return r.error ? { ok: true, items: [] } : { ok: true, items: r.data || [] };
    });
  }
  function plusOrders(d) {   // a crew's recent orders (crew owner/admins + site admins can read them)
    return sb.from("plus_orders").select("id,code,style,color2,amount_php,days,plan,gcash_name,status,created_at").eq("crew_id", d.crew_id).in("plan", ["monthly", "look", "bundle", "premium", "ev_bundle"])
      .order("created_at", { ascending: false }).limit(20).then(function (r) {
        if (r.error) throw r.error; return { ok: true, items: r.data || [] };
      });
  }
  // Crew colour straight from the Crew Plus box / preview bar (Dec 16). Same rules as the edit form (crew admins; shows in admin "edited").
  function crewColor(d) {
    var col = String(d.color || "");
    if (!/^#[0-9a-f]{6}$/i.test(col)) return Promise.resolve({ ok: false, error: "Pick a colour first." });
    return sb.from("crews").update({ color: col }).eq("id", d.crew_id).select("id").then(expectOne);
  }
  function plusSetStyle(d) {
    return sb.rpc("set_crew_plus_style", { p_crew: d.crew_id, p_style: d.style || "", p_color2: d.color2 || "" }).then(function (r) {
      return r.error ? { ok: false, error: r.error.message || "Couldn't save." } : { ok: true };
    });
  }
  function turfSetLook(d) {   // a different Plus look on one extra turf (update-44); "" = same as the main turf
    return sb.rpc("set_turf_plus_style", { p_turf: d.id, p_style: d.style || "" }).then(function (r) {
      return r.error ? { ok: false, error: r.error.message || "Couldn't save." } : { ok: true };
    });
  }
  /* ---------- Profile looks (update-46) ---------- */
  function profileLooksMine() {   // what I own, crews I unlocked, my profile orders
    return Promise.all([
      sb.rpc("profile_owned_looks", { p_user: uid() }),
      sb.from("profile_looks").select("style").eq("user_id", uid()),
      sb.from("profile_crew_unlocks").select("crew_id").eq("user_id", uid()),
      sb.from("plus_orders").select("id,code,style,amount_php,plan,crew_id,gcash_name,status,created_at").eq("created_by", uid()).in("plan", ["p_look", "p_bundle", "p_crew", "p_skin"])
        .order("created_at", { ascending: false }).limit(20)
    ]).then(function (r) {
      r.forEach(function (x) { if (x.error) throw x.error; });
      return { ok: true, owned: (r[0].data || []).map(function (x) { return typeof x === "string" ? x : x.profile_owned_looks; }),
               bought: (r[1].data || []).map(function (x) { return x.style; }), unlocks: (r[2].data || []).map(function (x) { return x.crew_id; }), orders: r[3].data || [] };
    });
  }
  function profileOrderCreate(d) {
    if (d.plan === "p_skin") return sb.rpc("create_skin_order", { p_skin: d.style || "freeroam", p_gcash_name: clean(d.gcash_name, 60) }).then(function (r) {   // update-87: a person's map skin (₱99)
      if (r.error) return { ok: false, error: r.error.message || "Couldn't create the order." };
      return { ok: true, order: (r.data || [])[0] || {} };
    });
    return sb.rpc("create_profile_order", { p_plan: d.plan, p_style: d.style || "", p_crew: d.crew_id || null, p_gcash_name: clean(d.gcash_name, 60) }).then(function (r) {
      if (r.error) return { ok: false, error: r.error.message || "Couldn't create the order." };
      return { ok: true, order: (r.data || [])[0] || {} };
    });
  }
  function profileLookSet(d) {
    return sb.rpc("set_profile_look", { p_style: d.style || "", p_color: d.color || "", p_color2: d.color2 || "", p_plain: !!d.plain }).then(function (r) {
      return r.error ? { ok: false, error: r.error.message || "Couldn't save." } : { ok: true };
    });
  }
  function plusAdminList() {   // site admin: Payments tab
    return sb.from("plus_orders").select("id,code,crew_id,for_user,style,amount_php,days,plan,gift,gcash_name,status,created_at,decided_at,crew:crew_id(name),author:created_by(display_name),buyer:for_user(display_name)")
      .order("created_at", { ascending: false }).limit(60).then(function (r) {
        if (r.error) throw r.error;
        return { ok: true, items: (r.data || []).map(function (o) {
          var prof = /^p_/.test(o.plan || "");
          return { id: o.id, code: o.code, crew_id: o.crew_id, profile: prof, crew: prof ? "👤 " + ((o.buyer && o.buyer.display_name) || "Member") + (o.crew && o.crew.name ? " · " + o.crew.name : "") : o.crew && o.crew.name ? o.crew.name : o.crew_id, style: o.style, amount: o.amount_php, days: o.days, plan: o.plan || "monthly",
                   gcash_name: o.gcash_name, status: o.status, at: toLocal(o.created_at).replace("T", " "), by: o.author && o.author.display_name ? o.author.display_name : "", gift: !!o.gift };
        }) };
      });
  }
  function plusDecide(d) {
    return sb.rpc("decide_plus_order", { p_id: d.id, p_confirm: !!d.confirm }).then(function (r) {
      if (r.error) return { ok: false, error: r.error.message || "Couldn't save." };
      var o = (r.data || [])[0] || {}; return { ok: true, until: o.plus_until || null };
    });
  }

  function plusCancel(d) {   // update-33: buyer / crew admins cancel a waiting order
    return sb.rpc("cancel_plus_order", { p_id: d.id }).then(function (r) {
      return r.error ? { ok: false, error: r.error.message || "Couldn't cancel." } : { ok: true };
    });
  }

  /* ---------- "Keep Street Archive alive" goal bar (update-30) ---------- */
  // Everyone may read the one row; only admins can change it (the database enforces that).
  function goalGet() {
    return sb.from("goal_bar").select("raised_php,goal_php,updated_at,save_data").eq("id", 1).maybeSingle().then(function (r) {
      if (r.error) throw r.error;
      if (!r.data) return { ok: false, error: "No goal row yet." };
      return { ok: true, raised: r.data.raised_php, goal: r.data.goal_php, at: r.data.updated_at, saveData: !!r.data.save_data };
    });
  }
  function saveDataSet(d) {   // Dec 28 (update-93): admins switch save-data mode on/off for everyone
    return sb.from("goal_bar").update({ save_data: !!d.on }).eq("id", 1).select("save_data").then(function (r) {
      if (r.error) throw r.error;
      if (!r.data || !r.data.length) return { ok: false, error: "Not saved - only site admins can change this." };
      return { ok: true, on: !!r.data[0].save_data };
    });
  }
  function goalSet(d) {
    var raised = Math.round(Number(d.raised)), goal = Math.round(Number(d.goal));
    if (!isFinite(raised) || raised < 0 || raised > 10000000) return Promise.resolve({ ok: false, error: "Raised must be a number from 0 up." });
    if (!isFinite(goal) || goal < 1 || goal > 10000000) return Promise.resolve({ ok: false, error: "Goal must be a number from 1 up." });
    return sb.from("goal_bar").update({ raised_php: raised, goal_php: goal }).eq("id", 1).select("raised_php,goal_php,updated_at").then(function (r) {
      if (r.error) throw r.error;
      if (!r.data || !r.data.length) return { ok: false, error: "Not saved - only site admins can change the goal." };
      return { ok: true, raised: r.data[0].raised_php, goal: r.data[0].goal_php, at: r.data[0].updated_at };
    });
  }

  /* ---------- crews: membership ---------- */
  // Your crews (any status) + how many join requests wait in crews you run.
  function myCrews() {
    var me = uid();
    return sb.from("crew_members").select("crew_id,role,status,crew:crew_id(name,logo_url,color,status)").eq("user_id", me).then(function (r) {
      if (r.error) throw r.error;
      var rows = r.data || [];
      var run = rows.filter(function (x) { return x.status === "active" && (x.role === "owner" || x.role === "admin"); }).map(function (x) { return x.crew_id; });
      var q = run.length
        ? sb.from("crew_members").select("crew_id").eq("status", "pending").in("crew_id", run)
        : Promise.resolve({ data: [] });
      return Promise.resolve(q).then(function (p) {
        if (p.error) throw p.error;
        var waiting = {};
        (p.data || []).forEach(function (x) { waiting[x.crew_id] = (waiting[x.crew_id] || 0) + 1; });
        return { ok: true, items: rows.map(function (x) {
          var c = x.crew || {};
          return { crew_id: x.crew_id, role: x.role, status: x.status, name: c.name || x.crew_id, logo: c.logo_url || "", color: c.color || "",
                   crew_status: c.status || "", requests: waiting[x.crew_id] || 0 };
        }) };
      });
    });
  }
  function joinCrew(d) {
    if (d.invite) return sb.rpc("join_crew_invite", { p_crew: d.crew_id, p_code: d.invite, p_note: cleanText(d.note || "", 200) }).then(function (r) {   // update-85: invite link
      if (r.error) { if (r.error.code === "23505") return { ok: false, error: "You already asked to join this crew." }; return { ok: false, error: r.error.message, badInvite: /invite link/i.test(r.error.message || "") }; }
      var x = (r.data || [])[0] || {}; return { ok: true, status: x.status || "pending", role: x.role || "member" };
    });
    var row = { crew_id: d.crew_id, user_id: uid() }; if (d.note) row.join_note = cleanText(d.note, 200);   // update-83
    return sb.from("crew_members").insert(row).select("role,status").single().then(function (r) {
      if (r.error) { if (r.error.code === "23505") return { ok: false, error: "You already asked to join this crew." }; if (/invite-only|members only|isn't taking/.test(r.error.message || "")) return { ok: false, error: r.error.message }; throw r.error; }
      return { ok: true, status: r.data.status, role: r.data.role };
    });
  }
  // update-86: Free Roam — map skins a person owns, the free claim, and the crew turf trial
  function mySkins() {
    return sb.from("user_skins").select("skin").eq("user_id", uid()).then(function (r) {
      if (r.error) return { ok: false, error: r.error.message };
      return { ok: true, items: (r.data || []).map(function (x) { return x.skin; }) };
    });
  }
  function claimSkin(d) {
    return sb.rpc("claim_skin", { p_skin: d.skin }).then(function (r) { return r.error ? { ok: false, error: r.error.message } : { ok: true }; });
  }
  function trialLook(d) {
    return sb.rpc("set_trial_look", { p_crew: d.crew_id, p_on: !!d.on }).then(function (r) { return r.error ? { ok: false, error: r.error.message } : { ok: true }; });
  }
  // update-85: a crew's private invite code (leaders only); reset = new code, old links stop working
  function crewInvite(d) {
    return sb.rpc("crew_invite_code", { p_crew: d.crew_id, p_reset: !!d.reset }).then(function (r) {
      if (r.error) return { ok: false, error: r.error.message };
      return { ok: true, code: r.data };
    });
  }
  function leaveCrew(d) {
    return sb.from("crew_members").delete().eq("crew_id", d.crew_id).eq("user_id", uid()).select("crew_id").then(expectOne);
  }
  // Members + requests + this crew's meets (only crew admins / site admin see pending ones).
  function crewPanel(d) {
    return Promise.all([
      sb.from("crew_members").select("user_id,role,status,created_at,join_note,title,profile:user_id(display_name,avatar_url,look_style,look_color,look_color2,look_plain)").eq("crew_id", d.crew_id).order("created_at"),
      sb.from("meets").select("id,title,start_at,end_at,status,visibility,created_by,post_as_media,author:created_by(display_name,is_media,media_name)").eq("host_crew", d.crew_id).order("start_at", { ascending: false }).limit(30)
    ]).then(function (res) {
      res.forEach(function (r) { if (r.error) throw r.error; });
      var ids = res[0].data.filter(function (m) { return m.status === "active"; }).map(function (m) { return m.user_id; });
      var carsQ = ids.length ? sb.from("cars").select("id,owner,year,make,model,nickname,kind,photo_url,vehicle,crew_ids").in("owner", ids).order("created_at").limit(60) : Promise.resolve({ data: [] });
      // update-83: for join requests, how many of this crew's meets each person pulled up to
      var pend = res[0].data.filter(function (m) { return m.status === "pending"; }).map(function (m) { return m.user_id; });
      var mids = res[1].data.filter(function (m) { return new Date(m.start_at) < Date.now(); }).map(function (m) { return m.id; });
      var pullQ = pend.length && mids.length ? sb.from("rsvps").select("user_id,meet_id").in("user_id", pend).in("meet_id", mids).limit(500) : Promise.resolve({ data: [] });
      return Promise.all([carsQ, pullQ]).then(function (cr) {
        if (cr[0].error) throw cr[0].error;
        var pulled = {}; (cr[1] && !cr[1].error ? cr[1].data || [] : []).forEach(function (x) { pulled[x.user_id] = (pulled[x.user_id] || 0) + 1; });
        return [res, cr[0].data || [], pulled, mids.length];
      });
    }).then(function (both) {
      var res = both[0], cars = both[1], pulled = both[2], pastMeets = both[3];
      return { ok: true, cars: cars,
        members: res[0].data.map(function (m) {
          var pr = m.profile || {};
          return { user_id: m.user_id, role: m.role, status: m.status, name: pr.display_name || "Member", avatar: pr.avatar_url || "", look: lk(pr), since: toLocal(m.created_at),
                   note: m.join_note || "", pulled: pulled[m.user_id] || 0, pastMeets: pastMeets, title: m.title || "" };
        }),
        meets: res[1].data.map(function (m) {
          return { id: m.id, title: m.title, start: toLocal(m.start_at), end: m.end_at ? toLocal(m.end_at) : "", status: m.status, visibility: m.visibility,
                   by: authorOf(m).name, by_media: authorOf(m).media, mine: m.created_by === uid() };
        }) };
    });
  }
  // accept / decline / remove / promote / demote / make_owner (site admin)
  function memberAction(d) {
    var q = function () { return sb.from("crew_members"); };
    var one = function (b) { return b.eq("crew_id", d.crew_id).eq("user_id", d.user_id).select("user_id").then(expectOne); };
    if (d.act === "accept") return one(q().update({ status: "active" }));
    if (d.act === "accept_aspirant") return one(q().update({ status: "active", title: "Aspirant" }));   // update-84
    if (d.act === "title") return one(q().update({ title: clean(d.title, 24) }));
    if (d.act === "decline" || d.act === "remove") return one(q().delete());
    if (d.act === "promote") return one(q().update({ role: "admin", status: "active" }));
    if (d.act === "demote") return one(q().update({ role: "member" }));
    if (d.act === "make_owner") {
      // one owner per crew: the current owner (if any) becomes an admin
      return q().update({ role: "admin" }).eq("crew_id", d.crew_id).eq("role", "owner").neq("user_id", d.user_id).then(function (r) {
        if (r.error) throw r.error;
        return one(q().update({ role: "owner", status: "active" }));
      });
    }
    return Promise.resolve({ ok: false, error: "Unknown action." });
  }
  // Site admin: every pending join request (mostly for crews without a leader yet).
  function joinRequests() {
    return sb.from("crew_members").select("crew_id,user_id,created_at,join_note,profile:user_id(display_name,avatar_url),crew:crew_id(name)")
      .eq("status", "pending").order("created_at").then(function (r) {
        if (r.error) throw r.error;
        return { ok: true, items: r.data.map(function (x) {
          return { crew_id: x.crew_id, crew: (x.crew || {}).name || x.crew_id, user_id: x.user_id,
                   name: (x.profile || {}).display_name || "Someone", avatar: (x.profile || {}).avatar_url || "", at: toLocal(x.created_at).replace("T", " "), note: x.join_note || "" };
        }) };
      });
  }
  // Public: how many active members each crew has (for popups).
  function memberCounts() {
    return ready.then(function () {
      return sb.from("crew_members").select("crew_id,title").eq("status", "active");
    }).then(function (r) {
      if (r.error) throw r.error;
      var n = {}; r.data.forEach(function (x) { if (String(x.title || "").trim().toLowerCase() === "aspirant") return; n[x.crew_id] = (n[x.crew_id] || 0) + 1; });   // update-84: aspirants don't grow turf
      return n;
    });
  }

  // Site admin: how many things are waiting (head-only count queries — tiny).
  // update-63: all the admin badge counts in one request (was 12); old requests if it fails. Shared for 15 s.
  var ADC = null;
  function adminCountsOne() {
    if (ADC && Date.now() - ADC.at < 15000) return ADC.p;
    var p = sb.rpc("admin_counts").then(function (r) {
      if (r.error || !r.data) throw r.error || new Error("no data");
      var n = r.data, k = function (x) { return Number(n[x]) || 0; };
      return { ok: true, pending: k("pending"), reported: k("reported"), requests: k("requests"), feedback: k("feedback"), edited: k("edited"), media: mediaOn() ? k("media") : 0 };
    }).catch(function () { return adminCounts(); });
    ADC = { at: Date.now(), p: p };
    return p;
  }
  function adminCounts() {
    var c = function (tbl, col, val) { return sb.from(tbl).select(col === "status" && tbl === "crew_members" ? "crew_id" : "id", { count: "exact", head: true }).eq(col, val); };
    var qs = [c("meets", "status", "pending"), c("crews", "status", "pending"), c("places", "status", "pending"),
              c("meets", "status", "flagged"), c("crews", "status", "flagged"), c("places", "status", "flagged"),
              c("crew_members", "status", "pending"), sb.from("feedback").select("id", { count: "exact", head: true }).eq("status", "new")];
    var ed = function (tbl) { return sb.from(tbl).select("id", { count: "exact", head: true }).eq("status", "live").not("edited_at", "is", null); };
    qs.push(ed("meets"), ed("crews"), ed("places"));   // n[8..10]: live posts edited since the admin last checked
    if (mediaOn()) qs.push(sb.from("profiles").select("id", { count: "exact", head: true }).eq("media_request", true));
    return Promise.all(qs).then(function (res) {
      res.forEach(function (r) { if (r.error) throw r.error; });
      var n = res.map(function (r) { return r.count || 0; });
      return { ok: true, pending: n[0] + n[1] + n[2], reported: n[3] + n[4] + n[5], requests: n[6], feedback: n[7], edited: n[8] + n[9] + n[10], media: n[11] || 0 };
    });
  }

  function whoami() {
    return sb.rpc("my_flags").then(function (r) {
      if (r.error) throw r.error;
      var p = (r.data && r.data[0]) || {};
      return { ok: true, admin: !!p.is_admin && !p.is_banned, trusted: !!(p.is_trusted || p.is_admin) && !p.is_banned, banned: !!p.is_banned };
    });
  }

  /* ---------- admin ---------- */
  function adminList() {
    var cols = {
      meets: "id,title,type,host_crew,visibility,start_at,end_at,place,lat,lng,details,link,status,created_at,edited_at,edit_changes,pin_flag,created_by,author:created_by(display_name)",
      crews: "id,name,area,lat,lng,tags,link,links,logo_url,status,created_at,edited_at,edit_changes,pin_flag,created_by,author:created_by(display_name)",
      places: "id,name,category,area,tags,lat,lng,link,status,created_at,edited_at,edit_changes,pin_flag,created_by,author:created_by(display_name)"
    };
    var qs = Object.keys(cols).map(function (t) { return sb.from(t).select(cols[t]).order("created_at", { ascending: false }); });
    qs.push(sb.from("reports").select("kind,item_id,reason,created_at"));
    return Promise.all(qs)
      .then(function (res) {
        res.forEach(function (r) { if (r.error) throw r.error; });
        var reps = {};
        res[3].data.forEach(function (r) { var k = r.kind + ":" + r.item_id; (reps[k] = reps[k] || []).push(r.reason || "no reason"); });
        var by = function (x) { return x.author && x.author.display_name ? x.author.display_name : "admin import"; };
        var at = function (x) { return toLocal(x.created_at).replace("T", " "); };
        var ed = function (x) { return x.edited_at ? toLocal(x.edited_at).replace("T", " ") : ""; };
        var items = []
          .concat(res[0].data.map(function (m) { return { kind: "meet", id: m.id, label: m.title, where: m.place, start: toLocal(m.start_at), end: toLocal(m.end_at),
            type: m.type, host: m.host_crew || "", details: m.details, link: m.link, links: m.link ? [m.link] : [], by_id: m.created_by || "", by: by(m), submitted_at: at(m), lat: m.lat, lng: m.lng, status: m.status, edited: ed(m), changes: m.edit_changes || null, crewOnly: m.visibility === "crew" }; }))
          .concat(res[1].data.map(function (c) { return { kind: "crew", id: c.id, label: c.name, where: c.area, start: "", tags: (c.tags || []).join(", "),
            links: (c.links && c.links.length ? c.links : (c.link ? [c.link] : [])), logo: c.logo_url || "", by_id: c.created_by || "", by: by(c), submitted_at: at(c), lat: c.lat, lng: c.lng, status: c.status, edited: ed(c), changes: c.edit_changes || null }; }))
          .concat(res[2].data.map(function (p) { return { kind: "place", id: p.id, label: p.name, where: p.area, start: "", type: p.category, tags: (p.tags || []).map(function (t) { return t.replace(/^spot:/, "✓ "); }).join(", "),
            links: p.link ? [p.link] : [], by_id: p.created_by || "", by: by(p), submitted_at: at(p), lat: p.lat, lng: p.lng, status: p.status, edited: ed(p), changes: p.edit_changes || null }; }));
        var pf = {}; res.slice(0, 3).forEach(function (r, n) { r.data.forEach(function (x) { if (x.pin_flag) pf[["meet", "crew", "place"][n] + ":" + x.id] = x.pin_flag; }); });
        items.forEach(function (i) { i.reports = reps[i.kind + ":" + i.id] || []; i.pin_flag = pf[i.kind + ":" + i.id] || null; });
        items.sort(function (a, b) { return a.submitted_at < b.submitted_at ? 1 : -1; });
        return { ok: true, items: items };
      });
  }
  function expectOne(r) {
    if (r.error) throw r.error;
    if (!r.data || !r.data.length) return { ok: false, error: "Not allowed, or it no longer exists." };
    return { ok: true };
  }
  function adminAction(d) {
    var tbl = table(d.kind);
    if (!tbl) return Promise.resolve({ ok: false, error: "Unknown type." });
    if (d.action === "admin_delete") return remove(d);
    if (d.action === "admin_update") return update(d);
    if (d.action === "admin_reviewed") return sb.from(tbl).update({ edited_at: null }).eq("id", d.id).select("id").then(expectOne);
    var status = { admin_approve: "live", admin_archive: "archived", admin_restore: "live" }[d.action];
    if (status) {
      var patch = { status: status };
      if (status === "live") patch.edited_at = null;  // approving = the admin has seen the latest version
      return sb.from(tbl).update(patch).eq("id", d.id).select("id").then(expectOne);
    }
    return Promise.resolve({ ok: false, error: "Unknown action." });
  }

  /* ---------- one entry point, same answers the old Sheet backend gave ---------- */
  // A signed-in person's own data in ONE request (update-62, Dec 16). The 7 "my …" reads the app makes on open
  // (flags, crews, pull-ups, name/photo, own posts, follows, Feed dot) all share one my_data() call (kept 15 s);
  // each falls back to its own old request if my_data() is missing or fails. Any write forgets it (see call()).
  var MYD = null;
  function myData() {
    var me = uid();
    if (MYD && MYD.uid === me && Date.now() - MYD.at < 15000) return MYD.p;
    var p = sb.rpc("my_data").then(function (r) { if (r.error || !r.data) throw r.error || new Error("no data"); return r.data; });
    MYD = { uid: me, at: Date.now(), p: p };
    p.catch(function () { if (MYD && MYD.p === p) MYD = null; });
    return p;
  }
  var MINE_PICK = {
    whoami: function (d) { var p = d.flags || {}; return { ok: true, admin: !!p.is_admin && !p.is_banned, trusted: !!(p.is_trusted || p.is_admin) && !p.is_banned, banned: !!p.is_banned }; },
    my_crews: function (d) { return { ok: true, items: (d.crews || []).map(function (x) {
      return { crew_id: x.crew_id, role: x.role, status: x.status, name: x.name || x.crew_id, logo: x.logo_url || "", color: x.color || "", crew_status: x.crew_status || "", requests: Number(x.requests) || 0 }; }) }; },
    my_rsvps: function (d) { return { ok: true, items: d.rsvps || {} }; },
    my_basics: function (d) { var b = d.basics || {}; return { ok: true, name: b.display_name || "", avatar: b.avatar_url || "", media: mediaOn() && !!b.is_media, media_name: b.media_name || "" }; },
    mine: function (d) { return { ok: true, items: (d.mine || []).slice(0, 50).map(function (x) {
      return { kind: x.kind, id: x.id, label: x.label, approved: x.status === "live", archived: x.status === "archived", flagged: x.status === "flagged", submitted_at: x.submitted_at }; }) }; },
    my_follows: function (d) { return { ok: true, ids: d.follows || [] }; },
    feed_newest: function (d) { return { ok: true, at: d.feed_at || null }; }
  };
  function mine_(action, separate) {
    if (!uid()) return separate();
    return myData().then(MINE_PICK[action]).catch(function () { return separate(); });
  }
  // Actions that only read. Anything else may change what the map shows, so the saved map copy (script.js, 2 min) is marked stale.
  var READS = {}; ("admin_counts admin_list admin_stats alerts_get crew_panel crew_rankings digest_pings_get feed feed_newest feedback_list follow_list " +
    "follow_pings_get follow_state get goal_get join_requests media_requests mine my_basics my_crews my_follows my_rsvps plook_mine plus_admin plus_orders " +
    "profile respect_counts rotw suggestions people_search chat_list chat_page chat_send chat_read chat_seen route_path convoy_ping convoy_list convoy_stop out_set out_ping out_stop out_list out_report out_people dm_list dm_open dm_page dm_send dm_read dm_answer dm_delete dm_report dm_clear chat_delete chat_report my_album_meets updates_list whoami track_visit look_suggestions").split(" ").forEach(function (k) { READS[k] = 1; });
  function call(d) {
    if (d && !READS[d.action]) { MYD = null; ADC = null; try { localStorage.setItem("sa:dirty", "1"); } catch (e) {} }
    return ready.then(function () {
      if (!uid()) return { ok: false, auth: true, error: "Please sign in." };
      if (d.action === "whoami") return mine_("whoami", whoami);
      if (d.action === "mine") return mine_("mine", mine);
      if (d.action === "submit") return submit(d);
      if (d.action === "get") return get(d);
      if (d.action === "update") return update(d);
      if (d.action === "delete") return remove(d);
      if (d.action === "report") return report(d);
      if (d.action === "my_crews") return mine_("my_crews", myCrews);
      if (d.action === "profile") return profile(d);
      if (d.action === "save_profile") return saveProfile(d);
      if (d.action === "upload_avatar") return uploadAvatar(d);
      if (d.action === "upload_logo") return uploadLogo(d);
      if (d.action === "upload_shop_photo") return uploadShopPhoto(d);
      if (d.action === "push_save") return pushSave(d);
      if (d.action === "my_album_meets") return myAlbumMeets(d);
      if (d.action === "push_remove") return pushRemove(d);
      if (d.action === "my_basics") return mine_("my_basics", myBasics);
      if (d.action === "upload_car_photo") return uploadCarPhoto(d);
      if (d.action === "save_car") return saveCar(d);
      if (d.action === "delete_car") return deleteCar(d);
      if (d.action === "my_rsvps") return mine_("my_rsvps", myRsvps);
      if (d.action === "alerts_get") return alertsGet();
      if (d.action === "follow_state") return followState(d);
      if (d.action === "feed") return feed();
      if (d.action === "feed_newest") return mine_("feed_newest", feedNewest);
      if (d.action === "suggestions") return suggestions();
      if (d.action === "people_search") return peopleSearch(d.q);
      if (d.action === "chat_list") return chatList();
      if (d.action === "chat_page") return chatPage(d);
      if (d.action === "chat_send") return chatSend(d);
      if (d.action === "chat_read") return chatRead(d);
      if (d.action === "chat_seen") return chatSeen(d);
      if (d.action === "out_set") return outSet(d);
      if (d.action === "out_ping") return outPing(d);
      if (d.action === "out_stop") return rpcJ("out_now_stop");
      if (d.action === "out_list") return rpcJ("out_now_list");
      if (d.action === "out_people") return rpcJ("out_now_people").then(function (x) { return { ok: true, items: x || [] }; });
      if (d.action === "dm_list") return dmList();
      if (d.action === "dm_open") return rpcJ("dm_open", { p_user: d.user_id });
      if (d.action === "dm_page") return rpcJ("dm_page", { p_thread: +d.thread, p_before: d.before || null });
      if (d.action === "dm_send") return rpcJ("dm_send", { p_user: d.user_id, p_body: d.body });
      if (d.action === "dm_read") return rpcJ("dm_read", { p_thread: +d.thread, p_id: d.id || 0 }).then(function () { return { ok: true }; });
      if (d.action === "dm_answer") return rpcJ("dm_answer", { p_thread: +d.thread, p_accept: !!d.accept });
      if (d.action === "dm_delete") return rpcJ("dm_delete", { p_id: d.id });
      if (d.action === "dm_clear") return rpcJ("dm_clear", { p_thread: +d.thread });
      if (d.action === "dm_report") return rpcJ("dm_report", { p_id: d.id, p_reason: d.reason || "" });
      if (d.action === "out_report") return rpcJ("out_now_report", { p_user: d.user_id, p_reason: d.reason || "" });
      if (d.action === "convoy_ping") return convoyPing(d);
      if (d.action === "convoy_list") return convoyList(d);
      if (d.action === "convoy_stop") return convoyStop(d);
      if (d.action === "route_path") return roadPath(d.route, d.lat, d.lng).then(function (p) { return { ok: !!p, path: p }; });   // Dec 31: preview while editing
      if (d.action === "chat_delete") return chatDelete(d);
      if (d.action === "chat_report") return chatReport(d);
      if (d.action === "crew_rankings") return crewRankings();
      if (d.action === "respect_counts") return respectCounts(d.ids || []);
      if (d.action === "respect_give") return respectGive(d.id);
      if (d.action === "respect_take") return respectTake(d.id);
      if (d.action === "rotw") return rotwLatest();
      if (d.action === "digest_pings_get") return digestPingsGet();
      if (d.action === "digest_pings_set") return digestPingsSet(d);
      if (d.action === "updates_list") return updatesList();
      if (d.action === "update_post") return updatePost(d);
      if (d.action === "update_notify") return updateNotify(d.id);
      if (d.action === "update_delete") return updateDelete(d.id);
      if (d.action === "track_visit") return trackVisit(d.visit, d.phone);
      if (d.action === "admin_stats") return adminStats(d.days);
      if (d.action === "follow_list") return followList(d);
      if (d.action === "my_follows") return mine_("my_follows", myFollows);
      if (d.action === "follow") return follow(d);
      if (d.action === "unfollow") return unfollow(d);
      if (d.action === "remove_follower") return removeFollower(d);
      if (d.action === "block") return block(d);
      if (d.action === "unblock") return unblock(d);
      if (d.action === "follow_pings_get") return followPingsGet();
      if (d.action === "follow_pings_set") return followPingsSet(d);
      if (d.action === "alerts_save") return alertsSave(d);
      if (d.action === "reminder_set") return reminderSet(d);
      if (d.action === "rsvp") return rsvp(d);
      if (d.action === "unrsvp") return unrsvp(d);
      if (d.action === "join_crew") return joinCrew(d);
      if (d.action === "leave_crew") return leaveCrew(d);
      if (d.action === "crew_invite") return crewInvite(d);
      if (d.action === "my_skins") return mySkins();
      if (d.action === "claim_skin") return claimSkin(d);
      if (d.action === "trial_look") return trialLook(d);
      if (d.action === "crew_panel") return crewPanel(d);
      if (d.action === "member") return memberAction(d);
      if (d.action === "join_requests") return joinRequests();
      if (d.action === "admin_counts") return adminCountsOne();
      if (d.action === "feedback_list") return feedbackList();
      if (d.action === "save_turf") return saveTurf(d);
      if (d.action === "delete_turf") return deleteTurf(d);
      if (d.action === "save_branch") return saveBranch(d);
      if (d.action === "delete_branch") return deleteBranch(d);
      if (d.action === "feedback_action") return feedbackAction(d);
      if (d.action === "plus_order") return plusOrderCreate(d);
      if (d.action === "plus_orders") return plusOrders(d);
      if (d.action === "look_suggest") return lookSuggest(d);
      if (d.action === "look_suggestions") return lookSuggestions(d);
      if (d.action === "plus_style") return plusSetStyle(d);
      if (d.action === "crew_color") return crewColor(d);
      if (d.action === "event_look") return sb.rpc("set_event_look", { p_crew: d.crew_id, p_look: d.look || "" }).then(function (r) {   // update-69
        return r.error ? { ok: false, error: r.error.message || "Couldn't save." } : { ok: true };
      });
      if (d.action === "event_optout") return sb.rpc("set_event_optout", { p_crew: d.crew_id, p_out: !!d.out }).then(function (r) {   // update-67
        return r.error ? { ok: false, error: r.error.message || "Couldn't save." } : { ok: true };
      });
      if (d.action === "plook_mine") return profileLooksMine();
      if (d.action === "plook_order") return profileOrderCreate(d);
      if (d.action === "plook_set") return profileLookSet(d);
      if (d.action === "turf_look") return turfSetLook(d);
      if (d.action === "plus_admin") return plusAdminList();
      if (d.action === "plus_decide") return plusDecide(d);
      if (d.action === "plus_cancel") return plusCancel(d);
      if (d.action === "album_save") return albumSave(d);
      if (d.action === "media_requests") return mediaRequests();
      if (d.action === "media_decide") return mediaDecide(d);
      if (d.action === "media_leave") return mediaLeave();
      if (d.action === "album_delete") return albumDelete(d);
      if (d.action === "goal_get") return goalGet();
      if (d.action === "goal_set") return goalSet(d);
      if (d.action === "save_data_set") return saveDataSet(d);
      if (d.action === "admin_list") return adminList();
      if (String(d.action || "").indexOf("admin_") === 0) return adminAction(d);
      return { ok: false, error: "Unknown action." };
    }).catch(function (e) { return { ok: false, error: friendly(e) }; });
  }

  /* ---------- Google sign-in (Google button -> Supabase session) ---------- */
  var rawNonce = Array.prototype.map.call(crypto.getRandomValues(new Uint8Array(16)), function (b) { return ("0" + b.toString(16)).slice(-2); }).join("");
  var hashedNonce = crypto.subtle.digest("SHA-256", new TextEncoder().encode(rawNonce)).then(function (buf) {
    return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ("0" + b.toString(16)).slice(-2); }).join("");
  });
  function signInWithGoogle(idToken) {
    return sb.auth.signInWithIdToken({ provider: "google", token: idToken, nonce: rawNonce }).then(function (r) {
      if (r.error) throw r.error;
      session = r.data.session;
      return user();
    });
  }
  // Facebook: leave the site, sign in there, come back to this same page (handled by readReturn above).
  function signInWithFacebook() {
    try { localStorage.setItem(FB_KEY, JSON.stringify({ ts: Date.now(), hash: location.hash || "" })); } catch (e) {}
    return sb.auth.signInWithOAuth({ provider: "facebook", options: { redirectTo: location.origin + location.pathname, scopes: "email" } })
      .then(function (r) { if (r.error) throw r.error; });
  }
  // Google, full-page (Dec 22): for browsers where Google's pop-up fails (Brave Shields, in-app browsers).
  // Same return path as Facebook (readReturn). Needs the Google client secret set in Supabase → Auth → Providers → Google.
  function signInWithGoogleRedirect() {
    try { localStorage.setItem(FB_KEY, JSON.stringify({ ts: Date.now(), hash: location.hash || "", via: "google" })); } catch (e) {}
    return sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: location.origin + location.pathname, queryParams: { prompt: "select_account" } } })
      .then(function (r) { if (r.error) throw r.error; });
  }
  function takeOAuthResult() { var r = oauthResult; oauthResult = null; return r; }
  function signOut() { return sb.auth.signOut().then(function () { session = null; }); }
  function user() {
    if (!session || !session.user) return null;
    var u = session.user, md = u.user_metadata || {};
    var g = md.avatar_url || md.picture || "";
    // Only Google photos are kept as the "provider photo": Facebook photo links expire.
    if (!/^https:\/\/lh[0-9]\.googleusercontent\.com\//.test(g)) g = "";
    return { id: u.id, email: u.email || md.email || "", name: md.full_name || md.name || u.email || "", picture: g, googlePicture: g };
  }

  window.SA_BACKEND = {
    ready: ready,
    load: load,
    sendFeedback: sendFeedback,
    crewPanel: function (d) { return ready.then(function () { return crewPanel(d); }).catch(function (e) { return { ok: false, error: friendly(e) }; }); },
    profile: function (d) { return ready.then(function () { return profile(d); }).catch(function (e) { return { ok: false, error: friendly(e) }; }); },
    going: function (d) { return going(d).catch(function (e) { return { ok: false, error: friendly(e) }; }); },
    mediaList: function () { return mediaList().catch(function (e) { return { ok: false, error: friendly(e) }; }); },
    albums: function (d) { return albums(d).catch(function (e) { return { ok: false, error: friendly(e) }; }); },
    carsNoPhoto: function () { return ready.then(carsNoPhoto).catch(function (e) { return { ok: false, error: friendly(e) }; }); },
    albumCounts: function (d) { return albumCounts(d).catch(function (e) { return { ok: false, error: friendly(e) }; }); },
    memberCounts: memberCounts,
    goalGet: function () { return ready.then(goalGet).catch(function (e) { return { ok: false, error: friendly(e) }; }); },   // public: one tiny read for the goal bar
    call: call,
    chatSubscribe: chatSubscribe,
    dmSubscribe: dmSubscribe,
    chatWho: chatWho,
    user: user,
    isSignedIn: function () { return !!(session && session.user); },
    signInWithGoogle: signInWithGoogle,
    signInFacebook: signInWithFacebook,
    signInGoogleRedirect: signInWithGoogleRedirect,
    takeOAuthResult: takeOAuthResult,
    signOut: signOut,
    googleNonce: function () { return hashedNonce; },
    onAuthChange: function (fn) { listeners.push(fn); },
    icsUrl: function (id) { return URL_ + "/functions/v1/ics?id=" + encodeURIComponent(id); }
  };
})();
