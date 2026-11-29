# Spotify Control

<img src="https://img.shields.io/badge/dynamic/json?logo=obsidian&color=%23483699&label=downloads&query=%24%5B%22spotify-control%22%5D.downloads&url=https%3A%2F%2Fraw.githubusercontent.com%2Fobsidianmd%2Fobsidian-releases%2Fmaster%2Fcommunity-plugin-stats.json&style=for-the-badge" alt="Obsidian Downloads">

Control Spotify from inside Obsidian. A now-playing sidebar with compact mode, visible transport controls, time-synced lyrics, queue, search, local pins, liked songs, and track/lyrics capture. Optional Soloist support adds local desktop playback.

Spotify Development Mode now requires the developer-app owner to have an active **Spotify Premium** subscription. Playback control also requires Premium. A Free account can use display and capture features only when it has been allowlisted on somebody else's Premium-owned development app; Spotify limits each development app to five authorized users.

Version **0.8.0** adds the compact player, pins, liked-song controls and optional Soloist integration described below. See [the changelog](CHANGELOG.md) for the changes since 0.7.4.

## The player

The default layout keeps the track and heart together, playback controls visible, and the device picker and volume on separate rows. It follows Obsidian's theme and leaves space between controls. **Lyrics** and **Queue** open below the player, so switching panels doesn't move the playback buttons. For a larger album cover, turn off **Compact player** in the options menu.

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/player.png" width="300" alt="Compact player showing a real Spotify track" /><br />Compact player</td>
    <td align="center"><img src="docs/screenshots/queue.png" width="300" alt="Real Spotify playlist queue below the compact player" /><br />Playlist queue</td>
  </tr>
</table>

<details>
<summary>Optional larger artwork layout</summary>
<img src="docs/screenshots/expanded-player.png" width="300" alt="Larger artwork layout showing Frank Ocean with real Spotify metadata" />
</details>

These screenshots use real Spotify metadata and the desktop app in a separate test vault. Playback was muted during testing.

## Everyday use

