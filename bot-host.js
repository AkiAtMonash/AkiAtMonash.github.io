// ボット対戦の橋渡し。画面（iframe の index.html と socket-shim.js）とボットの作業役（bot-worker.js）の間で、
// 操作と盤面をそのまま受け渡す。決着した試合の記録はこの端末に貯め、GitHub のリポジトリへ送る
// （ai-matches/phone/ に置くと、GitHub Actions が今までと同じ真似の学習にかける）
(function () {
  var REPO = 'AkiAtMonash/PJ_buddyfight-app';
  var QKEY = 'bf_phone_records', TKEY = 'bf_gh_token';
  var MKEY = 'bf_match_bot';
  var worker = new Worker('/bot-worker.js');
  // 前に閉じた試合があれば、その続きから始める
  var last = null;
  try { last = JSON.parse(localStorage.getItem(MKEY)); } catch (e) { /* 初めて */ }
  worker.postMessage({ type: 'bf:start', match: last });
  var pane = null;
  worker.addEventListener('message', function (e) {
    var d = e.data || {};
    if (d.type === 'bf:state' && pane) pane.postMessage(d, '*');
    if (d.type === 'bf:record') saveRecord(d.name, d.text);
    if (d.type === 'bf:save') try { localStorage.setItem(MKEY, JSON.stringify(d.match)); } catch (err) { console.error(err); }
  });
  window.addEventListener('message', function (e) {
    var d = e.data || {};
    if (d.type === 'bf:hello') {
      pane = e.source;
      // 枠の中の URL（coach=1 など）をタブの URL にも写す。読み込み直しても同じ画面に戻る
      history.replaceState(null, '', location.pathname + pane.location.search);
      worker.postMessage({ type: 'bf:hello', coach: d.coach, test: d.test });
      return;
    }
    if (d.type === 'bf:pause' && e.source === pane) { worker.postMessage({ type: 'bf:pause', sec: d.sec }); return; }
    if (d.type === 'bf:act' && e.source === pane) worker.postMessage({ type: 'bf:act', action: d.action });
  });

  // ---- 記録を貯めて送る ----
  var load = function () { try { return JSON.parse(localStorage.getItem(QKEY) || '[]'); } catch (e) { return []; } };
  var store = function (q) { localStorage.setItem(QKEY, JSON.stringify(q)); showBadge(); };
  var token = function () { return localStorage.getItem(TKEY) || ''; };
  var toB64 = function (bytes) { var s = ''; for (var i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); };
  // 記録は1試合で数百KBになるので、端末に貯める前に gzip で縮める（GitHub に置く形も .jsonl.gz）
  function gzip(text) {
    var stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
    return new Response(stream).arrayBuffer().then(function (b) { return toB64(new Uint8Array(b)); });
  }
  function saveRecord(name, text) {
    gzip(text).then(function (b64) {
      var q = load();
      q.push({ name: name.replace(/\.jsonl$/, '') + '.jsonl.gz', b64: b64 });
      store(q);
      upload();
    });
  }
  var sending = false;
  function upload() {
    var q = load();
    if (sending || !q.length || !token() || !navigator.onLine) return showBadge();
    sending = true;
    var r = q[0];
    fetch('https://api.github.com/repos/' + REPO + '/contents/ai-matches/phone/' + encodeURIComponent(r.name), {
      method: 'PUT',
      headers: { 'Authorization': 'Bearer ' + token(), 'Accept': 'application/vnd.github+json' },
      body: JSON.stringify({ message: 'chore(ai): スマホのボット対戦の記録 ' + r.name, content: r.b64 }),
    }).then(function (res) {
      sending = false;
      // 422 は同じ名前がもうある（送れたのに返事を受け取れなかった）。送れたものとして消す
      if (res.ok || res.status === 422) { store(load().filter(function (x) { return x.name !== r.name; })); return upload(); }
      lastError = res.status === 401 || res.status === 403 || res.status === 404 ? '鍵が使えません（' + res.status + '）' : '送れませんでした（' + res.status + '）';
      showBadge();
    }).catch(function () { sending = false; lastError = '通信できませんでした'; showBadge(); });
  }
  var lastError = '';
  var badge = document.createElement('button');
  badge.id = 'record-badge';
  badge.onclick = function () {
    var t = prompt('GitHub の鍵（このリポジトリの Contents に書ける fine-grained token）を貼ってください。空にすると消します。', token());
    if (t === null) return;
    if (t.trim()) localStorage.setItem(TKEY, t.trim()); else localStorage.removeItem(TKEY);
    lastError = '';
    upload();
  };
  var paneEl = document.getElementById('pane');
  paneEl.addEventListener('load', showBadge);
  function showBadge() {
    var n = load().length;
    // 送る記録があるときだけ出す。デッキ作成の画面では、下のボタンに重なるので出さない
    var making = /decks\.html/.test(paneEl.contentWindow.location.pathname);
    badge.textContent = making || !n ? '' : !token() ? '記録の送り先を設定' : lastError ? '記録 ' + n + '件 未送信：' + lastError : n ? '記録 ' + n + '件 送信待ち' : '';
    badge.style.display = badge.textContent ? '' : 'none';
  }
  document.addEventListener('DOMContentLoaded', function () { document.body.appendChild(badge); showBadge(); upload(); });
  window.addEventListener('online', upload);
})();
