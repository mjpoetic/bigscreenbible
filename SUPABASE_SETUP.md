# Supabase setup for Big Screen Bible

Use this when you are ready to turn on account sync, signed-in social profiles, friendships, reading groups and live friend game challenges.

## 1. Create or open your Supabase project

In Supabase, create a project for Big Screen Bible or open the one you already made.

## 2. Add the account tables

Open the Supabase SQL Editor, paste the contents of `supabase/schema.sql`, and run it.

This creates:

- One private sync row per signed-in user for settings and study data.
- One optional social-profile row per signed-in user with a unique username, optional display name, selected avatar, and privacy preferences.
- One relationship row for each pending friend request or accepted friendship.
- One room row for each friend game invitation, plus one participant row per invited or joined player for lobby state, live score, progress, and completion.

Row Level Security keeps sync rows private. A social profile is always readable by its owner; other signed-in users can read it when the owner enables discovery or when a friend-request relationship exists between the two users. Anonymous visitors cannot read profile, friendship, or challenge rows, and email addresses are never stored in those tables.

The schema includes explicit, least-privilege Data API grants for `bsb_profiles`, `bsb_friendships`, `bsb_game_challenges`, and `bsb_game_challenge_players`. These grants are separate from the row-level policies.

Friendship policies enforce that:

- Only the requester and recipient can read a relationship.
- A request can be created only by its requester and only when the recipient is discoverable and accepts requests.
- Only the recipient can accept a pending request.
- Either participant can cancel, decline, or remove their relationship.
- Crossed or duplicate relationships for the same pair are rejected.

Game-room policies enforce that:

- Only accepted friends can be invited, and a room can contain 2–10 players.
- Only invited or joined room members can read its setup, membership, score, progress, or result.
- Each invitee can accept or decline only their own invitation. The host can cancel the waiting room or end an active game.
- Each participant can update only their own ready state, score, progress, and completion.
- Only the host can start, at least two people must have joined, and every joined player must be ready.

The schema also adds both room tables to the `supabase_realtime` publication. The app listens for authorized Postgres changes so invitations, ready state, progress, scores, and final results update without a manual refresh. Private Realtime Presence channels show which joined players are currently online in a lobby.

### Reading Plans · Read Together

For an existing project with social safety enabled, apply `supabase/migrations/20261226170036_reading_plan_groups.sql` and then `supabase/migrations/20261226170645_reading_plan_group_access.sql` once. The authenticated `bsb_read_together` operation checks the account, social access, membership, blocks and host permissions. Keep all group tables private. Group operations never read personal reading marks or journal entries.

For prayer walls and reading plan alerts, apply `supabase/migrations/20261227115532_plan_prayer_walls.sql` after the group migrations and before deploying `push-subscriptions` and `send-push-notifications` or serving the matching site. A push to main that changes Edge Functions triggers the deployment workflow. New projects using the full schema already include these migrations.

Apply `supabase/migrations/20261227115546_community_prayer_wall.sql` next on PostgreSQL 17 or newer, before deploying `moderation` or publishing the community wall. It adds the chronological schedule to the generated day count. It also adds `bsb_community_wall` and connects the existing verified moderator workflow to reported requests and replies. The cumulative schema includes both migrations. Keep the private schema out of exposed API schemas.

Open **Reading Plans → Together** to create a group and invite an existing friend or create a seven-day link. The host can revoke the link in **People**. A shared schedule sets a common reading day. A flexible group uses each reader’s next unfinished chapter. Both keep personal progress independent. When adding a catalog plan, update the database day-count constraint in a migration.

**Journal → My Prayer Wall** uses the owner's private journal, including offline notes. **Together → Prayer** stores separate requests, updates, encouragement and prayer acknowledgments. Posting a copy requires review. Removing a group member deletes their shared contributions. A host can celebrate the end of a plan without retrieving anyone's personal progress.

Open **Prayer Wall** below Reading Plans in the site menu for My Prayers, My Groups and Community. Community posts are separate copies. Readers need a social profile and active Community Standards consent. Anonymous bylines omit author identifiers from reader responses. Verified moderators can review reported authors, view original posts while available, and audit removals. Hiding a reader affects only the community wall. No community posts trigger push alerts.

