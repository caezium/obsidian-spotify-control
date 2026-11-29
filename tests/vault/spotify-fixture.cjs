// This module replaces Obsidian requestUrl ONLY in the explicitly named test-vault build.
// There is deliberately no HTTP client or fallback to real requestUrl.
const art = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"><rect width="600" height="600" fill="#a79b88"/><rect x="42" y="42" width="516" height="516" rx="4" fill="#2a3938"/><circle cx="300" cy="270" r="156" fill="#c5bda9"/><path d="M100 490L282 160L500 490" fill="#647671"/><path d="M100 490L282 160L300 490" fill="#8a9c8a"/><text x="300" y="545" font-size="24" fill="#e9e3d8" font-family="sans-serif" text-anchor="middle" letter-spacing="8">QUIET HOURS</text></svg>');
const album = { uri: 'spotify:album:quiet', name: 'Quiet Hours', images: [{ url: art }], artists: [{ name: 'Studio Fixture' }] };
const track = (id, name) => ({ type: 'track', uri: `spotify:track:${id}`, name, duration_ms: 210000, artists: [{ name: 'Studio Fixture' }], album, external_urls: { spotify: `https://open.spotify.com/track/${id}` } });
const tracks = [track('quiet', 'A Quiet Place'), track('morning', 'Morning Light'), track('paper', 'Paper Lanterns'), track('after', 'After the Rain')];
const episode = { type: 'episode', uri: 'spotify:episode:design', name: 'Making Space for Deep Work', duration_ms: 1800000, images: [{ url: art }], show: { name: 'Design Notes', publisher: 'Studio Fixture' }, description: 'A conversation about focus, small rituals, and making room for thoughtful work.', html_description: '<p>A conversation about focus, small rituals, and making room for thoughtful work.</p>', release_date: '2026-11-01', external_urls: { spotify: 'https://open.spotify.com/episode/design' } };
const fixture = {
 calls: [], blocked: [], opened: [], saved: new Set(), delayMs: 80, failNext: '', noDevices: false,
 state: { device: { id: 'silent', name: 'Silent test device', type: 'Computer', is_active: true, volume_percent: 0 }, item: tracks[0], is_playing: false, progress_ms: 45000, shuffle_state: false, repeat_state: 'off', context: { uri: 'spotify:playlist:focus', type: 'playlist' }, currently_playing_type: 'track' },
 queue: [tracks[1], tracks[2]], tracks, episode, localDevice: null,
 reset() { this.state.item = tracks[0]; this.state.is_playing = false; this.state.currently_playing_type = 'track'; this.state.progress_ms = 45000; this.failNext = ''; this.noDevices = false; this.delayMs = 80; },
};
const clone = (x) => JSON.parse(JSON.stringify(x));
async function requestUrl(input) {
 const opts = typeof input === 'string' ? { url: input } : input;
 const url = new URL(opts.url); const method = opts.method || 'GET'; const route = `${method} ${url.pathname}`;
 fixture.calls.push({ route, query: url.search, body: opts.body, at: Date.now() });
 await new Promise((r) => setTimeout(r, fixture.delayMs));
 let status = 200; let json;
 if (fixture.failNext === route) { fixture.failNext = ''; status = 500; json = { error: { status, message: 'Simulated request failure' } }; }
 else if (url.hostname === 'lrclib.net') json = { id: 1, plainLyrics: 'The morning settles on the page\nA little room to think\nWe leave the noise outside today\nAnd let the quiet in', syncedLyrics: '[00:00.00]The morning settles on the page\n[00:20.00]A little room to think\n[00:40.00]We leave the noise outside today\n[01:00.00]And let the quiet in', instrumental: false };
 else if (url.hostname !== 'api.spotify.com') { fixture.blocked.push(opts.url); throw new Error('Test fixture blocked external request'); }
 else if (route === 'GET /v1/me/player') json = fixture.noDevices ? null : clone(fixture.state);
 else if (route === 'GET /v1/me/player/devices') json = { devices: fixture.noDevices ? [] : [fixture.state.device, { id: 'headphones', name: 'Headphones · simulated', type: 'Smartphone', is_active: false }, ...(fixture.localDevice ? [fixture.localDevice] : [])] };
 else if (route === 'GET /v1/me/player/queue') json = { currently_playing: fixture.state.item, queue: fixture.queue };
 else if (route === 'GET /v1/search') json = { tracks: { items: tracks }, albums: { items: [album] }, playlists: { items: [{ uri: 'spotify:playlist:focus', name: 'Evening Focus', images: [{ url: art }], owner: { display_name: 'Studio Fixture' } }] }, episodes: { items: [episode] }, shows: { items: [{ uri: 'spotify:show:notes', name: 'Design Notes', images: [{ url: art }], publisher: 'Studio Fixture' }] } };
 else if (route === 'GET /v1/me/library/contains') json = [fixture.saved.has(url.searchParams.get('uris'))];
 else if (url.pathname === '/v1/me/library') { const uri = url.searchParams.get('uris'); if (method === 'PUT') fixture.saved.add(uri); else fixture.saved.delete(uri); status = 204; }
 else if (route === 'PUT /v1/me/player/play') {
  const body = opts.body ? JSON.parse(opts.body) : {}; const uri = body.uris?.[0] ?? body.offset?.uri;
  if (uri) { fixture.state.item = tracks.find((t) => t.uri === uri) ?? (uri === episode.uri ? episode : tracks[0]); fixture.state.currently_playing_type = fixture.state.item.type; }
  if (body.context_uri) fixture.state.context = { uri: body.context_uri, type: body.context_uri.split(':')[1] };
  fixture.state.is_playing = true; status = 204;
 } else if (route === 'PUT /v1/me/player/pause') { fixture.state.is_playing = false; status = 204; }
 else if (route === 'POST /v1/me/player/next') { fixture.state.item = fixture.queue.shift() ?? tracks[0]; status = 204; }
 else if (route === 'POST /v1/me/player/previous') { fixture.state.item = tracks[0]; status = 204; }
 else if (route === 'POST /v1/me/player/queue') { const uri = url.searchParams.get('uri'); fixture.queue.push(tracks.find((t) => t.uri === uri) ?? episode); status = 204; }
 else if (route === 'PUT /v1/me/player/seek') { fixture.state.progress_ms = Number(url.searchParams.get('position_ms')); status = 204; }
 else if (route === 'PUT /v1/me/player/volume') { fixture.state.device.volume_percent = Number(url.searchParams.get('volume_percent')); status = 204; }
 else if (route === 'PUT /v1/me/player/shuffle') { fixture.state.shuffle_state = url.searchParams.get('state') === 'true'; status = 204; }
 else if (route === 'PUT /v1/me/player/repeat') { fixture.state.repeat_state = url.searchParams.get('state'); status = 204; }
 else if (route === 'PUT /v1/me/player') { const body = JSON.parse(opts.body); fixture.state.device.id = body.device_ids[0]; fixture.state.device.name = fixture.state.device.id === 'headphones' ? 'Headphones · simulated' : 'Silent test device'; fixture.state.is_playing = body.play; status = 204; }
 else { fixture.blocked.push(route); throw new Error(`No silent fixture for ${route}`); }
 return { status, json, text: json == null ? '' : JSON.stringify(json), headers: {}, arrayBuffer: new ArrayBuffer(0) };
}
exports.fixture = fixture;
exports.requestUrl = requestUrl;
