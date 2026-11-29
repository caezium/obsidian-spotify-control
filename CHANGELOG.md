# Changelog

## 0.8.0

Changes since 0.7.4:

- A compact player that follows Obsidian's theme, with more space around transport controls, a separate device and volume row, and secondary actions in menus. The larger artwork layout remains optional.
- Direct Play, Queue and Pin actions in search. Enter plays; Shift+Enter queues without closing the search.
- Up to 30 local pins and 12 recent choices, including Spotify links added manually. Logout clears these account-specific shortcuts.
- Optional library permissions and a liked-song button. Failed lookups stay unknown and can be retried without changing the library.
- Optional desktop playback through Spotify Soloist, using a separately installed official executable and each user's personal key. Includes encrypted key storage, account verification, muted startup, event reconnection and process cleanup. Web API controls and catalog access remain available.
- Capture actions grouped beside the player panels. Insertion from reading mode now switches the target note to editing mode and saves the change; generated blocks preserve surrounding Markdown.
- Immediate play/pause feedback and pending queue additions, with recovery after rejected requests.
- Account changes discard stale Soloist verification results. Logout clears credentials even when local cleanup fails, ignores late OAuth responses and waits for the player to exit before deleting pairing files.
- Full podcast descriptions and publication dates remain available while Soloist handles playback.

Validation: 92 automated tests, lint, TypeScript checks and production build. Real Spotify playback was tested silently in a separate Obsidian vault. Fresh Soloist pairing and restart recovery passed with macOS build 1.4.0.23. Physical Windows, Linux and mobile devices, and audible output quality, remain untested.
