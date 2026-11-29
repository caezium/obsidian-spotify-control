import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';
import { createRequire } from 'node:module';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { WebSocket } from 'ws';
import type { SoloistManager as SoloistType } from '../src/soloist';
import type SpotifyControlPlugin from '../src/main';

const output = resolve('.scguard/test-runtime.cjs');
buildSync({ entryPoints: ['tests/fixtures/runtime-entry.ts'], bundle: true, format: 'cjs', platform: 'node', outfile: output, alias: { obsidian: resolve('tests/fixtures/obsidian-stub.cjs') }, logLevel: 'silent' });
const require = createRequire(import.meta.url);
const { PlaybackApi, SoloistManager, SpotifyAuth, PlayerTools, FileSystemAdapter, Platform, Notice } = require(output);
Object.assign(globalThis, { window: globalThis, WebSocket });
function fixture() {
 const requests: { url: string; method: string; body?: string }[] = [];
 let devices: unknown[] = [];
 Object.assign(globalThis, { __spotifyRequest: async (opts: { url: string; method: string }) => {
  requests.push(opts);
  const json = opts.url.includes('/devices') ? { devices } : opts.url.includes('/library/contains') ? [true] : null;
  return { status: opts.method === 'GET' ? 200 : 204, text: json ? JSON.stringify(json) : '', json };
 } });
 const plugin = { settings: { tokens: { access_token: 'fixture-only' }, soloistPath: resolve('tests/fixtures/soloist.cjs') }, auth: { isAuthed: true }, secure: { encryptionAvailable: false }, queue: { clear() {} }, notifyPlaybackChanged() {}, app: { vault: { adapter: new FileSystemAdapter(mkdtempSync(join(tmpdir(), 'spotify-control-test-'))) } } };
 return { plugin, requests, setDevices: (value: unknown[]) => { devices = value; } };
}

test('playback routing preserves contexts, offsets, episodes, and remote device control', async () => {
 const { plugin, requests } = fixture();
 const local: { command: string; args: unknown }[] = [];
 const soloist = { active: true, command: async (command: string, args: unknown) => { local.push({ command, args }); } };
 const api = new PlaybackApi(plugin, soloist);
 await api.play({ uris: ['spotify:track:abc'] });
 assert.deepEqual(local.pop(), { command: 'play', args: { uri: 'spotify:track:abc' } });
 await api.play({ contextUri: 'spotify:playlist:abc', offset: { uri: 'spotify:track:def' } });
 assert.deepEqual(JSON.parse(requests.at(-1)!.body!), { context_uri: 'spotify:playlist:abc', offset: { uri: 'spotify:track:def' } });
 await api.queue('spotify:episode:abc');
 assert.ok(requests.at(-1)!.url.includes('/me/player/queue'));
 await api.volume(120); assert.deepEqual(local.pop(), { command: 'set_volume', args: { volume: 100 } });
 await api.repeat('track'); assert.deepEqual(local.splice(0), [{ command: 'set_repeat_context', args: { enabled: false } }, { command: 'set_repeat_track', args: { enabled: true } }]);
 soloist.active = false;
 await api.pause(); assert.ok(requests.at(-1)!.url.endsWith('/me/player/pause'));
 await api.search('quiet', ['track']); assert.ok(requests.at(-1)!.url.includes('/search?'));
 await api.isSaved('spotify:track:abc'); assert.ok(requests.at(-1)!.url.includes('/me/library/contains?uris='));
 await api.setSaved('spotify:track:abc', true); assert.equal(requests.at(-1)!.method, 'PUT');
 await api.setSaved('spotify:track:abc', false); assert.equal(requests.at(-1)!.method, 'DELETE');
 rmSync(plugin.app.vault.adapter.getBasePath(), { recursive: true });
});