Run `npm run build:journal` after changing the pinned editor dependencies. Commit the generated editor and its license file with those changes. Handwriting preferences are local. The synced document uses plain text with optional numeric emphasis and paragraph settings. Only inline emphasis is included with a reviewed sticky note.

Run `npm run test:reading-groups` and `npm run test:reading-groups-browser` with Playwright Chromium installed. Both use an in-memory PostgreSQL database and synthetic accounts. Run `npm run test:reading-plans` for journal sync and `npm run test:plan-alerts` for notification schedules and payloads.

### Presenter Remote

For existing projects, apply `supabase/migrations/20261226220420_fix_presenter_authorization.sql`. The full schema includes the same policies. They authorize private Realtime Broadcast reads and writes on `bsb-presentation:<account UUID>` only for the signed-in owner. Keep the game-room policies separate. No additional table or Edge Function is needed.

Sign in on both devices. On the display choose **Big Screen → Settings → Presenter Remote → Start presentation**. On the controller choose **Settings → Presenter Remote** and select the display. Test a page change, Blackout and Restore, then disconnect the controller and double-tap the display to recover local controls. A different account should see no display.

### Existing projects: enable multiplayer rooms

Pushing the website does not update an existing Supabase database. Before using multiplayer rooms, rerun the current `supabase/schema.sql` in the Supabase SQL Editor. It upgrades existing 1v1 challenges into two-seat rooms, preserves their participant state, installs the 2–10 player RPCs and Row Level Security policies, and authorizes private lobby Presence channels.

If selecting friends and pressing **Create room** leaves the setup card in place, check the browser console or Network response. Error `PGRST202` mentioning `create_bsb_game_room` means the website is current but this database upgrade has not been run. After running `supabase/schema.sql`, verify the RPC was installed with:

```sql
select to_regprocedure(
  'public.create_bsb_game_room(uuid[],text,text,text,smallint,text,boolean)'
);
```

The query should return the full function signature rather than `null`. If it does but the browser still reports `PGRST202`, run `notify pgrst, 'reload schema';` once to refresh the Data API schema cache. Refresh Big Screen Bible before trying the room again.

### Existing projects: enable every avatar choice

Pushing the website does not update an existing Supabase database. If `bsb_profiles` was created before the expanded avatar picker was added, the original check constraint accepts only the six quick choices and rejects the additional choices with Postgres error `23514`.

Open the Supabase SQL Editor, paste the contents of `supabase/update-profile-avatar-options.sql`, and run it once. The script replaces only the `avatar_key` check constraint, preserves all profile rows, and returns the installed constraint definition so you can confirm all 16 avatar keys are present.

## 3. Configure authentication URLs

In Supabase, open Authentication settings and set:

- Site URL: `https://bigscreenbible.com`
- Redirect URLs: `https://bigscreenbible.com/**`

For local testing from a temporary local server, you can also add:

- `http://localhost:8000/**`
- `http://127.0.0.1:8000/**`

Email/password sign-in does not require a redirect after every sign-in, but these URLs matter for confirmation emails, password recovery, OAuth providers, and future passkey work.

If Google sign-in is enabled, Supabase can automatically link identities that share the same verified email address. Big Screen Bible does not link accounts by email itself; it always syncs with the Supabase `session.user.id` returned after sign-in.

## 4. Add the public browser keys

Open your Supabase project settings and copy:

- Project URL
- Publishable key, or the legacy public `anon` key

Paste them into `assets/supabase-config.js`:

```js
window.BigScreenBibleSupabase = {
  url: "https://YOUR_PROJECT.supabase.co",
  anonKey: "YOUR_PUBLIC_ANON_KEY",
  // Optional: override where password reset links return.
  // redirectTo: "https://bigscreenbible.com/",
};
```

Do not put the service role key in the website. The publishable or anon key is intended for browser use, and the table policies protect user data.

## 5. Test sign in

Open the site, open Account, and sign in.

When signed in, the app syncs:

- Theme, font, text size, version, startup, display, and game preferences
- Bookmarks
- Notes
- Highlights
- Reading history
- Reading streak

The same Account panel lets a signed-in user create a social profile. Usernames:

- Are 3–20 characters.
- Begin with a letter.
- Use lowercase letters, numbers, and underscores.
- Are unique across all accounts, including profiles that have disabled discovery.

