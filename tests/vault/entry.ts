import SpotifyControlPlugin from '../../src/main';
import { fixture } from './spotify-fixture.cjs';
export default class SilentReviewPlugin extends SpotifyControlPlugin {
 async loadSettings() {
  await super.loadSettings();
  this.settings.tokens = { access_token: 'silent-fixture-token', refresh_token: 'silent-fixture-refresh', token_type: 'Bearer', expires_in: 86400 * 365, expires_at: Date.now() + 86400000 * 365, scope: 'user-read-playback-state user-modify-playback-state user-read-currently-playing user-library-read user-library-modify' };
  this.settings.soloistAutoStart = false;
  this.settings.soloistPath = FIXTURE_EXECUTABLE;
 }
 async onload() {
  if (this.app.vault.getName() !== 'Spotify Control Test Vault') throw new Error('This silent build is restricted to its disposable test vault.');
  window.open = (url) => { fixture.opened.push(String(url)); return null; };
  HTMLMediaElement.prototype.play = () => Promise.reject(new Error('Audio is disabled in this test vault.'));
  await super.onload();
  // Test-only build never accepts a real Soloist executable.
  this.settings.soloistPath = FIXTURE_EXECUTABLE;
  this.settings.soloistAutoStart = false;
  const start = this.soloist.start.bind(this.soloist);
  this.soloist.start = () => this.settings.soloistPath === FIXTURE_EXECUTABLE ? start() : Promise.reject(new Error('This vault only runs the silent Soloist fixture.'));
  this.app.workspace.onLayoutReady(() => {
   const badge = document.body.createDiv({ text: 'SILENT TEST VAULT · SIMULATED SPOTIFY', cls: 'sc-test-badge' });
   this.register(() => badge.remove());
   void this.activateView();
  });
 }
}
declare const FIXTURE_EXECUTABLE: string;
