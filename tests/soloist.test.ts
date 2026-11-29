import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WebSocket, WebSocketServer } from 'ws';
import { soloistItem, soloistEndpoint, soloistBuild, SoloistState, SoloistWire } from '../src/soloist-protocol';
Object.assign(globalThis, { window: globalThis, WebSocket });
const entity = { uri: 'spotify:track:abc', entity_type: 'track', decorations: { identity: { name: 'Song' }, playback: { duration_ms: 100000 }, creators: [{ entity: { decorations: { identity: { name: 'Artist' } } } }], parent: { entity: { uri: 'spotify:album:def', decorations: { identity: { name: 'Album' } } } } } };
test('Soloist validates entity fields, maps tracks and episodes, and ignores malformed entries', () => {
 const item = soloistItem(entity);
 assert.equal(item?.name, 'Song');
 assert.equal(item && 'artists' in item ? item.artists[0].name : '', 'Artist');
 assert.equal(soloistItem(null), null);
 assert.equal(soloistItem({ uri: 'javascript:alert(1)' }), null);
 const episode = soloistItem({ ...entity, uri: 'spotify:episode:abc' });
 assert.equal(episode && 'show' in episode ? episode.show?.name : '', 'Album');
});
test('Soloist applies events and interpolates playing positions without advancing paused ones', () => {
 const state = new SoloistState();
 state.accept({ type: 'auth_state', logged_in: true, is_active: true });
 state.accept({ type: 'playback_state', item: entity, is_active: true, status: 'playing', position: { position_ms: 1000, timestamp_ms: 1000, speed: 1 }, options: { repeat: 'track', shuffle: true }, volume: 42 });
 assert.equal(state.playback('local', 2000)?.progress_ms, 2000);
 state.accept({ type: 'playback_changed', status: 'paused' });
 state.accept({ type: 'position_sync', position: { position_ms: 2000, timestamp_ms: 2000, speed: 0 } });
 assert.equal(state.playback('local', 5000)?.progress_ms, 2000);
 state.accept({ type: 'volume_changed', volume: 120 });
 assert.equal(state.playback('local')?.device.volume_percent, 100);
 state.accept({ type: 'auth_state', logged_in: false, is_active: false });
 assert.equal(state.playback('local'), null);
});
test('discovery rejects non-loopback addresses, invalid ports, and expired builds', () => {
 assert.equal(soloistEndpoint('127.0.0.1\n', '54321\n'), 'ws://127.0.0.1:54321');
 for (const address of ['0.0.0.0', 'example.com', '192.168.1.3']) assert.throws(() => soloistEndpoint(address, '1234'));
 for (const port of ['0', '65536', 'NaN', '1.5']) assert.throws(() => soloistEndpoint('127.0.0.1', port));
 assert.equal(soloistBuild('soloist build 1700000000', 1700000000000 + 90 * 86400000).expired, true);
 assert.equal(soloistBuild('soloist build 1700000000', 1700000000000 + 70 * 86400000).daysLeft, 20);
});
test('real loopback sockets serialize commands, ignore unsolicited events, and recover after rejection', async (t) => {
 const server = new WebSocketServer({ host: '127.0.0.1', port: 0 });
 await new Promise<void>((resolve) => server.once('listening', resolve));
 const addr = server.address(); assert.ok(typeof addr === 'object' && addr);
 const received: string[] = [];
 server.on('connection', (socket) => {
  socket.send(JSON.stringify({ type: 'playback_state', status: 'paused' }));
  socket.on('message', (data) => {
   const { command } = JSON.parse(String(data)); received.push(command);
   if (command === 'pause') return socket.send(JSON.stringify({ type: 'error', message: 'Restriction' }));
   if (command === 'timeout') return;
   if (command === 'malformed') return socket.send('{broken');
   socket.send(JSON.stringify({ type: 'command_result', command: 'unrelated' }));
   setTimeout(() => socket.send(JSON.stringify({ type: 'command_result', command })), 15);
  });
 });
 const wire = new SoloistWire(`ws://127.0.0.1:${addr.port}`, undefined, 100);
 t.after(() => { wire.close(); for (const socket of server.clients) socket.terminate(); server.close(); });
 const first = wire.request('play'); const second = wire.request('seek');
 await Promise.all([first, second]); assert.deepEqual(received, ['play', 'seek']);
 await assert.rejects(wire.request('pause'), /Restriction/);
 assert.equal((await wire.request('set_volume')).command, 'set_volume');
 await assert.rejects(wire.request('timeout'), /did not confirm/);
 assert.equal((await wire.request('skip_next')).command, 'skip_next');
 await assert.rejects(wire.request('malformed'), /invalid response/);
 const interrupted = assert.rejects(wire.request('timeout'), /closed/);
 await new Promise((resolve) => setTimeout(resolve, 10));
 wire.close(); await interrupted;
 await assert.rejects(wire.request('play'), /closed/);
});
