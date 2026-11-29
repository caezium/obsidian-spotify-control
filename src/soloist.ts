import { FileSystemAdapter, Platform } from 'obsidian';
import type SpotifyControlPlugin from './main';
import type { StoredSecret } from './secure-storage';
import { record, soloistBuild, soloistEndpoint, soloistItem, SoloistState, SoloistWire } from './soloist-protocol';

async function desktopRuntime() {
	if (Platform.isDesktop) {
		const [fs, path, cp, os, crypto] = await Promise.all([import('node:fs/promises'), import('node:path'), import('node:child_process'), import('node:os'), import('node:crypto')]);
		return { fs, path, cp, os, crypto };
	}
	throw new Error('Soloist is available on desktop only.');
}

type SoloistProcess = ReturnType<Awaited<ReturnType<typeof desktopRuntime>>['cp']['spawn']>;

export class SoloistManager {
	status = 'Soloist is off. Spotify Connect controls remain available.';
	phase: 'off' | 'starting' | 'pairing' | 'ready' | 'reconnecting' | 'error' = 'off';
	version = '';
	deviceName = '';
	deviceId = '';
	state = new SoloistState();
	private child: SoloistProcess | null = null;
	private wire: SoloistWire | null = null;
	private events: WebSocket | null = null;
	private epoch = 0;
	private key = '';
	private profile = '';
	private starting: Promise<void> | null = null;
	private stopping: Promise<void> | null = null;
	private verifyTimer: number | null = null;
	private reconnectTimer: number | null = null;
	private reconnects: number[] = [];
	private accountGeneration = 0;
	private verifyingGeneration: number | null = null;
	private lastVerified = 0;
	private listeners = new Set<() => void>();
	constructor(private plugin: SpotifyControlPlugin) {}
	get running() { return this.child !== null; }
	get active() { return this.phase === 'ready' && this.state.active && this.state.loggedIn && !!this.deviceId && this.events?.readyState === WebSocket.OPEN; }
	subscribe(listener: () => void) { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; }
	private update(phase: SoloistManager['phase'], status: string) {
		this.phase = phase; this.status = status;
		for (const listener of this.listeners) listener();
	}
	private async directory() {
		if (!Platform.isDesktop || !(this.plugin.app.vault.adapter instanceof FileSystemAdapter)) throw new Error('Soloist is available on desktop only.');
		if (this.profile) return this.profile;
		const { os, path, crypto, fs } = await desktopRuntime();
		const id = crypto.createHash('sha256').update(this.plugin.app.vault.adapter.getBasePath()).digest('hex').slice(0, 16);
		this.profile = path.join(os.homedir(), '.spotify-control', 'soloist', id);
		await fs.mkdir(this.profile, { recursive: true, mode: 0o700 });
		await fs.chmod(this.profile, 0o700);
		this.deviceName = `Obsidian Soloist (${id.slice(0, 6)})`;
		return this.profile;
	}
	async setKey(key: string) {
		this.key = key.trim();
		const profile = await this.directory();
		const { fs } = await desktopRuntime();
		if (!this.key || !this.plugin.secure.encryptionAvailable) {
			await fs.rm(`${profile}/key.json`, { force: true });
			return;
		}
		const wrapped = this.plugin.secure.wrap(this.key);
		if (!wrapped.enc) throw new Error('Could not encrypt the Soloist key. It is kept for this session only.');
		await fs.writeFile(`${profile}/key.json`, JSON.stringify({ enc: wrapped.enc }), { mode: 0o600 });
	}
	private async loadKey(profile: string) {
		if (this.key) return this.key;
		try {
			const { fs } = await desktopRuntime();
			const value = record(JSON.parse(await fs.readFile(`${profile}/key.json`, 'utf8')));
			const stored: StoredSecret = typeof value.enc === 'string' ? { enc: value.enc } : {};
			const key: unknown = this.plugin.secure.unwrap(stored);
			if (typeof key === 'string') this.key = key;
		} catch { /* An absent key is handled by setup. */ }
		return this.key;
	}
	async forget() {
		await this.stop();
		this.key = '';
		if (!Platform.isDesktop) return;
		const profile = await this.directory();
		const { fs } = await desktopRuntime();
		await fs.rm(profile, { recursive: true, force: true });
		this.profile = '';
	}
	start(): Promise<void> {
		if (this.stopping) return this.stopping.then(() => this.start());
		if (this.starting) return this.starting;
		if (this.child) return Promise.resolve();
		const epoch = ++this.epoch;
		this.starting = this.launch(epoch).catch(async (error: unknown) => {
			if (epoch !== this.epoch) return;
			await this.stop();
			this.update('error', error instanceof Error ? error.message : 'Could not start Soloist.');
			throw error;
		}).finally(() => { this.starting = null; });
		return this.starting;
	}
	private async launch(epoch: number) {
		this.update('starting', 'Checking the installed Soloist build…');
		if (!this.plugin.auth.isAuthed) throw new Error('Connect Spotify before setting up Soloist, so its account can be verified.');
		const profile = await this.directory();
		const { fs, path, cp, os } = await desktopRuntime();
		const supported = (os.platform() === 'darwin' && os.arch() === 'arm64') || (os.platform() === 'linux' && ['x64', 'arm64', 'arm'].includes(os.arch())) || (os.platform() === 'win32' && os.arch() === 'x64');
		if (!supported) throw new Error('Spotify does not offer a Soloist build for this platform. Spotify Connect still works.');
		const executable = this.plugin.settings.soloistPath.trim();
		if (!path.isAbsolute(executable)) throw new Error('Choose the absolute path to the official Soloist executable.');
		if (!(await fs.stat(executable)).isFile()) throw new Error('Soloist executable was not found.');
		const key = await this.loadKey(profile);
		if (!key) throw new Error('Add your personal Soloist key first.');
		this.version = await new Promise<string>((resolve, reject) => {
			cp.execFile(executable, ['--version'], { timeout: 5000, maxBuffer: 16384, windowsHide: true }, (error, stdout) => {
				if (error) reject(new Error('Could not read the Soloist version. Check the executable and its permissions.'));
				else resolve(stdout.trim());
			});
		});
		const build = soloistBuild(this.version);
		if (!/soloist/i.test(this.version)) throw new Error('This executable did not identify itself as Soloist.');
		if (build.expired) throw new Error('This Soloist build has expired. Download a current build from Spotify and replace it.');
		if (epoch !== this.epoch) return;
		const dataDir = path.join(profile, 'data');
		const cacheDir = path.join(profile, 'cache');
		await fs.mkdir(dataDir, { recursive: true, mode: 0o700 });
		await fs.mkdir(cacheDir, { recursive: true, mode: 0o700 });
		// Fresh discovery files prevent an old port from being mistaken for our child.
		await Promise.all(['ws.addr', 'ws.port'].map((file) => fs.rm(path.join(dataDir, file), { force: true })));
		if (epoch !== this.epoch) return;
		this.update('starting', 'Starting Soloist at zero volume…');
		const child = cp.spawn(executable, ['--device-name', this.deviceName, '--api-key', key, '--ws', '127.0.0.1:0', '--data-dir', dataDir, '--cache-dir', cacheDir, '--cache-size', '512', '--initial-volume', '0'], { stdio: 'ignore', windowsHide: true });
		this.child = child;
		child.on('error', () => { if (epoch === this.epoch) void this.failed('Could not launch Soloist. Check the executable and its permissions.'); });
		child.on('exit', (code) => {
			if (epoch !== this.epoch) return;
			this.child = null;
			void this.failed(code === 10 ? 'Soloist expired. Replace it with a current build from Spotify.' : 'Soloist stopped. Start it again in local playback settings.');
		});
		for (let attempt = 0; attempt < 100; attempt++) {
			if (epoch !== this.epoch) return;
			try {
				const [address, port] = await Promise.all([fs.readFile(path.join(dataDir, 'ws.addr'), 'utf8'), fs.readFile(path.join(dataDir, 'ws.port'), 'utf8')]);
				const endpoint = soloistEndpoint(address, port);
				if (epoch !== this.epoch) return;
				this.wire = new SoloistWire(endpoint);
				this.connectEvents(endpoint, epoch);
				this.verifyTimer = window.setInterval(() => { void this.verify(); }, 10000);
				return;
			} catch (error) {
				if (error instanceof Error && error.message.includes('loopback')) throw error;
				await new Promise((resolve) => window.setTimeout(resolve, 100));
			}
		}
		throw new Error('Soloist did not expose its local API. Restart it or check the installed build.');
	}
	private connectEvents(endpoint: string, epoch: number) {
		if (epoch !== this.epoch) return;
		const socket = new WebSocket(endpoint);
		this.events = socket;
		const timeout = window.setTimeout(() => socket.close(), 5000);
		socket.onopen = () => { window.clearTimeout(timeout); this.update('pairing', `Select “${this.deviceName}” in the Spotify app using the same account. Then raise its volume when ready.`); };
		socket.onmessage = (message) => {
			if (epoch !== this.epoch || typeof message.data !== 'string') return;
			try {
				const event = record(JSON.parse(message.data));
				this.state.accept(event);
				if (event.type === 'auth_state' || event.type === 'device_changed') {
					if (!this.state.loggedIn) { this.invalidateAccount(); this.update('pairing', `Select “${this.deviceName}” in the Spotify app to pair this account.`); }
					else void this.verify();
				}
				if (event.type === 'queue_changed' || event.type === 'track_changed') this.plugin.queue.clear();
				this.plugin.notifyPlaybackChanged();
			} catch { /* Ignore a malformed event and keep the last validated state. */ }
		};
		socket.onerror = () => socket.close();
		socket.onclose = () => {
			window.clearTimeout(timeout);
			if (epoch !== this.epoch) return;
			this.state = new SoloistState();
			this.invalidateAccount();
			this.reconnects = this.reconnects.filter((time) => Date.now() - time < 60000);
			if (this.reconnects.length >= 3) { void this.failed('Soloist repeatedly disconnected. Restart it in local playback settings.'); return; }
			this.reconnects.push(Date.now());
			this.update('reconnecting', 'Reconnecting to Soloist…');
			this.reconnectTimer = window.setTimeout(() => this.connectEvents(endpoint, epoch), 500 * this.reconnects.length);
		};
	}
	invalidateAccount() {
		++this.accountGeneration;
		this.deviceId = ''; this.lastVerified = 0;
		if (this.running) {
			this.update('pairing', 'Verifying the Soloist account…');
			void this.verify();
		}
	}
	async verify() {
		const generation = this.accountGeneration;
		if (this.verifyingGeneration === generation || !this.plugin.auth.isAuthed || !this.state.loggedIn || !this.child) return;
		this.verifyingGeneration = generation;
		const epoch = this.epoch;
		try {
			const { devices } = await this.plugin.webApi.getAvailableDevices();
			if (epoch !== this.epoch || generation !== this.accountGeneration || !this.plugin.auth.isAuthed || !this.state.loggedIn) return;
			const matches = devices.filter((device) => device.name === this.deviceName && device.id);
			if (matches.length === 1) {
				this.deviceId = matches[0].id;
				this.lastVerified = Date.now();
				const days = soloistBuild(this.version).daysLeft;
				const expiry = days !== null && days <= 30 ? ` This build expires in ${days} days; download an update from Spotify.` : '';
				this.update('ready', (this.state.active ? 'Ready · this computer is the active device.' : 'Ready · choose this computer in the device picker to listen here.') + expiry);
				this.plugin.notifyPlaybackChanged();
			} else if (!this.lastVerified || Date.now() - this.lastVerified > 20000) {
				this.deviceId = '';
				this.update('pairing', `Waiting for “${this.deviceName}” to appear in your signed-in Spotify account. Pair it from the Spotify desktop app.`);
			}
		} catch {
			if (epoch === this.epoch && generation === this.accountGeneration && Date.now() - this.lastVerified > 20000) {
				this.deviceId = '';
				this.update('pairing', 'Could not verify Soloist with your Spotify account. Check your connection or reconnect Spotify.');
			}
		} finally {
			if (this.verifyingGeneration === generation) this.verifyingGeneration = null;
		}
	}
	command(command: string, args: Record<string, unknown> = {}) {
		if (!this.active || !this.wire) return Promise.reject(new Error('Soloist is not the verified active device.'));
		return this.wire.request(command, args);
	}
	async queue() {
		if (!this.active || !this.wire) throw new Error('Soloist is not ready.');
		const event = await this.wire.request('get_queue', { limit: 0 }, 'queue_changed');
		const queue = Array.isArray(event.upcoming) ? event.upcoming.map((entry: unknown) => soloistItem(record(entry).item)).filter((item) => item !== null) : [];
		return { currently_playing: this.state.playback(this.deviceId)?.item, queue };
	}
	private async failed(message: string) { await this.stop(); this.update('error', message); }
	stop(): Promise<void> {
		if (this.stopping) return this.stopping;
		this.stopping = this.shutdown().finally(() => { this.stopping = null; });
		return this.stopping;
	}
	private async shutdown() {
		++this.epoch;
		++this.accountGeneration;
		if (this.verifyTimer) window.clearInterval(this.verifyTimer);
		if (this.reconnectTimer) window.clearTimeout(this.reconnectTimer);
		this.verifyTimer = null; this.reconnectTimer = null;
		this.events?.close(); this.events = null;
		this.wire?.close(); this.wire = null;
		const child = this.child;
		this.child = null;
		if (child && child.exitCode === null && child.signalCode === null) {
			await new Promise<void>((resolve) => {
				const timer = window.setTimeout(() => { child.kill('SIGKILL'); resolve(); }, 1500);
				child.once('exit', () => { window.clearTimeout(timer); resolve(); });
				child.kill();
			});
		}
		this.deviceId = ''; this.lastVerified = 0; this.state = new SoloistState(); this.reconnects = [];
		this.plugin.queue?.clear();
		this.update('off', 'Soloist is off. Spotify Connect controls remain available.');
		this.plugin.notifyPlaybackChanged();
	}
}
