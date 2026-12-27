# Street Archive: handoff notes for Claude

Read this first when picking up Street Archive in a new Claude account or chat.
Last updated: Dec 5, 2026 (per-turf Crew Plus looks, update-44, site 20261205a; TikTok 9:16 + 3:4 carousel in playstore/social; earlier Dec 4: thumbnail backfill + Supabase grace + map switched to OpenFreeMap; site version 20261205i — Crew Plus live + admin push on new orders; goal bar built but OFF until January; Facebook login built but HIDDEN; Meta verification blocked). README.md has the full feature/technical notes.

## What it is
A GTA/NFS-style map web app for PH car & motor crews: crew turfs, meets/events (with convoy routes),
shops/places, profiles with garages, "pulling up" RSVPs, phone notifications. PH-first, free to run.

- Live site: https://streetarchivemap.com (domain on Porkbun, auto-renew on, expires 2027-12-01)
- Site repo: GitHub GlimpseOfChowder/streetarchivemap (Pages from main / root). UPLOAD SITE CHANGES HERE.
- Old address glimpseofchowder.github.io/street-archive/ = tiny separate repo GlimpseOfChowder/street-archive
  holding only old-address-redirect/ files (forwards + clears old service workers). Leave it alone.
- Backend: Supabase project mdhhxcdmzduwcfgbamcr (free tier). SQL migrations in supabase/ (update-1 … update-33, all applied live; next new file = update-34).
  Free-plan usage page: https://supabase.com/dashboard/org/yxtwjsdlahahceyqeqti/usage
- Edge function: supabase/functions/notify/index.ts (web push; deployed with Verify JWT off; urgency "high").
- Keep-alive: GitHub Action .github/workflows/keep-alive.yml in the streetarchivemap repo (daily read so Supabase never pauses).
  Local copy: supabase/keep-alive.yml.
- Play app: com.streetarchivemap.app, v1.0.1 (code 2), internal testing, TWA pointing at streetarchivemap.com.
  Closed testing needs 12+ testers for 14 days (still recruiting). Files in playstore/.
- Socials: FB page "Street Archive: Car Scene Map", IG @streetarchivemap.

## Accounts (Marc's personal ones only, never the Token of Trust work account)
- GitHub: GlimpseOfChowder. Supabase/Google sign-in: personal Gmail.
- Site admin accounts: dafuq.ruz@gmail.com (main admin, used for approvals) and the personal
  "Marc Russell Guico" account (also admin, for the ⭐ Street Archive admin badge).
- Google OAuth client lives in Google Cloud project street-archive-515923 (owned by dafuq.ruz; streetarchivemap@gmail.com
  added as Owner Dec 2). The sign-in consent screen's support + developer contact email is streetarchivemap@gmail.com
  (was dafuq.ruz — people found that address through the Google sign-in popup).

## Ground rules (Marc's standing instructions)
- SOCIAL MEDIA POST IMAGES always go in playstore/social/ (e.g. crew-plus-post.png, media-post-1.png, media-post-2.png).
  UI mockups for planning stay in mockups/. (playstore/ is otherwise private — only add social posts there, never upload it.)
- Never open/use dbpwd.txt, the Supabase DB password, or service_role/secret keys.
- Keep signing.keystore, signing-key-info.txt, KEEP-PRIVATE-vapid-keys.txt and the porkbun backup codes private:
  never paste their contents or upload them.
- Only upload the site files to GitHub, never playstore/, supabase/, dbpwd.txt or private files.
- Marc types passwords himself. Deleting files needs his OK.
- The Ko-fi/tip link stays hidden inside the Play app.
- Don't try to identify anonymous feedback senders.
- Don't use Hotcakes as the featured/example crew in posts or graphics (they can appear on the map).
- Social posts: casual, human tone, PH audience; Taglish is fine.

## Photos & the free-plan limit (important)
- Every uploaded photo has a small copy next to it named "<name>-t.jpg" (cars/shops 640 px, logos/avatars 160 px).
  js/backend.js makes it on upload (uploadWithThumb); script.js shows it via thumb(url) and falls back to the full photo if missing.
- Always use thumb() for any new <img> of an uploaded photo. Full-size photos in lists blew the free 5 GB "cached egress"
  in 4 days (Dec 1: 6.09 GB, ~3.2 GB/day). After thumbnails (Dec 2) it should be ~0.5 GB/day.
- update-28 lets an admin ADD missing -t.jpg files. Backfill was done Dec 2 for all 264 photos (run from the live site
  signed in as admin, using window.SA_shrink + supabase-js with storageKey 'sa-auth').
- Find what's using egress: Logs Explorer (ClickHouse SQL), e.g.
  select log_attributes['request.path'] as p, count() as n, sum(toInt64OrZero(log_attributes['response.headers.content_length'])) as bytes
  from logs where source = 'edge_logs' and timestamp > now() - interval 1 day group by p order by bytes desc limit 20
