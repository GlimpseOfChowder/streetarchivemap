# Street Archive

A game-style turf map for **car and motor crews in the Philippines**: club territories, meets, cruises, shows, car places (mechanic shops, car washes, detailing, tint, tires, parts, motor shops) and media (photographers / videographers). Social pages use the name **Street Archive: Car Scene Map** (@streetarchivemap).

Runs on free tiers: **GitHub Pages** (website), **Supabase** (database, accounts, photo storage, push notifications), **Google sign-in**, and **OpenFreeMap / OpenStreetMap** (map tiles; switched from CARTO / Esri in Dec 2026). Browsing is open to everyone; posting needs a Google account.

Built with plain HTML / CSS / JavaScript (no framework, no build step) + Leaflet for the map. Installable as a web app (PWA).

## Files

| File / folder | What it's for |
|---|---|
| `index.html`, `script.js`, `styles.css` | The app. |
| `sw.js` | Service worker (offline cache + push). Its `VERSION` must match the `?v=` tag in index.html. |
| `js/config.js` | Supabase link + public key, Google client ID, reminder lead time, feature switches. |
| `js/backend.js` | Talks to Supabase (loading the map, posting, editing, admin, follows, feed, payments, stats). |
| `data/crews.js`, `data/events.js` | Optional hard-coded entries (empty — everything lives in Supabase now). |
| `privacy.html` | Privacy policy (linked from the footer and the Google sign-in screen). |
| `club_logos/` | Crew logos (type just the file name in the crew form). |
| `supabase/` | Database setup: `schema.sql` + `update-1` … `update-50` (all applied), the edge functions (`notify` for push, `ics` for calendars), and `keep-alive.yml`. |
| `.github/workflows/keep-alive.yml` | (on GitHub only) pings Supabase daily so the free project never pauses; emails you if it's down. |
| `HANDOFF-FOR-CLAUDE.md` | Detailed running notes on every feature, decision and SQL update. Read this first when picking work back up. |
| `playstore/` | (local only — not uploaded) Play Store assets; social post images live in `playstore/social/`. |
| `mockups/` | (local only) UI mockups. |

**Never upload `dbpwd.txt` or any Supabase secret / service_role key.** The publishable key in `js/config.js` is meant to be public.

**When updating:** upload `index.html` and `sw.js` together with any changed `script.js` / `styles.css` / `js/*.js`. Both carry the same version tag (e.g. `20261207c`) so phones don't mix old and new files.

## How posting works

- Anyone signed in taps **+ Submit** → meet, crew or shop → picks the spot (tap the map, search a place, paste coordinates / a Google Maps link, or "I'm here").
- New posts wait in **Pending** until the admin approves — except:
  - trusted accounts (tick `is_trusted` in Supabase → Table Editor → profiles), and
  - automatic trust: 3+ approved posts and no strikes → posts go live right away.
- New crews must include at least one crew page link (FB / IG / TikTok).
- Posters can **Edit / Delete** their own posts (account menu → My posts). Edits to live posts get an **Edited** tag in the admin panel showing exactly what changed (from → to); tap **Looks OK** to clear.
- Limits: 2 posts/day for accounts under 7 days old, 5/day after that (trusted: no limit).

## Admin panel (account menu → Admin panel)

- Tabs **Pending / Reported / Live / Archived**, filtered by Meets / Crews / Shops / Edited.
- **Join requests**, **Feedback**, **Payments** (Crew Plus + profile look orders — match the GCash code, tap Confirm paid), **Media** (approve photographers / videographers), **📊 Stats**.
- Approve, Archive (hide but keep), Restore, Delete, Edit, Repost… (archived meets).
- **Reported:** 3 reports from different accounts (or 1 from you) hide a post. Keep it puts it back and clears the reports; Take down / Delete removes it.
- **Strikes:** archiving/deleting someone's pending or reported post gives them a strike, which turns off automatic trust. Reset in Supabase → profiles → strikes.
- **Ban:** Supabase → Table Editor → profiles → tick `is_banned`.
- **Make someone admin:** tick `is_admin` (they must sign in once first).
- Edits you make directly in the Supabase Table Editor skip all the posting rules.
- **Goal bar** (support goal) is built but switched off until January.

