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

  // GitHub 非公開リポジトリ（PJ_buddyfight-app の decks ブランチ）への自動保存・同期
  var TOKEN_KEY = 'bf_deck_sync_token';
  var REPO_API = 'https://api.github.com/repos/AkiAtMonash/PJ_buddyfight-app/contents/my-decks.json';
  var syncState = { state: 'idle', message: '', syncedAt: read().syncedAt || null };
  var syncing = false;
  var b64enc = function (s) {
    var bytes = new TextEncoder().encode(s), bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  };
  var b64dec = function (b) {
    var bin = atob(b.replace(/\s/g, '')), bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  };
  var getToken = function () { try { return (localStorage.getItem(TOKEN_KEY) || '').trim(); } catch (e) { return ''; } };
  var emitSync = function (updated) {
    window.dispatchEvent(new CustomEvent('bf:decks-synced', { detail: { updated: !!updated } }));
  };
  function ghFetch(url, opt) {
    var tok = getToken();
    var headers = Object.assign({ Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + tok }, (opt && opt.headers) || {});
    return real(url, Object.assign({ cache: 'no-store' }, opt || {}, { headers: headers }));
  }
  function fetchRemote() {
    return ghFetch(REPO_API + '?ref=decks').then(function (r) {
      if (r.status === 404) return { decks: [], sha: null };
      if (r.status === 401 || r.status === 403) throw Object.assign(new Error('トークンまたは権限を確認してください'), { auth: true });
      if (!r.ok) throw new Error('通信エラー (' + r.status + ')');
      return r.json().then(function (j) {
        var parsed = JSON.parse(b64dec(j.content || ''));
        return { decks: Array.isArray(parsed.decks) ? parsed.decks : [], sha: j.sha };
      });
    });
  }
  function putRemote(decks, sha, retry) {
    var body = { message: 'デッキを自動保存', branch: 'decks', content: b64enc(JSON.stringify({ decks: decks }, null, 2) + '\n') };
    if (sha) body.sha = sha;
    return ghFetch(REPO_API, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(function (r) {
      if (r.status === 409 && !retry) return fetchRemote().then(function (rem) { return putRemote(decks, rem.sha, true); });
      if (r.status === 401 || r.status === 403) throw Object.assign(new Error('トークンまたは権限を確認してください'), { auth: true });
      if (!r.ok) throw new Error('保存エラー (' + r.status + ')');
      return r.json();
    });
  }
  function mergeDecks(localList, remoteList) {
    var out = remoteList.slice(), seen = new Set(remoteList.map(function (d) { return JSON.stringify(d); }));
    localList.forEach(function (d) {
      var k = JSON.stringify(d);
      if (!seen.has(k)) { seen.add(k); out.push(d); }
    });
    return out;
  }
  function syncDecks() {
    var tok = getToken();
    if (!tok) { syncState = { state: 'idle', message: '', syncedAt: read().syncedAt || null }; emitSync(false); return Promise.resolve(); }
    if (!navigator.onLine) { syncState = { state: 'offline', message: 'オフライン（接続時に自動保存します）', syncedAt: read().syncedAt || null }; emitSync(false); return Promise.resolve(); }
    if (syncing) return Promise.resolve();
    syncing = true;
    syncState = { state: 'syncing', message: '同期中…', syncedAt: read().syncedAt || null };
    emitSync(false);
    return setup().then(function (d) {
      return fetchRemote().then(function (rem) {
        var mine = read(), validRemote = rem.decks.filter(function (x) { return d.rules.valid(x, true); });
        var updated = false, needPush = false;
        if (mine.dirty) {
          needPush = true;
        } else if (!mine.syncedAt) {
          var merged = mergeDecks(mine.decks, validRemote);
          if (JSON.stringify(merged) !== JSON.stringify(mine.decks)) { mine.decks = merged; mine.version++; updated = true; }
          if (JSON.stringify(merged) !== JSON.stringify(validRemote)) needPush = true;
        } else if (JSON.stringify(validRemote) !== JSON.stringify(mine.decks)) {
          mine.decks = validRemote; mine.version++; updated = true;
        }
        var done = needPush ? putRemote(mine.decks, rem.sha, false) : Promise.resolve();
        return done.then(function () {
          mine.dirty = false;
          mine.syncedAt = Date.now();
          write(mine);
          syncState = { state: 'ok', message: '同期済み', syncedAt: mine.syncedAt };
          emitSync(updated);
        });
      });
    }).catch(function (e) {
      syncState = { state: e && e.auth ? 'error' : 'offline', message: (e && e.message) || '通信できませんでした', syncedAt: read().syncedAt || null };
      emitSync(false);
    }).finally(function () { syncing = false; });
  }
  window.addEventListener('online', function () { if (getToken()) syncDecks(); });
  window.BF_DECK_SYNC = {
    status: function () {
      var mine = read();
      return { configured: !!getToken(), dirty: !!mine.dirty, state: syncState.state, message: syncState.message, syncedAt: mine.syncedAt || syncState.syncedAt };
    },
    setToken: function (t) {
      var v = String(t || '').trim();
      if (v) localStorage.setItem(TOKEN_KEY, v); else localStorage.removeItem(TOKEN_KEY);
      return syncDecks();
    },
    sync: syncDecks
  };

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
      if (!opt || !opt.method || opt.method === 'GET') {
        if (getToken() && !syncing && syncState.state === 'idle') syncDecks();
        return reply({ version: mine.version, decks: mine.decks });
      }
      var r = d.rules.update({ version: mine.version }, JSON.parse(opt.body));
      if (r.status !== 200) return reply(undefined, r.status);
      write(Object.assign(mine, r.next, { dirty: true }));
      if (getToken()) syncDecks();
      return reply(r.next);
    });
  };
  window.BF_DECKS_READY = setup;
})();
