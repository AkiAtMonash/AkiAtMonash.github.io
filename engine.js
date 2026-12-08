// ルールエンジン。状態はすべてサーバー側で持ち、プレイヤーへの質問は pending に置いて答えを待つ。
// カードデータは公式カードリスト（fc-buddyfight.com）。ルールは 2018/6/2 の改定より前のものを正とし、公式の詳細ルール ver.2.01（2016/1/22）に合わせている。
// 改定前の基本ルール（先攻1ターン目のドローなど）は、詳細ルール ver.3.10 の「2018/6/2 適用 ルール変更について」から逆にたどった。

const AREAS = ['left', 'center', 'right'];
const AN = {left: 'レフト', center: 'センター', right: 'ライト', item: 'アイテム'};
// 日本語版の画像は public/cardImages/jp/ に保存したものを使う（fetch-images.js、または Fandom wiki から保存）
// 保存していない画像は送らない（画面では文字だけのカードになる）。あとから足した画像もサーバーを止めずに使えるよう、無いことは覚えない
const fs = require('fs'), path = require('path');
const imgSeen = new Set();
// カード番号から公式サイトの画像のファイル名：TD01/0001 → td_01_0001.webp、PR/0053 → pr_0053.webp
// 配信サイトでは jp の画像を WebP に変換して置いている（90MB→10MB にして転送とデプロイを軽くするため）
const imgFile = id => {
  const s = id.toLowerCase(), m = s.match(/^([a-z]+)(?:-([a-z]+))?(\d*)\/(\d{4})$/);
  if (!m) return `${s.replace('/', '_')}.webp`;
  const [, a, b, n, k] = m;
  return `${a}${b || ''}${n ? `_${n}` : ''}_${k}.webp`;
};
const OFFICIAL_IMG = id => {
  const f = imgFile(id);
  if (!imgSeen.has(f) && fs.existsSync(path.join(__dirname, 'public', 'cardImages', 'jp', f))) imgSeen.add(f);
  return imgSeen.has(f) ? `/cardImages/jp/${f}` : '';
};

// 選んだカードが【対抗】で先に別の場所へ動いていることがある。無いときは何もしない
// （indexOf が -1 のまま splice すると、末尾のカードを消してしまう）
const remove = (a, x) => { const i = a.indexOf(x); if (i >= 0) a.splice(i, 1); };

// スタートデッキ（set）は15種で50枚。バディの1枚をバディゾーンに置き、代わりに「俺のバディ！」をデッキに入れて50枚。
// 2014年の世界大会の優勝デッキ（cards）は、公式のデッキレシピ（英語版）の50枚をデッキにし、バディを別に1枚置く。
// カード番号は英語版のレシピの番号。効果文・カード名・属性は公式カードリスト（fc-buddyfight.com）の日本語テキストをそのまま使う。
// 一部のカードは日本語版の番号が違う（番号ではなくカード名で引いた）：
//   BT03/0024→EB01/0048、BT01/0079→ZD01/0009、EB01/0013→BT02/0105、BT01/0044→PR/0013、
//   PR/0053→PR/0050、PR/0031→PR/0046、PR/0054→PR/0052、PR/0026→PR/0031
const GREETINGS = ['対戦ありがとうございました！', 'いいファイトでした', '楽しかったよ', 'もう一回やろう！'];

const DECKS = [
  {name: '強ドラ', flag: 'ドラゴンワールド', set: 'TD01', buddy: 'TD01/0003', local: 'dragonWorld'},
  {name: 'フォージング・ブラッド', flag: 'デンジャーワールド', set: 'TD02', buddy: 'TD02/0003', local: 'dangerWorld'},
  // 2014年 世界大会 決勝 優勝（They Yuan Qi）
  {name: '迅雷騎士団', flag: 'ドラゴンワールド', flagSet: 'TD01', local: 'dragonWorld', buddy: 'BT03/0026', cards: {
    'BT04/0001': 2, 'BT03/0024': 3, 'BT03/0002': 3, 'CP01/0004': 4, 'BT03/0026': 4, 'BT03/0047': 3, 'BT03/0080': 4,
    'BT01/0024': 4, 'BT01/0079': 3, 'BT02/0079': 2, 'TD01/0012': 3, 'CP01/0040': 3, 'BT03/0027': 2,
    'BT01/0011': 4, 'EB01/0001': 2, 'TD01/0015': 4}},
  // 2014年 世界大会 北アメリカ大陸予選 優勝（Carlos Rodriguez）
  {name: '勇者ドラム', flag: 'ダンジョンワールド', local: 'dungeonWorld', buddy: 'BT03/0036', cards: {
    'BT03/0017': 2, 'BT03/0036': 4, 'BT03/0037': 3, 'TD04/0005': 4, 'BT03/0008': 3, 'BT03/0018': 4, 'TD04/0009': 2, 'BT03/0100': 2,
    'TD04/0012': 4, 'TD04/0015': 4, 'TD04/0016': 3, 'BT03/0041': 3, 'BT03/0042': 3, 'BT03/0068': 4,
    'BT03/0020': 3, 'TD04/0019': 2}},
  // 2014年 世界大会 フィリピン予選 優勝（Jomer Yap Flores）
  {name: 'デュエルズィーガー', flag: 'エンシェントワールド', local: 'ancientWorld', buddy: 'EB01/0013', cards: {
    'EB01/0002': 2, 'EB01/0012': 4, 'EB01/0013': 4, 'EB01/0022': 3, 'EB01/0038': 4, 'PR/0053': 4, 'EB01/0005': 2,
    'BT01/0044': 3, 'EB01/0007': 4, 'EB01/0016': 4, 'EB01/0026': 2, 'EB01/0027': 4, 'EB01/0044': 4, 'PR/0031': 3, 'PR/0054': 3}},
  // 2014年 世界大会 アメリカ（テキサス）予選 優勝（Christian Rodriguez）。公式のレシピは51枚なので、パワーレイ・マキシマムを1枚減らした
  {name: 'メアリー・スー', flag: 'マジックワールド', local: 'magicWorld', buddy: 'BT02/0002', cards: {
    'BT03/0053': 2, 'BT01/0005': 2, 'BT02/0002': 4, 'BT01/0014': 4, 'BT02/0024': 4, 'BT02/0025': 4, 'BT03/0004': 1, 'PR/0026': 2,
    'BT01/0015': 3, 'BT01/0031': 4, 'BT02/0003': 2, 'BT02/0026': 4, 'BT02/0027': 4, 'BT02/0028': 4, 'BT02/0054': 4, 'BT03/0032': 1,
    'BT01/0034': 1}},
  // 令和のバディファイト「煉獄騎士VS爆竜牙」の煉獄騎士（視聴者から聞いたリスト）
  {name: '断罪 煉獄騎士団', flag: 'ダークネスドラゴンワールド', local: 'darknessDragonWorld', buddy: 'BT05/0046', cards: {
    'BT05/0046': 4, 'BT05/0010': 4, 'BT05/0024': 4, 'PP01/0039': 4, 'BT05/0118': 1, 'BT05/0121': 1, 'BT05/0023': 1, 'BT05/0049': 1,
    'BT04/0042': 4, 'BT05/0025': 4, 'BT04/0101': 4, 'TD06/0015': 3, 'BT04/0041': 3, 'BT05/0082': 3, 'BT05/0076': 1,
    'BT05/0052': 2, 'BT05/0085': 4, 'BT05/0053': 2}},
  // 令和のバディファイト「煉獄騎士VS爆竜牙」の爆竜牙（視聴者から聞いたリスト）
  {name: '爆竜牙', flag: 'ドラゴンワールド', local: 'dragonWorld', buddy: 'BT01/0021', cards: {
    'BT01/0021': 4, 'BT05/0002': 4, 'SS01/0004': 4, 'PR/0129': 4, 'TD01/0005': 4, 'TD01/0007': 2, 'EB01/0019': 2,
    'SS01/0008': 4, 'BT05/0029': 2, 'TD01/0012': 4, 'BT01/0024': 4, 'BT03/0088': 4, 'TD01/0011': 3, 'CP01/0040': 1,
    'BT01/0011': 4, 'EB01/0001': 1, 'H-BT01/0003': 1}},
  // 令和のバディファイト「大盾VS竜騎士」の月影大盾（視聴者から聞いたリスト）
  {name: '月影大盾', flag: 'カタナワールド', local: 'katanaWorld', buddy: 'PR/0063', cards: {
    'PR/0063': 4, 'BT02/0017': 4, 'PR/0178': 2, 'BT02/0038': 4, 'BT02/0037': 4, 'BT02/0018': 2, 'BT02/0098': 1,
    'BT02/0063': 4, 'BT03/0059': 4, 'BT02/0064': 3, 'EB01/0033': 2, 'EB01/0034': 2, 'BT02/0044': 4, 'PR/0014': 4,
    'PR/0055': 4, 'BT05/0006': 1, 'BT02/0008': 1}},
  // 令和のバディファイト「大盾VS竜騎士」の竜騎士（視聴者から聞いたリスト）
  {name: '竜騎士', flag: 'ドラゴンワールド', local: 'dragonWorld', buddy: 'CP01/0012', cards: {
    'CP01/0012': 4, 'BT01/0009': 4, 'CP01/0020': 2, 'BT05/0012': 2, 'CP01/0011': 4, 'BT05/0058': 4, 'BT02/0009': 2,
    'CP01/0002': 2, 'TD01/0012': 4, 'BT01/0024': 4, 'BT05/0096': 2, 'BT01/0050': 2, 'EB02/0035': 1, 'BT05/0004': 4,
    'CP01/0013': 2, 'BT05/0061': 4, 'CP01/0014': 3}},
  // 令和のバディファイト「72柱」のアスモダイ（動画の最後のデッキ紹介から）
  {name: '72柱', flag: 'マジックワールド', local: 'magicWorld', buddy: 'BT01/0006', cards: {
    'BT01/0006': 4, 'TD07/0005': 4, 'TD07/0002': 4, 'BT05/0015': 4, 'BT01/0082': 3, 'BT01/0029': 3,
    'PP01/0015': 3, 'BT01/0088': 4, 'BT01/0015': 4, 'BT05/0016': 4, 'BT01/0033': 4, 'BT01/0031': 4,
    'BT01/0007': 3, 'BT02/0027': 2}},
  // 令和のバディファイト「ラディスvs72柱」のエンシェント（動画の最後のデッキ紹介から）
  {name: 'エンシェント・ラディス', flag: 'エンシェントワールド', local: 'ancientWorld', buddy: 'EB01/0004', cards: {
    'EB01/0004': 4, 'EB01/0036': 4, 'EB01/0037': 4, 'EB01/0021': 3, 'EB01/0043': 2, 'EB01/0023': 4,
    'EB01/0038': 4, 'EB01/0005': 4, 'EB01/0007': 4, 'EB01/0016': 4, 'EB01/0046': 4, 'BT02/0044': 4,
    'EB01/0045': 2, 'PR/0054': 3}},
  // 令和のバディファイト「髑髏武者VSバルドラ」の髑髏武者（動画のデッキ紹介から）
  {name: '髑髏武者', flag: 'カタナワールド', local: 'katanaWorld', buddy: 'BT02/0007', cards: {
    'BT02/0007': 4, 'BT05/0018': 4, 'BT02/0016': 3, 'PR/0097': 3, 'BT02/0060': 4, 'BT05/0020': 2,
    'PP01/0018': 2, 'BT02/0067': 3, 'BT02/0039': 4, 'H-BT02/0061': 4, 'BT02/0063': 4, 'EB01/0034': 2,
    'BT03/0059': 1, 'BT02/0099': 4, 'BT02/0019': 2, 'BT02/0018': 4}},
  // 令和のバディファイト「サイズ2軸ソロモン」（デッキ紹介から）
  {name: 'サイズ2軸ソロモン', flag: 'マジックワールド', local: 'magicWorld', buddy: 'BT02/0012', cards: {
    'BT02/0012': 4, 'BT05/0031': 4, 'TD07/0002': 4, 'BT01/0013': 4, 'BT05/0100': 2, 'BT05/0063': 4,
    'BT01/0029': 2, 'BT01/0031': 4, 'BT05/0036': 4, 'BT02/0027': 4, 'BT02/0028': 3, 'BT01/0015': 4,
    'BT01/0087': 4, 'BT02/0054': 2, 'BT01/0059': 1}},
  // 令和のバディファイト「ゴルドリッター」（視聴者から聞いたリスト・51枚）
  {name: 'ゴルドリッター', flag: 'ドラゴンワールド', local: 'dragonWorld', buddy: 'BT01/0105', cards: {
    'BT04/0002': 4, 'BT01/0105': 4, 'BT04/0011': 4, 'CP01/0010': 4, 'H-BT02/0009': 2, 'BT03/0001': 1, 'CP01/0045': 1,
    'TD01/0012': 4, 'BT01/0024': 4, 'BT04/0048': 4, 'TD03/0014': 4, 'TD03/0011': 4, 'CP01/0024': 3, 'TD01/0009': 3,
    'H-BT01/0042': 3, 'CP01/0014': 2}},
  // 令和のバディファイト「エクスカリバー」（レジェンドワールド）
  {name: 'エクスカリバー', flag: 'レジェンドワールド', local: 'legendWorld', buddy: 'BT04/0005', cards: {
    'BT04/0004': 4, 'PR/0088': 4, 'PP01/0032': 4, 'H-BT02/0004': 2, 'H-BT01/0032': 2, 'BT04/0053': 3, 'BT04/0014': 2, 'BT04/0055': 2,
    'BT04/0093': 4, 'H-BT02/0067': 3, 'H-PP01/0058': 3, 'H-BT01/0015': 3, 'BT04/0061': 1, 'BT04/0036': 4, 'BT04/0095': 2,
    'BT04/0028': 2, 'BT04/0005': 2, 'BT04/0062': 1, 'BT04/0037': 1, 'H-EB01/0011': 4}},
];