### 📊 Stats (update-50)

Visits (each phone/computer counted once a day, signed in or not — anonymous, only daily totals are stored), active users (signed-in accounts that opened the app that day, plus 7- and 30-day totals), and per-day sign-ups, crew joins, rides, pull-ups and follows. Counting started the night of 6 Dec 2026. Storage stays flat at any user count (one row per day).

## Crews

- Anyone signed in can **Request to join** from a crew's popup. Requests go to the crew's owner/admins — or to you (Admin panel → Join requests) while a crew has no leader. **Accept as owner** hands it over.
- Owners/crew admins: **Manage crew** (popup or account menu → My crews) — accept/decline, make admin, remove, edit crew details, approve/edit/archive the crew's meets, **+ Crew meet**, **+ Add turf location**.
- **Crew members only** meets are visible only to that crew's members; crew admins' meets go live at once.
- Crews are **car clubs, motor clubs, or both**; the Crews tab filters show totals per type (mixed clubs count in both).
- Fix anything by hand in Supabase → Table Editor → `crew_members` (role owner/admin/member, status active/pending).
- Overlapping pins (crews sharing a spot, or a shop on a crew's spot) open one list popup — tap a row to see that crew/shop, "‹ Back" returns to the list. A shop sitting on a crew pin shows as a small badge on its corner.

### Turf size (update-20 / 23)

Turf radius is set by the crew's active member count, not by the owner — the database recalculates it whenever someone joins, leaves or is removed: **1–8 members → 0.5 km · 9–12 → 1 km · 13–16 → 1.5 km · 17–24 → 2 km · 25–32 → 3 km · 33–40 → 4 km · 41–50 → 5 km · 51+ → 7 km (max)** (update-57). An admin can give a crew a fixed size with `crews.turf_fixed_km` (Drop Culture: 1 km, Crew Plus showcase). Tiers live in `turf_km()` (database) and `TURF_TIERS` (script.js) — change both together.

**One crew per name** (update-24): two live/pending crews can't share a name (case, spaces and punctuation ignored).

## Profiles, garage, following, feed

- Tap any name for a profile; account menu → **My profile** to edit name / bio / socials. Emails are never public; trusted/banned/strikes are private.
- Opening a profile from a crew's members, another profile, Admin or a meet popup shows **"‹ Back to …"**.
- **My Garage:** up to 10 rides (cars or motors), one photo each (shrunk on the phone + a small thumbnail copy, stored in the Supabase `cars` bucket). Photos are optional; owners see "📷 Add a photo" on rides without one.
- **Pulling up:** one tap on a meet (optionally which ride); counts show on popups and the meet list.
- **Following** (update-45): follow anyone; remove a follower or block. Pings for new followers and when someone you follow posts or pulls up to a crew meet (can be turned off in alerts).
- **Feed tab** (update-49, round button in the middle of the tab bar): rides, meets, pull-ups and crew joins from people you follow, plus new crews on the map (newest 10), "People you may know" suggestions (crewmates, same-meet people), and a red dot when something is new.
- **Badges** are automatic: Founding member (joined before 1 Mar 2027), Crew owner/admin, Verified crew, Meet host/Organizer, First meet/Regular/Veteran, Garage/Collector, ★ Supporter, Media, Street Archive admin.
- **Verify a crew:** Supabase → Table Editor → crews → tick `verified` (blue ✔).
- **Crew pages:** tap "👥 N members ›" in a crew popup — members, crew garage, upcoming meets.

## Media

Photographers / videographers apply from Edit profile; admin approves in Admin → Media. Approved media get the 📷 badge, a spot in the **Media** tab, and can add album links (FB / IG / Drive) to meets they pulled up to. No album uploads (storage limits).

## Paid cosmetics (manual GCash payments)

- **Crew Plus** (update-40+): 10 looks (Neon, Carbon, Checker, Two-tone, Burnout + update-59: Smoke Show, Tachometer, Racing Stripes, Underglow, Chameleon) for a crew's pin, turf and name. ₱149 / 30 days (all looks), ₱249 own one look forever, ₱499 own all looks forever (never more than ₱499 total). Crews with several turfs can give each turf its own look (update-44).
- **Profile looks** (update-46/47): the same 10 looks for a person — avatar ring, name style (own font, or keep the default) and ★ Supporter badge. ₱249 one look, ₱499 all looks, forever. ₱49 add-on lets crew owners/admins wear their crew's owned looks.
- Buyer gets a GCash QR + order code; you get a push "New … order 💳"; confirm in Admin → Payments and it turns on by itself. Automate with PayMongo / Xendit only if volume grows.
- Turf size is never for sale — it's earned by members.

## Feedback

💬 Feedback in the account menu (and the panel footer on desktop) — works signed in or not. Read it in Admin panel → Feedback. Limits: 5 a day per signed-in user, 20 an hour for all signed-out visitors together.

## Notifications

- 📍 **Meet alerts** (account menu) — pick your area + distance; a phone notification when a new meet goes live near you.
- 🔔 **Remind me / I'm pulling up** — phone notification about an hour before, even with the app closed (signed-in + notifications on). pg_cron job `sa-meet-reminders` pokes `notify` every 10 minutes.
- 👤 **Followers** — new follower, and crew meets posted / pulled up to by people you follow.
- 💳 / 📷 **Admin pings** — new payment orders and media applications.
- 📅 **Calendar** — Android: Google Calendar; iPhone: Apple Calendar (served by the Supabase `ics` function).

## Free-plan limits (Supabase)

No card on file → you can't be billed. Free: 500 MB database, 1 GB file storage, 5 GB egress/month, 50,000 monthly sign-ins, unlimited API requests. Paused after 7 days with no activity (the keep-alive job prevents that). Check Supabase → Usage occasionally; a scheduled usage check reports on the 15th. Thumbnails keep image egress low.

## Roadmap / ideas queue

- **Google Play** (Trusted Web Activity) — on hold: needs a closed test with 12+ testers for 14 days, and Play Billing would take a cut of paid looks. If revisited, the Play app must hide prices and "on the website" lines (anti-steering). `/.well-known/assetlinks.json` is already in place.
- **App Store** only if it grows enough to justify US$99/year.
- **Convoy / cruise routes** — phase 1 done (Directions button, optional host route with up to 7 stops). Phase 2 (in-app turn-by-turn) only if people ask.
- **Later money ideas:** Media Pro, Featured shops, Promoted events (one-time).
- **Facebook login** — built but hidden (Meta verification blocked).
- **Trademark** (IPOPHL eTMfile, ~₱3,570 per class) — deferred.
- **Code:** stays plain JavaScript for now; if `script.js` (~5,000 lines) gets hard to change safely, split it into feature files first before considering a framework.
- Crew GC link instead of an in-app crew chat; "Rate us on Google Play" once the Play app exists; group the Media tab by province when it grows.
- Once there's real income, look into BIR registration.

## Domain

Live at **https://streetarchivemap.com** (Porkbun, auto-renew on; DNS = 4 GitHub A records + www CNAME). Repo keeps a `CNAME` file (GitHub made it — don't delete), `.nojekyll`, and `.well-known/assetlinks.json`. If the domain ever lapses: streetarchivemap → Settings → Pages → Remove custom domain — the site then serves at glimpseofchowder.github.io/streetarchivemap/ within minutes.

**Repos:** the site lives in **GlimpseOfChowder/streetarchivemap** (renamed from street-archive in Dec 2026). Upload site changes there. The old address glimpseofchowder.github.io/street-archive/ is a tiny separate repo, **GlimpseOfChowder/street-archive**, holding only the files in `old-address-redirect/` (index.html, 404.html, sw.js) that forward to streetarchivemap.com. Leave that repo alone.

## Running it locally

`python -m http.server 8080` in this folder → http://localhost:8080 (Google sign-in needs localhost or the live site, not a double-clicked file).

## Credits / limits

Map tiles © OpenFreeMap, map data © OpenStreetMap contributors / OpenMapTiles. Place suggestions as you type come from Photon by komoot (free, fair use); OpenStreetMap Nominatim is the fallback when you press Enter (max 1 request/second). Get each crew's OK before listing their logo. Describe events as meets/shows/cruises — nothing that promotes street racing.
