(function () {
  // サーバーの無い配信版（GitHub Pages）。coach.js はこれを見て、指摘を GitHub の画面で開く
  window.BF_STATIC = true;
  var params = new URLSearchParams(location.search);
  var SEAT = params.get('seat');
  // 対戦画面だけを直に開いたら、ボットの作業役がいる bot.html で開き直す（振り返りは相手がいらないのでそのまま）
  if (window.parent === window && !params.has('review')) location.replace('/bot.html' + location.search);
  // コーチング（相手の手札も見る）と画面確認（記録を学習に使わない）は、Mac のサーバーと同じく URL で決める
  var COACH = params.get('coach') === '1', TEST = params.get('test') === '1';
  var handlers = {};
  var announced = false;
  var socket = {
    emit: function (ev, payload) {
      if (ev === 'act') window.parent.postMessage({ type: 'bf:act', action: payload }, '*');
    },
    on: function (ev, cb) {
      (handlers[ev] = handlers[ev] || []).push(cb);
      if (ev === 'state' && !announced) {
        announced = true;
        window.parent.postMessage({ type: 'bf:hello', seat: SEAT, coach: COACH, test: TEST }, '*');
      }
    },
    io: { on: function () {} }
  };
  // 「指摘」を書いている間、ボットの手を止める
  window.BF_COACH_PAUSE = function (sec) { window.parent.postMessage({ type: 'bf:pause', sec: sec }, '*'); };
  window.io = function () { return socket; };
  window.addEventListener('message', function (e) {
    var d = e.data || {};
    if (d.type === 'bf:state') {
      d.state.ports = { bot: location.port, self: location.port };   // 遊び方を選んだときの行き先。配信版は同じ場所
      (handlers['state'] || []).forEach(function (cb) { cb(d.state); });
    }
  });
})();
