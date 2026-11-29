import type { SpotifyPlaybackState, SpotifyTrack, SpotifyEpisode } from './api';

export function record(value: unknown): Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
const string = (value: unknown): string => typeof value === 'string' ? value : '';
const number = (value: unknown, fallback = 0): number => typeof value === 'number' && Number.isFinite(value) ? value : fallback;
const decorations = (value: unknown) => record(record(value).decorations);
const name = (value: unknown) => string(record(decorations(value).identity).name);

/** Convert the documented entity envelope at the boundary, without trusting its nested fields. */
export function soloistItem(value: unknown): SpotifyTrack | SpotifyEpisode | null {
	const entity = record(value);
	const uri = string(entity.uri);
	if (!/^spotify:(track|episode):[a-zA-Z0-9]+$/.test(uri)) return null;
	const data = decorations(entity);
	const parent = record(record(data.parent).entity);
	const covers = record(data.visual_identity).cover;
	const images = Array.isArray(covers) ? covers.map((cover: unknown) => {
		const url = string(record(cover).url);
		return /^https:\/\//.test(url) ? { url } : null;
	}).filter((image): image is { url: string } => image !== null) : [];
	const creators = Array.isArray(data.creators) ? data.creators.map((creator: unknown) => ({ name: name(record(creator).entity) })).filter((creator) => creator.name) : [];
	const base = { uri, name: name(entity) || 'Unknown title', duration_ms: Math.max(0, number(record(data.playback).duration_ms)), external_urls: { spotify: `https://open.spotify.com/${uri.split(':').slice(1).join('/')}` } };
	if (uri.startsWith('spotify:episode:')) return { ...base, images, show: { name: name(parent), publisher: creators.map((creator) => creator.name).join(', ') } };
	return { ...base, artists: creators, album: { name: name(parent), uri: string(parent.uri), images, artists: creators } };
}

export class SoloistState {
	loggedIn = false;
	active = false;
	deviceName = '';
	private snapshot: Record<string, unknown> = {};
	accept(event: Record<string, unknown>) {
		switch (event.type) {
			case 'auth_state':
				this.loggedIn = event.logged_in === true;
				this.active = event.is_active === true;
				this.deviceName = string(event.device_name);
				if (!this.loggedIn) this.snapshot = {};
				break;
			case 'device_changed':
				this.active = event.is_active === true;
				this.deviceName = string(event.device_name) || this.deviceName;
				break;
			case 'playback_state':
				this.snapshot = event;
				this.active = event.is_active === true;
				break;
			case 'track_changed': this.snapshot = { ...this.snapshot, item: event.item }; break;
			case 'context_changed': this.snapshot = { ...this.snapshot, context: event.context }; break;
			case 'playback_changed': this.snapshot = { ...this.snapshot, status: event.status }; break;
			case 'volume_changed': this.snapshot = { ...this.snapshot, volume: event.volume }; break;
			case 'options_changed': this.snapshot = { ...this.snapshot, options: event.options }; break;
			case 'position_sync': this.snapshot = { ...this.snapshot, position: event.position }; break;
		}
	}
	playback(deviceId: string, now = Date.now()): SpotifyPlaybackState | null {
		if (!this.loggedIn || !this.snapshot.type) return null;
		const item = soloistItem(this.snapshot.item);
		const position = record(this.snapshot.position);
		const playing = this.snapshot.status === 'playing';
		const elapsed = playing ? Math.max(0, now - number(position.timestamp_ms, now)) * Math.max(0, number(position.speed)) : 0;
		const progress = Math.max(0, number(position.position_ms) + elapsed);
		const options = record(this.snapshot.options);
		const context = record(this.snapshot.context);
		const repeat = options.repeat === 'context' || options.repeat === 'track' ? options.repeat : 'off';
		return {
			device: { id: deviceId, name: 'This computer · Soloist', type: 'Computer', is_active: this.active, volume_percent: Math.min(100, Math.max(0, number(this.snapshot.volume))) },
			is_playing: playing, progress_ms: item?.duration_ms ? Math.min(item.duration_ms, progress) : progress, item,
			shuffle_state: options.shuffle === true, repeat_state: repeat,
			context: string(context.uri) ? { uri: string(context.uri), type: string(context.entity_type) } : null,
			currently_playing_type: item?.uri.startsWith('spotify:episode:') ? 'episode' : item ? 'track' : 'unknown',
		};
	}
}

export function soloistEndpoint(address: string, portText: string): string {
	const port = Number(portText.trim());
	if (address.trim() !== '127.0.0.1' || !Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Soloist must expose a valid loopback address.');
	return `ws://127.0.0.1:${port}`;
}

export function soloistBuild(version: string, now = Date.now()): { daysLeft: number | null; expired: boolean } {
	const match = version.match(/build(?:[_ -]timestamp)?[\s:=]+(\d{10})\b/i);
	const daysLeft = match ? Math.ceil((Number(match[1]) * 1000 + 90 * 86400000 - now) / 86400000) : null;
	return { daysLeft, expired: daysLeft !== null && daysLeft <= 0 };
}

export type SocketFactory = (url: string) => WebSocket;

/** Replies have no request IDs. Serialize requests and give each one its own socket,
 * separate from the event subscription, so unrelated events cannot acknowledge a write. */
export class SoloistWire {
	private tail: Promise<unknown> = Promise.resolve();
	private requests = new Set<() => void>();
	private closed = false;
	constructor(private url: string, private makeSocket: SocketFactory = (url) => new WebSocket(url), private timeoutMs = 5000) {}
	request(command: string, args: Record<string, unknown> = {}, responseType = 'command_result'): Promise<Record<string, unknown>> {
		const result = this.tail.catch(() => undefined).then(() => this.perform(command, args, responseType));
		this.tail = result;
		return result;
	}
	close() { this.closed = true; for (const cancel of this.requests) cancel(); }
	private perform(command: string, args: Record<string, unknown>, responseType: string): Promise<Record<string, unknown>> {
		if (this.closed) return Promise.reject(new Error('Soloist connection closed.'));
		return new Promise((resolve, reject) => {
			const socket = this.makeSocket(this.url);
			let done = false;
			const finish = (error?: Error, value: Record<string, unknown> = {}) => {
				if (done) return;
				done = true;
				window.clearTimeout(timer);
				this.requests.delete(cancel);
				socket.close();
				if (error) reject(error); else resolve(value);
			};
			const cancel = () => finish(new Error('Soloist connection closed.'));
			const timer = window.setTimeout(() => finish(new Error('Soloist did not confirm the command. Check the player before retrying.')), this.timeoutMs);
			this.requests.add(cancel);
			socket.onopen = () => socket.send(JSON.stringify({ type: 'command', command, ...args }));
			socket.onerror = () => finish(new Error('Could not connect to Soloist.'));
			socket.onclose = () => finish(new Error('Soloist disconnected before confirming the command.'));
			socket.onmessage = (message) => {
				if (typeof message.data !== 'string') return;
				try {
					const event = record(JSON.parse(message.data));
					if (event.type === 'error') finish(new Error(string(event.message) || 'Soloist rejected the command.'));
					else if (event.type === responseType && (responseType !== 'command_result' || event.command === command)) finish(undefined, event);
				} catch { finish(new Error('Soloist sent an invalid response.')); }
			};
		});
	}
}