The user can separately decide whether the profile appears in signed-in people searches and whether it accepts friend requests. The Friends card supports username search, sending and cancelling requests, accepting or declining incoming requests, viewing friends, and removing a friendship.

Test the full loop with two signed-in accounts:

1. Make both profiles discoverable and enable friend requests.
2. From the first account, find the second username and send a request.
3. From the second account, open Account → Friends → Requests and accept or decline it.
4. Confirm accepted requests appear in both Friends lists.
5. Confirm either account can remove the friendship.

Then test a multiplayer room:

1. Keep 2–10 test accounts connected to the host as friends.
2. From Games, choose a mode and setup, select up to nine friends, and create the room.
3. From each invited account, accept the front-and-center invitation or open Account → Game challenges.
4. Confirm joined players appear in the lobby, online Presence updates, and unanswered invitees do not block the room.
5. Mark every joined player ready. Confirm only the host can start and that all devices begin the same seeded game.
6. Answer on several accounts and confirm the live ranked score and progress update on the other devices.
7. Finish on every joined account and confirm the same final standings appear for everyone.

Invitations expire after 24 hours. The host can cancel a waiting room or end an active game for everyone; another player can leave the game screen without ending it. Multiplayer rooms use client-reported casual-game scores and are designed for friendly play, not prize competitions or anti-cheat enforcement.

The signed-in Account panel also includes **Switch account**. The browser keeps a separate local Supabase session for each account the person signs into, so a remembered account marked **Ready to switch** can be opened without entering its password again. The outgoing account is saved before the selected session is activated. Supabase refreshes an expired access token from its refresh token; if a saved session has been revoked or is otherwise invalid, the chooser removes that session and asks the person to sign in once to reconnect it.

Passwords are never stored by the account chooser. **Sign out on this device** removes the active account's reusable local session but leaves other remembered accounts available. **Forget** removes that account's remembered identity, local study snapshot, and reusable session from the browser.

Browser study data is isolated in one snapshot per Supabase user. On a person's first sign-in, existing guest data follows the account as before. During later account switches, bookmarks, notes, highlights, history, streaks, and version-selection timestamps from the outgoing account are not merged into a newly selected account.

Run the focused browser-isolation regression test after changing authentication or cloud-sync behavior:

```sh
npm run test:accounts
```

If you see a Row Level Security insert error, confirm that the app is signed in with an active Supabase session. The sync code writes `user_id` from `session.user.id`; it never uses the email address as the user id.

## 6. Passkeys later

The current implementation uses Supabase email/password auth first. Device passkeys can be added later when we choose the exact WebAuthn/passkey provider path. The sync table can stay the same.

## 7. Licensed Bible API proxies

Licensed translations are not stored as full-text files in the public repo. The browser calls Supabase Edge Functions, and those functions call the Bible providers with private API keys.

### Secrets

Add these in Supabase Project Settings → Edge Functions → Secrets:

- `ESV_API_KEY` for the Crossway ESV API.
- `API_BIBLE_KEY` for API.Bible. Do not add this key to `assets/supabase-config.js` or any other browser file.
- `YOUVERSION_APP_KEY` for YouVersion Platform. Do not add this key to `assets/supabase-config.js` or any other browser file.

The API.Bible endpoint used by the function is `https://rest.api.bible`.
The YouVersion Platform endpoint used by the function is `https://api.youversion.com`.

Also add a GitHub repository secret named `SUPABASE_ACCESS_TOKEN`.

You can create the access token in Supabase from Account settings → Access Tokens. Do not commit this token to the repo.

4. Commit and push the included GitHub Actions workflow:

- `.github/workflows/deploy-supabase-functions.yml`
- `supabase/config.toml`
- `supabase/functions/esv-passage/index.ts`
- `supabase/functions/api-bible-passage/index.ts`
- `supabase/functions/youversion-passage/index.ts`
- `supabase/functions/bible-audio/index.ts`
- `supabase/functions/verse-of-the-day/index.ts`
- `supabase/functions/push-subscriptions/index.ts`
- `supabase/functions/send-push-notifications/index.ts`
- `supabase/functions/semantic-bible-search/index.ts`

