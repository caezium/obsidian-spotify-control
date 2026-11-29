import { MarkdownView, Menu, Modal, Notice, Setting, setIcon } from 'obsidian';
import type SpotifyControlPlugin from './main';
import type { QuickAccessItem } from './types';
import { parseSpotifyResource } from './util';
import { SpotifySearchModal } from './search';

type LikeState = { phase: 'unknown' } | { phase: 'loading' } | { phase: 'ready'; saved: boolean } | { phase: 'saving'; saved: boolean };

export class PlayerTools {
	private uri = '';
	private libraryAccess = false;
	private likeState: LikeState = { phase: 'unknown' };
	private retryAt = 0;
	private generation = 0;
	private like: HTMLButtonElement;
	private capture: HTMLButtonElement;
	private unsubscribe: () => void;
	constructor(private plugin: SpotifyControlPlugin, parent: HTMLElement) {
		const bar = parent.createDiv({ cls: 'sc-tools', attr: { 'aria-label': 'Music tools' } });
		const button = (label: string, icon: string, action: (event: MouseEvent) => void) => {
			const el = bar.createEl('button', { cls: 'sc-tool', attr: { 'aria-label': label, title: label } });
			setIcon(el, icon);
			el.addEventListener('click', action);
			return el;
		};
		const search = button('Search Spotify', 'search', () => new SpotifySearchModal(plugin.app, plugin).open());
		search.addClass('sc-search-trigger');
		search.createSpan({ text: 'Find music' });
		const more = button('More music options', 'ellipsis', () => {
			const menu = new Menu().setUseNativeMenu(false);
			menu.addItem((item) => item.setTitle('Pins and recent').setIcon('library').onClick(() => new QuickAccessModal(plugin).open()));
			menu.addSeparator();
			menu.addItem((item) => item.setTitle('Compact player').setIcon('panel-right').setChecked(plugin.settings.compactPlayer).onClick(async () => {
				plugin.settings.compactPlayer = !plugin.settings.compactPlayer;
				await plugin.saveSettings(); plugin.notifyViewsSettingsChanged();
			}));
			menu.addItem((item) => item.setTitle('Playback settings').setIcon('settings-2').onClick(() => plugin.openListeningSettings()));
			const rect = more.getBoundingClientRect();
			menu.showAtPosition({ x: rect.right, y: rect.bottom });
		});
		more.setAttr('aria-haspopup', 'menu');
		this.like = button('Save song', 'heart', () => { void this.toggleSaved(); });
		this.like.addClass('sc-like');
		const capture = button('Capture to note', 'notebook-pen', () => {
			const menu = new Menu().setUseNativeMenu(false);
			for (const [id, title] of [
				['insert-now-playing', 'Insert into current note'],
				['create-now-playing-note', 'Create or open song note'],
				['insert-now-playing-lyrics', 'Insert lyrics into current note'],
				['copy-now-playing-lyrics', 'Copy lyrics'],
				['save-now-playing-lyrics', 'Save lyrics file'],
			]) menu.addItem((item) => item.setTitle(title).onClick(async () => {
					if (id === 'insert-now-playing' || id === 'insert-now-playing-lyrics') {
						const note = plugin.app.workspace.getMostRecentLeaf();
						if (note?.view instanceof MarkdownView) plugin.app.workspace.setActiveLeaf(note, { focus: true });
					}
					await plugin.captureActions.get(id)?.();
				}));
			const rect = capture.getBoundingClientRect();
			menu.showAtPosition({ x: rect.left, y: rect.bottom });
		});
		capture.setAttr('aria-haspopup', 'menu');
		capture.createSpan({ text: 'Capture' });
		capture.addClass('sc-capture-action');
		this.capture = capture;
		const localStatus = parent.createEl('button', { cls: 'sc-local-status', attr: { role: 'status', 'aria-live': 'polite' } });
		localStatus.addEventListener('click', () => plugin.openListeningSettings());
		const drawStatus = () => {
			const phase = plugin.soloist.phase;
			const visible = phase !== 'off' && phase !== 'ready';
			localStatus.setCssStyles({ display: visible ? 'block' : 'none' });
			localStatus.setText(plugin.soloist.status);
		};
		this.unsubscribe = plugin.soloist.subscribe(drawStatus);
		drawStatus();
		this.drawLike();
	}
	destroy() { ++this.generation; this.unsubscribe(); }
	attachTrackAction(parent: HTMLElement) { parent.appendChild(this.like); }
	attachCapture(parent: HTMLElement) { parent.appendChild(this.capture); }
	update(uri: string) {
		if (uri !== this.uri || this.libraryAccess !== this.plugin.hasLibraryAccess) {
			++this.generation;
			this.libraryAccess = this.plugin.hasLibraryAccess;
			this.uri = uri;
			this.likeState = { phase: 'unknown' };
			this.retryAt = 0;
		}
		this.drawLike();
		if (this.likeState.phase === 'unknown' && Date.now() >= this.retryAt) void this.readSaved();
	}
	private async readSaved() {
		const uri = this.uri;
		if (!uri.startsWith('spotify:track:') || !this.libraryAccess || this.likeState.phase !== 'unknown') return;
		const generation = ++this.generation;
		this.likeState = { phase: 'loading' };
		this.drawLike();
		try {
			const saved = await this.plugin.api.isSaved(uri);
			if (generation !== this.generation) return;
			this.likeState = { phase: 'ready', saved };
		} catch {
			if (generation !== this.generation) return;
			this.likeState = { phase: 'unknown' };
			this.retryAt = Date.now() + 5000;
		} finally {
			if (generation === this.generation) this.drawLike();
		}
	}
	private drawLike() {
		const state = this.likeState;
		const isTrack = this.uri.startsWith('spotify:track:');
		const saved = 'saved' in state ? state.saved : null;
		this.like.disabled = !isTrack || state.phase === 'loading' || state.phase === 'saving';
		this.like.toggleClass('is-active', saved === true);
		this.like.setAttr('aria-pressed', saved === null ? 'mixed' : String(saved));
		const label = !isTrack ? 'Liked songs are available for music tracks' : !this.libraryAccess ? 'Connect library to save songs' : state.phase === 'loading' ? 'Checking liked-song status' : saved === null ? 'Retry liked-song status' : saved ? 'Remove from liked songs' : 'Save to liked songs';
		setIcon(this.like, isTrack && this.libraryAccess && state.phase === 'unknown' ? 'circle-help' : 'heart');
		this.like.setAttr('aria-label', label);
		this.like.setAttr('title', label);
	}
	private async toggleSaved() {
		if (!this.uri.startsWith('spotify:track:') || this.likeState.phase === 'saving' || this.likeState.phase === 'loading') return;
		if (!this.plugin.hasLibraryAccess) {
			new LibraryAccessModal(this.plugin).open();
			return;
		}
		if (this.likeState.phase === 'unknown') { await this.readSaved(); return; }
		const generation = ++this.generation;
		const uri = this.uri;
		const before = this.likeState.saved;
		this.likeState = { phase: 'saving', saved: !before };
		this.drawLike();
		try {
			await this.plugin.api.setSaved(uri, !before);
			if (generation !== this.generation) return;
			this.likeState = { phase: 'ready', saved: !before };
			new Notice(before ? 'Removed from liked songs.' : 'Saved to liked songs.');
		} catch {
			if (generation !== this.generation) return;
			this.likeState = { phase: 'unknown' };
			this.retryAt = Date.now() + 5000;
			new Notice('Could not update liked songs. Reconnect library access in settings if permission expired.');
		} finally {
			if (generation === this.generation) this.drawLike();
		}
	}
}