test('Soloist child lifecycle verifies the account, handles events, and terminates on stop', async (t) => {
 const { plugin, setDevices } = fixture();
 plugin.webApi = { getAvailableDevices: async () => ({ devices: deviceList }) };
 let deviceList: unknown[] = [];
 const manager: SoloistType = new SoloistManager(plugin as unknown as SpotifyControlPlugin);
 t.after(async () => { await manager.forget(); rmSync(plugin.app.vault.adapter.getBasePath(), { recursive: true }); });
 await manager.setKey('silent-fixture-key');
 await manager.start();
 for (let n = 0; n < 100 && !manager.state.loggedIn; n++) await new Promise((r) => setTimeout(r, 20));
 assert.equal(manager.state.loggedIn, true);
 assert.equal(manager.active, false, 'an unverified account cannot control the local player');
 await assert.rejects(manager.command('play'), /verified/);
 deviceList = [{ id: 'verified-local', name: manager.deviceName, is_active: true }];
 setDevices(deviceList);
 await manager.verify();
 assert.equal(manager.active, true);
 assert.equal(manager.state.playback(manager.deviceId)?.device.volume_percent, 0);
 await manager.command('play');
 for (let n = 0; n < 50 && !manager.state.playback(manager.deviceId)?.is_playing; n++) await new Promise((r) => setTimeout(r, 10));
 assert.equal(manager.state.playback(manager.deviceId)?.is_playing, true);
 const queue = await manager.queue(); assert.equal(queue.queue.length, 2);
 await manager.command('pause');
 await manager.stop();
 assert.equal(manager.running, false); assert.equal(manager.active, false); assert.equal(manager.phase, 'off');
});

test('Soloist remains unavailable on mobile without importing or spawning native runtime', async () => {
 const { plugin } = fixture(); const manager = new SoloistManager(plugin);
 Platform.isDesktop = false;
 try { await assert.rejects(manager.start(), /desktop only/); assert.equal(manager.running, false); }
 finally { Platform.isDesktop = true; rmSync(plugin.app.vault.adapter.getBasePath(), { recursive: true }); }
});

function deferred<T>() {
 let resolve!: (value: T) => void;
 const promise = new Promise<T>((done) => { resolve = done; });
 return { promise, resolve };
}
async function until(predicate: () => boolean) {
 for (let n = 0; n < 100; n++) {
  if (predicate()) return;
  await new Promise((done) => setTimeout(done, 10));
 }
 assert.ok(predicate(), 'condition did not settle');
}

test('Soloist rejects an old account verification while the new account is being verified', async (t) => {
 const { plugin } = fixture();
 const oldAccount = deferred<{ devices: { id: string; name: string }[] }>();
 const newAccount = deferred<{ devices: { id: string; name: string }[] }>();
 let requests = 0;
 plugin.webApi = { getAvailableDevices: () => ++requests === 1 ? oldAccount.promise : newAccount.promise };
 const manager = new SoloistManager(plugin);
 t.after(async () => {
  oldAccount.resolve({ devices: [] }); newAccount.resolve({ devices: [] });
  await manager.forget(); rmSync(plugin.app.vault.adapter.getBasePath(), { recursive: true });
 });
 await manager.setKey('silent-fixture-key');
 await manager.start();
 await until(() => requests === 1);
 plugin.settings.tokens = { access_token: 'different-fixture-account' };
 manager.invalidateAccount();
 oldAccount.resolve({ devices: [{ id: 'old-account-device', name: manager.deviceName }] });
 await new Promise((done) => setImmediate(done));
 assert.equal(manager.active, false, 'the previous account must not be reactivated');
 assert.equal(requests, 2, 'the new account must receive its own verification request');
 await manager.verify();
 assert.equal(requests, 2, 'an old completion must not unlock a new pending verification');
 newAccount.resolve({ devices: [] });
 await new Promise((done) => setImmediate(done));
 assert.equal(manager.deviceId, '');
 await assert.rejects(manager.command('play'), /verified/);
});

function authFixture() {
 const plugin = {
  settings: { clientId: 'fixture-client', tokens: { access_token: 'fixture-access', refresh_token: 'fixture-refresh', expires_at: Date.now() + 3600000, expires_in: 3600 }, quickPins: [{ uri: 'fixture-pin' }], quickRecent: [{ uri: 'fixture-recent' }] },
  soloist: { forget: async () => {} },
  saveSettings: async () => { saved.push(plugin.settings.tokens); },
  onAuthChanged: () => { notified.push(plugin.settings.tokens); },
 };
 const saved: unknown[] = [], notified: unknown[] = [];
 Object.assign(globalThis, { __spotifyRequest: async () => ({ status: 204, text: '', json: null }) });
 const auth = new SpotifyAuth(plugin);
 return { plugin, auth, saved, notified };
}

