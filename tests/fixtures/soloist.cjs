#!/usr/bin/env node
// Test-only protocol daemon. Contains no media, audio APIs, Spotify SDK or credentials.
const fs = require('node:fs');
const path = require('node:path');
const { WebSocketServer } = require('ws');
const args = process.argv.slice(2);
const arg = (name) => args[args.indexOf(name) + 1];
if (args.includes('--version')) {
  console.log(`soloist test-fixture build ${Math.floor(Date.now() / 1000)} (silent protocol simulator)`);
  process.exit(0);
}
const dir = arg('--data-dir');
if (!dir || arg('--api-key') !== 'silent-fixture-key') process.exit(1);
fs.mkdirSync(dir, { recursive: true });
const name = arg('--device-name');
const entity = (id, title) => ({ uri: `spotify:track:${id}`, entity_type: 'track', decorations: { identity: { name: title }, creators: [{ entity: { decorations: { identity: { name: 'Studio Fixture' } } } }], playback: { duration_ms: 210000 }, parent: { entity: { uri: 'spotify:album:studio', decorations: { identity: { name: 'Quiet Hours' } } } } } });
let state = { type: 'playback_state', status: 'paused', item: entity('quiet', 'A Quiet Place'), context: { uri: 'spotify:playlist:focus', entity_type: 'playlist' }, position: { position_ms: 45000, timestamp_ms: Date.now(), speed: 0 }, volume: 0, is_active: true, options: { shuffle: false, repeat: 'off' } };
let queue = [entity('morning', 'Morning Light'), entity('paper', 'Paper Lanterns')];
let slowShutdown = false;
const server = new WebSocketServer({ host: '127.0.0.1', port: 0 });
const send = (ws, event) => ws.send(JSON.stringify(event));
const broadcast = (event) => { for (const ws of server.clients) if (ws.readyState === 1) send(ws, event); };
server.on('listening', () => {
  fs.writeFileSync(path.join(dir, 'ws.addr'), '127.0.0.1');
  fs.writeFileSync(path.join(dir, 'ws.port'), String(server.address().port));
  fs.writeFileSync(path.join(dir, 'fixture.pid'), String(process.pid));
});
server.on('connection', (ws) => {
  send(ws, { type: 'auth_state', logged_in: true, is_active: state.is_active, device_name: name });
  send(ws, state);
  ws.on('message', (data) => {
    const msg = JSON.parse(data);
    fs.appendFileSync(path.join(dir, 'commands.jsonl'), JSON.stringify(msg) + '\n');
    if (msg.command === 'fixture_slow_shutdown') { slowShutdown = true; send(ws, { type: 'command_result', command: msg.command }); return; }
    if (msg.command === 'fixture_disconnect') { send(ws, { type: 'command_result', command: msg.command }); setTimeout(() => { for (const client of server.clients) client.terminate(); }, 30); return; }
    if (msg.command === 'fixture_deactivate') { state.is_active = false; send(ws, { type: 'command_result', command: msg.command }); broadcast({ type: 'device_changed', is_active: false, device_name: name }); broadcast(state); return; }
    if (msg.command === 'get_queue') return send(ws, { type: 'queue_changed', previous: [], upcoming: queue.map((item) => ({ item, source: 'queue' })) });
    if (msg.command === 'get_state') return send(ws, state);
    if (msg.command === 'play' || msg.command === 'pause') {
      state.status = msg.command === 'play' ? 'playing' : 'paused';
      state.position.speed = msg.command === 'play' ? 1 : 0;
      state.position.timestamp_ms = Date.now();
      if (msg.uri?.startsWith('spotify:track:')) state.item = entity(msg.uri.split(':')[2], 'Chosen Song');
    } else if (msg.command === 'set_volume') state.volume = msg.volume;
    else if (msg.command === 'seek') state.position.position_ms = msg.position_ms;
    else if (msg.command === 'set_shuffle') state.options.shuffle = msg.enabled;
    else if (msg.command === 'set_repeat_track') state.options.repeat = msg.enabled ? 'track' : 'off';
    else if (msg.command === 'set_repeat_context') state.options.repeat = msg.enabled ? 'context' : 'off';
    else if (msg.command === 'add_to_queue') queue.push(entity(msg.uri.split(':')[2], 'Queued Song'));
    else if (msg.command === 'skip_next') state.item = queue.shift() ?? state.item;
    else if (msg.command === 'skip_prev') state.item = entity('quiet', 'A Quiet Place');
    else return send(ws, { type: 'error', message: 'Unsupported fixture command' });
    send(ws, { type: 'command_result', command: msg.command });
    broadcast(state);
    if (msg.command === 'add_to_queue') broadcast({ type: 'queue_changed', previous: [], upcoming: queue.map((item) => ({ item })) });
  });
});
function stop() {
  const finish = () => { for (const ws of server.clients) ws.terminate(); server.close(() => process.exit(0)); };
  if (slowShutdown) {
    setTimeout(() => {
      // Model a native player flushing its session before exiting.
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'session-flushed'), 'fixture');
      finish();
    }, 100);
  } else finish();
}
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
