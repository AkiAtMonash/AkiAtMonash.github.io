// サーバーの無い配信版（GitHub Pages）で、Mac のサーバーの代わりにデッキの読み書きに答える。
// 画面（game.js・decks.js）は Mac と同じものを使い、fetch の行き先だけをここで受ける。
// 自分のデッキはこの端末に保存する。my-decks.json（Mac で作ったデッキの写し）にあるものは、初めて見たときに1回だけ足す
(function () {
  var KEY = 'bf_my_decks', real = window.fetch.bind(window), data = null;
  var json = function (path) {
    if (path === '/my-decks.json' && !navigator.onLine) return Promise.resolve({decks:[]});
    if (window.BF_CATALOG) return Promise.resolve(path === '/catalog.json' ? window.BF_CATALOG : {decks:[]});
    return real(path, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(path + ' ' + r.status); return r.json(); }); };
  function setup() {
    data = data || Promise.all([json('/catalog.json'), json('/my-decks.json').catch(function () { return { decks: [] }; })]).then(function (r) {
      var rules = window.deckRules(r[0]);
      window.BF_DECK_VALID = rules.valid;
      var mine = read(), added = false;
      // 前のファイル版から初回だけ移す。元のデータは残す。
      if (window.BF_CATALOG && !mine.migrated) {
        const old = JSON.parse(localStorage.getItem('buddyfight.decks.v1') || '{}');
        const imported = (old.decks || []).filter(d => rules.valid(d,true));
        mine.decks.push(...imported);
        mine.migrated = true;
        added = true;
      }
      r[1].decks.forEach(function (d) {
        var id = JSON.stringify(d);
        if (mine.seen.indexOf(id) >= 0) return;
        mine.seen.push(id);
        mine.decks.push(d);
        added = true;
      });
      if (added) { mine.version++; write(mine); }
      return { catalog: r[0], rules: rules };
    });
    data.catch(function () { data = null; });
    return data;
  }
  function read() {
    try { var x = JSON.parse(localStorage.getItem(KEY)); if (x && x.decks) return x; } catch (e) { /* 初めて */ }
    return { version: 0, decks: [], seen: [] };
  }
  function write(x) { localStorage.setItem(KEY, JSON.stringify(x)); }
  var reply = function (body, status) { return new Response(body === undefined ? '' : JSON.stringify(body), { status: status || 200, headers: { 'Content-Type': 'application/json' } }); };
  window.fetch = function (url, opt) {
    var path = typeof url === 'string' ? url.split('?')[0] : '';
    if (path === '/ensure/self') return Promise.resolve(reply({ ok: true }));
    if (path === '/coach/match-reports' || path === '/coach/reports') return Promise.resolve(reply({ reports: [] }));
    if (path !== '/catalog' && path !== '/deck-list' && path !== '/my-decks') return real(url, opt);
    return setup().then(function (d) {
      var mine = read();
      if (path === '/catalog') return reply(d.catalog);
      if (path === '/deck-list') return reply(d.rules.list(mine.decks));
      if (!opt || !opt.method || opt.method === 'GET') return reply({ version: mine.version, decks: mine.decks });
      var r = d.rules.update({ version: mine.version }, JSON.parse(opt.body));
      if (r.status !== 200) return reply(undefined, r.status);
      write(Object.assign(mine,r.next));
      return reply(r.next);
    });
  };
  window.BF_DECKS_READY = setup;
})();
