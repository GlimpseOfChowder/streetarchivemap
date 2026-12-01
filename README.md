# Street Archive

A game-style turf map for car crews in the Philippines: club territories, meets, cruises,
shows, and car places (mechanic shops, car washes, detailing, tint, tires, parts).
Social pages use the name **Street Archive: Car Scene Map** (@streetarchivemap).

Runs on free tiers: **GitHub Pages** (website), **Supabase** (database + accounts),
**Google sign-in**, and CARTO / Esri / OpenStreetMap (maps).
Browsing is open to everyone; posting needs a Google account.

## Files

| File / folder | What it's for |
|---|---|
| `index.html`, `script.js`, `styles.css` | The app. |
| `js/config.js` | Supabase link + public key, Google client ID, map key, reminder lead time. |
| `js/backend.js` | Talks to Supabase (loading the map, posting, editing, admin, reports). |
| `data/crews.js`, `data/events.js` | Optional hard-coded entries (empty — everything lives in Supabase now). |
| `privacy.html` | Privacy policy (linked from the footer and the Google sign-in screen). |
| `club_logos/` | Crew logos (type just the file name in the crew form). |
| `supabase/` | Database setup: `schema.sql` + `update-1…7` (all applied), the `ics` calendar function, and `keep-alive.yml`. |
| `.github/workflows/keep-alive.yml` | (on GitHub only) pings Supabase daily so the free project never pauses; emails you if it's down. |
| `beta/` | (local only — not uploaded) Claude's test copy of the site, used to try changes before they go live. |
| `google-apps-script/` | The old Google Sheet backend (retired; kept for reference). |
| `_backup_v1/` | Older versions of every file (`*.v8-sheet.*` = last Google Sheet version). |

**Never upload** `dbpwd.txt` or any Supabase *secret* / *service_role* key. The publishable key in
`js/config.js` is meant to be public.

