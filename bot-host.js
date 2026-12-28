// ボット対戦の橋渡し。画面（iframe の index.html と socket-shim.js）とボットの作業役（bot-worker.js）の間で、
// 操作と盤面をそのまま受け渡す。試合の途中は端末に残し、開き直したら続きから始める（resume.js）
(function () {
  var MKEY = 'bf_match_bot';
  var worker = new Worker(window.BF_BOT_URL || '/bot-worker.js');
  worker.addEventListener('error', e => console.error('BOT_WORKER_ERROR',e.message));
  // 前に閉じた試合があれば、その続きから始める
  var last = null;
  try { last = JSON.parse(localStorage.getItem(MKEY)); } catch (e) { /* 初めて */ }
  worker.postMessage({ type: 'bf:start', match: last });
  var pane = null;
  worker.addEventListener('message', function (e) {
    var d = e.data || {};
    if (d.type === 'bf:state' && pane) pane.postMessage(d, '*');
    if (d.type === 'bf:save') try { localStorage.setItem(MKEY, JSON.stringify(d.match)); } catch (err) { console.error(err); }
  });
  window.addEventListener('message', function (e) {
    var d = e.data || {};
    if (d.type === 'bf:hello') {
      pane = e.source;
      // 枠の中の URL（coach=1 など）をタブの URL にも写す。読み込み直しても同じ画面に戻る
      // ファイル版は枠の中の URL を読めないので、そのまま
      try { history.replaceState(null, '', location.pathname + pane.location.search); } catch (err) { /* ファイル版 */ }
      worker.postMessage({ type: 'bf:hello', coach: d.coach });
      return;
    }
    if (d.type === 'bf:pause' && e.source === pane) { worker.postMessage({ type: 'bf:pause', sec: d.sec }); return; }
    if (d.type === 'bf:act' && e.source === pane) worker.postMessage({ type: 'bf:act', action: d.action });
  });
})();
