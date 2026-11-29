exports.Platform = { isDesktop: true };
exports.FileSystemAdapter = class { constructor(base) { this.base = base; } getBasePath() { return this.base; } };
exports.Notice = class { static messages = []; constructor(message) { this.constructor.messages.push(message); } };
exports.Modal = class {};
exports.SuggestModal = class {};
exports.MarkdownView = class {};
exports.setIcon = (element, icon) => { element.icon = icon; };
exports.requestUrl = (...args) => global.__spotifyRequest(...args);
