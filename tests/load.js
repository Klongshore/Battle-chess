// Loads the browser scripts into Node. They share the global EF namespace.
const path = require('path');
const FILES = ['anim', 'chess', 'ai', 'view', 'beasts', 'fx', 'scenes', 'render'];
if (!globalThis.EF || !globalThis.EF.Scenes) {
  globalThis.EF = globalThis.EF || {};
  for (const f of FILES) require(path.join(__dirname, '..', 'js', f + '.js'));
}
module.exports = globalThis.EF;