test('logout clears credentials and timers even when Soloist cleanup fails', async (t) => {
 const { plugin, auth, saved, notified } = authFixture();
 t.after(() => auth.onUnload());
 await auth.restore();
 plugin.soloist.forget = async () => { throw Error('fixture permission denied'); };
 await auth.logout();
 assert.equal(auth.isAuthed, false);
 assert.equal(plugin.settings.tokens, null);
 assert.equal(saved.at(-1), null);
 assert.equal(notified.at(-1), null);
 assert.deepEqual(plugin.settings.quickPins, []);
 assert.deepEqual(plugin.settings.quickRecent, []);
 assert.equal(auth.refreshTimer, null);
 assert.ok(Notice.messages.some((message: string) => /Soloist.*(remove|cleanup)|pairing.*remove/i.test(message)), 'cleanup failure must be reported separately');
});

test('an in-flight refresh cannot restore credentials after logout', async (t) => {
 const { plugin, auth } = authFixture();
 t.after(() => auth.onUnload());
 const response = deferred<unknown>();
 let started = false;
 Object.assign(globalThis, { __spotifyRequest: (opts: { url: string }) => {
  if (opts.url.endsWith('/revoke')) return Promise.resolve({ status: 204, text: '', json: null });
  started = true; return response.promise;
 } });
 const refresh = auth.refresh();
 await until(() => started);
 await auth.logout();
 response.resolve({ status: 200, text: '', json: { access_token: 'late-fixture-access', expires_in: 3600 } });
 await refresh;
 assert.equal(plugin.settings.tokens, null);
 assert.equal(auth.refreshTimer, null);
});

test('Soloist keeps full podcast metadata from the Web API while controls stay local', async (t) => {
 const { plugin } = fixture();
 t.after(() => rmSync(plugin.app.vault.adapter.getBasePath(), { recursive: true }));
 const episode = { uri: 'spotify:episode:abc', name: 'A real episode', duration_ms: 100000, description: 'Episode notes', html_description: '<p>Episode notes</p>', release_date: '2026-01-02' };
 const web = { device: { id: 'soloist' }, item: episode, currently_playing_type: 'episode', is_playing: true };
 Object.assign(globalThis, { __spotifyRequest: async () => ({ status: 200, text: JSON.stringify(web), json: web }) });
 const commands: string[] = [];
 const soloist = { active: true, deviceId: 'soloist', state: { playback: () => ({ ...web, item: { uri: episode.uri, name: episode.name, duration_ms: episode.duration_ms } }) }, command: async (command: string) => { commands.push(command); } };
 const api = new PlaybackApi(plugin, soloist);
 const playback = await api.getPlaybackState();
 assert.equal(playback.item.description, episode.description);
 assert.equal(playback.item.html_description, episode.html_description);
 assert.equal(playback.item.release_date, episode.release_date);
 await api.pause();
 assert.deepEqual(commands, ['pause']);
});

// Only Obsidian's DOM extension methods are replaced; the real PlayerTools
// handlers and real async read/write sequence run below.
class TestElement extends EventTarget {
 children: TestElement[] = [];
 attributes = new Map<string, string>();
 classes = new Set<string>();
 disabled = false;
 icon = '';
 createEl(_tag: string, options: { cls?: string; attr?: Record<string, string> } = {}) {
  const element = new TestElement();
  options.cls?.split(' ').forEach((name) => element.classes.add(name));
  for (const [key, value] of Object.entries(options.attr ?? {})) element.setAttr(key, value);
  this.children.push(element); return element;
 }
 createDiv(options = {}) { return this.createEl('div', options); }
 createSpan(options = {}) { return this.createEl('span', options); }
 addClass(name: string) { this.classes.add(name); }
 toggleClass(name: string, on: boolean) { if (on) this.classes.add(name); else this.classes.delete(name); }
 setAttr(name: string, value: string) { this.attributes.set(name, value); }
 setCssStyles() {}
 setText() {}
 click() { if (!this.disabled) this.dispatchEvent(new Event('click')); }
}

