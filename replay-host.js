// 再生画面（replay.html）：記録の種と操作を、ブラウザの中のゲームに順に打ち直し、いつもの対戦画面（枠の中の index.html）に見せる。
// 記録は replays/<名前>.json（node tools/replay-view.js <記録> --web <名前> で作る）。replay.html?r=<名前> で開く。
// 進むときは演出つき、戻るときは最初から演出なしで打ち直して、その盤面を見せる。枠の中からの操作は受け付けない（見るだけ）。
(function () {
  var BF = window.module.exports;   // replay-engine.js（記録を打ち直す機能のある engine。配信サイトの engine.js とは別に置く）
  var $ = function (id) { return document.getElementById(id); };
  var CAST_DELAY = 700;
  var AREA_JP = {left: 'レフト', center: 'センター', right: 'ライト', item: 'アイテム'};
  var PHASE_JP = {deck: 'デッキ選択', charge: 'チャージ', main: 'メイン', attack: 'アタック', final: 'ファイナル'};
  var data = null, moves = [], names = ['P1', 'P2'];
  var game = null, at = 0, busy = false, pane = null, paneReady = false;
  var tick = function () { return new Promise(function (r) { setTimeout(r, 0); }); };
  var pn = function (s) { return String(s == null ? '' : s).replace(/⟪P([01])⟫/g, function (_, i) { return names[+i]; }); };

  // 手前の席（0）の画面に、相手の手札も表にして送る
  function broadcast() {
    if (!pane || !paneReady || !game) return;
    var v = game.view(0);
    v.mode = 'self';
    v.canUndo = false;   // 見るだけなので「1手戻す」は出さない
    v.players[1].hand = game.view(1).players[1].hand;
    v.players[0].name = names[0]; v.players[1].name = names[1];
    pane.postMessage({type: 'bf:state', state: JSON.parse(pn(JSON.stringify(v)))}, '*');
  }
  window.addEventListener('message', function (e) {
    var d = e.data || {};
    if (d.type === 'bf:hello') { pane = e.source; paneReady = true; broadcast(); }
    // bf:act（枠の中で押した操作）は無視する
  });

  // その操作が打てる状態になるまで待つ（記録したときは画面を見てから打っていた）
  function ready(m) {
    var g = game;
    if (g.G.over !== null) return true;
    // 記録したときと再生したときで質問の番号が違うことがある（続けて遊ぶと番号が進む）。選べる答えで待つ
    if (m.a.t === 'answer') return !!(g.pending[m.pi] && g.pending[m.pi].labels[m.a.i] !== undefined);
    if (m.a.t === 'undo') return g.canUndo(m.pi);
    if (m.a.t === 'next' || m.a.t === 'fighter' || m.a.t === 'card') return !g.busy;
    return !g.busy || g.pending[0] || g.pending[1];
  }
  async function settle(m) {
    for (var z = 0; z < 20000; z++) { if (ready(m)) return true; await (game.busy && CAST_DELAY ? new Promise(function (r) { setTimeout(r, 20); }) : tick()); }
    return false;
  }

  // 答えは、いま出ている質問の番号に合わせて打つ（記録時の番号は前の試合から続いていることがある）
  function liveMove(m) {
    if (m.a.t === 'answer' && game.pending[m.pi]) return {pi: m.pi, a: Object.assign({}, m.a, {id: game.pending[m.pi].id})};
    return m;
  }

  function describe(m) {
    var g = game, a = m.a;
    if (a.t === 'answer') { var pr = g.pending[m.pi]; return pr ? pn('「' + pr.title + '」→「' + pr.labels[a.i] + '」') : '答える'; }
    if (a.t === 'card') {
      var all = []; g.G.p.forEach(function (p) { all = all.concat(p.hand, Object.values(p.field).filter(Boolean)); });
      var c = all.find(function (x) { return x.uid === a.uid; });
      if (!c) return 'カードを選ぶ';
      var where = Object.keys(g.G.p[c.owner].field).find(function (k) { return g.G.p[c.owner].field[k] === c; });
      if (!where) return g.G.phase === 'charge' ? '手札の「' + c.d.name + '」をチャージ' : '手札の「' + c.d.name + '」を使う';
      if (g.G.phase === 'attack') return (c.owner === m.pi ? '攻撃に' + AREA_JP[where] + 'の「' + c.d.name + '」を選ぶ' : '相手の' + AREA_JP[where] + 'の「' + c.d.name + '」を攻撃');
      return (c.owner === m.pi ? '' : '相手の') + AREA_JP[where] + 'の「' + c.d.name + '」を選ぶ';
    }
    if (a.t === 'next') return '次へ（' + (PHASE_JP[g.G.phase] || g.G.phase) + 'フェイズを終える）';
    if (a.t === 'fighter') return 'ファイターを攻撃';
    if (a.t === 'undo') return '1手戻す';
    return a.t;
  }

  function show() {
    var m = moves[at];
    var done = !m || game.G.over !== null;
    $('who').textContent = done ? '決着' : names[m.pi];
    $('who').className = 'who ' + (done ? '' : 's' + m.pi);
    $('next-text').textContent = done
      ? (game.G.over !== null ? names[game.G.over.i !== undefined ? game.G.over.i : game.G.over] + 'の勝ち' : '記録の終わり')
      : describe(m);
    $('count').textContent = at + ' / ' + moves.length;
    $('prev').disabled = busy || at === 0;
    $('fwd').disabled = busy || done;
    $('busy').hidden = !busy;
  }

  // 最初から k 手目の前まで、演出なしで打ち直す
  async function rebuild(k) {
    game = BF.createGame(broadcast, {castDelay: 0, botSeat: data.botSeat, seed: data.seed});
    for (var i = 0; i < data.moves.length; i++) {
      var m = data.moves[i];
      if (m === moves[k]) break;
      if (!m.ok) continue;
      await settle(m);
      var lm = liveMove(m);
      game.act(lm.pi, lm.a);
    }
    if (moves[k]) await settle(moves[k]);
    game.setCastDelay(CAST_DELAY);
    at = k;
  }

  async function back(k) {
    if (busy) return;
    busy = true; show();
    await rebuild(Math.max(0, k));
    busy = false;
    // 画面を読み直す（読み直した画面は、今までの演出を流さずに今の盤面から始める）
    paneReady = false;
    $('pane').contentWindow.location.reload();
    show();
  }
  async function forward() {
    if (busy || at >= moves.length || game.G.over !== null) return;
    busy = true; show();
    var m = moves[at], lm = liveMove(m);
    game.act(lm.pi, lm.a);
    at++;
    if (moves[at]) await settle(moves[at]);
    busy = false; show();
  }

  $('fwd').onclick = forward;
  $('prev').onclick = function () { back(at - 1); };
  $('first').onclick = function () { back(0); };
  document.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowRight') { forward(); e.preventDefault(); }
    if (e.key === 'ArrowLeft') { back(at - 1); e.preventDefault(); }
  });

  (async function () {
    var r = new URLSearchParams(location.search).get('r') || 'sonnet55-vs-bot';
    try {
      var res = await fetch('replays/' + encodeURIComponent(r) + '.json');
      if (!res.ok) throw new Error(res.status);
      data = await res.json();
    } catch (e) { $('next-text').textContent = '記録を読めませんでした（' + r + '）'; return; }
    names = data.names || names;
    // デッキ選びと、記録したときに効かなかった操作は飛ばす
    var g0 = BF.createGame(function () {}, {castDelay: 0, botSeat: data.botSeat, seed: data.seed});
    game = g0;
    var started = false;
    moves = [];
    for (var i = 0; i < data.moves.length; i++) {
      var m = data.moves[i];
      if (!m.ok) continue;
      if (!started) {
        await settle(m);
        if (game.G.phase !== 'deck') started = true;
      }
      if (started) moves.push(m);
      else { var l0 = liveMove(m); game.act(l0.pi, l0.a); }
    }
    $('title').textContent = names[0] + '（' + data.decks[0] + '）対 ' + names[1] + '（' + data.decks[1] + '）';
    busy = true; show();
    await rebuild(0);
    busy = false;
    $('pane').src = 'index.html?seat=0';
    show();
  })();
})();