The workflow deploys the Bible provider, Verse of the Day, push-notification, and semantic-search functions to project `yyldnatfhzobyeqnvqjv` without requiring the Supabase CLI on your Mac.

5. In GitHub, open Actions → Deploy Supabase Edge Functions → Run workflow.

If you ever want to deploy from a machine where the Supabase CLI works, the equivalent commands are:

```bash
supabase link --project-ref YOUR_PROJECT_REF
supabase secrets set ESV_API_KEY=YOUR_CROSSWAY_ESV_API_KEY
supabase secrets set API_BIBLE_KEY=YOUR_API_BIBLE_KEY
supabase secrets set YOUVERSION_APP_KEY=YOUR_YOUVERSION_PLATFORM_APP_KEY
supabase functions deploy esv-passage --no-verify-jwt
supabase functions deploy api-bible-passage --no-verify-jwt
supabase functions deploy youversion-passage --no-verify-jwt
supabase functions deploy bible-audio --no-verify-jwt
supabase functions deploy verse-of-the-day --no-verify-jwt
supabase functions deploy push-subscriptions --no-verify-jwt
supabase functions deploy send-push-notifications --no-verify-jwt
supabase functions deploy semantic-bible-search --no-verify-jwt
```

The included `supabase/config.toml` keeps JWT verification off for these read-only functions so visitors can read licensed translations without signing in. The provider API keys remain in Supabase and are never returned to the browser.

### ESV red-letter availability (verified 2026-09-27)

ESV currently uses Crossway's plain-text passage endpoint. Its parser receives no
words-of-Jesus markup, so it cannot produce `wordsOfJesus` character ranges. The
shared renderer already supports provider-supplied ranges; this is a source-data
limitation, not a color/style failure. Crossway's documented HTML endpoint also
has no red-letter option: https://api.esv.org/docs/passage-html/.

The YouVersion adapter recognizes ESV if it appears in the app key's authorized
catalog, but the reader intentionally remains on Crossway until access and actual
ESV `wj` output can be verified. Live checks returned ESV in `missing` and HTTP
403 for `version=ESV&ref=Matthew%205`. The signed-in YouVersion licensing dashboard
showed all available licenses accepted, and its public developer Bible directory
returned no result for English Standard. Consumer Bible App availability does not
imply availability through the developer Platform.

To complete the cutover:

1. Obtain an authorized ESV red-letter source from Crossway or YouVersion. Ask
   whether Crossway can supply speech markers with its passage API, or whether
   ESV can be added to the YouVersion Platform catalog for Big Screen Bible.
2. Verify actual ESV words-of-Jesus spans, including mixed narration/dialogue,
   before changing passage routing. Do not reuse another version's offsets.
3. Route ESV passages to the approved source, preserve provider attribution and
   Crossway ESV search, then validate Reader, Parallel, Focus, Big Screen and print.

### Remote Bible behavior

- ESV search requests use Crossway's server-side passage search endpoint through the `esv-passage` Edge Function. Quoted searches are sent as exact phrase searches.
- The function calls `GET /v1/bibles?language=eng&include-full-details=true` and discovers the authorized Bible IDs for NIV, NLT, and NASB 2020 from the API.Bible account.
- Authorized Bible metadata is cached only in Edge Function memory for up to 24 hours. Scripture responses use `Cache-Control: no-store`, so copyrighted text is not placed in a shared or persistent application cache.
- Chapter requests use API.Bible JSON output with notes and chapter numbers disabled. Section headings are kept as display metadata, while formatting markers are removed and the returned verse wording is retained.
- Search requests use API.Bible's server-side search endpoint through the same Edge Function proxy. Quoted searches are filtered to exact phrase matches before results are returned to the browser.
- API.Bible currently limits passage responses to 200 verses. Big Screen Bible requests one chapter at a time, so even Psalm 119 remains below that limit.
- API.Bible FUMS view tokens are forwarded to the browser and reported through the official FUMS web tracker.
- Copyright text returned by API.Bible is displayed with the passage in Reader, Parallel Study, print, and Big Screen Mode.
- API.Bible Scripture text must not be used for AI training, embeddings, LLM fine-tuning, generated paraphrases, or similar derivative model workflows.
- YouVersion Platform requests use the `youversion-passage` Edge Function and the `X-YVP-App-Key` header server-side. The function discovers the authorized AMP and NIrV Bible IDs from `GET /v1/bibles?language_ranges[]=en` and caches only Bible metadata in Edge Function memory for up to 24 hours.
- AMP and NIrV chapter requests use one whole-chapter YouVersion HTML passage request with notes disabled. The function splits the provider's verse milestones, strips unsupported markup, and preserves paragraph starts, section headings, poetic line breaks, and source `wj` spans as display metadata. Scripture responses use `Cache-Control: no-store`.
- Red-letter annotations remain translation-specific. The authorized AMP payload currently supplies `wj` spans, while sampled NIrV payloads do not; NIrV therefore remains normal text rather than borrowing another translation's editorial speaker boundaries.
- YouVersion's public REST docs do not currently list a Bible search endpoint, so AMP and NIrV are not included in global remote-provider search yet.
- Copyright text returned by YouVersion metadata is displayed with AMP and NIrV passages in Reader, Parallel Study, print, and Big Screen Mode.