**When updating:** upload `index.html` together with any changed `script.js` / `styles.css` / `js/*.js`
(index.html carries a `?v=` version tag so phones don't mix old and new files).

## How posting works

- Anyone signed in taps **+ Submit** → meet, crew or shop → picks the spot (tap the map, search a
  place, paste coordinates / a Google Maps link, or "I'm here").
- New posts wait in **Pending** until the admin approves — except:
  - **trusted** accounts (tick `is_trusted` in Supabase → Table Editor → profiles), and
  - **automatic trust**: 3+ approved posts and no strikes → posts go live right away.
- Posters can **Edit / Delete** their own posts (account menu → My posts). Edits keep the status;
  edits to live posts get an **Edited** tag in the admin panel (tap **Looks OK** to clear).
- Limits: **2 posts/day for accounts under 7 days old**, 5/day after that (trusted: no limit).

## Admin panel (account menu → Admin panel)

Tabs **Pending / Reported / Live / Archived**, filtered by **Meets / Crews / Shops / Edited**.
- **Approve**, **Archive** (hide but keep), **Restore**, **Delete**, **Edit**, **Repost…** (archived meets).
- **Reported:** 3 reports from different accounts (or 1 from you) hide a post. **Keep it** puts it back
  and clears the reports; **Take down** / **Delete** removes it.
- **Strikes:** archiving/deleting someone's *pending* or *reported* post gives them a strike, which turns
  off automatic trust. Reset in Supabase → profiles → `strikes`.
- **Ban:** Supabase → Table Editor → profiles → tick `is_banned`.
- **Make someone admin:** tick `is_admin` (they must sign in once first).
- Edits you make directly in the Supabase Table Editor skip all the posting rules.

## Crews

- Anyone signed in can **Request to join** from a crew's popup. Requests go to the crew's owner/admins —
  or to you (Admin panel → **Join requests**) while a crew has no leader. **Accept as owner** hands it over.
- Owners/crew admins: **Manage crew** (popup or account menu → My crews) — accept/decline, make admin,
  remove, edit crew details, approve/edit/archive the crew's meets, **+ Crew meet**.
- **Crew members only** meets are visible only to that crew's members; crew admins' meets go live at once.
- Fix anything by hand in Supabase → Table Editor → `crew_members` (role owner/admin/member, status active/pending).
- Lists refresh when you come back to the tab and every 90 s; a red ring on the account button = something waiting.

## Profiles, garage, "Pulling up", badges

- Tap any name (meet "Posted by", who's going, crew members) for a profile; account menu → **My profile** to edit
  name / bio / link (`@handle` = Instagram). Emails are never public; trusted/banned/strikes are private (update-6).
- **My Garage:** up to 10 cars, one photo each (shrunk on the phone, stored in the Supabase `cars` bucket).
- **Pulling up:** one tap on a meet (optionally which car); counts show on popups and the meet list.
- **Badges** are automatic: Founding member (joined before 1 Mar 2027), Crew owner/admin, Verified crew,
  Meet host/Organizer, First meet/Regular/Veteran, Garage/Collector, Street Archive admin.
- **Verify a crew:** Supabase → Table Editor → `crews` → tick `verified` (blue ✔ on the map and profiles).
- Crew pages: tap "👥 N members ›" in a crew popup — members, crew garage, upcoming meets.

## Feedback

- **💬 Feedback** in the account menu (and the panel footer on desktop) — works signed in or not.
  Sends type (bug / idea / other), message, optional contact, plus the screen and device type.
- Read it in **Admin panel → Feedback** (Mark done / Reopen / Delete); new ones add to the "Admin panel · N" count.
- Limits: 5 a day per signed-in user, 20 an hour for all signed-out visitors together. Stored in the `feedback` table (admin-only).

## Free-plan limits (Supabase)

No card on file → you can't be billed. Free: 500 MB database, 5 GB egress/month, 50,000 monthly
sign-ins, unlimited API requests. Paused after 7 days with no activity (the keep-alive job prevents
that). Check **Supabase → Usage** occasionally; a scheduled usage check also reports on the 1st and 15th.

## Notifications today

- **📍 Meet alerts** (account menu) — pick your area + distance; a phone notification when a new meet
  goes live near you (update-18, `notify` function, `meet_alerts` table).
- **🔔 Remind me / I'm pulling up** — phone notification about an hour before, even with the app closed
  (signed-in + notifications on). pg_cron job `sa-meet-reminders` pokes `notify` every 10 minutes.
  Signed-out visitors still get the in-page reminder while the site is open.
- **📅 Calendar** — Android: Google Calendar; iPhone: opens Apple Calendar (served by the Supabase
  `ics` function). Works even when the site is closed.
- **NEW badge** and a **24h heads-up** for upcoming meets.

## Turf size (update-20)

Turf radius is set by the crew's **active member count**, not by the owner — the database recalculates it
whenever someone joins, leaves or is removed (main turf and extra turf locations alike):
1–4 members → 1 km · 5–9 → 1.5 km · 10–19 → 2 km · 20–29 → 3 km · 30–39 → 4 km · 40–49 → 5 km · 50+ → 7 km (max) (update-23; was 2–12 km, before that 3–20 km).

One crew per name (update-24): two live/pending crews can't share a name (case, spaces and punctuation ignored). The post form warns as you type and points people to the existing crew — owners add extra spots with “+ Add turf location”, others ask to join.
Tiers live in `turf_km()` (database) and `TURF_TIERS` (script.js) — change both together.

## Roadmap

1. ~~Database + accounts (Supabase)~~ · ~~shops & car washes~~ · ~~edit/delete own posts~~ · ~~reports & auto-trust~~
2. ~~Crew roles~~ — join requests, owners/crew admins, crew-only meets (see "Crews" below).
3. **Installable web app (PWA) + real push notifications** — Android and iPhone (Add to Home Screen).
4. **Google Play** — wrap the PWA (Trusted Web Activity). US$25 once; new personal accounts need a
   closed test with 12+ testers for 14 days. Needs `/.well-known/assetlinks.json` at the domain root
   (a `username.github.io` repo or a custom domain).
5. ~~Profiles / My Garage, RSVPs, badges, crew pages~~ — then the money-making ideas.
6. App Store only if it grows enough to justify US$99/year (Apple often rejects website-in-a-frame apps).

### Next features (ideas queue)

- **Convoy / cruise routes — phase 1 DONE (update 22):** every meet, show, cruise and shop has one
  "Directions" button (Google Maps or Waze, from your current location). Any meet type can have an
  optional route: the host taps a meet-up point + up to 7 stops in the post form ("🏁 Add a route"); it always
  ends at the venue pin. The meet popup shows "🏁 Ride the route" (Google Maps: your location → meet-up →
  stops → venue; Waze can't do stops) and "🗺 Show route" (dashed line in the host crew's colour).
  - **Phase 2, only if people ask for it:** a "Follow route" mode inside the app — GPS dot along the
    route, "in 300 m turn left" + spoken prompts (phone's built-in voice), screen kept awake (Wake Lock),
    re-route when off course (OpenRouteService free key, ~2,000 routes/day). Limits: no live traffic,
    guidance pauses when the screen locks or you switch apps, heavier on battery. Google's routing
    can't be used for this (their terms), so it must be a free routing service.
- **Media (photographers / videographers)** — planned order, after the Play Store closed test starts:
  1. *Free media features:* "📸 I'm media" choice at sign-up + in Edit profile (Media badge, up to 3 social
     links); crews can tag a member as crew media; "📸 Media pulling up" section on meets; after a meet ends,
     media add a link to their album (FB / IG / Google Drive) on the past meet. **No photo uploads of albums**
     — 100–300 photos per media per meet would blow the free 1 GB storage + 5 GB/month egress.
  2. *Media tab* (next to Places): media listed by area, socials, meets covered, small portfolio (~6 photos,
     compressed like garage photos), big "Book / Message" button that opens their Messenger / IG / WhatsApp.
     No built-in chat or booking system (spam, moderation, privacy).
- **Money (start manual, automate later):**
  - *Media Pro* (~₱99–149/mo): bigger portfolio (~24), top of Media tab in their area, ⭐ on meet pages,
    ✔ verified, stats (profile views, Book taps).
  - *Featured shop* (~₱199–399/mo): gallery, top of Shops list, highlighted pin, "Featured" tag.
  - *Promoted event* (one-time ~₱149–299): pinned in Meets + pushed to meet-alert users in range.
  - Crews stay free; never sell turf size (it's earned by members). Cosmetic extras at most.
  - Phase 1: pay by GCash / Ko-fi, admin switches Pro on in the Admin panel with an expiry date.
    Phase 2 (20+ paying): PayMongo (needs DTI/business) for auto-renewals.
  - Play Store: digital perks bought *in* the app generally need Google Play Billing (~15%) and no links to
    web payments — so purchases happen on the website only; the Play app hides the Upgrade button (same as
    the tip link) and just shows the perks. Re-check Google's Payments policy before launching.
  - Once there's real income, look into BIR registration.
- **Crew GC link** instead of an in-app crew chat: a members-only "Join our group chat" link on the crew page.
- Featured / sponsored shops (first money-making idea).
- "Rate us on Google Play" link inside the Play app once it's live.

## Domain

Live at https://streetarchivemap.com (Porkbun, auto-renew on; DNS = 4 GitHub A records + www CNAME). Repo keeps a `CNAME` file (GitHub made it — don't delete), `.nojekyll`, and `.well-known/assetlinks.json` (Play app link, 3 keys). Old glimpseofchowder.github.io/street-archive/ links forward to it.
**If the domain ever lapses:** streetarchivemap → Settings → Pages → Remove custom domain — the site then serves at glimpseofchowder.github.io/streetarchivemap/ within minutes. To bring back the old street-archive address instead, delete the small street-archive repo first, then rename streetarchivemap back to street-archive.

**Repos:** the site lives in `GlimpseOfChowder/streetarchivemap` (renamed from `street-archive` in Dec 2026). Upload site changes there.
The old address `glimpseofchowder.github.io/street-archive/` is now a tiny separate repo, `GlimpseOfChowder/street-archive`, holding only the files in `old-address-redirect/` (index.html, 404.html, sw.js). They clear the old app files from people's browsers and forward to streetarchivemap.com, keeping the rest of the link. Leave that repo alone.

## Running it locally

`python -m http.server 8080` in this folder → http://localhost:8080 (Google sign-in needs
localhost or the live site, not a double-clicked file).

## Credits / limits

Map data © OpenStreetMap contributors; dark tiles © CARTO; satellite © Esri. Place suggestions as you
type come from Photon by komoot (free, fair use — the app waits for a pause in typing and caches results);
OpenStreetMap Nominatim is the fallback when you press Enter (max 1 request/second, no search-as-you-type). Get each crew's OK before
listing their logo. Describe events as meets/shows/cruises — nothing that promotes street racing.