1. **Find and play music.** Open the sidebar with its ribbon icon or the **Open Spotify sidebar** command. Choose **Find music**, search for a track, album, playlist, show or episode, then press **Enter** to play. The selected or hovered result exposes Play, Queue and Pin actions; **Shift+Enter** queues a song or episode without closing search. Touch devices show the actions without requiring hover.
2. **Keep music close.** Pin a search result, then open **More music options (⋯) → Pins and recent** to play it again. Expand **Pin a Spotify link** to add a URL and a name. Up to 30 pins and 12 recent choices are stored in this vault; recents contain music started through this plugin, not your complete Spotify listening history. Pins don't change your Spotify library, and logging out clears pins and recents.
3. **Save liked songs.** Click the heart beside the current song. On first use, **Connect library** asks Spotify for the additional library permissions. Once connected, the heart shows the saved state and lets you add or remove the song. If a lookup fails, a question-mark button offers **Retry liked-song status**; retrying checks Spotify without changing your library. The player also retries after a short delay. Library access is optional; ordinary playback doesn't need it.
4. **Use lyrics and the queue.** Open **Lyrics** for synchronized lyrics from [LRCLIB](https://lrclib.net). The current line is highlighted; clicking a timed line seeks Spotify. Plain lyrics are shown when timestamps aren't available. Open **Queue** for upcoming songs and episodes; selecting a track in the current playlist or album keeps that context. New additions show **Adding…** until the request settles, and rejected additions disappear.
5. **Capture into your writing.** Open **Capture** beside the panel tabs to insert the current song into a note, create or reopen its song note, insert or copy lyrics, or export lyrics to a file. These actions are also available as commands and hotkeys. Song-note paths, names and content are configurable. Insertion switches reading mode to editing mode so the change is saved, and generated blocks stay separated from surrounding Markdown.
6. **Choose where it plays.** Use the device row to select a Spotify Connect device. Seek, volume, shuffle and repeat work on the active device. Play/pause gives immediate feedback while Spotify responds and restores the previous state if the request fails. Optional Soloist setup is described below.

<img src="docs/screenshots/search.png" width="700" alt="Spotify search with direct Play, Queue and Pin actions and keyboard hints" />

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/pins.png" width="360" alt="Pinned songs and playlists, recently used music and a collapsed link form" /><br />Pins and recent choices</td>
    <td align="center"><img src="docs/screenshots/settings.png" width="360" alt="Playback settings with optional Soloist setup" /><br />Playback settings</td>
  </tr>
</table>

### Notes and lyrics files

Capture templates support `{{name}}`, `{{artist}}`, `{{album}}`, `{{url}}`, `{{uri}}`, `{{lyrics}}` and `{{lrc}}`, plus `{{show}}` and `{{publisher}}` for podcasts. The original synchronized LRCLIB payload is exported as `.lrc`; tracks with plain lyrics only use `.txt`. Lyrics availability depends on LRCLIB's coverage.

<img src="docs/screenshots/capture.png" width="900" alt="A song note created by Capture beside the live Spotify sidebar in the test vault" />

The **Play Spotify URI/URL under cursor** command also accepts Spotify links inside a note, including share tokens and locale prefixes. **Open Spotify Web Player** opens the web player in your external browser, or an Obsidian tab for its interface only; Obsidian doesn't bundle the Widevine DRM required for browser playback.

## Podcast support

When a Spotify podcast episode is playing the sidebar adapts:

- Title → episode name; "artist" row → show name; "album" row → release date + remaining time (e.g., `Oct 24, 2025  •  50 min 44 sec left`).
- Album art uses the episode image (falls back to show art).
- Transport row reveals **−15s** and **+15s** seek buttons around prev/play/next.
- The **About** panel replaces Lyrics and auto-opens with the episode description ("show notes") on each new episode. Click **About** to close — it stays closed for the rest of that episode.
- Search finds podcasts and individual episodes; insert-into-note has `{{show}}` and `{{publisher}}` template variables.

Podcast descriptions and publication dates come from the Web API even when Soloist handles playback, so the About panel retains the complete episode information.

<img src="docs/screenshots/podcast.png" width="300" alt="A real Freakonomics Radio episode with its About description in the Soloist player" />

**Not available** (Spotify Web API limitations, not a plugin design choice): transcripts, auto-generated chapters, variable playback speed (1×/1.5×/2×), and sleep timer. These are exposed only by Spotify's own clients via private endpoints we don't have access to. If you find yourself wanting them, use the Spotify app for the listening session itself; the sidebar still shows what's playing.

## Mobile (preview)

The plugin runs on Obsidian mobile (iOS + Android) with `isDesktopOnly: false`. It's tagged "preview" rather than full support because the development cycle is primarily desktop and not every interaction has been validated on a phone. Known differences from desktop:

- **Soloist is unavailable on mobile.** Use the Web API connection to control an existing Spotify device.
- **Hover-reveal controls are hidden in settings** and force-off in the sidebar. Touch screens have no hover, so the on-art overlay would be unreachable. The always-visible transport row carries the controls instead.
- **Tokens are stored in plaintext** in `data.json`. Desktop uses Electron's `safeStorage` (OS keychain on macOS, libsecret on Linux, DPAPI on Windows), which doesn't exist on mobile. The plugin warns about this on first load and on the settings screen.
- **OAuth flow** goes through Obsidian's `obsidian://spotify-control/auth` protocol handler, same as desktop — your phone's default browser opens Spotify's auth page, you approve, the redirect bounces back into Obsidian.

If anything misbehaves on mobile (layout, auth callback, missing UI elements), please file an issue with your phone model + Obsidian version.

## Setup (one-time)

1. Sign in to the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard) with the Premium account that will own the app, then create an app. Select **Web API** if Spotify asks which APIs you plan to use.
2. In the app settings, add this exact **Redirect URI**:

   ```
   obsidian://spotify-control/auth
   ```

