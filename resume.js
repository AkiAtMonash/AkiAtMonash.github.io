// Mac のサーバーは、画面を閉じても試合を持ち続ける。配信版は画面と一緒に消えるので、
// 乱数の種と全部の操作を端末に残し、開き直したときに最初から打ち直して続きに戻す（自分同士は host.js、ボット対戦は bot-worker.js が使う）
(function (root) {
  var tick = function () { return new Promise(function (r) { setTimeout(r, 0); }); };
  // 記録したときと同じ盤面になるのを待って、1手ずつ打つ。before(m) は打つ直前に呼ぶ。
  // ルールを直した後などで同じ盤面にならなければ false（続きに戻さず、新しい試合にする）
  async function replay(game, moves, before) {
    for (var k = 0; k < moves.length; k++) {
      var m = moves[k];
      if (!m.ok) continue;
      var free = m.a.t === 'next' || m.a.t === 'fighter' || m.a.t === 'card' || m.a.t === 'undo';
      for (var z = 0; game._.fingerprint() !== m.k || (free && game.busy); z++) {
        if (z > 300) return false;
        await tick();
      }
      if (before) before(m);
      game.act(m.pi, m.a);
      await tick();
    }
    // 最後の操作の処理が、次に人が打てるところまで進むのを待つ
    for (var y = 0; y < 300 && game.busy && !game.pending[0] && !game.pending[1]; y++) await tick();
    return true;
  }
  // 残した試合の続きを持つゲームを作る。戻せなければ新しい試合。make(設定) はゲームを作る関数
  async function open(saved, make, before) {
    if (saved && saved.moves && saved.moves.length) {
      try {
        var game = make({ castDelay: 0, firstSeed: saved.seed });
        if (await replay(game, saved.moves, before)) { game.setCastDelay(700); return { game: game, resumed: true }; }
      } catch (e) { console.error(e); }
    }
    return { game: make({ castDelay: 700 }), resumed: false };
  }
  root.bfResume = { open: open };
})(typeof self !== 'undefined' ? self : globalThis);
