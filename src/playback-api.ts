import { SpotifyDirectApi } from './api';
import type SpotifyControlPlugin from './main';
import type { SoloistManager } from './soloist';

/** Soloist augments Spotify Connect; catalog/library and remote devices stay on the Web API. */
export class PlaybackApi extends SpotifyDirectApi {
	constructor(plugin: SpotifyControlPlugin, private soloist: SoloistManager) { super(plugin); }
	override play(opts: Parameters<SpotifyDirectApi['play']>[0] = {}) {
		if (!this.soloist.active || opts.offset || opts.positionMs !== undefined || (opts.uris && opts.uris.length !== 1)) return super.play(opts);
		const uri = opts.contextUri ?? opts.uris?.[0];
		return this.soloist.command('play', uri ? { uri } : {});
	}
	override pause() { return this.soloist.active ? this.soloist.command('pause') : super.pause(); }
	override next() { return this.soloist.active ? this.soloist.command('skip_next') : super.next(); }
	override previous() { return this.soloist.active ? this.soloist.command('skip_prev') : super.previous(); }
	override seek(positionMs: number) { return this.soloist.active ? this.soloist.command('seek', { position_ms: Math.max(0, Math.round(positionMs)) }) : super.seek(positionMs); }
	override volume(percent: number) { return this.soloist.active ? this.soloist.command('set_volume', { volume: Math.max(0, Math.min(100, Math.round(percent))) }) : super.volume(percent); }
	override shuffle(on: boolean) { return this.soloist.active ? this.soloist.command('set_shuffle', { enabled: on }) : super.shuffle(on); }
	override async repeat(mode: 'off' | 'context' | 'track') {
		if (!this.soloist.active) return super.repeat(mode);
		if (mode === 'track') {
			await this.soloist.command('set_repeat_context', { enabled: false });
			return this.soloist.command('set_repeat_track', { enabled: true });
		}
		await this.soloist.command('set_repeat_track', { enabled: false });
		return this.soloist.command('set_repeat_context', { enabled: mode === 'context' });
	}
	override queue(uri: string) { return this.soloist.active && uri.startsWith('spotify:track:') ? this.soloist.command('add_to_queue', { uri }) : super.queue(uri); }
	override async getPlaybackState() {
		if (this.soloist.active) {
			const playback = this.soloist.state.playback(this.soloist.deviceId);
			// Soloist omits episode descriptions and publication dates. Keep the
			// full Web API episode payload while routing playback commands locally.
			if (playback && playback.currently_playing_type !== 'episode') return playback;
		}
		return super.getPlaybackState();
	}
	override async getAvailableDevices() {
		const response = await super.getAvailableDevices();
		return { devices: response.devices.map((device) => device.id === this.soloist.deviceId ? { ...device, name: 'This computer · Soloist' } : device) };
	}
}