- Dec 5 (v20261205b): thumbnails for NEW uploads had been failing silently since Dec 2 (uploadWithThumb used upsert:true, which
  needs a storage SELECT policy normal users don't have; admin uploads worked). Fixed by upsert:false. Re-run backfill-thumbs.ps1
  after uploading to add the missing ones (e.g. crew-mx92culj loaded full size 132x/day). Egress Dec 4-5: ~0.075 GB/day.
- Billing cycle resets on the 27th. Free plan never bills; going over may get the project restricted until reset.
- Dec 4: Logs showed old crew logos + old car photos still loading FULL size (they had no -t.jpg; the Dec 2 backfill
  missed them). Fixed with "backfill-thumbs.ps1" (project root; moved out of Claude outputs Dec 7) (Windows PowerShell, nothing to install; Marc runs it with the
  Supabase SECRET key in $env:SA_SERVICE_KEY; dry run by default, -Go uploads; only ADDS missing -t.jpg, never overwrites).
  Created 142 thumbnails (50 avatars/logos/shops, 92 cars). Safe to re-run any time. Claude's environments can't reach supabase.co.
- update-40-lighter-reminders.sql (run Dec 4): the 'sa-meet-reminders' pg_cron job (every 10 min) now only calls notify when a
  live meet starts within 65 min, or on the first run of each hour (safety net: notify also re-sends unsent join-request /
  waiting-post pushes on every call). ~144 -> ~30 calls/day. Watch Log Ingestion: 0.48 / 1 GB after 8 days on Dec 4
  (billing for it starts after a grace period in early 2027); the 1st/15th usage check now also lists the top log sources.
- Supabase grace (email Dec 4): this billing period's overage is forgiven once. From Jan 1, 2027 the Fair Use Policy applies:
  keep cached egress BELOW 5.5 GB per cycle (~0.18 GB/day) or the project may be restricted. Don't spike during the grace period.
- Dropped idea: moving crew logos into the repo (Marc prefers not to store images on GitHub).

## How we work
- Edit files in this folder. Every site change: bump the ?v= version in index.html AND VERSION in sw.js
  (format 2026MMDD + letter), then test locally before Marc uploads.
- Marc uploads changed files to the streetarchivemap repo via GitHub's web upload.
  Verify by comparing sha256 of local files with raw.githubusercontent.com/GlimpseOfChowder/streetarchivemap/main/<file>.
- Database changes: write a new supabase/update-NN-*.sql, test it, then run it in the Supabase SQL editor.
- Live stats: run read-only SQL in the Supabase SQL editor (auth.users, crews, crew_members, cars, meets, rsvps, push_subs…).
- Send a test push: select net.http_post(url := 'https://mdhhxcdmzduwcfgbamcr.supabase.co/functions/v1/notify',
  body := '{"type":"test"}'::jsonb, headers := '{"Content-Type":"application/json"}'::jsonb);  (goes to site admins)

## Recent changes (Nov 28 – Dec 2)
Custom domain + old-link redirect; convoy routes on meets; tighter turf sizes (1–7 km by members);
unique crew names; duplicate turf-spot guard; feedback survey; short-screen layout fix; per-ride crew garages;
push urgency high; "Crews rolling in" chips + crew names in the pulling-up list ("+N more" expands);
junk car nicknames hidden ("Nickname (optional)", blanks); photo thumbnails (update-28) to fix the egress overage;
personal account made site admin; crew garage shows 6 rides then "Show all" (saves egress); FB/IG in-app browser tip
("Open in browser" + Copy link); shared-turf popups collapsible ("3 crews in X") + map labels "A, B & N more";
new crews must include at least one crew page link (FB/IG/TikTok); admin panel shows crew page links, logo, "⚠ No crew
page link", and the submitter's name opens their profile (v20261202v).
Dec 2 (v20261202w): "Keep Street Archive alive" goal bar, switched OFF.
script.js GOAL_BAR_LIVE = false (preview on one device: open the site with #goaltest once, remembered in localStorage "sa-goaltest"; #goaltestoff turns it off; #fbtestoff likewise).
Supabase table goal_bar (one row) from supabase/update-30-goal-bar.sql (applied live Dec 2): everyone can read, only site admins
can change it, via Admin panel -> "☕ Goal bar" box (raised this month + monthly goal, default 1,500; the total does not reset by itself).
It costs one tiny read per visit (cached 10 min) and only when the bar is on; hidden in the Play app (same check as the tip link).
To launch in January: set GOAL_BAR_LIVE = true, bump version, upload. Facebook login code untouched (still FB_LOGIN_LIVE = false).

## Snapshot (Dec 1, ~4 days after the Nov 27 launch)
206 accounts · 34 live crews · 233 memberships (178 people) · 136 cars (106 people) · 4 meets (15 RSVPs)
· 14 places · notifications on for 41 people (44 devices, 25 iPhone) · 1 meet alert · 2 feedback.
Daily signups (PH time) Nov 28–Dec 1: 5, 48, 96, 57. No visitor analytics installed (GoatCounter was suggested).

## Snapshot (Dec 5 05:00 PH, end of week 1 after the Nov 27 launch)
282 accounts · 45 live crews (car 30, motor 9, mixed 6) · 308 memberships (242 people; 40 accounts in no crew) · 212 cars (156 people)
· 9 meets posted (7 live), 37 RSVPs from 30 people, 7 reminders · 16 places · 4 crews with extra turfs · notifications on for 66 people
(71 devices, 40 iPhone) · 8 approved media, 0 albums · Crew Plus: 0 paid, 3 cancelled orders · 3 feedback, 0 reports.
Daily signups (PH) Nov 28-Dec 4: 5, 48, 96, 71, 45, 13, 4 (launch wave fading). New crews/day: 6, 6, 14, 9, 8, 1, 1.
Biggest crews: Hotcakes 30, No Invite 28, OUTCAST 22, DUNK'N2300 21, Autoselect 20; median crew = 4 members.
Note: auth last_sign_in_at is NOT a visit metric (sessions persist), so real return visits are unknown without visitor analytics.

## Facebook login plan (code done + live in v20261202r; update-29 applied)
STATUS Dec 2: works for Marc (app admin) on desktop, mobile, FB in-app browser and the Play app; same-email accounts link.
The Meta app is still UNPUBLISHED: publishing needs App Review, which needs a VERIFIED business portfolio. Marc's personal
FB profile has had ad access restricted since 24 Mar 2021 (no review button), which blocks creating/verifying portfolios.
App Review form is otherwise filled in (Lifestyle category, Website platform, Supabase Inc as processor in Singapore + US,
email/public_profile usage text). Meta support (Dec 2) confirmed the restriction is FINAL (past the 180-day review window) and suggested the only path:
a trusted person with a clean FB account verifies a portfolio for the app. Steps: (1) they create their own business
portfolio "Street Archive" and verify it as a person with their own ID; (2) Marc adds them in the Meta app under
App roles -> Roles -> Add people -> Administrator (app roles are separate from business portfolios); (3) they connect the app
to their verified portfolio in the App Review form and submit; (4) after approval set FB_LOGIN_LIVE = true. Marc stays an app
admin. Not urgent. Do NOT create new FB accounts to get around it.
Instead (v20261202t): inside the FB/Instagram in-app browser, the sign-in area shows a tip "Tap ⋯ → Open in browser"
plus a "Copy link" button, so those visitors can use Google sign-in in Chrome/Safari.
Until it's published the buttons are hidden: script.js FB_LOGIN_LIVE = false. Testers can show them by opening
https://streetarchivemap.com/#fbtest once (remembered in localStorage "sa-fbtest"). After Meta publishes:
set FB_LOGIN_LIVE = true, change the gate text back to "Sign in with Google or Facebook to post.", put Facebook back
into privacy.html (sign-in section, third-party list, "remove access" link — removed Dec 2 while hidden), bump version, upload.
Goal: add "Continue with Facebook" next to Google. Most visitors arrive from FB posts inside Facebook's in-app browser,
where Google sign-in is often blocked; FB login there is one tap.

How sign-in works today (read before changing anything):
- js/backend.js creates supabase-js with { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: "sa-auth" }.
- Google uses the Google Identity Services button + sb.auth.signInWithIdToken({ provider: "google", token, nonce }) (backend.js ~line 719).
  No redirect is involved, so the site has never handled a return from an OAuth redirect.
- script.js builds its "auth" object (name, picture…) after sign-in. Check where it reads name/photo and make it work for FB users too.
- Profile photos: the profiles trigger (update-10 before_update_profile) only accepts Google photo URLs (lh*.googleusercontent.com)
  or the user's own uploads. Facebook photo URLs (fbcdn / platform-lookaside) EXPIRE, so don't store them as avatar_url:
  either leave the avatar empty (initials) or copy the FB photo into the user's own avatars folder via uploadWithThumb.
  Also check the new-user trigger that creates the profile row (what it reads from raw_user_meta_data).

Steps:
1. Meta (Marc does the clicking; he pastes secrets himself, never paste them into chat):
   developers.facebook.com → Create app → "Authenticate and request data from users with Facebook Login" → Consumer.
   App settings → Basic: privacy policy URL https://streetarchivemap.com/privacy.html, a data-deletion instructions URL
   (add a short section to privacy.html: how to delete your account/data), app icon (playstore/play-icon-512.png), category.
   Facebook Login → Settings: Valid OAuth Redirect URI = https://mdhhxcdmzduwcfgbamcr.supabase.co/auth/v1/callback
   Permissions: public_profile + email only (no app review needed for these as of 2026 — confirm on screen).
   Switch the app to Live.
2. Supabase → Authentication → Sign In / Providers → Facebook: enable, paste App ID + App Secret.
   Authentication → URL Configuration: Site URL https://streetarchivemap.com, add redirect URLs
   https://streetarchivemap.com/** and https://www.streetarchivemap.com/** .
3. Site code:
   - backend.js: signInFacebook() = sb.auth.signInWithOAuth({ provider: "facebook", options: { redirectTo: location.origin + "/", scopes: "email" } }).
   - Handle the return: either set detectSessionInUrl: true, or on load check for ?code= / #access_token and call
     sb.auth.exchangeCodeForSession / getSession, then clean the URL (history.replaceState) and run the normal "signed in" path
     (loadRole, loadMyCrews, checkPush, etc. — same as after Google).
   - index.html: a "Continue with Facebook" button in the account menu under the Google button (FB blue, simple "f" icon, no FB logo image).
   - Bump ?v= in index.html and VERSION in sw.js. Make sure sw.js doesn't intercept/cache the redirect back (navigations go network-first; check the ?code= URL loads fresh).
4. Gotchas to handle / tell Marc about:
   - Phone-only Facebook accounts have no email → Supabase refuses the sign-in ("Error getting user email from external provider").
     Show a friendly message: "Your Facebook has no email — use Google instead, or add an email to Facebook."
   - Same email on Google and FB: Supabase links them into one account automatically if the email is verified; test it.
     Different emails = two separate accounts (crews, garage, admin rights don't carry over).
   - Admin rights are per account: an admin signing in with FB gets a new non-admin account unless linked.
5. Test before Marc uploads: desktop Chrome, Android Chrome, Facebook in-app browser (open the link from Messenger/FB),
   the Play app (TWA), an iPhone if possible; sign out/in; new user gets a profile row; existing Google user with same email links.

## Crew Plus (live Dec 3, v20261203a, update-31)
Paid cosmetic looks for crews, ₱149 / 30 days, paid by GCash (same QR as "Support the developer": img/gcash-qr.png).
5 styles, all using the crew's own colour: neon (pulsing glow), carbon (carbon turf + chrome ring), checker (checkered turf
+ spinning dashed ring), twotone (crew colour + a 2nd colour they pick), burnout (tire-track edge, fire label). Plus never
changes turf size or ranking. Shared turf spots keep the normal mixed stripes; the Plus crew still gets its pin ring.
Flow: crew owner/admin -> crew panel "★ Crew Plus" box (collapsible; opens by itself while an order is waiting) -> pick style + GCash name -> order code (SA-XXXXX) + QR + steps.
Marc matches the GCash message code in Admin -> Payments -> "Confirm paid" (tap twice) => +30 days (stacks). Expires on its own.
Tables: crew_plus (public read), plus_orders (owner/crew admins/site admins read). Writes only via security-definer RPCs:
create_plus_order (price/days fixed server-side), decide_plus_order (site admin), set_crew_plus_style (crew admin, while active).
Play app: styles show, but no buy button/QR (Google billing rules) — says "Get Crew Plus on the website".
Plus turfs draw ON TOP of other turfs with a dark cut-out disc under them (raisePlusTurfs), so they dominate overlaps; between two Plus turfs the smaller one goes on top.
OWNED LOOKS (update-42, run Dec 4, v20261204l; replaces update-41's ₱399 lifetime which was never sold): plus_orders.plan =
monthly ₱149 (ALL 5 looks for 30 days, crew_plus.monthly_until) / look ₱249 (own ONE look forever) / bundle ₱499 (own all 5 forever).
Owned looks live in crew_plus_looks (public read); owning any look sets crew_plus.plus_until = 2999-12-31. set_crew_plus_style only
allows owned looks unless a monthly is running; when a monthly ends the site shows an owned look (client-side fallback in script.js).
Prices fixed in create_plus_order(…, p_plan); old 4-arg create_plus_order = monthly wrapper. Drop Culture (Marc's crew) owns all 5 looks forever (set by hand Dec 4, free).
FAIR UPGRADE (update-43, run Dec 4): never more than ₱499 total — once a crew owns a look, single looks are refused and the
bundle costs ₱499 minus confirmed look/bundle payments (₱250 after one ₱249 look). Carbon ring now has a glint animation;
crew popup/panel show "✦ <Look> turf" (v20261204m/n).
LOOK PREVIEW (v20261204o): tapping a look in the Crew Plus box previews it on that crew's own pin + turf (this device only,
nothing saved): previewPlus()/stopPlusPreview() in script.js swap the marker DOM + turf style and restore the originals;
a chip with all 5 looks (switch the preview right on the map), "Get it" (reopens the Crew Plus box with that look picked) and ✕ stays until stopped; "See it on the map" closes the panel and flies to the turf.
Drop Culture: owns all 5 looks (switch any time from its Crew Plus box); currently neon.
Buying needs a GCash name + a second tap; the buyer/crew admins can cancel a waiting order (update-33 cancel_plus_order).
Push: update-32 makes create_plus_order ping the notify edge function (type plus_order); notify pushes
"New Crew Plus order" (code, crew, ₱, GCash name) to site admins; tapping opens #admin=payments. Tested Dec 2 (sent 1).
Mockup: mockups/crew-plus-cosmetics.png. Later ideas: user cosmetics (avatar frames, banners), auto-confirm via PayMongo/Xendit webhook.
LOOKS PER TURF (update-44, run Dec 5): crew_turfs.plus_style (NULL = same as main). Main turf = crew_plus.style. Set only via
set_turf_plus_style(turf, style) (crew admin/site admin; style must be owned or a monthly running); trigger crew_turfs_lock_look stops
normal turf edits changing it. Site: lookOf(t,c) falls back to the main look if the turf's look isn't unlocked; shared spots keep mixed
stripes. UI = 'Looks per turf' dropdowns in the Crew Plus box (shows when the crew has extra turfs and 2+ unlocked looks); picking previews
that one turf; 'Save turf looks' saves + reloads. When applied, only Drop Culture had Plus (0 extra turfs) — test once it adds one.

## Scheduled tasks (recreated Dec 4 in the NEW Claude account)
- "Street Archive usage check (Supabase + CARTO)": 1st and 15th, 11:41 PM Manila, runs on Marc's PC via Chrome. Read-only:
  Supabase usage + Logs Explorer top paths + CARTO dashboard requests; projects month-end vs 5.5 GB / 5M / 1M.
  (Old account's version also checked the moderation queue + keep-alive runs; not included yet.)
- One-off follow-up Sat Dec 5, 8:07 PM Manila: confirm the Dec 4 thumbnail backfill cut egress.
- The old "1-week stats run" (Fri Dec 4, 8 PM) was NOT recreated.

## Open / next
- MAP TILES (Dec 4, v20261204b): Night map SWITCHED from CARTO to OpenFreeMap (openfreemap.org: free incl. commercial,
  no key/account/limits, no SLA). Why: CARTO account was registered non-commercial (5M/month); Crew Plus + planned premium
  features make the site commercial, where CARTO is free only to 1M/month (we were at ~2M/month) then $500/mo.
  How: script.js nightLayer() loads MapLibre 4.7.1 + maplibre-gl-leaflet 0.0.22 from unpkg, fetches the OFM "dark" style
  and recolours it with NIGHT_TUNE/tuneNight() to match the old CARTO look; falls back to Esri dark grey if anything fails
  (offline, no WebGL, OFM down). privacy.html map-tiles line updated. CARTO account + key DELETED Dec 4 (key revoked);
  js/config.js still has the dead cartoKey line — harmless, remove it next time config.js is touched. If OFM ever adds limits/keys,
  switch provider again (the tune is just colours on an OpenMapTiles-schema style).
- Fri Dec 4: re-run the stats one week after launch, compare with the snapshot above, then post the milestone
  (draft angle: thanks + numbers, push crews to post meets).
- MEDIA — LIVE for everyone since Dec 4 (v20261204f, MEDIA_LIVE = true; built in v20261204c; #mediatest no longer needed,
  localStorage "sa-mediatest"). SQL = supabase/update-34-media.sql (tested on a local Postgres copy: idempotent, rules OK).
  Order: run update-34 FIRST, then upload, then preview, then set MEDIA_LIVE = true + bump version.
  What it does: profile switch "📷 I'm a media person" + area (60 chars) + kinds (photo/video/drone/reels, multi) — socials reuse
  the 3 profile links; 📷 Media badge + line on profile; Media tab (4th tab, loads once when opened, filter chips + search);
  📷 Media tag in the Pulling-up list + "📷 N media coming/came" line above crews rolling in; album LINKS on meets once started
  (table meet_albums: poster OR media who RSVP'd; 1 per person per meet (upsert = change link); max 20; hosts FB/IG/Drive/
  Google Photos/YouTube/TikTok only; owner/poster/admin can remove). Profile shows their last 10 albums.
  backend.js only queries the new columns when window.SA_MEDIA is true, so the site works before update-34 is run.
  + update-35-media-name.sql (run Dec 4): optional "Media page name" (max 40, no links/<>) e.g. Arjie Dayao = "Cheeky Minute";
  shown as the 📷 badge, bold name in the Media tab, the Pulling-up tag and "<page>'s album" buttons. 
  + update-36-media-approval.sql (run Dec 4): media are APPROVED by an admin. Members tick "Apply as media" (media_request,
  stamped media_requested_at); Admin -> Media tab (chip hidden unless MEDIA_ON) lists applications (Approve / Decline) and featured
  media (Remove) via admin_media_decide(); approved media can "Stop being listed" (media_leave()). is_media is no longer
  member-editable. Admin badge count includes waiting applications. updates 34, 35 and 36 are all APPLIED live.
  + update-37-media-meets.sql (run Dec 4): media_meets(uid) = "Meets covered" portfolio on approved media profiles — last 20
  past PUBLIC meets they pulled up to or added an album to (archived meets included, only title/date/album returned), with
  "📷 Album · Facebook" buttons or "Attended". Replaces the plain profile Albums list. Albums on archived meets stay reachable here.
  Media tab hides its Photo/Video/Drone/Reels chips + search until MEDIA_TOOLS_AT (10) media are listed. Area uses the ph-areas picker.
  + update-38-media-ping.sql (run Dec 4) + notify function redeployed (Dec 4, Verify JWT still OFF): new media application ->
  push "New media application 📷" to site admins (opens #admin=media); approval -> push "You're featured media! 📷" to the
  person (opens #profile). ping_notify(jsonb) helper = net.http_post to notify (never blocks a save). Deep links #admin=media
  and #profile added in script.js (v20261204g).
  + update-39-edit-ping.sql (run Dec 4) + notify redeployed again: the FIRST unreviewed owner edit of a LIVE meet/crew/shop pushes
  "✏️ Meet edited: …" to site admins (opens #admin=edited = Live → Edited); no repeat until "Looks OK"; admin edits never ping.
  Admin badge count now includes unreviewed edits (backend adminCounts .edited). v20261204i.
  + "💬 Book" button (v20261204j) on Media tab rows + media profiles: bookLink() turns their own FB link into m.me/<page|id>
  (Messenger), else IG into ig.me/m/<user>; FB share/group links can't -> no button. No DB change.
  privacy.html (Dec 4) now covers profiles/garage/Pulling-up being public, media applications + album links, Crew Plus
  order data (GCash name), push subscriptions, and deletion of media details/albums (Crew Plus order records may be kept).
  Also Dec 4: tab bar fix — the "new" meets bubble is a small corner number; 4 tabs get a smaller font (.tabs.four).
  Still to do after it's live: archive the car-club entry a media person posted (Cheeky Minute crew turf — Arjie's media page) (Admin) and tell them about the tag.
- Media plan (agreed Dec 2: CHEAP PARTS ONLY — no photo/video hosting on Supabase):
  "📷 Media" profile tag + area + links (IG/FB/TikTok/YouTube/portfolio); a Media tab next to Meets/Crews/Places
  (list uses 160 px avatar thumbs); "media pulling up" tag in the Pulling-up list + crew chips line ("📷 2 media coming");
  albums after a meet = LINK buttons to their FB/IG/Drive album (photos load from those platforms, free for us).
  Then archive the car-club entry a media person posted. No map pins for media.
  Hosting galleries in the app only if funded: Marc will ask the community for support in the launch post;
  options then are Cloudflare R2 (free downloads, needs a card) or Supabase Pro (~$25/mo, 250 GB egress),
  possibly paid for by Media Pro / Featured perks.
- Facebook login (see plan above) — can be done in another account/model by following the plan.
- Check real daily egress after the thumbnail fix (Logs Explorer query above); if still > ~0.18 GB/day after the Dec 4 backfill, shrink car thumbs to 480 px (logos stay on Supabase).
- Money plan (revised Dec 2, start ~January 2027): Marc's read — PH shop owners will mostly ignore paid "featured" listings
  until there's proof of customers. Priorities: (1) keep costs near zero (stay on the free plan with the egress fixes);
  (2) Street Archive stickers / windshield banners sold at meets or via GCash (cheap, the scene loves them, free advertising);
  (3) tips with a public monthly goal bar (~₱1,500) + supporter shoutouts. Agreed design (mockups Dec 2): wording
  "☕ Keep Street Archive alive · ₱620 / ₱1,500 this month" + yellow progress bar + yellow Support button. Desktop: small card
  at the bottom of the side panel under "Support the developer". Mobile (chosen version): slim card just above the map legend (bottom-left),
  NO separate button — the whole card is tappable: yellow outline + soft glow, "›" after the title, yellow "Tap to support" text, and ✕; after ✕ or Support it shrinks to a small ☕ button for a week; also in the sheet footer.
  Hidden in the Play app (same as the tip link). Admin types the monthly total in the Admin panel (no payment integration). Mockups: mockups/goal-bar-mobile.png and
  mockups/goal-bar-desktop.png (desktop card has a yellow Support button); (4) quietly count shop listing views / Call taps
  so shops can later be shown proof ("120 views, 15 calls this month") before offering featured spots;
  (5) promoted meets / organizer tools (registration via GCash) once the app is big enough; media = community feature first.
  Payments on the WEBSITE only (not the Play app, to avoid Google's in-app billing rules).
  Once there's steady income: donate to OpenFreeMap (openfreemap.org, donation-funded) since the Night map runs on it.
- ORDER (agreed Dec 3): finish the cheap Media plan FIRST (weekend of Dec 5–6, other session, SQL = update-34), then the engagement plan below.
- Engagement + purchase plan (agreed Dec 3, AFTER media). Build order: (1) check-ins + weekly roundup, (2) Boosted meet.
  Context (Dec 3 stats, signed-in only, from auth.refresh_tokens by PH day): active 4 / 105 / 145 / 123 / 70 (Nov 28–Dec 2);
  returning users 0 / 2 / 28 / 45 / 45; 266 accounts. Main gap: few people tap "Pulling up" on meets.
  Engagement (reasons to come back):
  a. Meet check-ins: on meet day, people near the spot tap "I'm here"; meet shows "12 here now"; crews/profiles get
     "Showed up at N meets". Turns Pulling up into something real + shareable.
  b. Weekly meet roundup push (Thu/Fri): "This weekend: 4 meets near you" — reuse notify + meet alerts area.
  c. "🔥 Active this week" tag on crews whose members pulled up / checked in.
  d. Meet recap card after the meet: how many pulled up, which crews came, Share button that makes a ready-made image (FB/IG).
  e. Profile garage upgrades, text only (mods list, build progress, featured ride) — no new storage.
  Purchases tied to the above (website only, GCash flow like Crew Plus):
  - Boosted meet (organisers): glowing pin + pinned at top of Meets until meet day, labelled "Boosted" (~₱99–199/meet).
  - User Plus (individuals): avatar frame + glowing name in Pulling-up / check-in lists + styled garage card.
  - Recap card skins: plain recap free; Plus crews get premium designs in their colours.
  - Supporter badge (~₱49) for people who just want to back the site.
  Other cosmetic ideas noted Dec 3: name styles, profile banner, ride badges, crew banner, "arrival" shimmer on crew chips,
  featured crew of the week, highlighted shop pin. Anything that ranks higher must be labelled Featured/Boosted.
- Visitor analytics: none yet (privacy page says no analytics). If wanted: Umami Cloud free Hobby (100K events/mo, 6-month
  history, cookie-free, shows visit duration) + update privacy.html. GoatCounter is simpler but has no time-on-site.
- Later: closed-testing recruitment.

## Trademark (Dec 5)
Software/business ideas aren't patentable in PH (IPOPHL). Plan: register word mark "STREET ARCHIVE" with IPOPHL via eTMfile
(Class 42, maybe 9) when it earns or before the Play Store launch; ~PHP 3,570 for one class (small entity). Dec 5: Marc searched
WIPO Global Brand Database (PH) for "street archive", "streetarchive", "street archive map": no exact matches.

## Followers (phase 1, Dec 5, v20261205c, update-45 applied live + notify deployed)
Open follows (people only, no crews), lists public. Tables follows(follower, followee) + blocks(blocker, blocked; private).
Rules (before_follow trigger): follower = you, no self, no follow if either side blocked, max 200 follows/day.
Block removes follows both ways (after_block). Remove follower = delete where followee = me (RLS allows).
Pings (notify): "👤 New follower" (key fol:A:B, links #user=<id>); followers of whoever posts a CREW meet (meet_live)
and of whoever taps "I'm pulling up" on a CREW meet (rsvps trigger -> follow_rsvp) — key fmeet:<meet>:<user> = max one
follow-ping per meet per person, skipped if they already got "near:" for it or are going; crew-only meets -> crew members only.
profiles.follow_pings = off switch ("Pings from people I follow" in Meet alerts, saves right away).
UI: profile follow row (counts -> list under it; Remove on own followers; ⋯ -> Block/Unblock with tap-again confirm);
meet rsvp box "👥 N people you follow are pulling up" + "Following" tag, followed people first in See who.
Phase 2 (later): premium profile cosmetics (Crew Plus looks as avatar rings, banner, name style, ★ Supporter).

## Profile looks (phase 2, Dec 5, v20261205e, update-46 applied live + notify deployed)
Same 5 looks as Crew Plus on a person's profile: avatar ring (.mav-wrap.pring-<style>) + name style (.pname-<style>) + ★ Supporter badge.
Shown on profile header, pulling-up list (See who), follower lists, Media tab (mavHtml()/pnameHtml() in script.js).
Prices (forever, no monthly): p_look ₱249 (only if no bought look yet), p_bundle ₱499 minus confirmed p_look/p_bundle paid (never >₱499),
p_crew ₱49 add-on = crew owner/admin wears the crew's OWNED looks (follows the crew via profile_crew_unlocks).
Tables: profile_looks, profile_crew_unlocks; profiles.look_style/look_color/look_color2/supporter (public read, set only via set_profile_look).
Orders reuse plus_orders (crew_id now nullable, for_user, plans p_look/p_bundle/p_crew); create_profile_order(); decide_plus_order handles both
(confirm = owns it + supporter + wears it). Admin -> Payments shows "Profile look" rows; notify plus_order says "New Profile look order".
Crew box orders query now only crew plans. Marc's 2 accounts (2973a47f… Marc, 6986ed76… Street Archive admin) own all 5, wearing Neon.
UI: "★ Profile looks" accordion on your own profile (preview on your header, Save look / Take it off, buy buttons, GCash order cards).
No banners (dropped). New looks later = add CSS + extend the style check lists (crew_plus*, profile_looks, profiles_look_ok, plus_orders).
Name fonts per look (v20261205h, Google Fonts in index.html): Neon = Audiowide, Carbon = Orbitron 700, Checkered = Racing Sans One,
Two-tone = Bungee (smaller), Burnout = Rubik Burned. Profile header name fixed at 25px (wider fonts). Ring wrapper class is pw-<size>
(NOT lg/sm: the map legend's global .lg rule squashed it) and .mav-wrap .mav has margin:0 so rings stay round.
update-47 (applied Dec 5): profiles.look_plain = keep the normal name font (ring/colour/glow stay); set_profile_look now has a
4-arg version (p_plain). UI: "Use the look's font for my name" checkbox in ★ Profile looks (v20261205i).

## Play Store (Dec 5)
Marc is NOT planning to publish on the Play Store soon (closed test needs 12 testers x 14 days; Play billing would take a cut of Crew Plus / profile looks).
If it is ever revisited: in the Play app (IN_PLAY_APP) also hide the price lists and the "Get ... on the website" lines in the Crew Plus and Profile looks boxes (anti-steering); buy buttons/QR are already hidden there.

Dec 6 (v20261206a): phones (<=700px): long meet descriptions clamp to 4 lines + "Show more" (data-more-details); while a popup is open the map buttons, legend and goal mini button are hidden (body.pop-open); popups capped at screen height minus top bar + bottom sheet, and auto-pan padding uses the real bottom-sheet height (popupopen handler).
Dec 6 (v20261206c): popup re-pan retries at 60ms + 700ms (map still moving on deep links); "Show more" re-measures with _updateLayout/_updatePosition/_adjustPan — NOT popup.update(), which re-renders function content and undoes it.
update-48 (applied Dec 6, v20261206e): meets/crews/places.edit_changes jsonb {field:{from,to}} for owner edits since the last "Looks OK" (trigger zz_*_edit_changes runs last; changing a field back drops it; Looks OK clears). Admin -> Edited shows the list under each item (editChanges() in script.js). Edits before Dec 6 have no details.

## Feed tab (Dec 6, v20261206f, update-49 applied live)
Round FEED button in the middle of the tab bar (Meets · Crews · FEED · Places · Media), only its top pokes above the panel;
TAB_ORDER includes "feed" (swipe works). Mobile tab padding trimmed so labels line up with the circle. Mockups: mockups/feed-button-mockup*.png.
following_feed(p_limit) RPC: last 30 days from people you follow — car (added a ride), rsvp (pulling up, upcoming meets),
meet (posted), crew (joined); skips blocks both ways and crew-only meets you're not in. Plus 'newcrew' items for EVERYONE (user_id null): the newest 10 live crews made in the last 30 days, shown as "🗺️ New crew on the map" with logo; heading is "What's new"; dot no longer needs follows. follow_suggestions(): up to 10,
crewmates first ("In X with you", score 100+), then same-meet people (last 90 days). Red dot: following_feed(1) checked
3s after sign-in vs localStorage feedSeen (v20261206g fix: loadMyFollows now also runs on BE.ready, so returning signed-in users get MYFOLLOWS + the dot); opening the Feed stores the newest time. Signed-out Feed = sign-in prompt. v20261206h: .sug-row (People you may know) scrolls sideways — excluded from the tab-swipe on phones; desktop gets wheel→sideways, mouse drag, thin scrollbar.

## Tab counts moved (Dec 6, v20261206i)
Crews/Places tabs no longer show a total. Crew totals sit on the filter chips: All (all crews), Car clubs (car + mixed), Motor clubs (motor + mixed) — same rule as the filter, so mixed clubs count in both. Places relies on the per-category counts in its list.

## Crew pin + shop pin on the same spot (Dec 6, v20261206j)
When a place/branch is within SPOT_M (60 m) of a crew pin, the shop icon is nudged to the crew pin's top-right corner (placeIcon(p, ll)), and tapping either pin opens spotPopup(turfs, places): "1 crew & 1 place here", one row per crew and per place (v20261206k: rows are buttons — tapping swaps the popup content to that crew's turfPopup / the shop's placePopup with a "‹ Back" button that restores the list; content swap + re-measure only, no popup.update()). v20261206l: shared turfs (2+ crews) use the same list — turfPopup(t) returns spotPopup([t], [], area) ("2 crews in Tarlac"); turfPopup(t, crew) renders one crew's card. nearTurfs() only counts crew pins visible under the club filter; nearPlaces() skips shops when the Places layer is off (except when the shop itself was tapped). Turf circles still open the normal turf popup.

## Usage stats (Dec 6, v20261206m, update-50 applied live)
daily_stats(day pk, visits, visits_signed, visits_phone, active) — one row per Manila day, RLS on, no policies; profiles.last_seen date (not granted).
track_visit(p_visit, p_phone) (anon + authenticated): +1 visit when this device's first open today (localStorage sa:visitDay); for signed-in users
sets last_seen and +1 active on the account's first open today (sa:seenDay = uid:date). Called from loadMyFollows (runs on BE.ready + sign-in/out).
admin_stats(p_days=14) (admins only) -> {today, totals{accounts, crews, active_7d, active_30d, follows}, days[{day, visits, visits_signed, visits_phone,
active, signups, joins, cars, rsvps, follows}]}. Admin -> 📊 Stats chip (reloads each time it's tapped). Storage stays flat at any user count.
Privacy: "Browsing the map" + "Stored in your browser" updated (6 December 2026). Counting started the night of Dec 6.

## Tech stack decision (Dec 7)
Staying on plain HTML/CSS/JS (no React/Vue, no build step) for now — Marc uploads files straight to GitHub Pages. script.js is ~5,000 lines.
Revisit when: changes start breaking unrelated parts often, or someone else starts working on the code. Cheaper first step before any
framework: split script.js into feature files (map, feed, admin, profiles, ...) still as plain JS.
Marc asked (Dec 14) that Claude TELL HIM when this is needed. Flag it when: script.js passes ~6,500 lines, or a change breaks an unrelated
feature, or two features start fighting over the same code. Check `wc -l script.js` at the start of bigger features.

## Back button across panels (Dec 7, v20261207a)
NAV stack in script.js (near openProfile). Opening a profile from the crew members panel (NAV_PENDING set in the crew-panel capture listener),
from another profile (followers/following lists), from Admin, or from a meet popup's pulling-up list pushes {kind, id, label}; #profile-back shows
"‹ Back to <label>" and navBack() reopens it (openCrewPanel / openProfile(id,{back:true}) / openAdmin / the meet popup). × closes and clears NAV.

## Add-a-photo nudge (Dec 7, v20261207c)
Own rides without a photo show "📷 Add a photo" in the placeholder (data-car-edit + data-car-photo) -> opens the edit form and the file picker. Photos stay optional. 7 of 223 rides had no photo on Dec 7.

## Admin "Crew only" tag (Dec 7, v20261207d)
Admin list meets include visibility -> crewOnly; shows "🔒 Crew only" tag. Admins already see crew-only meets on the map (meets_read policy has is_admin()). As of Dec 7 no crew-only meet has ever been posted; Autoselect (autoselect-nueva-ecija, 22 members; owner Autoselect Nueva Ecija, admins Kurt Aquino, PseudoShots) has posted no meets.

## Suggestions for everyone (Dec 8, v20261208a, update-51)
follow_suggestions() now fills up to 10 with crew owners/admins ("Runs X") and people with ride photos ("N rides in their garage"), most-followed first, after crewmates and same-meet people; skips banned accounts. Feed shows "👥 New: follow people…" above suggestions when you follow nobody.

## Official updates in the Feed (Dec 8, v20261208b, update-52)
official_account() = Street Archive admin profile 6986ed76-… (dafuq.ruz@gmail.com). It is always first in "People you may know" ("Official updates & new features").
announcements table (public read; insert/delete only via post_announcement / delete_announcement, admins). following_feed adds kind 'news' (newest 5 from the
last 45 days) for everyone, posted as the official account. Admin panel -> "📣 Post an update" (title, optional message + https link, list with Delete). No push yet.

## Meet spots (Dec 9, v20261209a, update-53)
New place type "meetspot" (☕ mug icon, lime #a3e635) with no specialties. "Good for meets" features are a separate chip group on every place
(SPOT_FEATS: welcome, lowered, bigpark, motor, late, guarded, cr, photo), stored in places.tags as "spot:<key>" and split out into p.feats on load
(remotePlace). Shown as a lime "Good for meets" row in the place popup, icons on the Places list card, a separate "Any spot feature" filter, and in search.
"Add a shop" button renamed "Add a place". Only tag "Meets welcome" when the place allows it.

## New places in the Feed (Dec 9, v20261209b, update-54)
following_feed adds kind 'newplace' (newest 6 live MEET SPOTS only, last 30 days — Marc's call, shops stay out) for everyone: "☕ New meet spot on the map: X" with its Good-for-meets features. Taps open the place (data-goto-place).

## Meet hosting transfer (Dec 9) + idea for later
Mimosa Drive District 2 (mimosa-drive-district-2-2026-12-13) was posted by the Street Archive account; moved by SQL to host_crew='no-limits' and
created_by = No Limits' owner (edit_changes cleared). LATER (Marc: "not today, keep in mind"): an admin "Transfer to crew" option in the meet edit form
that sets host_crew + created_by to the crew's owner, for meets Marc posts on behalf of crews.

## Cleanup (Dec 12, v20261212a)
Removed the unused CARTO keys (cartoKey / cartoKeyLocal) from js/config.js; CARTO account already closed. No source maps exist (no build step). Only public keys in site files: Supabase publishable + VAPID public.

## Photo viewer (Dec 14, v20261214a)
Tap a ride photo (profile + crew garage, swipe/arrows between rides), a profile photo (profile header) or a shop photo (popup) -> full-screen viewer (.lb). Shows the thumbnail first, then loads the full stored copy (-t.jpg -> .jpg; Google avatars =s800-c). No new storage; full copies cached 1 year (cacheControl 31536000). Images inside links/data-profile keep their own action.

## Quick wins: Respect, Ride of the Week, weekend digest (Dec 14, v20261214b, update-55 + notify)
car_respects (car_id, user_id) public read, insert/delete own; not your own ride, banned blocked, 300/day. respect_counts(uuid[]) -> n + mine.
🔥 buttons (.respect, data-respect) on profile garage, crew garage and Feed "added a ride" lines; fillRespects() after each render. Own rides show the count only.
Notify 'respect' -> owner "🔥 Respect" (once per giver per ride; off via follow_pings). ride_of_week table filled by pick_ride_of_week() (cron sa-ride-of-week,
Sun 16:10 UTC = Mon 00:10 Manila; most respect given Mon–Sun, ties -> reached first); notify 'rotw' pings the owner; Feed shows a 🏆 card for 15 days;
profile badge "🏆 Ride of the Week (×N)". Site admins (is_admin) can't win (Dec 14). Weekend digest: cron sa-weekend-digest Thu 10:00 UTC -> notify 'digest' (guarded to Thu 5 PM–midnight Manila;
public live meets Sat–Sun; once per person per weekend; opt-out profiles.digest_pings via Alerts "Weekend digest").

## Idea parked (Dec 14): ride view counter
Marc considered public view counts (seen on slickcars.ph). Decided NOT now. If revisited: owner-only "👁 N views this week" (one counter per car per
day per viewer, flat storage), count profile opens / photo taps only, plus an occasional nudge to share. Revisit after Respect + Ride of the Week
have run a couple of weeks.

## Privacy: order records (Dec 14, Marc OK'd)
Deletion section now says Crew Plus order records (code, amount, date, GCash name) may be kept, unlinked from the account (plus_orders.created_by is on delete set null); profile look orders are deleted with the account (for_user on delete cascade). privacy.html only, no version bump needed.

## Crew rankings + Crew of the Month (Dec 15, v20261215a, update-56 + notify)
crew_rankings(p_month) -> {month, boards:{active, growing, respected} top 10 each, last}. Manila months. Most active (rule changed Dec 15 at Marc's request) = 10 per public live meet hosted
(start in month) + 2 per person pulling up to those meets + 1 per member pulling up to OTHER crews' meets (extra: meets, came, out); Fastest growing = members joined this month still active; Most respected =
🔥 given this month to members' rides (cars.crew_ids null = all their crews). Crews tab: collapsible "🏆 Crew rankings · <Month>" box (#crew-rank) with
3 boards, your crews highlighted, rows open the crew. crew_of_month table filled by pick_crew_of_month() (cron sa-crew-of-month daily 16:15 UTC, acts only on the
1st Manila) -> notify 'crew_month' pings every active member. Feed shows a Crew of the Month card days 1–10; crew panel shows "🏆 Crew of the Month · <Month>"
for ~2 months. First winner: Jan 1, 2027 (December).

## Lighter map load + crew meet labels (Dec 15, v20261215c)
BE.load now fetches only live meets starting in the last 16 days or later (the app only shows past meets for 14 days); older meets stay live in the
database for stats/badges/albums/rankings. focusMeet on an unloaded meet -> toast "That meet has ended". Crew panel "Crew meets": live meets show
Upcoming / Live now / Ended instead of "Live"; ended meets no longer get an Archive button (archiving a past meet drops it from attendance + rankings —
probably why Hotcakes' Dec 2 and Dec 12 meets were archived). Nothing auto-archives meets.
Dec 15 (v20261215d): Crew meets list grouped — upcoming/live/pending visible; "Past meets (N)" fold (5 shown + "Show all"); "Archived (N)" fold.
Dec 15 (v20261215e): rankings box layout fix (rows stay inside, chips wrap). Restored archived past meets friday-tambike-2026-12-04 and eastsquad-year-end-meet-2026-12-05 to live (they had 3 and 6 pulling up); Hotcakes' two archived meets (0 pulling up) left archived.
Dec 15 (v20261215f): crew garage cards: flex column, 🔥 pinned to the bottom, name/model/owner on one line with ellipsis.

## v20261215g — stricter turf tiers + fixed-size exemption (update-57, applied live Dec 15)
- turf_km(): 1–8 → 0.5 km · 9–12 → 1 · 13–16 → 1.5 · 17–24 → 2 · 25–32 → 3 · 33–40 → 4 · 41–50 → 5 · 51+ → 7 (max). script.js TURF_TIERS + turfSizeText match.
- New crews.turf_fixed_km (null = use tiers). Only admins / SQL editor can set it (set_crew_turf_size resets it for non-admin website writes). crew_turf_km(c) = coalesce(fixed, tier); used by the extra-turf and member-change triggers.
- Drop Culture fixed at 1 km (Crew Plus showcase). Change: `update crews set turf_fixed_km = X where name='Drop Culture';` (null removes the exemption).
- Client: remoteCrew → c.fixedKm; crewTurfKm(id, n) for labels; turfSizeText shows just "Turf size: X km." for fixed crews (no public note). backend.js selects turf_fixed_km with a fallback select.
- After applying: 34 crews 0.5 km, 4 at 1 km, 7omo 1.5, 6 at 2 km, Dunk'n2300/Hotcakes/No Invite 3 km.

## v20261216a — lighter car thumbnails (update-58, applied live Dec 16)
- Why: Dec 15 usage check — cached egress 8.08/5 GB this cycle (grace period; restrictions from Jan 1 2027 if still over). Car "-t.jpg" thumbs (640 px, 65-140 KB) were most of it.
- Car photos now get "-s.jpg" (480 px, JPEG 0.68, ~16-26 KB measured vs 31-90 KB old). New name on purpose so cached heavy copies aren't reused. Avatars/logos/shops still "-t.jpg".
- thumb(): cars → -s.jpg, avatars → -t.jpg. Image error handler: -s missing → -t → full.
- withThumbs() deletes .jpg, -t.jpg and -s.jpg.
- Admin Stats tab → "🖼️ Rebuild car thumbnails" (backend rebuildCarThumbs): HEAD-checks each -s.jpg, makes missing ones in the admin's browser. update-58 lets admins insert '%-s.jpg' (still insert-only).
- Checked: storage GET returns cache-control public, max-age=31536000 (browser caching already fine).
- Next (not done): combine map startup queries into one RPC + short cache to cut API gateway log lines (log ingestion 0.70/1 GB).
- Dec 16 cleanup (Marc asked): deleted old Claude outputs backups (kept backup-20261216a), _backup_v1/, beta/, google-apps-script/, backfill-thumbs.ps1 (replaced by the Stats → Rebuild car thumbnails button). README rows for them removed.
- Dec 16 00:33: rebuild ran — all 246 car photos have -s.jpg (avg 23 KB vs 49 KB for old -t). v20261216b removes the Rebuild button + rebuildCarThumbs (code saved in supabase/reference/rebuild-car-thumbs.js). update-58 admin insert policy kept.

## v20261216c — 5 new looks (update-59, applied live Dec 16)
- New keys: smoke (Smoke Show), tacho (Tachometer), stripes (Racing Stripes), underglow (Underglow), chameleon (Chameleon). For crews (pin/turf/name) AND profiles (ring/name).
- Pricing unchanged: ₱149/30 days = every look, ₱249 one look, ₱499 all looks (now 10), cap ₱499. Marc: include the new 5 in "all looks" for now (no sales yet); later sets may be sold separately.
- update-59 swaps the look list in-place inside the 6 check constraints and 3 functions (create_plus_order, create_profile_order, decide_plus_order) via pg_get_functiondef/replace; "owned >= 5" → 10, "all 5" → "all 10". Gave the new 5 to everyone owning all 5 (Drop Culture + Marc's 2 accounts).
- script.js: PLUS_STYLES +5, LOOK_N (count), TWO_COLOR {twotone, stripes} for the second-colour picker; plusTurf has the 5 new turf drawings (smoke uses shared SVG filter #sa-smoke).
  Moving turf looks animate only when the map has .turf-anim (zoom >= 13, set in updateLabels).
- styles.css: "Season 2 looks" block at the end (pins, names, turfs, swatches, profile rings, pname fonts).
- index.html Google Fonts: + Rubik Dirt, Share Tech Mono, Russo One, Righteous, Exo 2 italic 800 (profile name fonts).
- Mockup: mockups/crew-plus-season2-looks.png.
- v20261216d: ✕ on the floating look-preview chip stops the preview and reopens that crew's panel with the Crew Plus box open (only when the panel was closed).
- v20261216e / update-60 (applied live Dec 16): turf tiers 1–5 → 0.5 · 6–9 → 0.8 · 10–12 → 1.1 · 13–16 → 1.5 · 17–24 → 2 · 25–32 → 3 · 33–40 → 4 · 41–50 → 5 · 51+ → 7 km. Drop Culture still fixed at 1 km.
- v20261216f: Smoke Show turf scales with on-screen size — 3 filters #sa-smoke-1/2/3 + wider stroke (11/18/28px) picked by fitSmoke() (path bbox radius <70 / <170 / bigger), run after load, zoomend and preview. CSS .turf-smoke uses var(--smoke).
- v20261216g: look-preview bar shows a second-colour picker (data-plus-c2) when the previewed look uses it (Two-tone, Racing Stripes); bar doesn't rebuild while that picker is focused.
- v20261216h: Underglow uses the second colour as the glow (TWO_COLOR includes underglow; CSS uses var(--c2); turf paths get --c2). Preview colour fix: preview gradients now get unique ids (PREV_SEQ) — reusing the same id made the browser keep the first gradient, so colour changes didn't show; old plusprev-* defs removed on stop.
- v20261216i: Crew colour picker in the Crew Plus box (data-plus-c1 + 'Save colour') and in the preview bar. Tried colour lives in plusPick.color1/c1crew (crewCol(c)); previewPlus draws turf/pin/name with it; Save look also saves a changed colour. backend crewColor() = plain crews.color update (owner-edit rules apply, so it shows in admin 'edited').
- v20261216j / update-61 (applied live Dec 16): map_data() RPC (SECURITY INVOKER, RLS still applies) returns crews, meets (16 days), places, going, turfs, branches, plus, plus_looks, members in ONE request.
  backend load() calls it; loadSeparate() = the old 9 requests, used as fallback. Checked live: same counts as the old path (48 crews, 9 meets, 20 places…), ~40 KB.
  script.js boot: reuses the saved copy (localStorage sa:remote) if < 2 min old, same signed-in user, and no write since (backend call() sets sa:dirty for any action not in READS). MEMBERS_N comes from REMOTE.members.
- v20261216k / update-62 (applied live Dec 16): my_data() RPC (invoker, signed-in only) = flags, my crews (+ pending requests for crews I run), rsvps, basics, mine, follows, feed_at.
  backend: whoami / my_crews / my_rsvps / my_basics / mine / my_follows / feed_newest go through mine_(): share one my_data() call (memo 15 s, MYD), fall back to the old request on error. Writes clear MYD.
  Preview bar (phones): keeps its horizontal scroll when a look is tapped, and scrolls the picked look into view when it opens.
- v20261216l / update-63 (applied live Dec 16): admin_counts() RPC (invoker) = all admin badge counts in 1 request (was 12, on open + every 90 s via refreshLive). backend adminCountsOne() memo 15 s (ADC), falls back to old adminCounts(). Verified admin login on 16k: my_data worked (admin menu + is-admin shown).
- v20261216m: car/motor club buttons now only filter crews/turfs (meets no longer hidden by audience). New 🏁 #btn-meets toggles the whole meetLayer (setMeetsShown); focusMeet turns meets back on. Mobile: #btn-meets sits in the 'More map filters' group.
- Dec 16: keep-alive.yml now re-enables itself every run (permissions actions: write, gh workflow enable keep-alive.yml with GITHUB_TOKEN) so the 60-day no-commit rule can't disable it. Marc uploads it to .github/workflows/keep-alive.yml. A paused Supabase can't be restored from the app (needs account-level token) — dashboard Restore only.
- v20261216n: look preview fixes — second-colour row has data-plus-c2-row (the crew-colour row also uses .plus-c2, so the swatch handler hid the wrong row); first tap shows + scrolls to the 'Previewing…' note; floating bar only appears when the panel is closed via 'See it on the map'; closing the crew panel (✕, or going to a meet/crew/profile) stops the preview; each turf's preview wrapped in try/catch.
- v20261216o: crew rankings tabs (Active / Growing / Respected) are an equal-width 3-column row, fixed 32px height, centered text — they looked uneven on phones.

## v20261216p / update-64 (applied live Dec 16) — members preview, suggest and gift Crew Plus
- Crew Plus box shows for every active member (was leaders only). plusLead(id) = runsCrew || site admin.
  Members: preview any look, no Save / crew colour / turf looks; "💡 Suggest to leaders" (suggest_crew_look: once per look, max 3/day, not for owned looks) and "👤 Wear this look on my profile" (PLOOK_WANT → opens own profile look box on that look).
  Members can buy as a GIFT (plus_orders.gift = true when buyer isn't owner/admin): unlocks looks/time; decide_plus_order keeps the crew's current style/color2 for gifts; push 'plus_gift' to leaders + thank-you to giver.
  Leaders (and members) see "💡 Your members want: …" chips (crew_look_suggestions_for; owned looks drop off).
- create_plus_order now: members allowed, gift flag, uses ping_notify for the admin ping.
- FIX: backend plusOrderCreate was sending p_plan "monthly" for "look"/"bundle" buys (₱249/₱499 orders became ₱149 monthly). Now passes look/bundle/monthly.
- notify (deployed, length 28975): look_suggest + plus_gift blocks.
- Admin Payments shows a 🎁 Gift tag.
- Dec 16 pricing decision (Marc): keep ₱499 for all 10 looks, no 'launch price' label. Future looks = a new, pricier set sold separately once the app is popular and selling (don't fold them into 'all looks').
- v20261216r / update-65: Crews tab 🚗/🏍 filter also filters the rankings box (mixed clubs in both, ranks renumbered within the filter, '· 🚗'/'· 🏍' in the title); crew_rankings returns top 30 per board. Rank tabs get inner padding (2px 12px 10px) so they don't touch the box border.

## v20261217a — 🟢 Iron & Emerald weekend (client only)
- EVENT_EMERALD (script.js): true from Dec 16 00:00 to Mon Dec 21 06:00 Manila, or with ?emerald=1. Every turf (solo, shared, Plus) draws as Iron Emerald
  (plusTurf "emerald": gunmetal plate stroke 7px dash "26 3", emerald radial fill, emerald glow, pulses at zoom 13+); every pin gets the plus-emerald ring.
  One toast a day ("Iron & Emerald weekend"). No movie names/logos anywhere (Marvel/Disney trademarks).
- Iron Emerald is NOT in PLUS_STYLES yet (would change LOOK_N/"all 10"). Phase 2: premium Crew Plus look sold separately (price TBD by Marc), outside the ₱499 bundle.

## 20261217b — Iron Emerald becomes a premium look (Dec 17)
- update-66-iron-emerald.sql (APPLIED live): 'emerald' added to the 5 crew look constraints; plus_orders plan 'premium' (₱299, style must be emerald, error if already owned, members can gift).
  Not in the ₱499 bundle, not unlocked by the ₱149 monthly (set_crew_plus_style / set_turf_plus_style require ownership for emerald), doesn't count toward "all 10".
  profile_owned_looks excludes emerald (crew-only). Drop Culture given emerald (showcase). Tested locally in /var/tmp/t66.
- script.js: PREMIUM = { emerald: 299 }; PLUS_STYLES.emerald added AFTER LOOK_N (so LOOK_N stays 10); regLooks(), lookOpen(c,k).
  Crew Plus box: premium note + "✦ Own / 🎁 Gift Iron Emerald · ₱299" button (data-plan='premium' data-style='emerald'), shown even when all 10 are owned.
  Swatch has ✦ ₱299 tag; profile looks list hides premium; "Wear on my profile" hidden for premium.
- backend.js: plus_order passes plan 'premium'; plus_orders list includes premium.
- notify (deployed, 29069 chars): LOOKS has emerald; gift text "the premium Iron Emerald".
- The free weekend event (EVENT_EMERALD) still ends Mon Dec 21 6 AM Manila on its own.
- Renamed the look "Iron Emerald" → "Steel Sovereign" (display only; style id stays 'emerald' everywhere, DB untouched). Avoid "Doom" (Marvel / id Software trademarks).
- Event toast now says "🟢 Doomsday premiere week" (Marc's call; event wording only). The look/product name stays Steel Sovereign.
- 20261217c: same as 17b but with the Doomsday toast (17b went live with the old toast text).

## 20261217d — crews can opt out of the event look (Dec 17)
- update-67-event-optout.sql (APPLIED live): crews.event_optout boolean; rpc set_event_optout(p_crew, p_out) for crew owner/admin or site admin; map_data() patched in place to send event_optout.
- backend.js: mapCrew.event_optout; action "event_optout".
- script.js: event look skipped for opted-out crews (shared turfs only get it if every crew is in); leaders see a green "Doomsday weekend" line above the Crew Plus box with "Use our normal look" / "Wear Steel Sovereign" (reloads).
- 20261217e: script.js remoteCrew() now keeps event_optout (17d dropped it, so opting out had no effect on the map).
- 20261217f: wording "premium" -> "event look" (Crew Plus note, admin payments, gift notification). Steel Sovereign is an event look, not "the first premium look".

## 20261217g — new meets in everyone's Feed (Dec 17)
- update-68-feed-meets.sql (APPLIED live): following_feed() = update-54 + 'newmeet' kind: upcoming live meets created in the last 30 days, newest 8, shown to everyone
  (crew-only meets only to members; skipped if the creator is followed — they already show as "X posted a meet"; blocked creators skipped).
- backend.js feed(): keeps newmeet items (no user). script.js feedLine(): "🏁 New meet: <title>", date/time (Manila) · place, "by <crew>", audience.

## 20261217h — 3 more event looks + leaders pick their event look (Dec 17)
- update-69-hero-looks.sql (APPLIED live): styles 'cosmic' (Cosmic Blue), 'academy' (Gold Academy), 'vanguard' (shown as "Alliance") added to the 5 look constraints;
  create_plus_order / set_crew_plus_style / set_turf_plus_style / profile_owned_looks / suggest_crew_look patched in place so all 4 event looks act like 'emerald'
  (₱299 premium plan, not bundle, not monthly, crew-only). crews.event_look (null = emerald) + rpc set_event_look(p_crew, 'emerald'|'cosmic'|'academy'|'vanguard'|'normal'); map_data sends event_look.
  Drop Culture owns all 4.
- script.js: PREMIUM has 4 looks; EVENT_LOOKS; evLookOf(c); plusTurf draws cosmic/academy/vanguard with a bbox pattern + SMIL (sparkles twinkle; two academy sweeps cross briefly — the lowkey X, never static; alliance's 6 coloured segments light in turn then all together).
  Event: solo turfs wear the crew's event look, shared turfs Steel Sovereign. Leaders get a 2x2 picker + "Our normal look" (action event_look). Crew Plus box: one buy button for the picked event look.
  Toast key evDoom4 (new text). Notify LOOKS updated (deployed).
- Avoid Marvel names/emblems: no team names, no 4/X/A emblems.

## 20261217i — 6 event looks + event bundle (Dec 17)
- update-70-event-set.sql (APPLIED live): 'vanguard' (Alliance) removed; 'thunder' (Thunder Strike), 'shield' (Force Field), 'portal' (Mystic Portal) added.
  Event looks = emerald, cosmic, academy, thunder, shield, portal. plan 'ev_bundle' = all 6: ₱499 until 2026-12-21 06:00+08, ₱999 after, minus confirmed premium/ev_bundle payments; price fixed at order time.
  create_plus_order + decide_plus_order rewritten (from update-66 text); other functions patched in place.
- script.js: PREMIUM 6 looks, EVENT_LOOKS 6, EV_BUNDLE(); plusTurf thunder/shield/portal (bbox pattern + SMIL); Crew Plus box: "✦ All 6 event looks · ₱499" button + note; labels for ev_bundle; toast key evDoom6.
- Arc Core was mocked up but not used. Avoid static X (Gold Academy only has the brief animated cross).
- 20261217j: no mention of the ₱999 after-event price anywhere (Marc: avoid looking like a cash grab). The price still switches to ₱999 by itself after Mon Dec 21 6 AM (SQL + EV_BUNDLE()).
- 20261217j: ₱499 labelled "(event price)" / "Event deal … until Monday" (no ₱999 shown); after the event the label disappears and ₱999 shows.
- 20261217k: Gold Academy fill made more navy (looked grey).

## update-71 (DB only, Dec 17) — who picked the event look
- update-71-event-look-by.sql (APPLIED live): crews.event_look_by ('leader' | 'admin'); set_event_look records it (site admin = 'admin', even on crews Marc leads).
  The 15 picks that existed before (all set by Marc) were marked 'admin'. No website change.
- After the event (Mon Dec 21), report popularity: select event_look, count(*) from crews where event_look_by = 'leader' group by 1 (plus 'normal' = event_optout).
- 20261217l: shared turfs use the event look their crews picked (one pick or matching picks); different picks = Steel Sovereign; any opt-out = no event look (sharedEvLook).
- PARKED (Marc, Dec 17): shared turfs where every crew owns a Crew Plus look -> "take turns" (turf cycles between the crews' looks every few seconds).
  Wait for sales traction; watch for purchases by crews on shared turfs, then build option 1. Until then shared turfs keep mixed stripes; pins show each crew's look.
- 20261217m: event only — shared turf whose crews picked different event looks takes turns (evCycleAdd: swaps style + class every 4.5s with a fade; paused when tab hidden). Same mechanism is the parked "option 1" for paid looks.
- 20261217m also: SVG (SMIL) animations of the event looks pause below zoom 13 (turfRenderer svg pause/unpauseAnimations in updateLabels).
- 20261217n: Feed people items restyled (name line / "action" + subject line with ellipsis / time + respect row); back-to-back crew joins by the same person grouped (groupFeed).
- 20261217o: Feed people items as one sentence + crew chips (logo + name) + "icon · time" row; ride items no longer repeat the ride name.
- 20261217p: event turfs (solo or shared, circles) get the dark cut-out base + size ordering like Plus turfs, so smaller event turfs sit above bigger ones.
- 20261217q: ride photo back in Feed ride items (17o rewrite had dropped it).
- 20261217r (perf): event turfs no drop-shadow/pulse filters; SMIL driven by smilSet() ~12fps clock only at zoom>=13, stopped while map moves/hidden; Mystic Portal spark ring no longer rotates.
- 20261217s: Mystic Portal spark ring spins again (cheap now on the 12fps clock).
- 20261217t: turf toggle off also stops the 12fps animation clock.
- update-72-event-not-an-edit.sql (APPLIED live, DB only): before_update_post + track_edit_changes ignore event_look / event_optout / event_look_by, so leader event picks no longer flag the crew as edited or ping admins.
  First real leader picks (Dec 17): bB CLUB PAMPANGA shield, EastSquad cosmic, Autoselect academy.

## 20261218a — 🛞 Lowered-friendly switch in Places (Dec 18)
- index.html: #lf-toggle button at the top of #tab-places. script.js: LF_ON, lfCount/lfRender/lfMap/lfSet — filters the list (placeFeat='lowered', synced with the spot-feature dropdown)
  and hides non-matching place + branch markers; turns places on and flies to the spots. Deep link: streetarchivemap.com/#lowered (opens Places with the switch on).
- styles.css: .lf-toggle / .lf-sw.
- 20261218b: Lowered box = info line + two buttons: "Show only these" switch and "+ Add a spot" (opens Add a place as Meet spot with 🛞 ticked + #lf-note tips).
- update-73-mall.sql (APPLIED live) + 20261218c: new place type "Mall" (pink shopping-bag icon, no specialties, spot features like Meet spot). Lowered tips mention picking Mall vs Meet spot. Feed "new place" items still only show meet spots.
- update-74-place-types.sql (APPLIED live) + 20261218d: place types cafe "Coffee shop", food "Food spot", gas "Gas station"; 'meetspot' kept but labelled "Parking / open lot" (P icon).
  Feature spot:welcome renamed "✅ Meet spot" (works on any type). Shell Bamban Station moved to gas (+ spot:welcome). Feed "new place" = hangout types or ✅ Meet spot tag.
  "+ Add a spot" now defaults Type to Mall.
- 20261220a: Feed "new place" items = "Name · new X on the map" sentence + feature chips (max 4, "+N more") + "📍 area · time". featLabel(): ✅ tag reads "Meets welcome" on shops, "Meet spot" only on hangout types (HANGOUT = meetspot/mall/cafe/food/gas) — also in popups/cards.
- 20261220b: "+N more" feature chip expands; Feed "People you may know" header has a search box (action people_search: profiles ilike display_name, 20 max, excludes self); section shows even with no suggestions.
- 20261220c: map remembers the last view (localStorage sa:view, PH area only); first visit without a link shows a one-time "📍 Not in Central Luzon?" toast + pulses #btn-locate (sa:hintLocate).

## 20261221a — event looks leave the shop at 6 AM Dec 21
- script.js: `EV_SALE` (true before 2026-12-21T06:00+08, or with ?evsale=1). When false: no event-look note, no ₱299/bundle buttons (`prem` = []), event looks hidden from the Crew Plus swatches, the 👀 preview bar and member suggestions — via `lookShown(k, c)`.
- Crews that OWN an event look still see and wear it. Nothing deleted; the DB still accepts premium/ev_bundle orders (admin can gift manually).
- To bring them back: move the EV_SALE date (and EV_BUNDLE price if wanted).
- Event stats at close: 0 event-look orders, 0 suggestions, 8 crews with leader picks.

## 20261221b — Media tab rows cleaner
- Row = avatar | name, "Photo, Video · Area" (person's real name dropped from the list; it's on their profile) + small icons | 💬 Book.
- socialRow(links, label, oneEach): one icon per site in the Media tab (no FB FB FB). mediaArea(): drops URLs typed in the area box, title-cases all-lowercase areas.

## 20261221c — Book icon + support card
- Book button: dark SVG chat icon (`.book-ic`, currentColor) instead of the 💬 emoji on yellow.
- Support card ("Keep Street Archive alive"): GOAL_BAR_LIVE now turns on by itself 2027-01-01 00:00 Manila (#goaltest still previews).
- No goal amount and no progress bar: shows "₱X raised this month", or "Be the first to chip in this month" at ₱0. A total saved (goal_bar.updated_at) before the 1st of the current Manila month counts as ₱0, so it resets monthly on its own. Marc updates the month's total in Admin → Goal (goal_php is kept but unused by visitors).

## 20261221d
- Book button text/icon forced dark (`.media-row > a` was making it white).

## 20261221e
- "Find people" search: emoji removed from the placeholder. (Includes 21d Book fix if 21d was not uploaded.)

## 20261221f
- First-visit hint now names the locate button (crosshair, pulses) instead of a 📍 emoji that did not match the icon.

## 20261221g — Admin panel tidy
- Top: one row of tool buttons (📣 Update · ☕ Goal · ₱X · 📊 Stats). Update/Goal open their `.adm-pane` details (summaries hidden); Stats toggles adminTab "stats" (its chip is hidden). Goal shows "raised" only; the Monthly goal input is hidden.
- Tabs reordered: needs-you tabs (Pending, Reports, Joins, Feedback, Payments, Media) then Live, Archived. `.need.has` = yellow count, `.need.zero` = greyed, no 0. Mobile: one scrolling row.
- Live list: links/logo block only shown for pending/reported; Archive (live) and Delete moved into a ⋯ menu (`.ai-more`), closes on outside click.
- "Past meets" kind chip (Live only): meets that started 12h+ ago are excluded from All/Meets and listed there.
- Archived meets kept on purpose (attendance history / badges).

## 20261221h
- Admin tabs: one line on desktop too (nowrap, smaller chips).

## 20261221i
- Admin → Live: folding sections (Edited, Meets, Crews, Shops, Past meets) via rowHtml + ADM_OPEN; kind chips hidden in Live. Edited & Meets open by default, open state remembered while the panel is open. (Includes 21h tab fit.)

## 20261221j — 💬 Crew chat (built, OFF until the Dec 27+ usage check)
- SQL update-75 (applied live Dec 21): crew_messages (text ≤1000, soft delete), crew_chat_reads (read_id per member), crew_chat_pings (30-min bundling). RLS: members read only; writes only via RPCs crew_chat_send/page/read/delete/report + my_crew_chats. 60-day cleanup inside crew_chat_send. Rate limit 20 msgs/min. Reports → feedback table ("🚩 Crew chat report …", page 'chat:<id>'). crew_messages added to supabase_realtime publication.
- notify (deployed, len 30877): hint.type "chat" → one ping per crew per 30-min bucket to active members except sender and anyone whose read_id ≥ latest; url #chat=<crew>.
- backend.js: actions chat_list/page/send/read/delete/report (in READS so they don't dirty caches); BE.chatSubscribe(crew, fn) (postgres_changes, only while a chat is open); BE.chatWho(id).
- script.js: CHAT_LIVE = false; preview with #chattest (off: #chattestoff). Feed top "💬 Crew chats" section (collapsible, store chatShut), Messenger-style #chat-sheet (full screen on phones, 400px panel bottom-right on desktop), 💬 Crew chat button in the crew panel for members, Feed dot when unread (my_crew_chats checked 4s after load, 2-min cache). Deep link #chat=<crew>.
- To launch: set CHAT_LIVE = true (after usage check).

## 20261221k
- Chat: initials avatars no longer blue/underlined. Mobile layout checked at 390px (full-screen sheet, type box at bottom).

## 20261221l — odd-pin guard (update-76 applied live)
- Moved FnF "SUBIC RUN" meet pin out of Subic Bay to Shell NLEX Northbound, Mexico (15.135431, 120.639358); place text "Meet-up: Shell NLEX Northbound, Mexico (Pampanga) → Subic".
- update-76: pin_flag column ('water'|'empty'|'area') on meets/places/crews; before_insert_post patched: pin_flag set + not trusted → pending.
- script.js: pinCheck() = Photon reverse (radius 0.3 km): natural/place water values or water/waterway → "water"; no feature → "empty". Whole-town search picks (Photon place/boundary, Nominatim class place/boundary) → "area". Warning in #pick-msg (.warn); first "Use this spot" press asks, button becomes "It's correct, use it"; second press keeps it and submit sends pin_flag. Admin rows show "📍 Check pin: …" tag (adminList selects pin_flag).

## 20261221m
- Admin: new "Edits" needs-you tab (live posts with edited_at) — yellow count like Joins/Media; flat list with Looks OK. #admin=edited opens it. Panel width 750px.

## 20261222a — full-page Google sign-in fallback
- Friend on Brave (Android) got accounts.google.com/gis_transform "400 malformed" from the GIS pop-up while creating a Google account mid-flow; worked after.
- Added "Trouble signing in? Use full-page Google sign-in" link (.gfull-link, data-gfull) under both Google buttons (account menu + sign-in gate). BE.signInGoogleRedirect() = sb.auth.signInWithOAuth google (PKCE), same return path as Facebook (FB_KEY marker with via:"google"); toasts say Google for via google.
- REQUIRES: Supabase → Auth → Providers → Google → Client Secret (was empty Dec 22) + Google Cloud OAuth client authorized redirect URI https://mdhhxcdmzduwcfgbamcr.supabase.co/auth/v1/callback.
- Dec 22: new Google client secret added in Google Cloud + saved in Supabase; callback URI added; old secret (d_b8) deleted. Full-page Google sign-in tested OK by Marc on Brave desktop.

## PLANNED (not built) — Marketplace idea (Dec 22)
- Marc likes a Facebook-Marketplace-style feature; parked until crew chat is live + post-Dec-27 usage check.
- Dec 27 plan (NOT to be built yet — Marc has nothing to sell yet; plan only):
  - Own button + own panel, Shopee/Lazada-style browsing. Same tab has an "Official Merch" section (Street Archive stickers, shirts).
  - Verified sellers' listings LINK OUT (seller's Shopee/Lazada/FB page/Messenger); Street Archive never handles their money.
  - Who can sell (after Marc approves): individual members, crews (their merch), and shops on the map — only parts-category shops and malls that have a shop.
  - Official Merch: GCash order code + Marc taps Confirm paid (same flow as Crew Plus). Delivery: shipping (J&T/LBC, collect address) and pick-up at meets.
  - When built: lazy-load it as its own JS file (the planned split), keep listing photos small (thumbnails, ~100 KB) and cap photos per seller to protect storage/egress.
- Plan: (1) "For sale" toggle on existing ride cards: price + note + "Message seller" (Messenger link), no payments in-app ever. (2) If used: Market tab (Parts / Wheels / Rides / Services), area filter, listings auto-expire 30 days, max few compressed photos. (3) Later: crew-only listings, shop listings.
- Risks to handle: scams (seller's crews / meets attended shown for trust; Report button), illegal items/mods moderation, storage/egress on free plan.

## 20261222b
- Feed "+N more" chip styled like the other chips (dark pill, yellow text); it is a <button> so span.feed-fchip did not apply.

## 20261222c — weather on meets, QR codes, shareable meet cards (no Supabase)
- Weather: meet popups get .pop-wx (data-wx) filled on popupopen from Open-Meteo (free, no key) for meets within 14 days; hour of the start time; cached 2h (memory + localStorage wx:<id>). Further out: "Forecast shows up 2 weeks before".
- QR: "QR code" button on meet + crew popups → #qr-sheet with canvas QR (qrcode-generator@1.4.4 lazy-loaded from unpkg) for https://streetarchivemap.com/#meet=… / #crew=…; "Save QR image" (share sheet on phones, download on desktop).
- Share card: "🖼 Share card" on upcoming public meets → 1080×1350 PNG (title, date + countdown, place, weather, host logo, QR "Scan to pull up", site URL). Logos loaded via fetch→createImageBitmap so the canvas isn't tainted.

## 20261222d
- Share card: site logo path fixed (club_logos/site_logo.png). Verified live: weather line, QR + card buttons, 1080x1350 card renders.

## 20261222e
- Weather shows only within 7 days of the meet (was 14) — longer forecasts are unreliable. Includes 22d logo fix.

## 20261222f
- Weather source switched from Open-Meteo (free tier = non-commercial only; we sell Crew Plus) to MET Norway locationforecast 2.0 compact (free incl. commercial, CC BY 4.0 credit "MET Norway"; browser Origin identifies us). Shows temp + condition words from symbol_code (MET has no rain % for PH). Credit link in popup + on share card. Cache key wx2:<id>.

## 20261222g — Shattered World map skin + Ember pack (Dec 22, 2026)
- **Shattered World** (original name; Battleworld-inspired, no Marvel names in the app): a map skin for the Night map.
  Indigo sea, cyan expressways, province borders turned into glowing orange "fault lines" (extra MapLibre layer `seam_glow`
  under `boundary_state`), plain turfs get an orange glow (`.skin-on .turf-path:not(.turf-plus)`). Code: `SKIN_FREE`, `SKIN_TUNE`,
  `skinAvail/skinOn/skinTune/skinSync` next to `tuneNight`. Toggled live with `setStyle` (diff) from the saved raw style `NIGHT_RAW`.
- **Free for everyone until Mon Dec 28, 6 AM Manila** (`SKIN_FREE`). After that only members of crews that own the Ember look.
  🔥 button `#btn-skin` (right side) turns it on/off per device (`store "skin"`, 1 = on). One-time hint toast (`store "skinHint"`).
  Preview any time: `?skin=1`.
- **Ember pack** = premium crew look `ember` (₱299, plan `premium`, own forever): charred fill, molten cracked rim, rising embers,
  plus the skin for the crew's members. On sale from Mon Dec 28, 6 AM (`EMBER_SALE`; test with `?embersale=1`).
  Not an event look, not in the 6-look event bundle, not unlocked by the monthly, not on profiles.
- SQL **update-77-ember-pack.sql** applied live (constraints + set_crew_plus_style / set_turf_plus_style / profile_owned_looks /
  suggest_crew_look / create_plus_order). Tested locally in /var/tmp/t77 first.
- Mockups: mockups/map-style-A-crimson-ember.jpg, -B-violet-storm.jpg, -C-mix.jpg (C = what shipped).
- Same version, later: **two skins** in `SKINS` — 1 = Shattered World (mockup C), 2 = **Gold Rush** (black and gold, mockup D).
  `store "skin"`: 1 / 2 / 0 = off. The button cycles Shattered World → Gold Rush → off (icon 🔥 / 👑). Gold Rush gives plain turfs
  a gold glow (`.skin-gold`). Ember pack members get both. Mockups D/E in mockups/.
- Renamed (Marc's pick): skin 1 = **Shattered World · Before**, skin 2 = **Shattered World · After** (was 'Gold Rush').
- Drop Culture (showcase) now owns 'ember' too (in update-77, applied live).

## 20261222h — smoother Shattered World (Dec 22)
- Map felt jittery: turf glow (CSS drop-shadow on every turf) made ~50 ms frame hitches while moving. Now the container gets `map-moving` on movestart/zoomstart (removed on moveend) and the glows switch off while moving.

## PLANNED — Map skins as a product line (parked Dec 22, 2026)
- Groundwork exists: `SKINS` in script.js (1 = Shattered World · Before, 2 = Shattered World · After). A new skin = one more
  entry (tune colours + label/halo/seam/line/country colours). Night map only (Street/Satellite can't be recoloured).
- No Supabase cost: skins are client-side; ownership would reuse Crew Plus (crew) or profile looks (per person).
- Before adding more than 2: swap the 🔥 cycle button for a small picker menu with thumbnails.
- Consider selling skins **per person** too (a skin only changes the viewer's own screen), not only per crew.
- Rules: crew logos, labels and meet pins must stay readable (white/light skins failed this); glows only while the map is still
  (`map-moving`); always mock up first and let Marc pick. Original names only.
- Revisit then (Marc, Dec 22): split the Ember pack into Ember turf (normal premium look) + the Shattered World maps sold
  in the skin shop, maybe per person. Until then Ember stays one ₱299 package (turf + both maps).
- **Vault (mockups made Dec 22, Marc: keep for later):** mockups/skins/map-skin-ideas.jpg — Midnight Run, Touge, Carbon,
  Sunset Drive, Paskuhan (holiday, free each December?), Blueprint. Claude's picks: Midnight Run + Carbon to sell, Paskuhan as yearly event.
- **NEXT RELEASE (Marc, Dec 22): "Free Roam"** — open-world game map look (original name; never GTA / Rockstar names, logos,
  Pricedown font, or city names like Los Santos). Mockups: mockups/skins/skin-free-roam*.jpg. Colours: land #3d434a, residential
  #40464e, parks #4a6a45, water ~#2f5578, minor roads #727880, major #a9aeb4, motorways #dcdfe2, borders thin #8a9096 dashed, no seam
  glow, labels #f2f2f2 halo #26292d. Version 2 adds a purple GPS route line (#c04bff on #2a0d3a casing) following real roads.
  Road-following routes need a routing service: compute once when a meet is saved and store the geometry (OSRM demo server is
  only OK for tests). Would also improve "Ride the route" for every style.
- Free Roam pack = skin + a matching turf look (ideas given to Marc Dec 22: "Territory" — flat translucent crew-colour zone with a
  bold outline like old open-world gang zones, pulses red/white on meet days; or "Hot Zone" — slow red/blue siren sweep on the edge).
- Ideas: Midnight Run (deep blue + neon-pink expressways), Touge (dark green, glowing mountain roads), Carbon (greys, woven
  texture, red accents), holiday/event skins (free for a week, then for sale).

## 20261222i — Ember pack gets its own card (Dec 22)
- Marc: no marketing push; just make it available. Ember is no longer in the regular look list/preview bar unless owned (`lookShown`: ember only if owned).
- New `emberCard()` renders under the Crew Plus accordion inside #plus-box: header + ₱299 (or ✓ Owned), what is included, "Preview the turf" (`data-plus-pick=ember`), "Preview the map" (`data-skin-try` -> `SKIN_TRY`, until reload), own GCash name field (`data-ember-gname`), buy/gift button (`data-ember`). Pending ember order -> waiting note. Shows from EMBER_SALE or if owned.

## 20261222j — Ember card folds (Dec 22)
- Ember pack card is now a <details data-ember-acc> (open the first time; `EMBEROPEN[crew]` remembers). Closing the Crew Plus accordion also folds the Ember card. Tapping the Ember header toggles it on its own.

- Dec 22: deleted the unused root `backend.js` from the GitHub repo (commit "Delete unused root backend.js (site uses js/backend.js)"). Only `js/backend.js` is used. Repo is ~2.2 MB / 34 files.

## 20261222k — hidden media test account (Dec 22)
- update-78-media-hidden.sql (applied live): `profiles.media_hidden` (+ column grant). Marc's "Street Archive" account (dafuq.ruz@gmail.com) is is_media + media_hidden, media_name "Street Archive".
- js/backend.js Media tab query adds `.eq("media_hidden", false)`, so hidden accounts keep media rights (badge, albums) but are not listed (no Book button).
- Album rule reminder (update-34): only the meet poster, or approved media who tapped Pulling up on that meet, can add an album, once the meet has started. Afro.Visuals DID pull up to Mimosa Drive District 2 (Dec 13, the No Limits year ender), so he can add his album himself.
- update-79-album-any-recent-meet.sql (applied live, tested in /var/tmp/t77/t79.sql): approved media can add an album to any PUBLIC meet that started within 30 days, even without Pulling up (poster + media-who-pulled-up rules unchanged; crew-only meets still need Pulling up). script.js `canAddAlbum()` matches.
- Same version: 📸 badges on Past meets with album links. `BE.albumCounts({ids})` (one select of meet_albums.meet_id for the past meet ids), `loadAlbumN()`/`ALBUMN` in script.js (at most hourly; refreshed right after the user adds/removes an album), row class `has-album` + `.album-n` badge, summary chip `.past-albums` "📸 N with photos".
- 20261222l: only change vs k = album badge refresh hourly (k went live with the 10-min version).
- Dec 22: added Afro.Visuals' album (FB post, No Limits year ender) to mimosa-drive-district-2-2026-12-13 via SQL, credited to his account (user 2c18621b-…). Shows as "📸 1 album" in Past meets.
- update-80-past-going.sql (applied live): `rsvp_counts()` window 1 day -> 16 days, so Past meets show "N pulled up" (was always 0). Database-only change.

## 20261222m — unlisted media (Dec 22)
- update-81-media-unlisted.sql (applied live, tested in /var/tmp/t77/t81.sql): `admin_media_decide2(user, ok, listed)` sets is_media + media_hidden (= ok and not listed).
- Admin -> Media: waiting rows have Approve / Approve, unlisted / Decline. Featured media rows: Unlist / Remove. New "Unlisted media" fold: List in Media tab / Remove.
- Unlisted media: 📷 badge + album links + Meets covered, but not in the Media tab (no card, no Book). Their profile says they are approved and will show once featured.
- backend.js: MEDIA_COLS + profile() include media_hidden; mediaRequests() returns `unlisted`; mediaDecide() calls admin_media_decide2.

## 20261223a — media post meets under their media name (Dec 23)
- update-82-post-as-media.sql (applied live; patch tested in /var/tmp/t77/t82.sql): `meets.post_as_media`; map_data() author = media_name (+ as_media flag) when post_as_media and poster is approved media with a media name; my_data() basics include media_name.
- Meet form: `#media-post-row` checkbox "📷 Post as <media name>" (ticked by default), only for approved media with a media name; hidden when an admin edits someone else's meet. backend `authorOf()` handles the fallback queries + crew meet list. Popup shows "Posted by 📷 <name>". Admin panel still shows the real poster. Feed "New meet" only shows the host crew (no change needed). The "Posted by" link still opens their profile (personal display name).

## 20261223b — FIX: photo uploads broken since 20261222f (Dec 23)
- The share-card helper `loadImg` (fetch -> createImageBitmap, ~line 6169) had the same name as the photo cropper's `loadImg` (Image + object URL, ~line 4465). The later declaration won, so cropImage() got null for every File -> "Cannot read properties of null (reading naturalWidth)". Broke car photos, avatars, crew logos, shop photos from Dec 22 (22f) until now.
- Renamed the share-card one to `loadCardImg`. Checked: no other duplicate top-level function names in script.js or backend.js. LESSON: grep for an existing function name before adding a new helper.

## 20261223c — "add a photo of your ride" reminder (Dec 23)
- Because of the photo bug, 7 of the 8 cars added Dec 22-23 had no photo (vs 7 of 255 before). Owners: Kurt Flores (Jog), Lou sainz (BEE), Maria Amelita Balagtas Cariño (Zed, Hezy), Mark (MRKZILLA), McJiM (Manuel), RefresherTV (2000 Nissan Cefiro A32 Elite).
- `BE.carsNoPhoto()` (one small read of your own cars with no photo_url) + `carPhotoNudge()` in script.js, 6 s after my_basics loads: a toast card "📸 Add a photo of <ride>?" with Add photo (opens the car form + picker) / Later (3 days). Max once a day per device, each car max 3 times (store "carNudge").
- Dec 23: Subic Run destination -> Royal Indian Curry House, Waterfront Rd, Subic (14.821143, 120.274742), then coffee nearby. Route unchanged (Petron Aeropark -> Total). Official FnF poster says meet-up 2:00-3:00 PM (our meet still starts 3 PM; asked Marc).
- Dec 23: Subic Run start moved to 2:00 PM (Dec 27, 14:00 +08) to match the official poster; post image updated to "2–3 PM meet-up" / "MEET-UP · 2 PM".

## 20261223d — ⚡ EV charging place feature (Dec 23)
- Added ["ev", "⚡", "EV charging"] to SPOT_FEATS (stored as tag "spot:ev"). Works on every place type, shows in the place popup and in the Places feature filter. App-only (no DB constraint on tags).

## 20261224a — support bar ON early (Dec 24)
- GOAL_BAR_LIVE now from Dec 24, 2026 (was Jan 1, 2027): "☕ Keep Street Archive alive" bar shows for everyone (not in the Play app). Includes the ⚡ EV charging feature from 23d (never uploaded separately).
- Same version: place feature heading renamed "Good for meets" -> "What's there" (card) / "What's there?" (form).

## 20261224b — crew About + How to join + join notes (Dec 24)
- update-83-crew-about-join.sql (applied live, tested in /var/tmp/t77/t83.sql): crews.about (<=500), crews.join_rules (<=300), crew_members.join_note (<=200, cleared on accept by trigger crew_members_clear_note); map_data() crews include about + join_rules.
- Crew form: "About the crew" + "How to join" textareas. Crew popup shows a short version (clamped), crew page the full one (`crewAboutHtml`).
- Request to join now opens `joinSheet()`: shows How to join (if any) + optional message, button "I understand, send request". Note saved via join_crew `note`.
- Crew page join requests show the note and "🚗 Pulled up to N of your meets" (rsvps of pending users on this crew's past hosted meets, from crewPanel). Admin Join requests tab shows the note too.
- 24b also contains 24a (support bar on, EV charging, "What's there") which was never uploaded separately.

## 20261224c — member titles + aspirants (Dec 24)
- update-84-member-titles.sql (applied live, tested in /var/tmp/t77/t84.sql): crew_members.title (<=24), trigger crew_members_title_guard (only crew admins / site admin set it), crew_size() and map_data() members skip title "Aspirant" (aspirants = accepted, member access, but no turf growth).
- Crew page: leaders get "🏷 Title" on every member (presets: Aspirant, Founder, President, Vice President, Secretary, Treasurer, Road Marshal, Photographer, Media, Honorary member, or custom); join requests get "Accept as aspirant". Titles show as tags in the member list and on the person's profile crews list. memberAction acts: title, accept_aspirant. memberCounts fallback skips aspirants.
- Dec 24: Drop Culture How to join = "All builds welcome, no hoops to jump through. Pull up, say what's up, and drop it low. 🛞" (set via SQL; Marc's sample, reworded).
- Correction: that line is Drop Culture's ABOUT (not How to join). about set, join_rules cleared.

## 20261224d — crew join modes: Anyone / Invite only / Not recruiting (Dec 24)
- update-85-crew-join-mode.sql (applied live, tested in /var/tmp/t77/t85.sql): crews.join_mode ('open' default, 'invite', 'closed'); table crew_invites (crew_id, code) with RLS on and NO policies (crews are public, so the code lives apart); RPCs crew_invite_code(p_crew, p_reset) for crew admins / site admin, join_crew_invite(p_crew, p_code, p_note) checks the code then inserts (sets sa.invite_ok); trigger crew_members_join_mode blocks normal self-requests to invite/closed crews (crew admins / site admin can still add). map_data crews include join_mode.
- Front end: Edit crew details → "Who can ask to join" select. Popup + crew page show "🔒 Not recruiting" / "🔒 Invite only" tags instead of Request to join. Leaders see a box in the crew page: invite mode → "🔗 Copy invite link" + "New link" (tap twice; old links stop). Link = https://streetarchivemap.com/#crew=<id>&invite=<code> (also as "📱 Invite QR": qrSheet(kind, id, invite) — 20261224e); fromHash stores it in localStorage "sa:invites", flies to the crew, button becomes "Request to join (invited)". Requests still go to pending (accept/decline as before). backend actions: join_crew (invite param), crew_invite.

## 20261224e — invite QR (Dec 24)
- Crew page (invite mode): "📱 Invite QR" button → same QR sheet with the invite code in the link, title "Scan to ask to join"; "New link" also kills old QR codes.
- Verified live (Dec 24): Drop Culture tested as Invite only (🔒 tag, leader box, Invite QR sheet, invite link → "Request to join (invited)", no request sent), then set to join_mode 'closed' (Not recruiting) per Marc. It has an invite code row now (reused if switched back to Invite only).

## 20261224f — join lock as a tag (Dec 24)
- Crew popup: "🔒 Invite only" / "🔒 Not recruiting" is now the FIRST tag in the style-tags row (crewTagsHtml), not in the button row (joinBtnHtml(id, inPopup) returns "" there). Custom tags matching LOCK_TAG_RE (members only / invite only / not recruiting / closed / private) are hidden only when the lock tag shows. Crew page join area unchanged.
- 4 crews have a custom "Members only" tag but join_mode open: Sarapbuhaycrew, Friends and Family, BOIZ AT D BACK, Downtown Society — NOT switched (meaning unclear: closed crew vs members-only meets).
- Dec 24: Marc confirmed "Members only" = only official members should join. Switched to Invite only via SQL: BOIZ AT D BACK (boiz-at-d-back), Downtown Society (dts), Friends and Family (friends-and-family). Sarapbuhaycrew (sbc) left open: 9 members, no leader yet. Friends and Family's 1 pending request stays pending (rule only blocks NEW requests).

## 20261224g — "Invite only" renamed "Members only" (Dec 24)
- Marc: crews already say "Members only" for this. join_mode value stays invite; labels changed: tag "🔒 Members only", form option "Members only (join with your invite link)", leader box text, DB refusal message (crew_member_join_mode re-applied live). Also fixed apostrophes that broke the title= attribute on the lock tags.
- Verified live 20261224g: Drop Culture popup tags = 🔒 Members only, JDM, THDM; Downtown Society shows only 🔒 Members only (its own tag hidden); form option renamed.

## 20261224h — no lock emoji on join tags (Dec 24)
- Tags now read just "Members only" / "Not recruiting" (Marc). Social carousel: playstore/social/features/crew-update/ (4 slides; slide 4 QR is a fake unscannable pattern + SAMPLE stamp on purpose).

## 20261224i — 🎮 Free Roam pack (Dec 24)
- Marc: map skin = free CLAIM Dec 25 – Jan 1 (keep forever); turf = free TRIAL for any crew until Jan 2 00:00 Manila, then for sale (price/sale flow NOT built yet — do before Jan 2). Turf look = Hot Zone every day (slow red/blue siren sweep) + Territory (blocky red/white zone) on the crew's meet day. Mockups: mockups/skins/free-roam-turfs/.
- update-86-free-roam.sql (applied live; tested /var/tmp/t77/t86.sql): user_skins (RLS: own rows), claim_skin(p_skin) enforces Dec 25 00:00 – Jan 2 00:00 +08; crew_trial_looks (public read until Jan 2) + set_trial_look(p_crew, p_on) for crew admins / site admin (no Crew Plus needed); map_data 'trials'.
- script.js: SKINS[3] Free Roam (fr flag in skinTune: dashed grey borders, no seams); skinAvail(k)/skinList()/skinPick; 🎮 button cycles owned skins → off; skin-on class only for 1/2 (skin-fr for 3). loadMySkins() on sign-in → MYSKINS; frClaimCard() (once a day, "Later"). Turf: plusTurf "freeroam" branch (frMeetDay(id) → Territory), TRIAL[crew] from REMOTE.trials, leaders' "🎮 Free Roam turf · free trial" box in crew panel (toggle → reload). NOT in PLUS_STYLES on purpose.
- Test params: ?frclaim=1 (claim card), ?frskin=1 (see the map without owning), ?frmeet=1 (all trial turfs in meet-day mode).

## 20261224j — Free Roam on sale from Jan 2 (Dec 24)
- Marc: ₱299 like Ember; close the loopholes: members of crews that own the pack get the map; anyone else can buy the map alone for ₱99.
- update-87-free-roam-sale.sql (applied live; tested /var/tmp/t77/t87.sql): 'freeroam' added to the 5 style constraints + set_crew_plus_style / set_turf_plus_style / profile_owned_looks / suggest_crew_look / create_plus_order (like 'ember'); plan 'p_skin' (+ target check); create_skin_order(p_skin, p_gcash_name) ₱99, refused before Jan 2 / if owned / if your crew owns it; decide_plus_order: confirmed p_skin -> user_skins (how 'bought'). Drop Culture owns 'freeroam'.
- script.js: PREMIUM.freeroam = 299, PLUS_STYLES.freeroam (hidden from shop lists unless owned, like ember); FR_SALE (Jan 2, or ?frsale=1); frPackCard() under the Ember card (data-frpack, data-fr-gname, preview turf + "Preview the map" data-frskin-try); skinAvail(3) also true for members of crews owning freeroam; profile looks box: "🎮 Free Roam map · ₱99" (plan p_skin, style via data-skin); admin payments label.

## 20261224k — fix: loadMySkins() also runs once at start (BE.ready), not only on sign-in changes — before, already-signed-in / signed-out visitors never loaded their skins or saw the claim card.
- 20261224k also: Free Roam turfs get a lighter backing disc (0.35) and none on meet days (t._fr keeps them raised). Verified live on 24j: Free Roam map via 🎮 button, Hot Zone sweep and meet-day Territory on Drop Culture (test trial row added then deleted — no trials live now).
- Claim card text (Marc): "🎁 Happy Holidays!" + thank-you / token of appreciation wording.

## 20261224l — claim card: 'Free Roam map' no longer breaks onto its own line (.car-nudge b is block; uses em.fr-em). Holiday post: playstore/social/features/free-roam-holiday-post.png

## 20261224m — claim card wording: "Thank you for being one of the first on Street Archive" (site launched late Nov, so not "this year").

- Dec 24 23:00: LIVE dry run of purchases (DO block impersonating a Hotcakes leader + site admin via request.jwt.claims, ends with raise exception = rolled back): ember + freeroam orders ₱299, ₱99 skin refused before Jan 2, admin confirms -> lifetime Plus + looks owned, leader wears freeroam/ember, second order refused, p_skin confirm -> user_skins 'bought'. All passed; verified nothing saved. Not tested: the signed-in buy buttons in the UI (needs a crew leader session).
- Dec 24: deleted implemented mockups (Marc). mockups/ now holds only skins/: the vault (map-skin-ideas, blueprint, carbon, midnight-run, paskuhan, sunset-drive, touge) + skin-free-roam-2-gps-route (GPS line not built yet).

## 20261224n — Free Roam map: meet routes become a purple GPS-style line (#c04bff on #2a0d3a casing, solid, glow off while moving; route dots purple). Routes still go straight between the host's points — road-following needs a routing service (not built).

## TODO (Marc agreed Dec 24): road-following meet routes — after the Supabase usage check (after Dec 27), maybe early Jan with the Free Roam sale. Plan: OpenRouteService (free tier, key kept server-side in an edge function), compute once when a meet is saved, store simplified geometry on the meet, load it only when the meet popup opens (not in map_data). Bonus: show distance + drive time. Navigation already correct (Ride the route = Google Maps with waypoints).

## 20261225a — Free Roam map: shop pins become round solid blips (category colour, white ring, dark icon; Marc picked option B; mockups/skins/free-roam-shop-icons/). CSS only (.skin-fr .place-blip).
- 20261225a also: right-side places toggle = map-pin icon, title "Show / hide places (shops, gas stations, malls…)"; legend "Shop" -> "Places".

## 20261225b — admin panel CSS: .admin-list / .upd-form grids use minmax(0,1fr) (grid items were growing wider than the panel: stats table on phones overflowed instead of scrolling; update textarea/inputs). Update form fields full width, textarea 150px.

## 20261225c — admin Stats: "🎮 Free Roam" cards (claimed, claimed today, crews on turf trial, bought, crews own the pack) from update-88 skin_stats() (admin-only, applied live). At 2:40 AM Dec 25: 4 claims, 1 crew on trial.
- CORRECTION: Marc doesn't want it in the Stats tab — 20261225c reverted (back to 20261225b files). skin_stats() stays in the DB only; Marc will ask for the Free Roam results after the event (query user_skins / crew_trial_looks or select skin_stats() as admin).

## 20261225c — Free Roam gift card no longer closes itself after 25 s (users said it vanished mid-read); stays until Claim it / Later.

## 20261226a — "👀 Preview meet day" (Free Roam turf trial box) / "👀 Meet day" (Free Roam pack card): previewPlus(id,'freeroam') with FR_PREVIEW_MEET=true so plusTurf draws the Territory look; closes the panel, flies to the turf, preview chip to stop. Only on that device. Includes 20261225c (gift card no auto-close).

## PLANNED (Dec 26): Shapes bundle — 10 shape turf looks, ₱799 for all 10 (Marc; premium tier above the ₱499 regular 10). Mockups: mockups/shape-turfs/ (pit-crew, circuit, tagged, tread, plate, hive, badge, drift, grid, rally). Shapes are drawn inside the normal turf circle (bbox pattern like Free Roam Territory), crew colour, logo readable in the middle; each gets a meet-day variant. Not built yet — waiting for Marc's final picks.
- Dec 27 update: Marc removed Rally + Grid, added Parking Lot + Turbo; Tread to be a wheel style (generic six-spoke or mesh — NO brand names/exact designs like TE37 / Rota Grid). Badge EST year = new optional crews.founded year field set by leaders (fallback: crew name on the ribbon). Bundle = Circuit, Plate, Tagged, Badge, Hive, Pit Crew, Drift, Tread (wheel), Parking Lot, Turbo — ₱799.

## update-89-shapes.sql (applied live Dec 27 00:10): 10 shape looks (circuit, plate, tagged, badge, hive, pitcrew, drift, tread=mesh wheel, parking, turbo) in the 5 style constraints + premium function lists; create_plus_order rewritten (plans 'shape' ₱349, 'shape_bundle' ₱799 minus confirmed shape singles, min ₱1); decide_plus_order unlocks shape / all 10; crews.founded smallint (1950–2100) + map_data 'founded'; Drop Culture owns all 10. LIVE dry run (rolled back): member gift 349 gift=true, confirm -> lifetime Plus, no double buy, bundle after 1 single = 450, all 10 owned, leader wears plate, regular look 249 / Ember 299 / monthly 149 unchanged. APP SIDE NOT BUILT YET (drawing the 10 looks, shop card, founded field).

## 20261227a — 🛠 Custom Shop (app side; DB = update-89)
- SHAPES {circuit, plate, tagged, badge, hive, pitcrew, drift, tread (mesh wheel), parking, turbo} added to PLUS_STYLES + PREMIUM (349) — hidden from shop lists unless owned (lookShown like ember/freeroam). Drawing: plusTurf -> shapeTurf() (bbox pattern, crew colour main, plus.color2 accents, meet-day variants via frMeetDay / FR_PREVIEW_MEET). Backing disc off for shapes.
- customShopCard() under Crew Plus (after Free Roam card): 10 swatches (tap = previewPlus), buy one (plan shape ₱349) or all 10 (shape_bundle ₱799 minus confirmed singles), gifts for members, data-cs-gname. Hidden until CS_SALE (currently false — launch by setting a date; ?customshop=1 tests) unless the crew owns a shape.
- Founded year: crew form field "founded", buildRow validates 1950..this year, map/remote crew founded, crew page "Est. YYYY", Badge ribbon "EST. YYYY" (else crew name).
- Test: ?shapetest=<style> draws that shape on every crew's own turf on this device only.

## 20261227b (Dec 27, 00:40)
- HOTFIX: 20261227a broke the app's startup for everyone (silent): Hotcakes has a Free Roam trial but no Crew Plus, and the new baseOp line called lookOf() → c.plus.style on undefined. start() threw inside BE.ready.then → swallowed by .catch → map drew turfs but no click handlers/tabs/popups. lookOf() now safe when c.plus is missing; baseOp checks solo.plus first.
- Lesson: start() errors are swallowed. To find one, eval script.js in an iframe with `start(...)` wrapped in try/catch (see chat Dec 27).
- Custom Shop opened: CS_SALE = true (Marc posts about it Monday).
- All 10 shapes checked live with ?shapetest=… — all draw correctly.

## 20261227c (Dec 27, 00:45)
- Custom Shop card: added "👀 Preview on the map" and "👀 Meet day" buttons (data-cs-prev / data-cs-meet) — close the panel, fly to the turf, show the preview chip. The picked shape is CSPICK[id] (set when the card renders).
- Ember card is hidden until EMBER_SALE (Mon Dec 28, 6 AM) — expected, not a bug.

## 20261227d (Dec 27, 00:50)
- Floating preview bar (#plus-prev-chip) now lists the 10 Custom Shop shapes (after the regular looks) while CS_SALE is on or a shape is being previewed. Picking one there sets CSPICK; "Get it" opens the crew panel with it picked.

## 20261227e (Dec 27, 00:55)
- Preview bar: "🎉 Meet day" toggle (data-pp-meet) for shapes + Free Roam. State PP_MEET is applied inside previewPlus around plusTurf, so it survives picking other looks / colour changes in the bar. Reset by ✕, the panel swatches, Custom Shop picks and turf-look dropdowns. The panel Meet day buttons now set PP_MEET instead of FR_PREVIEW_MEET.

## Dec 27 Supabase usage check (cycle 27 Nov-27 Dec, resets Dec 28)
- Cached egress 8.37/5 GB: almost all from the launch spike Nov 29-Dec 1 (~2.8 GB/day). Since Dec 3: roughly 30-80 MB/day (~1.5-2 GB/month).
- Egress 0.89/5, Log ingestion 0.81/1 GB (recent ~5-10 MB/day), Log query 30.5/100, DB 0.041/0.5, Storage 0.089/1, MAU 360, Edge 2,303/500k, Realtime 0.
- Grace period ends Jan 1. Only one grace period: if we go over again in the new cycle, restriction comes with no warning. Watch cached egress + log ingestion after big posts.
- Verdict: OK to launch crew chat (tiny payloads; realtime only while a chat is open).

## 20261227f (Dec 27, 01:00)
- CHAT_LIVE = true: crew chat is live for everyone.

## 20261227g (Dec 27, 01:15)
- Custom Shop: removed the faint full-circle backdrop discs from Circuit, Hive, Drift and Parking Lot (Marc could see the round turf silhouette). Tread keeps its tyre ring (part of the design).
- Preview bar redesign: looks grouped into tabs (Looks / ✦ Premium / 🛠 Shapes, PP_GROUP). Desktop: one card max 800px (tabs + colours/Meet day/Get it on top, looks below, wraps). Phones (≤720px): 3 short rows (tabs+✕ / looks scroll / colours+Meet day+Get it).
- (20261227h) Crew filters: labels shortened to All / 🚗 Cars / 🏍 Motors and the row never wraps (#crew-filters nowrap).

## Splitting script.js — standing reminder (Dec 27)
- Marc asked to be told when it is time to split the JS. Dec 27 sizes: script.js 517 KB (~144 KB gzip), styles.css 138 KB, backend.js 94 KB.
- Raise it when script.js reaches ~800 KB, or before a big feature (e.g. Marketplace). First candidates to lazy-load: admin panel, Crew Plus/Custom Shop drawings (plusTurf), crop tool.
- Check `ls -l script.js` whenever bumping the version.

## 20261227i (Dec 27, 02:00) — purchase audit
- BUG FIXED (backend.js plusOrderCreate): plan whitelist lacked "shape"/"shape_bundle", so Custom Shop buys would have been sent as a ₱149 "monthly" order. Added both.
- script.js: swatch-pick code updated the first [data-plan=premium] button, which after Jan 2 would have been the Free Roam pack button (blanking its style + hiding it). Now excludes [data-frpack].
- Live rolled-back dry run (member of crew noinvite): look 249, bundle 499, monthly 149, premium ember 299, premium freeroam 299, ev_bundle 999, shape 349, shape_bundle 799; admin confirm of a shape -> crew owns it; p_look 249, p_bundle 499; p_skin refused until Jan 1 ("free to claim").
- Note: DB accepts crew Free Roam pack (premium/freeroam) before Jan 2; only the UI hides it until FR_SALE.

## 20261227j (Dec 27, 03:40) — notifications when switching accounts
- Marc: after logging out of one admin account and into another, the bell showed "on" by itself. It was real: checkPush re-saved the browser's existing push subscription to whoever signed in (push_subs had the device under the "Street Archive" account, saved 03:16; Marc's account had 0).
- Now checkPush asks has_push_sub (new backend action push_has): stays on only if THIS account turned it on; otherwise unsubscribes the browser (old account stops getting pings here) and shows off. If the check fails (offline) nothing is changed.
- REVERTED before upload (Marc's call): he prefers the device to stay on for whoever signs in, so they get pings and can switch off if unwanted. Local files are back to 20261227i = live. Behaviour: signing in re-links an existing subscription to that account; signing out via the menu unlinks + unsubscribes.

## 20261227k (Dec 27, 14:10) — faster on slow mobile data
- Marc couldn't open the app on mobile data (FB/IG fine). sw.js fetch rewritten: unpkg + Google Fonts cache-first; our ?v= files cache-first (exact URL); pages/unversioned network-first but show the saved copy after 3.5 s (NET_WAIT) while the download finishes in the background. Tested with an 8 s-slow server: page opened in 3.6 s (was 16 s+); script.js?v served from cache in 0.02 s.
- index.html: Google Fonts CSS no longer render-blocking (media=print onload trick + noscript).
- script.js: var BUILD = "<version>" near the top; if the page's script.js?v differs (saved older page + newer script), reloads once (sessionStorage sa-vfix).
- VERSION BUMP NOW = 9 places: 7 in index.html, VERSION in sw.js, BUILD in script.js (sed over index.html sw.js script.js).

## 20261228a (Dec 28, 01:50) — 📸 album nudges for media (media only)
- notify (DEPLOYED Dec 28, 33398 chars; local copy identical): new hint "album_nudge" — media (is_media, not banned) with an rsvp on a meet that ended in the last 24 h (end_at or start+6h) and no album -> push "📸 How was <meet>?" -> #meet=<id>; key album:<meet>:<user>. Also LOOKS now has ember/freeroam/shapes and gift texts for shape/shape_bundle/Ember/Free Roam packs (before: shape gifts said "30 days of Crew Plus").
- SQL update-90 (applied): cron sa-album-nudge daily 02:00 UTC = 10:00 Manila.
- SQL update-91 (applied): grant select to service_role on ride_of_week, crew_of_month, car_respects, crew_look_suggestions. notify was failing with "permission denied" (Ride of the Week ping Mon 00:10 failed; Respect + look-suggestion + Crew of the Month pings would fail too). New tables notify reads need this grant.
- App: albumNudge() (9 s after sign-in, after the ride-photo card) — card "📸 <meet> is done. Got shots?" for rsvp'd meets ended in last 7 days without my album; once a day; "Not this one" hides that meet (store albumNudge.off). Add album -> focusMeet + opens the paste box. backend action my_album_meets. RSVP toast for media: "After the meet, post your album link right here on the meet 📸".
- Unchanged (Marc asked to keep): media can still add albums to any public meet up to 30 days after it without "pulling up" (update-79).

## 20261228b (Dec 28, 02:00) — sweep
- Sweep: no API/Postgres errors in the last 24 h except the (fixed) ride_of_week grant and my own dry runs; all cron jobs succeeding; live app: all 5 tabs, meet popups (upcoming + past with albums), crew panel, search, places, rankings, profiles, Post-a-meet form open with no JS errors.
- Fix: the Free Roam gift card (and ride-photo / album cards, all .car-nudge in #toasts z 3500) covered open forms/panels (modals z 3000). CSS hides them while any .modal is open (body:has(...)).