test('a failed liked-song read stays unknown and retries before a user can remove it', async (t) => {
 const parent = new TestElement();
 let reads = 0;
 const writes: { uri: string; saved: boolean }[] = [];
 const plugin = { hasLibraryAccess: true, soloist: { phase: 'off', status: '', subscribe: () => () => {} }, api: {
  isSaved: async () => { if (++reads === 1) throw Error('fixture network failure'); return true; },
  setSaved: async (uri: string, saved: boolean) => { writes.push({ uri, saved }); },
 } };
 const tools = new PlayerTools(plugin, parent);
 t.after(() => tools.destroy());
 const heart = parent.children[0].children.find((element) => element.classes.has('sc-like'));
 assert.ok(heart);
 tools.update('spotify:track:alreadyLiked');
 await new Promise((done) => setImmediate(done));
 assert.equal(heart.attributes.get('aria-pressed'), 'mixed', 'a failed lookup is not an unliked song');
 heart.click();
 await until(() => reads === 2);
 await new Promise((done) => setImmediate(done));
 assert.equal(heart.attributes.get('aria-pressed'), 'true');
 assert.equal(writes.length, 0, 'checking an unknown state must not change the library');
 heart.click();
 await until(() => writes.length === 1);
 assert.deepEqual(writes, [{ uri: 'spotify:track:alreadyLiked', saved: false }]);
});

test('a token exchange finishing after logout cannot reconnect the old login', async (t) => {
 const { plugin, auth, notified } = authFixture();
 t.after(() => auth.onUnload());
 const response = deferred<unknown>();
 auth.pending = { state: 'fixture-state', codeVerifier: 'fixture-verifier' };
 Object.assign(globalThis, { __spotifyRequest: (opts: { url: string }) => opts.url.endsWith('/revoke')
  ? Promise.resolve({ status: 204, text: '', json: null }) : response.promise });
 const login = auth.handleRedirect({ state: 'fixture-state', code: 'fixture-code' });
 await auth.logout();
 response.resolve({ status: 200, json: { access_token: 'late-login-fixture', refresh_token: 'late-refresh-fixture', expires_in: 3600 } });
 await login;
 assert.equal(plugin.settings.tokens, null);
 assert.equal(auth.refreshTimer, null);
 assert.ok(notified.every((tokens) => tokens === null));
});

test('liked-song status retries on a later playback update and ignores the previous track response', async (t) => {
 const parent = new TestElement();
 const oldRead = deferred<boolean>();
 let reads = 0;
 const plugin = { hasLibraryAccess: true, soloist: { phase: 'off', status: '', subscribe: () => () => {} }, api: {
  isSaved: async (uri: string) => {
   reads++;
   if (uri === 'spotify:track:old') return oldRead.promise;
   if (reads === 2) throw Error('temporary fixture failure');
   return false;
  },
 } };
 const tools = new PlayerTools(plugin, parent);
 t.after(() => tools.destroy());
 const heart = parent.children[0].children.find((element) => element.classes.has('sc-like'))!;
 tools.update('spotify:track:old');
 tools.update('spotify:track:new');
 await new Promise((done) => setImmediate(done));
 oldRead.resolve(true);
 await new Promise((done) => setImmediate(done));
 assert.equal(heart.attributes.get('aria-pressed'), 'mixed');
 tools.update('spotify:track:new');
 assert.equal(reads, 2, 'repeated rendering must not flood Spotify during an outage');
 const now = Date.now();
 const originalNow = Date.now;
 Date.now = () => now + 5001;
 try { tools.update('spotify:track:new'); }
 finally { Date.now = originalNow; }
 await new Promise((done) => setImmediate(done));
 assert.equal(reads, 3);
 assert.equal(heart.attributes.get('aria-pressed'), 'false');
});

test('forget waits for an already-stopping child before deleting its session', async (t) => {
 const { plugin } = fixture();
 plugin.webApi = { getAvailableDevices: async () => ({ devices: [] }) };
 const manager = new SoloistManager(plugin);
 t.after(async () => { await manager.forget(); rmSync(plugin.app.vault.adapter.getBasePath(), { recursive: true }); });
 await manager.setKey('silent-fixture-key');
 await manager.start();
 await until(() => manager.state.loggedIn);
 const profile = manager.profile;
 await manager.wire.request('fixture_slow_shutdown');
 const stopping = manager.stop();
 await manager.forget();
 await stopping;
 assert.equal(existsSync(profile), false, 'shutdown must not recreate pairing data after Forget finishes');
});
