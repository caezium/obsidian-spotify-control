import { ButtonComponent, Modal, Notice, Platform, Setting } from 'obsidian';
import type SpotifyControlPlugin from './main';
import { LibraryAccessModal } from './player-tools';

export class ListeningSettingsModal extends Modal {
	private unsubscribe: (() => void) | null = null;
	constructor(private plugin: SpotifyControlPlugin) { super(plugin.app); }
	onOpen() {
		this.titleEl.setText('Playback settings');
		this.modalEl.addClass('sc-listening-modal');
		const { contentEl, plugin } = this;
		new Setting(contentEl).setName('Compact player').addToggle((toggle) => toggle.setValue(plugin.settings.compactPlayer).onChange(async (value) => {
			plugin.settings.compactPlayer = value; await plugin.saveSettings(); plugin.notifyViewsSettingsChanged();
		}));
		new Setting(contentEl).setName('Liked songs').setDesc(plugin.hasLibraryAccess ? 'Your library is connected.' : 'Save songs from the player.').addButton((button) => button.setButtonText(plugin.hasLibraryAccess ? 'Manage access' : 'Connect').onClick(() => { this.close(); new LibraryAccessModal(plugin).open(); }));
		contentEl.createEl('h3', { cls: 'sc-section-label', text: 'Listen on this computer' });
		if (!Platform.isDesktop) {
			contentEl.createEl('p', { cls: 'sc-muted-copy', text: 'Soloist is available on desktop. You can still control your Spotify devices here.' });
			this.allSettings();
			return;
		}
		contentEl.createEl('p', { cls: 'sc-muted-copy', text: 'Soloist adds local playback for Spotify Premium. It starts muted.' });
		const status = contentEl.createDiv({ cls: 'sc-soloist-status', attr: { role: 'status', 'aria-live': 'polite' } });
		const actions = contentEl.createDiv({ cls: 'sc-soloist-actions' });
		const primary = new ButtonComponent(actions);
		const details = contentEl.createEl('details', { cls: 'sc-soloist-setup' });
		details.createEl('summary', { text: 'Setup and credentials' });
		const links = details.createEl('p', { cls: 'sc-muted-copy' });
		links.createEl('a', { text: 'Download Soloist', href: 'https://developer.spotify.com/documentation/soloist/reference/downloads-and-updates' });
		links.appendText(' · ');
		links.createEl('a', { text: 'Get your personal key', href: 'https://developer.spotify.com/dashboard/soloist' });
		let pathInput: HTMLInputElement | null = null;
		new Setting(details).setName('Executable path').setClass('sc-setup-field').addText((text) => {
			pathInput = text.inputEl;
			text.inputEl.setAttr('aria-label', 'Soloist executable path');
			text.setPlaceholder('Absolute path to the extracted executable').setValue(plugin.settings.soloistPath).onChange(async (value) => { plugin.settings.soloistPath = value; await plugin.saveSettings(); });
		});
		let key = '';
		new Setting(details).setName('Personal key').setClass('sc-setup-field').setDesc(plugin.secure.encryptionAvailable ? 'Encrypted with your OS keychain, outside this vault.' : 'Kept only for this session because OS encryption is unavailable.').addText((text) => {
			text.inputEl.type = 'password'; text.inputEl.autocomplete = 'off';
			text.inputEl.setAttr('aria-label', 'Personal Soloist key');
			text.setPlaceholder('Paste a key to add or replace it').onChange((value) => { key = value; });
		});
		const version = details.createEl('p', { cls: 'sc-build-version' });
		new Setting(details).setName('Forget pairing').setDesc('Remove the saved key, pairing and cache.').addButton((button) => button.setButtonText('Forget').onClick(async () => { await plugin.soloist.forget(); new Notice('Soloist pairing removed.'); }));
		new Setting(contentEl).setName('Start with Obsidian').addToggle((toggle) => toggle.setValue(plugin.settings.soloistAutoStart).onChange(async (value) => { plugin.settings.soloistAutoStart = value; await plugin.saveSettings(); }));
		const refresh = () => {
			status.dataset.phase = plugin.soloist.phase;
			status.setText(plugin.soloist.status);
			version.setText(plugin.soloist.version);
			primary.setButtonText(plugin.soloist.running ? 'Stop Soloist' : plugin.settings.soloistPath.trim() ? 'Start Soloist' : 'Set up Soloist');
			primary.setDisabled(plugin.soloist.phase === 'starting');
			primary.buttonEl.toggleClass('mod-cta', !plugin.soloist.running);
		};
		primary.onClick(async () => {
			if (plugin.soloist.running) { await plugin.soloist.stop(); return; }
			if (!plugin.settings.soloistPath.trim()) { details.open = true; pathInput?.focus(); return; }
			primary.setDisabled(true);
			try {
				if (key.trim()) {
					await plugin.soloist.setKey(key); key = '';
					const input = details.querySelector<HTMLInputElement>('input[type=password]');
					if (input) input.value = '';
				}
				await plugin.soloist.start();
			} catch (error) {
				details.open = true;
				new Notice(error instanceof Error ? error.message : 'Could not start Soloist.');
			} finally { refresh(); }
		});
		this.unsubscribe = plugin.soloist.subscribe(refresh);
		refresh();
		this.allSettings();
	}
	private allSettings() {
		const button = this.contentEl.createEl('button', { cls: 'sc-settings-link', text: 'All plugin settings' });
		button.addEventListener('click', () => { this.close(); this.plugin.openSettings(); });
	}
	onClose() { this.unsubscribe?.(); this.unsubscribe = null; }
}