// castDelay: 魔法・必殺技を使ったとき、両者に見せるため効果の前後で待つミリ秒（テストでは0）
// botSeat: 外から操作する席（BOT_SEAT）。その席にはデッキを聞かず、もう一方の人が「ランダム」か指定で決める
function createGame(onChange = () => {}, {castDelay = 1500, botSeat = -1, state = null, seed = null} = {}) {
  let G, uid = 0, busy = false, promptSeq = 0, fxSeq = 0, lastIdle = {snap: null, acts: []};
  // 「1手戻す」の戻り先。人が操作を始めた時点の盤面を積む（ボットの手と前のターンは積まない）
  let undoStack = [];
  // 戻した回数。画面に「戻した」を伝え、戻す前に流れ始めた演出を消すために使う（戻しても減らさない）
  let undoSeq = 0;
  // 試合を再生するための操作の記録（tools/replay.js が読む）。乱数の種と、両者の全部の操作（戻す・デッキ選びも）を順に残す。
  // 盤面から作った思考用のゲーム（state あり）は残さない（探索で何千回も打つので軽くしておく）
  let moves = state ? null : [];
  const nextRng = () => {
    if (!G || typeof G.rng !== 'number') return Math.random();
    let a = G.rng = (G.rng + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = nextRng() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const sleep = ms => ms > 0 ? new Promise(r => setTimeout(r, ms)) : Promise.resolve();
  const pending = [null, null];

  // ===== カードデータ =====
  const D = {};
  // local: 元のシミュレーターに入っていた英語版の画像（日本語版の画像が読めないときの予備）
  // W: いま定義しているカードのワールド（天竺 総一朗の「＜マジックワールド＞の魔法」の判定に使う）
  let W = 'ドラゴンワールド';
  const def = (id, o) => D[id] = {id, attr: [], kw: [], cost: {}, text: [], world: W, ...o};

  def('TD01/0001', {name: 'ギガントソード・ドラゴン', type: 'monster', size: 3, pow: 8000, crit: 4, def: 8000, attr: ['武装騎竜', '赤竜'], cost: {gauge: 3}, n: 2, local: 'gigantSwordDragon',
    text: ['■【コールコスト】ゲージ３を払う。']});
  def('TD01/0002', {name: 'ジャマダハル・ドラゴン', type: 'monster', size: 2, pow: 8000, crit: 2, def: 4000, attr: ['武装騎竜', '緑竜'], n: 4, local: 'jamadharDragon'});
  def('TD01/0003', {name: 'ライジングフレア・ドラゴン', type: 'monster', size: 2, pow: 5000, crit: 2, def: 4000, attr: ['武装騎竜', '赤竜'], cost: {gauge: 2}, n: 4,
    text: ['■【コールコスト】ゲージ２を払う。', '■このカードが登場した時、相手の場のサイズ２以下のモンスター１枚を破壊する！'],
    onEnter: {
      declare: p => pick(p, '破壊する相手のモンスターを選ぶ', monsters(foe(p)).filter(c => sizeOf(c) <= 2)),
      run: async (p, c, t) => { if (t) await destroy(t); },
    }});
  def('TD01/0004', {name: 'エクストリームソード・ドラゴン', type: 'monster', size: 2, pow: 5000, crit: 3, def: 4000, attr: ['武装騎竜', '赤竜'], n: 3, local: 'extremeSwordDragon'});
  def('TD01/0005', {name: 'サウザンドレイピア・ドラゴン', type: 'monster', size: 1, pow: 5000, crit: 2, def: 1000, attr: ['武装騎竜', '白竜'], n: 4, local: 'thousandRapierDragon'});
  def('TD01/0006', {name: 'ベアトラップファング・ドラゴン', type: 'monster', size: 1, pow: 4000, crit: 2, def: 2000, attr: ['武装騎竜', '赤竜'], n: 4, local: 'bearTrapFangDragon'});
  def('TD01/0007', {name: 'システミックダガー・ドラゴン', type: 'monster', size: 1, pow: 3000, crit: 2, def: 3000, attr: ['武装騎竜'], n: 4, local: 'systemicDaggerDragon'});
  def('TD01/0008', {name: 'ブロンズシールド・ドラゴン', type: 'monster', size: 1, pow: 2000, crit: 1, def: 6000, attr: ['武装騎竜', '緑竜'], n: 2, local: 'bronzeShieldDragon'});
  def('TD01/0009', {name: 'ドラゴニック・グリモ', type: 'spell', attr: ['金竜', 'ドロー'], n: 4, local: 'dragonicGrimoire',
    text: ['■君のライフが５以下なら使える。', '■君の手札全てを捨て、カード３枚を引く！「ドラゴニック・グリモ」は１ターンに１回だけ使える。（捨てる手札が０枚でも使えるぞ！）'],
    can: p => G.phase === 'main' && p.life <= 5 && p.used.grimo !== G.turnNo,
    play: async p => { p.used.grimo = G.turnNo; p.drop.push(...p.hand.splice(0)); draw(p, 3); }});
  def('TD01/0010', {name: 'ドラゴン・ブレス', type: 'spell', counter: true, attr: ['ドラゴン'], cost: {gauge: 1}, n: 2, local: 'dragonBreath',
    text: ['■【使用コスト】ゲージ１を払う。', '■【対抗】場の攻撃力4000以下のモンスター１枚を破壊する！'],
    can: () => allMonsters().some(c => val(c, 'pow') <= 4000),
    declare: p => pick(p, '破壊するモンスターを選ぶ', allMonsters().filter(c => val(c, 'pow') <= 4000)),
    play: async (p, c, t) => destroy(t)});
  def('TD01/0011', {name: 'ドラゴエナジー', type: 'spell', counter: true, attr: ['ドラゴン'], n: 4, local: 'dragoenergy',
    text: ['■「ドラゴエナジー」は同時に何枚でも使える。', '■【対抗】バトルしている《武装騎竜》１枚を選び、このバトル中、攻撃力＋3000、防御力＋3000し、さらに『反撃』を与える！（反撃：このカードが攻撃された後、このカードが場にいるなら、このカードの攻撃力以下の防御力を持つ攻撃してきたモンスター１枚を破壊する）'],
    can: () => battling().some(c => c.d.attr.includes('武装騎竜')),
    play: async p => {
      const c = await pick(p, '強化する《武装騎竜》を選ぶ', battling().filter(c => c.d.attr.includes('武装騎竜'))); if (!c) return;  // 相手の【対抗】で対象がいなくなることがある
      c.bm.pow = (c.bm.pow || 0) + 3000; c.bm.def = (c.bm.def || 0) + 3000; (c.bm.kw ||= []).push('反撃');
    }});
  def('TD01/0012', {name: 'ドラゴンシールド 緑竜の盾', type: 'spell', counter: true, attr: ['緑竜', '防御'], n: 4, local: 'greenDragonShield',
    text: ['■相手のターンの攻撃中、君のセンターにモンスターがいないなら使える。', '■【対抗】その攻撃を無効化し、君のライフを＋１する。'],
    can: p => G.battle && G.battle.def === p && !p.field.center && !shieldBlocked(),
    play: async p => { G.battle.nullified = true; heal(p, 1); }});
  def('TD01/0013', {name: '竜剣 ドラゴブレイブ', type: 'item', pow: 5000, crit: 3, attr: ['ドラゴン'], cost: {discard: 1, gauge: 1}, n: 3, local: 'dragonbladeDragobrave',
    text: ['■【装備コスト】手札１枚を捨て、ゲージ１を払う。']});
  def('TD01/0014', {name: '竜剣 ドラゴフィアレス', type: 'item', pow: 3000, crit: 2, attr: ['ドラゴン', '武器'], n: 3, local: 'dragonbladeDragofearless'});
  def('TD01/0015', {name: 'ガルガンチュア・パニッシャー!!', type: 'impact', attr: ['ドラゴン'], cost: {gauge: 4}, n: 3, local: 'gargantuaPunisher',
    text: ['■相手のライフが４以下で、君のセンターと相手のセンターにモンスターがいないなら使える。', '■【使用コスト】ゲージ４を払う。', '■相手にダメージ４！！このカードは無効化されず、このカードのダメージは減らない。'],
    can: p => foe(p).life <= 4 && !p.field.center && !foe(p).field.center,
    play: async p => await damage(foe(p), 4, true)});

  W = 'デンジャーワールド';
  def('TD02/0001', {name: 'アーマナイト・ブラックドレイク', type: 'monster', size: 3, pow: 9000, crit: 4, def: 8000, attr: ['アーマナイト'], cost: {gauge: 3}, n: 2, local: 'armorknightBlackDrake',
    text: ['■【コールコスト】ゲージ３を払う。']});
  def('TD02/0002', {name: 'アーマナイト・グリフィン', type: 'monster', size: 2, pow: 7000, crit: 3, def: 3000, attr: ['アーマナイト'], n: 4, local: 'armorknightGriffin'});
  def('TD02/0003', {name: 'アーマナイト・ケルベロス', type: 'monster', size: 2, pow: 5000, crit: 2, def: 5000, attr: ['アーマナイト'], kw: ['ソウルガード'], n: 4, local: 'armorknightCerberus',
    text: ['■【起動】君の場のサイズ１以下の《アーマナイト》１枚をこのカードのソウルに入れてよい。', '■【起動】“フルファイヤー”このカードのソウル１枚を捨ててよい。捨てたら、相手の場のモンスター１枚を破壊する！', '『ソウルガード』（このカードが場から離れる場合、ソウル１枚を捨てて場に残せる）'],
    acts: (p, c) => {
      // 対象は使用宣言時に選ぶ。選んだカードが【対抗】で場を離れたら、その効果は何もしない
      const o = [], small = () => monsters(p).filter(x => x !== c && sizeOf(x) <= 1 && x.d.attr.includes('アーマナイト'));
      if (small().length) o.push({
        label: '【起動】サイズ１以下の《アーマナイト》をソウルに入れる', text: [c.d.text[0]],
        declare: p => pick(p, 'ソウルに入れるモンスターを選ぶ', small(), true),
        value: async (p, c, x) => {
          if (!x || !areaOf(x) || !areaOf(c)) return;
          p.field[areaOf(x)] = null; p.drop.push(...x.soul.splice(0)); x.tm = {}; x.rest = false; c.soul.push(x);
          log(`${x.d.name} を ${c.d.name} のソウルに入れた`);
        }});
      if (c.soul.length && monsters(foe(p)).length) o.push({
        label: '【起動】フルファイヤー（ソウル１枚を捨てて相手モンスターを破壊）', text: [c.d.text[1]],
        declare: p => pick(p, '破壊する相手のモンスターを選ぶ', monsters(foe(p))),
        value: async (p, c, t) => {
          if (!areaOf(c) || !c.soul.length) return;
          p.drop.push(c.soul.pop()); log('フルファイヤー！');
          if (t) await destroy(t);
        }});
      return o;
    }});
  def('TD02/0004', {name: 'アーマナイト・ミノタウロス', type: 'monster', size: 2, pow: 5000, crit: 3, def: 5000, attr: ['アーマナイト'], n: 2, local: 'armorknightMinotaur'});
  def('TD02/0005', {name: 'アーマナイト・オーガー', type: 'monster', size: 1, pow: 5000, crit: 2, def: 3000, attr: ['アーマナイト'], n: 4, local: 'armorknightOgre'});
  def('TD02/0006', {name: 'アーマナイト・ヘルハウンド', type: 'monster', size: 1, pow: 5000, crit: 1, def: 6000, attr: ['アーマナイト'], n: 4, local: 'armorknightHellhound'});
  def('TD02/0007', {name: 'アーマナイト・ウィザード', type: 'monster', size: 1, pow: 3000, crit: 2, def: 5000, attr: ['アーマナイト'], n: 2, local: 'armorknightWizard'});
  def('TD02/0008', {name: 'アーマナイト・イーグル', type: 'monster', size: 0, pow: 4000, crit: 1, def: 1000, attr: ['アーマナイト'], n: 4, local: 'armorknightEagle'});
  def('TD02/0009', {name: '紅蓮斬撃', type: 'spell', attr: ['闘気'], cost: {gauge: 1}, n: 4, local: 'crimsonSlash',
    text: ['■【使用コスト】ゲージ１を払う。', '■君のセンターにモンスターがいないなら使える。', '■場のサイズ１かサイズ２の、モンスター１枚を破壊する！'],
    can: p => G.phase === 'main' && !p.field.center && allMonsters().some(c => sizeOf(c) === 1 || sizeOf(c) === 2),
    declare: p => pick(p, '破壊するモンスターを選ぶ', allMonsters().filter(c => sizeOf(c) === 1 || sizeOf(c) === 2)),
    play: async (p, c, t) => destroy(t)});
  def('TD02/0010', {name: '死中活路', type: 'spell', attr: ['闘気'], cost: {gauge: 1}, n: 3, local: 'survivalChance',
    text: ['■【使用コスト】ゲージ１を払う。', '■君のライフが５以下なら使える。', '■カード２枚を引く。「死中活路」は１ターンに１回だけ使える。'],
    can: p => G.phase === 'main' && p.life <= 5 && p.used.shichu !== G.turnNo,
    play: async p => { p.used.shichu = G.turnNo; draw(p, 2); }});
  def('TD02/0011', {name: '闘気四方陣', type: 'spell', counter: true, attr: ['闘気'], n: 4, local: 'battleAuraCircle',
    text: ['■相手のターンの攻撃中、君のセンターにモンスターがいないなら使える。', '■【対抗】その攻撃を無効化する。'],
    can: p => G.battle && G.battle.def === p && !p.field.center,
    play: async () => { G.battle.nullified = true; }});
  def('TD02/0012', {name: '血流呼気', type: 'spell', attr: ['闘気'], n: 3, local: 'invigoratingBreath',
    text: ['■君が《武器》を装備していて、君のセンターにモンスターがいないなら使える。', '■君のライフを＋４する。君のドロップゾーンの「血流呼気」１枚につき、回復する数値を１減らす。'],
    can: p => G.phase === 'main' && isWeapon(p.field.item) && !p.field.center,
    play: async p => heal(p, Math.max(0, 4 - p.drop.filter(c => c.id === 'TD02/0012').length))});
  def('TD02/0013', {name: '激槍 死狂い', type: 'item', pow: 5000, crit: 2, attr: ['闘気', '武器'], kw: ['貫通'], cost: {gauge: 2}, n: 4, local: 'hystericSpear',
    text: ['■【装備コスト】ゲージ２を払う。', '『貫通』（このカードの攻撃が相手センターのモンスターにヒットしたら、相手にも打撃力分ダメージを与える）']});
  def('TD02/0014', {name: '滅槍 岩抉り', type: 'item', pow: 3000, crit: 2, attr: ['闘気', '武器'], n: 3, local: 'boulderPiercingSpear'});
  def('TD02/0015', {name: '怒裏留バンカー!!', type: 'impact', attr: ['闘気'], cost: {gauge: 2}, n: 3, local: 'drillBunker',
    text: ['■【使用コスト】ゲージ２を払う。', '■君のセンターにモンスターがいないなら使える。', '■そのターン、君の場の《武器》１枚を、攻撃力＋4000、打撃力＋２し、『貫通』を与える。その《武器》が【スタンド】しているなら、その《武器》で攻撃する。'],
    can: p => !p.field.center && isWeapon(p.field.item),
    play: async p => {
      const w = p.field.item;
      w.tm.pow = (w.tm.pow || 0) + 4000; w.tm.crit = (w.tm.crit || 0) + 2; (w.tm.kw ||= []).push('貫通');
      if (!w.rest) await attack([w], await chooseTarget(p));
    }});

  // ===== 2014年 世界大会の優勝デッキ =====
  const TK = c => c.d.name.includes('迅雷騎士団');
  const RK = c => !!c && c.d.name.includes('煉獄騎士団');
  const isDK = c => !!c && c.d.attr.includes('竜騎士');
  const isNinja = c => !!c && c.d.attr.includes('忍者');
  const isNinpo = c => !!c && c.d.attr.includes('忍法');
  const isSkull = c => !!c && c.d.attr.includes('髑髏武者');
  const isAdv = c => c.d.attr.includes('冒険者');
  const isEnemy = c => c.d.attr.includes('Dエネミー');
  const isDL = c => c.d.attr.includes('ドラゴンロード');
  const isWiz = c => c.d.attr.includes('魔術師');
  const isMission = c => c.d.name.includes('ミッションカード');
  // レジェンドワールドの《英雄》。武器・魔法・モンスターのどれでも属性で判定する
  const isHero = c => !!c && c.d.attr.includes('英雄');
  // 属性に「竜」か「ドラゴン」を含む（ジークフリート・バルムンクの破壊条件）
  const isDragonAttr = c => !!c && c.d.attr.some(a => a.includes('竜') || a.includes('ドラゴン'));
  const size3 = p => monsters(p).some(c => sizeOf(c) === 3);
  const foeAttacking = p => !!G.battle && G.battle.def === p && G.battle.window;
  // 【対抗】で強化する系：バトル中の条件に合うカード1枚を、このバトル中だけ強くする。
  // 対象は使用宣言時（相手の【対抗】より前）に選び、解決時には選び直さない
  const boost = (f, title, b) => ({
    can: () => battling().some(f),
    declare: p => pick(p, title, battling().filter(f)),
    play: async (p, c, target) => {
      if (!target || !areaOf(target)) return;  // 【対抗】で対象が場を離れたら何もしない
      target.bm.pow = (target.bm.pow || 0) + b.pow; target.bm.def = (target.bm.def || 0) + b.def;
      if (b.kw) (target.bm.kw ||= []).push(b.kw);
      if (b.heal) heal(p, b.heal);
    }});
  // 「次に破壊される時、場に残る」（このターン中）。対象は使用宣言時に選ぶ
  const stayOnce = (title, extra) => ({
    declare: p => pick(p, title, monsters(p)),
    play: async (p, c, target) => {
      if (!target || !areaOf(target)) return;
      target.tm.stay = {heal: extra.heal || 0};
      if (extra.kw) (target.tm.kw ||= []).push(extra.kw);
    }});

  // 迅雷騎士団（ドラゴンワールド）
  W = 'ドラゴンワールド';
  def('BT04/0001', {name: '超武装騎竜 ガルガンチュアブレイド・ドラゴン', type: 'monster', size: 3, pow: 8000, crit: 3, def: 8000, attr: ['武装騎竜', '黒竜'], cost: {gauge: 3},
    text: ['■【コールコスト】ゲージ３を払う。', '■このカードが登場した時、君のドロップゾーンの《武器》２枚までを手札に加えてもよい。', '■【起動】“パニッシャーブレイド”君の手札の《武器》１枚を捨てる。捨てたら、場のカード１枚を破壊する。'],
    onEnter: {
      declare: p => pickFromDrop(p, isWeapon, '手札に加える《武器》を選ぶ（２枚まで）', 2),
      run: async (p, c, list) => addFromDrop(p, list),
    },
    acts: (p, c) => p.hand.some(isWeapon) ? [{
      label: '【起動】パニッシャーブレイド（《武器》を捨てて場のカードを破壊）',
      declare: p => pick(p, '破壊するカードを選ぶ', allField()),
      pay: async p => {
        const w = await pick(p, '捨てる《武器》を選ぶ', p.hand.filter(isWeapon), true);
        if (!w) return false;
        remove(p.hand, w); p.drop.push(w);
      },
      value: async (p, c, t) => { if (t) await destroy(t); },
    }] : []});
  def('BT03/0024', {name: '迅雷騎士団 ドラムバンカー・ドラゴン', type: 'monster', size: 2, pow: 5000, crit: 2, def: 4000, attr: ['武装騎竜', '赤竜'], kw: ['移動', '貫通', 'ソウルガード'], cost: {gauge: 1},
    text: ['■【コールコスト】ゲージ１を払い、君の手札のカード名に「迅雷騎士団」を含むカード１枚をこのカードのソウルに入れてよい。', '『移動』『貫通』『ソウルガード』'],
    onCall: async (p, c) => {
      const t = p.hand.filter(TK); if (!t.length) return;
      const x = await pick(p, 'ソウルに入れる「迅雷騎士団」を選ぶ', t, true);
      if (x) { remove(p.hand, x); c.soul.push(x); }
    }});
  def('BT03/0002', {name: '迅雷騎士団団長 コマンデュール・ファーネ', type: 'monster', size: 2, pow: 5000, crit: 2, def: 5000, attr: ['武装騎竜', '金竜'], cost: {gauge: 1},
    text: ['■【コールコスト】ゲージ１を払う。', '■君の場のカード名に「迅雷騎士団」を含むカード全てを、打撃力＋１し、さらに『移動』を与える。'],
    auraAll: (p, x) => TK(x) && {crit: 1, kw: ['移動']}});
  def('CP01/0004', {name: '迅雷騎士団 ハルバード・ドラゴン', type: 'monster', size: 2, pow: 6000, crit: 2, def: 6000, attr: ['武装騎竜', '赤竜'], kw: ['移動'], cost: {gauge: 1},
    text: ['■【コールコスト】ゲージ１を払う。', '『移動』（お互いのアタックフェイズ開始時に、場のこのカードを空いている別のエリアに置いてよい）']});
  def('BT03/0026', {name: '迅雷騎士団 ドラゴ・アーチャー', type: 'monster', size: 1, pow: 2000, crit: 2, def: 2000, attr: ['武装騎竜', '赤竜'],
    text: ['■このカードが登場した時、君の場にこのカード以外の、カード名に「迅雷騎士団」を含むカードがあるなら、カード１枚を引く。'],
    onEnter: (p, c) => { if (fieldCards(p).some(x => x !== c && TK(x))) draw(p, 1); }});
  def('BT03/0047', {name: 'タックソード・ドラゴン', type: 'monster', size: 1, pow: 5000, crit: 1, def: 2000, attr: ['武装騎竜', '青竜'], kw: ['貫通'], text: ['『貫通』（このカードの攻撃で相手センターのモンスターを破壊したら、相手にも打撃力分ダメージを与える）']});
  def('BT03/0080', {name: '迅雷騎士団 ブロードソード・ドラゴン', type: 'monster', size: 1, pow: 5000, crit: 2, def: 3000, attr: ['武装騎竜', '青竜'], noCenter: true,
    text: ['■このカードはセンターにコールできない。']});
  def('BT01/0024', {name: 'ドラゴンシールド 青竜の盾', type: 'spell', counter: true, attr: ['青竜', '防御'],
    text: ['■相手のターンの攻撃中、君のセンターにモンスターがいないなら使える。', '■【対抗】その攻撃を無効化し、君のデッキの上から１枚をゲージに置く。'],
    can: p => foeAttacking(p) && !p.field.center && !shieldBlocked(),
    play: async p => { G.battle.nullified = true; chargeTop(p, 1); }});
  def('BT01/0079', {name: 'ドラゴニック・シュート', type: 'spell', counter: true, attr: ['青竜'],
    text: ['■【対抗】場の攻撃力3000以下のモンスター１枚を破壊する。'],
    can: () => allMonsters().some(c => val(c, 'pow') <= 3000),
    declare: p => pick(p, '破壊するモンスターを選ぶ', allMonsters().filter(c => val(c, 'pow') <= 3000)),
    play: async (p, c, t) => destroy(t)});
  def('BT02/0079', {name: 'ドラゴ・ボンド', type: 'spell', counter: true, attr: ['金竜'],
    text: ['■君のセンターにモンスターがいないなら使える。', '■【対抗】君の場のモンスター１枚を選ぶ。そのターン中、次にそのモンスターが破壊される場合、君のライフを＋２し、そのモンスターを場に残せる。'],
    can: p => !p.field.center && monsters(p).length > 0,
    ...stayOnce('守るモンスターを選ぶ', {heal: 2})});
  def('CP01/0040', {name: 'ラス・オブ・ドラゴン', type: 'spell', counter: true, attr: ['金竜', '強化'],
    text: ['■【対抗】バトルしている《武装騎竜》１枚を選び、このバトル中、攻撃力＋6000、防御力＋6000する！'],
    ...boost(c => c.d.attr.includes('武装騎竜'), '強化する《武装騎竜》を選ぶ', {pow: 6000, def: 6000})});
  def('BT03/0027', {name: 'ドラゴン・バリアー', type: 'spell', counter: true, attr: ['ドラゴン', '防御'],
    text: ['■【対抗】そのターン中、次に君の場のサイズ２以上のモンスターが破壊される場合、そのモンスターを場に残せる。', '（アドバイス！“次に”と書いてあるけど、ようは破壊されそうになった時に、後から対抗で使えばいいんだ。あせらなくてもいいぞ！）'],
    play: async p => { p.barrier = G.turnNo; }});
  def('BT01/0011', {name: '鉄拳 ドラゴナックル', type: 'item', pow: 2000, crit: 2, attr: ['ドラゴン', '武器'], cost: {life: 1},
    text: ['■【装備コスト】ライフ１を払う。', '■“ヴォルカニックチャージ”このカードが相手にダメージを与えた時、君のデッキの上から１枚をゲージに置く。', '■【対抗】【起動】“ヴォルカニックバースト”ゲージ１を払ってよい。払ったら、そのターン中、このカードの攻撃力を＋2000する！'],
    onHit: async p => chargeTop(p, 1),
    fieldCounter: {label: 'ヴォルカニックバースト（ゲージ１で攻撃力＋2000）', can: (p, c) => p.gauge.length >= 1,
      pay: p => pay(p, {gauge: 1}), run: async (p, c) => { c.tm.pow = (c.tm.pow || 0) + 2000; log(`${c.d.name} のヴォルカニックバースト`); }}});
  // 効果は英語版のファンwiki（Sun Fist, Sunshine Impact）から訳した
  def('EB01/0001', {name: '太陽拳 サンシャイン・インパクト', type: 'item', pow: 6000, crit: 2, attr: ['武器'], cost: {gauge: 1},
    text: ['■【装備コスト】ゲージ１を払う。', '■このカードがバディモンスターと連携攻撃した時、そのターン中、このカードの攻撃力は∞になる。（∞は足しても減らしてもどの数値より大きい数値として扱う）'],
    onAttack: async (p, c, atk) => {
      if (!atk.some(x => x !== c && x.d.type === 'monster' && x.d.name === p.buddyName)) return;
      c.tm.pow = Infinity; log(`${c.d.name} の攻撃力は∞になった`);
    }});

  // 勇者ドラム（ダンジョンワールド）
  W = 'ダンジョンワールド';
  def('BT03/0017', {name: 'ブレイドウイング・フェニックス', type: 'monster', size: 2, pow: 5000, crit: 2, def: 1000, attr: ['Dエネミー', 'コンストラクト'], kw: ['2回攻撃'], cost: {gauge: 1},
    text: ['■【コールコスト】ゲージ１を払う。', '『２回攻撃』']});
  def('BT03/0036', {name: '勇者 ドラム', type: 'monster', size: 2, pow: 5000, crit: 3, def: 2000, attr: ['冒険者', '勇者'], kw: ['ソウルガード'], cost: {gauge: 1},
    text: ['■【コールコスト】ゲージ１を払い、君のデッキの上から１枚をこのカードのソウルに入れる。', '■“ポンコツドリル”このカードが、相手のセンターのモンスターに攻撃した時、相手とジャンケンする。君が勝ったら、そのターン中、このカードは『貫通』を得る。', '『ソウルガード』'],
    onCall: async (p, c) => { if (p.deck.length) c.soul.push(p.deck.shift()); },
    onAttack: async (p, c, atk, target) => {
      if (target === 'fighter' || areaOf(target) !== 'center') return;
      log('ポンコツドリル！ ジャンケン');
      if (await janken(p)) { (c.tm.kw ||= []).push('貫通'); log(`${c.d.name} に『貫通』`); }
    }});
  def('BT03/0037', {name: '魔法要塞 オーサー・クラインツ', type: 'monster', size: 2, pow: 4000, crit: 2, def: 5000, attr: ['冒険者'],
    text: ['■【起動】君のドロップゾーンの《冒険者》と《Dエネミー》１枚ずつを君のデッキの下に好きな順番で置いてよい。置いたら、君のデッキの上から１枚をゲージに置き、カード１枚を引く。この能力は１ターンに１回だけ使える。'],
    acts: (p, c) => p.used[c.uid] !== G.turnNo && p.drop.some(isAdv) && p.drop.some(isEnemy) ? [{
      label: '【起動】ドロップの《冒険者》と《Dエネミー》をデッキの下へ',
      declare: async p => {
        const a = await pick(p, 'デッキの下に置く《冒険者》を選ぶ', p.drop.filter(isAdv), true); if (!a) return null;
        const e = await pick(p, 'デッキの下に置く《Dエネミー》を選ぶ', p.drop.filter(x => x !== a && isEnemy(x)), true); if (!e) return null;
        return {a, e};
      },
      value: async (p, c, sel) => {
        if (!sel || !sel.a || !sel.e) return;
        if (!p.drop.includes(sel.a) || !p.drop.includes(sel.e)) return;  // 【対抗】でドロップを離れていたら不発
        p.used[c.uid] = G.turnNo;
        remove(p.drop, sel.a); remove(p.drop, sel.e); p.deck.push(sel.a, sel.e);
        chargeTop(p, 1); draw(p, 1);
      }}] : []});
  def('TD04/0005', {name: 'ダックス コボルト', type: 'monster', size: 1, pow: 5000, crit: 2, def: 1000, attr: ['Dエネミー']});
  def('BT03/0008', {name: '竜剣のシーラ・ヴァンナー', type: 'monster', size: 1, pow: 2000, crit: 1, def: 2000, attr: ['冒険者', '戦士'],
    text: ['■君の場に《Dエネミー》があるなら、このカードの打撃力を＋２する。', '■君の場に他の《冒険者》があるなら、このカードは『貫通』を得る。'],
    // 「君の場に」はモンスターだけでなく、武器やセットも数える（グローリー・シーカーは武器でも《冒険者》）
    aura: (p, c) => ({crit: fieldCards(p).some(isEnemy) ? 2 : 0, kw: fieldCards(p).some(x => x !== c && isAdv(x)) ? ['貫通'] : []})});
  def('BT03/0018', {name: 'ダンシングマジシャン テツヤ', type: 'monster', size: 1, pow: 2000, crit: 1, def: 2000, attr: ['冒険者', '魔術師'],
    text: ['■“デフ、リリック！”このカードが他の《冒険者》と連携攻撃した時、連携攻撃したカード１枚を選び、そのターン中、『２回攻撃』を与える。この能力は１ターンに１回だけ使える。'],
    onAttack: {
      declare: (p, c, atk) => {
        if (p.used[c.uid] === G.turnNo || !atk.some(x => x !== c && isAdv(x))) return null;
        return pick(p, '“デフ、リリック！”『２回攻撃』を与えるカードを選ぶ', atk.filter(areaOf));
      },
      run: async (p, c, x, atk) => {
        if (!x || !areaOf(x)) return;
        p.used[c.uid] = G.turnNo;
        (x.tm.kw ||= []).push('2回攻撃'); log(`${x.d.name} に『２回攻撃』`);
      },
    }});
  def('TD04/0009', {name: '豆柴 コボルト', type: 'monster', size: 0, pow: 1000, crit: 2, def: 2000, attr: ['Dエネミー']});
  def('BT03/0100', {name: 'フェイト・スケルトン', type: 'monster', size: 0, pow: 3000, crit: 1, def: 3000, attr: ['Dエネミー', 'アンデッド']});
  def('TD04/0012', {name: 'ピラー・オブ・ファイヤー', type: 'spell', counter: true, attr: ['火力'], cost: {gauge: 1},
    text: ['■君のセンターにモンスターがいないなら使える。', '■【使用コスト】ゲージ１を払う。', '■【対抗】場の防御力6000以下のモンスター１枚を破壊する。'],
    can: p => !p.field.center && allMonsters().some(c => val(c, 'def') <= 6000),
    declare: p => pick(p, '破壊するモンスターを選ぶ', allMonsters().filter(c => val(c, 'def') <= 6000)),
    play: async (p, c, t) => destroy(t)});
  def('TD04/0015', {name: 'ミッションカード “パーティ結成！”', type: 'spell', set: true, attr: ['ドロー'],
    text: ['■『設置』（このカードは場に置いて使う）', '■君の場にこのカード以外の、カード名に「ミッション」を含むカードが『設置』された時、君のライフを＋１し、君のデッキから《冒険者》１枚を選び、手札に加え、デッキをシャッフルし、このカードをドロップゾーンに置く。'],
    onOtherSet: async (p, self, other) => {
      if (!isMission(other)) return;
      log('パーティ結成！ 達成'); heal(p, 1);
      await searchDeck(p, isAdv, '手札に加える《冒険者》を選ぶ');
      toDrop(self);
    }});
  def('TD04/0016', {name: 'ミッションカード “モンスター討伐！”', type: 'spell', set: true, attr: ['ドロー'], cost: {gauge: 1},
    text: ['『設置』（このカードは場に置いて使う）', '■【使用コスト】ゲージ１を払う。', '■君の《冒険者》の攻撃で、相手のモンスターを破壊した時、君のデッキの上から１枚を、裏向きでこのカードのソウルに入れる。', '■このカードのソウルが２枚以上になった時、このカードのソウル全てを手札に加え、このカードをドロップゾーンに置く。', '■「ミッションカード “モンスター討伐！”」は君の場に１枚だけ『設置』できる。'],
    can: (p, c) => !p.sets.some(x => x.id === c.id),
    onFoeKilled: async (p, self) => {
      if (!p.deck.length) return;
      self.soul.push(p.deck.shift()); log(`モンスター討伐！（${self.soul.length}/2）`);
      if (self.soul.length >= 2) { log('モンスター討伐！ 達成'); p.hand.push(...self.soul.splice(0)); toDrop(self); }
    }});
  def('BT03/0041', {name: 'コンティニュー！', type: 'spell', attr: ['冒険者', 'Dエネミー'], cost: {gauge: 1},
    text: ['■【使用コスト】ゲージ１を払う。', '■君のドロップのサイズ２以下の《冒険者》と《Dエネミー》１枚ずつを、【コールコスト】を払ってコールする。'],
    can: p => p.drop.some(x => x.d.type === 'monster' && sizeOf(x) <= 2 && (isAdv(x) || isEnemy(x))),
    declare: async p => {
      const out = {};
      for (const [f, t] of [[isAdv, '《冒険者》'], [isEnemy, '《Dエネミー》']])
        out[t] = await pick(p, `コールする${t}を選ぶ`, p.drop.filter(x => x.d.type === 'monster' && sizeOf(x) <= 2 && f(x) && canPay(p, x.d.cost)), true);
      return out;
    },
    play: async (p, c, sel) => {
      for (const [f, t] of [[isAdv, '《冒険者》'], [isEnemy, '《Dエネミー》']]) {
        const x = sel && sel[t];
        if (x && p.drop.includes(x)) await chooseArea(p, x, false, p.drop);
      }
    }});
  def('BT03/0042', {name: 'ミッションカード “ナザロの温泉宿で休め！”', type: 'spell', set: true, attr: ['回復'], cost: {gauge: 1},
    text: ['『設置』', '■【使用コスト】ゲージ１を払う。', '■君の《冒険者》が攻撃で破壊された時、君のドロップゾーンの《冒険者》２枚までを手札に加える。その後、このカードをドロップゾーンに置く。'],
    onOwnKilled: {
      declare: p => pickFromDrop(p, isAdv, '手札に加える《冒険者》を選ぶ（２枚まで）', 2),
      run: async (p, self, list) => {
        log('ナザロの温泉宿で休め！ 達成');
        addFromDrop(p, list);
        toDrop(self);
      },
    }});
  def('BT03/0068', {name: 'シャルサーナの加護', type: 'spell', counter: true, attr: ['防御'], cost: {gauge: 1},
    text: ['■相手のターンの攻撃中に使える。', '■【使用コスト】ゲージ１を払う。', '■【対抗】その攻撃を無効化し、君のライフを＋１する。'],
    can: foeAttacking,
    play: async p => { G.battle.nullified = true; heal(p, 1); }});
  def('BT03/0020', {name: '勇者の装備 グローリー・シーカー', type: 'item', pow: 5000, crit: 3, attr: ['冒険者', '武器'], cost: {discard: 1}, revive: true,
    text: ['■【装備コスト】手札１枚を捨てる。', '■“奇跡の復活”君のライフが０になるなら、このカードをドロップゾーンに置き、君のデッキの上から１枚をドロップゾーンに置く。そのカードが魔法なら、君のライフは３になる！']});
  def('TD04/0019', {name: 'デッドエンド・クラッシュ！', type: 'impact', attr: ['冒険者'], cost: {gauge: 2},
    text: ['■【使用コスト】ゲージ２を払う。', '■相手のライフが３以下で、君の場に《冒険者》のモンスターがいて、君が《武器》を装備しているなら使える。', '■相手にダメージ３！！このカードは無効化されず、このカードのダメージは減らない。'],
    can: p => foe(p).life <= 3 && monsters(p).some(isAdv) && isWeapon(p.field.item),
    play: async p => await damage(foe(p), 3, true)});

  // デュエルズィーガー（エンシェントワールド）
  W = 'エンシェントワールド';
  def('EB01/0002', {name: 'デュエルズィーガー “テンペスト・エンフォーサー”', type: 'monster', size: 3, pow: 12000, crit: 3, def: 12000, attr: ['ドラゴンロード'], kw: ['貫通', '3回攻撃'], cost: {gauge: 3},
    evolveFrom: 'EB01/0012', lifelink: 'lose',
    text: ['■【コールコスト】君の場の「デュエルズィーガー“スパルタンド”」が破壊された時、「デュエルズィーガー“スパルタンド”」の『ライフリンク』を無効化し、ゲージ３を払う。', '『ライフリンク即死』（このモンスターが場から離れた時、君はゲームに敗北する。）『貫通』『３回攻撃』']});
  def('EB01/0012', {name: 'デュエルズィーガー “スパルタンド”', type: 'monster', size: 3, pow: 8000, crit: 3, def: 8000, attr: ['ドラゴンロード'], kw: ['2回攻撃', 'ソウルガード'], cost: {gauge: 3},
    evolveFrom: 'EB01/0013', evolveSoul: true, lifelink: 5,
    text: ['■【コールコスト】君の場の「武神竜王 デュエルズィーガー」が破壊された時、「武神竜王 デュエルズィーガー」の『ライフリンク』を無効化し、ゲージ３を払い、ドロップゾーンの「武神竜王 デュエルズィーガー」１枚をソウルに入れる。', '『２回攻撃』『ソウルガード』『ライフリンク５』']});
  def('EB01/0013', {name: '武神竜王 デュエルズィーガー', type: 'monster', size: 3, pow: 7000, crit: 2, def: 7000, attr: ['ドラゴンロード'], kw: ['2回攻撃', 'ソウルガード'], cost: {gauge: 3}, lifelink: 5,
    text: ['■【コールコスト】ゲージ３を払い、君の手札の《ドラゴンロード》２枚までをソウルに入れてよい。', '『２回攻撃』『ソウルガード』『ライフリンク５』'],
    onCall: async (p, c) => {
      for (let k = 0; k < 2; k++) {
        const x = await pick(p, `ソウルに入れる《竜王》を選ぶ（あと${2 - k}枚まで）`, p.hand.filter(isDL), true);
        if (!x) break;
        remove(p.hand, x); c.soul.push(x);
      }
    }});
  def('EB01/0022', {name: '嵐竜王 サンダートルネード', type: 'monster', size: 2, pow: 5000, crit: 2, def: 5000, attr: ['ドラゴンロード', '風'], lifelink: 1,
    text: ['■【起動】“魔風撃” 君の場にサイズ３のモンスターがいるなら、手札のこのカードを捨て、ゲージ１を払ってよい。そうしたら、場のアイテムか魔法１枚を破壊する。', '『ライフリンク１』'],
    handAct: {label: '【起動】魔風撃（捨ててアイテムか魔法を破壊）', can: p => size3(p) && p.gauge.length >= 1 && allField().some(x => x.d.type !== 'monster'),
      pay: async (p, c) => { remove(p.hand, c); p.drop.push(c); await pay(p, {gauge: 1}); },
      declare: p => pick(p, '破壊するアイテムか魔法を選ぶ', allField().filter(x => x.d.type !== 'monster')),
      run: async (p, c, t) => { log('魔風撃！'); await destroy(t); }}});
  def('EB01/0038', {name: '氷竜王 グラキエス', type: 'monster', size: 2, pow: 3000, crit: 3, def: 4000, attr: ['ドラゴンロード', '水'], lifelink: 1,
    text: ['■【対抗】【起動】“氷結弾”相手のターンの攻撃中、君の場にサイズ３のモンスターがいるなら、手札のこのカードを捨て、ライフ１を払ってよい。そうしたら、その攻撃を無効化する。', '『ライフリンク１』'],
    handCounter: {label: '氷結弾（捨てて攻撃を無効化）', can: p => foeAttacking(p) && size3(p) && p.life > 1,
      pay: async (p, c) => { remove(p.hand, c); p.drop.push(c); payLife(p, 1); },
      run: async () => { if (G.battle) { G.battle.nullified = true; log('氷結弾！'); } }}});
  def('PR/0053', {name: '偽りの邪竜 デモニカ', type: 'monster', size: 2, pow: 5000, crit: 2, def: 4000, attr: ['ドラゴンロード'], lifelink: 1,
    text: ['■【対抗】【起動】相手が魔法を使った時、君の場にサイズ３のモンスターがいるなら、手札のこのカードを捨て、ゲージ２を払い、ライフ１を払ってよい。そうしたら、相手が使ったその魔法を無効化する。', '『ライフリンク１』'],
    handCounter: {label: '魔法を無効化（捨ててゲージ２とライフ１）', can: p => !!G.resp && G.resp.spell && G.resp.by === foe(p) && size3(p) && p.gauge.length >= 2 && p.life > 1,
      pay: async (p, c) => { remove(p.hand, c); p.drop.push(c); await pay(p, {gauge: 2}); payLife(p, 1); },
      run: async p => { G.resp.nullified = true; log(`${p.name}：デモニカで魔法を無効化`); }}});
  def('EB01/0005', {name: '幸いの竜 フォーボルカ', type: 'monster', size: 1, pow: 4000, crit: 0, def: 5000, attr: ['ドラゴンロード', '光'], lifelink: 1,
    text: ['■【起動】君の場にサイズ３のモンスターがいるなら、手札のこのカードを捨ててよい。捨てたら、君のデッキの上から２枚をゲージに置く。', '『ライフリンク１』'],
    handAct: {label: '【起動】捨ててデッキの上から２枚をゲージへ', can: size3,
      pay: async (p, c) => { remove(p.hand, c); p.drop.push(c); },
      run: async p => { chargeTop(p, 2); log(`${p.name}：フォーボルカでゲージ＋２`); }}});
  W = 'ジェネリック';
  def('BT01/0044', {name: 'バディヘルプ', type: 'spell', attr: ['水'], cost: {gauge: 3},
    text: ['■【使用コスト】ゲージ３を払う。', '■カード２枚を引く。'],
    play: async p => draw(p, 2)});
  W = 'エンシェントワールド';
  def('EB01/0007', {name: '天竜開闢', type: 'spell', attr: ['ドラゴン'], cost: {life: 2}, once: true,
    text: ['■【使用コスト】ライフ２を払う。', '■カード２枚を引く。「天竜開闢」は１ターンに１回だけ使える。'],
    play: async p => draw(p, 2)});
  def('EB01/0016', {name: '竜王伝', type: 'spell', attr: ['ドラゴン'], once: true,
    text: ['■君のデッキの上から１枚をゲージに置き、君のライフを＋１し、カード１枚を引く。「竜王伝」は１ターンに１回だけ使える。'],
    play: async p => { chargeTop(p, 1); heal(p, 1); draw(p, 1); }});
  def('EB01/0026', {name: '竜命励起', type: 'spell', counter: true, attr: ['ドラゴン'],
    text: ['■【対抗】バトルしている《ドラゴンロード》１枚を選び、このバトル中、攻撃力＋2000、防御力＋2000し、さらに君のライフを＋１する。'],
    ...boost(isDL, '強化する《竜王》を選ぶ', {pow: 2000, def: 2000, heal: 1})});
  def('EB01/0027', {name: '竜枯盛衰', type: 'spell', counter: true, attr: ['ドラゴン'], cost: {life: 2}, once: true,
    text: ['■【使用コスト】ライフ２を払う。', '■【対抗】君のデッキの上から４枚をゲージに置く。「竜枯盛衰」は１ターンに１回だけ使える。'],
    play: async p => chargeTop(p, 4)});
  def('EB01/0044', {name: '竜神無頼', type: 'spell', counter: true, attr: ['ドラゴン'],
    text: ['■【対抗】バトルしている《ドラゴンロード》１枚を選び、このバトル中、攻撃力＋3000、防御力＋3000し、さらに『反撃』を与える！(反撃：このカードが攻撃された後、このカードが場にいるなら、このカードの攻撃力以下の防御力を持つ攻撃してきたモンスター１枚を破壊する）'],
    ...boost(isDL, '強化する《竜王》を選ぶ', {pow: 3000, def: 3000, kw: '反撃'})});
  const isNaked = c => !!c && c.d.attr.includes('ネイキッドドラゴン');
  def('EB01/0045', {name: '竜胆不敵', type: 'spell', counter: true, attr: ['ドラゴン'],
    text: ['■【対抗】バトルしている《ネイキッドドラゴン》１枚を選び、このバトル中、攻撃力＋3000、防御力＋3000し、さらに『反撃』を与える！(反撃：このカードが攻撃された後、このカードが場にいるなら、このカードの攻撃力以下の防御力を持つ攻撃してきたモンスター１枚を破壊する）'],
    ...boost(isNaked, '強化する《ネイキッドドラゴン》を選ぶ', {pow: 3000, def: 3000, kw: '反撃'})});
  def('EB01/0004', {name: '次元魔竜 ラディス・ザ・タイラント', type: 'monster', size: 3, pow: 7000, crit: 3, def: 6000, attr: ['ドラゴンロード', 'ネイキッドドラゴン'], kw: ['2回攻撃'], cost: {gauge: 3},
    text: ['■【コールコスト】ゲージ３を払う。', '■【対抗】【起動】手札の《ネイキッドドラゴン》１枚を捨ててよい。捨てたら、次の２つから１つを選んで使う。',
      '・ライフ２を払い、そのターン中、次にこのカードが破壊される場合、場に残せる！', '・ゲージ２を払い、相手が使ったその魔法を無効化する。', '『２回攻撃』'],
    fieldCounter: {
      label: 'ネイキッドドラゴンを捨てて能力',
      can: (p, c) => p.hand.some(x => x !== c && isNaked(x))
        && (p.life > 2 || (!!G.resp && G.resp.spell && G.resp.by === foe(p) && p.gauge.length >= 2)),
      run: async (p, c) => {
        const x = await pick(p, '捨てる《ネイキッドドラゴン》を選ぶ', p.hand.filter(y => y !== c && isNaked(y)));
        if (!x) return;
        remove(p.hand, x); p.drop.push(x); log(`${p.name}：${x.d.name} を捨てた`);
        const opts = [];
        if (p.life > 2) opts.push({label: 'ライフ２を払い、次に破壊されても場に残る', value: 'stay'});
        if (G.resp && G.resp.spell && G.resp.by === foe(p) && p.gauge.length >= 2) opts.push({label: 'ゲージ２を払い、相手の魔法を無効化', value: 'negate'});
        if (!opts.length) return;
        const m = opts.length === 1 ? opts[0].value : await ask(p, '使う効果を選ぶ', opts);
        if (m === 'stay') {
          payLife(p, 2);
          if (areaOf(c)) { c.tm.stay = {}; log(`${c.d.name} は次に破壊されても場に残る`); }
        } else if (m === 'negate') {
          await pay(p, {gauge: 2});
          if (G.resp) { G.resp.nullified = true; log(`${c.d.name}：相手の魔法を無効化`); }
        }
      }}});
  def('EB01/0036', {name: 'アイスドラゴン クノクアイル', type: 'monster', size: 2, pow: 6000, crit: 3, def: 2000, attr: ['ネイキッドドラゴン', '水']});
  def('EB01/0037', {name: 'ヴィテス パープルダイヤドラゴン', type: 'monster', size: 2, pow: 5000, crit: 3, def: 3000, attr: ['ネイキッドドラゴン', '地']});
  def('EB01/0043', {name: 'ディエス アズライトドラゴン', type: 'monster', size: 1, pow: 3000, crit: 2, def: 2000, attr: ['ネイキッドドラゴン', '地']});
  def('EB01/0021', {name: 'シルバードラゴン アデイラード', type: 'monster', size: 2, pow: 7000, crit: 3, def: 4000, attr: ['ネイキッドドラゴン', '地'], lifelink: 1,
    text: ['『ライフリンク１』（このカードが場から離れた時、君はライフリンクの数値分のダメージを受ける）']});
  def('EB01/0023', {name: '岩竜王 ヴラゴス', type: 'monster', size: 2, pow: 2000, crit: 2, def: 7000, attr: ['ドラゴンロード', '地'], lifelink: 1,
    text: ['■【起動】“アースエナジー” 君の場にサイズ３のモンスターがいるなら、手札のこのカードを捨ててよい。捨てたら、君のライフを＋２する。', '『ライフリンク１』'],
    handAct: {label: '【起動】アースエナジー（捨ててライフ＋２）', can: size3,
      pay: async (p, c) => { remove(p.hand, c); p.drop.push(c); },
      run: async p => { heal(p, 2); log('アースエナジー！'); }}});
  def('EB01/0046', {name: '同床竜夢', type: 'spell', attr: ['ドラゴン', '回復'],
    text: ['■君のライフを＋３する。'],
    play: async p => heal(p, 3)});
  def('PR/0031', {name: '逆鱗', type: 'spell', counter: true, attr: ['ドラゴン'], cost: {life: 1, gauge: 1},
    text: ['■【使用コスト】ゲージ１を払い、ライフ１を払う。', '■【対抗】君の場のモンスター１枚を選ぶ。そのターン中、次にそのモンスターが破壊される場合、そのモンスターを場に残し、そのターン中、『反撃』を与える。'],
    can: p => monsters(p).length > 0,
    ...stayOnce('選ぶモンスター', {kw: '反撃'})});
  def('PR/0054', {name: '大器竜成', type: 'spell', attr: ['ドラゴン'], cost: {life: 2},
    text: ['■【使用コスト】ライフ２を払う。', '■君のデッキからサイズ３の《ドラゴンロード》１枚を手札に加え、君のデッキをシャッフルする。'],
    play: p => searchDeck(p, c => isDL(c) && c.d.size === 3, '手札に加えるサイズ３の《竜王》を選ぶ')});

  // メアリー・スー（マジックワールド）
  W = 'マジックワールド';
  def('BT03/0053', {name: 'ドラゴウィザード テンペスト・ウイング', type: 'monster', size: 3, pow: 7000, crit: 2, def: 6000, attr: ['魔術師'], kw: ['2回攻撃'], cost: {gauge: 2},
    text: ['■【コールコスト】ゲージ２を払う。', '■【起動】手札の《魔術師》１枚を捨ててよい。捨てたら、場のモンスター１枚をゲージに置く！', '『２回攻撃』'],
    acts: p => p.hand.some(isWiz) ? [{
      label: '【起動】《魔術師》を捨てて、場のモンスターをゲージへ',
      declare: p => pick(p, 'ゲージに置くモンスターを選ぶ', allMonsters()),
      pay: async p => {
        const w = await pick(p, '捨てる《魔術師》を選ぶ', p.hand.filter(isWiz), true);
        if (!w) return false;
        remove(p.hand, w); p.drop.push(w);
      },
      value: async (p, c, t) => {
        if (!t) return;
        await leave(t, () => { toZone(t, G.p[t.owner].gauge); log(`${t.d.name} をゲージに置いた`); });
      }}] : []});
  def('BT01/0005', {name: 'ハーブの魔術師 天竺 総一朗', type: 'monster', size: 2, pow: 4000, crit: 1, def: 5000, attr: ['魔術師'], costDown: true,
    text: ['■“精神集中”君の使う<マジックワールド>の魔法の【使用コスト】に書かれている払うゲージの数値は１少なくなる。']});
  // 効果は英語版のファンwiki（Center of the World, Mary Sue）から訳した。公式の日本語テキストはまだ確かめていない
  def('BT02/0002', {name: '世界の中心 メアリー・スー', type: 'monster', size: 2, pow: 4000, crit: 2, def: 3000, attr: ['魔術師'], cost: {gauge: 2},
    text: ['■【コールコスト】ゲージ２を払う。', '■“無敵の奇跡”このカードが登場した時、君のデッキから魔法１枚までを手札に加え、デッキをシャッフルする。'],
    onEnter: p => searchDeck(p, c => c.d.type === 'spell', '手札に加える魔法を選ぶ（１枚まで）', true)});
  def('BT01/0014', {name: 'ガラスの魔術師 ウィル・グラスアート', type: 'monster', size: 1, pow: 2000, crit: 2, def: 1000, attr: ['魔術師', '魔力'],
    text: ['■“ガラスの奇跡”このカードが相手にダメージを与えた時、ゲージ１を払ってよい。払ったら、カード１枚を引く。'],
    onHit: async p => {
      if (p.gauge.length && await ask(p, 'ガラスの奇跡：ゲージ１を払ってカード１枚を引きますか？', [{label: 'はい', value: true}, {label: 'いいえ', value: false}])) { await pay(p, {gauge: 1}); draw(p, 1); }
    }});
  def('BT02/0024', {name: '闇の魔法騎士 ドゥンケルハイト', type: 'monster', size: 1, pow: 4000, crit: 1, def: 3000, attr: ['魔術師', '騎士'],
    text: ['■“強固な盾”君の場に「光の魔法騎士 リヒト」がいるなら、このカードの攻撃力＋3000、防御力＋3000！'],
    aura: p => monsters(p).some(x => x.id === 'BT02/0025') && {pow: 3000, def: 3000}});
  def('BT02/0025', {name: '光の魔法騎士 リヒト', type: 'monster', size: 1, pow: 3000, crit: 1, def: 4000, attr: ['魔術師', '騎士'],
    text: ['■“閃光光線”君の場に「闇の魔法騎士 ドゥンケルハイト」がいるなら、このカードの攻撃力＋3000、防御力＋3000！'],
    aura: p => monsters(p).some(x => x.id === 'BT02/0024') && {pow: 3000, def: 3000}});
  def('BT03/0004', {name: 'ドラゴウィザード キヌース・アクシア', type: 'monster', size: 1, pow: 2000, crit: 2, def: 2000, attr: ['魔術師'], cost: {gauge: 1},
    text: ['■【コールコスト】ゲージ１を払う。', '■このカードが登場した時、君か相手を選び、ダメージ１！'],
    onEnter: {
      declare: p => ask(p, 'ダメージ１を与える相手', [{label: '相手', value: 'foe'}, {label: '自分', value: 'self'}]),
      run: async (p, c, who) => await damage(who === 'self' ? p : foe(p), 1),
    }});
  def('PR/0026', {name: 'ドラゴウィザード メディウム', type: 'monster', size: 1, pow: 1000, crit: 2, def: 3000, attr: ['魔術師'],
    text: ['■君の場に他の《魔術師》がいるなら、このカードの攻撃力を＋3000！'],
    aura: (p, c) => fieldCards(p).some(x => x !== c && isWiz(x)) && {pow: 3000}});
  def('BT01/0015', {name: 'マジカルグッバイ', type: 'spell', counter: true, attr: ['カウンター', '召喚'],
    text: ['■【対抗】場のサイズ２以下のモンスター１枚を、持ち主の手札に戻す。'],
    can: () => allMonsters().some(c => c.d.size <= 2),
    declare: p => pick(p, '手札に戻すモンスターを選ぶ', allMonsters().filter(c => c.d.size <= 2)),
    play: async (p, c, t) => {
      if (!t) return;
      await leave(t, () => { toZone(t, G.p[t.owner].hand); log(`${t.d.name} を手札に戻した`); });
    }});
  def('BT01/0031', {name: 'ナイスワン！（最高だぜ）', type: 'spell', attr: ['魔力'], cost: {gauge: 1}, once: true,
    text: ['■【使用コスト】ゲージ１を払う。', '■カード２枚を引く。「ナイスワン！（最高だぜ）」は１ターンに１回だけ使える。'],
    play: async p => draw(p, 2)});
  def('BT02/0003', {name: '大魔法 マイ・グランファーザークロック', type: 'spell', attr: ['魔術師', '魔力'], cost: {gauge: 2},
    text: ['■【使用コスト】ゲージ２を払う。', '■君のドロップゾーンの《魔術師》が６種類以上あるなら使える。', '■君のドロップゾーンのカード全てをデッキに戻し、デッキをシャッフルする。このターンが終わった後、もう１度君のターンになる！'],
    can: p => new Set(p.drop.filter(isWiz).map(c => c.d.name)).size >= 6,
    play: async p => { p.deck.push(...p.drop.splice(0)); shuffle(p.deck); G.extraTurn = p.i; log('このターンの後、もう一度ターンを行う！'); }});
  def('BT02/0026', {name: 'コーシャー', type: 'spell', attr: ['魔力'], once: true,
    text: ['■君の場に《魔術師》のモンスターが２枚以上いるなら使える。', '■君のデッキの上から１枚をゲージに置き、カード１枚を引く。「コーシャー」は１ターンに１回だけ使える。'],
    can: p => monsters(p).filter(isWiz).length >= 2,
    play: async p => { chargeTop(p, 1); draw(p, 1); }});
  def('BT02/0027', {name: 'ソロモンの鍵 上巻', type: 'spell', counter: true, attr: ['魔力'],
    text: ['■【対抗】君のデッキの上から２枚をゲージに置く。'],
    play: async p => chargeTop(p, 2)});
  def('BT02/0028', {name: 'ソロモンの鍵 下巻', type: 'spell', attr: ['魔力'],
    text: ['■君のライフを＋１する。君のドロップゾーンに「ソロモンの鍵 上巻」があるなら、カード１枚を引く。'],
    play: async p => { heal(p, 1); if (p.drop.some(c => c.id === 'BT02/0027')) draw(p, 1); }});
  def('BT02/0054', {name: 'チェレックス！', type: 'spell', counter: true, attr: ['防御'], cost: {gauge: 1},
    text: ['■【使用コスト】ゲージ１を払う。', '■【対抗】そのターン中、次に君に与えられるダメージを０に減らし、君のライフを＋１する！'],
    play: async p => { p.chillax = G.turnNo; }});
  def('BT03/0032', {name: 'パワーレイ・マキシマム', type: 'spell', attr: ['魔力', '火力'], cost: {gauge: 2},
    text: ['■【使用コスト】ゲージ２を払う。', '■相手の場の防御力6000以下のモンスター全てを破壊する。'],
    can: p => monsters(foe(p)).some(c => val(c, 'def') <= 6000),
    play: async p => { for (const c of monsters(foe(p)).filter(c => val(c, 'def') <= 6000)) await destroy(c); }});
  def('BT01/0034', {name: 'ガンロッド ベヒシュタイン', type: 'item', pow: 3000, crit: 1, attr: ['武器'], cost: {gauge: 1},
    text: ['■【装備コスト】ゲージ１を払う。', '■【起動】このカードを【レスト】してよい。【レスト】したら、相手にダメージ１。'],
    acts: (p, c) => c.rest ? [] : [{label: '【起動】レストして相手にダメージ１', value: async () => { if (!areaOf(c)) return; c.rest = true; await damage(foe(p), 1); }}]});  // 場を離れたらレストできない

  // 《72柱》デッキ（マジックワールド）
  W = 'マジックワールド';
  const is72 = c => !!c && c.d.attr.includes('72柱');
  def('BT01/0006', {name: '魔王 アスモダイ', type: 'monster', size: 1, pow: 5000, crit: 1, def: 1000, attr: ['72柱'],
    text: ['■“必殺デンジャラスバックドロップ！”このカードが登場した時、君の手札１枚を捨ててよい。捨てたら、場のモンスター１枚を破壊する！'],
    onEnter: async (p, c) => {
      if (!p.hand.some(x => x !== c)) return;
      if (!await ask(p, '必殺デンジャラスバックドロップ！手札１枚を捨てますか？',
        [{label: '捨てる', value: true}, {label: '捨てない', value: false}], false, c)) return;
      const x = await pick(p, '捨てる手札を選ぶ', p.hand.filter(y => y !== c));
      if (!x) return;
      remove(p.hand, x); p.drop.push(x); log(`${p.name}：${x.d.name} を捨てた`);
      const t = await pick(p, '破壊するモンスターを選ぶ', allMonsters());
      if (t) await destroy(t);
    }});
  def('TD07/0005', {name: '遊ぶぜ！アスモダイ', type: 'monster', size: 1, pow: 5000, crit: 1, def: 1000, attr: ['72柱'],
    text: ['■このカードが登場した時、君のドロップゾーンにカード名に「アスモダイ」を含むカードがあるなら、君のライフを＋１する。'],
    onEnter: async p => {
      if (p.drop.some(x => x.d.name.includes('アスモダイ'))) { heal(p, 1); log('遊ぶぜ！アスモダイ：ライフ＋１'); }
    }});
  def('TD07/0002', {name: '踊るぜ！アスモダイ', type: 'monster', size: 2, pow: 6000, crit: 2, def: 1000, attr: ['72柱'], cost: {gauge: 1},
    text: ['■【コールコスト】ゲージ１を払う。', '■このカードが登場した時、カード１枚を引く。'],
    onEnter: async p => draw(p, 1)});
  def('BT05/0015', {name: '走り屋 エリゴス', type: 'monster', size: 1, pow: 1000, crit: 2, def: 1000, attr: ['72柱'],
    text: ['■【対抗】【起動】相手のターンの攻撃中、ライフ１を払う。払ったら、手札のこのカードを君のセンターにコールし、その攻撃の対象を、このカードに変更する。（君の手札にある時だけ使えるぞ!!)',
      '■このカードが破壊された時、ライフ１を払ってよい。払ったら、このカードを手札に戻す。'],
    handCounter: {
      label: '攻撃の対象をエリゴスに変更（ライフ１）',
      can: (p, c) => foeAttacking(p) && !p.field.center && p.life > 1 && monsters(p).reduce((s, x) => s + sizeOf(x), 0) + 1 <= 3,
      pay: async (p, c) => { remove(p.hand, c); payLife(p, 1); },
      run: async (p, c) => {
        if (G.over || !G.battle || areaOf(c)) return;
        p.field.center = c; c.rest = false;
        log(`${p.name}：${c.d.name} をセンターにコール`);
        fx('call', 'コール', {card: cardView(c), by: p.name});
        G.battle.target = c;
        log(`${c.d.name} が攻撃の対象になった`);
      }},
    onDestroyedAny: async (p, c) => {
      if (p.life <= 1 || !p.drop.includes(c)) return;
      if (!await ask(p, `${c.d.name}：ライフ１を払って手札に戻しますか？`,
        [{label: '戻す', value: true}, {label: '戻さない', value: false}], false, c)) return;
      payLife(p, 1);
      if (!p.drop.includes(c) || G.over) return;
      remove(p.drop, c); p.hand.push(c);
      log(`${p.name}：${c.d.name} を手札に戻した`);
    }});
  def('BT01/0082', {name: '堕天使 パイモン', type: 'monster', size: 1, pow: 4000, crit: 2, def: 1000, attr: ['72柱']});
  def('BT01/0029', {name: '悪魔医師 ブエル', type: 'monster', size: 1, pow: 1000, crit: 1, def: 3000, attr: ['72柱'],
    text: ['■“来たりて去る”このカードが登場した時、君のデッキの上から１枚をゲージに置いてよい。置いたら、相手のターン終了時、このカードを破壊する。'],
    onEnter: async (p, c) => {
      if (!p.deck.length) return;
      if (!await ask(p, '来たりて去る：デッキの上から１枚をゲージに置きますか？',
        [{label: '置く', value: true}, {label: '置かない', value: false}], false, c)) return;
      chargeTop(p, 1);
      c.dieAtFoeTurnEnd = true;
      log(`${c.d.name} は相手のターン終了時に破壊される`);
    }});
  def('PP01/0015', {name: '故郷を想うマルコシアス', type: 'monster', size: 1, pow: 3000, crit: 3, def: 1000, attr: ['72柱'], cost: {gauge: 1},
    text: ['■【コールコスト】ゲージ１を払う。']});
  def('BT01/0088', {name: 'ソロモンの盾', type: 'spell', counter: true, attr: ['魔力', '防御'],
    text: ['■相手のターンの攻撃中に使える。', '■【対抗】その攻撃が連携攻撃でないなら、無効化する。'],
    can: p => foeAttacking(p) && G.battle.atk.length === 1 && !shieldBlocked(),
    play: async () => { if (G.battle) { G.battle.nullified = true; log('ソロモンの盾！'); } }});
  def('BT05/0016', {name: '大魔法 デビルズロッケンロール', type: 'spell', attr: ['72柱', '召喚'], cost: {gauge: 4, life: 1},
    text: ['■【使用コスト】ゲージ４を払い、ライフ１を払う。', '■場のサイズ２以下のモンスター全てを手札に戻し、君のデッキの上から５枚をドロップゾーンに置く。その中の《72柱》のモンスター３枚までを【コールコスト】を払ってコールする。'],
    play: async p => {
      for (const x of allMonsters().filter(y => sizeOf(y) <= 2)) {
        await leave(x, () => { toZone(x, G.p[x.owner].hand); log(`${x.d.name} を手札に戻した`); });
        if (G.over) return;
      }
      const milled = p.deck.splice(0, 5);
      p.drop.push(...milled);
      for (let k = 0; k < 3; k++) {
        // 【コールコスト】を払えないカードはコールできないので、選択肢に出さない（公式Q207）
        const t = await pick(p, `コールする《72柱》を選ぶ（あと${3 - k}枚まで）`, milled.filter(x => p.drop.includes(x) && is72(x) && x.d.type === 'monster' && canPay(p, x.d.cost, x)), true);
        if (!t) break;
        const area = await askCallArea(p, t);
        if (!area) break;
        await call(p, t, area, false, p.drop, {noRespond: true});
        if (G.over) return;
      }
    }});
  def('BT01/0033', {name: '大魔法 サタデーナイトデビルフィーバー', type: 'spell', counter: true, attr: ['72柱', '召喚'], cost: {gauge: 2, life: 1},
    text: ['■君のドロップゾーンに《72柱》６枚以上があるなら使える。', '■【使用コスト】ゲージ２を払い、ライフ１を払う。', '■【対抗】君のドロップゾーンのサイズ１の《72柱》を３枚まで選び、【コールコスト】を払わず、コールする。君のドロップゾーンのカードを全てデッキに戻し、デッキをシャッフルする。'],
    can: p => p.drop.filter(is72).length >= 6,
    declare: p => pickFromDrop(p, x => is72(x) && x.d.type === 'monster' && sizeOf(x) === 1, 'コールするサイズ１の《72柱》を選ぶ（３枚まで）', 3),
    play: async (p, c, list) => {
      for (const x of list || []) {
        if (!p.drop.includes(x)) continue;
        const area = await askCallArea(p, x);
        if (!area) break;
        await call(p, x, area, false, p.drop, {free: true, noRespond: true});
        if (G.over) return;
      }
      p.deck.push(...p.drop.splice(0));
      shuffle(p.deck);
      log(`${p.name}：ドロップゾーンをデッキに戻してシャッフルした`);
    }});
  def('BT01/0007', {name: 'デビルアドバンテージ', type: 'spell', attr: ['魔力'], cost: {gauge: 1},
    text: ['■【使用コスト】ゲージ１を払う。', '■君のドロップゾーンから、同じカード名の《72柱》２枚を選び、手札に加える。（同じカード名のカードが２枚ないなら、手札に加えられない）'],
    can: p => {
      const n = {};
      for (const x of p.drop) if (is72(x)) n[x.d.name] = (n[x.d.name] || 0) + 1;
      return Object.values(n).some(v => v >= 2);
    },
    declare: p => {
      const g = {};
      for (const x of p.drop) if (is72(x)) (g[x.d.name] || (g[x.d.name] = [])).push(x);
      const ok = Object.entries(g).filter(([, v]) => v.length >= 2);
      return ask(p, '手札に加える《72柱》を選ぶ（同じ名前２枚）',
        ok.map(([n, v]) => ({label: `${n} ×２`, value: n, card: cardView(v[0])})), true);
    },
    play: async (p, c, name) => {
      if (!name) return;
      addFromDrop(p, p.drop.filter(x => x.d.name === name).slice(0, 2));
    }});
  // サイズ2軸ソロモン（令和のバディファイトのデッキ紹介から）
  def('BT02/0012', {name: '大公爵 アスタロト', type: 'monster', size: 2, pow: 5000, crit: 2, def: 5000, attr: ['72柱'], kw: ['ソウルガード', '2回攻撃'], cost: {gauge: 3}, costDown72: true,
    text: ['■【コールコスト】ゲージ３を払い、君の手札の《72柱》２枚までをこのカードのソウルに入れる。', '■君の使う《72柱》の魔法の【使用コスト】に書かれている払うゲージの数値は１少なくなる。', '『ソウルガード』『２回攻撃』'],
    onCall: async (p, c) => {
      // ０〜２枚を選べる（選ばなくてもコールできる。公式Q138）
      for (let k = 0; k < 2; k++) {
        const x = await pick(p, `ソウルに入れる《72柱》を選ぶ（あと${2 - k}枚まで）`, p.hand.filter(is72), true);
        if (!x) break;
        remove(p.hand, x); c.soul.push(x);
      }
    }});
  def('BT05/0031', {name: '悪魔ソムリエ ザガン', type: 'monster', size: 2, pow: 4000, crit: 2, def: 2000, attr: ['72柱', '芸術'], costDown72: true,
    text: ['■君の使う《72柱》の魔法の【使用コスト】に書かれている払うゲージの数値は１少なくなる。']});
  def('BT01/0013', {name: '魔界交渉人 グシオン', type: 'monster', size: 2, pow: 3000, crit: 2, def: 3000, attr: ['72柱'],
    text: ['■“ディアボリック交渉術”このカードが登場した時、ゲージ１を払ってよい。払ったら、カード１枚を引く。'],
    onEnter: async (p, c) => {
      if (!p.gauge.length) return;
      if (!await ask(p, 'ディアボリック交渉術：ゲージ１を払ってカード１枚を引きますか？',
        [{label: '払う', value: true}, {label: '払わない', value: false}], false, c)) return;
      await pay(p, {gauge: 1}); draw(p, 1);
    }});
  def('BT05/0100', {name: '天空詩人 アモン', type: 'monster', size: 2, pow: 6000, crit: 3, def: 1000, attr: ['72柱', '芸術']});
  def('BT05/0063', {name: '魔界建築士 ガミジン', type: 'monster', size: 1, pow: 5000, crit: 1, def: 1000, attr: ['72柱', '芸術'], cost: {gauge: 1},
    text: ['■【コールコスト】ゲージ１を払う。', '■このカードが登場した時、君のデッキから『設置』を持つ《72柱》の魔法１枚までを手札に加え、デッキをシャッフルする。'],
    onEnter: async p => searchDeck(p, x => x.d.type === 'spell' && x.d.set && x.d.attr.includes('72柱'), '手札に加える『設置』の《72柱》の魔法を選ぶ', true)});
  def('BT05/0036', {name: 'ソロモンの大結界', type: 'spell', set: true, attr: ['72柱', '魔力'], cost: {gauge: 1},
    text: ['■【使用コスト】ゲージ１を払う。', '■『設置』', '■君の場の元々のサイズが２の《72柱》のモンスター全てのサイズを１減らす！', '■「ソロモンの大結界」は君の場に１枚だけ『設置』できる。'],
    can: (p, c) => !p.sets.some(x => x.id === c.id)});
  def('BT01/0087', {name: 'ウープス！', type: 'spell', counter: true, attr: ['魔力'], cost: {gauge: 2},
    text: ['■【使用コスト】ゲージ２を払う。', '■【対抗】場のモンスターかアイテムか魔法１枚を、持ち主の手札に戻す。'],
    can: () => allField().length > 0,
    declare: p => pick(p, '手札に戻すカードを選ぶ', allField()),
    play: async (p, c, t) => {
      if (!t) return;
      await leave(t, () => { toZone(t, G.p[t.owner].hand); log(`${t.d.name} を手札に戻した`); });
    }});
  def('BT01/0059', {name: 'アブラ・カタブラ！', type: 'spell', counter: true, attr: ['カウンター'], cost: {gauge: 2},
    text: ['■【使用コスト】ゲージ２を払う。', '■相手が魔法を使った時に使える。', '■【対抗】相手が使ったその魔法を無効化する。'],
    can: p => !!G.resp && !!G.resp.spell && G.resp.by === foe(p),
    play: async () => { const r = G.resp; if (r) r.nullified = true; }});

  // 煉獄騎士（ダークネスドラゴンワールド）
  W = 'ダークネスドラゴンワールド';
  const rkSmall = p => monsters(p).filter(RK);
  def('BT05/0046', {name: '煉獄騎士団団長 ディミオスソード・ドラゴン', type: 'monster', size: 2, pow: 6000, crit: 2, def: 1000, attr: ['武装騎竜', '白竜'],
    text: ['■【対抗】【起動】君のターン中、君の場のこのカード以外のカード名に「煉獄騎士団」を含むモンスター１枚を破壊する。破壊したら、このカードをスタンドする。'],
    actInAttack: true, counterAct: true,
    acts: (p, c) => monsters(p).some(x => x !== c && RK(x)) ? [{
      label: '【起動】煉獄騎士団を破壊してスタンド',
      declare: p => pick(p, '破壊する「煉獄騎士団」を選ぶ', monsters(p).filter(x => x !== c && RK(x))),
      value: async (p, c, t) => {
        if (!t) return;
        const broke = await destroy(t);
        if (broke && areaOf(c)) { c.rest = false; log(`${c.d.name} はスタンドした`); }
      }}] : []});
  def('BT05/0010', {name: '煉獄騎士団 ガイラムランス・ドラゴン', type: 'monster', size: 2, pow: 6000, crit: 2, def: 2000, attr: ['武装騎竜', '闇竜'],
    sizeDown: p => (p.buddyName || '').includes('煉獄騎士団') ? 1 : 0,
    text: ['■君のバディモンスターがカード名に「煉獄騎士団」を含むカードなら、このカードのサイズを１減らす！！！', '■【対抗】【起動】君のターン中、君の場のこのカード以外のカード名に「煉獄騎士団」を含むモンスター１枚を破壊する。破壊したら、そのターン中、このカードの打撃力を＋１！この能力は１ターンに１回だけ使える。'],
    actInAttack: true, counterAct: true,
    acts: (p, c) => p.used[c.uid] !== G.turnNo && monsters(p).some(x => x !== c && RK(x)) ? [{
      label: '【起動】煉獄騎士団を破壊して打撃力＋１',
      declare: p => pick(p, '破壊する「煉獄騎士団」を選ぶ', monsters(p).filter(x => x !== c && RK(x))),
      value: async (p, c, t) => {
        if (!t) return;
        const broke = await destroy(t);
        if (broke && areaOf(c)) { p.used[c.uid] = G.turnNo; c.tm.crit = (c.tm.crit || 0) + 1; log(`${c.d.name} の打撃力＋１`); }
      }}] : []});
  def('BT05/0024', {name: '煉獄騎士団 クロスボウ・ドラゴン', type: 'monster', size: 0, pow: 2000, crit: 1, def: 2000, attr: ['武装騎竜', '闇竜'],
    text: ['■君の場にカード名に「煉獄騎士団」を含むカードがあるなら、コールできる。', '■このカードが相手にダメージを与えた時、君のデッキの上から１枚をゲージに置く。'],
    callCan: p => fieldCards(p).some(RK),
    onHit: async p => chargeTop(p, 1)});
  def('PP01/0039', {name: '煉獄騎士団 エヴィルグレイブ・ドラゴン', type: 'monster', size: 1, pow: 3000, crit: 1, def: 3000, attr: ['武装騎竜', '闇竜'],
    text: ['■アタックフェイズ中、このカードがモンスターの効果で破壊された時、カード１枚を引く。'],
    onDestroyed: async p => { draw(p, 1); log(`${p.name}：エヴィルグレイブでカードを１枚引いた`); }});
  def('BT05/0118', {name: '煉獄騎士団 シルバースタッフ・ドラゴン', type: 'monster', size: 1, pow: 5000, crit: 1, def: 4000, attr: ['武装騎竜', '闇竜']});
  def('BT05/0121', {name: '煉獄騎士団 アイアンゲルド・ドラゴン', type: 'monster', size: 1, pow: 4000, crit: 2, def: 2000, attr: ['武装騎竜', '闇竜']});
  def('BT05/0023', {name: '煉獄騎士団 ソードブレイカー・ドラゴン', type: 'monster', size: 1, pow: 3000, crit: 1, def: 1000, attr: ['武装騎竜', '闇竜'],
    text: ['■このカードが相手にダメージを与えた時、君のライフが６以下なら、相手の場のアイテム１枚を破壊する。'],
    onHit: async p => { if (p.life <= 6 && foe(p).field.item) await destroy(foe(p).field.item); }});
  def('BT05/0049', {name: '煉獄騎士団 ナックルダスター・ドラゴン', type: 'monster', size: 0, pow: 2000, crit: 2, def: 1000, attr: ['武装騎竜', '闇竜'],
    text: ['■君の場にカード名に「煉獄騎士団」を含むカードがあるなら、コールできる。'],
    callCan: p => fieldCards(p).some(RK)});
  def('BT04/0042', {name: 'アビス・シンフォニア', type: 'spell', attr: ['闇竜'], cost: {gauge: 1}, once: true,
    text: ['■君のライフが６以下なら使える。', '■【使用コスト】ゲージ１を払う。', '■カード２枚を引く。「アビス・シンフォニア」は１ターンに１回だけ使える。'],
    can: p => p.life <= 6,
    play: async p => draw(p, 2)});
  def('BT05/0025', {name: '煉獄騎士よ、永遠なれ', type: 'spell', attr: ['闇竜'], cost: {gauge: 1, damage: 1},
    text: ['■【使用コスト】ゲージ１を払い、君にダメージ１。', '■君のドロップゾーンのカード名に「煉獄騎士団」を含むモンスター２枚までを手札に加える。'],
    ...fromDropEffect(c => c.d.type === 'monster' && RK(c), '手札に加える「煉獄騎士団」を選ぶ（２枚まで）', 2)});
  // いま解決している効果の【対抗】のタイミング。カードは can でこれを見て、出るかどうかを自分で決める
  // （kind: 'damage' など、phase: 'before' は解決の前、'after' は解決の後）
  let timing = null;
  // 盾（黒竜の盾・飛竜の盾）を使った対抗のまとまり。別のダメージに効果が残らないよう、使った場面と結びつける
  let shieldSeq = 0;
  // 王剣エクスカリバー：1枚で攻撃しているなら、名前の「盾」を含むカードでは無効化されない
  const shieldBlocked = () => !!G.battle && G.battle.atk.length === 1 && !!G.battle.atk[0].d.shieldProof;
  // 文章に「相手にダメージ」があるか。「ダメージを与えた時」「受けた時」の誘発文は除く
  const dealsDamageText = text => (Array.isArray(text) ? text : [text]).some(x => {
    const s = String(x || '');
    if (/ダメージを(与えた|受けた)時|ダメージを(与える|受ける)たび/.test(s)) return false;
    if (/ダメージは減ら/.test(s)) return false;   // 「このカードのダメージは減らない」は盾で軽減できない
    return /相手.*ダメージ/.test(s);
  });
  def('BT04/0101', {name: 'ドラゴンシールド 黒竜の盾', type: 'spell', counter: true, attr: ['闇竜', '防御'],
    text: ['■君がダメージを受ける時、君のセンターにモンスターがいないなら使える。', '■【対抗】そのダメージを０に減らし、君のライフを＋１する。'],
    // ダメージという効果の解決前の対抗タイミングだけ出る（ほかの対抗と同じく can で判断する）
    can: p => timing && timing.kind === 'damage' && timing.phase === 'before' && timing.p === p && !p.field.center,
    play: async p => { p.damageShield = timing?.token || ++shieldSeq; log(`${p.name}：黒竜の盾`); }});
  def('TD06/0015', {name: 'ミッドナイト・シャドウ', type: 'spell', counter: true, attr: ['闇竜', '防御'],
    text: ['■相手のターンの攻撃中に使える。', '■【対抗】その攻撃が連携攻撃でないなら、無効化する。'],
    can: p => foeAttacking(p) && G.battle.atk.length === 1,
    play: async p => { if (G.battle) { G.battle.nullified = true; log(`ミッドナイト・シャドウ！`); } }});
  def('BT04/0041', {name: 'デスグリップ', type: 'spell', counter: true, attr: ['闇竜'], cost: {gauge: 1},
    text: ['■【使用コスト】ゲージ１を払う。', '■【対抗】場のサイズ２以下のモンスター１枚を破壊する！！'],
    can: () => allMonsters().some(c => sizeOf(c) <= 2),
    declare: p => pick(p, '破壊するモンスターを選ぶ', allMonsters().filter(c => sizeOf(c) <= 2)),
    play: async (p, c, t) => destroy(t)});
  // 地獄の炎も、生ぬるいは「相手のターン中、君がダメージを受けた時」なので、ダメージという効果の解決後のタイミングで出る
  def('BT05/0082', {name: '地獄の炎も、生ぬるい', type: 'spell', counter: true, attr: ['闇竜'],
    text: ['■相手のターン中、君がダメージを受けた時に使える。', '■【対抗】カード１枚を引く。君の場にカード名に「煉獄騎士団」を含むモンスターがいるなら、さらにカード１枚を引く。'],
    can: p => timing && timing.kind === 'damage' && timing.phase === 'after' && timing.p === p && G.turn !== p.i,
    play: async p => { draw(p, 1); if (monsters(p).some(RK)) draw(p, 1); }});
  def('BT05/0076', {name: '煉獄の炎をその身に宿し', type: 'spell', counter: true, attr: ['闇竜'], cost: {gauge: 2},
    text: ['■相手のターンの攻撃中に使える。', '■【使用コスト】ゲージ２を払う。', '■【対抗】君の場のカード名に「煉獄騎士団」を含むモンスター１枚を破壊する。破壊したら、その攻撃を無効化し、その破壊したカードの打撃力の数値分、相手にダメージ！！'],
    can: p => foeAttacking(p) && monsters(p).some(RK),
    declare: p => pick(p, '破壊する「煉獄騎士団」を選ぶ', monsters(p).filter(RK)),
    play: async (p, c, t) => {
      if (!t) return;
      const crit = val(t, 'crit');
      const broke = await destroy(t);
      if (!broke) return;
      if (G.battle) G.battle.nullified = true;
      await damage(foe(p), crit);
    }});
  def('BT05/0052', {name: 'その身を砕き、我を支えよ', type: 'spell', set: true, attr: ['闇竜'], reviveSet: true,
    text: ['■『設置』（このカードは場に置いて使う）', '■君の場のカード名に「煉獄騎士団」を含むモンスターが効果で破壊された時、君のデッキの上から１枚をゲージに置く。', '■君のライフが０になるなら、このカードをドロップゾーンに置き、君のデッキの上から１枚をドロップゾーンに置く。そのカードが魔法なら、君のライフは２になる！', '■「その身を砕き、我を支えよ」は君の場に１枚だけ『設置』できる。'],
    can: p => !p.sets.some(x => x.id === 'BT05/0052'),
    onTKDestroyed: (p, s, c) => { chargeTop(p, 1); log(`${s.d.name}：${c.d.name} が効果で破壊されたのでゲージ＋１`); }});
  def('BT05/0085', {name: '煉獄剣 フェイタル', type: 'item', pow: 4000, crit: 2, attr: ['闇竜', '武器'], cost: {gauge: 1},
    text: ['■【装備コスト】ゲージ１を払う。', '■君の場のモンスターが破壊された時、そのターン中、このカードを打撃力＋１する。この能力は１ターンに１回だけ発動する。'],
    onMonsterDestroyed: (p, it) => { it.tm.crit = (it.tm.crit || 0) + 1; log(`${it.d.name}：打撃力＋１（このターン）`); }});
  def('BT05/0053', {name: 'ディストーション・パニッシャー!!', type: 'impact', counter: true, attr: ['闇竜'], cost: {gauge: 4},
    text: ['■【使用コスト】ゲージ４を払う。', '■相手のライフが４以下で、君のセンターと相手のセンターにモンスターがいないなら次の２つから１つを選んで使う。', '・相手にダメージ４！！', '・【対抗】“カウンターファイナル！！”相手のファイナルフェイズ中に、相手が必殺技を使った時に使える。相手にダメージ４！！'],
    can: p => (G.turn === p.i && G.phase === 'final' && foe(p).life <= 4 && !p.field.center && !foe(p).field.center)
      || (G.turn !== p.i && G.phase === 'final' && G.resp && G.resp.impact),
    play: async p => await damage(foe(p), 4)});

  // 爆竜牙（ドラゴンワールド）
  W = 'ドラゴンワールド';
  const isDrum = c => !!c && c.d.type === 'monster' && c.d.name.includes('ドラム');
  // SDドラムの【起動】で払う分（ゲージ１＋重ねるカードの【コールコスト】）。まとめて払わないと、合計が足りなくてもコールできてしまう
  const sdCost = t => { const ec = t.d.cost || {}; return {gauge: 1 + (ec.gauge || 0), discard: ec.discard, life: ec.life, damage: ec.damage}; };
  def('BT01/0021', {name: 'ドラムバンカー・ドラゴン', type: 'monster', size: 2, pow: 5000, crit: 3, def: 5000, attr: ['武装騎竜', '赤竜'], kw: ['ソウルガード'], cost: {gauge: 1},
    text: ['■【コールコスト】ゲージ１を払い、君のデッキの上から１枚をこのカードのソウルに入れる。', '『ソウルガード』（このカードが場から離れる場合、ソウル１枚を捨てて場に残せる）'],
    onCall: async (p, c) => { if (p.deck.length) c.soul.push(p.deck.shift()); }});
  def('BT05/0002', {name: '超武装騎竜 ドラムブレイカー・ドラゴン', type: 'monster', size: 2, pow: 7000, crit: 3, def: 5000, attr: ['武装騎竜', '赤竜'], kw: ['移動', '貫通', 'ソウルガード'], cost: {gauge: 1}, stackOn: 'ドラム',
    text: ['■【コールコスト】ゲージ１を払い、このカードを君の場のカード名に「ドラム」を含むモンスターの上に重ねる。', '■【起動】このカードを君の場の空いているエリアに置く。この能力は１ターンに１回だけ使える。', '『移動』『貫通』『ソウルガード』'],
    acts: (p, c) => p.used[c.uid] !== G.turnNo && AREAS.some(a => !p.field[a]) ? [{
      label: '【起動】空いているエリアへ置く',
      declare: p => ask(p, '置くエリアを選ぶ', AREAS.filter(a => !p.field[a]).map(x => ({label: AN[x], value: x}))),
      value: async (p, c, a) => {
        if (!a) return;
        const from = areaOf(c); if (!from) return;
        const old = p.field[a];
        if (old) { toDrop(old); p.field[a] = null; log(`${old.d.name} をドロップへ（置くエリアにいたため）`); }
        p.field[from] = null; p.field[a] = c; p.used[c.uid] = G.turnNo;
        log(`${p.name}：${c.d.name} を${AN[a]}へ置いた`);
      }}] : []});
  def('SS01/0004', {name: 'ファングスレイド・ドラム', type: 'monster', size: 2, pow: 5000, crit: 2, def: 5000, attr: ['武装騎竜', '赤竜'], kw: ['移動'],
    text: ['『移動』（お互いのアタックフェイズ開始時に、場のこのカードを空いている別のエリアに置いてよい）']});
  def('PR/0129', {name: 'SDドラム', type: 'monster', size: 1, pow: 2000, crit: 1, def: 2000, attr: ['武装騎竜', '赤竜'],
    text: ['■【起動】ゲージ１を払う。払ったら、君のドロップゾーンのカード名に「ドラム」を含むモンスター１枚を、【コールコスト】を払って、このモンスターの上に重ねてコールする。'],
    acts: (p, c) => p.drop.some(t => isDrum(t) && canPay(p, sdCost(t))) ? [{
      label: '【起動】ドロップの「ドラム」を重ねてコール',
      declare: p => pick(p, '重ねてコールする「ドラム」を選ぶ', p.drop.filter(x => isDrum(x) && canPay(p, sdCost(x)))),
      value: async (p, c, t) => {
        if (!t || !p.drop.includes(t)) return;  // 【対抗】でドロップを離れていたら不発
        if (!canPay(p, sdCost(t))) { log('コストが足りない'); return; }
        const area = areaOf(c); if (!area) return;
        await pay(p, sdCost(t));
        remove(p.drop, t); t.soul.push(c, ...c.soul.splice(0)); p.field[area] = t;
        log(`${p.name}：${c.d.name} の上に ${t.d.name} を重ねてコール`);
        while (monsters(p).reduce((s, x) => s + sizeOf(x), 0) > 3) {
          const x = await pick(p, 'サイズ合計が3を超えた。ドロップに置くモンスターを選ぶ', monsters(p).filter(x => x !== t));
          if (!x) break;
          toDrop(x); log(`${x.d.name} をドロップへ（サイズ超過）`);
        }
        if (t.d.onCall) await t.d.onCall(p, t);
        if (t.d.onEnter) {
          const e = typeof t.d.onEnter === 'function' ? (() => t.d.onEnter(p, t)) : t.d.onEnter;
          await trigger(p, t, e, abilityText(t, /登場した時/));
        }
      }}] : []});
  def('EB01/0019', {name: 'アイアンチェーン・ドラゴン', type: 'monster', size: 1, pow: 3000, crit: 1, def: 3000, attr: ['武装騎竜', '雷竜'],
    text: ['■【起動】“リスティックチェーン！” ゲージ１を払ってよい。払ったら、そのターン中、場のカード１枚の防御力を、－3000する！'],
    acts: (p, c) => p.gauge.length >= 1 && allField().length ? [{
      label: '【起動】場のカードの防御力を−3000',
      declare: p => pick(p, '防御力を−3000するカードを選ぶ', allField()),
      pay: p => pay(p, {gauge: 1}),
      value: async (p, c, t) => {
        if (!t || !areaOf(t)) return;  // 【対抗】で場を離れていたら何もしない
        t.tm.def = (t.tm.def || 0) - 3000; log(`${t.d.name} の防御力−3000`);
      }}] : []});
  def('SS01/0008', {name: 'ブーメラン・ドラゴン', type: 'monster', size: 0, pow: 2000, crit: 1, def: 2000, attr: ['武装騎竜', '赤竜'], bounce: true,
    text: ['■このカードのバトル終了時、このカードを君の手札に戻す！']});
  def('BT05/0029', {name: 'ミサイルバンカー・ドラゴン', type: 'monster', size: 0, pow: 4000, crit: 1, def: 1000, attr: ['武装騎竜', '赤竜'], kw: ['貫通'], battleEnd: true,
    text: ['■“ミサイル発射！”このカードのバトル終了時、このカードを君のデッキの下に置き、君のデッキの上から１枚をゲージに置く。', '『貫通』']});
  def('BT03/0088', {name: 'ドラゴジーニアス', type: 'spell', attr: ['ドラゴン'], cost: {gauge: 2}, once: true,
    text: ['■【使用コスト】ゲージ２を払う。', '■君のライフが５以下なら使える。', '■カード２枚を引く。「ドラゴジーニアス」は１ターンに１回だけ使える。'],
    can: p => p.life <= 5,
    play: async p => draw(p, 2)});
  def('H-BT01/0003', {name: '究極未来竜 ドラム・ザ・フューチャー', type: 'monster', size: 2, pow: 11000, crit: 3, def: 4000, attr: ['武装騎竜', '赤竜'], cost: {gauge: 2},
    text: ['■【コールコスト】ゲージ２を払う。', '■【対抗】【起動】君のライフが５以下で、このカードが君と連携攻撃しているなら、ゲージ１を払い、手札１枚を捨ててよい。そうしたら、この攻撃は無効化されず、そのダメージは減らない。'],
    fieldCounter: {label: '攻撃を無効化されず、ダメージも減らさない', can: (p, c) => G.battle && G.battle.att === p && G.battle.atk.includes(c) && G.battle.atk.length >= 2 && p.life <= 5 && p.gauge.length >= 1 && p.hand.filter(x => x !== c).length >= 1,
      pay: p => pay(p, {gauge: 1, discard: 1}),
      run: async (p, c) => { if (G.battle) { G.battle.nullified = false; G.battle.unreduce = true; } log(`${c.d.name}：この攻撃は無効化されず、ダメージも減らない`); }}});

  // 月影大盾（カタナワールド）
  W = 'カタナワールド';
  def('PR/0063', {name: '月影 大盾', type: 'monster', size: 3, pow: 5000, crit: 2, def: 9000, attr: ['忍者'], kw: ['2回攻撃'], cost: {gauge: 2},
    text: ['■【コールコスト】ゲージ２を払う。', '■このカードが連携攻撃された時、ゲージ２を払ってよい。払ったら、その攻撃を無効化する。', '『２回攻撃』'],
    fieldCounter: {label: '連携攻撃を無効化（ゲージ２）', can: (p, c) => !!G.battle && G.battle.def === p && G.battle.target === c && G.battle.atk.length >= 2 && p.gauge.length >= 2 && !shieldBlocked(),
      pay: p => pay(p, {gauge: 2}), run: async () => { if (G.battle) { G.battle.nullified = true; log('月影 大盾：連携攻撃を無効化'); } }}});
  def('BT02/0017', {name: '電子忍者 紫電', type: 'monster', size: 1, pow: 3000, crit: 1, def: 1000, attr: ['忍者'],
    text: ['■【起動】“サイバー・アナライズ”手札の《忍法》１枚を捨て、ゲージ１を払ってよい。そうしたら、カード２枚を引く。この能力は１ターンに１回だけ使える。'],
    acts: (p, c) => p.used[c.uid] !== G.turnNo && p.gauge.length >= 1 && p.hand.some(isNinpo) ? [{label: '【起動】忍法を捨てて２枚引く', value: async () => {
      const h = await pick(p, '捨てる《忍法》を選ぶ', p.hand.filter(isNinpo)); if (!h) return;
      await pay(p, {gauge: 1}); remove(p.hand, h); p.drop.push(h); p.used[c.uid] = G.turnNo; draw(p, 2);
    }}] : []});
  def('PR/0178', {name: '月影 天狼もうど', type: 'monster', size: 0, pow: 2000, crit: 1, def: 1000, attr: ['忍者'], kw: ['移動'],
    text: ['『移動』']});
  def('BT02/0038', {name: '忍び巻物', type: 'spell', set: true, attr: ['忍法'], soulUse: '忍法',
    text: ['■『設置』（このカードは場に置いて使う）', '■【起動】ゲージ１を払い、君の手札１枚を裏向きでこのカードのソウルに入れてよい。そうしたら、カード１枚を引く。この能力は１ターンに１回だけ使える。', '■君はこのカードのソウルを見て、そのソウルから《忍法》を【使用コスト】を払って使える。'],
    acts: (p, c) => p.used[c.uid] !== G.turnNo && p.gauge.length >= 1 && p.hand.length ? [{label: '【起動】手札をソウルに入れて１枚引く', value: async () => {
      const h = await pick(p, 'ソウルに入れる手札を選ぶ', p.hand); if (!h) return;
      await pay(p, {gauge: 1}); remove(p.hand, h); c.soul.push(h); p.used[c.uid] = G.turnNo; draw(p, 1);
    }}] : []});
  def('BT02/0037', {name: '明鏡止水', type: 'spell', counter: true, attr: ['忍法'], once: true,
    text: ['■【対抗】君のデッキの上から３枚をゲージに置く。「明鏡止水」は１ターンに１回だけ使える。'],
    play: async p => chargeTop(p, 3)});
  def('BT02/0018', {name: '爆殺奈落送りの術', type: 'spell', set: true, attr: ['忍法'], cost: {gauge: 1},
    text: ['■『設置』', '■【使用コスト】ゲージ１を払い、君のデッキの中から１枚を選び、裏向きでこのカードのソウルに入れ、君のデッキをシャッフルする。', '■相手の場にモンスターが登場した時、このカードのソウル全てをドロップゾーンに置いてよい。置いたら、そのカードの中に、登場したモンスターのサイズと同じサイズのカードがあるなら、そのモンスターを破壊し、相手にダメージ２。その後、このカードをドロップゾーンに置く。'],
    play: async (p, c) => {
      if (!p.deck.length) return;
      const x = await pick(p, 'ソウルに入れるカードをデッキから選ぶ', uniqueCards(p.deck));
      if (!x) return;
      remove(p.deck, x); c.soul.push(x); shuffle(p.deck);
      log(`${p.name}：奈落送りの術のソウルを１枚入れた`);
    },
    onFoeEnter: async (p, self, m) => {
      // 同じサイズのカードがソウルにないと何も起きないので、その時は聞かない
      const hit = self.soul.some(x => x.d.type === 'monster' && x.d.size === sizeOf(m));
      if (!hit) return;
      // サイズが合うモンスターが登場した時だけ、使うかどうかを決める
      const use = await ask(p, `${self.d.name}のソウルを全てドロップに置いて使う？（${m.d.name} サイズ${sizeOf(m)}）`,
        [{label: '使う', value: true}, {label: '使わない', value: false}], false, self);
      if (!use) return;
      const souls = self.soul.splice(0); p.drop.push(...souls);
      if (areaOf(m) && souls.some(x => x.d.type === 'monster' && x.d.size === sizeOf(m))) { await destroy(m); await damage(foe(p), 2); }
      toDrop(self);
    }});
  def('BT02/0098', {name: '鬼道 呪い氷鏡', type: 'spell', counter: true, attr: ['忍法'], cost: {gauge: 1},
    text: ['■【使用コスト】ゲージ１を払う。', '■相手のモンスターが君のセンターのモンスターを攻撃した時に使える。', '■【対抗】その攻撃が連携攻撃でないなら、無効化する。無効化したら、サイズ２以下の攻撃してきたモンスター１枚を破壊する。'],
    can: p => foeAttacking(p) && G.battle.target && G.battle.target !== 'fighter' && areaOf(G.battle.target) === 'center' && G.battle.atk.length === 1,
    play: async p => { const a = G.battle.atk[0]; G.battle.nullified = true; if (areaOf(a) && sizeOf(a) <= 2) await destroy(a); }});
  def('BT02/0063', {name: 'うつせみの術', type: 'spell', counter: true, attr: ['忍法'],
    text: ['■相手のターンの攻撃中に使える。', '■【対抗】その攻撃が連携攻撃でないなら、無効化する。'],
    can: p => foeAttacking(p) && G.battle.atk.length === 1,
    play: async () => { if (G.battle) G.battle.nullified = true; }});
  def('BT03/0059', {name: '忍法 蛇睨み', type: 'spell', counter: true, attr: ['忍法'], cost: {life: 1},
    text: ['■【使用コスト】ライフ１を払う。', '■【対抗】相手の場のモンスター１体を【レスト】にする。'],
    can: p => monsters(foe(p)).some(c => !c.rest),
    declare: p => pick(p, 'レストにする相手のモンスターを選ぶ', monsters(foe(p)).filter(c => !c.rest)),
    play: async (p, c, t) => { if (t && areaOf(t)) { t.rest = true; log(`${t.d.name} をレストにした`); } }});
  def('BT02/0064', {name: '忍法 玉鋼', type: 'spell', counter: true, attr: ['忍法'],
    text: ['■【対抗】バトルしている《忍者》１枚を選び、このバトル中、攻撃力＋3000、防御力＋3000し、『反撃』を与える！'],
    ...boost(isNinja, '強化する《忍者》を選ぶ', {pow: 3000, def: 3000, kw: '反撃'})});
  def('EB01/0033', {name: '真剣白刃取り', type: 'spell', counter: true, attr: ['忍法', '体術'],
    text: ['■相手が《武器》で君のモンスターを攻撃している攻撃中に使える。', '■【対抗】その攻撃を無効化し、カード１枚を引く。'],
    can: p => foeAttacking(p) && G.battle.target !== 'fighter' && G.battle.atk.some(isWeapon),
    play: async p => { G.battle.nullified = true; draw(p, 1); }});
  def('EB01/0034', {name: '忍法 半殺し', type: 'spell', counter: true, attr: ['忍法'],
    text: ['■相手の『ソウルガード』を持つモンスターの攻撃中に使える。', '■【対抗】その攻撃を無効化し、攻撃しているモンスターのソウル全てをドロップゾーンに置く。'],
    can: p => foeAttacking(p) && G.battle.atk.some(c => has(c, 'ソウルガード')),
    play: async () => {
      G.battle.nullified = true;
      for (const c of G.battle.atk) if (c.soul.length) G.p[c.owner].drop.push(...c.soul.splice(0));
    }});
  def('BT02/0044', {name: 'アルティメット・バディ！', type: 'spell', attr: ['バディ'], cost: {gauge: 1},
    text: ['■【使用コスト】ゲージ１を払う。', '■このカードを君のバディモンスターのソウルに入れる。', '■このカードが君のバディモンスターのソウルにあるなら、君のバディモンスターは『ソウルガード』を得て、攻撃力＋5000する。'],
    play: async (p, c) => {
      const b = monsters(p).find(x => x.d.name === p.buddyName) || p.buddy;
      if (b) { b.soul.push(c); c.movedToSoul = true; log(`${b.d.name} のソウルにアルティメット・バディ！`); }
    }});
  def('PR/0014', {name: 'バディチャージ', type: 'spell', attr: ['バディ'],
    text: ['■君のデッキの上から１枚をゲージに置く。さらに、君の場にバディモンスターがいるなら、君のデッキの上から１枚をゲージに置く。'],
    play: async p => { chargeTop(p, 1); if (monsters(p).some(c => c.d.name === p.buddyName)) chargeTop(p, 1); }});
  def('PR/0055', {name: '疾風剣 巻嵐', type: 'item', pow: 3000, crit: 1, attr: ['武器'], cost: {life: 1}, attackWithCenter: true,
    text: ['■【装備コスト】ライフ１を払う。', '■このカードは、君のセンターにモンスターがいても攻撃できる。']});
  def('BT05/0006', {name: '超・絶命陣', type: 'impact', set: true, attr: ['秘剣'], cost: {gauge: 1}, soulUse: '秘剣',
    text: ['■『設置』', '■このカードは「秘剣 絶命陣」としても扱う。', '■【使用コスト】ゲージ１を払い、君の手札かデッキかドロップゾーンからカード１枚を選び、裏向きでこのカードのソウルに置く。デッキを見たら、デッキをシャッフルする。', '■君はこのカードのソウルから《秘剣》を【使用コスト】を払って使える。', '■君の場の《忍者》全てを攻撃力＋1000、防御力＋1000する！！'],
    auraAll: (p, x) => isNinja(x) ? {pow: 1000, def: 1000} : null,
    play: async (p, c) => {
      const zones = [p.hand, p.deck, p.drop], all = zones.flat();
      if (!all.length) return;
      const x = await pick(p, 'ソウルに置くカードを選ぶ', uniqueCards(all));
      if (!x) return;
      const z = zones.find(z => z.includes(x));
      remove(z, x); c.soul.push(x);
      if (z === p.deck) shuffle(p.deck);
      // ソウルは裏向きなので、相手に見える記録にはカード名を出さない（持ち主はアップの「ソウルを見る」で確かめられる）
      log(`${p.name}：${c.d.name}のソウルに１枚置いた`);
    }});
  def('BT02/0008', {name: '秘剣 星砕き', type: 'impact', counter: true, attr: ['秘剣'], cost: {gauge: 3}, onlyFromSoul: true,
    text: ['■【使用コスト】ゲージ３を払う。', '■相手が魔法を使った時、このカードが「秘剣 絶命陣」のソウルにあるなら使える。(このカードは手札から使えない)', '■【対抗】相手にダメージ３！相手が使ったその魔法を無効化する。'],
    can: p => !!G.resp && !!G.resp.spell && G.resp.by === foe(p),
    play: async p => { await damage(foe(p), 3); const r = G.resp; if (r) r.nullified = true; }});

  // 髑髏武者（カタナワールド）
  def('BT02/0007', {name: '包蔵禍心 闇狐', type: 'monster', size: 1, pow: 5000, crit: 2, def: 1000, attr: ['髑髏武者', '闇'], cost: {gauge: 1},
    text: ['■【コールコスト】ゲージ１を払う。', '■“無明送り”君の《髑髏武者》が相手にダメージを与えた時、そのカードをドロップゾーンに置いてよい。置いたら、カード１枚を引く。'],
    umyo: true});
  def('BT05/0018', {name: '猫影 葵姫', type: 'monster', size: 2, pow: 5000, crit: 2, def: 4000, attr: ['髑髏武者', '水'], cost: {life: 1},
    text: ['■【コールコスト】ライフ１を払う。', '■このカードが登場した時、君の手札１枚を捨ててよい。捨てたら、君のデッキから『設置』を持つ《鬼道》１枚までを手札に加え、デッキをシャッフルする。'],
    onEnter: async (p, c) => {
      if (!p.hand.some(x => x !== c)) return;
      if (!await ask(p, '手札１枚を捨てて、『設置』の《鬼道》を手札に加えますか？', [{label: '捨てる', value: true}, {label: '捨てない', value: false}], false, c)) return;
      const h = await pick(p, '捨てる手札を選ぶ', p.hand.filter(x => x !== c));
      if (!h) return;
      remove(p.hand, h); p.drop.push(h); log(`${p.name}：${h.d.name} を捨てた`);
      await searchDeck(p, x => x.d.type === 'spell' && x.d.set && x.d.attr.includes('鬼道'), '手札に加える『設置』の《鬼道》を選ぶ', true);
    }});
  def('BT02/0016', {name: '疾風 餓狼王', type: 'monster', size: 2, pow: 3000, crit: 2, def: 5000, attr: ['髑髏武者', '風'],
    text: ['■【起動】“餓狼斬”ゲージ１を払ってよい。払ったら、そのターン中、このカードは『２回攻撃』を得て、攻撃力＋3000する。ターン終了時、このカードを破壊する。'],
    acts: (p, c) => p.gauge.length ? [{
      label: '【起動】ゲージ１で２回攻撃＋3000（ターン終了時に破壊）',
      value: async () => {
        await pay(p, {gauge: 1}); if (!areaOf(c)) return;
        c.tm.pow = (c.tm.pow || 0) + 3000; (c.tm.kw || (c.tm.kw = [])).push('2回攻撃');
        c.dieAtTurnEnd = true;
        log(`${c.d.name} は２回攻撃を得て、攻撃力＋3000（ターン終了時に破壊）`);
      }}] : []});
  def('PR/0097', {name: '魔神童 飛雲丸', type: 'monster', size: 1, pow: 6000, crit: 2, def: 1000, attr: ['髑髏武者'], dieAtTurnEnd: true,
    text: ['■このカードがドロップゾーンからコールされた時、君のデッキの上から１枚をゲージに置く。', '■ターン終了時、このカードを破壊する。'],
    onCallFromDrop: async p => chargeTop(p, 1)});
  def('BT02/0060', {name: '血刀 鬼面斎', type: 'monster', size: 1, pow: 4000, crit: 2, def: 1000, attr: ['髑髏武者', '土'], kw: ['貫通'], dieAtTurnEnd: true,
    text: ['■ターン終了時、このカードを破壊する。', '『貫通』（このカードの攻撃で相手センターのモンスターを破壊したら、相手にも打撃力分ダメージを与える）']});
  def('BT05/0020', {name: '悪逆無道 邪気鴉', type: 'monster', size: 1, pow: 4000, crit: 2, def: 1000, attr: ['髑髏武者'], cost: {gauge: 1}, kw: ['移動'],
    text: ['■【コールコスト】ゲージ１を払う。', '『移動』（お互いのアタックフェイズ開始時に、場のこのカードを空いている別のエリアに置いてよい）']});
  def('PP01/0018', {name: '傍若無人 錆梟', type: 'monster', size: 2, pow: 4000, crit: 2, def: 3000, attr: ['髑髏武者'],
    text: ['■このカードが登場した時、君のデッキからモンスター１枚までをドロップゾーンに置き、デッキをシャッフルする。'],
    onEnter: async (p, c) => {
      const t = p.deck.filter(x => x.d.type === 'monster');
      if (!t.length) return;
      const x = await pick(p, 'ドロップゾーンに置くモンスターを選ぶ（１枚まで）', uniqueCards(t), true);
      if (!x) return;
      remove(p.deck, x); p.drop.push(x); shuffle(p.deck);
      log(`${p.name}：${x.d.name} をデッキからドロップに置いた`);
    }});
  def('BT02/0067', {name: '鬼道 月白斬り', type: 'spell', counter: true, attr: ['鬼道', '闇'],
    text: ['■君のモンスターが破壊された時に使える。', '■【対抗】相手の場のモンスター１枚を破壊する。'],
    can: p => p.destroyedThisTurn === G.turnNo && monsters(foe(p)).length > 0,
    declare: p => pick(p, '破壊する相手のモンスターを選ぶ', monsters(foe(p))),
    play: async (p, c, t) => { if (t) await destroy(t); }});
  def('BT02/0039', {name: '黄泉の還り路', type: 'spell', set: true, attr: ['鬼道', '闇'],
    text: ['■『設置』（このカードは場に置いて使う）', '■【起動】ゲージ１を払ってよい。払ったら、君のドロップゾーンのサイズ１以下の《髑髏武者》１枚を、【コールコスト】を払わずにコールする。この能力は１ターンに１回だけ使える。'],
    acts: (p, c) => p.used[c.uid] !== G.turnNo && p.gauge.length >= 1 && p.drop.some(x => isSkull(x) && x.d.type === 'monster' && sizeOf(x) <= 1) ? [{
      label: '【起動】ゲージ１でサイズ１以下の《髑髏武者》をコール',
      value: async () => {
        const t = await pick(p, 'コールする《髑髏武者》を選ぶ', p.drop.filter(x => isSkull(x) && x.d.type === 'monster' && sizeOf(x) <= 1));
        if (!t) return;
        const area = await askCallArea(p, t);
        if (!area) return;
        await pay(p, {gauge: 1}); p.used[c.uid] = G.turnNo;
        await call(p, t, area, false, p.drop, {free: true, noRespond: true});
      }}] : []});
  def('BT02/0099', {name: '忍者刀 黒曷', type: 'item', pow: 3000, crit: 2, attr: ['日本刀', '武器']});
  def('H-BT02/0061', {name: '鬼道 おぼろ幻舞', type: 'spell', counter: true, attr: ['鬼道'],
    text: ['■相手のターンの攻撃中、君のセンターにモンスターがいないなら使える。', '■【対抗】その攻撃を無効化する'],
    can: p => foeAttacking(p) && !p.field.center,
    play: async () => { if (G.battle) G.battle.nullified = true; }});
  def('BT02/0019', {name: '鬼道 唐紅', type: 'impact', attr: ['鬼道'], cost: {gauge: 2},
    text: ['■【使用コスト】ゲージ２を払う。', '■相手の手札が２枚以下、相手のライフが４以下で、君のセンターと相手のセンターにモンスターがいないなら使える。', '■相手にダメージ４！'],
    can: p => foe(p).hand.length <= 2 && foe(p).life <= 4 && !p.field.center && !foe(p).field.center,
    play: async p => await damage(foe(p), 4)});

  // 竜騎士（ドラゴンワールド）
  W = 'ドラゴンワールド';
  def('CP01/0012', {name: '竜騎士 エル・キホーテ', type: 'monster', size: 1, pow: 2000, crit: 2, def: 2000, attr: ['竜騎士', '騎士'],
    text: ['■“栄光の突撃”このカードが相手にダメージを与えた時、君のデッキの上から１枚をゲージに置く。'],
    onHit: async p => chargeTop(p, 1)});
  def('BT01/0009', {name: '竜騎士 マクシミリアン', type: 'monster', size: 1, pow: 1000, crit: 1, def: 1000, attr: ['竜騎士', '騎士'],
    text: ['■このカードが登場した時、手札の《竜騎士》１枚を公開してよい。公開したら、そのカードをゲージに置き、カード１枚を引く。'],
    onEnter: async p => {
      const t = p.hand.filter(isDK); if (!t.length) return;
      const x = await pick(p, 'ゲージに置く《竜騎士》を選ぶ', t, true); if (!x) return;
      remove(p.hand, x); p.gauge.push(x); draw(p, 1);
    }});
  def('CP01/0020', {name: '竜騎士 レッドバロン', type: 'monster', size: 1, pow: 4000, crit: 1, def: 3000, attr: ['竜騎士', '騎士'], kw: ['移動'],
    text: ['『移動』']});
  def('BT05/0012', {name: '竜騎士 トモエ', type: 'monster', size: 1, pow: 5000, crit: 1, def: 2000, attr: ['竜騎士', '騎士'], cost: {gauge: 1}, onceCall: true,
    text: ['■「竜騎士 トモエ」は１ターンに１枚だけコールできる。', '■【コールコスト】ゲージ１を払う。', '■このカードが登場した時、君のドロップゾーンに《竜騎士》があるなら、カード１枚を引く。'],
    onEnter: async p => { if (p.drop.some(isDK)) draw(p, 1); }});
  def('CP01/0011', {name: '竜騎士 イワモト', type: 'monster', size: 2, pow: 3000, crit: 3, def: 3000, attr: ['竜騎士', '騎士'],
    text: ['■【起動】“送り狼”君の場にこのカード以外の《竜騎士》がいるなら、このカードを【レスト】してよい。【レスト】したら、相手の場のモンスター１枚を破壊する！'],
    acts: (p, c) => !c.rest && fieldCards(p).some(x => x !== c && isDK(x)) ? [{
      label: '【起動】レストして相手のモンスターを破壊',
      declare: p => pick(p, '破壊する相手のモンスターを選ぶ', monsters(foe(p))),
      pay: async (p, c) => { if (!areaOf(c)) return false; c.rest = true; },
      value: async (p, c, t) => { if (t) await destroy(t); }
    }] : []});
  def('BT05/0058', {name: '竜騎士 ボクデン', type: 'monster', size: 2, pow: 5000, crit: 2, def: 5000, attr: ['竜騎士', '騎士'],
    text: ['■このカードが登場した時、君のゲージ全てを見て、その中の《竜騎士》好きな枚数を選び、ドロップゾーンに置く。その後、ドロップゾーンに置いた枚数と同じ枚数分、君のデッキの上からゲージに置く。'],
    onEnter: async p => {
      let n = 0;
      for (;;) {
        const t = p.gauge.filter(isDK); if (!t.length) break;
        const x = await pick(p, 'ドロップに置くゲージの《竜騎士》を選ぶ', t, true); if (!x) break;
        remove(p.gauge, x); p.drop.push(x); n++;
      }
      if (n) chargeTop(p, n);
    }});
  def('BT02/0009', {name: '竜騎士 ヴラド・ドラキュラ', type: 'monster', size: 2, pow: 5000, crit: 0, def: 5000, attr: ['竜騎士', '騎士'], cost: {gauge: 3},
    text: ['■【コールコスト】ゲージ３を払う。', '■“ブラッディチャージ”このカードの打撃力は、君のドロップゾーンの《竜騎士》のモンスターの枚数分増える。このカードの打撃力は最大６だぞ！！'],
    aura: p => ({crit: Math.min(6, p.drop.filter(c => c.d.type === 'monster' && isDK(c)).length)})});
  def('CP01/0002', {name: '竜騎士 ジェロニモ', type: 'monster', size: 3, pow: 1000, crit: 2, def: 7000, attr: ['竜騎士', '騎士'], kw: ['2回攻撃', 'ソウルガード'], cost: {gauge: 3},
    text: ['■【コールコスト】ゲージ３を払い、君のデッキの上から１枚をこのカードのソウルに入れる。', '■君のドロップゾーンの《竜騎士》の枚数分、このカードを攻撃力＋1000！', '『２回攻撃』『ソウルガード』'],
    onCall: async (p, c) => { if (p.deck.length) c.soul.push(p.deck.shift()); },
    aura: p => ({pow: 1000 * p.drop.filter(isDK).length})});
  def('BT05/0096', {name: 'ナイトカウンター', type: 'spell', counter: true, attr: ['竜騎士'], cost: {gauge: 3},
    text: ['■君の場に《竜騎士》があり、相手のサイズ２以下のモンスターの攻撃中に使える。', '■【使用コスト】ゲージ３を払う。', '■【対抗】相手の場のサイズ２以下のモンスター全てを破壊する。'],
    can: p => fieldCards(p).some(isDK) && foeAttacking(p) && G.battle.atk.some(c => sizeOf(c) <= 2),
    play: async p => { for (const c of monsters(foe(p)).filter(c => sizeOf(c) <= 2)) await destroy(c); }});
  def('BT01/0050', {name: '大空を手に入れて', type: 'spell', counter: true, attr: ['竜騎士'], cost: {gauge: 1}, once: true,
    text: ['■【使用コスト】ゲージ１を払う。', '■【対抗】君の場のモンスター全てを手札に戻す。「大空を手に入れて」は１ターンに１回だけ使える。'],
    can: p => monsters(p).length > 0,
    play: async p => { for (const c of [...monsters(p)]) { toZone(c, p.hand); log(`${c.d.name} を手札に戻した`); } }});
  def('EB02/0035', {name: 'ドラゴンシールド 飛竜の盾', type: 'spell', counter: true, attr: ['竜騎士', '防御'], cost: {gauge: 1},
    text: ['■君が攻撃によってダメージを受ける時、君のセンターにモンスターがいないなら使える。', '■【使用コスト】ゲージ１を払う。', '■【対抗】そのダメージを０に減らし、君のライフを＋１する！'],
    can: p => timing && timing.kind === 'damage' && timing.phase === 'before' && timing.p === p && timing.fromAttack && !p.field.center,
    play: async p => { p.damageShield = timing?.token || ++shieldSeq; log(`${p.name}：飛竜の盾`); }});
  def('BT05/0004', {name: '騎竜 ハイペリオン', type: 'item', pow: 7000, crit: 2, attr: ['竜騎士', '武器'], cost: {gauge: 2}, restrictDK: true,
    text: ['■【装備コスト】ゲージ２を払う。', '■君は《竜騎士》以外のモンスターをコールできない。', '■このカードの攻撃で、相手のモンスターを破壊した時か相手にダメージを与えた時、君のデッキの上から１枚をゲージに置く。'],
    onHit: async p => chargeTop(p, 1), onDestroyHit: async p => chargeTop(p, 1)});
  def('CP01/0013', {name: '双竜剣 ドラゴアンセム', type: 'item', pow: 5000, crit: 1, attr: ['竜騎士', '武器'], kw: ['2回攻撃'], cost: {gauge: 2}, noSide: true,
    text: ['■【装備コスト】ゲージ２を払う。', '■このカードは、レフトとライトに攻撃できない。', '『２回攻撃』']});
  def('BT05/0061', {name: '竜騎奥義 ザ・グロリアスレガシー', type: 'impact', attr: ['竜騎士'], cost: {gauge: 2}, once: true,
    text: ['■君のドロップゾーンに《竜騎士》５枚以上があるなら使える。', '■【使用コスト】ゲージ２を払う。', '■カード３枚を引く。「竜騎奥義 ザ・グロリアスレガシー」は１ターンに１回だけ使える。'],
    can: p => p.drop.filter(isDK).length >= 5,
    play: async p => draw(p, 3)});
  def('CP01/0014', {name: '竜騎奥義 アルティメット・スマッシュ', type: 'impact', attr: ['竜騎士'], cost: {gauge: 4},
    text: ['■【使用コスト】ゲージ４を払う。', '■君のセンターにモンスターがいなくて、君の場に《竜騎士》２枚と《武器》があるなら使える。', '■相手の場のモンスターとアイテム、全てを破壊し、相手にダメージ３！！'],
    can: p => !p.field.center && fieldCards(p).filter(isDK).length >= 2 && isWeapon(p.field.item),
    play: async p => {
      for (const c of [...monsters(foe(p))]) await destroy(c);
      const it = foe(p).field.item; if (it) await destroy(it);
      await damage(foe(p), 3);
    }});

  // ゴルドリッター（ドラゴンワールド）
  W = 'ドラゴンワールド';
  const isJack = c => !!c && c.d.name.includes('ジャックナイフ');
  const isJackMonster = c => isJack(c) && c.d.type === 'monster';
  def('BT04/0002', {name: 'ジャックナイフ“ゴルドリッター”', type: 'item', size: 3, pow: 5000, crit: 5, def: 10000, attr: ['武装騎竜'],
    asMonster: true, undestroyable: true, noHandReturn: true, cost: {gauge: 2},
    text: ['■【装備コスト】君のライフが５以下の時、君の場のソウル３枚以上がある、カード名に「ジャックナイフ」を含むカードをドロップゾーンに置き、ゲージ２を払う。', '■このカードは破壊されず、手札に戻せず、君の場にサイズ３の《武装騎竜》のモンスターがいるとして扱う。', '■君が連携攻撃によって受けるダメージは２になる。'],
    callCan: p => p.life <= 5 && fieldCards(p).some(x => isJack(x) && x.soul.length >= 3),
    equipCost: {
      declare: p => pick(p, 'ドロップに置く「ジャックナイフ」を選ぶ（ソウル３枚以上）', fieldCards(p).filter(x => isJack(x) && x.soul.length >= 3)),
      pay: async (p, c, x) => {
        if (!x || !areaOf(x)) return false;
        toDrop(x); log(`${x.d.name} をドロップに置いた（${c.d.name}の装備コスト）`); await flushLinks();
        return true;
      }}});
  def('BT01/0105', {name: 'ジャックナイフ・ドラゴン', type: 'monster', size: 2, pow: 5000, crit: 3, def: 6000, attr: ['武装騎竜'], cost: {gauge: 1},
    text: ['■【コールコスト】ゲージ１を払う。', '■【起動】ゲージ２を払ってよい。払ったら、君のデッキからカード名に「ジャックナイフ」を含むモンスター１枚を【コールコスト】を払わずにこのカードの上に重ねてコールし、デッキをシャッフルする。'],
    acts: (p, c) => {
      const area = areaOf(c);
      const targets = p.deck.filter(x => isJackMonster(x) && !(x.d.noCenter && area === 'center'));
      return p.gauge.length >= 2 && targets.length ? [{
        label: '【起動】デッキの「ジャックナイフ」を重ねてコール',
        declare: () => pick(p, '重ねてコールする「ジャックナイフ」を選ぶ', uniqueCards(targets)),
        pay: p => pay(p, {gauge: 2}),
        value: async (p, c, t) => {
          if (!t || !p.deck.includes(t)) return;
          const a = areaOf(c); if (!a) return;
          await call(p, t, a, false, p.deck, {free: true, noRespond: true, stack: true});
          shuffle(p.deck);
        }}] : [];
    }});
  def('BT04/0011', {name: 'ジャックナイフ“バーンエナジー”', type: 'monster', size: 2, pow: 6000, crit: 2, def: 6000, attr: ['武装騎竜'],
    noCenter: true, stackOn: 'ジャックナイフ',
    text: ['■このカードはセンターにコールできない。', '■【コールコスト】このカードを君の場のカード名に「ジャックナイフ」を含むモンスター１枚の上に重ねる。', '■このカードが登場した時、君のデッキの上から２枚をゲージに置く。'],
    onEnter: async p => chargeTop(p, 2)});
  def('CP01/0010', {name: 'ジャックナイフ“サンダーストーム”', type: 'monster', size: 2, pow: 6000, crit: 3, def: 6000, attr: ['武装騎竜'],
    stackOn: 'ジャックナイフ', kw: ['ソウルガード'], cost: {gauge: 1},
    text: ['■【コールコスト】ゲージ１を払い、このカードを君の場のカード名に「ジャックナイフ」を含むモンスター１枚の上に重ねる。', '■【起動】“サンダーレイド”このカードがレフトかライトにいるなら、ライフ２を払ってよい。払ったら、相手の場のモンスター１枚を破壊する！', '『ソウルガード』'],
    acts: (p, c) => (areaOf(c) === 'left' || areaOf(c) === 'right') && p.life > 2 && monsters(foe(p)).length ? [{
      label: '【起動】サンダーレイド（ライフ２で相手モンスターを破壊）',
      declare: p => pick(p, '破壊する相手のモンスターを選ぶ', monsters(foe(p))),
      pay: p => { payLife(p, 2); },
      value: async (p, c, t) => { if (t && areaOf(t)) await destroy(t); }}] : []});
  def('H-BT02/0009', {name: 'ジャックナイフ“アンゼスター”', type: 'monster', size: 2, pow: 7000, crit: 2, def: 6000, attr: ['武装騎竜'],
    stackOn: 'ジャックナイフ', kw: ['ソウルガード'], cost: {gauge: 1},
    text: ['■【コールコスト】ゲージ１を払い、このカードを君の場のカード名に「ジャックナイフ」を含むモンスターの上に重ねる。', '■このカードがレフトかライトにいるなら、このカードは『２回攻撃』を得る。', '『ソウルガード』'],
    aura: (p, c) => (areaOf(c) === 'left' || areaOf(c) === 'right') ? {kw: ['2回攻撃']} : null});
  def('BT03/0001', {name: 'ジャックナイフ“バイシュタント”', type: 'monster', size: 2, pow: 6000, crit: 2, def: 6000, attr: ['武装騎竜'],
    stackOn: 'ジャックナイフ', kw: ['ソウルガード'], cost: {gauge: 2},
    text: ['■【コールコスト】ゲージ２を払い、このカードを君の場のカード名に「ジャックナイフ」を含むモンスター１枚の上に重ねる。', '■このカードが登場した時、君のドロップゾーンのカード名に「ドラゴンシールド」を含むカード１枚を手札に加える。', '『ソウルガード』'],
    onEnter: {
      declare: p => pickFromDrop(p, x => x.d.name.includes('ドラゴンシールド'), '手札に加える「ドラゴンシールド」を選ぶ', 1),
      run: async (p, c, list) => addFromDrop(p, list)}});
  def('CP01/0045', {name: 'ジャックナイフ“ディアスパシィ”', type: 'monster', size: 2, pow: 6000, crit: 3, def: 5000, attr: ['武装騎竜'],
    stackOn: 'ジャックナイフ', kw: ['ソウルガード'], cost: {gauge: 1},
    text: ['■【コールコスト】ゲージ１を払い、このカードを君の場のカード名に「ジャックナイフ」を含むモンスターの上に重ねる。', '■このカードがレフトかライトにいるなら、このカードは『貫通』を得る。', '『ソウルガード』'],
    aura: (p, c) => (areaOf(c) === 'left' || areaOf(c) === 'right') ? {kw: ['貫通']} : null});
  def('BT04/0048', {name: 'ジャックナイフ・ギフト', type: 'spell', attr: ['緑竜'], cost: {gauge: 1},
    text: ['■ゲージ１を払う。払ったら、次の２つから１つを選んで使う。', '・君のドロップゾーンのカード名に「ジャックナイフ」を含むモンスター１枚を、君の場のカード名に「ジャックナイフ」を含むモンスターのソウルに入れる。入れたら、君のデッキから「ジャックナイフ“ゴルドリッター”」１枚を選び、手札に加える。', '・君の場に「ジャックナイフ“ゴルドリッター”」があるなら、カード１枚を引き、君のライフを＋３する。'],
    can: p => (p.drop.some(isJackMonster) && monsters(p).some(isJack)) || !!p.field.item && p.field.item.id === 'BT04/0002',
    declare: async p => {
      const put = p.drop.some(isJackMonster) && monsters(p).some(isJack);
      const heal = !!p.field.item && p.field.item.id === 'BT04/0002';
      if (!put && !heal) return null;
      const mode = put && heal
        ? await ask(p, 'ジャックナイフ・ギフトの使い方を選ぶ', [{label: 'ソウルに入れて「ゴルドリッター」を手札に', value: 'put'}, {label: '１枚引いてライフ＋３', value: 'heal'}])
        : put ? 'put' : 'heal';
      if (mode === 'heal') return {mode};
      const from = await pick(p, 'ソウルに入れる「ジャックナイフ」を選ぶ', p.drop.filter(isJackMonster));
      const onto = await pick(p, 'ソウルに入れる先の「ジャックナイフ」を選ぶ', monsters(p).filter(isJack));
      return from && onto ? {mode, from, onto} : null;
    },
    play: async (p, c, sel) => {
      if (!sel) return;
      if (sel.mode === 'heal') { draw(p, 1); heal(p, 3); return; }
      if (!sel.from || !sel.onto || !p.drop.includes(sel.from) || !areaOf(sel.onto)) return;
      remove(p.drop, sel.from); sel.onto.soul.push(sel.from);
      log(`${p.name}：${sel.from.d.name} を ${sel.onto.d.name} のソウルに入れた`);
      await searchDeck(p, x => x.id === 'BT04/0002', '手札に加える「ジャックナイフ“ゴルドリッター”」を選ぶ', false);
    }});
  def('TD03/0014', {name: 'ドラゴニック・チャージ', type: 'spell', counter: true, attr: ['ドラゴン'],
    text: ['■【対抗】君のデッキの上から２枚をゲージに置く。'],
    play: async p => chargeTop(p, 2)});
  def('TD03/0011', {name: 'ジャックナイフ・ブレイブハート', type: 'spell', attr: ['ドラゴン'], cost: {gauge: 2},
    text: ['■【使用コスト】ゲージ２を払う。', '■君のデッキからカード名に「ジャックナイフ」を含むカード１枚を手札に加え、デッキをシャッフルする。'],
    play: async p => searchDeck(p, isJack, '手札に加える「ジャックナイフ」を選ぶ', false)});
  def('CP01/0024', {name: '騎兵学校', type: 'spell', set: true, attr: ['竜騎士'], cost: {gauge: 1},
    text: ['■【使用コスト】ゲージ１を払う。', '■『設置』', '■君の場の《竜騎士》全てを、攻撃力＋1000、防御力＋1000する。'],
    auraAll: (p, x) => x.d.attr.includes('竜騎士') ? {pow: 1000, def: 1000} : null});
  def('H-BT01/0042', {name: 'ダメージ・コントロール', type: 'spell', set: true, attr: ['戦神機'],
    text: ['■【対抗】【起動】相手のターン中、手札１枚を捨てる。捨てたら、そのターン中、次に君が受けるダメージを２減らす。捨てたカードが《戦神機》なら、かわりに、そのターン中、次に君が受けるダメージを４減らす。この能力は１ターンに１回だけ使える。'],
    fieldCounter: {
      label: '手札を捨てて次のダメージを２（戦神機なら４）減らす',
      can: (p, c) => G.turn !== p.i && p.used[c.uid] !== G.turnNo && p.hand.length >= 1,
      pay: async (p, c) => {
        const h = await pick(p, '捨てる手札を選ぶ', p.hand);
        if (!h) return false;
        remove(p.hand, h); p.drop.push(h);
        c.tm.dmg = h.d.attr.includes('戦神機') ? 4 : 2;
        log(`${p.name}：${h.d.name} を捨てた`);
      },
      run: async (p, c) => {
        p.damageDown = {n: c.tm.dmg || 2, turn: G.turnNo};
        p.used[c.uid] = G.turnNo;
        log(`${c.d.name}：次に受けるダメージを${p.damageDown.n}減らす`);
      }}});

  for (const [w, wn, local] of [['01', 'ドラゴンワールド', 'myBuddy'], ['02', 'デンジャーワールド', 'myBuddy2']]) {
    def(`TD${w}/0016`, {name: `俺のバディ！（${wn}）`, type: 'monster', size: 1, pow: 1000, crit: 1, def: 1000, attr: ['バディ'], myBuddy: true, local,
      text: ['■君のデッキにバディが４枚入ってないなら、「俺のバディ！」はデッキに１枚だけ入れることができるぞ！', '■君はこのカードを使ってバディコールできる！']});
  }

  // ===== エクスカリバー（レジェンドワールド） =====
  W = 'レジェンドワールド';
  def('BT04/0004', {name: '大魔術師 マーリン', type: 'monster', size: 1, pow: 2000, crit: 2, def: 1000, attr: ['英雄'],
    text: ['■【起動】“夢魔の血”手札の《英雄》１枚を捨て、ゲージ１を払う。そうしたら、君のデッキの上から５枚を見て、その中の《英雄》の魔法かアイテム２枚までを手札に加え、残りのカードを君のデッキの下に好きな順番で置く。この能力は１ターンに１回だけ使える。'],
    acts: (p, c) => p.used[c.uid] !== G.turnNo && p.gauge.length >= 1 && p.hand.some(x => x !== c && isHero(x)) ? [{
      label: '【起動】夢魔の血（《英雄》を捨ててデッキの上５枚から魔法かアイテムを２枚まで）',
      pay: async p => {
        const x = await pick(p, '捨てる《英雄》を選ぶ', p.hand.filter(y => y !== c && isHero(y)));
        if (!x) return false;
        await discardHand(p, x);
        await pay(p, {gauge: 1});
      },
      value: async (p, c) => {
        if (!areaOf(c)) return;
        p.used[c.uid] = G.turnNo;
        const top = p.deck.splice(0, 5), takes = [];
        for (let k = 0; k < 2; k++) {
          const t = top.filter(x => !takes.includes(x) && isHero(x) && (x.d.type === 'spell' || x.d.type === 'item'));
          const x = t.length && await pick(p, `手札に加える《英雄》の魔法かアイテムを選ぶ（あと${2 - k}枚まで）`, uniqueCards(t), true);
          if (!x) break;
          takes.push(x);
        }
        for (const x of takes) { remove(top, x); p.hand.push(x); log(`${p.name}：デッキの上から ${x.d.name} を手札に加えた`); }
        p.deck.push(...top);  // 「好きな順番」は今の順番のままデッキの下に置く
        log(`${p.name}：残りのカードをデッキの下に置いた`);
      }}] : []});
  def('PR/0088', {name: '戦乙女 輝きのブリュンヒルデ', type: 'monster', size: 2, pow: 5000, crit: 2, def: 3000, attr: ['アースガルド', '英雄'], kw: ['移動', 'ソウルガード'], cost: {gauge: 1},
    text: ['■【コールコスト】ゲージ１を払い、君のデッキの上から１枚をこのカードのソウルに入れる。', '『移動』『ソウルガード』'],
    onCall: async (p, c) => { if (p.deck.length) c.soul.push(p.deck.shift()); }});
  def('PP01/0032', {name: '戦乙女 全知のアルヴィドル', type: 'monster', size: 0, pow: 3000, crit: 1, def: 1000, attr: ['アースガルド', '英雄'],
    noNullifyBigMagic: true,
    text: ['■君の使うカード名に「大魔法」を含むカードは、無効化されない。', '■このカードが君の手札から捨てられた時、君のデッキの上から１枚をゲージに置き、カード１枚を引く。'],
    onDiscard: async p => { chargeTop(p, 1); draw(p, 1); }});
  def('H-BT02/0004', {name: '妖精王 オベロン', type: 'monster', size: 3, pow: 9000, crit: 2, def: 7000, attr: ['英雄', '妖精'], kw: ['2回攻撃'], cost: {gauge: 2},
    text: ['■【コールコスト】ゲージ２を払う。', '■君のドロップゾーンに《英雄》と《妖精》が合計７枚以上あるなら、相手の場のモンスター全ての能力を無効化する。この能力は無効化されない。', '『２回攻撃』'],
    disableFoeAbilities: (p, c) => p.drop.filter(x => isHero(x) || x.d.attr.includes('妖精')).length >= 7});
  def('H-BT01/0032', {name: '竜滅騎士 ジークフリート', type: 'monster', size: 2, pow: 4000, crit: 2, def: 5000, attr: ['英雄'], kw: ['移動'], cost: {gauge: 1},
    text: ['■【コールコスト】ゲージ１を払う。', '■このカードが登場した時、相手の場の属性に「竜」か「ドラゴン」を含むモンスター１枚を破壊する。', '『移動』'],
    onEnter: {
      declare: p => pick(p, '破壊する「竜」か「ドラゴン」のモンスターを選ぶ', monsters(foe(p)).filter(isDragonAttr)),
      run: async (p, c, t) => { if (t) await destroy(t); }}});
  def('BT04/0053', {name: '円卓の騎士 ガウェイン', type: 'monster', size: 1, pow: 4000, crit: 2, def: 1000, attr: ['英雄', '騎士'],
    text: ['■このカードが他の《英雄》と連携攻撃した時、そのターン中、このカードは『貫通』を得る。'],
    onAttack: async (p, c, atk) => {
      if (!atk.some(x => x !== c && isHero(x))) return;
      (c.tm.kw ||= []).push('貫通'); log(`${c.d.name} は『貫通』を得た`);
    }});
  def('BT04/0014', {name: '森の王 ズラトロク', type: 'monster', size: 2, pow: 3000, crit: 2, def: 2000, attr: ['ワイダーサカー'],
    text: ['■このカードが登場した時、君のデッキの上から２枚をゲージに置く。'],
    onEnter: async p => { chargeTop(p, 2); log(`${p.name}：デッキの上から２枚をゲージに置いた`); }});
  def('BT04/0055', {name: '円卓の騎士 ガラハッド', type: 'monster', size: 1, pow: 3000, crit: 2, def: 2000, attr: ['英雄', '騎士'],
    text: ['■“聖杯探索”このカードが他の《英雄》と連携攻撃した時、ゲージ３を払ってよい。払ったら、君のドロップゾーンの「聖杯」１枚を手札に加える！'],
    onAttack: {
      declare: async (p, c, atk) => {
        if (!atk.some(x => x !== c && isHero(x)) || p.gauge.length < 3) return null;
        if (!p.drop.some(x => x.d.name.includes('聖杯'))) return null;
        if (!await ask(p, 'ゲージ３を払って「聖杯」を手札に加える？', [{label: '払う', value: true}, {label: '払わない', value: false}], false, c)) return null;
        return pick(p, '手札に加える「聖杯」を選ぶ', p.drop.filter(x => x.d.name.includes('聖杯')));
      },
      run: async (p, c, g) => {
        if (!g || !p.drop.includes(g) || p.gauge.length < 3) return;
        await pay(p, {gauge: 3});
        remove(p.drop, g); p.hand.push(g); log(`${p.name}：${g.d.name} をドロップから手札に加えた`);
      }}});
  def('BT04/0093', {name: '聖杯', type: 'spell', counter: true, attr: ['英雄'],
    text: ['■相手のターンの攻撃中、君のセンターにモンスターがいないなら使える。', '■【対抗】その攻撃を無効化する。'],
    can: p => !!G.battle && G.battle.def === p && !p.field.center,
    play: async () => { if (G.battle) { G.battle.nullified = true; log('聖杯で攻撃を無効化'); } }});
  def('H-BT02/0067', {name: '幻想の書 マビノギオン', type: 'spell', set: true, attr: ['英雄', '設置'], cost: {gauge: 1},
    text: ['■【使用コスト】ゲージ１を払う。', '■『設置』', '■君の場の《英雄》が連携攻撃した時、カード１枚を引く。この能力は１ターンに１回だけ発動する。', '■「幻想の書 マビノギオン」は君の場に１枚だけ『設置』できる。'],
    can: p => !p.sets.some(x => x.id === 'H-BT02/0067'),
    onHeroCoAttack: async p => { draw(p, 1); log(`${p.name}：マビノギオンで１枚引いた`); }});
  def('H-PP01/0058', {name: 'ひとときの夢', type: 'spell', set: true, attr: ['英雄', '設置'], cost: {gauge: 1},
    text: ['■【使用コスト】ゲージ１を払う。', '■『設置』', '■君の場にサイズ２以上の《英雄》のモンスターが登場した時、君のデッキからサイズ１以下の《英雄》１枚までを【コールコスト】を払ってコールし、デッキをシャッフルする。この能力は１ターンに１回だけ発動する。', '■「ひとときの夢」は君の場に１枚だけ『設置』できる。'],
    can: p => !p.sets.some(x => x.id === 'H-PP01/0058'),
    onOwnEnter: async (p, s, m) => {
      if (!(m.d.type === 'monster' && isHero(m) && sizeOf(m) >= 2)) return;
      if (p.used[s.uid] === G.turnNo) return;
      p.used[s.uid] = G.turnNo;
      const t = p.deck.filter(x => x.d.type === 'monster' && isHero(x) && sizeOf(x) <= 1 && canPay(p, x.d.cost, x));
      if (!t.length) return;
      const x = await pick(p, 'デッキからコールするサイズ１以下の《英雄》を選ぶ', uniqueCards(t), true);
      if (!x) return;
      await chooseArea(p, x, false, p.deck);
      shuffle(p.deck);
    }});
  def('H-BT01/0015', {name: 'オースィラ・ガルド', type: 'spell', counter: true, attr: ['ルーン'], cost: {sacrifice: 1},
    text: ['■【使用コスト】君の場のモンスター１枚をドロップに置く。', '■【対抗】君のデッキの上から１枚をゲージに置き、カード１枚を引く。'],
    play: async p => { chargeTop(p, 1); draw(p, 1); }});
  def('BT04/0061', {name: 'アキレウスの盾', type: 'spell', counter: true, attr: ['オリンピア', '防御'],
    text: ['■君がダメージを受ける時に使える。', '■【対抗】そのダメージを２減らす。'],
    can: p => !!timing && timing.kind === 'damage' && timing.phase === 'before' && timing.p === p,
    play: async p => { p.damageCut = {n: 2, token: timing?.token || ++shieldSeq}; log(`${p.name}：アキレウスの盾でダメージを２減らす`); }});
  def('BT04/0036', {name: '不滅剣 デュランダル', type: 'item', pow: 6000, crit: 1, attr: ['英雄', '武器'], kw: ['装備変更'], equipChange: true, effectImmune: true, buddyOk: true,
    text: ['■このカードは相手のカードの効果で破壊されない。', '■このカードはバディにすることができる！', '『装備変更』']});
  def('BT04/0095', {name: '名剣 フルンティング', type: 'item', pow: 1000, crit: 3, attr: ['英雄', '武器'], kw: ['装備変更'], equipChange: true,
    text: ['『装備変更』']});
  def('BT04/0028', {name: '黄金の剣 クリュサオル', type: 'monster', size: 2, pow: 5000, crit: 3, def: 1000, attr: ['オリンピア'],
    text: ['■君のドロップゾーンにカード名に「ゴルゴン」を含むカード３枚以上があるなら、このカードは『貫通』を得る。'],
    aura: p => ({kw: p.drop.filter(x => x.d.name.includes('ゴルゴン')).length >= 3 ? ['貫通'] : []})});
  def('BT04/0005', {name: '王剣 エクスカリバー', type: 'item', pow: 10000, crit: 3, attr: ['英雄', '武器'], kw: ['装備変更', '2回攻撃'], equipChange: true, shieldProof: true,
    cost: {dropHero: 10, discardName: '聖杯'},
    text: ['■【装備コスト】君のドロップゾーンに《英雄》10枚以上がある時、君の手札の「聖杯」１枚を捨てる。', '■このカードが１枚で攻撃しているなら、このカードの攻撃はカード名に「盾」を含むカードによって無効化されない。', '『装備変更』『２回攻撃』']});
  def('BT04/0062', {name: '竜滅剣 バルムンク', type: 'item', pow: 3000, crit: 2, attr: ['英雄', '武器'], kw: ['装備変更'], equipChange: true,
    text: ['■このカードが属性に「ドラゴン」か「竜」を含むモンスターに攻撃した時、そのカードを破壊する！', '『装備変更』'],
    onAttack: async (p, c, atk, target) => {
      if (target === 'fighter' || !areaOf(target) || !isDragonAttr(target)) return;
      log(`${c.d.name}：${target.d.name} を破壊する！`);
      await destroy(target);
    }});
  def('BT04/0037', {name: '聖護 プリドゥエン', type: 'item', pow: 0, crit: 0, attr: ['英雄', '盾'], kw: ['装備変更'], equipChange: true,
    text: ['■君がダメージを受ける時、ゲージ２を払ってよい。払ったら、そのダメージを２減らす。', '■【対抗】手札のこのカードを装備する。', '『装備変更』'],
    fieldCounter: {
      label: '受けるダメージを２減らす（ゲージ２）',
      can: (p, c) => !!timing && timing.kind === 'damage' && timing.phase === 'before' && timing.p === p && p.gauge.length >= 2,
      pay: p => pay(p, {gauge: 2}),
      run: async p => { p.damageCut = {n: 2, token: timing?.token || ++shieldSeq}; log(`${p.name}：プリドゥエンでダメージを２減らす`); }},
    handCounter: {
      label: '手札から装備',
      can: (p, c) => !!timing && timing.kind === 'damage' && timing.phase === 'before' && timing.p === p,
      run: async (p, c) => {
        remove(p.hand, c);
        const old = p.field.item;
        if (old) { toDrop(old); log(`${old.d.name} をドロップへ（装備を替えたため）`); }
        p.field.item = c; log(`${p.name}：${c.d.name} を装備`);
      }}});
  def('H-EB01/0011', {name: '王波 カリバーン・グリフ', type: 'impact', attr: ['英雄'], cost: {gauge: 2},
    text: ['■君のドロップゾーンに《英雄》４種類以上があるなら使える。', '■【使用コスト】ゲージ２を払う。', '■【対抗】場のモンスターと魔法全てを破壊する！！'],
    can: p => new Set(p.drop.filter(isHero).map(x => x.d.name)).size >= 4,
    play: async () => {
      for (const c of [...allMonsters()]) await destroy(c);
      for (const q of G.p) for (const s of [...q.sets]) await destroy(s);
      log('王波 カリバーン・グリフ：場のモンスターと魔法を全て破壊');
    }});

  // ===== 小さな道具 =====
  const mk = (id, owner) => ({uid: ++uid, id, d: D[id], owner, rest: false, soul: [], tm: {}, bm: {}});
  // 場にいる間の常在効果（aura: 自分だけ、auraAll: 君の場のカード全てに）を足し合わせる
  function aura(c) {
    const o = {pow: 0, crit: 0, def: 0, kw: []};
    if (!areaOf(c) || areaOf(c) === 'set') return o;
    if (abilityOff(c)) return o;
    const p = G.p[c.owner];
    const add = r => { if (!r) return; for (const k of ['pow', 'crit', 'def']) o[k] += r[k] || 0; o.kw.push(...(r.kw || [])); };
    if (c.d.aura) add(c.d.aura(p, c));
    for (const s of fieldCards(p)) if (s.d.auraAll && !abilityOff(s)) add(s.d.auraAll(p, c, s));
    // アルティメット・バディ！は、ソウルにある1枚ごとに＋5000。公式Q1473のとおり、
    // 同じカードがソウルに複数枚あれば、その枚数分だけ効果が重なる。
    // また、1枚でもバディモンスターのソウルにあれば、場のバディモンスター全てが＋5000される（公式Q160）。
    if (c.d.type === 'monster' && c.d.name === p.buddyName) {
      const n = monsters(p).filter(x => x.d.name === p.buddyName)
        .reduce((s, x) => s + x.soul.filter(y => y.id === 'BT02/0044').length, 0);
      if (n) { o.pow += 5000 * n; o.kw.push('ソウルガード'); }
    }
    return o;
  }
  const num = v => v === Infinity ? '∞' : v;  // 画面に送る数値（∞は JSON にできないので文字にする）
  const val = (c, k) => (c.d[k] || 0) + (c.tm[k] || 0) + (c.bm[k] || 0) + aura(c)[k];
  // 場で変わるサイズ（ガイラムランスの「バディが煉獄騎士団ならサイズ−１」など）
  const sizeOf = c => {
    const p = G.p[c.owner];
    let n = (c.d.size || 0) - (c.d.sizeDown ? c.d.sizeDown(p, c) : 0);
    // ソロモンの大結界：元々のサイズが２の《72柱》を１減らす（元のサイズは c.d.size で見る）
    if (c.d.type === 'monster' && c.d.size === 2 && c.d.attr.includes('72柱') && p.sets.some(s => s.id === 'BT05/0036')) n -= 1;
    return Math.max(0, n);
  };
  const kws = c => abilityOff(c) ? [] : [...new Set([...c.d.kw, ...(c.tm.kw || []), ...(c.bm.kw || []), ...aura(c).kw])];
  const has = (c, k) => kws(c).includes(k);
  const isWeapon = c => !!c && c.d.attr.includes('武器');
  const me = () => G.p[G.turn];
  const foe = p => G.p[1 - p.i];
  // asMonster: 装備中だけモンスターとして数えるアイテム（ゴルドリッター）
  const monsters = p => [...AREAS.map(a => p.field[a]).filter(Boolean), ...(p.field.item && p.field.item.d.asMonster ? [p.field.item] : [])];
  const allMonsters = () => [...monsters(G.p[0]), ...monsters(G.p[1])];
  // sets: 【設置】した魔法（場に置いたままのミッションカード）
  // asMonster のアイテムは monsters にも入るので、同じカードを二重に数えない
  const fieldCards = p => [...new Set([...monsters(p), p.field.item, ...p.sets].filter(Boolean))];
  const allField = () => [...fieldCards(G.p[0]), ...fieldCards(G.p[1])];
  const areaOf = c => { const p = G.p[c.owner], f = p.field; return Object.keys(f).find(a => f[a] === c) || (p.sets.includes(c) ? 'set' : undefined); };
  // 「〜の上に重ねる」コールの相手。モンスターのエリアにいる、名前を含むモンスターだけ（アイテムは重ね先にしない）。
  // センターにコールできないカード（バーンエナジー）は、センターのモンスターを重ね先にしない
  const stackTargets = (p, c) => !c.d.stackOn ? [] : monsters(p).filter(x =>
    x.d.type === 'monster' && x.d.name.includes(c.d.stackOn) && !(c.d.noCenter && areaOf(x) === 'center'));
  const canStack = (p, c) => stackTargets(p, c).length > 0;
  // 相手の場のモンスターの能力を無効化する（妖精王 オベロン）。場のモンスターだけが対象
  const abilityOff = c => {
    if (!c || c.d.type !== 'monster' || !areaOf(c) || areaOf(c) === 'set') return false;
    const o = G.p[1 - c.owner];
    return fieldCards(o).some(x => x !== c && x.d.disableFoeAbilities && x.d.disableFoeAbilities(o, x));
  };
  const chargeTop = (p, n) => p.gauge.push(...p.deck.splice(0, n));
  const payLife = (p, n) => { p.life -= n; log(`${p.name}：ライフ${n}を払った（ライフ ${p.life}）`); check(); };
  // 場を離れて zone（手札・ゲージなど）へ。ソウルはドロップへ
  // 『ライフリンク』を持つモンスターが場を離れたら G.links に積み、flushLinks で解決する（破壊のときは destroy が自分で扱うので holdLink）
  const toZone = (c, zone) => {
    const p = G.p[c.owner], a = areaOf(c);
    if (!a) return;  // 【対抗】で先に場を離れていたら、二重に動かさない
    if (c.d.noHandReturn && G.p.some(q => q.hand === zone)) { log(`${c.d.name} は手札に戻らない`); return; }
    if (a === 'set') remove(p.sets, c); else p.field[a] = null;
    if (a !== 'set' && c.d.lifelink && !c.holdLink) G.links.push(c);
    p.drop.push(...c.soul.splice(0)); c.tm = {}; c.bm = {}; c.rest = false; zone.push(c);
  };
  // 場を離れる効果。ソウルガードがあればソウル1枚を捨てて残り、fn は実行しない
  // 場から離れるとき、『ソウルガード』を使うかを持ち主に聞く（使えばソウル１枚を捨てて場に残る）
  async function leave(c, fn) {
    if (!areaOf(c)) return true;  // 【対抗】で先に場を離れていたら、何もしない
    if (has(c, 'ソウルガード') && c.soul.length) {
      const use = await ask(G.p[c.owner], `${c.d.name}のソウルガードを使う？（ソウル${c.soul.length}枚）`,
        [{label: '使う', value: true}, {label: '使わない', value: false}], false, c);
      if (use && areaOf(c)) {
        // ソウルが2枚以上なら、捨てる1枚を持ち主が選ぶ（カードを見せて選ばせる）
        const s = c.soul.length > 1
          ? await ask(G.p[c.owner], `${c.d.name}のソウルガードで捨てるソウルを選ぶ`, c.soul.map(x => ({label: x.d.name, value: x, card: cardView(x)})))
          : c.soul[c.soul.length - 1];
        if (!areaOf(c)) return true;
        remove(c.soul, s); G.p[c.owner].drop.push(s);
        log(`${c.d.name} はソウルガードで場に残った（${s.d.name} を捨てた）`); return false;
      }
    }
    fn();
    await flushLinks();
    // ソロモンの大結界が場を離れてサイズが戻り、合計が3を超えたら、3以下になるまでドロップに置く（公式Qの処理）
    await fixSize(G.p[c.owner]);
    return true;
  }
  // 場のモンスターのサイズ合計が3を超えたら、持ち主が3以下になるまでドロップに置く
  async function fixSize(p) {
    while (!G.over && monsters(p).reduce((s, x) => s + sizeOf(x), 0) > 3) {
      const x = await pick(p, 'サイズ合計が3を超えた。ドロップに置くモンスターを選ぶ', monsters(p));
      if (!x) break;
      toDrop(x); log(`${x.d.name} をドロップへ（サイズ超過）`);
      await flushLinks();
    }
  }
  // 『ライフリンク』：場から離れたら持ち主にダメージ（即死なら負け）。自動能力なので相手は【対抗】を使える（詳細ルール ver.2.01 ⑤）
  async function lifelink(c) {
    const p = G.p[c.owner];
    await trigger(p, c, async () => {
      if (c.d.lifelink === 'lose') { p.lost = true; log(`${p.name}：ライフリンク即死`); check(); }
      else { log(`${c.d.name} のライフリンク`); await damage(p, c.d.lifelink); }
    }, abilityText(c, /ライフリンク/), 'のライフリンク');
  }
  async function flushLinks() { while (G.links.length && !G.over) await lifelink(G.links.shift()); }
  // ドロップから「〜枚まで」を選ぶ。宣言時に全部選び、解決時に選び直さない
  async function pickFromDrop(p, f, title, max) {
    const out = [];
    for (let k = 0; k < max; k++) {
      const t = p.drop.filter(c => f(c) && !out.includes(c)); if (!t.length) break;
      const x = await pick(p, title, t, true); if (!x) break;
      out.push(x);
    }
    return out;
  }
  function addFromDrop(p, list) {
    for (const x of list || []) {
      if (!p.drop.includes(x)) continue;  // 【対抗】で先にドロップを離れていたら飛ばす
      remove(p.drop, x); p.hand.push(x); log(`${p.name}：${x.d.name} をドロップから手札に加えた`);
    }
  }
  function fromDropEffect(f, title, max) {
    return {
      declare: p => pickFromDrop(p, f, title, max),
      play: async (p, c, list) => addFromDrop(p, list),
    };
  }
  // デッキなどから選ぶとき、同じカード（同じID）は1つだけ見せる
  const uniqueCards = cs => [...new Map(cs.map(c => [c.id, c])).values()];
  // cancel: 「〜まで」なので選ばなくてもよい
  async function searchDeck(p, f, title, cancel) {
    const t = p.deck.filter(f);
    const x = t.length && await pick(p, title, uniqueCards(t), cancel);
    if (x) { remove(p.deck, x); p.hand.push(x); log(`${p.name}：デッキから ${x.d.name} を手札に加えた`); }
    shuffle(p.deck);
  }
  // 公式ルールではジャンケンは1回で決着。勝ったときだけ『貫通』を得る（あいこ・負けでは得られない）
  async function janken(p) {
    const H = ['グー', 'チョキ', 'パー'], o = H.map((label, value) => ({label, value}));
    const [a, b] = await Promise.all([ask(p, 'ジャンケン', o), ask(foe(p), 'ジャンケン', o)]);
    log(`ジャンケン：${p.name} ${H[a]} / ${foe(p).name} ${H[b]}`);
    // 3DS版のように、両者の手を画面の真ん中に並べて見せる（hands: プレイヤー番号 → 手）
    fx('janken', '', {hands: {[p.i]: a, [foe(p).i]: b}});
    onChange();
    await sleep(castDelay * 1.4);
    return a !== b && (b - a + 3) % 3 === 1;
  }
  const battling = () => G.battle ? [...G.battle.atk, G.battle.target].filter(c => c && c !== 'fighter' && areaOf(c)) : [];
  const log = s => { G.log.unshift(s); G.log.length = Math.min(G.log.length, 300); };
  const label = c => `${G.p[c.owner].name} ${AN[areaOf(c)] || ''}：${c.d.name}${c.d.type === 'monster' ? `（${val(c, 'pow')}/${val(c, 'crit')}/${val(c, 'def')}）` : ''}`;

  // プレイヤー p に質問して、選ばれた value を返す
  // target を付けた選択肢は、画面で盤面のカード（{uid}）や置き場（{area, owner}）をタップしても選べる
  function ask(p, title, opts, cancel, card, extra) {
    if (check()) return new Promise(() => {});  // 決着したら、その先の処理は進めない（新しいゲームで作り直す）
    if (cancel) opts = [...opts, {label: 'キャンセル', value: null}];
    return new Promise(res => {
      // cards: 場にないカード（ソウルなど）から選ぶときに、選択肢ごとのカードを画面に出す
      // extra: 画面の都合で添える情報（ゲージの払う枚数など）
      pending[p.i] = {id: ++promptSeq, title, labels: opts.map(o => o.label), targets: opts.map(o => o.target || null),
        cards: opts.some(o => o.card) ? opts.map(o => o.card || null) : null,
        card: card ? cardView(card) : null, ...extra, resolve: i => res(opts[i].value)};
      onChange();
    });
  }
  // 選べるカードがないときは聞かずに null（相手の【対抗】で対象がいなくなることがある）
  const pick = (p, title, cards, cancel) => !cards.length ? Promise.resolve(null) : ask(p, title, cards.map(c => ({label: areaOf(c) ? label(c) : c.d.name, value: c, target: {uid: c.uid}})), cancel);
  // コストのゲージで払う（ドロップに置く）カードを、場のゲージから選ぶ。ゲージは裏向きなので、何のカードかは見せず位置（上から何枚目）で選ぶ。
  // 選んでいる最中のカードは G.gaugePick に置き、画面で光らせる。全部払うときは聞かない。
  // 1枚も聞かなかったときは、3DS版と同じく払う前に確かめる。やめたら null（cancel が false ならやめられず、確かめもしない）
  async function chooseGauge(p, cost, c, cancel = true) {
    const n = cost.gauge || 0, chosen = [];
    if (!n) return chosen;
    if (p.gauge.length < n) return null;
    if (p.gauge.length === n) chosen.push(...p.gauge);
    G.gaugePick = {owner: p.i, cards: chosen};
    try {
      let asked = false;
      while (chosen.length < n) {
        const opts = p.gauge.map((x, k) => ({x, k})).filter(o => !chosen.includes(o.x))
          .map(({x, k}) => ({label: `ゲージ 上から${k + 1}枚目`, value: x, target: {gauge: k, owner: p.i}}));
        const x = await ask(p, `使うゲージを選ぼう！ 場のゲージをタップ（${n}枚払う。あと${n - chosen.length}枚）`, opts, cancel, c, {gaugeCost: n});
        if (!x) return null;
        chosen.push(x); asked = true;
      }
      if (cancel && !asked && !await ask(p, `使うゲージを決めよう！（ゲージ ${n}枚を払う。今 ${p.gauge.length}枚）`, [{label: 'けってい', value: true}], true, c)) return null;
      return chosen;
    } finally { G.gaugePick = null; }
  }
  // 3DS版の演出用。画面が順に帯やカットインを出す
  function fx(kind, text, extra = {}) { G.fx.push({seq: ++fxSeq, kind, text, ...extra}); if (G.fx.length > 12) G.fx.shift(); }
  // コール先のエリアを選ぶ。すでにモンスターがいるエリアも選べる（そこにいたモンスターはドロップへ）
  // noCenter のカード（迅雷騎士団 ブロードソード・ドラゴン）はセンターを選べない
  async function askCallArea(p, c) {
    return ask(p, 'コールするエリアを決めよう！', AREAS.filter(a => !(c.d.noCenter && a === 'center')).map(a => ({label: AN[a], value: a, target: {area: a, owner: p.i}})), true, c);
  }
  async function chooseArea(p, c, buddy, from, opts = {}) {
    const m = buddy ? p.buddy : c;
    // 「ドラムを含むモンスターの上に重ねる」カードは、重ねる相手を選んでそのエリアにコールする
    if (m.d.stackOn) {
      const t = stackTargets(p, m);
      const pickT = t.length > 1 ? await pick(p, `重ねる「${m.d.stackOn}」を選ぶ`, t) : t[0];
      if (!pickT) return;
      await call(p, c, areaOf(pickT), buddy, from, opts);
      return;
    }
    const a = await askCallArea(p, m);
    if (a) await call(p, c, a, buddy, from, opts);
  }

  // name はログや質問に書くファイターの名前。見る人ごとに「自分」「相手」へ置き換える（view）。deckName はデッキの名前
  const NAME = i => `⟪P${i}⟫`;
  function mkPlayer(i, dk) {
    // used: カード1枚ごとの「この能力は1ターンに1回」。nameUsed: カード名・能力名ごとの「「○○」は1ターンに1回」
    const p = {i, set: dk.set, flagSet: dk.set || dk.flagSet, local: dk.local, name: NAME(i), deckName: dk.name, flag: dk.flag, life: 10, deck: [], hand: [], gauge: [], drop: [], sets: [], field: {left: null, center: null, right: null, item: null}, buddyCalled: false, used: {}, nameUsed: {}};
    if (dk.cards) {
      for (const id in dk.cards) for (let k = 0; k < dk.cards[id]; k++) p.deck.push(mk(id, i));
      p.buddy = mk(dk.buddy, i);
    } else {
      for (const id in D) if (id.startsWith(dk.set) && D[id].n) for (let k = 0; k < D[id].n; k++) p.deck.push(mk(id, i));
      p.buddy = p.deck.splice(p.deck.findIndex(c => c.id === dk.buddy), 1)[0];
      p.deck.push(mk(`${dk.set}/0016`, i));
    }
    p.buddyName = p.buddy.d.name;  // 君のバディモンスター＝バディと同じ名前のモンスター（バディコールで p.buddy は入れ替わる）
    p.ids = new Set(p.deck.map(c => c.id));
    p.list = p.deck.map(c => c.id).sort();   // 配る前のデッキの中身（記録に残す。デッキの組み方を後で変えても、何で戦ったかが分かる）
    shuffle(p.deck);
    return p;
  }

  // 新しいゲーム：両者に同時にデッキを選んでもらってから配る
  function newGame() {
    uid = 0; busy = false; answering = false; pending[0] = pending[1] = null; lastIdle = {snap: null, acts: []}; undoStack = []; timing = null;
    // 種を渡されなければ、毎試合ランダムに種を決める（決めた種を seed0 に残し、あとから同じ試合を再生できるようにする）
    const seed0 = typeof seed === 'number' ? seed | 0 : (Math.random() * 4294967296) | 0;
    if (moves) moves = [];
    G = {rng: seed0, seed0, p: [mkPlayer(0, DECKS[0]), mkPlayer(1, DECKS[1])], turn: 0, turnNo: 1, phase: 'deck', attacks: 0, battle: null, over: null, sel: [], log: [], casting: [], fx: [], extraTurn: null, links: []};
    G.turn = nextRng() < .5 ? 0 : 1;   // 先攻も種から決める（seed なしなら Math.random）
    log('デッキを選んでください');
    onChange();
    run(async () => {
      const opts = DECKS.map((dk, k) => ({label: `${dk.name}（${dk.flag}）`, value: k}));
      let ks;
      if (botSeat === 0 || botSeat === 1) {
        const human = G.p[1 - botSeat];
        const mine = await ask(human, '使うデッキを選ぶ', opts);
        const theirs = await ask(human, '相手のデッキを選ぶ', [{label: 'ランダム', value: -1}, ...opts]);
        ks = [];
        ks[human.i] = mine;
        ks[botSeat] = theirs === -1 ? nextRng() * DECKS.length | 0 : theirs;
      } else ks = await Promise.all(G.p.map(p => ask(p, '使うデッキを選ぶ', opts)));
      G.p = ks.map((k, i) => mkPlayer(i, DECKS[k]));
      for (const p of G.p) { draw(p, 6); p.gauge.push(...p.deck.splice(0, 2)); }
      log(`${G.p[0].name}：${G.p[0].deckName} 対 ${G.p[1].name}：${G.p[1].deckName}。${me().name} の先攻`);
      await startTurn();
    });
  }

  // ===== 基本処理 =====
  function draw(p, n) { for (let k = 0; k < n && p.deck.length; k++) p.hand.push(p.deck.shift()); check(); }
  // fixed: 減らないダメージ（必殺技）。チェレックス！で0にできない
  // 戻り値は実際にダメージを与えたか（０に減らした時は false。「ダメージを与えた時」の能力は発動しない）
  // fromAttack: 攻撃によるダメージか（飛竜の盾は攻撃によるダメージだけ軽減できる）
  async function damage(p, n, fixed, fromAttack) {
    const battle = G.battle;
    // 解決前に構えた軽減（黒竜の盾・飛竜の盾・チェレックス！）を使い切る。減らないダメージでは使わない
    if (p.damageShield) {
      p.damageShield = null;
      if (!fixed) { log(`${p.name}：受けるダメージを0にした`); heal(p, 1); return false; }
    }
    if (!fixed && p.chillax === G.turnNo) { p.chillax = null; log(`${p.name}：チェレックス！でダメージを0にした`); heal(p, 1); return false; }
    // ゴルドリッター：連携攻撃で受けるダメージは２になる（装備している側だけ）
    if (!fixed && fromAttack && G.battle && G.battle.def === p
      && G.battle.atk.filter(areaOf).length >= 2 && p.field.item && p.field.item.id === 'BT04/0002') {
      if (n !== 2) log(`${p.name}：${p.field.item.d.name}で連携攻撃のダメージは２`);
      n = 2;
    }
    // ダメージ・コントロール：そのターン中、次に受けるダメージを２（戦神機なら４）減らす
    if (!fixed && p.damageDown && p.damageDown.turn === G.turnNo) {
      const cut = Math.min(n, p.damageDown.n);
      p.damageDown = null;
      n -= cut; log(`${p.name}：受けるダメージを${cut}減らした`);
    }
    // 「そのダメージを２減らす」（アキレウスの盾・聖護 プリドゥエン）。減らないダメージには使えない
    if (!fixed && p.damageCut) {
      const cut = p.damageCut.n || 0; p.damageCut = null;
      const before = n; n = Math.max(0, n - cut);
      log(`${p.name}：受けるダメージを${before - n}減らした`);
    }
    if (n <= 0) { log(`${p.name} はダメージを受けなかった`); return false; }
    p.life = Math.max(0, p.life - n); log(`${p.name} に ${n} ダメージ（ライフ ${p.life}）`); fx('damage', String(n), {to: p.i});
    // ライフが０になるなら発動する復活能力。アイテムの「奇跡の復活」→【設置】の「その身を砕き、我を支えよ」の順
    if (p.life === 0) {
      const it = p.field.item;
      if (it && it.d.revive) {
        // カードに書かれた能力なので、ほかの自動能力と同じく「能力発動」を出してから解決する
        await ability(p, it, () => {
          toDrop(it); log(`${it.d.name} の奇跡の復活`);
          const top = p.deck.shift();
          if (top) { p.drop.push(top); log(`${top.d.name} を公開して捨てた`); if (top.d.type === 'spell') { p.life = 3; log(`${p.name} のライフは3になった！`); } }
        }, abilityText(it, /復活/));
      }
      if (p.life === 0) {
        const s = p.sets.find(x => x.d.reviveSet);
        if (s) {
          // カードに書かれた能力なので、ほかの自動能力と同じく「能力発動」を出してから解決する
          await ability(p, s, () => {
            remove(p.sets, s); p.drop.push(s); log(`${s.d.name} をドロップに置いた`);
            const top = p.deck.shift();
            if (top) { p.drop.push(top); log(`${top.d.name} を公開して捨てた`); if (top.d.type === 'spell') { p.life = 2; log(`${p.name} のライフは2になった！`); } }
          }, abilityText(s, /ライフが０になるなら/));
        }
      }
    }
    check();
    if (battle && p === battle.def) battle.defDamaged = true;
    // ダメージという効果の解決後の【対抗】タイミング（「ダメージを受けた時」）。相手のターン中に限る。
    // バトル中のダメージは、このあとの「バトルの後」にまとめて聞く
    if (!G.over && G.turn !== p.i && !battle) {
      const prev = timing;
      timing = {kind: 'damage', phase: 'after', p, n, fromAttack: !!fromAttack};
      try {
        const f = await askCounter(p, '対抗を使うかを決めよう！（ダメージを受けた時）');
        if (!G.over && f) await f();
      } finally { timing = prev; }
    }
    return true;
  }
  function heal(p, n) { p.life += n; log(`${p.name} のライフ +${n}（ライフ ${p.life}）`); fx('heal', `+${n}`, {to: p.i}); }
  // ★ルール処理★（詳細ルール ver.2.01）：ライフが0以下かデッキが0枚のファイターは負け。ダメージ・ドロー・質問の前に見る
  function check() {
    if (G.over) return true;
    if (G.phase === 'deck') return false;
    for (const p of G.p) {
      if (p.lost || p.life <= 0 || !p.deck.length) {
        G.over = foe(p); log(`${foe(p).name} の勝ち！`); fx('win', '勝利', {to: foe(p).i});
        pending[0] = pending[1] = null;  // 出ていた質問は取り下げる
        onChange();
        return true;
      }
    }
    return false;
  }
  const toDrop = c => toZone(c, G.p[c.owner].drop);
  // ctx.by: このカードを攻撃で破壊したカードたち（ミッションカードの判定に使う）
  // 破壊されたら true を返す。逆鱗・ドラゴン・バリアー・ソウルガードなどで場に残っても、破壊はされたので true（『貫通』の判定に使う）
  async function destroy(c, ctx = {}) {
    if (!c || !areaOf(c)) return false;
    if (c.d.undestroyable) { log(`${c.d.name} は破壊されない`); return false; }
    // 不滅剣 デュランダル：相手のカードの効果では破壊されない（攻撃による破壊は受ける）
    if (c.d.effectImmune && !ctx.by) { log(`${c.d.name} は効果では破壊されない`); return false; }
    const p = G.p[c.owner], area = areaOf(c);
    // 「破壊された時」に誘発する設置カード（ナザロの温泉宿・モンスター討伐！）。ソウルガードなどで場に残っても破壊されたので誘発する
    const killed = async () => {
      if (!ctx.by || c.d.type !== 'monster') return;
      const a = foe(p);
      if (ctx.by.some(isAdv)) for (const s of [...a.sets]) if (s.d.onFoeKilled) await later(a, () => setAbility(a, s, 'onFoeKilled', /破壊された時/));
      if (isAdv(c)) for (const s of [...p.sets]) if (s.d.onOwnKilled) await later(p, () => setAbility(p, s, 'onOwnKilled', /破壊された時/));
    };
    // 破壊されたモンスター自身・自分の場のカードが誘発する能力。ソウルガードなどで場に残っても「破壊された」ので誘発する
    const destroyedAbilities = async () => {
      if (c.d.type !== 'monster') return;
      if (c.d.onDestroyed && !ctx.by && G.phase === 'attack') await trigger(p, c, () => c.d.onDestroyed(p, c), abilityText(c, /破壊された時/));
      // 攻撃で破壊されても誘発する「破壊された時」（走り屋 エリゴス）
      if (c.d.onDestroyedAny) await trigger(p, c, () => c.d.onDestroyedAny(p, c), abilityText(c, /破壊された時/));
      if (!ctx.by && RK(c)) for (const s of [...p.sets]) if (s.d.onTKDestroyed) await setAbility(p, s, 'onTKDestroyed', /破壊された時/, c);
      const it = p.field.item;
      if (it && it.d.onMonsterDestroyed && p.used[it.uid] !== G.turnNo) {
        p.used[it.uid] = G.turnNo;
        await trigger(p, it, () => it.d.onMonsterDestroyed(p, it), abilityText(it, /破壊された時/));
      }
    };
    if (c.tm.stay) { const h = c.tm.stay.heal; delete c.tm.stay; log(`${c.d.name} は場に残った`); if (h) heal(p, h); await killed(); return true; }
    if (c.d.type === 'monster' && sizeOf(c) >= 2 && p.barrier === G.turnNo) { p.barrier = null; log(`ドラゴン・バリアーで ${c.d.name} は場に残った`); await killed(); return true; }
    c.holdLink = true;
    const gone = await leave(c, () => toDrop(c));
    delete c.holdLink;
    if (!gone) { await destroyedAbilities(); await killed(); return true; }  // ソウルガードで場に残った（破壊されたことにはなる）
    log(`${c.d.name} を破壊`);
    if (c.d.type === 'monster') p.destroyedThisTurn = G.turnNo;
    await destroyedAbilities();
    // 破壊された時にコールできるカード（デュエルズィーガーの進化）。コールしたらライフリンクは無効
    let linked = !!c.d.lifelink;
    const evo = p.hand.filter(x => x.d.evolveFrom === c.id && canPay(p, x.d.cost, x));
    const e = evo.length && await pick(p, `${c.d.name} が破壊された。コールするカードを選ぶ`, evo, true);
    if (e) {
      linked = false;
      await call(p, e, area);
      if (e.d.evolveSoul && p.drop.includes(c)) { remove(p.drop, c); e.soul.push(c); }
    }
    if (linked) await lifelink(c);
    await killed();
    return true;
  }
  // 天竺 総一朗：君の場にいる枚数だけ、＜マジックワールド＞の魔法の使用コストをゲージ１少なくする
  // ザガン・アスタロト：君の場にいる枚数だけ、《72柱》の魔法の使用コストをゲージ１少なくする（効果は重なる。公式Q474）
  const costOf = (p, c) => {
    let down = 0;
    if (c.d.type === 'spell') {
      if (c.d.world === 'マジックワールド') down += monsters(p).filter(x => x.d.costDown).length;
      if (c.d.attr.includes('72柱')) down += monsters(p).filter(x => x.d.costDown72).length;
    }
    return down ? {...c.d.cost, gauge: Math.max(0, (c.d.cost.gauge || 0) - down)} : c.d.cost;
  };
  // ライフを払うコストは、払った後にライフが残るときだけ払える
  // dropHero: ドロップの《英雄》が指定枚数以上（王剣エクスカリバーの装備条件）
  // discardName: 手札から指定の名前を含むカードを1枚捨てる（王剣エクスカリバーの「聖杯」）
  // sacrifice: 君の場のモンスターを指定枚数ドロップに置く（オースィラ・ガルド）
  const canPay = (p, cost, self) => p.gauge.length >= (cost.gauge || 0) && p.hand.filter(x => x !== self).length >= (cost.discard || 0) && p.life > (cost.life || 0) && p.life > (cost.damage || 0)
    && (cost.dropHero == null || p.drop.filter(isHero).length >= cost.dropHero)
    && (cost.discardName == null || p.hand.some(x => x !== self && x.d.name.includes(cost.discardName)))
    && (cost.sacrifice == null || monsters(p).length >= cost.sacrifice);
  // gauge: chooseGauge で選んだカード。選んでいないとき（能力のコストなど）は、ここで選ぶ
  async function pay(p, cost, gauge) {
    gauge ||= await chooseGauge(p, cost, null, false) || [];
    for (let k = 0; k < (cost.discard || 0); k++) { const x = await pick(p, '捨てる手札を選ぶ', p.hand); await discardHand(p, x); }
    if (cost.discardName) {
      const x = await pick(p, `捨てる「${cost.discardName}」を選ぶ`, p.hand.filter(z => z.d.name.includes(cost.discardName)));
      if (x) await discardHand(p, x);
    }
    for (let k = 0; k < (cost.sacrifice || 0); k++) {
      const x = await pick(p, 'ドロップに置くモンスターを選ぶ', monsters(p));
      if (x) { toDrop(x); log(`${p.name}：${x.d.name} をドロップに置いた（コスト）`); }
    }
    for (const x of gauge) if (p.gauge.includes(x)) { remove(p.gauge, x); p.drop.push(x); }
    if (cost.life) payLife(p, cost.life);
    if (cost.damage) await damage(p, cost.damage);
  }
  // 手札からドロップに置く（「捨てられた時」の能力を誘発する）
  async function discardHand(p, x) {
    if (!x || !p.hand.includes(x)) return;
    remove(p.hand, x); p.drop.push(x); log(`${p.name}：${x.d.name} を捨てた`);
    if (x.d.onDiscard) await trigger(p, x, () => x.d.onDiscard(p, x), abilityText(x, /捨てられた時/));
  }
  // 発動した能力の文章。re に合う効果の行（なければ効果の行すべて）
  const abilityText = (c, re) => { const t = c.d.text.filter(x => x.startsWith('■')), m = t.filter(x => re.test(x)); return m.length ? m : t; };
  // 1ターンに1回の制限は、書き方で適用される範囲が変わる（公式の詳しいルール「1ターンに1回の制限」）。
  // 「「明鏡止水」は1ターンに1回だけ使える」のように名前を書いているときは、その名前を使ったファイター全体に掛かり、
  // 別のカードでも同じ名前はもう使えない。一方「この能力は1ターンに1回」は、そのカード1枚だけの制限で、
  // 同名のカードがもう1枚あれば、そのカードは別に使える（カードごとの p.used[c.uid]）。
  const onceNameOf = c => c.d.onceName || (c.d.once ? c.d.name : null);
  const onceUsed = (p, c) => { const n = onceNameOf(c); return !!n && !!p.nameUsed && p.nameUsed[n] === G.turnNo; };
  const markOnce = (p, c) => { const n = onceNameOf(c); if (n) (p.nameUsed || (p.nameUsed = {}))[n] = G.turnNo; };
  const canUse = (p, c) => canPay(p, costOf(p, c), c) && !onceUsed(p, c) && (!c.d.can || c.d.can(p, c));

  // ===== ターン =====
  // 各フェイズの開始時と終了時に、相手（非ターンファイター）へ【対抗】を使うか聞く。
  // 使える【対抗】がないときは聞かない（質問の有無で手札が分かることは許容する）。
  // ターンファイターは自分のターン中なら、手札をタップしていつでも【対抗】を使える。
  const PN = {charge: 'チャージ＆ドロー', main: 'メインフェイズ', attack: 'アタックフェイズ', final: 'ファイナルフェイズ'};
  async function startTurn() {
    const p = me();
    // 前のターンの「1手戻す」は残す（相手ターン中に、自分の最後の手まで戻せるようにする）
    G.phase = 'charge'; G.attacks = 0; G.sel = [];
    for (const c of fieldCards(p)) c.rest = false;
    // 2018/6/2 の改定より前のルール：先攻1ターン目のスタートフェイズはドローしない
    if (G.turnNo !== 1) draw(p, 1);
    log(`── ${G.turnNo}ターン目 ${p.name} ──`);
    fx('phase', `${p.name}のターン`);
    if (G.turnNo !== 1) fx('phase', 'ドロー');
    if (!check()) await counterTiming(`${PN.charge}開始時`);
  }
  async function nextPhase() {
    await counterTiming(`${PN[G.phase]}終了時`);
    if (G.over) return;
    if (G.phase === 'final') return endTurn();
    G.phase = {charge: 'main', main: 'attack', attack: 'final'}[G.phase];
    G.sel = [];
    fx('phase', PN[G.phase]);
    // 『移動』はアタックフェイズの開始時、プレイタイミング（【対抗】）より前（詳細ルール ver.2.01 ③1.1.）
    if (G.phase === 'attack') await moveTiming();
    if (!G.over) await counterTiming(`${PN[G.phase]}開始時`);
  }
  async function endTurn() {
    fx('turnend', 'ターンエンド');
    let broke = false;
    // 「相手のターン終了時、このカードを破壊する」（悪魔医師 ブエル）
    for (const p of G.p) if (G.turn !== p.i) for (const c of [...fieldCards(p)]) {
      if (c.dieAtFoeTurnEnd && areaOf(c) && !G.over) broke = (await destroy(c)) || broke;
    }
    // 「ターン終了時、このカードを破壊する」（髑髏武者・餓狼王）
    for (const p of G.p) for (const c of [...fieldCards(p)]) {
      if ((c.dieAtTurnEnd || c.d.dieAtTurnEnd) && areaOf(c) && !G.over) broke = (await destroy(c)) || broke;
    }
    // ターン終了時に破壊された後も、そのプレイタイミングは続く（詳細ルール ver.2.01 ③5.1.）。
    // 「君のモンスターが破壊された時に使える」【対抗】（鬼道 月白斬り）を、破壊された側も使える
    if (broke && !G.over) await turnEndCounterTiming();
    if (G.over) return;
    for (const p of G.p) for (const c of fieldCards(p)) c.tm = {};
    // マイ・グランファーザークロック：もう一度同じファイターのターン
    if (G.extraTurn === G.turn) { G.extraTurn = null; log(`${me().name} のもう一度のターン`); } else G.turn = 1 - G.turn;
    G.turnNo++;
    await startTurn();
  }
  // ターン終了時の破壊のあとに開く【対抗】のタイミング。ターンファイター→非ターンファイターの順に聞き、
  // 誰かが使ったらまた最初から聞き直す（詳細ルール ver.2.01 ②）
  async function turnEndCounterTiming() {
    for (;;) {
      let used = false;
      for (const q of [me(), foe(me())]) {
        for (let f; !G.over && (f = await askCounter(q, '対抗を使うかを決めよう！（ターン終了時）'));) {
          used = true; await f();
        }
        if (G.over) return;
      }
      if (!used) return;
    }
  }
  // 『移動』：アタックフェイズの開始時、ターンファイターから順に、空いているエリアへ動かせる（1枚1回）。【対抗】はできない
  async function moveTiming() {
    for (const q of [me(), foe(me())]) {
      const moved = new Set();
      for (;;) {
        const free = AREAS.filter(a => !q.field[a]);
        const o = [];
        for (const c of monsters(q)) if (has(c, '移動') && !moved.has(c)) for (const a of free) o.push({label: `${c.d.name} を${AN[a]}へ`, value: [c, a]});
        if (!o.length) break;
        const m = await ask(q, '『移動』しますか？（アタックフェイズ開始時）', [...o, {label: '移動しない', value: null}]);
        if (!m) break;
        const [c, a] = m;
        q.field[areaOf(c)] = null; q.field[a] = c; moved.add(c);
        log(`${q.name}：${c.d.name} を${AN[a]}へ移動`);
      }
    }
  }
  // 値は選ばれたら実行する関数。手札の【対抗】魔法、手札から使う【対抗】【起動】、場のカードの【対抗】【起動】
  const counterOptions = q => {
    const opts = [], seen = new Set();
    for (const c of q.hand) if (c.d.counter && canUse(q, c) && !seen.has(c.id)) { seen.add(c.id); opts.push({label: c.d.name, value: () => useCard(q, c), target: {uid: c.uid}}); }
    for (const c of q.hand) if (c.d.handCounter && c.d.handCounter.can(q, c) && !seen.has(c.id)) { seen.add(c.id); opts.push({label: `${c.d.name}：${c.d.handCounter.label}`, value: () => useAbility(q, c, c.d.handCounter), target: {uid: c.uid}}); }
    for (const c of fieldCards(q)) if (c.d.fieldCounter && !abilityOff(c) && c.d.fieldCounter.can(q, c)) opts.push({label: `${c.d.name}：${c.d.fieldCounter.label}`, value: () => useAbility(q, c, c.d.fieldCounter), target: {uid: c.uid}});
    // 場のモンスターの【対抗】【起動】（ディミオスソードの「破壊してスタンド」など）。カードに「君のターン中」とあるので、その人のターンだけ出す。
    // ここは【対抗】の手順の中なので、相手に【対抗】を返させない（trigger ではなく ability を直接呼ぶ）
    for (const c of fieldCards(q)) if (G.turn === q.i && c.d.counterAct && c.d.acts && !abilityOff(c))
      for (const a of c.d.acts(q, c)) opts.push({label: `${c.d.name}：${a.label}`, value: () => useAbility(q, c, a, {noRespond: true}), target: {uid: c.uid}});
    // 【設置】したカードのソウルから使う魔法・必殺技（忍び巻物の《忍法》、超・絶命陣の《秘剣》など）
    for (const s of q.sets) if (s.d.soulUse) for (const c of s.soul)
      if (c.d.counter && (c.d.type === 'spell' || c.d.type === 'impact') && c.d.attr.includes(s.d.soulUse) && canUse(q, c)) {
        opts.push({label: `${c.d.name}（${s.d.name}のソウル）`, value: () => useCard(q, c, s.soul), target: {uid: c.uid}});
      }
    return opts;
  };
  // 【対抗】【起動】の能力：対象を宣言し、コストを払ってから相手の【対抗】、そのあと効果
  // （詳細ルール ver.2.01 ⑤1.、対象は使用宣言時）。noRespond は【対抗】の手順の中で使う能力用
  const useAbility = (q, c, a, {noRespond = false} = {}) => ability(q, c, async () => {
    const sel = a.declare ? await a.declare(q, c) : undefined;
    if (a.pay) { const paid = await a.pay(q, c); if (paid === false) return; }
    const token = noRespond ? null : await respond(q, `${c.d.name}の${(a.label || '').replace(/（.*/, '')}`, {damage: dealsDamageText(a.text || c.d.text)});
    if (!G.over) await (a.run || a.value)(q, c, sel);
    if (token && foe(q).damageShield === token) foe(q).damageShield = null;
  }, a.text || abilityText(c, /【起動】/));
  // 【対抗】の確認。使える【対抗】があるときだけ聞く。
  // 人には「対抗／パス」で一度聞き、「対抗」なら使うものを選んでもらう。AIの席は画面がないので一覧を1つにまとめる
  async function askCounter(q, title) {
    const opts = counterOptions(q);
    if (!opts.length) return null;
    if (q.i === botSeat) return ask(q, title, [...opts, {label: 'パス', value: null}]);
    for (;;) {
      if (!await ask(q, title, [{label: '対抗', value: true}, {label: 'パス', value: null}])) return null;
      const c = await ask(q, '使う【対抗】を選ぼう！', opts, true);
      if (c) return c;
    }
  }
  // プレイタイミング（詳細ルール ver.2.01 ②）。ターンファイターは自分で操作して使うので、ここでは非ターンファイターに聞く（②6.）。
  // 非ターンファイターが使ったら、その解決の前にターンファイターが【対抗】を1回返せる（②7.、respond が聞く）。使ったらもう一度聞く
  async function counterTiming(when) {
    const q = foe(me());
    for (let f; !G.over && (f = await askCounter(q, `対抗を使うかを決めよう！（${me().name}の${when}）`));) await f();
  }

  // ===== コール・装備・使用 =====
  // from: コールする前にカードがあるところ（手札。コンティニュー！ならドロップ）
  // opts.free: 【コールコスト】を払わずにコールする（大魔法サタデーナイトデビルフィーバー）
  // opts.noRespond: 解決中に続けてコールするので、1回ずつ相手に【対抗】を聞かない
  async function call(p, c, area, buddy, from = p.hand, opts = {}) {
    // 効果でドロップゾーンからコールするときも、バディゾーンに同名のカードがスタンドであればバディコールを選べる（公式Q3010）。
    // バディコールにすると、コールするカードはバディゾーンへ置かれ、バディゾーンのカードが場に出る。
    if (!buddy && !p.buddyCalled && from === p.drop && c.d.name === p.buddy.d.name && !p.buddy.rest) {
      buddy = await ask(p, `${c.d.name}をバディコールするか？`, [
        {label: 'する（ライフ+1）', value: true},
        {label: 'しない', value: false}
      ]);
      if (G.over) return;
    }
    const called = buddy ? p.buddy : c;
    if (called.d.callCan && !called.d.callCan(p, called)) return;
    const g = opts.free ? null : await chooseGauge(p, called.d.cost, called);
    if (!opts.free && !g) return;
    remove(from, c);
    let m = c;
    if (buddy) { m = p.buddy; p.buddy = c; }  // 手札の同名カード（俺のバディ！）をバディゾーンへ置き、バディゾーンのカードをコール
    if (!opts.free) {
      await pay(p, m.d.cost, g);
      if (m.d.onCall) await m.d.onCall(p, m);  // コストの残り（ソウルに入れるなど）
    }
    if (!opts.noRespond) await respond(p, `${m.d.name}の${buddy ? 'バディ' : ''}コール`);
    if (G.over) return;
    const old = p.field[area];
    if (old) {
      // 「〜の上に重ねる」コール：下のカードはソウルに入れる（ドラムブレイカー）
      // opts.stack は、重ねる先を選んだ効果（ジャックナイフ・ドラゴンの【起動】）で、重ねるカード側に stackOn がなくても重ねる
      if (m.d.stackOn || opts.stack) {
        p.field[area] = null;
        m.soul.push(old, ...old.soul.splice(0));
        log(`${old.d.name} を ${m.d.name} のソウルに入れた`);
      } else {
        toDrop(old); log(`${old.d.name} をドロップへ（同じ${AN[area]}にコールしたため）`); await flushLinks();
      }
    }
    p.field[area] = m;
    // 「「竜騎士 トモエ」は1ターンに1枚だけコールできる」のようにカード名を書いている制限は、
    // 同名の別のカードでも同じターンにはコールできない（公式Q461）
    if (m.d.onceCall) (p.nameUsed || (p.nameUsed = {}))[`call:${m.d.name}`] = G.turnNo;
    log(`${p.name}：${m.d.name} を${AN[area]}に${buddy ? 'バディ' : ''}コール`);
    fx('call', buddy ? 'バディコール' : 'コール', {card: cardView(m), by: p.name});
    while (monsters(p).reduce((s, x) => s + sizeOf(x), 0) > 3) {
      const x = await pick(p, 'サイズ合計が3を超えた。ドロップに置くモンスターを選ぶ', monsters(p).filter(x => x !== m));
      toDrop(x); log(`${x.d.name} をドロップへ（サイズ超過）`);
      await flushLinks();
    }
    if (buddy) { p.buddyCalled = true; log('バディギフト'); heal(p, 1); }
    if (m.d.onEnter && areaOf(m) && !G.over) {
      const onEnter = typeof m.d.onEnter === 'function' ? (() => m.d.onEnter(p, m)) : m.d.onEnter;
      await trigger(p, m, onEnter, abilityText(m, /登場した時/));
    }
    // 自分の場にモンスターが登場した時に誘発する設置カード（ひとときの夢）
    if (areaOf(m) && !G.over) for (const s of [...p.sets]) if (s.d.onOwnEnter) await setAbility(p, s, 'onOwnEnter', /登場した時/, m);
    // 「このカードがドロップゾーンからコールされた時」（魔神童 飛雲丸）
    if (from === p.drop && m.d.onCallFromDrop && areaOf(m) && !G.over) {
      await trigger(p, m, () => m.d.onCallFromDrop(p, m), abilityText(m, /ドロップゾーンからコールされた時/));
    }
    // 相手の場にモンスターが登場した時に誘発する設置カード
    if (areaOf(m) && !G.over) for (const s of [...foe(p).sets]) if (s.d.onFoeEnter) await trigger(foe(p), s, () => s.d.onFoeEnter(foe(p), s, m), abilityText(s, /登場した時/));
  }
  async function equip(p, c) {
    if (c.d.callCan && !c.d.callCan(p, c)) return;
    if (c.d.canEquip && !c.d.canEquip(p, c)) return;
    const g = await chooseGauge(p, c.d.cost, c);
    if (!g) return;
    // 装備コストのうち、場のカードを選んで動かすもの（ゴルドリッター）。ゲージを払う前に済ませる
    if (c.d.equipCost) {
      const x = await c.d.equipCost.declare(p, c);
      if (!x) return;
      if (!(await c.d.equipCost.pay(p, c, x))) return;
    }
    remove(p.hand, c);
    await pay(p, c.d.cost, g);
    // 装備の追加コスト（王剣エクスカリバーの「聖杯」を捨てるなど）。払えなければ装備しない
    if (c.d.equipPay && await c.d.equipPay(p, c) === false) { p.drop.push(c); log(`${c.d.name} は装備できなかった`); return; }
    await respond(p, `${c.d.name}の装備`);
    if (G.over) { p.drop.push(c); return; }
    const old = p.field.item;
    if (old) {
      // 『装備変更』：1ターンに1回、場のアイテムをドロップではなく手札に戻せる
      if (c.d.equipChange && p.used.equipChange !== G.turnNo
        && await ask(p, `『装備変更』：${old.d.name} を手札に戻す？`, [{label: '手札に戻す', value: true}, {label: 'ドロップに置く', value: false}], false, c)) {
        p.used.equipChange = G.turnNo;
        toZone(old, p.hand); log(`${old.d.name} を手札に戻した（装備変更）`);
      } else { toDrop(old); log(`${old.d.name} をドロップへ（装備を替えたため）`); }
    }
    p.field.item = c;
    log(`${p.name}：${c.d.name} を装備`);
    fx('equip', '装備', {card: cardView(c), by: p.name});
  }
  // 能力が発動したら、魔法と同じく場の真ん中に「能力発動」とそのカード、その能力の文章（text）を出してから解決する
  async function ability(p, c, fn, text) {
    if (abilityOff(c)) { log(`${c.d.name} の能力は無効化されている`); return; }
    const e = {c, p, ability: true, text};
    G.casting.push(e); onChange();
    await sleep(castDelay * 0.7);
    try { await fn(); } finally {
      onChange();
      await sleep(castDelay / 3);
      remove(G.casting, e);
    }
  }
  // 自動能力（「〜した時」）と【起動】の解決：対象を宣言し、相手に【対抗】のタイミングがあり、そのあと効果を解決する。
  // fn は関数（従来）か {declare, run}。declare は【対抗】より前に一度だけ呼ばれる
  // 【対抗】で発生源が場を離れても解決する（離れたら解決しないという決まりは詳細ルール ver.2.01 にない）
  const trigger = (p, c, effect, text, what = 'の能力') => ability(p, c, async () => {
    const e = typeof effect === 'function' ? {run: effect} : effect;
    const sel = e.declare ? await e.declare(p, c) : undefined;
    const token = await respond(p, `${c.d.name}${what}`, {damage: dealsDamageText(text)});
    if (!G.over) await e.run(p, c, sel);
    if (token && foe(p).damageShield === token) foe(p).damageShield = null;
  }, text);
  // 【設置】したカードの能力。効果でそのカード自身を動かすので、まだ置かれているときだけ解決する
  const setAbility = (p, s, key, re, ...args) => {
    const h = s.d[key];
    const effect = typeof h === 'function'
      ? {run: async () => { if (p.sets.includes(s)) await h(p, s, ...args); }}
      : {
        declare: () => h.declare(p, s, ...args),
        run: async (pp, ss, sel) => { if (p.sets.includes(s)) await h.run(pp, ss, sel, ...args); },
      };
    return trigger(p, s, effect, abilityText(s, re));
  };
  // バトル中に起きた「ダメージを与えた時」「破壊された時」などの能力は、バトルの後（③3.4.）にまとめて解決する
  async function later(p, fn) { if (G.battle) G.battle.after.push({p, fn}); else await fn(); }
  async function useCard(p, c, from = p.hand) {
    const cost = costOf(p, c), g = await chooseGauge(p, cost, c);
    if (!g) return false;
    remove(from, c);
    await pay(p, cost, g);
    log(`${p.name}：${c.d.name}`);
    // 解決が終わるまで場の真ん中に出しておく（必殺技は横向き）。【対抗】で重なることがあるので積んでおく
    G.casting.push({c, p}); onChange();
    await sleep(castDelay);
    // 偽りの邪竜 デモニカは、この宣言への【対抗】として魔法を無効化できる（G.resp を見る）
    const prev = G.resp;
    const r = {spell: c.d.type === 'spell', impact: c.d.type === 'impact', by: p, nullified: false, prev};
    G.resp = r;
    // 対象やモードは使用宣言時（相手の【対抗】より前）に選ぶ（詳細ルール 1.4、Q1415）
    const sel = c.d.declare ? await c.d.declare(p, c) : undefined;
    const token = await respond(p, `${c.d.name}のキャスト`, {damage: dealsDamageText(c.d.text)});
    G.resp = prev;
    // 戦乙女 全知のアルヴィドル：君の使うカード名に「大魔法」を含むカードは無効化されない
    if (r.nullified && c.d.name.includes('大魔法') && fieldCards(p).some(x => x.d.noNullifyBigMagic)) {
      r.nullified = false; log(`${c.d.name} は無効化されない`);
    }
    if (r.nullified) log(`${c.d.name} は無効化された`);
    else {
      if (!G.over && c.d.play) await c.d.play(p, c, sel);
      // 1ターンに1回の制限は、能力やカードの解決時に決まる。無効化されたカードは使っていない扱いなので数えない
      markOnce(p, c);
    }
    if (token && foe(p).damageShield === token) foe(p).damageShield = null;
    onChange();
    await sleep(castDelay / 2);
    remove(G.casting, G.casting.find(x => x.c === c && !x.ability));
    if (!r.nullified && c.d.set) {
      p.sets.push(c); log(`${c.d.name} を【設置】`);
      for (const s of [...p.sets]) if (s !== c && s.d.onOtherSet && p.sets.includes(s)) await setAbility(p, s, 'onOtherSet', /【設置】された時/, c);
    } else if (!r.nullified && c.movedToSoul) {
      log(`${c.d.name} をソウルに入れた`);
    } else p.drop.push(c);
    return true;
  }

  function handOptions(p, c) {
    const d = c.d, o = [];
    if (G.phase === 'main') {
      const dkOK = !(p.field.item && p.field.item.d.restrictDK) || d.attr.includes('竜騎士');
      if (d.type === 'monster' && !d.evolveFrom && dkOK && (!d.onceCall || p.nameUsed?.[`call:${d.name}`] !== G.turnNo) && canPay(p, d.cost, c) && (!d.callCan || d.callCan(p, c)) && (!d.stackOn || canStack(p, c))) o.push({label: 'コール', value: () => chooseArea(p, c, false)});
      if (d.type === 'monster' && dkOK && !p.buddyCalled && (d.name === p.buddy.d.name || d.myBuddy) && canPay(p, p.buddy.d.cost, c))
        o.push({label: `バディコール（${p.buddy.d.name}・ライフ+1）`, value: () => chooseArea(p, c, true)});
      if (d.type === 'item' && canPay(p, d.cost, c) && (!d.callCan || d.callCan(p, c))) o.push({label: '装備', value: () => equip(p, c)});
      if ((d.type === 'spell' || (d.type === 'impact' && d.set)) && !d.onlyFromSoul && canUse(p, c)) o.push({label: 'キャスト', value: () => useCard(p, c)});
      if (d.handAct && d.handAct.can(p, c)) o.push({label: d.handAct.label, value: () => useAbility(p, c, d.handAct)});
    } else if (G.phase === 'attack' || G.phase === 'final') {
      if ((d.counter || (d.type === 'impact' && G.phase === 'final')) && !d.onlyFromSoul && canUse(p, c)) o.push({label: 'キャスト', value: () => useCard(p, c)});
    }
    return o;
  }

  // 【設置】したカードのソウルから使える魔法（忍び巻物の《忍法》など）。必殺技は【対抗】のタイミングで counterOptions が出す
  const soulUseOptions = (p, c) => !c.d.soulUse ? [] : c.soul
    .filter(x => x.d.type === 'spell' && !x.d.counter && x.d.attr.includes(c.d.soulUse) && canUse(p, x))
    .map(x => ({label: `ソウルの《${x.d.name}》を使う`, soul: true, value: () => useCard(p, x, c.soul)}));

  // ===== 攻撃 =====
  const canAttack = () => !(G.turnNo === 1 && G.attacks >= 1);
  function chooseTarget(p) {
    const o = foe(p), t = monsters(o).map(c => ({label: label(c), value: c}));
    if (!o.field.center) t.push({label: `${o.name}のフラッグ（ファイターを攻撃）`, value: 'fighter'});
    return ask(p, '攻撃する相手を選ぶ', t);
  }
  async function attack(atk, target) {
    const p = me(), o = foe(p);
    for (const c of atk) c.rest = true;
    G.attacks++; G.sel = [];
    // used: このバトルの【対抗】のタイミング（③2.5.）で【対抗】を使ったファイター（各1回まで）。window: そのタイミングの最中か
    // after: バトルの後（③3.4.）に解決する能力
    G.battle = {atk, target, att: p, def: o, nullified: false, used: new Set(), window: true, after: []};
    log(`${p.name}：${atk.map(c => c.d.name).join(' + ')} で ${target === 'fighter' ? o.name + '（ファイター）' : target.d.name} を攻撃`);
    // 「攻撃した時」の能力は、このバトルの【対抗】のタイミングで解決する（③2.5.）
    for (const c of atk) if (c.d.onAttack && areaOf(c) && !G.over) {
      const onAttack = typeof c.d.onAttack === 'function' ? {run: () => c.d.onAttack(p, c, atk, target)} : {declare: () => c.d.onAttack.declare(p, c, atk, target), run: (pp, cc, sel) => c.d.onAttack.run(pp, cc, sel, atk, target)};
      await trigger(p, c, onAttack, abilityText(c, /攻撃した時/));
    }
    // 設置カードの「君の場の《英雄》が連携攻撃した時」（幻想の書 マビノギオン）
    if (atk.length >= 2 && atk.some(isHero) && !G.over) {
      for (const s of [...p.sets]) if (s.d.onHeroCoAttack && p.used[s.uid] !== G.turnNo) {
        p.used[s.uid] = G.turnNo;
        await setAbility(p, s, 'onHeroCoAttack', /連携攻撃した時/, atk);
      }
    }
    await counterWindow();
    G.battle.window = false;
    const live = atk.filter(areaOf);
    // 【対抗】で攻撃の対象が変わることがある（走り屋 エリゴス）。変わった後も同じバトルの対象を使う
    const tgt = G.battle ? G.battle.target : target;
    const tgtArea = tgt === 'fighter' ? null : areaOf(tgt);
    // 相手にダメージを与えた時の能力（鉄拳 ドラゴナックル、ガラスの魔術師など）は、バトルの後に解決する
    const hit = async (n, cs) => {
      // ０に減らされたダメージは「与えた」ことにならないので、その時は「ダメージを与えた時」の能力を発動しない
      const dealt = await damage(o, n, !!(G.battle && G.battle.unreduce), true);
      if (!dealt) return;
      for (const c of cs) if (c.d.onHit && areaOf(c)) await later(p, () => trigger(p, c, () => c.d.onHit(p, c), abilityText(c, /ダメージを与えた時/)));
      // 無明送り（闇狐）：自分の《髑髏武者》がダメージを与えた時、そのカードをドロップに置いて１枚引いてよい
      if (monsters(p).some(x => x.d.umyo)) await later(p, async () => {
        const umyo = monsters(p).find(x => x.d.umyo);
        if (!umyo || !areaOf(umyo)) return;
        for (const c of cs) if (isSkull(c) && areaOf(c)) {
          if (await ask(p, `無明送り：${c.d.name} をドロップに置いて１枚引く？`, [{label: '置く', value: true}, {label: '置かない', value: false}], false, umyo)) {
            toDrop(c); draw(p, 1);
          }
        }
      });
    };
    if (G.battle.nullified) log('攻撃は無効化された');
    else if (live.length && tgt === 'fighter') await hit(live.reduce((s, c) => s + val(c, 'crit'), 0), live);
    else if (live.length && areaOf(tgt)) {
      const sp = live.reduce((s, c) => s + val(c, 'pow'), 0), df = val(tgt, 'def');
      if (sp >= df) {
        log(`ヒット（攻撃力 ${num(sp)} ≧ 防御力 ${df}）`);
        const pen = live.filter(c => has(c, '貫通'));  // 破壊で場を離れると能力を参照できないので先に見ておく
        const broke = await destroy(tgt, {by: live});
        // 「このカードの攻撃で相手のモンスターを破壊した時」の能力（騎竜 ハイペリオン）
        if (broke) for (const c of live) if (areaOf(c) && c.d.onDestroyHit) await later(p, () => trigger(p, c, () => c.d.onDestroyHit(p, c), abilityText(c, /破壊した時/)));
        if (tgtArea === 'center' && broke) for (const c of pen) if (areaOf(c)) { log(`${c.d.name} の貫通`); await hit(val(c, 'crit'), [c]); }
      } else log(`攻撃力が足りない（${sp} ＜ ${df}）`);
      if (areaOf(tgt) && has(tgt, '反撃')) {
        const cand = live.filter(c => c.d.type === 'monster' && areaOf(c) && val(c, 'def') <= val(tgt, 'pow'));
        if (cand.length) { log(`${tgt.d.name} の反撃`); await destroy(cand.length > 1 ? await pick(o, '反撃で破壊するモンスターを選ぶ', cand) : cand[0]); }
      }
    }
    // ③3.3. ここで「バトル中」が終わる（「このバトル中」の強化も終わる）
    for (const c of [...atk, tgt]) if (c !== 'fighter') c.bm = {};
    const b = G.battle;
    // 攻撃が無効化されたなどで盾を使わなかったら、次のダメージに残さない
    if (b.shieldToken && o.damageShield === b.shieldToken) o.damageShield = null;
    const after = b.after;
    G.battle = null;
    if (check()) return;
    // ③3.4. プレイタイミング：バトル中に起きた能力を、ターンファイターの分から解決し、相手も【対抗】を使える
    for (const t of [...after.filter(t => t.p === p), ...after.filter(t => t.p !== p)]) { if (G.over) return; await t.fn(); }
    // 「ダメージを受けた時」に使える【対抗】も、この「バトルの後」と同じタイミングなので、まとめて1回だけ聞く
    const prevTiming = timing;
    if (b.defDamaged) timing = {kind: 'damage', phase: 'after', p: o, n: null, fromAttack: true};
    try { if (!G.over) await counterTiming('バトルの後'); } finally { timing = prevTiming; }
    // バトル終了時に手札に戻る／デッキの下に置く（カードに書かれた能力なので、ほかの自動能力と同じく「能力発動」を出して【対抗】のタイミングを取る）
    for (const c of atk.filter(areaOf)) {
      if (c.d.bounce) await trigger(p, c, async () => { toZone(c, p.hand); log(`${c.d.name} を手札に戻した`); }, abilityText(c, /バトル終了時/));
      else if (c.d.battleEnd) await trigger(p, c, async () => { toZone(c, p.deck); chargeTop(p, 1); log(`${c.d.name} をデッキの下に置いた`); }, abilityText(c, /バトル終了時/));
    }
    // ③4.1. 『２回攻撃』『３回攻撃』：攻撃した後、1ターンに1回（2回）スタンドする
    let stood = false;
    for (const c of atk.filter(areaOf)) {
      const n = has(c, '3回攻撃') ? 2 : has(c, '2回攻撃') ? 1 : 0;
      if (c.rest && (c.tm.stood || 0) < n) { c.tm.stood = (c.tm.stood || 0) + 1; c.rest = false; stood = true; log(`${c.d.name} はスタンドした`); }
    }
    // ③4.3. プレイタイミング（スタンドしたカードがなければ、すぐ前のタイミングと同じなので省く）
    if (stood && !G.over) await counterTiming('スタンドの後');
  }
  // バトルの中身を1行で：攻撃しているカード（攻撃力・打撃力）→ 攻撃先
  function battleText() {
    const b = G.battle, live = b.atk.filter(areaOf), t = b.target;
    const pow = live.reduce((s, c) => s + val(c, 'pow'), 0), crit = live.reduce((s, c) => s + val(c, 'crit'), 0);
    const to = t === 'fighter' ? `${b.def.name}（ファイター）にダメージ${crit}` : areaOf(t) ? `${b.def.name}の${t.d.name}（防御力${num(val(t, 'def'))}）` : '（攻撃先なし）';
    return `${b.att.name}の${live.map(c => c.d.name).join('＋')}（攻撃力${num(pow)} 打撃力${crit}）→ ${to}`;
  }
  // バトル中の【対抗】のタイミング（詳細ルール ver.2.01 ③2.5.）。プレイタイミングなので、ターンファイター（攻撃側）から使うかを決め、
  // 使ったら相手がそれに返せる（respond）。攻撃側が使わなければ防御側、防御側が使ったら攻撃側が返せる。
  // 各ファイター1回まで。だれかが使ったら攻撃側から聞き直し、両方が続けて使わなかったら終わる
  async function counterWindow() {
    const b = G.battle;
    for (let again = true; again;) {
      again = false;
      for (const q of [b.att, b.def]) {
        if (b.used.has(q.i) || b.nullified || G.over) continue;
        // 攻撃によるダメージは、このバトル中の【対抗】のタイミングで受ける。
        // 黒竜の盾・飛竜の盾も、ダメージの直前ではなく、この攻撃への【対抗】として出す
        const prev = timing;
        if (q === b.def) {
          const live = b.atk.filter(areaOf);
          const n = b.target === 'fighter' ? live.reduce((s, c) => s + val(c, 'crit'), 0) : 0;
          if (n > 0) {
            const token = ++shieldSeq;
            b.shieldToken = token;
            timing = {kind: 'damage', phase: 'before', p: q, n, fromAttack: true, token};
          }
        }
        let f;
        try { f = await askCounter(q, `対抗を使うかを決めよう！（バトル中：${battleText()}）`); }
        finally { timing = prev; }
        if (f) { b.used.add(q.i); await f(); again = true; break; }
      }
    }
  }
  // 使用・コール・装備・能力を宣言したら（コストを払ったあと）、解決する前に相手が【対抗】を1回だけ使える
  // （詳細ルール ver.2.01 ①2. ②3./7. ⑤1.2./2.2.）。その【対抗】にさらに【対抗】は返せない（②Q２・Q３）。
  // バトルの【対抗】のタイミングの最中は、各ファイター1回まで（③2.5.）
  let answering = false;
  async function respond(p, what, {damage = false, fromAttack = false, n = null} = {}) {
    if (answering || G.over) return null;
    const q = foe(p), b = G.battle && G.battle.window ? G.battle : null;
    if (b && b.used.has(q.i)) return null;
    answering = true;
    const prev = timing;
    let token = null;
    try {
      if (damage) {
        token = ++shieldSeq;
        timing = {kind: 'damage', phase: 'before', p: q, n, fromAttack, token};
      }
      const f = await askCounter(q, `対抗を使うかを決めよう！（${p.name}の${what}${b ? `。バトル中：${battleText()}` : ''}）`);
      if (f) { if (b) b.used.add(q.i); await f(); }
    } finally { timing = prev; answering = false; }
    return token;
  }

  // ===== プレイヤーの操作 =====
  async function run(fn) {
    if (busy || G.over) return;
    busy = true;
    try { await fn(); check(); } finally { busy = false; onChange(); }
  }
  async function tapCard(p, c) {
    const a = me();
    if (p === a && a.hand.includes(c)) {
      if (G.phase === 'charge') {
        if (!await ask(p, 'チャージするかを決めよう！', [{label: 'チャージ', value: true}], true, c)) return;
        remove(p.hand, c); p.gauge.push(c); draw(p, 1);
        log(`${p.name}：チャージ＆ドロー`); fx('phase', PN.charge); await nextPhase(); return;
      }
      const o = handOptions(p, c);
      if (o.length) { const f = await ask(p, c.d.name, o, true, c); if (f) await f(); }
      return;
    }
    if (G.phase === 'main' && p === a && c.owner === p.i) {
        // 場のカードの【起動】。無ければ【対抗】【起動】（ドラゴナックルの攻撃力＋2000など）を、カードを押して使える
        const o = c.d.acts && !abilityOff(c) ? c.d.acts(p, c) : [], so = soulUseOptions(p, c);
        if (so.length) o.push(...so);
        // 忍び巻物などの「ソウルを見て使える」カードは、押したときにソウルの中身も帯に出す。
        // ソウルの《忍法》が【対抗】だけなら、メインでは使えないので、そのことも書いておく
        const soul = c.soul.length ? `（ソウル：${c.soul.map(x => x.d.name).join('、')}）` : '';
        const late = !so.length && c.d.soulUse && c.soul.some(x => x.d.counter && x.d.type === 'spell' && x.d.attr.includes(c.d.soulUse));
        if (o.length) {
          const f = await ask(p, `${c.d.name}${soul}${late ? `（${c.d.soulUse}は【対抗】のときに使える）` : ''}`, o, true, c);
          if (f) {
            const opt = o.find(x => x.value === f);
            if (opt && opt.soul) await f();
            else if (opt) await useAbility(p, c, opt);
            else await useAbility(p, c, {run: f});
          }
          return;
        }
        if (c.d.fieldCounter && !abilityOff(c) && c.d.fieldCounter.can(p, c)) {
            const f = await ask(p, c.d.name, [{label: c.d.fieldCounter.label, value: true}], true, c);
            if (f) await useAbility(p, c, c.d.fieldCounter);
            return;
        }
        // 使える能力がないときも、ソウルの中身だけは押して確かめられるようにする
        if (c.soul.length) {
          await ask(p, `${c.d.name}${soul}${late ? `（${c.d.soulUse}は【対抗】のときに使える）` : ''}`, [], true, c);
          return;
        }
    } else if (G.phase === 'attack' && p === a && c.owner === p.i && areaOf(c) === 'set') {
      // 設置カードは攻撃に選べないが、ソウルの中身はアタックフェイズ中でも押して確かめられる
      if (c.soul.length) {
        const soul = `（ソウル：${c.soul.map(x => x.d.name).join('、')}）`;
        const late = c.d.soulUse && c.soul.some(x => x.d.counter && x.d.type === 'spell' && x.d.attr.includes(c.d.soulUse));
        await ask(p, `${c.d.name}${soul}${late ? `（${c.d.soulUse}は【対抗】のときに使える）` : ''}`, [], true, c);
      }
    } else if (G.phase === 'attack' && p === a && c.owner === p.i && areaOf(c) && areaOf(c) !== 'set') {
      // アタックフェイズ中にも使える【起動】（ディミオスソードの「破壊してスタンド」など）
      // レストしていないカード（ガイラムランスの「破壊して打撃力＋１」など）は、攻撃に使うか能力を使うかを聞く
      const canSelect = !c.rest && canAttack() && !(c.d.type === 'item' && a.field.center && !c.d.attackWithCenter);
      if (c.d.actInAttack && c.d.acts && !abilityOff(c) && !G.sel.includes(c) && (c.rest || !G.sel.length)) {
        const o = c.d.acts(p, c);
        if (o.length) {
          const opts = canSelect ? [{label: '攻撃に選ぶ', value: 'attack'}, ...o] : o;
          const f = await ask(p, c.d.name, opts, true, c);
          if (f === 'attack') {
            if (G.turnNo === 1) G.sel = [c]; else G.sel.push(c);
            return;
          }
          if (f) {
            const opt = o.find(x => x.value === f);
            if (opt) await useAbility(p, c, opt);
            else await useAbility(p, c, {run: f});
          }
          return;
        }
      }
      if (!canSelect) return;
      if (G.sel.includes(c)) remove(G.sel, c);
      else if (G.turnNo === 1) G.sel = [c];  // 先攻1ターン目は連携攻撃できない
      else G.sel.push(c);
    } else if (G.phase === 'attack' && p === a && c.owner !== p.i && G.sel.length && c.d.type === 'monster' && areaOf(c)) {
      if (G.sel.some(x => x.d.noSide) && (areaOf(c) === 'left' || areaOf(c) === 'right')) return;
      await attack([...G.sel], c);
    }
  }

  const findCard = uid => G.p.flatMap(p => [...p.hand, ...fieldCards(p)]).find(c => c.uid === uid);

  // 画面からの操作。pi はプレイヤー番号（0/1）
  // 再生がずれたときに気づくための、その時点の盤面のあらまし
  const fingerprint = () => `${G.turnNo}.${G.turn}.${G.phase}.${G.p.map(p => [p.life, p.hand.length, p.deck.length, p.gauge.length, p.drop.length].join(',')).join('/')}.${pending.map(x => x ? x.id : '-').join(',')}`;
  // その操作が効いたか（効かない操作は再生で打たない）。答えは同じ質問が出ているとき、ほかは手が空いていて自分の番のときだけ効く
  const effective = (pi, a) => {
    if (a.t === 'answer') { const pr = pending[pi]; return !!(pr && pr.id === a.id && pr.labels[a.i] !== undefined); }
    if (a.t === 'undo') return canUndo(pi);
    if (a.t === 'next' || a.t === 'fighter' || a.t === 'card') return !busy && G.over === null && G.p[pi] === me();
    return true;
  };

  function act(pi, a) {
    const p = G.p[pi];
    if (moves && a && a.t !== 'new') moves.push({pi, a: {...a}, ok: effective(pi, a), at: Date.now(), k: fingerprint()});
    if (a.t === 'undo') { undo(pi); return; }
    const idle = !busy && !pending[0] && !pending[1] && G.phase !== 'deck' && a.t !== 'new' && a.t !== 'chat';
    if (idle) {
      lastIdle = {snap: snapshot(), acts: []};
      // 人が操作を始めた時点の盤面を残す。同じ盤面の複製を使い回す（loadState は複製して読み込む）
      if (pi !== botSeat && G.turn === pi) {
        undoStack.push({pi, snap: lastIdle.snap});
        if (undoStack.length > 40) undoStack.shift();  // 1ターンぶんも戻せれば十分（古いものから捨てる）
      }
    }
    if (lastIdle.snap && a.t !== 'new' && a.t !== 'chat')
      lastIdle.acts.push({pi, a: {...a}});
    if (a.t === 'answer') {
      const pr = pending[pi];
      if (pr && pr.id === a.id && pr.labels[a.i] !== undefined) { pending[pi] = null; pr.resolve(a.i); }
      return;
    }
    if (a.t === 'new') { newGame(); return; }
    // 決着のあとのあいさつ（3DS版と同じく、決まった言葉から選ぶ）
    if (a.t === 'chat' && G.over && GREETINGS[a.i]) { log(`${p.name}「${GREETINGS[a.i]}」`); fx('chat', GREETINGS[a.i], {by: p.name}); onChange(); return; }
    if (p !== me()) return;
    if (a.t === 'next') run(nextPhase);
    if (a.t === 'fighter' && G.phase === 'attack' && G.sel.length && !foe(p).field.center) run(() => attack([...G.sel], 'fighter'));
    if (a.t === 'card') { const c = findCard(a.uid); if (c) run(() => tapCard(p, c)); }
  }

  // ===== 画面に送る情報（相手の手札・山札の中身は送らない） =====
  // showSoul: 本人にだけ、ソウルの中身（「君はこのカードのソウルを見て」）を見せる
  function cardView(c, showSoul) {
    const d = c.d, soulViews = showSoul ? c.soul.map(x => cardView(x)) : null;
    return {uid: c.uid, id: d.id, name: d.name, type: d.type, counter: !!d.counter, size: d.size, attr: d.attr, text: d.text, cost: d.cost,
      pow: d.type === 'monster' || d.type === 'item' ? num(val(c, 'pow')) : null, crit: d.type === 'monster' || d.type === 'item' ? val(c, 'crit') : null,
      def: d.type === 'monster' ? val(c, 'def') : null, rest: c.rest, soul: c.soul.length, soulCards: soulViews && soulViews.map(x => x.name), soulViews, kw: kws(c),
      // 武器がセンターにモンスターがいても攻撃できるか（疾風剣 巻嵐など）。この能力を各所で読む
      attackWithCenter: !!d.attackWithCenter,
      img: OFFICIAL_IMG(d.id), local: d.local ? `/cardImages/${d.local}.png` : null};
  }
  // 大会デッキのフラッグは、同じワールドのスタートデッキの画像を使う（ないワールドは文字で出す）
  const flagView = p => ({uid: null, id: p.flagSet ? `${p.flagSet}/0017` : null, name: p.flag, type: 'flag', counter: false, attr: [], kw: [], cost: {},
    text: [`■君は＜${p.flag}＞と＜ジェネリック＞のカードを使える。`], pow: null, crit: null, def: null, rest: false, soul: 0,
    img: p.flagSet ? OFFICIAL_IMG(`${p.flagSet}/0017`) : '', local: p.local ? `/cardImages/${p.local}.png` : null});
  // 攻撃中は、攻撃側の攻撃力・打撃力と、受ける側の防御力を向かい合わせて見せる
  function battleView() {
    const b = G.battle;
    if (!b) return null;
    const atk = b.atk.filter(areaOf), t = b.target === 'fighter' ? null : b.target;
    return {by: b.att.i, atk: atk.map(cardView), pow: num(atk.reduce((s, c) => s + val(c, 'pow'), 0)), crit: atk.reduce((s, c) => s + val(c, 'crit'), 0),
      target: t && areaOf(t) ? cardView(t) : null, fighter: b.target === 'fighter' ? b.def.name : null, def: t && areaOf(t) ? val(t, 'def') : null,
      nullified: b.nullified};
  }
  function view(pi) {
    const sideView = p => ({
      i: p.i, name: p.name, deckName: p.deckName, flag: p.flag, flagCard: flagView(p), life: p.life, deck: p.deck.length, gauge: p.gauge.length, handCount: p.hand.length,
      hand: p.i === pi ? p.hand.map(cardView) : null,
      drop: p.drop.map(cardView), buddy: cardView(p.buddy), buddyCalled: p.buddyCalled,
      // 場のカードのソウルは表向きなので、どちらのプレイヤーからも中身を見られる。
      // 設置カードのソウルは裏向きなので、持ち主にだけ見せる（忍び巻物など）
      field: Object.fromEntries(Object.entries(p.field).map(([a, c]) => [a, c && cardView(c, true)])),
      sets: p.sets.map(c => cardView(c, p.i === pi)),
    });
    const pr = pending[pi];
    // ファイターの名前は、プレイヤーには「自分」「相手」、観戦者には「P1」「P2」と見せる
    const nameOf = i => pi === 0 || pi === 1 ? (i === pi ? '自分' : '相手') : `P${i + 1}`;
    const v = {
      me: pi, turn: G.turn, turnNo: G.turnNo, phase: G.phase, over: G.over && G.over.i, sel: G.sel.map(c => c.uid),
      canAttack: canAttack(), canUndo: canUndo(pi), undoSeq, log: G.log.slice(0, 80), players: G.p.map(sideView),
      gaugePick: G.gaugePick && G.gaugePick.owner === pi ? G.gaugePick.cards.map(x => G.p[pi].gauge.indexOf(x)) : [],
      casting: G.casting.map(x => ({card: cardView(x.c), by: x.p.name, ability: !!x.ability, text: x.text || null})),
      battle: battleView(), fx: G.fx, greetings: GREETINGS,
      prompt: pr && {id: pr.id, title: pr.title, labels: pr.labels, targets: pr.targets, card: pr.card, gaugeCost: pr.gaugeCost || null},
      waiting: !pr && pending[1 - pi] ? '相手が操作をしているよ。' : null,
    };
    return JSON.parse(JSON.stringify(v).replace(/⟪P([01])⟫/g, (_, i) => nameOf(+i)));
  }

  // 両者のデッキに入っているカードの種類と効果（bot.js が対戦相手の AI に渡す。枚数と並びは渡さない）
  const deckInfo = () => G.p.map(p => ({name: p.deckName, flag: p.flag, buddy: p.buddy.d.name, cards: [...new Set([...p.ids, p.buddy.id])].map(id => D[id])}));

  // ===== 思考用：状態の複製と読み込み（tools/search.js が「この手を打ったら盤面がどうなるか」を見るのに使う） =====
  // カード定義 d はこのエンジンの D に付け替える（効果の関数がエンジンごとの G を握っているので、共有すると元の試合を書き換えてしまう）。
  // それ以外（盤面・手札・山札・ゲージ・バトル）は全て複製する
  function cloneState(x, seen = new Map()) {
    if (x === null || typeof x !== 'object') return x;
    if (seen.has(x)) return seen.get(x);
    if (x instanceof Set) {
      const s = new Set(); seen.set(x, s);
      for (const y of x) s.add(cloneState(y, seen));
      return s;
    }
    if (Array.isArray(x)) {
      const a = []; seen.set(x, a);
      for (const y of x) a.push(cloneState(y, seen));
      return a;
    }
    const o = {}; seen.set(x, o);
    for (const k of Object.keys(x)) {
      if (k === 'd') { o.d = (x.d && D[x.d.id]) || x.d; continue; }
      o[k] = cloneState(x[k], seen);
    }
    return o;
  }
  function snapshot() { return {G: cloneState(G), uid, promptSeq, fxSeq}; }
  // keepSeq: 「1手戻す」で戻すときに使う。演出（fxSeq）・質問（promptSeq）・カード（uid）の番号は戻さず、
  // 進めたままにする。番号を戻すと、画面が「もう見た」と判断して演出を飛ばしたり、前の質問と同じ番号の
  // せいで自動パスや答えの照合が食い違う（戻したあとに演出が出ない・対抗の確認が止まる）ため。
  function loadState(s, {keepSeq = false} = {}) {
    G = cloneState(s.G);
    if (keepSeq) {
      uid = Math.max(uid, s.uid || 0);
      promptSeq = Math.max(promptSeq, s.promptSeq || 0);
      fxSeq = Math.max(fxSeq, s.fxSeq || 0);
    } else {
      uid = s.uid; promptSeq = s.promptSeq || 0; fxSeq = s.fxSeq || 0;
    }
    busy = false; answering = false;
    pending[0] = pending[1] = null;
    timing = null;
    lastIdle = {snap: null, acts: []};
  }
  const resetIdle = () => { lastIdle = {snap: snapshot(), acts: []}; };

  // 「1手戻す」：自分が最後に操作を始めた時点の盤面に戻る（そのあいだの相手の応答も取り消す）。
  // 相手ターン中でも、盤面が止まっていて自分の前の手が残っていれば戻せる。
  // 自分で両方打つとき（botSeat === -1）は、ターンでない側も対抗のタイミングを間違えるので、
  // 直前に進めた側がどちらでも戻せる（戻すと、その手を打つ前まで戻る）。
  function canUndo(pi) {
    const top = undoStack[undoStack.length - 1];
    if (!top || G.over !== null || busy || pending[0] || pending[1]) return false;
    if (botSeat === -1) return pi === 0 || pi === 1;
    return top.pi === pi;
  }
  function undo(pi) {
    if (!canUndo(pi)) return false;
    loadState(undoStack.pop().snap, {keepSeq: true});
    undoSeq++;
    log('── 1手戻した ──');
    onChange();
    return true;
  }

  if (state) loadState(state); else newGame();
  return {act, view, newGame, deckInfo, snapshot, loadState, undo, canUndo, getIdle: () => lastIdle, resetIdle,
    // この試合を再生するのに要るもの：種・ボットの席・全部の操作。G.seed0 は戻すで盤面を読み直しても残る
    // 演出の待ち時間を後から変える（再生画面：戻るときは待たずに打ち直し、そのあと進むときは演出を見せる）
    setCastDelay: ms => { castDelay = ms; },
    replayLog: () => ({seed: G.seed0, botSeat, moves: moves ? moves.map(m => ({...m, a: {...m.a}})) : null}), get G() { return G; }, get busy() { return busy; }, pending, _: {D, fingerprint, handOptions, counterOptions, canAttack, canUse, monsters, foe, fieldCards, me, destroy, leave, toZone, val, has, sizeOf, damage, attack, pay, discardHand}};
}

module.exports = {createGame, DECKS, imgFile};
