(function () {
  var BF = window.module.exports; // {createGame, DECKS, imgFile}
  var KEY = 'bf_match_self';
  var seats = {}; // seat番号 -> iframe の window
  var game = null, saved = 0;
  function broadcast() {
    if (!game) return;   // 続きに戻している途中
    for (var seat in seats) {
      var s = +seat;
      var v = game.view(s);
      v.mode = 'self';
      seats[seat].postMessage({ type: 'bf:state', state: v }, '*');
    }
    // 閉じても続きから打てるように、試合を端末に残す（resume.js）
    var log = game.replayLog();
    if (log.seed + ':' + log.moves.length !== saved) {
      saved = log.seed + ':' + log.moves.length;
      try { localStorage.setItem(KEY, JSON.stringify({ seed: log.seed, moves: log.moves })); } catch (e) { console.error(e); }
    }
  }
  var last = null;
  try { last = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* 初めて */ }
  // 自分のデッキの確かめ（static-api.js）が使えるようになってから戻す
  Promise.resolve(window.BF_DECKS_READY()).catch(function () {}).then(function () {
    return window.bfResume.open(last, function (o) { return BF.createGame(broadcast, Object.assign({ botSeat: -1 }, o)); });
  }).then(function (r) { game = r.game; broadcast(); });
  window.addEventListener('message', function (e) {
    var d = e.data || {};
    if (d.type === 'bf:hello') { seats[String(d.seat)] = e.source; broadcast(); return; }
    if (d.type === 'bf:act' && game) {
      var seat = null;
      for (var k in seats) if (seats[k] === e.source) seat = +k;
      if (seat !== null && d.action && typeof d.action.t === 'string') {
        Promise.resolve(game.act(seat, d.action)).catch(function (err) { console.error(err); });
      }
    }
  });
})();
