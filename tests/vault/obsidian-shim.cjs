const real = require('obsidian');
const { fixture, requestUrl } = require('./spotify-fixture.cjs');
window.__spotifyTest = fixture;
module.exports = { ...real, requestUrl };