To inspect which approved editions the function discovered after deployment:

```text
https://YOUR_PROJECT.supabase.co/functions/v1/api-bible-passage?action=bibles
https://YOUR_PROJECT.supabase.co/functions/v1/youversion-passage?action=bibles
```

Send the public Supabase publishable/anon key in the `apikey` and bearer authorization headers, just as the website does. These responses contain Bible IDs and metadata, never `API_BIBLE_KEY` or `YOUVERSION_APP_KEY`.

The website only contains the public Supabase publishable/anon key. Provider secrets stay in Supabase and are never committed to GitHub or exposed in browser code.

### Audio Bible

The `bible-audio` function uses the existing ESV and YouVersion secrets. The reader sends the project publishable key in the `apikey` header, which the function checks against Supabase’s `SUPABASE_PUBLISHABLE_KEYS`. This public key identifies the app and does not authenticate individual readers.

Request a single chapter with `GET /functions/v1/bible-audio?version=NIV&ref=John%204`. Supported versions are ESV, NIV, NASB1995, NASB2020 and BSB (Barry Hays). For multi-recording YouVersion editions, pass the selected stable ID as `recording`. Each call resolves a fresh provider route ID. Keep playback links temporary and private. Do not log or persist them. Crossway supplies audio without verse times, so the reader estimates ESV verse positions.

Run `deno test --allow-env supabase/functions/bible-audio/handler.test.ts` for mocked provider checks and `node scripts/audio-bible.test.mjs` for reader checks.

### Semantic Bible search

Natural questions use a hybrid search path: the existing local/provider search continues to run, while `semantic-bible-search` generates a query embedding with Supabase Edge Runtime's built-in English `gte-small` model and retrieves related passages from `public.bsb_semantic_passages` through pgvector.

The semantic corpus is deliberately limited to the bundled World English Bible (WEB). Never index, embed, upload, paraphrase, or otherwise send API.Bible, ESV API, or YouVersion provider text through this semantic pipeline. Once a reference is found, the normal reader may display that reference in the user's selected licensed translation through its existing provider.

`supabase/schema.sql` enables the `vector` extension, creates the 384-dimensional HNSW-backed passage table, and creates the service-role-only similarity RPC. The table has Row Level Security enabled and grants no direct access to browser roles. The public Edge Function returns only bounded search results and uses `Cache-Control: no-store`; indexing operations additionally require a Supabase server secret.

Generate and check the deterministic corpus without contacting Supabase:

```bash
npm run semantic:corpus -- --book Genesis
npm run test:search
```

For the Genesis pilot, create or copy a secret key from **Supabase Dashboard → Settings → API Keys → Publishable and secret API keys**. Put it in the current shell only, run the importer, and then unset it. The legacy service-role key also remains supported. Never put either credential in `assets/supabase-config.js`, a committed `.env` file, terminal output, or GitHub Actions.

```bash
export SUPABASE_SECRET_KEY=YOUR_SECRET_KEY
npm run semantic:index:genesis
unset SUPABASE_SECRET_KEY
```

After the Genesis pilot is verified, populate the complete WEB corpus and rerun the quality evaluation:

```bash
export SUPABASE_SECRET_KEY=YOUR_SECRET_KEY
npm run semantic:index:all
unset SUPABASE_SECRET_KEY
npm run semantic:evaluate
```

The importer uploads at most eight chunks per request, records a deterministic corpus version, and prunes stale chunks only after a complete scoped run succeeds. If semantic search is unavailable or has not yet been populated, the website silently retains the existing local question-aware results.

### Verse of the Day RSS behavior

- The `verse-of-the-day` Edge Function fetches `https://feeds.feedburner.com/hl-devos-votd` server-side.
- It parses the newest RSS item and keeps only the reference, first verse paragraph, publication time, and original VerseoftheDay.com item URL.
- The daily result is cached in `public.bsb_verse_of_day_cache`. A new cache day begins at 2:00 a.m. `America/Chicago`, matching the feed's publication boundary.
- The cache table has Row Level Security enabled with no public policies. Only the Edge Function service role reads or writes it.
- A failed daily refresh is cached as a failure for that date, and the website uses its existing local curated verse rotation instead.
- The website never requests or scrapes the linked VerseoftheDay.com webpage.

## 8. Daily and social push notifications

Notifications use the browser Push API, the root `push-sw.js` service worker, two Supabase Edge Functions, and the private `public.bsb_push_subscriptions` and `public.bsb_push_events` tables created by `supabase/schema.sql`.

Each subscribed browser can choose its own morning time and optional evening time. The browser sends its IANA timezone, so reminders follow local time and daylight-saving changes. The sender suppresses the evening notification when that subscription has recorded an app open during the same local day. The defaults are 7:00 a.m. and 6:00 p.m.

The optional daily reading plan reminder uses the device’s local time and works independently of account status and reading progress. It is off by default. Signed-in readers can opt in to six group alerts per account on each device. These cover invitations, reflections, replies, prayer requests, answered prayers and encouragement. The sender checks `bsb_plan_push_allowed` with service role access after claiming an event. Messages omit names and group content. Opening an alert checks membership again before showing the group. The existing cron job handles the new schedules and retries.

When a subscribed person is signed in, the device subscription is linked to that Supabase user ID. The person can independently turn off notifications for friend requests, incoming game-room invitations, and joined-room replies. Database triggers create one private delivery event per invitee and one reply event per person who joins. The initiating signed-in browser asks the sender to deliver immediately, while the existing cron invocation retries pending events if that request is interrupted. Social notification links open the relevant Friend Requests or Game Challenges area after authentication and data loading.

On account switching or sign-out, the app unlinks the device from the outgoing account before changing the active session. The daily reminder subscription can remain enabled without an account. If the secure unlink request fails, the browser subscription is turned off locally rather than leaving social notifications connected to the outgoing account.

### Generate and store Web Push secrets

Generate one VAPID key pair. Keep the private key secret and reuse this pair; replacing it invalidates existing browser subscriptions.

```bash
npx web-push generate-vapid-keys --json
openssl rand -hex 32
```

The first command prints a public and private VAPID key. The second command prints a separate random value for `PUSH_CRON_SECRET`. Store them as Supabase Edge Function secrets:

```bash
supabase secrets set \
  WEB_PUSH_VAPID_PUBLIC_KEY=YOUR_PUBLIC_VAPID_KEY \
  WEB_PUSH_VAPID_PRIVATE_KEY=YOUR_PRIVATE_VAPID_KEY \
  WEB_PUSH_SUBJECT=mailto:support@bigscreenbible.com \
  PUSH_CRON_SECRET=YOUR_RANDOM_CRON_SECRET
```

Never place the VAPID private key or cron secret in `assets/supabase-config.js`, GitHub Actions variables, or committed files. The public VAPID key is returned to supported browsers by `push-subscriptions` only when the user opts in.

### Schedule the sender

Enable Supabase Cron and `pg_net`, then store the sender URL and the same cron secret in Vault. Replace the placeholder before running this SQL in the Supabase SQL Editor:

```sql
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

select vault.create_secret(
  'https://yyldnatfhzobyeqnvqjv.supabase.co/functions/v1/send-push-notifications',
  'bsb_push_sender_url'
);

select vault.create_secret(
  'YOUR_RANDOM_CRON_SECRET',
  'bsb_push_cron_secret'
);

select cron.schedule(
  'bsb-send-daily-push',
  '*/5 * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'bsb_push_sender_url'),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-push-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'bsb_push_cron_secret')
    ),
    body := '{}'::jsonb
  );
  $$
);
```

