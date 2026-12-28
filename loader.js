window.require = function (name) {
  if (name === 'fs') return { existsSync: function (p) { return window.BF_IMAGES.has(String(p).split('/').pop()); } };
  if (name === 'path') return { join: function () { return Array.prototype.filter.call(arguments, Boolean).join('/'); } };
  // 自分のデッキの確かめ（static-api.js が読み込む）
  if (name === './custom-decks') return { valid: function (d) { return !!window.BF_DECK_VALID && window.BF_DECK_VALID(d); } };
  throw new Error('require: ' + name);
};
window.__dirname = '';
window.module = { exports: {} };