export class LibraryAccessModal extends Modal {
	constructor(private plugin: SpotifyControlPlugin) { super(plugin.app); }
	onOpen() {
		this.titleEl.setText('Connect your library');
		this.contentEl.createEl('p', { text: 'Approve library access to save songs and show whether the current song is already liked. Your existing playback controls keep working.' });
		new Setting(this.contentEl).addButton((b) => b.setButtonText('Connect library').setCta().onClick(async () => {
			this.plugin.settings.libraryEnabled = true;
			await this.plugin.saveSettings();
			await this.plugin.auth.beginLogin();
			this.close();
		}));
	}
}

export class QuickAccessModal extends Modal {
	constructor(private plugin: SpotifyControlPlugin) { super(plugin.app); }
	onOpen() { this.draw(); }
	private draw() {
		this.titleEl.setText('Your music');
		this.modalEl.addClass('sc-music-modal');
		this.contentEl.empty();
		this.contentEl.addClass('sc-quick-access');
		const search = this.contentEl.createEl('button', { cls: 'sc-music-search', text: 'Find something on Spotify' });
		search.addEventListener('click', () => { this.close(); new SpotifySearchModal(this.plugin.app, this.plugin).open(); });
		const pins = this.plugin.settings.quickPins;
		const recent = this.plugin.settings.quickRecent.filter((item) => !pins.some((pin) => pin.uri === item.uri));
		for (const [title, items] of [['Pinned', pins], ['Recently used', recent]] as const) {
			this.contentEl.createEl('h3', { cls: 'sc-section-label', text: title });
			if (!items.length) this.contentEl.createEl('p', { cls: 'sc-muted-copy', text: title === 'Pinned' ? 'Pin music from search to keep it here.' : 'Music you start here will appear here.' });
			for (const item of items) this.row(item);
		}
		const details = this.contentEl.createEl('details', { cls: 'sc-pin-details' });
		details.createEl('summary', { text: 'Pin a Spotify link' });
		let link = '';
		let name = '';
		new Setting(details).setName('Spotify link').setClass('sc-setup-field').addText((t) => t.setPlaceholder('Paste a Spotify URL').onChange((v) => { link = v; }));
		new Setting(details).setName('Name').setClass('sc-setup-field').addText((t) => t.setPlaceholder('Evening focus').onChange((v) => { name = v; }));
		new Setting(details).addButton((b) => b.setButtonText('Pin link').setCta().onClick(async () => {
			const resource = parseSpotifyResource(link);
			if (!resource || !name.trim()) { new Notice('Enter a Spotify link and a name.'); return; }
			await this.plugin.pinItem({ uri: resource.uri, name: name.trim(), subtitle: resource.kind });
			this.draw();
		}));
	}
	private row(item: QuickAccessItem) {
		const row = this.contentEl.createDiv({ cls: 'sc-music-row' });
		const play = row.createEl('button', { cls: 'sc-music-choice', attr: { 'aria-label': `Play ${item.name}` } });
		const icon = play.createSpan({ cls: 'sc-music-kind' });
		setIcon(icon, item.uri.startsWith('spotify:playlist:') ? 'list-music' : item.uri.startsWith('spotify:show:') ? 'podcast' : 'music-2');
		const text = play.createSpan({ cls: 'sc-music-copy' });
		text.createSpan({ cls: 'sc-search-name', text: item.name });
		text.createSpan({ cls: 'sc-search-sub', text: item.subtitle });
		play.addEventListener('click', () => { void this.plugin.playItem(item).then(() => this.close()).catch(() => new Notice('Could not start this item. Check your playback device.')); });
		const pinned = this.plugin.settings.quickPins.some((p) => p.uri === item.uri);
		const pin = row.createEl('button', { cls: 'sc-music-pin', attr: { 'aria-label': pinned ? `Unpin ${item.name}` : `Pin ${item.name}`, title: pinned ? 'Unpin' : 'Pin' } });
		setIcon(pin, pinned ? 'pin-off' : 'pin');
		pin.addEventListener('click', () => { void (async () => {
			await this.plugin.pinItem(item, !pinned);
			this.draw();
		})().catch(() => new Notice('Could not update this pin.')); });
	}
}