The cron wakes the sender for both daily schedules and retryable social events. Each subscription’s user-selected local times determine whether a daily reminder is sent. The sender claims each local delivery date or social event before sending so overlapping calls do not duplicate a notification, and expired browser subscriptions are removed after a `404` or `410` response from the push service. Completed social delivery events are removed after 30 days.

### Platform boundary

This implementation covers supported desktop browsers, Android browsers, and installed web apps. On iPhone and iPad, Web Push requires the website to be added to the Home Screen before notification permission can be granted. The Capacitor App Store wrappers need a separate native APNs/FCM integration; unsupported web views show an explanatory message instead of an enable control.


## Native Google sign-in (iOS and Android)

In Authentication → URL Configuration → Redirect URLs, add this exact URL:

```text
com.bigscreenbible.app://auth/callback
```

Keep the existing website URLs and Site URL. This is a Supabase redirect allowlist
entry; Google's authorized redirect remains the Supabase `/auth/v1/callback` URL.
Do not add the app scheme as a Google web-client redirect.

Native clients use PKCE. The reader obtains the authorization URL without leaving
its WebView, opens an iOS `ASWebAuthenticationSession` or Android Auth Tab (with
Custom Tabs fallback), and exchanges the returned code in the original reader.
The browser sheet owns Google credentials; no embedded-WebView user-agent bypass
or token-bearing callback is used. Website sign-in keeps its existing redirect.
Older native shells display an app-update message instead of starting a broken
flow. If Android terminates the app during sign-in, reopen it and retry; a stale
callback is ignored rather than accepted without the originating request.

After deploying the web changes, run `npm run cap:sync` and rebuild/install both
native apps. A website-only deployment cannot add the native auth bridges.
Validate Google success, cancel/back, account selection, and return to the same
reader on physical iOS and Android devices. Also check Android with a browser
that uses the Custom Tabs fallback. Automated coverage: `npm run test:native-auth`
and `npm run test:accounts`.

## Sign in with Apple

See [APPLE_SIGN_IN_SETUP.md](./APPLE_SIGN_IN_SETUP.md) for native iOS capability, website Services ID, exact callback URLs, provider configuration, and secret rotation.

## Account deletion

See [ACCOUNT_DELETION_SETUP.md](./ACCOUNT_DELETION_SETUP.md) for the deployed deletion endpoint, server-only Apple secrets, confirmation flow, and verification steps.

### Moderator account management

Apply `supabase/migrations/20261107181444_moderation_accounts.sql`, then redeploy
`supabase/functions/moderation/index.ts` before publishing the updated moderation
page and assets. The new service-only RPC reuses the live moderator session and
15-minute TOTP verification checks. No additional browser secrets are required.

The **User accounts** section searches email, public profile name/username, and
user ID, with 25 accounts per page. It supports password reset emails and permanent
Auth account deletion independently of reports. Both require a note; deletion
also requires typing only `DELETE` and a final confirmation naming the account.
The browser binds this confirmation to the selected user ID using the existing
server request format; no database or Edge Function change is needed. Moderator accounts,
including the current operator, cannot be changed here. Reset redirects always
use `https://bigscreenbible.com/`, matching the app's password recovery flow.

Account action attempts and outcomes are retained in private `bsb_account_history`
without foreign keys to deleted users. A `requested` record means the operation
may have been interrupted: check Auth before retrying. The endpoint enforces a
one-minute interval per target/action. Deletion revokes refresh sessions and
removes notification subscriptions before calling the Auth Admin API; already
issued access JWTs expire normally. If Auth deletion fails (for example because
of owned Storage objects), those sessions/subscriptions remain removed and the
page reports the failure. Provider authorization at Apple/Google is separate.
No real account deletion or reset email is needed for deployment verification.

The moderation workspace uses the reader's saved appearance and material settings.
`assets/moderation-theme.css` is derived from the reader palette; regenerate it
with `node scripts/build-moderation-theme.mjs` whenever reader palettes change.
The moderation test command checks that these palettes stay synchronized.
