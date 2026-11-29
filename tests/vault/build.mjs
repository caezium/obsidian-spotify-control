import { build } from 'esbuild';
import { mkdir, copyFile, writeFile, access, readFile, chmod } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { builtinModules } from 'node:module';
const vault = resolve('../Spotify Control Test Vault');
const plugin = join(vault, '.obsidian/plugins/spotify-control');
await mkdir(plugin, { recursive: true });
const shim = resolve('tests/vault/obsidian-shim.cjs');
const daemon = resolve('.scguard/soloist-fixture');
await mkdir(resolve('.scguard'), { recursive: true });
await writeFile(daemon, (await readFile('tests/fixtures/soloist.cjs', 'utf8')).replace(/^#![^\n]+/, '#!' + process.execPath));
await chmod(daemon, 0o700);
await build({ entryPoints: ['tests/vault/entry.ts'], bundle: true, platform: 'node', format: 'cjs', target: 'es2018', supported: { 'dynamic-import': false }, outfile: join(plugin, 'main.js'), define: { FIXTURE_EXECUTABLE: JSON.stringify(daemon) }, external: ['electron', ...builtinModules, ...builtinModules.map((m) => `node:${m}`)], plugins: [{ name: 'silent-spotify', setup(b) { b.onResolve({ filter: /^obsidian$/ }, (args) => args.importer === shim ? { path: 'obsidian', external: true } : { path: shim }); } }] });
await copyFile('manifest.json', join(plugin, 'manifest.json'));
await copyFile('styles.css', join(plugin, 'styles.css'));
const badge = '.sc-test-badge { position:fixed; left:50%; transform:translateX(-50%); bottom:8px; background:#324139; color:#e4f2e8; border:1px solid #5b7767; border-radius:6px; padding:5px 12px; font:11px var(--font-interface); letter-spacing:.06em; pointer-events:none; z-index:10000; }';
const { appendFile } = await import('node:fs/promises'); await appendFile(join(plugin, 'styles.css'), '\n' + badge);
try { await access(join(plugin, 'data.json')); } catch {
 await writeFile(join(plugin, 'data.json'), JSON.stringify({ clientId: 'silent-fixture-client', tokensStored: { plain: { access_token: 'silent-fixture-token', refresh_token: 'silent-fixture-refresh', expires_in: 86400 * 365, expires_at: Date.now() + 86400000 * 365, token_type: 'Bearer', scope: 'user-read-playback-state user-modify-playback-state user-read-currently-playing' } }, hoverRevealControls: false, enableLyrics: true, enableQueue: true, lyricsPosition: 'below', soloistAutoStart: false, quickPins: [{ uri: 'spotify:playlist:focus', name: 'Evening Focus', subtitle: 'Playlist · pinned in this vault' }, { uri: 'spotify:album:quiet', name: 'Quiet Hours', subtitle: 'Album · Studio Fixture' }, { uri: 'spotify:show:notes', name: 'Design Notes', subtitle: 'Podcast' }] }, null, 2));
 await writeFile(join(vault, '.obsidian/community-plugins.json'), '["spotify-control"]');
 await writeFile(join(vault, '.obsidian/app.json'), JSON.stringify({ showInlineTitle: true }));
 await writeFile(join(vault, 'Review.md'), '# Spotify Control review\n\nThis is a disposable test vault. All Spotify responses are simulated and audio is disabled.\n\n## Listening while writing\n\nThe player stays beside the note. Use **Capture** to keep a song, its lyrics, or a link with your writing.\n\n## Capture test\n\n');
}
console.log(vault);
