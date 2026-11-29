/**
 * Spotify search palette.
 *
 * Uses Obsidian's SuggestModal so it feels like the command palette.
 * Debounces input by 250ms to avoid hammering /search.
 * Results mix tracks + albums + playlists + episodes + shows, with direct
 * Play, Queue and Pin actions. Enter plays; Shift+Enter queues a track or
 * episode. All requests use the plugin's playback/API adapter.
 */

import { App, Notice, SuggestModal, setIcon } from 'obsidian';
import type SpotifyControlPlugin from './main';
import { errorMessage } from './util';

type Kind = 'track' | 'album' | 'playlist' | 'episode' | 'show';

/**
 * How an item is played by Spotify's API.
 *   - "uri" → POST /play with `uris: [uri]` (single item; supports queue)
 *   - "context" → POST /play with `context_uri: uri` (starts a collection)
 */
type PlayShape = 'uri' | 'context';

const PLAY_SHAPE: Record<Kind, PlayShape> = {
	track: 'uri',
	episode: 'uri',
	album: 'context',
	playlist: 'context',
	show: 'context',
};

interface Result {
	kind: Kind;
	name: string;
	subtitle: string;
	uri: string;
	imageUrl: string | null;
}

export class SpotifySearchModal extends SuggestModal<Result> {
	private plugin: SpotifyControlPlugin;
	private debounceHandle: number | null = null;
	private latestQuery = '';
	private queryGeneration = 0;

	constructor(app: App, plugin: SpotifyControlPlugin) {
		super(app);
		this.plugin = plugin;
		this.modalEl.addClass('sc-search-modal');
		this.setPlaceholder('Search Spotify — tracks, albums, playlists, podcasts…');
		this.emptyStateText = 'No results.';
		this.scope.register(['Shift'], 'Enter', () => {
			this.resultContainerEl.querySelector<HTMLButtonElement>('.is-selected [data-action=Queue]')?.click();
			return false;
		});
		this.setInstructions([{ command: '↵', purpose: 'play' }, { command: 'shift ↵', purpose: 'queue song' }, { command: 'esc', purpose: 'close' }]);
	}

	/**
	 * Returns results for the current query. Guards against out-of-order
	 * resolution: each call increments a generation counter, and when an
	 * in-flight fetch finally resolves, it checks whether a newer call has
	 * superseded it. Without this, fast typing could cause an older,
	 * slower-returning fetch to overwrite the newer one's results.
	 */
	getSuggestions(query: string): Promise<Result[]> {
		this.latestQuery = query;
		const myGen = ++this.queryGeneration;
		return new Promise((resolve) => {
			if (this.debounceHandle != null) window.clearTimeout(this.debounceHandle);
			this.debounceHandle = window.setTimeout(() => {
				this.fetchSuggestions(query, myGen)
					.then(resolve)
					.catch((error: unknown) => {
						console.error('[spotify-control] search failed', error);
						new Notice(`Search failed: ${errorMessage(error)}`);
						resolve([]);
					});
			}, 250);
		});
	}

	private async fetchSuggestions(query: string, generation: number): Promise<Result[]> {
		if (generation !== this.queryGeneration || query !== this.latestQuery) return [];
		if (!this.plugin.auth.isAuthed || query.trim().length === 0) return [];

		const response = await this.plugin.api.search(
			query,
			['track', 'album', 'playlist', 'episode', 'show'],
			5,
		);
		// A newer query may have fired while the API request was in flight.
		if (generation !== this.queryGeneration) return [];

		const results: Result[] = [];
		for (const track of response.tracks?.items ?? []) {
			results.push({
				kind: 'track',
				name: track.name,
				subtitle: `${track.artists.map((artist) => artist.name).join(', ')} — ${track.album.name}`,
				uri: track.uri,
				imageUrl: track.album.images?.[0]?.url ?? null,
			});
		}
		for (const album of response.albums?.items ?? []) {
			results.push({
				kind: 'album',
				name: album.name,
				subtitle: `Album — ${album.artists.map((artist) => artist.name).join(', ')}`,
				uri: album.uri,
				imageUrl: album.images?.[0]?.url ?? null,
			});
		}
		for (const playlist of response.playlists?.items ?? []) {
			if (!playlist) continue;
			results.push({
				kind: 'playlist',
				name: playlist.name,
				subtitle: `Playlist — ${playlist.owner?.display_name ?? ''}`,
				uri: playlist.uri,
				imageUrl: playlist.images?.[0]?.url ?? null,
			});
		}
		for (const episode of response.episodes?.items ?? []) {
			if (!episode) continue;
			const description = episode.description?.trim();
			results.push({
				kind: 'episode',
				name: episode.name,
				subtitle: description
					? `Episode — ${truncate(description, 80)}`
					: 'Episode',
				uri: episode.uri,
				imageUrl: episode.images?.[0]?.url ?? null,
			});
		}
		for (const show of response.shows?.items ?? []) {
			if (!show) continue;
			results.push({
				kind: 'show',
				name: show.name,
				subtitle: show.publisher
					? `Podcast — ${show.publisher}`
					: 'Podcast',
				uri: show.uri,
				imageUrl: show.images?.[0]?.url ?? null,
			});
		}
		return results;
	}

	renderSuggestion(item: Result, el: HTMLElement): void {
		el.addClass('sc-search-item');
		if (item.imageUrl) {
			const img = el.createEl('img', { cls: 'sc-search-thumb' });
			img.src = item.imageUrl;
		} else {
			el.createDiv({ cls: 'sc-search-thumb sc-search-thumb-placeholder' });
		}
		const body = el.createDiv({ cls: 'sc-search-body' });
		body.createDiv({ cls: 'sc-search-name', text: item.name });
		body.createDiv({ cls: 'sc-search-sub', text: item.subtitle });
		const kindEl = el.createDiv({ cls: 'sc-search-kind', text: item.kind });
		kindEl.addClass(`sc-kind-${item.kind}`);
		const actions = el.createDiv({ cls: 'sc-search-actions' });
		for (const action of ['Play', ...(PLAY_SHAPE[item.kind] === 'uri' ? ['Queue'] : []), 'Pin']) {
			const button = actions.createEl('button', { attr: { 'aria-label': `${action} ${item.name}`, title: action } });
			setIcon(button, action === 'Play' ? 'play' : action === 'Queue' ? 'list-plus' : 'pin');
			button.dataset.action = action;
			button.addEventListener('mousedown', (event) => { event.preventDefault(); event.stopPropagation(); });
			button.addEventListener('click', (event) => {
				event.preventDefault(); event.stopPropagation();
				void this.act(item, action).catch((error: unknown) => new Notice(errorMessage(error)));
			});
		}

	}

	onChooseSuggestion(item: Result, event: MouseEvent | KeyboardEvent): void {
		void this.act(item, event.shiftKey && PLAY_SHAPE[item.kind] === 'uri' ? 'Queue' : 'Play')
			.catch((error: unknown) => new Notice(errorMessage(error)));
	}

	private async act(item: Result, action: string) {
		if (action === 'Pin') { await this.plugin.pinItem(item); new Notice(`Pinned: ${item.name}`); }
		else if (action === 'Queue') { await this.plugin.enqueueItem(item); new Notice(`Queued: ${item.name}`); }
		else { await this.plugin.playItem(item); this.close(); }
	}

}

/** Tight ellipsis truncation for episode descriptions. */
function truncate(s: string, max: number): string {
	if (s.length <= max) return s;
	return s.slice(0, max - 1).replace(/\s+$/, '') + '…';
}
