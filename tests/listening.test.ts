import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PlaybackIntent } from '../src/playback-intent';
import { rememberItem, validQuickItems } from '../src/quick-access';
import { QueueService } from '../src/queue';

test('quick access validates persisted input and keeps unique recents in most-recent order', () => {
 const a = { uri: 'spotify:track:a', name: 'A', subtitle: 'Artist' };
 const b = { ...a, uri: 'spotify:album:b', name: 'B' };
 assert.deepEqual(validQuickItems([null, 4, { uri: 'javascript:alert(1)' }, a, b]), [a, b]);
 assert.deepEqual(rememberItem([a,b], b), [b,a]);
 assert.deepEqual(rememberItem([a,b], a, 1), [a]);
});
test('playback intent holds against stale polls, confirms only after acceptance, and times out', () => {
 const intent = new PlaybackIntent<boolean>();
 const id = intent.begin(true, 0);
 assert.equal(intent.reconcile(false, 50), true);
 assert.equal(intent.reconcile(true, 51), true);
 assert.equal(intent.waiting, true);
 intent.acknowledge(id);
 assert.equal(intent.reconcile(true, 60), true);
 assert.equal(intent.waiting, false);
 intent.begin(false, 100);
 assert.equal(intent.reconcile(true, 8101), true);
 assert.equal(intent.waiting, false);
});
test('a failed older action cannot clear a newer playback intent', () => {
 const intent = new PlaybackIntent<boolean>();
 const first = intent.begin(true, 0);
 const second = intent.begin(false, 1);
 intent.fail(first);
 assert.equal(intent.reconcile(true, 2), false);
 intent.fail(second);
 assert.equal(intent.reconcile(true, 3), true);
});
test('queue additions are visible while pending and roll back without removing server items', async () => {
 const item = { uri: 'spotify:track:queued', name: 'Queued', artist: 'Artist', album: '', imageUrl: null, durationMs: 0, kind: 'track' as const };
 const service = new QueueService(async () => ({ status: 200, json: { queue: [{ uri: 'spotify:track:existing', name: 'Existing' }] } }));
 const pending = service.addPending(item);
 const during = await service.get();
 assert.equal(during.upcoming[0].pending, true);
 assert.equal(during.upcoming.length, 2);
 service.finishPending(pending);
 const after = await service.get();
 assert.equal(after.upcoming.length, 1);
 assert.equal(after.upcoming[0].name, 'Existing');
});