3. Copy the **Client ID** from your app's main page. **No Client Secret needed** — this plugin uses PKCE.
4. If you will connect a Spotify account other than the app owner, open the app's **Settings → Users Management** page and add that account's name and Spotify email. Development Mode allows up to five authorized users.
5. In Obsidian → Settings → Community plugins, enable **Spotify Control**.
6. Open the Spotify Control settings tab, paste the Client ID, and click **Log in**. Your browser will open Spotify's authorization page; after approving, it redirects to `obsidian://spotify-control/auth` and back into Obsidian.

The first time you control playback after starting cold, the plugin auto-transfers playback to the first available device (so you don't need to manually pick one).

### Stuck on the OTP or verification page?

The plugin does not generate, receive, or validate an OTP. That page belongs to Spotify account authentication, so first verify that the address is on `accounts.spotify.com`, then use the delivery method Spotify names on the page. If Spotify offers another verification or account-recovery method, use that; if it rate-limits more attempts, wait for the cooldown it shows. Never post the code in an issue or screenshot.

If the code is accepted but Spotify Control still does not connect:

- A successful browser login followed by Spotify `403` responses usually means the exact account is not listed under the app's **Settings → Users Management** page.
- If the browser never returns to Obsidian, confirm the redirect URI is exactly `obsidian://spotify-control/auth`, allow the browser to open Obsidian, then click **Log in** again. The callback must finish while that login attempt is still pending.
- If Spotify reports that the app is unavailable or the dashboard will not let you create it, confirm that the app owner still has an active Premium subscription.
- If Spotify Control asks you to reconnect after months of working normally, log in again. Spotify refresh tokens now expire after six months, and the plugin clears the expired token instead of retrying forever.
- A `429` with `QUOTA_EXCEEDED` is Spotify's shared Development Mode quota, not a bad OTP. Close duplicate Spotify sidebars or increase the poll interval, then try again later.

If these steps do not match the page you see, open an issue with the page URL, Obsidian version, platform, and exact error text — with all codes, tokens, emails, and Client IDs redacted.

## Current Spotify Development Mode limits

- The app owner needs active Premium, and each client ID can authorize at most five users.
- Spotify allows up to 25 client IDs per developer account, but all of those apps now share one Development Mode quota.
- Refresh tokens expire after six months. Spotify Control already treats the resulting `invalid_grant` as a clean re-login instead of a permanent refresh loop.
- Spotify still supports PKCE and custom redirect schemes such as this plugin's `obsidian://` callback, so no Client Secret or localhost callback is needed.
- Spotify reduced search responses to at most 10 items per type. Spotify Control requests five and clamps future requests to the supported range.

Spotify documents these changes in its [February 2026 migration guide](https://developer.spotify.com/documentation/web-api/tutorials/february-2026-migration-guide), [June refresh-token update](https://developer.spotify.com/blog/2026-06-18-refresh-token-expiration), and [July quota update](https://developer.spotify.com/blog/2026-07-23-web-api-quota-updates).

## Optional desktop playback with Soloist

Soloist **augments** the Web API connection. It supplies a local Spotify Connect player and event-driven playback state. Search, library access, other devices, full podcast metadata, podcast queue additions, and starting a collection at a particular offset still use the Web API. The local player must appear in the signed-in account's device list before the plugin sends local controls. Switching accounts immediately invalidates that verification.

1. Connect Spotify with the existing Client ID / PKCE setup.
2. Download the official executable from [Spotify's downloads page](https://developer.spotify.com/documentation/soloist/reference/downloads-and-updates) and extract it. The plugin does not bundle or download Spotify's binary.
3. Open **More music options → Playback settings**, expand **Setup and credentials**, enter the absolute executable path, and paste your personal key from [the Soloist dashboard](https://developer.spotify.com/dashboard/soloist). This key is separate from your Web API Client ID.
4. Choose **Start Soloist**, then select the exact `Obsidian Soloist (…)` name in Spotify's desktop app using the same account. Setup verifies that account before enabling local controls.
5. Soloist starts at **zero volume**. Raise its volume when you want to listen. The device picker labels the verified device **This computer · Soloist**.

You can reuse your own personal Soloist key from another client, including Spotifast; you don't need a new key for this plugin. Spotify's [authentication guide](https://developer.spotify.com/documentation/soloist/concepts/authentication) distinguishes that personal key from the Connect pairing stored by each installation. Each user needs their own key. The plugin doesn't automatically import another app's key or pairing.

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/soloist-player.png" width="300" alt="Needed Me playing locally through a freshly paired Soloist device at zero volume" /><br />Local Soloist playback</td>
    <td align="center"><img src="docs/screenshots/soloist-queue.png" width="300" alt="Frank Ocean playlist and queue playing through Soloist" /><br />Soloist playlist queue</td>
  </tr>
</table>

Soloist requires Premium and an official build for your platform. It is unavailable on mobile and Intel Macs. The Web API connection remains available on those platforms. Spotify's builds expire; the plugin displays the version, warns when it can identify an approaching expiry, and reports exit code 10 as an expired build. Download a fresh build from Spotify, replace the executable, then restart it. Automatic installation/update is not included. Fresh setup and session restoration were verified on macOS with **1.4.0.23**. If the device stays unavailable, use the current official build, restart Soloist and reopen Spotify's device picker on the same local network.

The plugin binds the local API to `127.0.0.1` on a random port, keeps its session/cache under `~/.spotify-control/soloist/<vault-id>/` outside the vault, and encrypts the personal key with Electron's OS storage when available. Without OS encryption, the key stays in memory for the current session. It reconnects a dropped event stream with bounded retries, never replays an uncertain command, and terminates its child on stop, logout, plugin unload, or window reload. **Forget** under **Setup and credentials** waits for the child to exit before removing this plugin's local key, pairing, and cache. Logout clears the account even if local file cleanup fails, and reports how to retry cleanup. A process crash requires an explicit restart in playback settings.

The integration follows the documented [Soloist WebSocket protocol](https://developer.spotify.com/documentation/soloist/reference/websocket-api). Its separate event/request connections, account verification, and Web API fallback were informed by [Spotifast's open-source integration](https://spotifast.rocks/soloist/); the TypeScript implementation here is independent. No Spotify executable or Spotifast source is included.

## Commands (hotkey-bindable in Settings → Hotkeys)

- Open Spotify sidebar
- Open Spotify Web Player
- Play / pause
- Next track / Previous track
- Volume up (+10%) / Volume down (−10%)
- Toggle shuffle
- Toggle lyrics view
- Search Spotify…
- Play Spotify URI/URL under cursor
- Insert now-playing into note
- Create note from now playing
- Insert now-playing lyrics into note
- Copy now-playing lyrics
- Save now-playing lyrics file

## Settings

| Setting | What |
|---|---|
| **Listening and local playback → Configure** | Opens compact layout, library access and optional Soloist setup. Also available from the player’s options menu. |
| **Compact player** | On by default. Turn off for larger artwork and optional controls on the cover. |
| **Liked songs** | Connect the additional library permissions when you want to use the heart. |
| **Soloist executable path / personal key** | Under **Playback settings → Setup and credentials**. Start/stop the player from this modal; **Forget** removes its local pairing, key and cache. |
| **Start with Obsidian** | Starts configured Soloist after Spotify authentication is restored. Off by default. |
| **Spotify Client ID** | From your Spotify Developer Dashboard |
| **Account** | Log in / Re-login / Log out |
| **Reveal controls on album art hover** | Optional in the larger artwork layout on desktop. Compact mode always keeps playback controls visible. |
| **Show lyrics button** | Enables the lyrics toggle. Default on. |
| **Show queue button** | Enables the queue toggle. Default on. |
| **Lyrics + queue panel position** | Choose below or in place of the artwork in the larger layout. Compact mode keeps panels below the controls. |
| **Progress bar on album art** | In the larger layout, puts a clickable progress line on the cover and hides the separate seek row. Default off. |
| **Volume button on album art** | In the larger layout, puts a volume popover on the cover and hides the separate volume row. Default off. |
| **Sidebar poll interval (ms)** | How often to refresh playback state. Default 3000. |
| **Insert-now-playing template** | Template for inserting track metadata into the active note |
| **Now-playing note folder** | Destination for song notes; missing folders are created automatically |
| **Now-playing note filename** | Filename template shared by song notes and exported lyrics |
| **Now-playing note template** | Full Markdown body used when creating a song note |
| **Lyrics insert template** | Template for inserting lyrics into the active note |
| **Lyrics export folder** | Destination for `.lrc` and plain-text lyrics files |
| **Spotify Web Player → Open in** | External browser (recommended) or Obsidian tab (UI only) |

## Architecture

```
src/
├── main.ts              Plugin entry, settings tab, lifecycle
├── auth.ts              PKCE OAuth + token refresh (deduped + backoff retry)
├── api.ts               Direct requestUrl wrapper for Spotify Web API
├── playback-api.ts      Routes supported local controls to Soloist
├── soloist.ts           Desktop process, account verification and private session
├── soloist-protocol.ts  WebSocket commands, events and state conversion
├── player-tools.ts      Options, heart, Capture, pins and recents
├── quick-access.ts      Pin and recent-choice validation
├── listening-settings.ts Compact layout, library and Soloist setup
├── playback-intent.ts   Immediate playback feedback and reconciliation
├── view.ts              Now-playing sidebar (ItemView)
├── search.ts            Spotify search modal (SuggestModal)
├── commands.ts          Transport and navigation commands
├── capture-commands.ts  Note, clipboard, and lyrics-file commands
├── capture.ts           Pure note paths, metadata templates, and lyrics export
├── lyrics.ts            LRC parsing + LyricsService (pure, no Obsidian deps)
├── lyrics-fetcher.ts    Obsidian requestUrl bridge for LyricsService
├── queue.ts             Queue snapshot + cache (pure)
├── queue-fetcher.ts     Obsidian requestUrl bridge for QueueService
├── secure-storage.ts    OAuth tokens via Electron safeStorage, plaintext fallback
├── util.ts              Pure helpers (formatTime, parseSpotifyResource, PKCE primitives, template)
└── types.ts             Settings shape + scopes + redirect URI

tests/
├── capture.test.ts      Now-playing metadata, paths, and lyrics export
├── listening.test.ts    Pins, recents and playback intent
├── playback-api.test.ts Soloist/Web API routing
├── soloist.test.ts      Real loopback WebSocket and child-process fixtures
├── vault/               Isolated Obsidian UI and live-check helpers
├── lyrics.test.ts       LRC parsing + LyricsService
├── queue.test.ts        Queue snapshot normalization and cache
├── spotify-compat.test.ts OAuth and Spotify platform compatibility
└── util.test.ts         Tests for the pure helpers
```

## Token storage

OAuth tokens are encrypted at rest when possible:

- **macOS, Windows, modern Linux**: tokens stored in `data.json` encrypted via Electron's `safeStorage` (uses Keychain / DPAPI / kwallet under the hood). Settings tab shows `🔒 Tokens encrypted via OS keychain.`
- **If keychain is unavailable** (e.g. headless Linux, certain Electron builds): tokens stored as plaintext with a one-time Notice and `⚠️` indicator in settings.

Either way, `data.json` is in the plugin's local folder. **Don't commit it** if you sync your vault to a public git repo — the included `.gitignore` excludes `data.json` from version control. If you use Obsidian Sync or iCloud, encrypted tokens travel with your vault but are bound to your OS keychain (won't decrypt on a different machine — you'd just re-login).

## Performance

The Web API sidebar refreshes every three seconds by default. It uses chained timeouts so slow requests don't accumulate, caches device and queue responses, prefetches lyrics and upcoming artwork, and pauses sidebar polling when the window is hidden. A running Soloist process continues receiving its local events independently of that sidebar polling.

The Web API uses Obsidian's `requestUrl`; no Spotify JavaScript SDK is bundled. Soloist is a separately installed executable.

## What's intentionally missing

**Smart Shuffle.** Spotify's "Smart Shuffle" mode is exposed only via their private API — the public Web API has no endpoint to read or toggle it. If you've enabled Smart Shuffle in the desktop app, it affects the queue order you receive, but this plugin can't read or change the state.

**Browser playback inside Obsidian.** Optional Soloist support provides local desktop playback without a browser player. The Spotify Web Playback SDK requires Widevine DRM, which Obsidian's Electron build doesn't bundle. The "Open Spotify Web Player → Obsidian tab" mode loads the UI but audio won't play in-tab. Use the external-browser mode (or the desktop app, or your phone) — the plugin controls whichever device is active.

## Development and verification

```bash
npm ci
npm test
npm run lint
npm run build
```

Use `npm run dev` for a watched build. Reload Spotify Control after source changes; a full Obsidian window reload also reloads the plugin. Build and install into a separate development vault rather than a personal vault.

### Simulated, silent tests

`node tests/vault/build.mjs` installs a fixture build into **Spotify Control Test Vault** alongside this checkout. It replaces all plugin HTTP responses, blocks browser/media playback, permits only a fake Soloist executable containing no audio code, and refuses to load in another vault. The Soloist tests exercise actual child processes and loopback WebSockets with simulated Spotify responses. This fixture build is separate from the production `main.js`.

### Live desktop verification

The production bundle was also exercised in the separate test vault against a real Spotify account and Spotify's macOS desktop app, with playback muted. Tests checked advancing playback independently through the desktop app, play/pause, search and keyboard actions, queue additions, playlist playback, saved-song changes with restoration, seeking and timed-lyric seeking. Capture regression checks also verified that insertion is saved to disk from both reading and editing modes and survives switching modes. The screenshots above come from that live session. Existing OAuth access was held only in memory during the test; account credentials aren't included in the screenshots or build.

Real Soloist playback was also verified with Spotify's official **1.4.0.6** macOS build and an existing personal key. Tests covered advancing playback, player buttons, seek, queue additions, playlist playback and selection, shuffle, repeat, volume, event reconnection, process shutdown and restoration of the encrypted key and saved session. Spotify's Web API independently confirmed the local device and playback state. System audio stayed muted; volume changes were tested while paused.

**Fresh Connect pairing is now verified.** A second session used an empty profile and the current official **1.4.0.23** macOS build, paired directly through Spotify, and confirmed the new device through the Web API. Muted playback, player controls, session restoration across restarts, complete podcast metadata and liked-song error recovery passed. Earlier attempts briefly authenticated and disconnected; retrying with the current build completed pairing. The earlier 1.4.0.6 tests used a temporary copy of an existing Spotifast pairing, which was removed afterward; the fresh test did not copy it. The original Spotifast files were unchanged.

The final release checks include **92 automated tests**, lint, type checking and the production build. They cover stale account-verification responses, cleanup failures, late OAuth responses after logout, shutdown ordering, episode metadata and liked-song retry behavior. Audible output quality and physical Windows, Linux, Android and iOS devices were not tested; the earlier mobile layout checks used Obsidian's emulator.

The local `artifacts/` directory contains test logs and review evidence. Neither the test vault nor those local artifacts are needed to install the plugin: use `main.js`, `manifest.json` and `styles.css`.

## License

MIT.
