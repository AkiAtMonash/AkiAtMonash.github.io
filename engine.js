// ルールエンジン。状態はすべてサーバー側で持ち、プレイヤーへの質問は pending に置いて答えを待つ。
// カードデータは公式カードリスト（fc-buddyfight.com）。ルールは 2018/6/2 の改定より前のものを正とし、公式の詳細ルール ver.2.01（2016/1/22）に合わせている。
// 改定前の基本ルール（先攻1ターン目のドローなど）は、詳細ルール ver.3.10 の「2018/6/2 適用 ルール変更について」から逆にたどった。

const AREAS = ['left', 'center', 'right'];
const AN = {left: 'レフト', center: 'センター', right: 'ライト', item: 'アイテム',item2:'アイテム2'};
// 旗はキャラクター画像ではなく、公式カードリストの標準的な旗カードを表示する。
// スターターデッキがあるワールドは、そのデッキの旗を優先する。
const FLAG_CARD = {
  'ドラゴンワールド': 'TD01/0017',
  'デンジャーワールド': 'TD02/0017',
  'マジックワールド': 'TD07/0018',
  'ダンジョンワールド': 'TD04/0020',
  'カタナワールド': 'TD05/0020',
  'ダークネスドラゴンワールド': 'TD06/0019',
  'レジェンドワールド': 'SS01/0038',
  'エンシェントワールド': 'PR/0141',
  'ヒーローワールド': 'PR/0145',
  'ドラゴン・アイン': 'PR/0146',
  '百鬼夜行': 'H-TD02/0017',
  'スタードラゴンワールド': 'H-TD01/0018',
};
// 日本語版の画像は public/cardImages/jp/ に保存したものを使う（fetch-images.js、または Fandom wiki から保存）
// 保存していない画像は送らない（画面では文字だけのカードになる）。あとから足した画像もサーバーを止めずに使えるよう、無いことは覚えない
const fs = require('fs'), path = require('path');
const imgSeen = new Set();
// カード番号から公式サイトの画像のファイル名：TD01/0001 → td_01_0001.png、PR/0053 → pr_0053.png
const imgFile = id => {
  const s = id.toLowerCase(), m = s.match(/^([a-z]+)(?:-([a-z]+))?(\d*)\/(\d{4})$/);
  if (!m) return `${s.replace('/', '_')}.webp`;
  const [, a, b, n, k] = m;
  return `${a}${b || ''}${n ? `_${n}` : ''}_${k}.webp`;
};
// アプリの中だけの番号のカード。公式の同じ番号は別のカード（フラッグ）なので、絵は公式の番号から引く
const IMG_NO = {'PR/0298': 'PR/0054', 'PR/0299': 'PR/0026'};
const OFFICIAL_IMG = id => {
  const f = imgFile(IMG_NO[id] || id);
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
const GREETINGS = ['対戦ありがとうございました！', 'いいファイトでした', '楽しかったよ', '勉強になりました', 'またファイトしたいな！'];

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
    'EB01/0002': 2, 'EB01/0012': 4, 'EB01/0013': 4, 'EB01/0022': 3, 'EB01/0038': 4, 'PR/0050': 4, 'EB01/0005': 2,
    'BT01/0044': 3, 'EB01/0007': 4, 'EB01/0016': 4, 'EB01/0026': 2, 'EB01/0027': 4, 'EB01/0044': 4, 'PR/0046': 3, 'PR/0052': 3}},
  // 2014年 世界大会 アメリカ（テキサス）予選 優勝（Christian Rodriguez）。公式のレシピは51枚なので、パワーレイ・マキシマムを1枚減らした
  {name: 'メアリー・スー', flag: 'マジックワールド', local: 'magicWorld', buddy: 'BT02/0002', cards: {
    'BT03/0053': 2, 'BT01/0005': 2, 'BT02/0002': 4, 'BT01/0014': 4, 'BT02/0024': 4, 'BT02/0025': 4, 'BT03/0004': 1, 'PR/0031': 2,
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
    'EB01/0045': 2, 'PR/0052': 3}},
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
    'BT04/0002': 4, 'BT01/0105': 4, 'BT04/0011': 4, 'CP01/0010': 4, 'H-BT02/0009': 2, 'BT03/0001': 1,
    'TD01/0012': 4, 'BT01/0024': 4, 'BT04/0048': 4, 'TD03/0014': 4, 'TD03/0011': 4, 'CP01/0024': 3, 'TD01/0009': 3,
    'H-BT01/0042': 3, 'CP01/0014': 2, 'TD03/0002': 1}},
  // 令和のバディファイト「エクスカリバー」（レジェンドワールド）
  {name: 'エクスカリバー', flag: 'レジェンドワールド', local: 'legendWorld', buddy: 'BT04/0036', cards: {
    'BT04/0004': 4, 'PR/0088': 4, 'PP01/0032': 4, 'H-BT02/0004': 2, 'H-BT01/0032': 2, 'BT04/0053': 3, 'BT04/0014': 2, 'BT04/0055': 2,
    'BT04/0093': 4, 'H-BT02/0067': 3, 'H-PP01/0058': 3, 'H-BT01/0015': 3, 'BT04/0061': 1, 'BT04/0036': 4, 'BT04/0095': 2,
    'BT04/0005': 2, 'BT04/0062': 1, 'BT04/0037': 1, 'H-EB01/0011': 4}},
];

// castDelay: 魔法・必殺技を使ったとき、両者に見せるため効果の前後で待つミリ秒（テストでは0）
// botSeat: 外から操作する席（BOT_SEAT）。その席にはデッキを聞かず、もう一方の人が「ランダム」か指定で決める
function createGame(onChange = () => {}, {castDelay = 1500, botSeat = -1, state = null, seed = null, firstSeed = null, saturday = null, child = [], elementary = [], think = false, idle = true, legacyCont = false} = {}) {
  let G, uid = 0, busy = false, promptSeq = 0, fxSeq = 0, lastIdle = {snap: null, acts: []};
  // 「1手戻す」の戻り先。人が操作を始めた時点の盤面を積む（ボットの手と前のターンは積まない）
  let undoStack = [];
  // think: ボットの思考用。view が、読みに使う情報だけの軽い盤面を返す（画面には使わない）
  // idle: false なら、対抗の先読み用の控え（getIdle）を取らない
  const keepIdle = idle;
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

  // 【起動】は、選ぶ対象がなくても使える。コストは払い、できない部分だけ何も起きない（公式の詳細ルール ver.3.10「能力の解決」の例外処理、公式Q178）。
  // うっかり払わないようにラベルで知らせる。ボットもこの印を見て、対象のない【起動】を候補から外す（tools/policy.js の isAimless）
  const aimed = (hasTarget, label) => hasTarget ? label : `${label}（対象なし）`;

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
  def('TD01/0011', {name: 'ドラゴエナジー', type: 'spell', counter: true, attr: ['ドラゴン'], n: 4, local: 'dragoenergy', together: true,
    text: ['■「ドラゴエナジー」は同時に何枚でも使える。', '■【対抗】バトルしている《武装騎竜》１枚を選び、このバトル中、攻撃力＋3000、防御力＋3000し、さらに『反撃』を与える！（反撃：このカードが攻撃された後、このカードが場にいるなら、このカードの攻撃力以下の防御力を持つ攻撃してきたモンスター１枚を破壊する）'],
    can: () => battling().some(c => c.d.attr.includes('武装騎竜')),
    play: async p => {
      const c = await pick(p, '強化する《武装騎竜》を選ぶ', battling().filter(c => c.d.attr.includes('武装騎竜'))); if (!c) return;  // 相手の【対抗】で対象がいなくなることがある
      c.bm.pow = (c.bm.pow || 0) + 3000; c.bm.def = (c.bm.def || 0) + 3000; (c.bm.kw ||= []).push('反撃');
    }});
  def('TD01/0012', {name: 'ドラゴンシールド 緑竜の盾', type: 'spell', counter: true, attr: ['緑竜', '防御'], n: 4, local: 'greenDragonShield',
    text: ['■相手のターンの攻撃中、君のセンターにモンスターがいないなら使える。', '■【対抗】その攻撃を無効化し、君のライフを＋１する。'],
    can: p => G.battle && G.battle.def === p && !p.field.center,
    play: async p => { if (!shieldBlocked()) G.battle.nullified = true; heal(p, 1); }});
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
      if (c.soul.length) o.push({
        label: aimed(monsters(foe(p)).length, '【起動】フルファイヤー（ソウル１枚を捨てて相手モンスターを破壊）'), text: [c.d.text[1]],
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

  // ===== 100より前の簡単なカード（tools/add-simple-cards.js が作る） =====
  def('ZD01/0003', {name: 'スチールガントレット・ドラゴン', type: 'monster', size: 2, pow: 4000, crit: 2, def: 7000, attr: ['武装騎竜', '黒竜'], world: 'ドラゴンワールド'});
  def('ZD01/0007', {name: 'ラテルシールド・ドラゴン', type: 'monster', size: 1, pow: 2000, crit: 2, def: 4000, attr: ['武装騎竜', '赤竜'], world: 'ドラゴンワールド'});
  def('ZD01/0020', {name: '血風竜 エリルシーガ', type: 'monster', size: 1, pow: 4000, crit: 2, def: 4000, attr: ['デュエルドラゴン'], world: 'デンジャーワールド'});
  def('ZD01/0022', {name: '蒼駆竜 ガグ', type: 'monster', size: 0, pow: 3000, crit: 1, def: 2000, attr: ['デュエルドラゴン'], world: 'デンジャーワールド'});
  def('ZD01/0031', {name: '斧頭竜 ドルカス', type: 'monster', size: 2, pow: 7000, crit: 3, def: 7000, attr: ['デュエルドラゴン'], world: 'デンジャーワールド', cost: {gauge: 2}, text: ['■【コールコスト】ゲージ２を払う。']});
  def('BT01/0001', {name: '超武装騎竜 バスターキャノン・ドラゴン', type: 'monster', size: 3, pow: 7000, crit: 2, def: 5000, attr: ['武装騎竜', '青竜'], world: 'ドラゴンワールド', cost: {gauge: 3, soul: {from: 'deckTop', max: 1}}, kw: ['ソウルガード', '2回攻撃'], text: ['■【コールコスト】ゲージ３を払い、君のデッキの上から１枚をこのカードのソウルに入れる。', '『ソウルガード』『２回攻撃』']});
  def('BT01/0002', {name: 'ドラムバンカー・ドラゴン “バリアブレイカー”', type: 'monster', size: 2, pow: 6000, crit: 3, def: 1000, attr: ['武装騎竜', '赤竜'], world: 'ドラゴンワールド', cost: {gauge: 2}, kw: ['貫通'], text: ['■【コールコスト】ゲージ２を払う。', '『貫通』（このカードの攻撃で相手センターのモンスターを破壊したら、相手にも打撃力分ダメージを与える）']});
  def('BT01/0003', {name: 'パイルバンカー・ドラゴン', type: 'monster', size: 2, pow: 4000, crit: 2, def: 4000, attr: ['武装騎竜', '青竜'], world: 'ドラゴンワールド', kw: ['貫通'], text: ['『貫通』（このカードの攻撃で相手センターのモンスターを破壊したら、相手にも打撃力分ダメージを与える）']});
  def('BT01/0008', {name: 'アーマナイト・デーモン', type: 'monster', size: 3, pow: 9000, crit: 3, def: 8000, attr: ['アーマナイト'], world: 'デンジャーワールド', cost: {gauge: 2, sacrifice: 1}, kw: ['2回攻撃'], text: ['■【コールコスト】君の場のモンスター１枚をドロップゾーンに置き、ゲージ２を払う。', '『２回攻撃』（このカードは１ターンに１回、攻撃した後【スタンド】できる）']});
  def('BT01/0017', {name: 'アーマナイト・メデューサ', type: 'monster', size: 2, pow: 5000, crit: 2, def: 4000, attr: ['アーマナイト'], world: 'デンジャーワールド', kw: ['貫通'], text: ['『貫通』（このカードの攻撃で相手センターのモンスターを破壊したら、相手にも打撃力分ダメージを与える）']});
  def('BT01/0018', {name: '格闘竜 デモンゴドル', type: 'monster', size: 2, pow: 5000, crit: 2, def: 3000, attr: ['デュエルドラゴン'], world: 'デンジャーワールド', cost: {gauge: 2, sacrifice: 1, soul: {from: 'deckTop', max: 2}}, kw: ['ソウルガード', '反撃'], text: ['■【コールコスト】君の場のモンスター１枚をドロップゾーンに置き、ゲージ２を払い、君のデッキの上から２枚をこのカードのソウルに入れる。', '『ソウルガード』『反撃』']});
  def('BT01/0026', {name: '悪魔プログラマー マルバス', type: 'monster', size: 3, pow: 7000, crit: 3, def: 6000, attr: ['72柱'], world: 'マジックワールド', cost: {gauge: 3}, kw: ['貫通'], text: ['■【コールコスト】ゲージ３を払う。', '『貫通』（このカードの攻撃で相手センターのモンスターを破壊したら、相手にも打撃力分ダメージを与える）']});
  def('BT01/0035', {name: '斧頭竜 ドルカス', type: 'monster', size: 2, pow: 7000, crit: 3, def: 7000, attr: ['デュエルドラゴン'], world: 'デンジャーワールド', cost: {gauge: 2}, text: ['■【コールコスト】ゲージ２を払う。']});
  def('BT01/0036', {name: 'アーマナイト・ゴーレム', type: 'monster', size: 2, pow: 5000, crit: 2, def: 8000, attr: ['アーマナイト'], world: 'デンジャーワールド'});
  def('BT01/0039', {name: 'アーマナイト・サキュバス', type: 'monster', size: 1, pow: 3000, crit: 2, def: 2000, attr: ['アーマナイト'], world: 'デンジャーワールド', cost: {gauge: 1, soul: {from: 'drop', max: 1, filter: c => c.d.attr.includes('アーマナイト')}}, kw: ['ソウルガード'], text: ['■【コールコスト】ゲージ１を払い、君のドロップゾーンの《アーマナイト》１枚をこのカードのソウルに入れる。', '『ソウルガード』（このカードが場から離れる場合、ソウル１枚を捨てて場に残せる）']});
  def('BT01/0043', {name: 'キング・ザ・ドミネーター', type: 'monster', size: 3, pow: 6000, crit: 3, def: 3000, attr: ['チェス'], world: 'ジェネリック', cost: {gauge: 2, soul: {from: 'drop', max: 1, filter: c => c.d.attr.includes('チェス')}}, kw: ['ソウルガード'], text: ['■【コールコスト】ゲージ２を払い、君のドロップゾーンにある《チェス》１枚をこのカードのソウルに入れる。', '『ソウルガード』（このカードが場から離れる場合、ソウル１枚を捨てて場に残せる）']});
  def('BT01/0045', {name: '竜騎士 マサカド', type: 'monster', size: 2, pow: 5000, crit: 3, def: 6000, attr: ['竜騎士', '英雄'], world: 'ドラゴンワールド', cost: {gauge: 1}, text: ['■【コールコスト】ゲージ１を払う。']});
  def('BT01/0046', {name: '竜騎士 ハンニバル', type: 'monster', size: 1, pow: 4000, crit: 2, def: 2000, attr: ['竜騎士', '英雄'], world: 'ドラゴンワールド'});
  def('BT01/0047', {name: '竜騎士 ジャンヌ・ダルク', type: 'monster', size: 1, pow: 4000, crit: 1, def: 5000, attr: ['竜騎士', '英雄'], world: 'ドラゴンワールド'});
  def('BT01/0048', {name: 'スパイクショルダー・ドラゴン', type: 'monster', size: 1, pow: 3000, crit: 3, def: 2000, attr: ['武装騎竜', '緑竜'], world: 'ドラゴンワールド', cost: {gauge: 1}, text: ['■【コールコスト】ゲージ１を払う。']});
  def('BT01/0052', {name: '怒りの堕天使 ベレト', type: 'monster', size: 2, pow: 4000, crit: 3, def: 3000, attr: ['72柱'], world: 'マジックワールド'});
  def('BT01/0053', {name: 'ファイヤースターター ガンザック', type: 'monster', size: 2, pow: 4000, crit: 3, def: 3000, attr: ['魔術師', '火力'], world: 'マジックワールド'});
  def('BT01/0054', {name: '魔界デスメタル ヴァレファール', type: 'monster', size: 1, pow: 5000, crit: 1, def: 3000, attr: ['72柱'], world: 'マジックワールド'});
  def('BT01/0055', {name: '魔法使いの弟子 ロディ', type: 'monster', size: 1, pow: 5000, crit: 1, def: 3000, attr: ['魔術師', '火力'], world: 'マジックワールド'});
  def('BT01/0056', {name: '美の伝道師 グレモリー', type: 'monster', size: 1, pow: 3000, crit: 2, def: 2000, attr: ['72柱'], world: 'マジックワールド'});
  def('BT01/0063', {name: '激突竜 ガエルゴルガ', type: 'monster', size: 1, pow: 2000, crit: 3, def: 1000, attr: ['デュエルドラゴン'], world: 'デンジャーワールド'});
  def('BT01/0068', {name: '制圧ユニット サプレッション・クイーン', type: 'monster', size: 2, pow: 4000, crit: 2, def: 3000, attr: ['チェス'], world: 'ジェネリック'});
  def('BT01/0069', {name: '要撃ユニット ガーディアン・ルーク', type: 'monster', size: 1, pow: 4000, crit: 0, def: 5000, attr: ['チェス'], world: 'ジェネリック'});
  def('BT01/0075', {name: '竜騎士 アレクサンダー', type: 'monster', size: 2, pow: 4000, crit: 3, def: 5000, attr: ['竜騎士', '英雄'], world: 'ドラゴンワールド'});
  def('BT01/0076', {name: 'スチールガントレット・ドラゴン', type: 'monster', size: 2, pow: 4000, crit: 2, def: 7000, attr: ['武装騎竜', '黒竜'], world: 'ドラゴンワールド'});
  def('BT01/0077', {name: 'ラテルシールド・ドラゴン', type: 'monster', size: 1, pow: 2000, crit: 2, def: 4000, attr: ['武装騎竜', '赤竜'], world: 'ドラゴンワールド'});
  def('BT01/0078', {name: '竜騎士 レオニダス', type: 'monster', size: 1, pow: 1000, crit: 2, def: 5000, attr: ['竜騎士', '英雄'], world: 'ドラゴンワールド'});
  def('BT01/0081', {name: '舞踏魔術師 アルブレヒト', type: 'monster', size: 2, pow: 4000, crit: 2, def: 6000, attr: ['魔術師'], world: 'マジックワールド'});
  def('BT01/0083', {name: '爆炎掌のケンジ', type: 'monster', size: 1, pow: 4000, crit: 2, def: 1000, attr: ['魔術師', '火力'], world: 'マジックワールド'});
  def('BT01/0084', {name: '悪魔マエストロ バティン', type: 'monster', size: 1, pow: 4000, crit: 1, def: 4000, attr: ['72柱'], world: 'マジックワールド'});
  def('BT01/0085', {name: '悪魔騎士 アイボロス', type: 'monster', size: 1, pow: 3000, crit: 1, def: 5000, attr: ['72柱'], world: 'マジックワールド'});
  def('BT01/0086', {name: '魔界戦士 ゼパル', type: 'monster', size: 1, pow: 2000, crit: 2, def: 3000, attr: ['72柱'], world: 'マジックワールド'});
  def('BT01/0090', {name: '飛翔竜 シルフィド', type: 'monster', size: 1, pow: 5000, crit: 2, def: 3000, attr: ['デュエルドラゴン'], world: 'デンジャーワールド'});
  def('BT01/0091', {name: '血風竜 エリルシーガ', type: 'monster', size: 1, pow: 4000, crit: 2, def: 4000, attr: ['デュエルドラゴン'], world: 'デンジャーワールド'});
  def('BT01/0092', {name: 'アーマナイト・ガーゴイル', type: 'monster', size: 1, pow: 1000, crit: 3, def: 2000, attr: ['アーマナイト'], world: 'デンジャーワールド'});
  def('BT01/0093', {name: '蒼駆竜 ガグ', type: 'monster', size: 0, pow: 3000, crit: 1, def: 2000, attr: ['デュエルドラゴン'], world: 'デンジャーワールド'});
  def('BT01/0096', {name: '攻撃ユニット フライング・ビショップ', type: 'monster', size: 1, pow: 4000, crit: 1, def: 2000, attr: ['チェス'], world: 'ジェネリック'});
  def('BT01/0097', {name: '機動ユニット ソルジャー・ポーン', type: 'monster', size: 1, pow: 3000, crit: 1, def: 3000, attr: ['チェス'], world: 'ジェネリック'});
  def('BT01/0098', {name: '戦闘ユニット ナイト・ファイター', type: 'monster', size: 1, pow: 2000, crit: 2, def: 1000, attr: ['チェス'], world: 'ジェネリック'});
  def('BT01/0103', {name: 'バーニングソード', type: 'item', pow: 4000, crit: 2, attr: ['武器'], world: 'ジェネリック', cost: {gauge: 1}, text: ['■【装備コスト】ゲージ１を払う。']});
  def('BT01/0104', {name: 'バーニングダガー', type: 'item', pow: 4000, crit: 1, attr: ['武器'], world: 'ジェネリック'});
  def('BT01/S001', {name: '超武装騎竜 バスターキャノン・ドラゴン', type: 'monster', size: 3, pow: 7000, crit: 2, def: 5000, attr: ['武装騎竜', '青竜'], world: 'ドラゴンワールド', cost: {gauge: 3, soul: {from: 'deckTop', max: 1}}, kw: ['ソウルガード', '2回攻撃'], text: ['■【コールコスト】ゲージ３を払い、君のデッキの上から１枚をこのカードのソウルに入れる。', '『ソウルガード』『２回攻撃』']});
  def('BT01/S002', {name: 'ドラムバンカー・ドラゴン “バリアブレイカー”', type: 'monster', size: 2, pow: 6000, crit: 3, def: 1000, attr: ['武装騎竜', '赤竜'], world: 'ドラゴンワールド', cost: {gauge: 2}, kw: ['貫通'], text: ['■【コールコスト】ゲージ２を払う。', '『貫通』（このカードの攻撃で相手センターのモンスターを破壊したら、相手にも打撃力分ダメージを与える）']});
  def('BT01/S005', {name: 'アーマナイト・デーモン', type: 'monster', size: 3, pow: 9000, crit: 3, def: 8000, attr: ['アーマナイト'], world: 'デンジャーワールド', cost: {gauge: 2, sacrifice: 1}, kw: ['2回攻撃'], text: ['■【コールコスト】君の場のモンスター１枚をドロップゾーンに置き、ゲージ２を払う。', '『２回攻撃』（このカードは１ターンに１回、攻撃した後【スタンド】できる）']});
  def('BT01/S009', {name: '格闘竜 デモンゴドル', type: 'monster', size: 2, pow: 5000, crit: 2, def: 3000, attr: ['デュエルドラゴン'], world: 'デンジャーワールド', cost: {gauge: 2, sacrifice: 1, soul: {from: 'deckTop', max: 2}}, kw: ['ソウルガード', '反撃'], text: ['■【コールコスト】君の場のモンスター１枚をドロップゾーンに置き、ゲージ２を払い、君のデッキの上から２枚をこのカードのソウルに入れる。', '『ソウルガード』『反撃』']});
  def('CP01/0001', {name: '煉獄騎士団 デスシックル・ドラゴン', type: 'monster', size: 3, pow: 9000, crit: 2, def: 7000, attr: ['武装騎竜', '白竜'], world: 'ドラゴンワールド', cost: {gauge: 2}, kw: ['2回攻撃'], text: ['■【コールコスト】ゲージ２を払う。', '『２回攻撃』（このカードは１ターンに１回、攻撃した後【スタンド】できる）']});
  def('CP01/0003', {name: 'ジャックナイフ “アグレッサー”', type: 'monster', size: 2, pow: 8000, crit: 4, def: 5000, attr: ['武装騎竜', '緑竜'], world: 'ドラゴンワールド', cost: {gauge: 1}, stackOn: 'ジャックナイフ', kw: ['ソウルガード'], text: ['■【コールコスト】ゲージ１を払い、このカードを君の場のカード名に「ジャックナイフ」を含むモンスターの上に重ねる。', '『ソウルガード』（このカードが場から離れる場合、ソウル１枚を捨てて場に残せる）']});
  def('CP01/0005', {name: '竜騎士 ノブナガ', type: 'monster', size: 2, pow: 4000, crit: 4, def: 4000, attr: ['竜騎士'], world: 'ドラゴンワールド', cost: {gauge: 1}, text: ['■【コールコスト】ゲージ１を払う。']});
  def('CP01/0025', {name: 'ダマスカスアーマー・ドラゴン', type: 'monster', size: 2, pow: 6000, crit: 2, def: 6000, attr: ['武装騎竜', '赤竜'], world: 'ドラゴンワールド'});
  def('CP01/0027', {name: 'ハンマーメイス・ドラゴン', type: 'monster', size: 2, pow: 3000, crit: 3, def: 6000, attr: ['武装騎竜', '緑竜'], world: 'ドラゴンワールド'});
  def('CP01/0028', {name: 'カッツヴァルケル・ドレイク', type: 'monster', size: 1, pow: 5000, crit: 2, def: 5000, attr: ['武装騎竜', '赤竜'], world: 'ドラゴンワールド', cost: {gauge: 2}, text: ['■【コールコスト】ゲージ２を払う。']});
  def('CP01/0029', {name: 'ダブルソード・ドラゴン', type: 'monster', size: 1, pow: 5000, crit: 1, def: 4000, attr: ['武装騎竜', '青竜'], world: 'ドラゴンワールド'});
  def('CP01/0030', {name: '竜騎士 リヒテナウアー', type: 'monster', size: 1, pow: 5000, crit: 2, def: 3000, attr: ['竜騎士'], world: 'ドラゴンワールド', cost: {gauge: 1}, text: ['■【コールコスト】ゲージ１を払う。']});
  def('CP01/0031', {name: '竜騎士 ジャンヌ・ダルク', type: 'monster', size: 1, pow: 4000, crit: 1, def: 5000, attr: ['竜騎士', '英雄'], world: 'ドラゴンワールド'});
  def('CP01/0032', {name: '竜騎士 マサムネ', type: 'monster', size: 1, pow: 3000, crit: 2, def: 3000, attr: ['竜騎士'], world: 'ドラゴンワールド'});
  def('CP01/0033', {name: 'ブレイドウイング・ドラゴン', type: 'monster', size: 1, pow: 2000, crit: 2, def: 2000, attr: ['武装騎竜', '赤竜'], world: 'ドラゴンワールド', kw: ['移動'], text: ['『移動』（お互いのアタックフェイズ開始時に、場のこのカードを空いている別のエリアに置いてよい）']});
  def('CP01/S001', {name: '煉獄騎士団 デスシックル・ドラゴン', type: 'monster', size: 3, pow: 9000, crit: 2, def: 7000, attr: ['武装騎竜', '白竜'], world: 'ドラゴンワールド', cost: {gauge: 2}, kw: ['2回攻撃'], text: ['■【コールコスト】ゲージ２を払う。', '『２回攻撃』（このカードは１ターンに１回、攻撃した後【スタンド】できる）']});
  def('CP01/S003', {name: 'ジャックナイフ “アグレッサー”', type: 'monster', size: 2, pow: 8000, crit: 4, def: 5000, attr: ['武装騎竜', '緑竜'], world: 'ドラゴンワールド', cost: {gauge: 1}, stackOn: 'ジャックナイフ', kw: ['ソウルガード'], text: ['■【コールコスト】ゲージ１を払い、このカードを君の場のカード名に「ジャックナイフ」を含むモンスターの上に重ねる。', '『ソウルガード』（このカードが場から離れる場合、ソウル１枚を捨てて場に残せる）']});
  def('CR/0001', {name: 'ファランクス・ドラゴン', type: 'monster', size: 3, pow: 7000, crit: 4, def: 7000, attr: ['武装騎竜'], world: 'ドラゴンワールド', cost: {gauge: 2}, text: ['■【コールコスト】ゲージ２を払う。']});
  def('CR/0006', {name: 'ダブルソード・ドラゴン', type: 'monster', size: 1, pow: 5000, crit: 1, def: 4000, attr: ['武装騎竜', '青竜'], world: 'ドラゴンワールド'});
  def('TD03/0003', {name: 'ガストチャージング・ドラゴン', type: 'monster', size: 2, pow: 6000, crit: 3, def: 3000, attr: ['武装騎竜', '黒竜'], world: 'ドラゴンワールド'});
  def('TD03/0005', {name: 'ハンマーメイス・ドラゴン', type: 'monster', size: 2, pow: 3000, crit: 3, def: 6000, attr: ['武装騎竜', '緑竜'], world: 'ドラゴンワールド'});
  def('TD03/0006', {name: 'ザンテツノダチ・ドラゴン', type: 'monster', size: 1, pow: 5000, crit: 1, def: 4000, attr: ['武装騎竜', '緑竜'], world: 'ドラゴンワールド'});
  def('TD03/0007', {name: 'グレイブホーン・ドラゴン', type: 'monster', size: 1, pow: 4000, crit: 2, def: 2000, attr: ['武装騎竜', '緑竜'], world: 'ドラゴンワールド'});
  def('TD03/0009', {name: 'ラテルシールド・ドラゴン', type: 'monster', size: 1, pow: 2000, crit: 2, def: 4000, attr: ['武装騎竜', '赤竜'], world: 'ドラゴンワールド'});
  def('BT02/0005', {name: '剛力忍者 風魔小太郎', type: 'monster', size: 3, pow: 6000, crit: 2, def: 5000, attr: ['忍者', '風'], world: 'カタナワールド', cost: {gauge: 1}, kw: ['移動', '2回攻撃'], text: ['■【コールコスト】ゲージ１を払う。', '『移動』『２回攻撃』']});
  def('BT02/0013', {name: '双角竜 アークギラファ', type: 'monster', size: 2, pow: 7000, crit: 2, def: 6000, attr: ['デュエルドラゴン'], world: 'デンジャーワールド', cost: {gauge: 2}, kw: ['2回攻撃'], text: ['■【コールコスト】ゲージ２を払う。', '『２回攻撃』（このカードは１ターンに１回、攻撃した後【スタンド】できる）']});
  def('BT02/0014', {name: '夜翔竜 ラハル', type: 'monster', size: 2, pow: 6000, crit: 2, def: 5000, attr: ['デュエルドラゴン'], world: 'デンジャーワールド', kw: ['移動'], text: ['『移動』（お互いのアタックフェイズ開始時に、場のこのカードを空いている別のエリアに置いてよい）']});
  def('BT02/0029', {name: 'アーマナイト・イフリート', type: 'monster', size: 3, pow: 8000, crit: 3, def: 7000, attr: ['アーマナイト'], world: 'デンジャーワールド', cost: {gauge: 2}, kw: ['貫通'], text: ['■【コールコスト】ゲージ２を払う。', '『貫通』（このカードの攻撃で相手センターのモンスターを破壊したら、相手にも打撃力分ダメージを与える）']});
  def('BT02/0030', {name: 'アーマナイト・タイガー', type: 'monster', size: 0, pow: 1000, crit: 2, def: 1000, attr: ['アーマナイト'], world: 'デンジャーワールド'});
  def('BT02/0033', {name: '天衝 牙龍王', type: 'monster', size: 3, pow: 8000, crit: 2, def: 5000, attr: ['髑髏武者', 'ドラゴン'], world: 'カタナワールド', cost: {gauge: 3, soul: {from: 'drop', max: 1, filter: c => c.d.attr.includes('髑髏武者')}}, kw: ['ソウルガード', '貫通'], text: ['■【コールコスト】ゲージ３を払い、君のドロップゾーンの《髑髏武者》１枚をこのカードのソウルに入れる。', '『ソウルガード』『貫通』']});
  def('BT02/0045', {name: 'ブレイズガントレット・ドラゴン', type: 'monster', size: 2, pow: 4000, crit: 3, def: 5000, attr: ['武装騎竜', '赤竜'], world: 'ドラゴンワールド'});
  def('BT02/0048', {name: '竜剣 ドラゴブリーチ', type: 'item', pow: 5000, crit: 3, attr: ['ドラゴン', '武器'], world: 'ドラゴンワールド', cost: {gauge: 1, life: 1}, text: ['■【装備コスト】ゲージ１を払い、ライフ１を払う。']});
  def('BT02/0050', {name: '雲乗りホプホブ', type: 'monster', size: 2, pow: 3000, crit: 2, def: 5000, attr: ['魔術師'], world: 'マジックワールド', kw: ['移動'], text: ['『移動』（お互いのアタックフェイズ開始時に、場のこのカードを空いている別のエリアに置いてよい）']});
  def('BT02/0056', {name: 'アーマナイト・トレント', type: 'monster', size: 3, pow: 8000, crit: 4, def: 10000, attr: ['アーマナイト'], world: 'デンジャーワールド', cost: {gauge: 3}, text: ['■【コールコスト】ゲージ３を払う。']});
  def('BT02/0057', {name: '強角竜 ダイアトラス', type: 'monster', size: 2, pow: 6000, crit: 2, def: 5000, attr: ['デュエルドラゴン'], world: 'デンジャーワールド', cost: {gauge: 1}, kw: ['貫通'], text: ['■【コールコスト】ゲージ１を払う。', '『貫通』（このカードの攻撃で相手センターのモンスターを破壊したら、相手にも打撃力分ダメージを与える）']});
  def('BT02/0059', {name: '流浪忍者 飛び加藤', type: 'monster', size: 2, pow: 4000, crit: 3, def: 3000, attr: ['忍者'], world: 'カタナワールド'});
  def('BT02/0061', {name: '加速忍者 疾風', type: 'monster', size: 1, pow: 2000, crit: 2, def: 1000, attr: ['忍者', '風'], world: 'カタナワールド', kw: ['移動'], text: ['『移動』（お互いのアタックフェイズ開始時に、場のこのカードを空いている別のエリアに置いてよい）']});
  def('BT02/0069', {name: 'アクターナイツ・チャリオット', type: 'monster', size: 2, pow: 6000, crit: 2, def: 1000, attr: ['タロット', '破壊'], world: 'ジェネリック'});
  def('BT02/0070', {name: 'アクターナイツ・ハイプリエステス', type: 'monster', size: 2, pow: 3000, crit: 1, def: 7000, attr: ['タロット', '防御'], world: 'ジェネリック'});
  def('BT02/0076', {name: 'レイドクロウ・ドラゴン', type: 'monster', size: 1, pow: 4000, crit: 1, def: 5000, attr: ['武装騎竜', '赤竜'], world: 'ドラゴンワールド'});
  def('BT02/0077', {name: '竜騎士 シンゲン', type: 'monster', size: 1, pow: 2000, crit: 2, def: 4000, attr: ['竜騎士', '武士'], world: 'ドラゴンワールド'});
  def('BT02/0080', {name: '東方魔剣王 バアル', type: 'monster', size: 2, pow: 5000, crit: 2, def: 5000, attr: ['72柱'], world: 'マジックワールド'});
  def('BT02/0081', {name: '友情の守護者 バルバトス', type: 'monster', size: 2, pow: 4000, crit: 2, def: 6000, attr: ['72柱'], world: 'マジックワールド'});
  def('BT02/0083', {name: '必殺の弓 レラジェ', type: 'monster', size: 1, pow: 1000, crit: 2, def: 4000, attr: ['72柱'], world: 'マジックワールド'});
  def('BT02/0086', {name: '炎操竜 ヴォルガレード', type: 'monster', size: 2, pow: 7000, crit: 2, def: 6000, attr: ['デュエルドラゴン'], world: 'デンジャーワールド'});
  def('BT02/0088', {name: 'アーマナイト・キマイラ', type: 'monster', size: 2, pow: 6000, crit: 2, def: 7000, attr: ['アーマナイト'], world: 'デンジャーワールド'});
  def('BT02/0089', {name: 'アーマナイト・ポーラベアー', type: 'monster', size: 1, pow: 3000, crit: 2, def: 5000, attr: ['アーマナイト'], world: 'デンジャーワールド'});
  def('BT02/0090', {name: '剣虎 紅蓮炎武', type: 'monster', size: 2, pow: 6000, crit: 3, def: 1000, attr: ['髑髏武者', '火'], world: 'カタナワールド'});
  def('BT02/0091', {name: '機動忍者 地雷也', type: 'monster', size: 2, pow: 5000, crit: 2, def: 5000, attr: ['忍者', '水'], world: 'カタナワールド'});
  def('BT02/0092', {name: 'アームド僧兵 弁慶', type: 'monster', size: 1, pow: 4000, crit: 1, def: 4000, attr: ['武士', '忍者'], world: 'カタナワールド'});
  def('BT02/0093', {name: '海裂き海豚丸', type: 'monster', size: 1, pow: 3000, crit: 2, def: 2000, attr: ['髑髏武者', '水'], world: 'カタナワールド'});
  def('BT02/0094', {name: '銅牆鉄壁 首切り蟹', type: 'monster', size: 1, pow: 3000, crit: 1, def: 5000, attr: ['髑髏武者', '水'], world: 'カタナワールド'});
  def('BT02/0095', {name: 'ステルス忍者 霧隠れ才蔵', type: 'monster', size: 1, pow: 2000, crit: 2, def: 3000, attr: ['忍者', '水'], world: 'カタナワールド'});
  def('BT02/0096', {name: '銅頭鉄額 兜熊', type: 'monster', size: 1, pow: 2000, crit: 2, def: 3000, attr: ['髑髏武者', '土'], world: 'カタナワールド'});
  def('BT02/0100', {name: 'アクターナイツ・ハーミット', type: 'monster', size: 1, pow: 3000, crit: 1, def: 3000, attr: ['タロット', '学芸'], world: 'ジェネリック'});
  def('BT02/0101', {name: 'アクターナイツ・ザ・フール', type: 'monster', size: 1, pow: 1000, crit: 2, def: 2000, attr: ['タロット'], world: 'ジェネリック', text: ['■（一見弱いカードだが、強力な魔法のコンボカードになるぞ！）']});
  def('BT02/0102', {name: 'アクターナイツ・ラヴァーズ', type: 'monster', size: 1, pow: 0, crit: 1, def: 6000, attr: ['タロット'], world: 'ジェネリック'});
  def('BT02/S004', {name: '剛力忍者 風魔小太郎', type: 'monster', size: 3, pow: 6000, crit: 2, def: 5000, attr: ['忍者', '風'], world: 'カタナワールド', cost: {gauge: 1}, kw: ['移動', '2回攻撃'], text: ['■【コールコスト】ゲージ１を払う。', '『移動』『２回攻撃』']});
  def('EB01/0008', {name: 'システミックダガー “オンサ”', type: 'monster', size: 2, pow: 6000, crit: 3, def: 6000, attr: ['武装騎竜'], world: 'ドラゴンワールド', cost: {gauge: 2, soul: {from: 'drop', max: 1, filter: c => c.d.name.includes('システミックダガー')}}, kw: ['ソウルガード'], text: ['■【コールコスト】ゲージ２を払い、君のドロップゾーンの、カード名に「システミックダガー」を含むカード１枚を、このカードのソウルに入れる。', '『ソウルガード』']});
  def('EB01/0014', {name: '宇内竜王 ガリアゾンド', type: 'monster', size: 3, pow: 7000, crit: 3, def: 6000, attr: ['ドラゴンロード'], world: 'エンシェントワールド', cost: {gauge: 3, soul: {from: 'drop', max: 1, names: ['炎竜王 マグマノヴァ', '氷竜王 グラキエス', '岩竜王 ヴラゴス', '嵐竜王 サンダートルネード']}}, kw: ['2回攻撃', 'ソウルガード'], lifelink: 8, text: ['■【コールコスト】ゲージ３を払い、君のドロップゾーンの「炎竜王 マグマノヴァ」「氷竜王 グラキエス」「岩竜王 ヴラゴス」「嵐竜王 サンダートルネード」１枚ずつをこのカードのソウルに入れる。', '『２回攻撃』『ソウルガード』『ライフリンク８』']});
  def('EB01/0024', {name: 'ブルードラゴン サンダーホーン', type: 'monster', size: 1, pow: 5000, crit: 3, def: 2000, attr: ['ネイキッドドラゴン', '風'], world: 'エンシェントワールド', cost: {gauge: 1}, lifelink: 1, text: ['■【コールコスト】ゲージ１を払う。', '『ライフリンク１』（このカードが場から離れた時、君はライフリンクの数値分のダメージを受ける）']});
  def('EB01/0028', {name: '竜騎士 ジル・ド・レ', type: 'monster', size: 2, pow: 6000, crit: 3, def: 3000, attr: ['竜騎士'], world: 'ドラゴンワールド'});
  def('EB01/0029', {name: 'ダージドリル・ドラゴン', type: 'monster', size: 1, pow: 3000, crit: 1, def: 2000, attr: ['武装騎竜', '青竜'], world: 'ドラゴンワールド', kw: ['貫通'], text: ['『貫通』（このカードの攻撃で相手センターのモンスターを破壊したら、相手にも打撃力分ダメージを与える）']});
  def('EB01/0035', {name: 'ゴールドドラゴン アーベント', type: 'monster', size: 3, pow: 7000, crit: 3, def: 6000, attr: ['ネイキッドドラゴン', '光'], world: 'エンシェントワールド', cost: {gauge: 2, soul: {from: 'deckTop', max: 1}}, kw: ['貫通', 'ソウルガード'], lifelink: 3, text: ['■【コールコスト】ゲージ２を払い、君のデッキの上から１枚をこのモンスターのソウルに入れる。', '『貫通』『ソウルガード』『ライフリンク３』']});
  def('EB01/0039', {name: '炎精竜 シャルヘヴェット', type: 'monster', size: 1, pow: 6000, crit: 1, def: 2000, attr: ['ドラゴンロード', '火'], world: 'エンシェントワールド'});
  def('EB01/0040', {name: '風精竜 スファー', type: 'monster', size: 1, pow: 5000, crit: 1, def: 3000, attr: ['ドラゴンロード', '風'], world: 'エンシェントワールド'});
  def('EB01/0041', {name: '氷精竜 ガルボレット', type: 'monster', size: 1, pow: 4000, crit: 2, def: 1000, attr: ['ドラゴンロード', '水'], world: 'エンシェントワールド'});
  def('EB01/0042', {name: 'フェザードラゴン タラワール', type: 'monster', size: 1, pow: 4000, crit: 1, def: 4000, attr: ['ネイキッドドラゴン', '風'], world: 'エンシェントワールド'});
  def('EB01/S006', {name: '宇内竜王 ガリアゾンド', type: 'monster', size: 3, pow: 7000, crit: 3, def: 6000, attr: ['ドラゴンロード'], world: 'エンシェントワールド', cost: {gauge: 3, soul: {from: 'drop', max: 1, names: ['炎竜王 マグマノヴァ', '氷竜王 グラキエス', '岩竜王 ヴラゴス', '嵐竜王 サンダートルネード']}}, kw: ['2回攻撃', 'ソウルガード'], lifelink: 8, text: ['■【コールコスト】ゲージ３を払い、君のドロップゾーンの「炎竜王 マグマノヴァ」「氷竜王 グラキエス」「岩竜王 ヴラゴス」「嵐竜王 サンダートルネード」１枚ずつをこのカードのソウルに入れる。', '『２回攻撃』『ソウルガード』『ライフリンク８』']});
  def('CR/0016', {name: '悪霊団長 キマリス', type: 'monster', size: 2, pow: 6000, crit: 2, def: 7000, attr: ['72柱', '芸術'], world: 'マジックワールド', cost: {gauge: 2}, text: ['■【コールコスト】ゲージ２を払う。']});
  def('CR/0018', {name: '怒りの堕天使 ベレト', type: 'monster', size: 2, pow: 4000, crit: 3, def: 3000, attr: ['72柱'], world: 'マジックワールド'});
  def('CR/0019', {name: '爆炎掌のケンジ', type: 'monster', size: 1, pow: 4000, crit: 2, def: 1000, attr: ['魔術師', '火力'], world: 'マジックワールド'});
  def('CR/0027', {name: '飛翔竜 シルフィド', type: 'monster', size: 1, pow: 5000, crit: 2, def: 3000, attr: ['デュエルドラゴン'], world: 'デンジャーワールド'});
  def('CR/0028', {name: 'アーマナイト・ポーラベアー', type: 'monster', size: 1, pow: 3000, crit: 2, def: 5000, attr: ['アーマナイト'], world: 'デンジャーワールド'});
  def('CR/0029', {name: 'アーマナイト・コブラ', type: 'monster', size: 0, pow: 2000, crit: 2, def: 2000, attr: ['アーマナイト'], world: 'デンジャーワールド', cost: {gauge: 1}, text: ['■【コールコスト】ゲージ１を払う。']});
  def('BT03/0010', {name: '迅雷騎士団 バスタードソード・ドラゴン', type: 'monster', size: 3, pow: 7000, crit: 2, def: 6000, attr: ['武装騎竜', '赤竜'], world: 'ドラゴンワールド', cost: {gauge: 2}, kw: ['移動', '2回攻撃'], text: ['■【コールコスト】ゲージ２を払う。', '『移動』『２回攻撃』']});
  def('BT03/0021', {name: '超武装騎竜 デアリングアーマー・ドラゴン', type: 'monster', size: 3, pow: 6000, crit: 3, def: 5000, attr: ['武装騎竜', '赤竜'], world: 'ドラゴンワールド', cost: {gauge: 4, soul: {from: 'deckTop', max: 1}}, kw: ['2回攻撃', 'ソウルガード'], text: ['■【コールコスト】ゲージ４を払い、君のデッキの上から１枚をこのカードのソウルに入れる。', '『２回攻撃』『ソウルガード』']});
  def('BT03/0023', {name: '迅雷騎士団 バトルアクス・ドラゴン', type: 'monster', size: 2, pow: 5000, crit: 4, def: 5000, attr: ['武装騎竜', '緑竜'], world: 'ドラゴンワールド', cost: {gauge: 2}, text: ['■【コールコスト】ゲージ２を払う。']});
  def('BT03/0025', {name: 'オウルパイク・ドラゴン', type: 'monster', size: 1, pow: 4000, crit: 2, def: 1000, attr: ['武装騎竜', '赤竜'], world: 'ドラゴンワールド', cost: {gauge: 1}, kw: ['貫通'], text: ['■【コールコスト】ゲージ１を払う。', '『貫通』']});
  def('BT03/0045', {name: 'テイルソード・ドラゴン', type: 'monster', size: 2, pow: 9000, crit: 1, def: 6000, attr: ['武装騎竜'], world: 'ドラゴンワールド'});
  def('BT03/0062', {name: '土佐犬 コボルト', type: 'monster', size: 3, pow: 7000, crit: 3, def: 6000, attr: ['Dエネミー'], world: 'ダンジョンワールド', cost: {gauge: 2, soul: {from: 'drop', max: 1, filter: c => c.d.name.includes('コボルト')}}, kw: ['貫通', 'ソウルガード'], text: ['■【コールコスト】ゲージ２を払い、君のドロップゾーンのカード名に「コボルト」を含むカード１枚をこのカードのソウルに入れる。', '『貫通』『ソウルガード』']});
  def('BT03/0063', {name: 'サンダースパルティス', type: 'monster', size: 2, pow: 8000, crit: 2, def: 9000, attr: ['Dエネミー', '魔獣'], world: 'ダンジョンワールド', lifelink: 2, text: ['『ライフリンク２』']});
  def('BT03/0073', {name: 'アクターナイツ・ハングドマン', type: 'monster', size: 0, pow: 3000, crit: 1, def: 3000, attr: ['タロット'], world: 'ジェネリック', cost: {gauge: 1}, text: ['■【コールコスト】ゲージ１を払う。']});
  def('BT03/0075', {name: 'バルディッシュ・ドレイク', type: 'monster', size: 2, pow: 7000, crit: 3, def: 2000, attr: ['武装騎竜', '金竜'], world: 'ドラゴンワールド'});
  def('BT03/0076', {name: 'シャドウシャムシール・ドラゴン', type: 'monster', size: 2, pow: 7000, crit: 2, def: 5000, attr: ['武装騎竜', '白竜'], world: 'ドラゴンワールド'});
  def('BT03/0078', {name: 'アーロイランス・ドラゴン', type: 'monster', size: 2, pow: 4000, crit: 3, def: 5000, attr: ['武装騎竜', '黒竜'], world: 'ドラゴンワールド'});
  def('BT03/0079', {name: 'ブレイドチャクラム・ドラゴン', type: 'monster', size: 1, pow: 6000, crit: 1, def: 3000, attr: ['武装騎竜', '青竜'], world: 'ドラゴンワールド'});
  def('BT03/0081', {name: '竜騎士 サイトウ', type: 'monster', size: 1, pow: 5000, crit: 1, def: 4000, attr: ['竜騎士', '新撰組'], world: 'ドラゴンワールド'});
  def('BT03/0086', {name: '迅雷騎士団 ブラスシールド・ドラゴン', type: 'monster', size: 1, pow: 2000, crit: 1, def: 6000, attr: ['武装騎竜', '青竜'], world: 'ドラゴンワールド'});
  def('BT03/0087', {name: 'レザーバックラー・ドラゴン', type: 'monster', size: 1, pow: 1000, crit: 2, def: 5000, attr: ['武装騎竜', '緑竜'], world: 'ドラゴンワールド'});
  def('BT03/0089', {name: '魔法番長 魔堂 征十郎', type: 'monster', size: 2, pow: 5000, crit: 2, def: 5000, attr: ['魔術師', '火力'], world: 'マジックワールド'});
  def('BT03/0090', {name: 'ドラゴウィザード レインボー・ホーン', type: 'monster', size: 1, pow: 3000, crit: 2, def: 2000, attr: ['魔術師'], world: 'マジックワールド'});
  def('BT03/0096', {name: 'スカルゴーレム マズバハ', type: 'monster', size: 2, pow: 6000, crit: 2, def: 5000, attr: ['Dエネミー', 'コンストラクト'], world: 'ダンジョンワールド'});
  def('BT03/0097', {name: 'ドーベルマン コボルト', type: 'monster', size: 2, pow: 5000, crit: 3, def: 3000, attr: ['Dエネミー'], world: 'ダンジョンワールド'});
  def('BT03/0102', {name: 'アクターナイツ・ジャスティス', type: 'monster', size: 2, pow: 5000, crit: 2, def: 2000, attr: ['タロット'], world: 'ジェネリック'});
  def('BT03/0103', {name: 'アクターナイツ・エンプレス', type: 'monster', size: 1, pow: 2000, crit: 1, def: 4000, attr: ['タロット'], world: 'ジェネリック'});
  def('TD04/0003', {name: 'パンの神の僧侶 プリオス', type: 'monster', size: 2, pow: 4000, crit: 2, def: 5000, attr: ['冒険者', '僧侶', 'チームGM'], world: 'ダンジョンワールド', kw: ['移動'], text: ['『移動』（お互いのアタックフェイズ開始時に、場のこのカードを空いている別のエリアに置いてよい）']});
  def('TD04/0006', {name: 'マスターシーフ ストロゥル・バード', type: 'monster', size: 1, pow: 4000, crit: 2, def: 2000, attr: ['冒険者', '盗賊'], world: 'ダンジョンワールド'});
  def('TD04/0017', {name: '踏破剣 ダンジョンダミネイション', type: 'item', pow: 5000, crit: 2, attr: ['冒険者', '武器'], world: 'ダンジョンワールド', cost: {gauge: 1}, text: ['■【装備コスト】ゲージ１を払う。']});
  def('TD04/0018', {name: '始まりの剣 エネミーブレイカー', type: 'item', pow: 3000, crit: 2, attr: ['冒険者', '武器'], world: 'ダンジョンワールド'});
  def('TD05/0003', {name: '流浪忍者 飛び加藤', type: 'monster', size: 2, pow: 4000, crit: 3, def: 3000, attr: ['忍者'], world: 'カタナワールド'});
  def('TD05/0007', {name: 'ステルス忍者 霧隠れ才蔵', type: 'monster', size: 1, pow: 2000, crit: 2, def: 3000, attr: ['忍者', '水'], world: 'カタナワールド'});
  def('TD05/0008', {name: '加速忍者 疾風', type: 'monster', size: 1, pow: 2000, crit: 2, def: 1000, attr: ['忍者', '風'], world: 'カタナワールド', kw: ['移動'], text: ['『移動』（お互いのアタックフェイズ開始時に、場のこのカードを空いている別のエリアに置いてよい）']});
  def('EB02/0001', {name: 'ジャックナイフ “セイヴァー”', type: 'monster', size: 2, pow: 6000, crit: 3, def: 5000, attr: ['武装騎竜', '緑竜'], world: 'ドラゴンワールド', cost: {gauge: 1}, stackOn: 'ジャックナイフ', kw: ['移動', 'ソウルガード'], text: ['■【コールコスト】ゲージ１を払い、このカードを君の場のカード名に「ジャックナイフ」を含むモンスター１枚の上に重ねる。', '『移動』『ソウルガード』']});
  def('EB02/0019', {name: 'フラクチャーヘッド・ドラゴン', type: 'monster', size: 1, pow: 4000, crit: 3, def: 1000, attr: ['武装騎竜', '金竜'], world: 'ドラゴンワールド', cost: {gauge: 1}, text: ['■【コールコスト】ゲージ１を払う。']});
  def('EB02/0021', {name: '密林竜 ラディカ', type: 'monster', size: 2, pow: 5000, crit: 3, def: 6000, attr: ['デュエルドラゴン'], world: 'デンジャーワールド', cost: {gauge: 2, soul: {from: 'deckTop', max: 1}}, kw: ['ソウルガード'], text: ['■【コールコスト】ゲージ２を払い、君のデッキの上から１枚をこのモンスターのソウルに入れる。', '『ソウルガード』']});
  def('EB02/0028', {name: '竜騎士 ケンシン', type: 'monster', size: 2, pow: 6000, crit: 2, def: 6000, attr: ['竜騎士', '武士'], world: 'ドラゴンワールド'});
  def('EB02/0029', {name: '竜騎士 ロレンス', type: 'monster', size: 1, pow: 6000, crit: 1, def: 3000, attr: ['竜騎士'], world: 'ドラゴンワールド'});
  def('EB02/0030', {name: '蒼穹騎士団 ディオミディア・ドラゴン', type: 'monster', size: 1, pow: 5000, crit: 1, def: 4000, attr: ['武装騎竜', '青竜'], world: 'ドラゴンワールド'});
  def('EB02/0032', {name: 'ウォーハンマー・ドラゴン', type: 'monster', size: 1, pow: 3000, crit: 2, def: 2000, attr: ['武装騎竜', '緑竜'], world: 'ドラゴンワールド', cost: {gauge: 1}, kw: ['貫通'], text: ['■【コールコスト】ゲージ１を払う。', '『貫通』']});
  def('EB02/0033', {name: '蒼穹騎士団 アイアンウイング・ドラゴン', type: 'monster', size: 1, pow: 3000, crit: 1, def: 6000, attr: ['武装騎竜', '白竜'], world: 'ドラゴンワールド'});
  def('EB02/0040', {name: '有刺竜 スパイクヴァイン', type: 'monster', size: 1, pow: 2000, crit: 2, def: 6000, attr: ['デュエルドラゴン'], world: 'デンジャーワールド'});
  def('EB02/0047', {name: '魔槍 闇紡ぎ', type: 'item', pow: 3000, crit: 3, attr: ['闘気', '武器'], world: 'デンジャーワールド', cost: {gauge: 1}, text: ['■【装備コスト】ゲージ１を払う。']});
  def('EB02/S002', {name: 'ジャックナイフ “セイヴァー”', type: 'monster', size: 2, pow: 6000, crit: 3, def: 5000, attr: ['武装騎竜', '緑竜'], world: 'ドラゴンワールド', cost: {gauge: 1}, stackOn: 'ジャックナイフ', kw: ['移動', 'ソウルガード'], text: ['■【コールコスト】ゲージ１を払い、このカードを君の場のカード名に「ジャックナイフ」を含むモンスター１枚の上に重ねる。', '『移動』『ソウルガード』']});
  def('TD06/0003', {name: 'ブラックドラゴン ディバイデス', type: 'monster', size: 2, pow: 6000, crit: 3, def: 2000, attr: ['黒竜'], world: 'ダークネスドラゴンワールド'});
  def('TD06/0005', {name: 'ブラックドラゴン タランドゥス', type: 'monster', size: 1, pow: 5000, crit: 2, def: 1000, attr: ['黒竜'], world: 'ダークネスドラゴンワールド'});
  def('TD06/0006', {name: '煉獄騎士団 ジャイアントシザー・ドラゴン', type: 'monster', size: 1, pow: 4000, crit: 1, def: 5000, attr: ['武装騎竜', '白竜'], world: 'ダークネスドラゴンワールド'});
  def('TD06/0008', {name: 'ブラックドラゴン デキピエンス', type: 'monster', size: 1, pow: 3000, crit: 3, def: 2000, attr: ['黒竜'], world: 'ダークネスドラゴンワールド', cost: {gauge: 1}, text: ['■【コールコスト】ゲージ１を払う。']});
  def('TD06/0009', {name: '煉獄騎士団 ブラックナイフ・ドラゴン', type: 'monster', size: 1, pow: 3000, crit: 2, def: 3000, attr: ['武装騎竜', '白竜'], world: 'ダークネスドラゴンワールド'});
  def('TD06/0016', {name: '死爪 グリムリーパー', type: 'item', pow: 4000, crit: 3, attr: ['死', '武器'], world: 'ダークネスドラゴンワールド', cost: {gauge: 2}, text: ['■【装備コスト】ゲージ２を払う。']});
  def('TD06/0017', {name: '黒剣 ハートブレイカー', type: 'item', pow: 3000, crit: 2, attr: ['死', '武器'], world: 'ダークネスドラゴンワールド'});
  def('BT04/0010', {name: 'ジャックナイフ “バーサーカー”', type: 'monster', size: 2, pow: 5000, crit: 3, def: 4000, attr: ['武装騎竜', '緑竜'], world: 'ドラゴンワールド'});
  def('BT04/0025', {name: '大海魔 ケートス', type: 'monster', size: 3, pow: 8000, crit: 4, def: 6000, attr: ['オリンピア', 'ワイダーサカー'], world: 'レジェンドワールド', cost: {gauge: 2}, kw: ['貫通'], text: ['■【コールコスト】ゲージ２を払う。', '『貫通』']});
  def('BT04/0052', {name: '霧の巨人 フリームスルス', type: 'monster', size: 1, pow: 5000, crit: 2, def: 1000, attr: ['アースガルド', '水'], world: 'レジェンドワールド'});
  def('BT04/0054', {name: '獰猛なるユニコーン', type: 'monster', size: 1, pow: 4000, crit: 1, def: 3000, attr: ['ワイダーサカー'], world: 'レジェンドワールド', kw: ['貫通'], text: ['『貫通』']});
  def('BT04/0057', {name: '円卓の騎士 ガレス', type: 'monster', size: 1, pow: 3000, crit: 2, def: 1000, attr: ['英雄', '騎士'], world: 'レジェンドワールド', kw: ['移動'], text: ['『移動』']});
  def('BT04/0064', {name: 'デスルーラー ペイン', type: 'monster', size: 2, pow: 9000, crit: 2, def: 2000, attr: ['死', '深淵'], world: 'ダークネスドラゴンワールド'});
  def('BT04/0065', {name: 'デスルーラー エゼクティ', type: 'monster', size: 2, pow: 6000, crit: 3, def: 2000, attr: ['死', '深淵'], world: 'ダークネスドラゴンワールド'});
  def('BT04/0083', {name: '剛竜 タラスク', type: 'monster', size: 2, pow: 7000, crit: 2, def: 6000, attr: ['ワイダーサカー', 'ドラゴン'], world: 'レジェンドワールド', cost: {gauge: 1}, text: ['■【コールコスト】ゲージ１を払う。']});
  def('BT04/0084', {name: '円卓の騎士 パーシヴァル', type: 'monster', size: 2, pow: 5000, crit: 3, def: 3000, attr: ['英雄', '騎士'], world: 'レジェンドワールド'});
  def('BT04/0085', {name: 'ゲアタース・カースドラゴン', type: 'monster', size: 1, pow: 3000, crit: 2, def: 3000, attr: ['ワイダーサカー', 'ドラゴン'], world: 'レジェンドワールド'});
  def('BT04/0086', {name: 'ゴルゴン三姉妹 ステンノー', type: 'monster', size: 1, pow: 3000, crit: 1, def: 6000, attr: ['オリンピア', 'ワイダーサカー'], world: 'レジェンドワールド'});
  def('BT04/0087', {name: '天馬 ペガサス', type: 'monster', size: 1, pow: 2000, crit: 2, def: 4000, attr: ['オリンピア', 'ワイダーサカー'], world: 'レジェンドワールド'});
  def('BT04/0097', {name: 'ブラックドラゴン デスハング', type: 'monster', size: 2, pow: 5000, crit: 3, def: 3000, attr: ['黒竜', '死', '深淵'], world: 'ダークネスドラゴンワールド'});
  def('BT04/0098', {name: 'デスルーラー アティヒマ', type: 'monster', size: 1, pow: 4000, crit: 1, def: 5000, attr: ['死', '深淵'], world: 'ダークネスドラゴンワールド'});
  def('BT04/0099', {name: 'ダークストーカー・ドラゴン', type: 'monster', size: 1, pow: 3000, crit: 2, def: 3000, attr: ['黒竜'], world: 'ダークネスドラゴンワールド'});
  def('BT04/0100', {name: 'ブラックドラゴン ニードルファング', type: 'monster', size: 1, pow: 3000, crit: 1, def: 6000, attr: ['黒竜', '死', '深淵'], world: 'ダークネスドラゴンワールド'});
  def('SS01/0001', {name: 'ドラムバンカー・ドラゴン “デュアルウィールド”', type: 'monster', size: 3, pow: 12000, crit: 4, def: 7000, attr: ['武装騎竜', '赤竜'], world: 'ドラゴンワールド', cost: {gauge: 3}, stackOn: 'ドラム', kw: ['貫通', 'ソウルガード'], text: ['■【コールコスト】ゲージ３を払い、このカードを君の場のカード名に「ドラム」を含むモンスターの上に重ねる。', '『貫通』『ソウルガード』']});
  def('SS01/0006', {name: 'レイドクロウ・ドラゴン', type: 'monster', size: 1, pow: 4000, crit: 1, def: 5000, attr: ['武装騎竜', '赤竜'], world: 'ドラゴンワールド'});
  def('SS01/0007', {name: 'ブレイドウイング・ドラゴン', type: 'monster', size: 1, pow: 2000, crit: 2, def: 2000, attr: ['武装騎竜', '赤竜'], world: 'ドラゴンワールド', kw: ['移動'], text: ['『移動』（お互いのアタックフェイズ開始時に、場のこのカードを空いている別のエリアに置いてよい）']});
  def('SS01/0017', {name: '竜剣 ドラゴブリーチ', type: 'item', pow: 5000, crit: 3, attr: ['ドラゴン', '武器'], world: 'ドラゴンワールド', cost: {gauge: 1, life: 1}, text: ['■【装備コスト】ゲージ１を払い、ライフ１を払う。']});
  def('SS01/0022', {name: '氷王 スルーズゲルミル', type: 'monster', size: 2, pow: 6000, crit: 3, def: 2000, attr: ['アースガルド', '水'], world: 'レジェンドワールド'});
  def('SS01/0025', {name: '邪竜 ニーズヘッグ', type: 'monster', size: 1, pow: 3000, crit: 1, def: 6000, attr: ['アースガルド'], world: 'レジェンドワールド'});
  def('TD07/0003', {name: '怒りの堕天使 ベレト', type: 'monster', size: 2, pow: 4000, crit: 3, def: 3000, attr: ['72柱'], world: 'マジックワールド'});
  def('TD07/0004', {name: '魔界デスメタル ヴァレファール', type: 'monster', size: 1, pow: 5000, crit: 1, def: 3000, attr: ['72柱'], world: 'マジックワールド'});
  def('TD07/0007', {name: '魔界戦士 ゼパル', type: 'monster', size: 1, pow: 2000, crit: 2, def: 3000, attr: ['72柱'], world: 'マジックワールド'});
  def('TD07/0008', {name: 'イベントプロデューサー・アイム', type: 'monster', size: 1, pow: 2000, crit: 1, def: 6000, attr: ['72柱'], world: 'マジックワールド'});
  def('BT05/0011', {name: '竜騎士 スパルタクス', type: 'monster', size: 3, pow: 9000, crit: 3, def: 5000, attr: ['竜騎士'], world: 'ドラゴンワールド', cost: {gauge: 3, soul: {from: 'field', max: 3, optional: true, filter: c => c.d.attr.includes('竜騎士')}}, kw: ['貫通', 'ソウルガード'], text: ['■【コールコスト】ゲージ３を払い、君の場の《竜騎士》３枚までをこのカードのソウルに入れる。', '『貫通』『ソウルガード』']});
  def('BT05/0019', {name: '電速忍者 イナズマ', type: 'monster', size: 2, pow: 4000, crit: 2, def: 3000, attr: ['忍者', '風'], world: 'カタナワールド', cost: {gauge: 1}, kw: ['2回攻撃'], text: ['■【コールコスト】ゲージ１を払う。', '『２回攻撃』（このカードは１ターンに１回、攻撃した後【スタンド】できる）']});
  def('BT05/0026', {name: 'ツヴァイハンダー・ドラゴン', type: 'monster', size: 2, pow: 4000, crit: 2, def: 4000, attr: ['武装騎竜', '白竜'], world: 'ドラゴンワールド', cost: {gauge: 1, soul: {from: 'deckTop', max: 1}}, kw: ['ソウルガード', '反撃'], text: ['■【コールコスト】ゲージ１を払い、君のデッキの上から１枚をこのカードのソウルに入れる。', '『ソウルガード』『反撃』']});
  def('BT05/0039', {name: '武神 大角', type: 'monster', size: 3, pow: 9000, crit: 3, def: 6000, attr: ['髑髏武者'], world: 'カタナワールド', cost: {gauge: 3, soul: {from: 'field', max: 2, optional: true, filter: c => c.d.attr.includes('髑髏武者')}}, kw: ['貫通', 'ソウルガード'], text: ['■【コールコスト】ゲージ３を払い、君の場の《髑髏武者》２枚までをこのカードのソウルに入れる。', '『貫通』『ソウルガード』']});
  def('BT05/0041', {name: '陽動攪乱 化け狢', type: 'monster', size: 1, pow: 1000, crit: 2, def: 2000, attr: ['髑髏武者'], world: 'カタナワールド', kw: ['移動'], text: ['『移動』（お互いのアタックフェイズ開始時に、場のこのカードを空いている別のエリアに置いてよい）']});
  def('BT05/0044', {name: '神斬魔人 天之尾羽張', type: 'monster', size: 3, pow: 8000, crit: 2, def: 8000, attr: ['黒騎士', '深淵'], world: 'ダークネスドラゴンワールド', cost: {gauge: 2}, kw: ['2回攻撃'], text: ['■【コールコスト】ゲージ２を払う。', '『２回攻撃』（このカードは１ターンに１回、攻撃した後【スタンド】できる）']});
  def('BT05/0056', {name: 'アルティメットソード・ドラゴン', type: 'monster', size: 2, pow: 6000, crit: 4, def: 1000, attr: ['武装騎竜', '赤竜'], world: 'ドラゴンワールド', cost: {gauge: 1, soul: {from: 'drop', max: 1, optional: true, filter: c => c.d.name === 'エクストリームソード・ドラゴン'}}, kw: ['ソウルガード'], text: ['■【コールコスト】ゲージ１を払い、君のドロップゾーンの「エクストリームソード・ドラゴン」１枚をこのカードのソウルに入れてよい。', '『ソウルガード』']});
  def('BT05/0062', {name: '57代目大魔術師マーリン 吐月雲竜', type: 'monster', size: 2, pow: 4000, crit: 4, def: 2000, attr: ['魔術師', '芸術'], world: 'マジックワールド', cost: {gauge: 1}, text: ['■【コールコスト】ゲージ１を払う。']});
  def('BT05/0075', {name: '魔弾の射手 ガスパール', type: 'monster', size: 0, pow: 3000, crit: 1, def: 2000, attr: ['黒騎士', '深淵'], world: 'ダークネスドラゴンワールド'});
  def('BT05/0090', {name: 'ベヒモスクレイモア・ドラゴン', type: 'monster', size: 3, pow: 7000, crit: 3, def: 8000, attr: ['武装騎竜', '赤竜'], world: 'ドラゴンワールド', cost: {gauge: 1}, text: ['■【コールコスト】ゲージ１を払う。']});
  def('BT05/0091', {name: '竜騎士 ハルトマン', type: 'monster', size: 2, pow: 5000, crit: 2, def: 5000, attr: ['竜騎士'], world: 'ドラゴンワールド', kw: ['移動'], text: ['『移動』（お互いのアタックフェイズ開始時に、場のこのカードを空いている別のエリアに置いてよい）']});
  def('BT05/0092', {name: '竜騎士 クレイジーホース', type: 'monster', size: 1, pow: 5000, crit: 2, def: 1000, attr: ['竜騎士'], world: 'ドラゴンワールド'});
  def('BT05/0094', {name: 'ダイヤモンドシールド・ドラゴン', type: 'monster', size: 1, pow: 4000, crit: 1, def: 7000, attr: ['武装騎竜', '緑竜'], world: 'ドラゴンワールド', cost: {gauge: 1}, text: ['■【コールコスト】ゲージ１を払う。']});
  def('BT05/0102', {name: 'ドラゴウィザード ミットシューラー', type: 'monster', size: 1, pow: 6000, crit: 1, def: 4000, attr: ['魔術師'], world: 'マジックワールド', cost: {gauge: 1}, text: ['■【コールコスト】ゲージ１を払う。']});
  def('BT05/0103', {name: '魔界学者 プルソン', type: 'monster', size: 1, pow: 6000, crit: 0, def: 5000, attr: ['72柱', '芸術'], world: 'マジックワールド'});
  def('BT05/0105', {name: '牙流忍者 牙鯱', type: 'monster', size: 3, pow: 8000, crit: 2, def: 7000, attr: ['忍者', '水'], world: 'カタナワールド', cost: {gauge: 2}, kw: ['2回攻撃'], text: ['■【コールコスト】ゲージ２を払う。', '『２回攻撃』（このカードは１ターンに１回、攻撃した後【スタンド】できる）']});
  def('BT05/0108', {name: '爆笑忍者 フグ丸', type: 'monster', size: 1, pow: 2000, crit: 1, def: 6000, attr: ['忍者', '水'], world: 'カタナワールド'});
  def('BT05/0112', {name: '魔剣士 デスストーム', type: 'monster', size: 2, pow: 7000, crit: 2, def: 7000, attr: ['黒騎士', '死', '深淵'], world: 'ダークネスドラゴンワールド', lifelink: 1, text: ['『ライフリンク１』（このカードが場から離れた時、君はライフリンクの数値分のダメージを受ける）']});
  def('BT05/0113', {name: 'デスルーラー スカル', type: 'monster', size: 2, pow: 7000, crit: 2, def: 4000, attr: ['死', '深淵'], world: 'ダークネスドラゴンワールド'});
  def('BT05/0115', {name: '黒曜の鬣 グリーヴァ', type: 'monster', size: 2, pow: 5000, crit: 2, def: 6000, attr: ['黒竜', '死'], world: 'ダークネスドラゴンワールド'});
  def('BT05/0116', {name: '煉獄騎士団 ブラッドアックス・ドラゴン', type: 'monster', size: 2, pow: 4000, crit: 3, def: 4000, attr: ['武装騎竜', '白竜'], world: 'ダークネスドラゴンワールド'});
  def('BT05/0117', {name: '黒騎士 ヘルレイピア', type: 'monster', size: 1, pow: 5000, crit: 2, def: 1000, attr: ['黒騎士', '深淵'], world: 'ダークネスドラゴンワールド'});
  def('BT05/0122', {name: '満たされぬ欲望 グリーディビーク', type: 'monster', size: 1, pow: 4000, crit: 2, def: 2000, attr: ['黒竜', '深淵'], world: 'ダークネスドラゴンワールド'});
  def('BT05/0123', {name: 'デスルーラー デスキューション', type: 'monster', size: 1, pow: 4000, crit: 1, def: 3000, attr: ['死', '深淵'], world: 'ダークネスドラゴンワールド', kw: ['移動'], text: ['『移動』（お互いのアタックフェイズ開始時に、場のこのカードを空いている別のエリアに置いてよい）']});
  def('BT05/0125', {name: 'デスルーラー アスフィクシア', type: 'monster', size: 1, pow: 2000, crit: 2, def: 4000, attr: ['死'], world: 'ダークネスドラゴンワールド'});
  def('BT05/0126', {name: 'デスルーラー ゲシュペンスト', type: 'monster', size: 0, pow: 2000, crit: 1, def: 3000, attr: ['死', '深淵'], world: 'ダークネスドラゴンワールド'});
  def('BT05/0131', {name: 'アクターナイツ・ストレングス', type: 'monster', size: 2, pow: 5000, crit: 1, def: 5000, attr: ['タロット'], world: 'ジェネリック'});
  def('BT05/0132', {name: 'アクターナイツ・タワー', type: 'monster', size: 1, pow: 5000, crit: 1, def: 1000, attr: ['タロット', '破壊'], world: 'ジェネリック'});
  def('ZD02/0001', {name: 'バルディッシュ・ドレイク', type: 'monster', size: 2, pow: 7000, crit: 3, def: 2000, attr: ['武装騎竜', '金竜'], world: 'ドラゴンワールド'});
  def('ZD02/0003', {name: 'ダマスカスアーマー・ドラゴン', type: 'monster', size: 2, pow: 6000, crit: 2, def: 6000, attr: ['武装騎竜', '赤竜'], world: 'ドラゴンワールド'});
  def('ZD02/0006', {name: 'スパイクショルダー・ドラゴン', type: 'monster', size: 1, pow: 3000, crit: 3, def: 2000, attr: ['武装騎竜', '緑竜'], world: 'ドラゴンワールド', cost: {gauge: 1}, text: ['■【コールコスト】ゲージ１を払う。']});
  def('ZD02/0007', {name: 'ブレイドウイング・ドラゴン', type: 'monster', size: 1, pow: 2000, crit: 2, def: 2000, attr: ['武装騎竜', '赤竜'], world: 'ドラゴンワールド', kw: ['移動'], text: ['『移動』（お互いのアタックフェイズ開始時に、場のこのカードを空いている別のエリアに置いてよい）']});
  def('ZD02/0014', {name: '竜剣 ドラゴブリーチ', type: 'item', pow: 5000, crit: 3, attr: ['ドラゴン', '武器'], world: 'ドラゴンワールド', cost: {gauge: 1, life: 1}, text: ['■【装備コスト】ゲージ１を払い、ライフ１を払う。']});
  def('PP01/0001', {name: '天藍騎竜 クリスタル・セイバー', type: 'monster', size: 3, pow: 6000, crit: 3, def: 6000, attr: ['武装騎竜', '青竜'], world: 'ドラゴンワールド', cost: {gauge: 2, soul: {from: 'deckTop', max: 1}}, kw: ['移動', 'ソウルガード'], text: ['■【コールコスト】ゲージ２を払い、君のデッキの上から１枚をこのカードのソウルに入れる。', '『移動』『ソウルガード』']});
  def('PP01/0003', {name: 'コリシュマルド・ドラゴン', type: 'monster', size: 2, pow: 5000, crit: 4, def: 3000, attr: ['武装騎竜', '緑竜'], world: 'ドラゴンワールド', cost: {life: 1}, text: ['■【コールコスト】ライフ１を払う。']});
  def('PP01/0005', {name: '竜騎士 セリム', type: 'monster', size: 1, pow: 4000, crit: 1, def: 3000, attr: ['竜騎士'], world: 'ドラゴンワールド', kw: ['貫通'], text: ['『貫通』（このカードの攻撃で相手センターのモンスターを破壊したら、相手にも打撃力分ダメージを与える）']});
  def('PP01/0007', {name: 'ヘビーアーマー・ドラゴン', type: 'monster', size: 1, pow: 0, crit: 2, def: 6000, attr: ['武装騎竜', '青竜'], world: 'ドラゴンワールド'});
  def('PP01/0010', {name: '蜂突竜 ギガビーラ', type: 'monster', size: 2, pow: 6000, crit: 2, def: 3000, attr: ['デュエルドラゴン'], world: 'デンジャーワールド', kw: ['貫通'], text: ['『貫通』（このカードの攻撃で相手センターのモンスターを破壊したら、相手にも打撃力分ダメージを与える）']});
  def('PP01/0017', {name: '突貫忍者 螺旋丸', type: 'monster', size: 2, pow: 8000, crit: 3, def: 1000, attr: ['忍者'], world: 'カタナワールド', cost: {gauge: 1}, text: ['■【コールコスト】ゲージ１を払う。']});
  def('PP01/0020', {name: '苔壁 不動亀', type: 'monster', size: 1, pow: 1000, crit: 2, def: 6000, attr: ['髑髏武者', '水'], world: 'カタナワールド', cost: {gauge: 1}, text: ['■【コールコスト】ゲージ１を払う。']});
  def('PP01/0024', {name: 'スカイドラゴン ジャベロット', type: 'monster', size: 1, pow: 1000, crit: 3, def: 1000, attr: ['ネイキッドドラゴン'], world: 'エンシェントワールド'});
  def('PP01/0030', {name: '氷岩竜 ジラント', type: 'monster', size: 1, pow: 5000, crit: 2, def: 1000, attr: ['ワイダーサカー'], world: 'レジェンドワールド'});
  def('PP01/0036', {name: '蔓延る悪心 ユベリウム', type: 'monster', size: 1, pow: 6000, crit: 1, def: 3000, attr: ['黒竜', '深淵'], world: 'ダークネスドラゴンワールド'});
  def('PP01/0041', {name: 'ジャックナイフ “アグレッサー”', type: 'monster', size: 2, pow: 8000, crit: 4, def: 5000, attr: ['武装騎竜', '緑竜'], world: 'ドラゴンワールド', cost: {gauge: 1}, stackOn: 'ジャックナイフ', kw: ['ソウルガード'], text: ['■【コールコスト】ゲージ１を払い、このカードを君の場のカード名に「ジャックナイフ」を含むモンスターの上に重ねる。', '『ソウルガード』（このカードが場から離れる場合、ソウル１枚を捨てて場に残せる）']});
  def('PP01/0044', {name: 'アーマナイト・デーモン', type: 'monster', size: 3, pow: 9000, crit: 3, def: 8000, attr: ['アーマナイト'], world: 'デンジャーワールド', cost: {gauge: 2, sacrifice: 1}, kw: ['2回攻撃'], text: ['■【コールコスト】君の場のモンスター１枚をドロップゾーンに置き、ゲージ２を払う。', '『２回攻撃』（このカードは１ターンに１回、攻撃した後【スタンド】できる）']});
  def('PP01/0045', {name: '格闘竜 デモンゴドル', type: 'monster', size: 2, pow: 5000, crit: 2, def: 3000, attr: ['デュエルドラゴン'], world: 'デンジャーワールド', cost: {gauge: 2, sacrifice: 1, soul: {from: 'deckTop', max: 2}}, kw: ['ソウルガード', '反撃'], text: ['■【コールコスト】君の場のモンスター１枚をドロップゾーンに置き、ゲージ２を払い、君のデッキの上から２枚をこのカードのソウルに入れる。', '『ソウルガード』『反撃』']});
  def('PR/0002', {name: 'ファランクス・ドラゴン', type: 'monster', size: 3, pow: 7000, crit: 4, def: 7000, attr: ['武装騎竜'], world: 'ドラゴンワールド', cost: {gauge: 2}, text: ['■【コールコスト】ゲージ２を払う。']});
  def('PR/0005', {name: '悪霊団長 キマリス', type: 'monster', size: 2, pow: 6000, crit: 2, def: 7000, attr: ['72柱', '芸術'], world: 'マジックワールド', cost: {gauge: 2}, text: ['■【コールコスト】ゲージ２を払う。']});
  def('PR/0006', {name: 'アーマナイト・レッドドラゴン', type: 'monster', size: 3, pow: 9000, crit: 4, def: 8000, attr: ['アーマナイト'], world: 'デンジャーワールド', cost: {gauge: 3}, text: ['■【コールコスト】ゲージ３を払う。']});
  def('PR/0020', {name: 'ブレイドアクス・ゲヴィッター・ドラゴン', type: 'monster', size: 2, pow: 6000, crit: 3, def: 5000, attr: ['武装騎竜', '青竜'], world: 'ドラゴンワールド', cost: {gauge: 1}, text: ['■【コールコスト】ゲージ１を払う。']});
  def('PR/0024', {name: 'アックスヘッド・ドラゴン', type: 'monster', size: 2, pow: 7000, crit: 3, def: 4000, attr: ['武装騎竜', '赤竜'], world: 'ドラゴンワールド', cost: {gauge: 1}, text: ['■【コールコスト】ゲージ１を払う。']});
  def('PR/0027', {name: '双刃竜 ダブルゼイス', type: 'monster', size: 2, pow: 5000, crit: 2, def: 6000, attr: ['デュエルドラゴン'], world: 'デンジャーワールド', cost: {gauge: 1}, kw: ['貫通'], text: ['■【コールコスト】ゲージ１を払う。', '『貫通』']});
  def('PR/0028', {name: 'アーマナイト・ウィスプ', type: 'monster', size: 0, pow: 1000, crit: 1, def: 4000, attr: ['アーマナイト', 'ゴースト'], world: 'デンジャーワールド'});
  def('PR/0030', {name: 'システミックソード・ドラゴン', type: 'monster', size: 3, pow: 6000, crit: 2, def: 6000, attr: ['武装騎竜', '金竜'], world: 'ドラゴンワールド', cost: {gauge: 2, soul: {from: 'hand', max: 1}}, kw: ['ソウルガード', '2回攻撃'], text: ['■【コールコスト】ゲージ２を払い、君の手札１枚をこのカードのソウルに入れる。', '『ソウルガード』『２回攻撃』']});
  def('PR/0034', {name: '悪魔プログラマー マルバス', type: 'monster', size: 3, pow: 7000, crit: 3, def: 6000, attr: ['72柱'], world: 'マジックワールド', cost: {gauge: 3}, kw: ['貫通'], text: ['■【コールコスト】ゲージ３を払う。', '『貫通』（このカードの攻撃で相手センターのモンスターを破壊したら、相手にも打撃力分ダメージを与える）']});
  def('PR/0035', {name: 'アーマナイト・ゴーレム', type: 'monster', size: 2, pow: 5000, crit: 2, def: 8000, attr: ['アーマナイト'], world: 'デンジャーワールド'});
  def('PR/0038', {name: 'アイアンフォートレス・ドラゴン', type: 'monster', size: 3, pow: 4000, crit: 3, def: 9000, attr: ['武装騎竜'], world: 'ドラゴンワールド', cost: {gauge: 2, soul: {from: 'deckTop', max: 1}}, kw: ['ソウルガード'], text: ['■【コールコスト】ゲージ２を払い、君のデッキの上から１枚をこのカードのソウルに入れる。', '『ソウルガード』（このカードが場から離れる場合、ソウル１枚を捨てて場に残せる）']});
  def('PR/0042', {name: 'バーニングランス・ドラゴン', type: 'monster', size: 1, pow: 4000, crit: 3, def: 3000, attr: ['武装騎竜', '赤竜'], world: 'ドラゴンワールド', cost: {gauge: 2}, text: ['■【コールコスト】ゲージ２を払う。']});
  def('PR/0051', {name: 'ジャックナイフ “１００００”', type: 'monster', size: 3, pow: 10000, crit: 3, def: 4000, attr: ['武装騎竜', '緑竜'], world: 'ドラゴンワールド', cost: {gauge: 2}, kw: ['貫通'], text: ['■【コールコスト】ゲージ２を払う。', '『貫通』']});
  def('PR/0056', {name: '魔王 ジョーカー・グルンワルド', type: 'monster', size: 2, pow: 5000, crit: 2, def: 5000, attr: ['Dエネミー', '魔王'], world: 'ダンジョンワールド', cost: {gauge: 1, soul: {from: 'deckTop', max: 1}}, kw: ['ソウルガード'], text: ['■【コールコスト】ゲージ１を払い、君のデッキの上から１枚をこのカードのソウルに入れる。', '『ソウルガード』']});
  def('PR/0061', {name: '鉄血竜 ガヴァルダイン', type: 'monster', size: 2, pow: 5000, crit: 2, def: 5000, attr: ['デュエルドラゴン'], world: 'デンジャーワールド', cost: {gauge: 2, soul: {from: 'deckTop', max: 1}}, kw: ['ソウルガード', '反撃'], text: ['■【コールコスト】ゲージ２を払い、君のデッキの上から１枚をソウルに入れる。', '『ソウルガード』『反撃』']});
  def('PR/0068', {name: '氷神の盾 スヴェル', type: 'item', pow: 0, crit: 1, def: 4000, attr: ['英雄', '盾'], world: 'レジェンドワールド'});
  def('PR/0107', {name: '煉獄騎士団 チェインソード・ドラゴン', type: 'monster', size: 1, pow: 4000, crit: 3, def: 3000, attr: ['武装騎竜', '白竜'], world: 'ダークネスドラゴンワールド', cost: {gauge: 2}, text: ['■【コールコスト】ゲージ２を払う。']});
  def('PR/0126', {name: 'オカダの竜剣 ドラゴブレイブ', type: 'item', pow: 5000, crit: 3, attr: ['ドラゴン', '武器'], world: 'ドラゴンワールド', cost: {gauge: 1, discard: 1}, text: ['■【装備コスト】手札１枚を捨て、ゲージ１を払う。']});
  def('PR/0167', {name: '超粒子 エアロ・ソウル', type: 'monster', size: 3, pow: 9000, crit: 3, def: 6000, attr: ['ネオドラゴン'], world: 'スタードラゴンワールド', cost: {gauge: 3, soul: {from: 'deckTop', max: 1}}, kw: ['移動', 'ソウルガード'], text: ['■【コールコスト】ゲージ３を払い、君のデッキの上から１枚をこのカードのソウルに入れる。', '『移動』『ソウルガード』']});
  // ===== ここまで（100より前の簡単なカード） =====

  // ===== 100より前のBT01の効果カード =====
  const isArmor = c => !!c && c.d.attr.includes('アーマナイト');
  def('BT01/0010', {name: 'デイ・オブ・ザ・ドラゴン', type: 'spell', attr: ['ドラゴン'], world: 'ドラゴンワールド', cost: {gauge: 1},
    text: ['■【使用コスト】ゲージ１を払う。', '■相手の場のモンスター全てを破壊する！そのターン中、君のモンスターは攻撃できない。'],
    can: p => G.phase === 'main' && monsters(foe(p)).length,
    play: async p => {
      // 公式Q388：ヴァイキングソード・ドラゴンがいる側のモンスターは、この効果で破壊されない
      if (!fieldCards(foe(p)).some(x => x.d.name === 'ヴァイキングソード・ドラゴン' && areaOf(x)))
        for (const c of [...monsters(foe(p))]) if (areaOf(c)) await destroy(c);
      p.noAttack = G.turnNo;
    }});
  def('BT01/0016', {name: 'ディアボリカル・ハーコー！', type: 'impact', attr: ['72柱'], world: 'マジックワールド', cost: {gauge: 3},
    text: ['■【使用コスト】ゲージ３を払う。', '■君のセンターに《72柱》がいるなら使える。', '■相手にダメージ３！'],
    can: p => G.phase === 'main' && p.field.center && p.field.center.d.attr.includes('72柱'),
    play: async p => { await damage(foe(p), 3); }});
  def('BT01/0019', {name: '豪雷ガ震撃', type: 'spell', attr: ['闘気'], world: 'デンジャーワールド', cost: {gauge: 2},
    text: ['■【使用コスト】ゲージ２を払う。', '■相手の場の防御力5000以下のモンスター全てを破壊する。'],
    can: p => G.phase === 'main' && monsters(foe(p)).some(c => val(c, 'def') <= 5000),
    play: async p => {
      for (const c of [...monsters(foe(p))]) if (areaOf(c) && val(c, 'def') <= 5000) await destroy(c);
    }});
  def('BT01/0020', {name: '覇気瞑想', type: 'spell', counter: true, attr: ['闘気'], world: 'デンジャーワールド',
    text: ['■【対抗】君のデッキの上から２枚をゲージに置く。'],
    play: p => { chargeTop(p, 2); }});
  def('BT01/0022', {name: 'ドラゴニック・デストロイ', type: 'spell', attr: ['ドラゴン'], world: 'ドラゴンワールド', cost: {gauge: 2},
    text: ['■【使用コスト】ゲージ２を払う。', '■相手の場のモンスター１枚を、破壊する！'],
    can: p => G.phase === 'main' && monsters(foe(p)).length,
    declare: p => pick(p, '破壊する相手のモンスターを選ぶ', monsters(foe(p))),
    play: async (p, c, t) => destroy(t)});
  def('BT01/0049', {name: 'ドラゴニック・ヒール', type: 'spell', attr: ['ドラゴン'], world: 'ドラゴンワールド',
    text: ['■君のライフを＋２する。'],
    can: p => G.phase === 'main',
    play: p => heal(p, 2)});
  def('BT01/0057', {name: 'トランスフレイム', type: 'spell', attr: ['魔力', '火力'], world: 'マジックワールド',
    text: ['■相手にダメージ１。'],
    can: p => G.phase === 'main',
    play: async p => { await damage(foe(p), 1); }});
  def('BT01/0064', {name: '装甲再利用', type: 'spell', attr: ['アーマナイト'], world: 'デンジャーワールド',
    text: ['■君のドロップゾーンの《アーマナイト》のモンスター１枚を手札に加える。'],
    can: p => G.phase === 'main' && p.drop.some(c => c.d.type === 'monster' && isArmor(c)),
    declare: p => pick(p, '手札に加える《アーマナイト》を選ぶ', p.drop.filter(c => c.d.type === 'monster' && isArmor(c))),
    play: async (p, c, t) => { if (!t) return; remove(p.drop, t); t.known = true; p.hand.push(t); log(`${p.name}：${t.d.name} を手札に加えた`); }});
  def('BT01/0070', {name: 'スキュア', type: 'spell', attr: ['チェス'], world: 'ジェネリック', cost: {gauge: 1},
    text: ['■【使用コスト】ゲージ１を払う。', '■場のサイズ１のモンスター１枚を破壊する！'],
    can: p => G.phase === 'main' && allMonsters().some(c => sizeOf(c) === 1),
    declare: p => pick(p, '破壊するサイズ１のモンスターを選ぶ', allMonsters().filter(c => sizeOf(c) === 1)),
    play: async (p, c, t) => destroy(t)});
  def('BT01/0089', {name: '暴竜 ザルガス', type: 'monster', size: 2, pow: 7000, crit: 3, def: 7000, attr: ['デュエルドラゴン'], world: 'デンジャーワールド',
    text: ['■君のドロップゾーンの《デュエルドラゴン》が４種類以上あるなら、コールできる。'],
    callCan: p => new Set(p.drop.filter(c => c.d.attr.includes('デュエルドラゴン')).map(c => c.d.name)).size >= 4});
  def('BT01/0094', {name: '天地撃滅斬', type: 'spell', attr: ['闘気', '破壊'], world: 'デンジャーワールド', cost: {gauge: 2},
    text: ['■【使用コスト】ゲージ２を払う。', '■君のセンターにモンスターがいないなら使える。', '■場のモンスター１枚を破壊する！'],
    can: p => G.phase === 'main' && !p.field.center && allMonsters().length,
    declare: p => pick(p, '破壊するモンスターを選ぶ', allMonsters()),
    play: async (p, c, t) => destroy(t)});
  def('BT01/0099', {name: 'ロイヤルフォーク', type: 'spell', attr: ['チェス'], world: 'ジェネリック', cost: {gauge: 2},
    text: ['■【使用コスト】ゲージ２を払う。', '■場のサイズ２のモンスター１枚を破壊する！'],
    can: p => G.phase === 'main' && allMonsters().some(c => sizeOf(c) === 2),
    declare: p => pick(p, '破壊するサイズ２のモンスターを選ぶ', allMonsters().filter(c => sizeOf(c) === 2)),
    play: async (p, c, t) => destroy(t)});
  def('BT01/0100', {name: 'デストラクション', type: 'spell', attr: ['土'], world: 'ジェネリック', cost: {discard: 1},
    text: ['■【使用コスト】手札１枚を捨てる。', '■場のアイテム１枚を破壊する。'],
    can: p => G.phase === 'main' && allField().some(x => x.d.type === 'item'),
    declare: p => pick(p, '破壊するアイテムを選ぶ', allField().filter(x => x.d.type === 'item')),
    play: async (p, c, t) => destroy(t)});
  def('BT01/0101', {name: 'ニュートラライズ', type: 'spell', attr: ['風'], world: 'ジェネリック', cost: {discard: 1},
    text: ['■【使用コスト】手札１枚を捨てる。', '■場の魔法１枚を破壊する。'],
    can: p => G.phase === 'main' && [...setSpells(p), ...setSpells(foe(p))].length,
    declare: p => pick(p, '破壊する魔法を選ぶ', [...setSpells(p), ...setSpells(foe(p))]),
    play: async (p, c, t) => destroy(t)});
  def('BT01/0102', {name: 'ポーンストーム', type: 'spell', counter: true, attr: ['チェス'], world: 'ジェネリック',
    text: ['■【対抗】バトルしているモンスター１枚を選び、このバトル中、攻撃力＋3000する。さらに、そのカードが《チェス》なら、このバトル中、攻撃力＋2000する。'],
    can: () => !!G.battle && battling().length > 0,
    declare: p => pick(p, '強化するバトル中のモンスターを選ぶ', battling()),
    play: async (p, c, t) => {
      if (!t) return;
      t.bm.pow = (t.bm.pow || 0) + 3000 + (t.d.attr.includes('チェス') ? 2000 : 0);
      log(`${t.d.name} を強化した`);
    }});

  // ----- BT01 その2：登場時・対抗・設置の効果 -----
  const belialOnEnter = async (p, c) => {
    const moved = [];
    for (const q of [p, foe(p)]) for (let k = 0; k < 3; k++) {
      const x = q.deck.shift();
      if (x) { q.drop.push(x); moved.push(x); }
    }
    log(`${p.name}：お互いのデッキの上から3枚をドロップに置いた`);
    if (moved.some(x => x.d.attr.includes('72柱')) && monsters(foe(p)).length) {
      const t = await pick(p, '破壊する相手のモンスターを選ぶ', monsters(foe(p)));
      if (t) await destroy(t);
    }
  };
  def('BT01/0004', {name: '反逆者 ベリアル', type: 'monster', size: 3, pow: 7000, crit: 2, def: 5000, attr: ['72柱'], world: 'マジックワールド', cost: {gauge: 3}, kw: ['2回攻撃'],
    text: ['■【コールコスト】ゲージ３を払う。', '■このカードが登場した時、お互いのデッキの上から３枚をドロップゾーンに置く。その中に《72柱》がある場合、相手の場のモンスター１枚を破壊する。', '『２回攻撃』'],
    onEnter: belialOnEnter});
  def('BT01/S003', {name: '反逆者 ベリアル', type: 'monster', size: 3, pow: 7000, crit: 2, def: 5000, attr: ['72柱'], world: 'マジックワールド', cost: {gauge: 3}, kw: ['2回攻撃'],
    text: ['■【コールコスト】ゲージ３を払う。', '■このカードが登場した時、お互いのデッキの上から３枚をドロップゾーンに置く。その中に《72柱》がある場合、相手の場のモンスター１枚を破壊する。', '『２回攻撃』'],
    onEnter: belialOnEnter});

  const beastAura = async (p, c) => {
    if (!['left', 'right'].includes(areaOf(c))) return;
    if (!p.gauge.length) return;
    if (!await ask(p, `${c.d.name}：ゲージ１を払ってライフを＋１する？`,
      [{label: '払う', value: true}, {label: '払わない', value: false}], false, c)) return;
    await pay(p, {gauge: 1});
    heal(p, 1);
  };
  def('BT01/0038', {name: '剣爪竜 ヴァルケン', type: 'monster', size: 1, pow: 5000, crit: 2, def: 1000, attr: ['デュエルドラゴン'], world: 'デンジャーワールド',
    text: ['■“ビーストオーラ”このカードがレフトかライトに登場した時、ゲージ１を払ってよい。払ったら、君のライフを＋１する。'],
    onEnter: beastAura});
  def('BT01/0062', {name: '草原竜 グラスランナー', type: 'monster', size: 1, pow: 4000, crit: 2, def: 2000, attr: ['デュエルドラゴン'], world: 'デンジャーワールド',
    text: ['■“ビーストオーラ”このカードがレフトかライトに登場した時、ゲージ１を払ってよい。払ったら、君のライフを＋１する。'],
    onEnter: beastAura});

  def('BT01/0023', {name: 'ナイトエナジー', type: 'spell', counter: true, attr: ['竜騎士', '強化'], world: 'ドラゴンワールド',
    text: ['■【対抗】バトルしている《竜騎士》１枚を選び、このバトル中、攻撃力＋3000、防御力＋3000し、さらに『反撃』を与える！'],
    can: () => !!G.battle && battling().some(c => c.d.attr.includes('竜騎士')),
    declare: p => pick(p, '強化する《竜騎士》を選ぶ', battling().filter(c => c.d.attr.includes('竜騎士'))),
    play: async (p, c, t) => {
      if (!t) return;
      t.bm.pow = (t.bm.pow || 0) + 3000;
      t.bm.def = (t.bm.def || 0) + 3000;
      (t.bm.kw ||= []).push('反撃');
    }});
  def('BT01/0072', {name: 'チェスエナジー', type: 'spell', counter: true, attr: ['チェス'], world: 'ジェネリック', cost: {gauge: 2},
    text: ['■【使用コスト】ゲージ２を払う。', '■【対抗】君の場のモンスター１枚を、そのターン中、攻撃力＋1000、防御力＋1000し、『反撃』を与える。さらに、そのカードが《チェス》なら、攻撃力＋3000、防御力＋3000する！'],
    can: () => !!G.battle && battling().length > 0,
    declare: p => pick(p, '強化するモンスターを選ぶ', battling()),
    play: async (p, c, t) => {
      if (!t) return;
      t.bm.pow = (t.bm.pow || 0) + 1000;
      t.bm.def = (t.bm.def || 0) + 1000;
      (t.bm.kw ||= []).push('反撃');
      if (t.d.attr.includes('チェス')) { t.bm.pow += 3000; t.bm.def += 3000; }
    }});

  def('BT01/0067', {name: '荒野の夜', type: 'spell', set: true, attr: ['闘気'], world: 'デンジャーワールド',
    text: ['『設置』（このカードは場に置いて使う）', '■【起動】ゲージ１を払ってよい。払ったら、君のライフを＋１する。この能力は１ターンに１回だけ使える。'],
    acts: (p, c) => p.used[c.uid] !== G.turnNo && p.gauge.length ? [{
      label: '【起動】ゲージ１を払ってライフ＋１',
      value: async () => {
        if (!areaOf(c) || p.used[c.uid] === G.turnNo) return;
        p.used[c.uid] = G.turnNo;
        await pay(p, {gauge: 1});
        heal(p, 1);
      }}] : []});

  def('BT01/0028', {name: '結界師 閃影', type: 'monster', size: 2, pow: 3000, crit: 2, def: 2000, attr: ['魔術師'], world: 'マジックワールド',
    text: ['■【対抗】【起動】相手ターンの攻撃中、場のこのカードをドロップゾーンに置いてよい。置いたら、その攻撃を無効化する。'],
    fieldCounter: {
      label: '攻撃を無効化（このカードをドロップ）',
      can: p => foeAttacking(p),
      run: async (p, c) => {
        if (areaOf(c)) { toDrop(c); log(`${c.d.name} をドロップに置いて攻撃を無効化`); }
        if (G.battle) G.battle.nullified = true;
      }}});

  def('BT01/0061', {name: 'ガンロッド ストラディバリウス', type: 'item', pow: 4000, crit: 1, attr: ['武器'], world: 'マジックワールド', cost: {gauge: 2},
    text: ['■【装備コスト】ゲージ２を払う。', '■【起動】このカードを【レスト】してよい。【レスト】したら、相手にダメージ１。さらに、君の場のモンスター１枚を、そのターン中、攻撃力＋3000する。'],
    acts: (p, c) => c.rest ? [] : [{
      label: '【起動】レストしてダメージ１＋モンスターを強化',
      value: async () => {
        if (!areaOf(c) || c.rest) return;
        c.rest = true;
        await damage(foe(p), 1);
        if (monsters(p).length) {
          const t = await pick(p, '攻撃力を＋3000するモンスターを選ぶ', monsters(p));
          if (t) { t.tm.pow = (t.tm.pow || 0) + 3000; log(`${t.d.name} の攻撃力＋3000`); }
        }
      }}]});

  def('BT01/0027', {name: '虚言者 フルフール', type: 'monster', size: 2, pow: 6000, crit: 2, def: 2000, attr: ['72柱'], world: 'マジックワールド', noHandReturn: true,
    text: ['■“陰謀着々”このカードが登場した時、君の手札から『設置』を持つ《マジックワールド》の魔法１枚を、【使用コスト】を払わず使ってよい。', '■このカードは場から手札に戻せない。'],
    onEnter: async (p, c) => {
      const cands = p.hand.filter(x => x.d.type === 'spell' && x.d.set && x.d.world === 'マジックワールド' && (!x.d.can || x.d.can(p, x)));
      if (!cands.length) return;
      if (!await ask(p, `${c.d.name}：手札の設置魔法を【使用コスト】を払わずに使う？`,
        [{label: '使う', value: true}, {label: '使わない', value: false}], false, c)) return;
      const x = await pick(p, '使う設置魔法を選ぶ', cands);
      if (x) await useCard(p, x, p.hand, {free: true});
    }});

  // ----- BT01 その3：設置カードと復活 -----
  def('BT01/0060', {name: 'ノイジィ・ダンスルーム', type: 'spell', set: true, attr: ['72柱', '召喚'], world: 'マジックワールド', cost: {gauge: 1},
    text: ['『設置』（このカードは場に置いて使う）', '■【使用コスト】ゲージ１を払う。', '■君の場の《72柱》全てを、攻撃力＋1000する。', '■【起動】ゲージ１を払ってよい。払ったら、君の場の《72柱》１枚を手札に戻す。この能力は１ターンに１回だけ使える。'],
    auraAll: (p, x) => x.d.attr.includes('72柱') ? {pow: 1000} : null,
    acts: (p, c) => p.used[c.uid] !== G.turnNo && p.gauge.length ? [{
      label: aimed(monsters(p).some(x => x.d.attr.includes('72柱')), '【起動】ゲージ１で《72柱》を手札に戻す'),
      value: async () => {
        if (!areaOf(c) || p.used[c.uid] === G.turnNo) return;
        const t = await pick(p, '手札に戻す《72柱》を選ぶ', monsters(p).filter(x => x.d.attr.includes('72柱')));
        p.used[c.uid] = G.turnNo;
        await pay(p, {gauge: 1});
        if (!t) return;
        toZone(t, p.hand);
        log(`${t.d.name} を手札に戻した`);
      }}] : []});
  def('BT01/0073', {name: '戦場の軍楽隊', type: 'spell', set: true, attr: ['火'], world: 'ジェネリック', cost: {gauge: 1},
    text: ['『設置』（このカードは場に置いて使う）', '■【使用コスト】ゲージ１を払う。', '■君の場のモンスター全てを、攻撃力＋1000する。'],
    auraAll: (p, x) => x.d.type === 'monster' ? {pow: 1000} : null});
  def('BT01/0051', {name: 'ツインアタック・タクティクス', type: 'spell', set: true, attr: ['ドラゴン', '竜騎士'], world: 'ドラゴンワールド', cost: {gauge: 1},
    text: ['『設置』（このカードは場に置いて使う）', '■【使用コスト】ゲージ１を払う。', '■相手の場のモンスターが連携攻撃によって破壊された時、相手にダメージ１。', '■「ツインアタック・タクティクス」は君の場に１枚だけ『設置』できる。'],
    can: p => !p.sets.some(x => x.id === 'BT01/0051'),
    onLinkKill: async p => { await damage(foe(p), 1); log('ツインアタック・タクティクス：ダメージ１'); }});
  def('BT01/0066', {name: '対決の掟', type: 'spell', set: true, attr: ['デュエルドラゴン'], world: 'デンジャーワールド', cost: {gauge: 1},
    text: ['『設置』（このカードは場に置いて使う）', '■【使用コスト】ゲージ１を払う。', '■相手は、君の《デュエルドラゴン》に対して連携攻撃する時、ゲージ２を払う。払わなければ、その攻撃を無効化する。', '■「対決の掟」は君の場に１枚だけ『設置』できる。'],
    can: p => !p.sets.some(x => x.id === 'BT01/0066'),
    linkTax: true});
  def('BT01/0032', {name: '聖櫃', type: 'spell', set: true, soulFaceDown: true, attr: ['創造'], world: 'マジックワールド', cost: {gauge: 2, soul: {from: 'deckTop', max: 2}},
    text: ['『設置』（このカードは場に置いて使う）', '■【使用コスト】ゲージ２を払い、君のデッキの上から２枚を裏向きでこのカードのソウルに入れる。', '■君のライフが０になるなら、このカードのソウル全てをドロップゾーンに置く。その中に魔法があるなら、君のライフは２になり、カード１枚を引く。その後、このカードをドロップゾーンに置く。'],
    reviveSet: async (p, s) => {
      const soul = s.soul.splice(0);
      for (const x of soul) p.drop.push(x);
      if (soul.some(x => x.d.type === 'spell')) {
        p.life = 2;
        draw(p, 1);
        log(`${p.name} のライフは2になった！`);
      }
    }});
  def('BT01/0025', {name: '竜の封印', type: 'spell', set: true, soulFaceDown: true, counterAct: true, attr: ['ドラゴン'], world: 'ドラゴンワールド', cost: {soul: {from: 'deckTop', max: 3}},
    text: ['『設置』（このカードは場に置いて使う）', '■【使用コスト】君のデッキの上から３枚を裏向きでこのカードのソウルに入れる。', '■【対抗】【起動】君がライフ３以下なら、このカードのソウル全てを公開してよい。公開したら、このカードのソウルの中から《武装騎竜》のモンスター１枚までを選び、【コールコスト】を払って、コールし、残りのソウル全てをドロップゾーンに置く。その後、このカードをドロップゾーンに置く。'],
    // 公式Q433：ソウルが空でも起動を宣言できる（公開するソウルがなく効果は解決しない）
    acts: (p, c) => p.life <= 3 ? [{
      label: '【対抗】【起動】ソウルから《武装騎竜》をコール',
      value: async () => {
        if (!areaOf(c) || p.life > 3) return;
        if (!c.soul.length) { log(`${c.d.name}：公開するソウルがない`); return; }
        const cands = c.soul.filter(x => x.d.type === 'monster' && x.d.attr.includes('武装騎竜') && canPay(p, x.d.cost, x));
        const t = cands.length ? await pick(p, 'コールする《武装騎竜》を選ぶ', cands, true) : null;
        const area = t ? await askCallArea(p, t) : null;
        if (t && area) await call(p, t, area, false, c.soul, {noRespond: true});
        for (const x of c.soul.splice(0)) p.drop.push(x);
        toDrop(c);
      }}] : []});

  // ----- BT01 その4：対抗と必殺技 -----
  def('BT01/0030', {name: 'ゴー・トゥ・ヘル!!', type: 'spell', counter: true, attr: ['カウンター', '召喚'], world: 'マジックワールド', cost: {gauge: 2},
    text: ['■【使用コスト】ゲージ２を払う。', '■【対抗】相手がサイズ２以下のモンスターをコールした時に使える。', '■そのコールを無効化する。（無効化されたカードは登場せず、効果も処理せず、ドロップゾーンに置く）'],
    // 公式Q448：コール宣言時は印刷されたサイズで判定する（場に出た後のサイズ軽減は見ない）
    can: p => !!G.callResp && G.callResp.by === foe(p) && G.callResp.card && (G.callResp.card.d.size || 0) <= 2,
    play: p => { if (G.callResp) G.callResp.negated = true; }});

  def('BT01/0040', {name: '双掌断頭台', type: 'spell', counter: true, attr: ['闘気', '破壊'], world: 'デンジャーワールド', cost: {gauge: 1},
    text: ['■【使用コスト】ゲージ１を払う。', '■相手が《武器》で君を攻撃している攻撃中に使える。', '■【対抗】相手の場の《武器》１枚を破壊する！さらに、君の場に《武器》があるなら、相手とジャンケンする。君がジャンケンに勝ったら、君の《武器》１枚の打撃力分のダメージを相手に与える!!'],
    can: p => foeAttacking(p) && !!G.battle && G.battle.atk.some(c => c.d.type === 'item' && c.d.attr.includes('武器')),
    play: async p => {
      const w = foe(p).field.item;
      if (w) await destroy(w);
      if (p.field.item) {
        let win = false;
        do { win = await janken(p); } while (G.jankenTie && !G.over);
        if (win) await damage(foe(p), val(p.field.item, 'crit'));
      }
    }});

  def('BT01/0058', {name: 'クイックサモン', type: 'spell', counter: true, attr: ['召喚'], world: 'マジックワールド',
    text: ['■相手ターンの攻撃中に使える。', '■【対抗】君の手札のモンスター１枚を、【コールコスト】を払ってコールし、このバトル中、『反撃』を与え、その攻撃の対象を、そのモンスターに変更する。'],
    can: p => foeAttacking(p) && p.hand.some(c => c.d.type === 'monster' && canPay(p, c.d.cost, c) && (!c.d.callCan || c.d.callCan(p, c))),
    declare: p => pick(p, 'コールするモンスターを選ぶ', p.hand.filter(c => c.d.type === 'monster' && canPay(p, c.d.cost, c) && (!c.d.callCan || c.d.callCan(p, c)))),
    play: async (p, c, t) => {
      if (!t) return;
      const area = await askCallArea(p, t);
      if (!area) return;
      await call(p, t, area, false, p.hand, {noRespond: true});
      if (areaOf(t)) {
        (t.bm.kw ||= []).push('反撃');
        if (G.battle) { G.battle.target = t; log(`${t.d.name} が攻撃の対象になった`); }
      }
    }});

  def('BT01/0065', {name: '闘魂合身', type: 'spell', counter: true, attr: ['闘気'], world: 'デンジャーワールド',
    text: ['■【対抗】君の場のモンスター１枚を選び、そのターン中、そのモンスターの攻撃力か防御力を、君の場の《武器》１枚の攻撃力分増やし、『反撃』を与える！'],
    can: p => !!G.battle && monsters(p).length > 0 && isWeapon(p.field.item),
    declare: async p => {
      const t = await pick(p, '強化するモンスターを選ぶ', monsters(p));
      if (!t) return null;
      const mode = await ask(p, '攻撃力と防御力のどちらを増やす？', [{label: '攻撃力', value: 'pow'}, {label: '防御力', value: 'def'}], false, t);
      return {t, mode};
    },
    play: async (p, c, sel) => {
      if (!sel || !sel.t || !areaOf(sel.t) || !p.field.item) return;
      const n = val(p.field.item, 'pow');
      sel.t.tm[sel.mode] = (sel.t.tm[sel.mode] || 0) + n;
      (sel.t.tm.kw ||= []).push('反撃');
      log(`${sel.t.d.name} の${sel.mode === 'pow' ? '攻撃力' : '防御力'}＋${n}`);
    }});

  def('BT01/0074', {name: 'チェック・メイト', type: 'impact', attr: ['チェス'], world: 'ジェネリック',
    text: ['■君のセンターにモンスターがいなくて、君のドロップゾーンに《チェス》が５種類以上あり、相手がライフ４以下なら使える。', '■【スタンド】している君の場の《チェス》のモンスター１枚で攻撃する。その攻撃で、相手にダメージを与えたなら、君はゲームに勝利する。'],
    can: p => G.phase === 'final' && !p.field.center && foe(p).life <= 4
      && new Set(p.drop.filter(x => x.d.attr.includes('チェス')).map(x => x.d.name)).size >= 5
      && monsters(p).some(x => x.d.attr.includes('チェス') && !x.rest),
    declare: p => pick(p, '攻撃する《チェス》を選ぶ', monsters(p).filter(x => x.d.attr.includes('チェス') && !x.rest)),
    play: async (p, c, t) => {
      if (!t) return;
      const life = foe(p).life;
      await attack([t], await chooseTarget(p));
      if (foe(p).life < life) {
        foe(p).lost = true;
        log('チェック・メイト！');
        check();
      }
    }});

  // ===== BT02のカード =====
  const destroyAllFoe = async p => {
    for (const c of [...monsters(foe(p))]) if (areaOf(c)) await destroy(c);
  };
  const returnMine = p => { for (const c of [...monsters(p)]) if (areaOf(c)) toZone(c, p.hand); };

  def('BT02/0001', {name: '超武装騎竜 ガルバニックフェザー・ドラゴン', type: 'monster', size: 3, pow: 6000, crit: 2, def: 6000, attr: ['武装騎竜', '赤竜'], world: 'ドラゴンワールド', cost: {gauge: 2},
    text: ['■【コールコスト】ゲージ２を払う。', '■“ガルバニックチャージ”このカードが攻撃した時、君のデッキの上から１枚をゲージに置く。', '■【起動】“ガルバニックサンダー”ゲージ２を払ってよい。払ったら、相手にダメージ２。この能力は１ターンに１回だけ使える。'],
    onAttack: async p => chargeTop(p, 1),
    acts: (p, c) => p.used[c.uid] !== G.turnNo && p.gauge.length >= 2 ? [{
      label: '【起動】ガルバニックサンダー（ゲージ２で２ダメージ）',
      value: async () => { if (!areaOf(c) || p.used[c.uid] === G.turnNo) return; p.used[c.uid] = G.turnNo; await pay(p, {gauge: 2}); await damage(foe(p), 2); }}] : []});

  def('BT02/0004', {name: '帝王竜 ガエル・カーン', type: 'monster', size: 3, pow: 10000, crit: 4, def: 10000, attr: ['デュエルドラゴン'], world: 'デンジャーワールド', cost: {gauge: 2, sacrifice: 2},
    text: ['■【コールコスト】君の場のモンスター２枚をドロップゾーンに置き、ゲージ２を払う。', '■“王の一喝”このカードが登場した時、相手の場のモンスター全てを破壊する！'],
    onEnter: async p => { await destroyAllFoe(p); }});

  def('BT02/0010', {name: 'エミグレッテ・ドラゴン', type: 'monster', size: 2, pow: 2000, crit: 3, def: 5000, attr: ['武装騎竜', '赤竜'], world: 'ドラゴンワールド',
    text: ['■“ダブルループ” このカードの攻撃で、相手のモンスターを破壊した時、そのターン中、このカードは『２回攻撃』を得る。'],
    onDestroyHit: async (p, c) => { (c.tm.kw ||= []).push('2回攻撃'); log(`${c.d.name} は『2回攻撃』を得た`); }});

  def('BT02/0015', {name: '殲滅忍者 斬撃阿修羅丸', type: 'monster', size: 3, pow: 6000, crit: 3, def: 4000, attr: ['忍者', '火'], world: 'カタナワールド',
    text: ['■【起動】“忍法阿修羅爆炎”ライフ１を払ってよい。払ったら、君の手札全てを捨て、相手の場のモンスター全てを破壊する。この能力は１ターンに１回だけ使える。'],
    acts: (p, c) => p.used[c.uid] !== G.turnNo && p.life > 1 ? [{
      label: '【起動】阿修羅爆炎（ライフ１・手札を捨てて全破壊）',
      value: async () => {
        if (!areaOf(c) || p.used[c.uid] === G.turnNo) return;
        if (!await ask(p, `${c.d.name}：ライフ１を払って手札を全て捨て、相手のモンスターを全て破壊する？`,
          [{label: '使う', value: true}, {label: 'やめる', value: false}], false, c)) return;
        p.used[c.uid] = G.turnNo;
        payLife(p, 1);
        for (const x of [...p.hand]) await discardHand(p, x);
        await destroyAllFoe(p);
      }}] : []});

  def('BT02/0021', {name: 'サイキックナイフ・ドラゴン', type: 'monster', size: 1, pow: 3000, crit: 1, def: 4000, attr: ['武装騎竜', '白竜'], world: 'ドラゴンワールド',
    text: ['■【起動】“サイコダガー”このカードを【レスト】してよい。【レスト】したら、場の防御力4000以下のモンスター１枚を破壊する！'],
    acts: (p, c) => !c.rest ? [{
      label: aimed(allMonsters().some(x => val(x, 'def') <= 4000), '【起動】サイコダガー（レストして防御力4000以下を破壊）'),
      declare: p => pick(p, '破壊するモンスターを選ぶ', allMonsters().filter(x => val(x, 'def') <= 4000)),
      pay: async (p, c) => { if (!areaOf(c)) return false; c.rest = true; },
      value: async (p, c, t) => { if (t) await destroy(t); }}] : []});

  def('BT02/0022', {name: 'ドラゴニック・パラトルーパー', type: 'spell', counter: true, attr: ['移動', '白竜'], world: 'ドラゴンワールド',
    text: ['■相手のモンスターの攻撃中に使える。', '■【対抗】君の手札の《武装騎竜》１枚を、【コールコスト】を払ってコールし、その攻撃の対象を、そのモンスターに変更する。'],
    can: p => foeAttacking(p) && p.hand.some(c => c.d.type === 'monster' && c.d.attr.includes('武装騎竜') && canPay(p, costOf(p, c), c)),
    declare: p => pick(p, 'コールする《武装騎竜》を選ぶ', p.hand.filter(c => c.d.type === 'monster' && c.d.attr.includes('武装騎竜') && canPay(p, costOf(p, c), c))),
    play: async (p, c, t) => {
      if (!t) return;
      const area = await askCallArea(p, t);
      if (!area) return;
      await call(p, t, area, false, p.hand, {noRespond: true});
      if (areaOf(t) && G.battle) { G.battle.target = t; log(`${t.d.name} が攻撃の対象になった`); }
    }});

  def('BT02/0031', {name: '破魔震脚', type: 'spell', attr: ['闘気', '破壊'], world: 'デンジャーワールド', cost: {gauge: 2},
    text: ['■【使用コスト】ゲージ２を払う。', '■相手の場のアイテムか魔法１枚を破壊する！'],
    can: p => G.phase === 'main' && allField().some(x => x.d.type !== 'monster'),
    declare: p => pick(p, '破壊するアイテムか魔法を選ぶ', allField().filter(x => x.d.type !== 'monster')),
    play: async (p, c, t) => { if (t) await destroy(t); }});

  def('BT02/0032', {name: 'アーマナイト・フォーメーション', type: 'spell', set: true, attr: ['アーマナイト'], world: 'デンジャーワールド', cost: {gauge: 1},
    text: ['『設置』（このカードは場に置いて使う）', '■【使用コスト】ゲージ１を払う。', '■君の場の《アーマナイト》のモンスターを攻撃力＋1000、防御力＋1000！'],
    auraAll: (p, x) => isArmor(x) ? {pow: 1000, def: 1000} : null});

  def('BT02/0034', {name: '閃撃 病蛇', type: 'monster', size: 2, pow: 5000, crit: 2, def: 1000, attr: ['髑髏武者', '闇'], world: 'カタナワールド', dieAtTurnEnd: true,
    text: ['■“毒蛇閃撃”このカードが登場した時、相手の場のサイズ１以下のモンスター１枚を破壊する。', '■ターン終了時、このカードを破壊する。'],
    when: {onEnter: p => monsters(foe(p)).some(c => sizeOf(c) <= 1)},
    onEnter: async p => { const t = await pick(p, '破壊するサイズ１以下のモンスターを選ぶ', monsters(foe(p)).filter(c => sizeOf(c) <= 1)); if (t) await destroy(t); }});

  def('BT02/0040', {name: '天下五剣 三日月宗近', type: 'item', pow: 5000, crit: 2, attr: ['日本刀', '武器'], world: 'カタナワールド', kw: ['貫通'], dieAtTurnEnd: true,
    text: ['■ターン終了時、このカードを破壊する。', '『貫通』']});

  def('BT02/0043', {name: 'アクターナイツ・ザ・ワールド', type: 'monster', size: 3, pow: 5000, crit: 2, def: 5000, attr: ['タロット'], world: 'ジェネリック', cost: {gauge: 1},
    text: ['■【コールコスト】ゲージ１を払う。', '■【起動】“完全なる支配”ゲージ３を払い、君の手札の「アクターナイツ・ザ・フール」１枚と、君のドロップゾーンの「アクターナイツ・ザ・フール」１枚をデッキの下に置いてよい。置いたら、このターンの次のターンは君のターンになる。'],
    acts: (p, c) => p.gauge.length >= 3 && p.hand.some(x => x.d.name === 'アクターナイツ・ザ・フール') && p.drop.some(x => x.d.name === 'アクターナイツ・ザ・フール') ? [{
      label: '【起動】完全なる支配（次のターンも自分）',
      value: async () => {
        if (!areaOf(c)) return;
        await pay(p, {gauge: 3});
        const h = p.hand.find(x => x.d.name === 'アクターナイツ・ザ・フール');
        const d = p.drop.find(x => x.d.name === 'アクターナイツ・ザ・フール');
        if (h) { remove(p.hand, h); p.deck.push(h); }
        if (d) { remove(p.drop, d); p.deck.push(d); }
        G.extraTurn = p.i;
        log('このターンの次のターンも君のターンになる');
      }}] : []});

  def('BT02/0046', {name: '竜騎士 リョウマ', type: 'monster', size: 1, pow: 4000, crit: 2, def: 3000, attr: ['竜騎士', '武士'], world: 'ドラゴンワールド', cost: {gauge: 1},
    text: ['■【コールコスト】ゲージ１を払う。', '■“時代の風”このカードが登場した時、君の場の「竜騎士 リョウマ」以外のモンスター１枚を手札に戻してもよい。'],
    when: {onEnter: p => monsters(p).some(x => x.d.name !== '竜騎士 リョウマ')},
    onEnter: async (p, c) => {
      const t = await pick(p, '手札に戻すモンスターを選ぶ', monsters(p).filter(x => x !== c), true);
      if (t) { toZone(t, p.hand); log(`${t.d.name} を手札に戻した`); }
    }});

  def('BT02/0047', {name: 'ドラゴンシールド 白竜の盾', type: 'spell', counter: true, attr: ['白竜', '防御'], world: 'ドラゴンワールド',
    text: ['■【対抗】そのターン中、次に君に与えられるダメージを２減らす。'],
    can: p => !!timing && timing.kind === 'damage' && timing.phase === 'before' && timing.p === p,
    play: p => { p.damageCut = {n: 2, token: timing?.token || ++shieldSeq}; log(`${p.name}：白竜の盾で次のダメージを２減らす`); }});

  def('BT02/0049', {name: '伊達男 シトリー', type: 'monster', size: 2, pow: 4000, crit: 2, def: 3000, attr: ['72柱'], world: 'マジックワールド',
    text: ['■“当たって砕けろ”このカードが登場した時、君のデッキの上から１枚を公開する。', '公開したカードが魔法カードなら、【使用コスト】を払わず使ってよい。使わないなら、または公開したカードが魔法でないなら、公開したカードをデッキの１番下に置く。'],
    when: {onEnter: p => p.deck.length},
    onEnter: async p => {
      const x = p.deck[0];
      if (!x) return;
      log(`${p.name}：${x.d.name} を公開した`);
      if (x.d.type === 'spell' && await ask(p, `${x.d.name} を【使用コスト】を払わずに使う？`,
        [{label: '使う', value: true}, {label: '使わない', value: false}], false, x)) {
        p.deck.shift();
        await useCard(p, x, p.deck, {free: true});
      } else {
        p.deck.push(p.deck.shift());
        log(`${x.d.name} をデッキの一番下に置いた`);
      }
    }});

  def('BT02/0051', {name: '魔界コンピューター ヴァッサゴー', type: 'monster', size: 1, pow: 3000, crit: 1, def: 3000, attr: ['72柱'], world: 'マジックワールド', noHandReturn: true,
    text: ['■“悪魔的検索術”このカードが登場した時、君の手札１枚を捨ててよい。捨てたら、カード１枚を引く。', '■このカードは場から手札に戻せない。'],
    when: {onEnter: p => p.hand.length},
    onEnter: async p => {
      if (!await ask(p, '手札１枚を捨てて１枚引く？', [{label: '捨てる', value: true}, {label: '捨てない', value: false}], false)) return;
      const x = await pick(p, '捨てる手札を選ぶ', p.hand);
      if (x) { await discardHand(p, x); draw(p, 1); }
    }});

  def('BT02/0052', {name: 'ド・ガイタ・クラッシュナックル！', type: 'impact', attr: ['火力'], world: 'マジックワールド', cost: {gauge: 3},
    text: ['■【使用コスト】ゲージ３を払う。', '■君の場に《魔術師》がいるなら使える。', '■相手の場のモンスター全てを破壊するか、相手にダメージ２！'],
    can: p => G.phase === 'final' && fieldCards(p).some(c => c.d.attr.includes('魔術師')),
    declare: p => ask(p, 'どちらを行う？', [{label: '相手のモンスターを全て破壊', value: 'destroy'}, {label: '相手にダメージ２', value: 'damage'}]),
    play: async (p, c, mode) => { if (mode === 'destroy') await destroyAllFoe(p); else await damage(foe(p), 2); }});

  def('BT02/0053', {name: 'ホーリー・モーリィ！', type: 'spell', attr: ['魔力', '移動'], world: 'マジックワールド', cost: {gauge: 1},
    text: ['■【使用コスト】ゲージ１を払う。', '■相手のセンターのサイズ２以下のモンスターを、空いているレフトかライトに移動させる！'],
    can: p => G.phase === 'main' && foe(p).field.center && sizeOf(foe(p).field.center) <= 2
      && ['left', 'right'].some(a => !foe(p).field[a]),
    declare: async p => {
      const o = foe(p), t = o.field.center;
      const free = ['left', 'right'].filter(a => !o.field[a]);
      const a = free.length === 1 ? free[0] : await ask(p, 'どちらに移動させる？', free.map(x => ({label: AN[x], value: x, target: {area: x, owner: o.i}})));
      return { t, a };
    },
    play: async (p, c, sel) => {
      if (!sel || !sel.t) return;
      const o = foe(p);
      if (o.field.center === sel.t && !o.field[sel.a]) {
        o.field.center = null; o.field[sel.a] = sel.t;
        log(`${sel.t.d.name} を${AN[sel.a]}へ移動させた`);
      }
    }});

  def('BT02/0055', {name: 'バスティン・キャップス', type: 'spell', counter: true, attr: ['破壊'], world: 'マジックワールド', cost: {gauge: 4},
    text: ['■【使用コスト】ゲージ４を払う。', '■【対抗】場のカード１枚を破壊する！'],
    can: () => allField().length > 0,
    declare: p => pick(p, '破壊する場のカードを選ぶ', allField()),
    play: async (p, c, t) => { if (t) await destroy(t); }});

  def('BT02/0058', {name: 'アーマナイト・ウォールリザード', type: 'monster', size: 2, pow: 3000, crit: 3, def: 3000, attr: ['アーマナイト'], world: 'デンジャーワールド', cost: {gauge: 1},
    text: ['■【コールコスト】ゲージ１を払う。', '■【対抗】【起動】相手ターンの攻撃中、場のこのカードをドロップゾーンに置いてよい。置いたら、そのターン中、次に君に与えられるダメージを２減らす。'],
    fieldCounter: {
      label: '攻撃中にドロップして次のダメージを２減らす',
      can: p => foeAttacking(p),
      run: async (p, c) => {
        if (areaOf(c)) { toDrop(c); log(`${c.d.name} をドロップに置いた`); }
        p.damageCut = {n: 2, token: timing?.token || ++shieldSeq};
      }}});

  def('BT02/0062', {name: 'アイテム爆砕の術', type: 'spell', counter: true, attr: ['忍法'], world: 'カタナワールド', cost: {gauge: 2},
    text: ['■【使用コスト】ゲージ２を払う。', '■【対抗】場のアイテム１枚を破壊する。'],
    can: () => allField().some(x => x.d.type === 'item'),
    declare: p => pick(p, '破壊するアイテムを選ぶ', allField().filter(x => x.d.type === 'item')),
    play: async (p, c, t) => { if (t) await destroy(t); }});

  def('BT02/0065', {name: '流星十字手裏剣 右打ち', type: 'spell', counter: true, attr: ['忍法'], world: 'カタナワールド', cost: {gauge: 1},
    text: ['■【使用コスト】ゲージ１を払う。', '■相手のモンスターが君のライトのモンスターを攻撃した時に使える。', '■【対抗】その攻撃を無効化し、相手の場のモンスター全てを破壊する！'],
    can: p => foeAttacking(p) && !!G.battle && G.battle.declared && G.battle.declared !== 'fighter' && areaOf(G.battle.declared) === 'right',
    play: async p => { if (G.battle) G.battle.nullified = true; await destroyAllFoe(p); }});
  def('BT02/0066', {name: '旋風風車手裏剣 逆打ち', type: 'spell', counter: true, attr: ['忍法'], world: 'カタナワールド', cost: {gauge: 1},
    text: ['■【使用コスト】ゲージ１を払う。', '■相手のモンスターが君のレフトのモンスターを攻撃した時に使える。', '■【対抗】その攻撃を無効化し、相手の場のモンスター全てを破壊する！'],
    can: p => foeAttacking(p) && !!G.battle && G.battle.declared && G.battle.declared !== 'fighter' && areaOf(G.battle.declared) === 'left',
    play: async p => { if (G.battle) G.battle.nullified = true; await destroyAllFoe(p); }});

  def('BT02/0068', {name: '鬼道 紫炎烈火', type: 'spell', counter: true, attr: ['鬼道', '火'], world: 'カタナワールド',
    text: ['■【対抗】バトルしている《髑髏武者》１枚を選び、このバトル中、攻撃力＋3000、防御力＋3000し、『反撃』を与える！'],
    can: () => !!G.battle && battling().some(c => c.d.attr.includes('髑髏武者')),
    declare: p => pick(p, '強化する《髑髏武者》を選ぶ', battling().filter(c => c.d.attr.includes('髑髏武者'))),
    play: async (p, c, t) => {
      if (!t) return;
      t.bm.pow = (t.bm.pow || 0) + 3000; t.bm.def = (t.bm.def || 0) + 3000;
      (t.bm.kw ||= []).push('反撃');
    }});

  def('BT02/0071', {name: 'アクターナイツ・ザ・マジシャン', type: 'monster', size: 1, pow: 1000, crit: 1, def: 1000, attr: ['タロット', '魔術師'], world: 'ジェネリック',
    text: ['■このカードが破壊された時、ゲージ１を払ってよい。払ったら、カード１枚を引く！'],
    onDestroyedAny: async (p, c) => {
      if (p.gauge.length && await ask(p, `${c.d.name}：ゲージ１を払って１枚引く？`, [{label: '払う', value: true}, {label: '払わない', value: false}], false, c)) {
        await pay(p, {gauge: 1}); draw(p, 1);
      }
    }});

  def('BT02/0072', {name: '愚か者が荒野を目指す', type: 'spell', attr: ['タロット'], world: 'ジェネリック',
    text: ['■君のライフが５以下なら使える。', '■君のデッキの上から１枚をゲージに置き、君のライフを＋１する。'],
    can: p => G.phase === 'main' && p.life <= 5,
    play: p => { chargeTop(p, 1); heal(p, 1); }});

  def('BT02/0074', {name: 'バーニング・ボウ', type: 'item', pow: 2000, crit: 1, attr: ['武器', '火'], world: 'ジェネリック', cost: {gauge: 2}, attackWithCenter: true,
    text: ['■【装備コスト】ゲージ２を払う。', '■このカードは、君のセンターにモンスターがいても攻撃できる。']});

  def('BT02/0078', {name: 'フォースリターン', type: 'spell', attr: ['ドラゴン'], world: 'ドラゴンワールド',
    text: ['■君の場のモンスター全てを手札に戻し、君のライフを＋１する。「フォースリターン」は１ターンに１回だけ使える。'],
    can: p => G.phase === 'main' && p.used.freturn !== G.turnNo && monsters(p).length,
    play: p => { p.used.freturn = G.turnNo; returnMine(p); heal(p, 1); }});

  def('BT02/0082', {name: '黒剣の魔剣士 ジェイス・アルディース', type: 'monster', size: 1, pow: 5000, crit: 1, def: 5000, attr: ['魔術師'], world: 'マジックワールド', cost: {life: 1},
    text: ['■【コールコスト】ライフ１を払う。', '■【起動】“フェイタルリッパー”ゲージ１を払ってよい。払ったら、そのターン中、このカードの攻撃力＋3000！'],
    acts: (p, c) => p.used[c.uid] !== G.turnNo && p.gauge.length ? [{
      label: '【起動】フェイタルリッパー（ゲージ１で攻撃力＋3000）',
      value: async () => { if (!areaOf(c) || p.used[c.uid] === G.turnNo) return; p.used[c.uid] = G.turnNo; await pay(p, {gauge: 1}); c.tm.pow = (c.tm.pow || 0) + 3000; }}] : []});

  def('BT02/0084', {name: 'ガンロッド マーティル', type: 'item', pow: 2000, crit: 1, attr: ['武器'], world: 'マジックワールド',
    text: ['■【起動】“エーテルブースト”このカードを【レスト】してよい。【レスト】したら、そのターン中、君の場のモンスター１枚の攻撃力＋3000！'],
    acts: (p, c) => !c.rest ? [{
      label: aimed(monsters(p).length, '【起動】エーテルブースト（レストで攻撃力＋3000）'),
      declare: p => pick(p, '攻撃力を＋3000するモンスターを選ぶ', monsters(p)),
      pay: async (p, c) => { if (!areaOf(c)) return false; c.rest = true; },
      value: async (p, c, t) => { if (t) { t.tm.pow = (t.tm.pow || 0) + 3000; log(`${t.d.name} の攻撃力＋3000`); } }}] : []});

  def('BT02/0085', {name: '暴竜 ボラリオス', type: 'monster', size: 2, pow: 6000, crit: 4, def: 4000, attr: ['デュエルドラゴン'], world: 'デンジャーワールド',
    text: ['■君のドロップゾーンのモンスターが４種類以上あるなら、コールできる。'],
    callCan: p => new Set(p.drop.filter(c => c.d.type === 'monster').map(c => c.d.name)).size >= 4});

  def('BT02/0087', {name: '蟷螂竜 ドランティス', type: 'monster', size: 2, pow: 6000, crit: 3, def: 2000, attr: ['デュエルドラゴン'], world: 'デンジャーワールド',
    text: ['■“ビーストオーラ”このカードがレフトかライトに登場した時、ゲージ１を払ってよい。払ったら、君のライフを＋１する。'],
    onEnter: beastAura});

  def('BT02/0097', {name: '鬼道 桜吹雪', type: 'spell', counter: true, attr: ['鬼道', '土'], world: 'カタナワールド', cost: {life: 2},
    text: ['■相手が魔法を使った時に使える。', '■【使用コスト】ライフ２を払う。', '■【対抗】相手が使ったその魔法を無効化する。'],
    can: p => !!G.resp && !!G.resp.spell && G.resp.by === foe(p) && p.life > 2,
    play: p => { if (G.resp) { G.resp.nullified = true; log(`${p.name}：桜吹雪で魔法を無効化`); } }});

  def('BT02/0103', {name: 'ギャンビット', type: 'spell', attr: ['チェス', '移動'], world: 'ジェネリック',
    text: ['■君の場のモンスター全てを手札に戻す。「ギャンビット」は１ターンに１回だけ使える。'],
    can: p => G.phase === 'main' && p.used.gambit !== G.turnNo && monsters(p).length,
    play: p => { p.used.gambit = G.turnNo; returnMine(p); }});

  def('BT02/0104', {name: 'キャスリング', type: 'spell', counter: true, attr: ['チェス', '防御'], world: 'ジェネリック', cost: {gauge: 1, sacrifice: 1},
    text: ['■【使用コスト】ゲージ１を払い、君の場のモンスター１枚をドロップゾーンに置く。', '■君が攻撃された時に使える。', '■【対抗】その攻撃を無効化する。'],
    can: p => foeAttacking(p) && p.gauge.length >= 1 && monsters(p).length >= 1,
    play: p => { if (G.battle) G.battle.nullified = true; }});

  // ----- BT02 その2：連携攻撃・秘剣・タロット -----
  def('BT02/0006', {name: 'ナノマシン忍者 月影', type: 'monster', size: 1, pow: 5000, crit: 2, def: 1000, attr: ['忍者'], world: 'カタナワールド', stayDiscard: true,
    text: ['■“ナノマシン空蝉”このカードが破壊される場合、手札のモンスター以外のカード１枚を捨ててよい。捨てたら、このカードを場に残せる！']});
  def('BT02/S005', {name: 'ナノマシン忍者 月影', type: 'monster', size: 1, pow: 5000, crit: 2, def: 1000, attr: ['忍者'], world: 'カタナワールド', stayDiscard: true,
    text: ['■“ナノマシン空蝉”このカードが破壊される場合、手札のモンスター以外のカード１枚を捨ててよい。捨てたら、このカードを場に残せる！']});

  const heartActs = (p, c) => p.used[c.uid] !== G.turnNo && p.hand.some(x => x.d.attr.includes('魔術師')) ? [{
    label: aimed(monsters(foe(p)).length, '【起動】マギカブラスター（魔術師を捨てて相手モンスターを破壊）'),
    declare: p => pick(p, '破壊する相手モンスターを選ぶ', monsters(foe(p))),
    pay: async (p, c) => {
      const x = await pick(p, '捨てる《魔術師》を選ぶ', p.hand.filter(y => y.d.attr.includes('魔術師')));
      if (!x) return false;
      await discardHand(p, x);
    },
    value: async (p, c, t) => { p.used[c.uid] = G.turnNo; if (t) await destroy(t); }}] : [];
  def('BT02/0011', {name: '撃滅の魔女 ハーティ・ザ・デバステイター', type: 'monster', size: 3, pow: 6000, crit: 2, def: 6000, attr: ['魔術師', '破壊'], world: 'マジックワールド', cost: {gauge: 3}, kw: ['2回攻撃'], linkCounter: true,
    text: ['■【コールコスト】ゲージ３を払う。', '■【起動】“マギカブラスター”手札の《魔術師》１枚を捨ててよい。捨てたら、相手の場のモンスター１枚を破壊する。この能力は１ターンに１回だけ使える。', '■“ルミナスシャドー”このカードが連携攻撃された時、手札の《魔術師》１枚を捨ててよい。捨てたら、その連携攻撃を無効化する。', '『２回攻撃』'],
    acts: heartActs});
  def('BT02/S008', {name: '撃滅の魔女 ハーティ・ザ・デバステイター', type: 'monster', size: 3, pow: 6000, crit: 2, def: 6000, attr: ['魔術師', '破壊'], world: 'マジックワールド', cost: {gauge: 3}, kw: ['2回攻撃'], linkCounter: true,
    text: ['■【コールコスト】ゲージ３を払う。', '■【起動】“マギカブラスター”手札の《魔術師》１枚を捨ててよい。捨てたら、相手の場のモンスター１枚を破壊する。この能力は１ターンに１回だけ使える。', '■“ルミナスシャドー”このカードが連携攻撃された時、手札の《魔術師》１枚を捨ててよい。捨てたら、その連携攻撃を無効化する。', '『２回攻撃』'],
    acts: heartActs});

  def('BT02/0020', {name: '秘剣 絶命陣', type: 'impact', set: true, soulFaceDown: true, attr: ['忍法'], world: 'カタナワールド', soulUse: '秘剣',
    text: ['■『設置』', '■【使用コスト】君の手札かデッキかドロップゾーンからカード１枚を選び、裏向きでこのカードのソウルに置く。デッキを見たら、デッキをシャッフルする。', '■君はこのカードのソウルを見て、そのソウルから《秘剣》を【使用コスト】を払って使える。'],
    play: async (p, c) => {
      const zones = [p.hand, p.deck, p.drop], all = zones.flat();
      if (!all.length) return;
      const x = await pick(p, 'ソウルに置くカードを選ぶ', uniqueCards(all));
      if (!x) return;
      const z = zones.find(z => z.includes(x));
      remove(z, x); c.soul.push(x);
      if (z === p.deck) shuffle(p.deck);
      log(`${p.name}：${c.d.name}のソウルに1枚置いた`);
    }});
  def('BT02/S012', {name: '秘剣 絶命陣', type: 'impact', set: true, soulFaceDown: true, attr: ['忍法'], world: 'カタナワールド', soulUse: '秘剣',
    text: ['■『設置』', '■【使用コスト】君の手札かデッキかドロップゾーンからカード１枚を選び、裏向きでこのカードのソウルに置く。デッキを見たら、デッキをシャッフルする。', '■君はこのカードのソウルを見て、そのソウルから《秘剣》を【使用コスト】を払って使える。'],
    play: async (p, c) => {
      const zones = [p.hand, p.deck, p.drop], all = zones.flat();
      if (!all.length) return;
      const x = await pick(p, 'ソウルに置くカードを選ぶ', uniqueCards(all));
      if (!x) return;
      const z = zones.find(z => z.includes(x));
      remove(z, x); c.soul.push(x);
      if (z === p.deck) shuffle(p.deck);
      log(`${p.name}：${c.d.name}のソウルに1枚置いた`);
    }});

  def('BT02/0041', {name: '秘剣 月牙', type: 'impact', counter: true, onlyFromSoul: true, attr: ['忍法', '秘剣'], world: 'カタナワールド', cost: {gauge: 3},
    text: ['■【使用コスト】ゲージ３を払う。', '■相手が必殺技を使った時、このカードが「秘剣 絶命陣」のソウルにあるなら使える。', '■【対抗】相手にダメージ３！相手が使ったその必殺技を無効化する。'],
    can: p => !!G.resp && !!G.resp.impact && G.resp.by === foe(p),
    play: async p => {
      await damage(foe(p), 3);
      // 公式Q158：無効化されない必殺技は無効化できず、ダメージ3だけを与える
      if (G.resp && !(G.resp.card && (G.resp.card.d.notNullified || G.resp.card.tm.notNullified))) G.resp.nullified = true;
    }});
  def('BT02/0042', {name: '秘剣 流星', type: 'impact', counter: true, onlyFromSoul: true, attr: ['忍法', '秘剣'], world: 'カタナワールド', cost: {gauge: 3},
    text: ['■【使用コスト】ゲージ３を払う。', '■相手が《武器》で君を攻撃している攻撃中、このカードが「秘剣 絶命陣」のソウルにあるなら使える。', '■【対抗】相手にダメージ３！相手の場のアイテム１枚を破壊する。'],
    can: p => foeAttacking(p) && !!G.battle && G.battle.atk.some(c => c.d.type === 'item' && c.d.attr.includes('武器')),
    play: async p => {
      await damage(foe(p), 3);
      const w = foe(p).field.item;
      if (w) await destroy(w);
    }});

  def('BT02/0023', {name: 'ビクトリースラッシュ！', type: 'spell', counter: true, attr: ['竜騎士'], world: 'ドラゴンワールド',
    text: ['■君の《武器》が相手にダメージを与えた時に使える。', '■【対抗】相手とジャンケンする。君がジャンケンに勝ったら、相手にその《武器》の打撃力分のダメージを与える！「ビクトリースラッシュ！」は１ターンに１回だけ使える。'],
    can: p => !!G.battle && G.battle.defDamaged && G.battle.atk.some(c => c.d.type === 'item') && p.used.vslash !== G.turnNo,
    play: async p => {
      if (p.used.vslash === G.turnNo || !G.battle) return;
      p.used.vslash = G.turnNo;
      const w = G.battle.atk.find(c => c.d.type === 'item');
      if (w) {
        let win = false;
        do { win = await janken(p); } while (G.jankenTie && !G.over);
        if (win) await damage(foe(p), val(w, 'crit'));
      }
    }});

  def('BT02/0035', {name: 'サイバー陰陽師 晴明', type: 'monster', size: 2, pow: 3000, crit: 1, def: 5000, attr: ['魔術師', '忍者'], world: 'カタナワールド',
    text: ['■【起動】“電子式神”ゲージ２を払ってよい。払ったら、君の手札１枚を裏向きにして、「サイズ１/攻撃力6000/防御力6000/打撃力２」のモンスターとして場に出す。'],
    acts: (p, c) => p.gauge.length >= 2 && (!p.hand.length || AREAS.some(a => !p.field[a])) ? [{
      label: aimed(p.hand.length, '【起動】電子式神（ゲージ２・手札１枚をモンスターに）'),
      declare: p => pick(p, '式神にする手札を選ぶ', p.hand),
      value: async (p, c, t) => {
        if (!areaOf(c)) return;
        if (!t) { await pay(p, {gauge: 2}); return; }  // 手札がないので、ゲージ２を払うだけ
        const area = await ask(p, '電子式神を出すエリアを選ぶ', AREAS.filter(a => !p.field[a]).map(a => ({label: AN[a], value: a, target: {area: a, owner: p.i}})));
        if (!area) return;
        await pay(p, {gauge: 2});
        remove(p.hand, t);
        const token = {
          uid: ++uid, id: 'TOKEN/式神',
          d: {id: 'TOKEN/式神', name: '電子式神', type: 'monster', size: 1, pow: 6000, crit: 2, def: 6000, attr: [], kw: [], cost: {}, text: [], world: t.d.world},
          owner: p.i, soul: [t], tm: {}, bm: {},
        };
        p.field[area] = token;
        log(`${p.name}：${t.d.name} を裏向きにして電子式神を出した`);
      }}] : []});

  def('BT02/0036', {name: '幻魔忍者 果心居士', type: 'monster', size: 2, pow: 1000, crit: 2, def: 5000, attr: ['忍者', '火'], world: 'カタナワールド', cost: {gauge: 1}, noLink: true,
    text: ['■【コールコスト】ゲージ１を払う。', '■“千里眼”このカードが登場した時、君は相手の手札を見る。', '■このカードは連携攻撃されない。'],
    onEnter: async p => {
      log(`${p.name}：千里眼で相手の手札を見た（${foe(p).hand.map(c => c.d.name).join('、') || 'なし'}）`);
    }});

  def('BT02/0073', {name: 'フールズ・ジャーニー', type: 'spell', attr: ['タロット'], world: 'ジェネリック', cost: {gauge: 1},
    text: ['■【使用コスト】ゲージ１を払い、君の場の「アクターナイツ・ザ・フール」１枚をドロップゾーンに置く。', '■君のドロップゾーンの《タロット》が３種類以上あるなら、使える。', '■カード３枚を引く！'],
    can: p => G.phase === 'main'
      && new Set(p.drop.filter(x => x.d.attr.includes('タロット')).map(x => x.d.name)).size >= 3
      && monsters(p).some(x => x.d.name.includes('アクターナイツ・ザ・フール')),
    play: async p => {
      const t = await pick(p, 'ドロップに置く「アクターナイツ・ザ・フール」を選ぶ',
        monsters(p).filter(x => x.d.name.includes('アクターナイツ・ザ・フール')));
      if (!t) return;
      toDrop(t);
      draw(p, 3);
    }});

  // ===== BT03のカード =====
  const isShin = c => !!c && c.d.attr.includes('新撰組');
  const isTarot = c => !!c && c.d.attr.includes('タロット');
  const isMaou = p => fieldCards(p).some(x => x.d.attr.includes('魔王'));
  const tarot2 = p => fieldCards(p).filter(isTarot).length >= 2;

  def('BT03/0003', {name: '竜騎士 コンドウ', type: 'monster', size: 1, pow: 2000, crit: 2, def: 1000, attr: ['竜騎士', '新撰組'], world: 'ドラゴンワールド', cost: {gauge: 1},
    text: ['■【コールコスト】ゲージ１を払う。', '■君の場の《新撰組》全てを、打撃力＋１する。'],
    auraAll: (p, x) => isShin(x) ? {crit: 1} : null});
  def('BT03/0006', {name: '魔王 ガーグナー', type: 'monster', size: 3, pow: 9000, crit: 4, def: 6000, attr: ['Dエネミー', '魔王'], world: 'ダンジョンワールド', cost: {gauge: 2}, lifelink: 2,
    text: ['■【コールコスト】ゲージ２を払う。', '■“ダークヴォルテクス”このカードが登場した時、君のゲージすべてをデッキに戻し、シャッフルし、デッキの上から３枚をゲージに置く。', '『ライフリンク２』'],
    onEnter: async p => { p.deck.push(...p.gauge.splice(0)); shuffle(p.deck); chargeTop(p, 3); }});
  def('BT03/0011', {name: '竜騎士 ソウシ', type: 'monster', size: 1, pow: 3000, crit: 1, def: 3000, attr: ['竜騎士', '新撰組'], world: 'ドラゴンワールド',
    text: ['■【起動】“三段突き”君の場にこのカード以外の《新撰組》があるなら、このカードを【レスト】してよい。レストしたら、場のモンスター１枚を破壊する！'],
    acts: (p, c) => !c.rest && fieldCards(p).some(x => x !== c && isShin(x)) && allMonsters().length ? [{
      label: '【起動】三段突き（レストしてモンスターを破壊）',
      declare: p => pick(p, '破壊するモンスターを選ぶ', allMonsters()),
      pay: async (p, c) => { if (!areaOf(c)) return false; c.rest = true; },
      value: async (p, c, t) => { if (t) await destroy(t); }}] : []});
  def('BT03/0012', {name: 'バルバリッシュ・アンガー！', type: 'impact', attr: ['ドラゴン'], world: 'ドラゴンワールド', cost: {gauge: 3},
    text: ['■【使用コスト】ゲージ３を払う。', '■相手のライフが３以下で、君のセンターと相手のセンターにモンスターがいなくて、君がアイテムを装備しているなら使える。', '■相手にダメージ３！！'],
    can: p => G.phase === 'final' && foe(p).life <= 3 && !p.field.center && !foe(p).field.center && !!p.field.item,
    play: async p => { await damage(foe(p), 3); }});
  def('BT03/0013', {name: '魔法秘書 沙樹 幻十郎', type: 'monster', size: 2, pow: 4000, crit: 2, def: 2000, attr: ['魔術師'], world: 'マジックワールド', costDown: true,
    text: ['■“魔法補助” 君の使う《マジックワールド》の魔法の【使用コスト】に書かれている払うゲージの数値は１少なくなる。']});
  def('BT03/0014', {name: 'マナブースター メルエキム', type: 'monster', size: 1, pow: 2000, crit: 1, def: 3000, attr: ['魔術師', '魔力'], world: 'マジックワールド', noHandReturn: true,
    text: ['■このモンスターが登場した時、君のデッキの上から１枚をゲージに置き、相手は相手のデッキの上から２枚をゲージに置く。', '■このカードは場から手札に戻せない。'],
    onEnter: async p => { chargeTop(p, 1); chargeTop(foe(p), 2); }});
  def('BT03/0019', {name: 'ダンジョンエクスプロージョン', type: 'spell', counter: true, attr: ['破壊'], world: 'ダンジョンワールド', cost: {life: 2, gauge: 3},
    text: ['■【使用コスト】ライフ２を払い、ゲージ３を払う。君の場に《魔王》がいないなら、さらにゲージ４を払う。', '■【対抗】相手の場のモンスター全てを破壊する。'],
    can: p => p.life > 2 && p.gauge.length >= (isMaou(p) ? 3 : 7),
    play: async p => {
      if (!isMaou(p)) await pay(p, {gauge: 4});
      await destroyAllFoe(p);
    }});
  def('BT03/0029', {name: '迅雷剣 ドラゴブレイカー', type: 'item', pow: 5000, crit: 2, attr: ['ドラゴン', '武器'], world: 'ドラゴンワールド', cost: {gauge: 2},
    text: ['■【装備コスト】ゲージ２を払う。', '■君の場にカード名に「迅雷騎士団」を含むモンスターがいるなら、このカードを打撃力＋１する！'],
    aura: p => monsters(p).some(x => x.d.name.includes('迅雷騎士団')) ? {crit: 1} : null});
  def('BT03/0030', {name: 'ドラゴウィザード マジシャン・ドラム', type: 'monster', size: 2, pow: 5000, crit: 2, def: 2000, attr: ['魔術師', '火力'], world: 'マジックワールド', cost: {gauge: 1},
    text: ['■【コールコスト】ゲージ１を払う。', '■【起動】“メガブラスト・バンカー!!”ライフが５以下なら、ゲージ６を払ってよい。払ったら、相手のセンターのモンスターを破壊し、相手にダメージ４！！'],
    acts: (p, c) => p.life <= 5 && canPay(p, {gauge: 6}) ? [{
      label: '【起動】メガブラスト・バンカー!!（ゲージ６）',
      value: async () => {
        if (!areaOf(c)) return;
        await pay(p, {gauge: 6});
        if (foe(p).field.center) await destroy(foe(p).field.center);
        await damage(foe(p), 4);
      }}] : []});
  def('BT03/0031', {name: '大魔法 デウス・エクス・マキナ', type: 'spell', attr: ['魔力', '火力'], world: 'マジックワールド', cost: {gauge: 2},
    text: ['■【使用コスト】ゲージ２を払う。', '■君のドロップゾーンの《魔術師》が６枚以上あるなら使える。', '■場の全てのカードを破壊する！'],
    can: p => G.phase === 'main' && p.drop.filter(isWiz).length >= 6,
    play: async () => { for (const c of [...allField()]) if (areaOf(c)) await destroy(c); }});
  def('BT03/0039', {name: 'ミサイル魔術師 アドリック', type: 'monster', size: 1, pow: 4000, crit: 1, def: 2000, attr: ['冒険者', '魔術師', 'チームGM'], world: 'ダンジョンワールド',
    text: ['■“ボルトアロー”このカードが他の《冒険者》と連携攻撃した時、相手にダメージ１！'],
    onAttack: async (p, c, atk) => { if (atk.length >= 2 && atk.some(x => x !== c && isAdv(x))) await damage(foe(p), 1); }});
  def('BT03/0040', {name: 'ハ・マ', type: 'monster', size: 1, pow: 2000, crit: 1, def: 2000, attr: ['Dエネミー'], world: 'ダンジョンワールド', cost: {gauge: 1},
    text: ['■【コールコスト】ゲージ１を払う。', '■このカードが登場した時、君のデッキから《杖》１枚を手札に加え、デッキをシャッフルする。'],
    onEnter: async p => { await searchDeck(p, x => x.d.attr.includes('杖'), '手札に加える《杖》を選ぶ', true); }});
  def('BT03/0043', {name: '勇者の剣 ソマーソード', type: 'item', pow: 5000, crit: 2, attr: ['冒険者', '武器'], world: 'ダンジョンワールド', cost: {gauge: 2},
    text: ['■【装備コスト】ゲージ２を払う。', '■このカードが他の《冒険者》と連携攻撃した時、そのターン中、このカードは『貫通』を得る。'],
    onAttack: async (p, c, atk) => { if (atk.length >= 2 && atk.some(x => x !== c && isAdv(x))) (c.tm.kw ||= []).push('貫通'); }});
  def('BT03/0044', {name: 'アクターナイツ・エンペラー', type: 'monster', size: 1, pow: 5000, crit: 3, def: 5000, attr: ['タロット'], world: 'ジェネリック',
    text: ['■君の場にこのカード以外の《タロット》がないなら、このカードは攻撃できない。'],
    attackCan: (p, c) => fieldCards(p).some(x => x !== c && isTarot(x))});
  def('BT03/0046', {name: '迅雷騎士団 ソードシールド・ドラゴン', type: 'monster', size: 2, pow: 3000, crit: 3, def: 5000, attr: ['武装騎竜', '青竜'], world: 'ドラゴンワールド',
    text: ['■君の場にこのカード以外の、カード名に「迅雷騎士団」を含むカードがあるなら、このカードは『移動』を得る。'],
    aura: (p, c) => fieldCards(p).some(x => x !== c && x.d.name.includes('迅雷騎士団')) ? {kw: ['移動']} : null});
  def('BT03/0049', {name: '壬生の狼', type: 'spell', counter: true, attr: ['竜騎士', '強化'], world: 'ドラゴンワールド',
    text: ['■【対抗】バトルしている《新撰組》１枚を選び、このバトル中、攻撃力＋5000、防御力＋5000し、さらに『反撃』を与える！'],
    can: () => !!G.battle && battling().some(isShin),
    declare: p => pick(p, '強化する《新撰組》を選ぶ', battling().filter(isShin)),
    play: async (p, c, t) => {
      if (!t) return;
      t.bm.pow = (t.bm.pow || 0) + 5000; t.bm.def = (t.bm.def || 0) + 5000;
      (t.bm.kw ||= []).push('反撃');
    }});
  def('BT03/0051', {name: '白竜神の福音', type: 'impact', counter: true, attr: ['ドラゴン'], world: 'ドラゴンワールド', cost: {gauge: 4},
    text: ['■【使用コスト】ゲージ４を払う。', '■君のドロップゾーンに《武装騎竜》が６枚以上あり、相手のファイナルフェイズに、相手が必殺技を使った時、使える。', '■【対抗】その必殺技を無効化し、相手にダメージ２！！'],
    can: p => !!G.resp && !!G.resp.impact && G.resp.by === foe(p) && p.drop.filter(x => x.d.attr.includes('武装騎竜')).length >= 6,
    play: async p => { if (G.resp) G.resp.nullified = true; await damage(foe(p), 2); }});
  def('BT03/0052', {name: 'フレイムマスター ガンザック “ドヴァー”', type: 'monster', size: 3, pow: 7000, crit: 3, def: 5000, attr: ['魔術師', '火力'], world: 'マジックワールド',
    text: ['■【起動】“バーンウェイブ”ドロップゾーンにカード名に「ガンザック」を含むカードがあるなら、ゲージ５を払ってよい。払ったら、相手にダメージ３！！'],
    acts: (p, c) => p.gauge.length >= 5 && p.drop.some(x => x.d.name.includes('ガンザック')) ? [{
      label: '【起動】バーンウェイブ（ゲージ５で３ダメージ）',
      value: async () => { if (!areaOf(c)) return; await pay(p, {gauge: 5}); await damage(foe(p), 3); }}] : []});
  def('BT03/0054', {name: 'ドラゴウィザード バーニング・ワンド', type: 'monster', size: 1, pow: 3000, crit: 1, def: 2000, attr: ['魔術師', '火力'], world: 'マジックワールド',
    text: ['■【起動】“バーニングワンド”このカードを【レスト】してよい。レストしたら、相手にダメージ１！「バーニングワンド」は１ターンに１回だけ使える。'],
    acts: (p, c) => !c.rest && p.used[c.uid] !== G.turnNo ? [{
      label: '【起動】バーニングワンド（レストで１ダメージ）',
      value: async () => {
        p.used[c.uid] = G.turnNo; // 公式Q255：レストを対抗で先にされても1ターン1回は消費する
        if (!areaOf(c) || c.rest) return;
        c.rest = true; await damage(foe(p), 1);
      }}] : []});
  def('BT03/0055', {name: 'ユー・ダ・マン！', type: 'spell', counter: true, attr: ['魔力'], world: 'マジックワールド',
    text: ['■【対抗】バトルしている《魔術師》１枚を選び、このバトル中、攻撃力＋3000、防御力＋3000し、さらに『反撃』を与える！'],
    can: () => !!G.battle && battling().some(isWiz),
    declare: p => pick(p, '強化する《魔術師》を選ぶ', battling().filter(isWiz)),
    play: async (p, c, t) => {
      if (!t) return;
      t.bm.pow = (t.bm.pow || 0) + 3000; t.bm.def = (t.bm.def || 0) + 3000;
      (t.bm.kw ||= []).push('反撃');
    }});
  def('BT03/0056', {name: 'マジックアーム バーニングフィスト', type: 'item', pow: 3000, crit: 1, attr: ['火力', '武器'], world: 'マジックワールド', cost: {life: 1}, attackWithCenter: true,
    text: ['■【装備コスト】ライフ１を払う。', '■このカードは、君のセンターにモンスターがいても攻撃できる。']});
  def('BT03/0066', {name: 'シシリアの魔法解除', type: 'spell', attr: ['破壊'], world: 'ダンジョンワールド', cost: {gauge: 2},
    text: ['■【使用コスト】ゲージ２を払う。', '■場の魔法１枚か、アイテム１枚を破壊する。'],
    can: p => G.phase === 'main' && allField().some(x => x.d.type === 'spell' || x.d.type === 'item'),
    declare: p => pick(p, '破壊する魔法かアイテムを選ぶ', allField().filter(x => x.d.type === 'spell' || x.d.type === 'item')),
    play: async (p, c, t) => { if (t) await destroy(t); }});
  def('BT03/0070', {name: '竜滅剣 ドラゴンスレイヤー', type: 'item', pow: 4000, crit: 3, attr: ['冒険者', '武器'], world: 'ダンジョンワールド', cost: {gauge: 2},
    text: ['■【装備コスト】ゲージ２を払う。', '■このカードが属性に「ドラゴン」か「竜」を含むカードに攻撃した時、そのターン中、このカードを攻撃力＋4000する。'],
    onAttack: async (p, c, atk, target) => {
      // 公式Q327：防御力を持つアイテム（ゴルドリッター）を装備したファイターへの攻撃は、そのアイテムにも攻撃している
      const it = foe(p).field.item, t = target !== 'fighter' ? target : it && it.d.asMonster ? it : null;
      if (isDragonAttr(t)) c.tm.pow = (c.tm.pow || 0) + 4000;
    }});
  def('BT03/0071', {name: 'ドミニオンロッド', type: 'item', pow: 3000, crit: 2, attr: ['魔王', '杖', '武器'], world: 'ダンジョンワールド', cost: {gauge: 1},
    text: ['■【装備コスト】ゲージ１を払う。', '■君の場の《Dエネミー》のモンスター全てを攻撃力＋1000、防御力＋1000する。'],
    auraAll: (p, x) => x.d.attr.includes('Dエネミー') ? {pow: 1000, def: 1000} : null});
  def('BT03/0072', {name: 'アクターナイツ・ハイプリースト', type: 'monster', size: 1, pow: 1000, crit: 0, def: 5000, attr: ['タロット'], world: 'ジェネリック',
    text: ['■君が「アクターナイツ・ハイプリースト」以外の《タロット》のモンスターをコールした時、君のライフを＋１する。この能力は１ターンに１回だけ使える。'],
    onFellowEnter: async (p, c, m) => {
      if (m && isTarot(m) && p.used[c.uid] !== G.turnNo) { p.used[c.uid] = G.turnNo; heal(p, 1); }
    }});
  def('BT03/0074', {name: 'ジャスティス・ハンマー', type: 'spell', attr: ['タロット', '魔力'], world: 'ジェネリック',
    text: ['■【使用コスト】ゲージ４を払う。', '■君の場に《タロット》２枚以上があるなら、このカードの【使用コスト】を払わなくてよい。', '■場のカード１枚を破壊する！！'],
    can: p => G.phase === 'main' && allField().length && (tarot2(p) || p.gauge.length >= 4),
    declare: p => pick(p, '破壊する場のカードを選ぶ', allField()),
    play: async (p, c, t) => {
      if (!tarot2(p)) await pay(p, {gauge: 4});
      if (t) await destroy(t);
    }});
  def('BT03/0077', {name: '竜騎士 カゲキヨ', type: 'monster', size: 2, pow: 5000, crit: 2, def: 3000, attr: ['竜騎士'], world: 'ドラゴンワールド',
    text: ['■このカードが破壊された時、ドロップゾーンに置かず、君のゲージに置いてよい。'],
    onDestroyedAny: async p => {
      const c = p.drop[p.drop.length - 1];
      if (c && c.d.name === '竜騎士 カゲキヨ' && await ask(p, 'カゲキヨをゲージに置く？', [{label: '置く', value: true}, {label: '置かない', value: false}], false)) {
        remove(p.drop, c); p.gauge.push(c);
      }
    }});
  def('BT03/0082', {name: '迅雷騎士団 マインゴーシュ・ドラゴン', type: 'monster', size: 1, pow: 4000, crit: 1, def: 4000, attr: ['武装騎竜', '赤竜'], world: 'ドラゴンワールド',
    text: ['■君の場にこのカード以外の、カード名に「迅雷騎士団」を含むカードがあるなら、このカードは『移動』を得る。'],
    aura: (p, c) => fieldCards(p).some(x => x !== c && x.d.name.includes('迅雷騎士団')) ? {kw: ['移動']} : null});
  def('BT03/0083', {name: '迅雷騎士団 アイアンフィスト・ドラゴン', type: 'monster', size: 1, pow: 2000, crit: 2, def: 3000, attr: ['武装騎竜', '青竜'], world: 'ドラゴンワールド',
    text: ['■君の場にこのカード以外の、カード名に「迅雷騎士団」を含むカードがあるなら、このカードは『移動』を得る。'],
    aura: (p, c) => fieldCards(p).some(x => x !== c && x.d.name.includes('迅雷騎士団')) ? {kw: ['移動']} : null});
  def('BT03/0084', {name: 'バケットアーム・ドラゴン', type: 'monster', size: 1, pow: 2000, crit: 2, def: 2000, attr: ['武装騎竜'], world: 'ドラゴンワールド',
    text: ['■このカードが登場した時、君は相手のドロップゾーンのカード２枚までを選び、相手のデッキの下に好きな順番で置く。'],
    onEnter: async p => {
      for (let k = 0; k < 2; k++) {
        const t = await pick(p, '相手のデッキの下に置くカードを選ぶ', foe(p).drop, true);
        if (!t) break;
        remove(foe(p).drop, t); foe(p).deck.push(t);
      }
    }});
  def('BT03/0085', {name: '竜騎士 ナガクラ', type: 'monster', size: 1, pow: 2000, crit: 2, def: 2000, attr: ['竜騎士', '新撰組'], world: 'ドラゴンワールド',
    text: ['■君の場にこのカード以外の《新撰組》があるなら、このカードの攻撃力＋2000、防御力＋2000！'],
    aura: (p, c) => fieldCards(p).some(x => x !== c && isShin(x)) ? {pow: 2000, def: 2000} : null});
  def('BT03/0092', {name: 'バイバイ・レェイター！', type: 'spell', attr: ['魔力'], world: 'マジックワールド',
    text: ['■場のサイズ２以下のモンスター１枚をゲージに置く！'],
    can: p => G.phase === 'main' && allMonsters().some(c => sizeOf(c) <= 2),
    declare: p => pick(p, 'ゲージに置くモンスターを選ぶ', allMonsters().filter(c => sizeOf(c) <= 2)),
    play: async (p, c, t) => {
      if (!t || !areaOf(t)) return;
      // 公式Q273：ゲージに置くのも「場を離れる」のでソウルガードを使える
      await leave(t, () => { toZone(t, G.p[t.owner].gauge); log(`${t.d.name} をゲージに置いた`); });
    }});
  def('BT03/0093', {name: '残山剰水 餓鰐', type: 'monster', size: 1, pow: 7000, crit: 2, def: 2000, attr: ['髑髏武者'], world: 'カタナワールド', dieAtTurnEnd: true,
    text: ['■ターン終了時、このカードを破壊する。']});
  def('BT03/0095', {name: '跳躍忍者 猿飛', type: 'monster', size: 1, pow: 2000, crit: 1, def: 2000, attr: ['忍者'], world: 'カタナワールド',
    text: ['■【起動】ゲージ１を払い、このカードをドロップゾーンに置いてよい。そうしたら、場の魔法１枚をドロップゾーンに置く。'],
    acts: (p, c) => p.gauge.length ? [{
      label: aimed(setSpells(p).length || setSpells(foe(p)).length, '【起動】ゲージ１でこのカードを捨て、魔法を破壊'),
      declare: p => pick(p, '破壊する魔法を選ぶ', [...setSpells(p), ...setSpells(foe(p))]),
      pay: async (p, c) => { if (!areaOf(c)) return false; await pay(p, {gauge: 1}); toDrop(c); },
      value: async (p, c, t) => { if (t) await destroy(t); }}] : []});
  def('BT03/0099', {name: 'スカウト 突っ込みのキーワ', type: 'monster', size: 1, pow: 2000, crit: 2, def: 1000, attr: ['冒険者', '盗賊', 'チームGM'], world: 'ダンジョンワールド',
    text: ['■“バックスラッシュ”このカードが他の《冒険者》と連携攻撃した時、攻撃した相手のモンスターのソウル１枚をドロップゾーンに置く。'],
    onAttack: async (p, c, atk, target) => {
      if (atk.length >= 2 && atk.some(x => x !== c && isAdv(x)) && target !== 'fighter' && target.soul.length) {
        const x = await pick(p, 'ドロップに置くソウルを選ぶ', target.soul);
        if (x) { remove(target.soul, x); foe(p).drop.push(x); }
      }
    }});
  def('BT03/0104', {name: 'エンペラーシールド', type: 'spell', counter: true, attr: ['タロット', '魔力'], world: 'ジェネリック',
    text: ['■【使用コスト】ゲージ５を払う。', '■君の場に《タロット》２枚以上があるなら、このカードの【使用コスト】を払わなくてよい。', '■相手が必殺技を使った時に使える。', '■【対抗】相手が使ったその必殺技を無効化する。'],
    can: p => !!G.resp && !!G.resp.impact && G.resp.by === foe(p) && (tarot2(p) || p.gauge.length >= 5),
    play: async p => {
      if (!tarot2(p)) await pay(p, {gauge: 5});
      if (G.resp) G.resp.nullified = true;
    }});

  // ----- BT03 その2 -----
  def('BT03/0007', {name: '伝説の勇者 タスク', type: 'monster', size: 1, pow: 5000, crit: 2, def: 5000, attr: ['冒険者', '勇者'], world: 'ダンジョンワールド', cost: {gauge: 2}, dieAtTurnEnd: true,
    text: ['■【コールコスト】ゲージ２を払う。', '■このカードが他の《冒険者》と連携攻撃した時、連携攻撃したカード１枚と、このカードは、そのターン中、『貫通』を得る。', '■ターン終了時、このカードをドロップゾーンに置く。'],
    onAttack: async (p, c, atk) => {
      if (atk.length >= 2 && atk.some(x => x !== c && isAdv(x))) {
        const linked = atk.filter(x => x !== c);
        const t = linked.length > 1 ? await pick(p, '貫通を与える連携カードを選ぶ', linked) : linked[0];
        (c.tm.kw ||= []).push('貫通');
        if (t) (t.tm.kw ||= []).push('貫通');
      }
    }});
  def('BT03/0009', {name: '超武装騎竜 ヴァルベライズ・ドラゴン', type: 'monster', size: 3, pow: 8000, crit: 2, def: 7000, attr: ['武装騎竜', '赤竜'], world: 'ドラゴンワールド', cost: {gauge: 3}, kw: ['2回攻撃'],
    text: ['■【コールコスト】ゲージ３を払う。', '■“高周波振動アーム”このカードがモンスターを攻撃した時、その相手のモンスター１枚のソウル１枚をドロップゾーンに置く。', '『２回攻撃』'],
    onAttack: async (p, c, atk, target) => {
      if (target !== 'fighter' && target.soul.length) {
        const x = await pick(p, 'ドロップに置くソウルを選ぶ', target.soul);
        if (x) { remove(target.soul, x); foe(p).drop.push(x); }
      }
    }});
  def('BT03/0022', {name: 'ミリオンレイピア・ドラゴン', type: 'monster', size: 2, pow: 6000, crit: 2, def: 2000, attr: ['武装騎竜', '白竜'], world: 'ドラゴンワールド', cost: {gauge: 1, soul: {from: 'drop', max: 1, optional: true, filter: c => c.d.name === 'サウザンドレイピア・ドラゴン'}}, kw: ['ソウルガード'],
    text: ['■【コールコスト】ゲージ１を払い、ドロップの「サウザンドレイピア・ドラゴン」１枚をソウルに入れてよい。', '■このカードにソウルがあるなら、このカードは『２回攻撃』を得る。', '『ソウルガード』'],
    aura: (p, c) => c.soul.length ? {kw: ['2回攻撃']} : null});
  def('BT03/0035', {name: '遺跡の守護竜 メテオレイン', type: 'monster', size: 3, pow: 10000, crit: 3, def: 4000, attr: ['Dエネミー', 'Dマスター'], world: 'ダンジョンワールド', cost: {gauge: 2, soul: {from: 'deckTop', max: 2}}, kw: ['貫通', 'ソウルガード'], lifelink: 3,
    text: ['■【コールコスト】ゲージ２を払い、デッキの上から２枚をソウルに入れる。', '■【対抗】【起動】手札の《Dエネミー》２枚を捨ててよい。捨てたら、相手の場のモンスター１枚を破壊する。', '『貫通』『ソウルガード』『ライフリンク３』'],
    fieldCounter: {
      label: '手札のDエネミー２枚を捨てて相手モンスターを破壊',
      can: p => p.hand.filter(x => x.d.attr.includes('Dエネミー')).length >= 2,
      run: async (p, c) => {
        for (let k = 0; k < 2; k++) {
          const x = await pick(p, '捨てる《Dエネミー》を選ぶ', p.hand.filter(y => y.d.attr.includes('Dエネミー')));
          if (x) await discardHand(p, x);
        }
        const t = await pick(p, '破壊する相手モンスターを選ぶ', monsters(foe(p)));
        if (t) await destroy(t);
      }}});
  def('BT03/0038', {name: '当たり付きミミック', type: 'monster', size: 1, pow: 4000, crit: 2, def: 4000, attr: ['Dエネミー'], world: 'ダンジョンワールド',
    text: ['■このカードが破壊された時、お互いのデッキの上から１枚をドロップゾーンに置く。そのカードがモンスターなら、そのファイターにダメージ１。モンスター以外なら、そのファイターはライフを＋１する。'],
    onDestroyedAny: async p => {
      // 公式Q246：二人のライフが同時に0なら引き分け。ダメージの勝敗判定を最後まで待つ
      for (const q of [p, foe(p)]) {
        const x = q.deck.shift();
        if (!x) continue;
        q.drop.push(x);
        if (x.d.type === 'monster') await damage(q, 1, false, false, false, true);
        else heal(q, 1);
      }
      check();
    }});
  def('BT03/0050', {name: '竜剣 ドラゴゼーレ', type: 'item', pow: 5000, crit: 1, attr: ['ドラゴン', '武器'], world: 'ドラゴンワールド', cost: {life: 1}, notNullified: true,
    text: ['■【装備コスト】ライフ１を払う。', '■このカードの攻撃が連携攻撃でないなら、このカードの攻撃は無効化されない。']});
  def('BT03/0058', {name: '奥義 護国闘神剣の舞！', type: 'spell', counter: true, attr: ['忍法'], world: 'カタナワールド', cost: {gauge: 4},
    text: ['■【使用コスト】ゲージ４を払う。', '■相手のモンスターが君を攻撃している攻撃中、君が《武器》を装備しているなら使える。', '■【対抗】相手の場のモンスター全てを破壊する。'],
    can: p => foeAttacking(p) && !!G.battle && G.battle.atk.some(c => c.d.type === 'item') && !!p.field.item,
    play: async p => { await destroyAllFoe(p); }});
  def('BT03/0064', {name: '隻眼の魔王 キース・ワナイド', type: 'monster', size: 2, pow: 5000, crit: 2, def: 5000, attr: ['Dエネミー', '魔王'], world: 'ダンジョンワールド', cost: {gauge: 1}, kw: ['貫通'], lifelink: 2, stayDiscardAttr: 'Dエネミー',
    text: ['■【コールコスト】ゲージ１を払う。', '■このカードが破壊される場合、このカードがレフトかライトにいるなら、手札の《Dエネミー》１枚を捨ててよい。捨てたら、このカードを場に残せる。', '『貫通』『ライフリンク２』']});
  def('BT03/0065', {name: '大入りパンドラ', type: 'monster', size: 1, pow: 5000, crit: 2, def: 3000, attr: ['Dエネミー'], world: 'ダンジョンワールド',
    text: ['■このモンスターが破壊された時、相手と１回だけジャンケンする！ジャンケンに勝てなかったファイターにダメージ１！'],
    onDestroyedAny: async p => { if (!await janken(p)) await damage(p, 1); else await damage(foe(p), 1); }});
  def('BT03/0091', {name: '見えざる手のトウドウ', type: 'monster', size: 1, pow: 2000, crit: 1, def: 3000, attr: ['魔術師', '魔力'], world: 'マジックワールド',
    text: ['■【対抗】【起動】“エネルギー掌壁”相手ターンの攻撃中、ゲージ２を払ってよい。払ったら、その攻撃が連携攻撃でないなら、無効化する。'],
    fieldCounter: {
      label: 'ゲージ２で連携でない攻撃を無効化',
      can: p => foeAttacking(p) && p.gauge.length >= 2 && !!G.battle && G.battle.atk.length === 1,
      run: async (p, c) => {
        await pay(p, {gauge: 2});
        if (G.battle) G.battle.nullified = true;
      }}});
  def('BT03/0094', {name: '火遁忍者 獄炎', type: 'monster', size: 1, pow: 2000, crit: 1, def: 5000, attr: ['忍者'], world: 'カタナワールド',
    text: ['■【対抗】【起動】“火炎障壁”手札の《忍者》１枚を捨ててよい。捨てたら、そのターン中、このカードの防御力を＋3000する。'],
    fieldCounter: {
      label: '手札の忍者を捨てて防御力＋3000',
      can: p => foeAttacking(p) && p.hand.some(isNinja),
      run: async (p, c) => {
        const x = await pick(p, '捨てる《忍者》を選ぶ', p.hand.filter(isNinja));
        if (!x) return;
        await discardHand(p, x);
        c.tm.def = (c.tm.def || 0) + 3000;
        log(`${c.d.name} の防御力＋3000`);
      }}});

  def('BT03/0048', {name: '竜騎士 ヒジカタ', type: 'monster', size: 1, pow: 2000, crit: 2, def: 2000, attr: ['竜騎士', '新撰組'], world: 'ドラゴンワールド', cost: {gauge: 1},
    text: ['■【コールコスト】ゲージ１を払う。', '■このカードが登場した時、ゲージ１を払ってよい。払ったら、君のドロップゾーンの「壬生の狼」１枚を手札に加える。'],
    onEnter: async p => {
      const x = p.drop.find(c => c.d.name === '壬生の狼');
      if (!x || !p.gauge.length) return;
      if (await ask(p, 'ゲージ１を払って「壬生の狼」を手札に加える？', [{label: '払う', value: true}, {label: '払わない', value: false}], false)) {
        await pay(p, {gauge: 1}); remove(p.drop, x); x.known = true; p.hand.push(x);
      }
    }});
  def('BT03/0101', {name: 'モンスターマスターの杖 アレルタ', type: 'item', pow: 0, crit: 0, attr: ['杖'], world: 'ダンジョンワールド', cost: {gauge: 2},
    text: ['■【装備コスト】ゲージ２を払う。', '■【対抗】【起動】このカードを【レスト】にしてよい。レストにしたら、バトルしている《Dエネミー》１枚を選び、このバトル中、攻撃力＋2000、防御力＋2000し、さらに『反撃』を与える。'],
    fieldCounter: {
      label: 'レストしてDエネミーを強化',
      can: (p, c) => !c.rest && !!G.battle && battling().some(isEnemy),
      run: async (p, c) => {
        if (!areaOf(c) || c.rest) return;
        c.rest = true;
        const t = await pick(p, '強化する《Dエネミー》を選ぶ', battling().filter(isEnemy));
        if (t) { t.bm.pow = (t.bm.pow || 0) + 2000; t.bm.def = (t.bm.def || 0) + 2000; (t.bm.kw ||= []).push('反撃'); }
      }}});

  // ----- BT03 その3 -----
  def('BT03/0005', {name: '遊び人 ザ・ゴールド', type: 'monster', size: 3, pow: 6000, crit: 2, def: 5000, attr: ['武士', '忍者'], world: 'カタナワールド', cost: {gauge: 2}, attackAll: true,
    text: ['■【コールコスト】ゲージ２を払う。', '■“狂い咲き桜吹雪”このカードがモンスターに攻撃する時、かわりに、相手のモンスター全てに攻撃する！', '■“遠山裁き”このカードの攻撃で相手のモンスターを破壊した時、破壊したモンスターの数だけ相手にダメージ１。']});
  def('BT03/0015', {name: '常勝無敗 絶獅子', type: 'monster', size: 1, pow: 4000, crit: 2, def: 1000, attr: ['髑髏武者'], world: 'カタナワールド', noCenter: true,
    text: ['■このカードはセンターにコールできない。', '■“睨次転生”君のターン終了時、君の場の《髑髏武者》を好きな枚数選び、君のゲージに置いてよい。'],
    onOwnTurnEnd: async p => {
      for (;;) {
        const t = await pick(p, 'ゲージに置く《髑髏武者》を選ぶ', monsters(p).filter(x => x.d.attr.includes('髑髏武者')), true);
        if (!t) break;
        toZone(t, p.gauge);
        log(`${t.d.name} をゲージに置いた`);
      }
    }});
  def('BT03/0016', {name: '天空忍者 闇烏', type: 'monster', size: 1, pow: 4000, crit: 1, def: 1000, attr: ['忍者'], world: 'カタナワールド', kw: ['移動'],
    text: ['■“天狗の空気銃”このカードの前の相手のモンスターが【レスト】した時、相手にダメージ１。', '『移動』'],
    onFoeRest: async p => { await damage(foe(p), 1); }});
  def('BT03/0034', {name: '天下五剣 鬼丸', type: 'item', pow: 6000, crit: 3, attr: ['日本刀', '武器'], world: 'カタナワールド', cost: {gauge: 1},
    text: ['■【装備コスト】ゲージ１を払う。', '■このカードを装備した時、デッキの上から２枚をこのカードのソウルに入れる。', '■君のターン終了時、このカードが【レスト】なら、このカードのソウル１枚をドロップに置く。置けないなら、このカードを破壊する。'],
    onEquip: async (p, c) => { c.soul.push(...p.deck.splice(0, 2)); },
    onOwnTurnEnd: async (p, c) => {
      if (!c.rest) return;
      if (c.soul.length) { p.drop.push(c.soul.pop()); }
      else await destroy(c);
    }});
  def('BT03/0057', {name: '狙撃忍者 与一', type: 'monster', size: 1, pow: 2000, crit: 1, def: 5000, attr: ['忍者'], world: 'カタナワールド',
    text: ['■“忍法スナイプの術”このカードの前の相手のモンスターが【レスト】した時、相手にダメージ１。'],
    onFoeRest: async p => { await damage(foe(p), 1); }});
  def('BT03/0060', {name: '闇忍術 毒瘴陣', type: 'spell', set: true, attr: ['忍法'], world: 'カタナワールド', cost: {gauge: 2},
    text: ['『設置』', '■【使用コスト】ゲージ２を払う。', '■君のメインフェイズ開始時、相手にダメージ１。'],
    onMainStart: async p => { await damage(foe(p), 1); }});
  def('BT03/0061', {name: '血戦のゴジョー大橋', type: 'spell', set: true, attr: ['忍法', '地形'], world: 'カタナワールド', cost: {gauge: 1}, noSideAttack: true,
    text: ['『設置』', '■【使用コスト】ゲージ１を払う。', '■君と相手とモンスターは、レフトとライトのモンスターに攻撃できない。']});
  def('BT03/0067', {name: '危険な導火線', type: 'spell', attr: ['ドロー', '罠'], world: 'ダンジョンワールド',
    text: ['■君はデッキの上から２枚を見て、１枚を相手に公開する。２枚とも裏向きにしてシャッフルし、相手はその２枚からランダムで１枚選ぶ。同じカード名なら２枚を手札に加え、違うなら２枚をゲージに置く。「危険な導火線」は１ターンに１回だけ使える。'],
    can: p => G.phase === 'main' && p.used.fuse !== G.turnNo && p.deck.length >= 2,
    play: async p => {
      p.used.fuse = G.turnNo;
      const [a, b] = p.deck.splice(0, 2);
      const show = await ask(p, '相手に見せるカードを選ぶ', [{label: a.d.name, value: a}, {label: b.d.name, value: b}]);
      if (!show) { p.deck.push(a, b); return; }
      log(`${p.name}：${show.d.name} を公開した`);
      const chosen = Math.random() < .5 ? a : b;
      log(`相手は${chosen.d.name}を選んだ`);
      if (chosen.d.name === show.d.name) { p.hand.push(a, b); log('同じカード名なので２枚を手札に加えた'); }
      else { p.gauge.push(a, b); log('違うカード名なので２枚をゲージに置いた'); }
    }});
  def('BT03/0069', {name: '魔王のダンジョン', type: 'spell', set: true, attr: ['魔王'], world: 'ダンジョンワールド', cost: {gauge: 1},
    text: ['■君の場に《魔王》があるなら使える。', '『設置』', '■君のターン開始時、君のドロップゾーンのサイズ１以下の《Dエネミー》１枚を【コールコスト】を払って、コールできる。'],
    can: p => fieldCards(p).some(x => x.d.attr.includes('魔王')),
    when: {onTurnStart: p => p.drop.some(x => x.d.type === 'monster' && x.d.attr.includes('Dエネミー') && sizeOf(x) <= 1 && canPay(p, x.d.cost, x))},
    onTurnStart: async p => {
      const t = await pick(p, 'コールするサイズ１以下の《Dエネミー》を選ぶ',
        p.drop.filter(x => x.d.type === 'monster' && x.d.attr.includes('Dエネミー') && sizeOf(x) <= 1 && canPay(p, x.d.cost, x)), true);
      if (!t) return;
      const area = await askCallArea(p, t);
      if (area) await call(p, t, area, false, p.drop, {noRespond: true});
    }});
  def('BT03/0098', {name: 'グミスライム', type: 'monster', size: 1, pow: 2000, crit: 2, def: 3000, attr: ['Dエネミー'], world: 'ダンジョンワールド', noMoveFoe: true,
    text: ['■“ひっつくよ”相手の場のモンスター全ては、『移動』できず、手札に戻せない。']});

  // ----- BT03 その4 -----
  def('BT03/0028', {name: '迅雷フォーメーション！', type: 'spell', set: true, attr: ['ドラゴン'], world: 'ドラゴンワールド',
    text: ['『設置』', '■相手のターン中、君の場のカード名に「迅雷騎士団」を含むモンスターが『移動』した時、君のデッキの上から１枚をゲージに置く。', '■“真・迅雷フォーメーション”君のファイナルフェイズの開始時、このカードと君の場のモンスター全てを破壊し、ゲージ４を払ってよい。そうしたら、君のデッキの上から３枚をドロップゾーンに置く。その中のカード名に「迅雷騎士団」を含むモンスター３枚までを【コールコスト】を払ってコールし、もう１度アタックフェイズを行う。'],
    when: {onMove: (p, s, c) => G.turn !== p.i && c.d.name.includes('迅雷騎士団'), onFinalStart: p => p.gauge.length >= 4},
    onMove: async (p, s, c) => {
      if (G.turn !== p.i && c.d.name.includes('迅雷騎士団')) chargeTop(p, 1);
    },
    onFinalStart: async (p, s) => {
      if (p.gauge.length < 4) return;
      if (!await ask(p, '真・迅雷フォーメーションを使う？（ゲージ４）', [{label: '使う', value: true}, {label: '使わない', value: false}], false, s)) return;
      if (!areaOf(s)) return;
      toDrop(s);
      for (const c of [...monsters(p)]) if (areaOf(c)) await destroy(c);
      await pay(p, {gauge: 4});
      const top = p.deck.splice(0, 3);
      p.drop.push(...top);
      const cands = top.filter(x => x.d.type === 'monster' && x.d.name.includes('迅雷騎士団') && canPay(p, x.d.cost, x));
      for (let k = 0; k < 3 && cands.length; k++) {
        const t = await pick(p, 'コールする迅雷騎士団を選ぶ', cands, true);
        if (!t) break;
        remove(cands, t);
        const area = await askCallArea(p, t);
        if (area) await call(p, t, area, false, p.drop, {noRespond: true});
      }
      G.extraAttack = p.i;
      log('もう一度アタックフェイズを行う');
    }});
  def('BT03/0033', {name: 'ガッチャ！', type: 'spell', attr: ['魔力'], world: 'ドラゴンワールド', cost: {gauge: 2},
    text: ['■【使用コスト】ゲージ２を払う。', '■君のライフが５以下なら使える。', '■そのターン中、次に君の場のモンスターの【起動】でゲージを払う時、君のゲージと相手のゲージから払える。'],
    can: p => G.phase === 'main' && p.life <= 5,
    play: p => { p.gatcha = G.turnNo; log('このターン、次にゲージを払う時は相手のゲージからも払える'); }});
  def('BT03/0105', {name: 'アーマナイト・ケルベロス “A”', type: 'monster', size: 2, pow: 6000, crit: 3, def: 6000, attr: ['アーマナイト'], world: 'デンジャーワールド', cost: {gauge: 1},
    text: ['■【コールコスト】ゲージ１を払う。', '■【起動】君のライフが５以下なら、場のこのカードを君の《武器》のソウルに入れてよい。', '■このカードが君の《武器》のソウルにあるなら、その《武器》を打撃力＋２する。', '■【起動】“ガルチャージ！”このカードが君の《武器》のソウルにあるなら、ゲージ３を払ってよい。払ったら、そのターン中、その《武器》を打撃力＋３する。'],
    acts: (p, c) => p.life <= 5 && p.field.item ? [{
      label: '【起動】武器のソウルに入れる',
      value: async () => {
        if (!areaOf(c) || !p.field.item) return;
        const it = p.field.item;
        toZone(c, it.soul);
        it.km = it.km || {}; it.km.crit = (it.km.crit || 0) + 2;
        it.soulActs = it.soulActs || [];
        it.soulActs.push({
          label: '【起動】ガルチャージ！（ゲージ３で武器の打撃力＋３）',
          can: p => p.gauge.length >= 3,
          value: async () => {
            if (!p.field.item || p.field.item !== it || p.gauge.length < 3) return;
            await pay(p, {gauge: 3});
            it.tm.crit = (it.tm.crit || 0) + 3;
            log(`${it.d.name} の打撃力＋３`);
          }
        });
        log(`${c.d.name} を ${it.d.name} のソウルに入れ、打撃力＋２`);
      }}] : []});

  // ===== BT04のカード =====
  const isBlack = c => !!c && c.d.attr.includes('黒竜');
  const isWider = c => !!c && c.d.attr.includes('ワイダーサカー');
  const isDeath = c => !!c && c.d.attr.includes('死');

  def('BT04/0006', {name: 'ブラックドラゴン マヴェルティカー', type: 'monster', size: 3, pow: 7000, crit: 2, def: 8000, attr: ['黒竜'], world: 'ダークネスドラゴンワールド', cost: {gauge: 3}, kw: ['2回攻撃'],
    text: ['■【コールコスト】ゲージ３を払う。', '■“霊撃”このカードの攻撃で、相手のモンスターを破壊した時、相手にダメージ１。', '『２回攻撃』'],
    onDestroyHit: async p => { await damage(foe(p), 1); }});
  def('BT04/0007', {name: 'デビル・スティグマ', type: 'spell', counter: true, attr: ['深淵', 'チャージ', '回復'], world: 'ダークネスドラゴンワールド',
    text: ['■このカードはファイナルフェイズ中には使えない。', '■【対抗】君の場のモンスター１枚を破壊する。破壊したら、デッキの上から２枚をゲージに置き、君のライフを＋１する。'],
    can: p => G.phase !== 'final' && monsters(p).length,
    declare: p => pick(p, '破壊する自分のモンスターを選ぶ', monsters(p)),
    play: async (p, c, t) => {
      if (!t) return;
      await destroy(t);
      chargeTop(p, 2); heal(p, 1);
    }});
  def('BT04/0008', {name: 'スロウ・ペインフォー', type: 'impact', attr: ['黒竜'], world: 'ダークネスドラゴンワールド', cost: {gauge: 4},
    text: ['■相手のライフが４以下で、相手のセンターにモンスターがいないなら使える。', '■【使用コスト】ゲージ４を払い、君の場の《黒竜》のモンスター１枚を破壊する。', '■相手にダメージ４！！'],
    can: p => G.phase === 'final' && foe(p).life <= 4 && !foe(p).field.center && monsters(p).some(isBlack),
    play: async p => {
      const t = await pick(p, '破壊する《黒竜》を選ぶ', monsters(p).filter(isBlack));
      if (t) await destroy(t);
      await damage(foe(p), 4);
    }});
  def('BT04/0012', {name: 'ゴルゴン三姉妹 エウリュアレー', type: 'monster', size: 2, pow: 5000, crit: 2, def: 4000, attr: ['オリンピア', 'ワイダーサカー'], world: 'レジェンドワールド', cost: {gauge: 1},
    text: ['■【コールコスト】ゲージ１を払う。', '■君の場にこのカード以外のカード名に「ゴルゴン」を含むカードがあるなら、このカードは『２回攻撃』を得る。'],
    aura: (p, c) => fieldCards(p).some(x => x !== c && x.d.name.includes('ゴルゴン')) ? {kw: ['2回攻撃']} : null});
  def('BT04/0013', {name: '円卓の騎士 アーサー王', type: 'monster', size: 2, pow: 4000, crit: 2, def: 5000, attr: ['英雄', '騎士'], world: 'レジェンドワールド', cost: {gauge: 1},
    text: ['■【コールコスト】ゲージ１を払う。', '■このカードが他の《英雄》と連携攻撃した時、デッキの上から１枚をゲージに置き、そのターン中、このカードは『貫通』を得る。'],
    onAttack: async (p, c, atk) => {
      if (atk.length >= 2 && atk.some(x => x !== c && isHero(x))) {
        chargeTop(p, 1); (c.tm.kw ||= []).push('貫通');
      }
    }});
  def('BT04/0015', {name: '風の精 シルフ', type: 'monster', size: 0, pow: 1000, crit: 1, def: 1000, attr: ['ワイダーサカー'], world: 'レジェンドワールド', cost: {gauge: 1},
    text: ['■【コールコスト】ゲージ１を払う。', '■このカードが登場した時、君のドロップゾーンのアイテム１枚を手札に加えてよい。'],
    onEnter: async p => {
      const t = await pick(p, '手札に加えるアイテムを選ぶ', p.drop.filter(x => x.d.type === 'item'), true);
      if (t) { remove(p.drop, t); t.known = true; p.hand.push(t); }
    }});
  def('BT04/0018', {name: 'デスウィザード・ドラゴン', type: 'monster', size: 2, pow: 3000, crit: 2, def: 3000, attr: ['黒竜', '死', '魔術師'], world: 'ダークネスドラゴンワールド',
    text: ['■このカードが登場した時、デッキの上から２枚をゲージに置き、君にダメージ１。'],
    onEnter: async p => { chargeTop(p, 2); await damage(p, 1); }});
  def('BT04/0019', {name: 'ジャッジメント・デイ', type: 'spell', attr: ['死', '強化'], world: 'ダークネスドラゴンワールド', cost: {gauge: 1},
    text: ['■【使用コスト】ゲージ１を払う。', '■そのターン中、君の場の《死》のモンスター全てを打撃力＋１！「ジャッジメント・デイ」は１ターンに１回だけ使える。'],
    can: p => G.phase === 'main' && p.used.judgment !== G.turnNo,
    play: p => { p.used.judgment = G.turnNo; p.judgmentDay = G.turnNo; }});
  def('BT04/0021', {name: 'ジャックナイフ “イェーガー”', type: 'monster', size: 2, pow: 6000, crit: 2, def: 6000, attr: ['武装騎竜', '緑竜'], world: 'ドラゴンワールド', cost: {gauge: 1}, stackOn: 'ジャックナイフ', kw: ['ソウルガード'],
    text: ['■【コールコスト】ゲージ１を払い、このカードを君の場のカード名に「ジャックナイフ」を含むモンスターの上に重ねる。', '■“スナイプ！”このカードが攻撃した時、君の手札１枚を捨ててよい。捨てたら、相手にダメージ２！！', '『ソウルガード』'],
    onAttack: async (p, c) => {
      if (!p.hand.length) return;
      if (!await ask(p, `${c.d.name}：手札１枚を捨てて２ダメージを与える？`, [{label: '捨てる', value: true}, {label: '捨てない', value: false}], false, c)) return;
      const x = await pick(p, '捨てる手札を選ぶ', p.hand);
      if (x) { await discardHand(p, x); await damage(foe(p), 2); }
    }});
  def('BT04/0022', {name: '双角騎士王 アレクサンダー', type: 'monster', size: 2, pow: 5000, crit: 2, def: 6000, attr: ['竜騎士'], world: 'ドラゴンワールド', cost: {gauge: 1},
    text: ['■【コールコスト】ゲージ１を払う。', '■君のドロップゾーンにカード名に「アレクサンダー」を含むカード２枚以上があるなら、このカードは『２回攻撃』を得る！'],
    aura: p => p.drop.filter(x => x.d.name.includes('アレクサンダー')).length >= 2 ? {kw: ['2回攻撃']} : null});
  def('BT04/0023', {name: 'ガルガンチュアブレイド ブラックスマッシャー', type: 'item', pow: 7000, crit: 3, attr: ['ドラゴン', '武器'], world: 'ドラゴンワールド', cost: {gauge: 2, discard: 2},
    text: ['■【装備コスト】ゲージ２を払い、手札２枚を捨てる。', '■このカードを装備した時、君のライフを＋３する。'],
    onEquip: async p => { heal(p, 3); }});
  def('BT04/0024', {name: '轟斬!! ガルガンチュア・パニッシャー!!', type: 'impact', attr: ['ドラゴン'], world: 'ドラゴンワールド', cost: {gauge: 5},
    text: ['■相手のライフが５以下で、君のセンターと相手のセンターにモンスターがいないなら使える。', '■【使用コスト】ゲージ５を払う。', '■相手にダメージ５！！このカードは無効化されず、このカードのダメージは減らない。'],
    can: p => G.phase === 'final' && foe(p).life <= 5 && !p.field.center && !foe(p).field.center,
    play: async p => { await damage(foe(p), 5, true); }});
  def('BT04/0027', {name: '装甲竜 クエレブレ', type: 'monster', size: 2, pow: 7000, crit: 2, def: 5000, attr: ['ワイダーサカー', 'ドラゴン'], world: 'レジェンドワールド', cost: {gauge: 2, soul: {from: 'deckTop', max: 1}}, noCenter: true, kw: ['貫通', 'ソウルガード'],
    text: ['■このカードはセンターにコールできない。', '■【コールコスト】ゲージ２を払い、デッキの上から１枚をこのカードのソウルに入れる。', '『貫通』『ソウルガード』']});
  def('BT04/0029', {name: 'ゴルゴン三姉妹 メデューサ', type: 'monster', size: 1, pow: 5000, crit: 1, def: 5000, attr: ['オリンピア', 'ワイダーサカー'], world: 'レジェンドワールド',
    text: ['■このカードが登場した時、君の手札のカード名に「ゴルゴン」を含むカード１枚を捨ててよい。捨てたら、相手の場のサイズ１以下のモンスター全てを破壊する。'],
    onEnter: async p => {
      const cands = p.hand.filter(x => x.d.name.includes('ゴルゴン'));
      if (!cands.length) return;
      if (!await ask(p, '「ゴルゴン」を捨てて相手のサイズ１以下を全て破壊する？', [{label: '捨てる', value: true}, {label: '捨てない', value: false}], false)) return;
      const x = await pick(p, '捨てる「ゴルゴン」を選ぶ', cands);
      if (!x) return;
      await discardHand(p, x);
      for (const c of [...monsters(foe(p))]) if (areaOf(c) && sizeOf(c) <= 1) await destroy(c);
    }});
  def('BT04/0030', {name: 'バネ足ジャック', type: 'monster', size: 1, pow: 5000, crit: 1, def: 2000, attr: ['ワイダーサカー'], world: 'レジェンドワールド',
    text: ['■“ミスチフ・ファンタジック”このカードの攻撃で、相手のモンスターを破壊した時、デッキの上から１枚をゲージに置く。'],
    onDestroyHit: async p => { chargeTop(p, 1); }});
  def('BT04/0033', {name: '大魔法 ゼウスの雷', type: 'spell', attr: ['オリンピア', '火力', '破壊'], world: 'レジェンドワールド', cost: {gauge: 3, discard: 1, life: 1},
    text: ['■【使用コスト】ゲージ３を払い、手札１枚を捨て、ライフ１を払う。', '■相手の場の防御力4000以下のモンスター全てを破壊し、相手にダメージ２！！'],
    can: p => G.phase === 'main',
    play: async p => {
      for (const c of [...monsters(foe(p))]) if (areaOf(c) && val(c, 'def') <= 4000) await destroy(c);
      await damage(foe(p), 2);
    }});
  def('BT04/0034', {name: 'デュラハンの号令', type: 'spell', attr: ['ワイダーサカー', '強化'], world: 'レジェンドワールド', cost: {gauge: 3},
    text: ['■君のライフが６以下なら使える。', '■【使用コスト】ゲージ３を払う。', '■そのターン中、君の場の《ワイダーサカー》のモンスター全ては『２回攻撃』を得る。'],
    can: p => G.phase === 'main' && p.life <= 6,
    play: p => { p.widerDouble = G.turnNo; }});
  def('BT04/0038', {name: 'ブラッディムーン・ドラゴン', type: 'monster', size: 2, pow: 7000, crit: 2, def: 1000, attr: ['黒竜', '深淵', '星'], world: 'ダークネスドラゴンワールド',
    text: ['■“霊撃”このカードの攻撃で、相手のモンスターを破壊した時、相手にダメージ１。'],
    onDestroyHit: async p => { await damage(foe(p), 1); }});
  def('BT04/0039', {name: '死竜 デスゲイズ・ドラゴン', type: 'monster', size: 1, pow: 6000, crit: 1, def: 1000, attr: ['黒竜', '死', '深淵'], world: 'ダークネスドラゴンワールド', cost: {gauge: 1},
    text: ['■【コールコスト】ゲージ１を払う。', '■“霊撃”このカードの攻撃で、相手のモンスターを破壊した時、相手にダメージ２。'],
    onDestroyHit: async p => { await damage(foe(p), 2); }});
  def('BT04/0043', {name: 'イヴィル・デスサイズ', type: 'item', pow: 4000, crit: 2, attr: ['深淵', '武器'], world: 'ダークネスドラゴンワールド', cost: {gauge: 1},
    text: ['■【装備コスト】ゲージ１を払う。', '■“霊撃”このカードの攻撃で、相手のモンスターを破壊した時、相手にダメージ１。'],
    onDestroyHit: async p => { await damage(foe(p), 1); }});
  def('BT04/0044', {name: 'アルカナ・フラッシュ', type: 'spell', attr: ['タロット', '火力'], world: 'ジェネリック', cost: {gauge: 3},
    text: ['■【使用コスト】ゲージ３を払う。', '■デッキの上から５枚を公開する。その中のカード名に「アクターナイツ」を含むモンスターの枚数分、相手にダメージ１！その後、公開したカードをデッキの下に好きな順番で置く。'],
    can: p => G.phase === 'main' && p.deck.length,
    play: async p => {
      // 公式Q365：デッキが5枚未満なら使えるが、5枚公開できないので効果は解決しない
      if (p.deck.length < 5) return;
      const top = p.deck.splice(0, 5);
      const n = top.filter(x => x.d.type === 'monster' && x.d.name.includes('アクターナイツ')).length;
      log(`公開：${top.map(x => x.d.name).join('、') || 'なし'}`);
      if (n) await damage(foe(p), n);
      p.deck.push(...top);
    }});
  def('BT04/0046', {name: 'スパイクショルダー “ブレイジング”', type: 'monster', size: 1, pow: 5000, crit: 3, def: 1000, attr: ['武装騎竜', '緑竜'], world: 'ドラゴンワールド', cost: {gauge: 1}, kw: ['貫通'],
    text: ['■君のドロップゾーンにカード名に「スパイクショルダー」を含むカードがあるなら、コールできる。', '■【コールコスト】ゲージ１を払う。', '『貫通』'],
    callCan: p => p.drop.some(x => x.d.name.includes('スパイクショルダー'))});
  def('BT04/0050', {name: '死者を呑む者 フレズベルク', type: 'monster', size: 2, pow: 5000, crit: 1, def: 6000, attr: ['アースガルド'], world: 'レジェンドワールド',
    text: ['■このカードが登場した時、君の手札１枚を捨ててよい。捨てたら、カード１枚を引く。'],
    onEnter: async p => {
      if (!p.hand.length) return;
      if (!await ask(p, '手札１枚を捨てて１枚引く？', [{label: '捨てる', value: true}, {label: '捨てない', value: false}], false)) return;
      const x = await pick(p, '捨てる手札を選ぶ', p.hand);
      if (x) { await discardHand(p, x); draw(p, 1); }
    }});
  def('BT04/0051', {name: 'ヴァヴェルドラッヘ', type: 'monster', size: 1, pow: 7000, crit: 1, def: 3000, attr: ['ワイダーサカー'], world: 'レジェンドワールド',
    text: ['■君のバディモンスターが《ワイダーサカー》ならコールできる。'],
    callCan: p => (p.buddyName || '').includes('ワイダーサカー')});
  def('BT04/0060', {name: 'アスクレピオスの万能薬', type: 'spell', attr: ['オリンピア', 'チャージ', '回復'], world: 'レジェンドワールド',
    text: ['■デッキの上から１枚をゲージに置き、君のライフを＋１する。'],
    can: p => G.phase === 'main',
    play: p => { chargeTop(p, 1); heal(p, 1); }});
  def('BT04/0066', {name: 'ブラックドラゴン フンドゥラ', type: 'monster', size: 2, pow: 3000, crit: 2, def: 3000, attr: ['黒竜'], world: 'ダークネスドラゴンワールド',
    text: ['■【起動】ゲージ１を払い、場のこのカードを破壊する。そうしたら、相手の場のサイズ２以下のモンスター１枚を破壊する。'],
    acts: (p, c) => p.gauge.length ? [{
      label: aimed(monsters(foe(p)).some(x => sizeOf(x) <= 2), '【起動】ゲージ１で自分を壊し、サイズ２以下を破壊'),
      declare: p => pick(p, '破壊する相手モンスターを選ぶ', monsters(foe(p)).filter(x => sizeOf(x) <= 2)),
      // 公式Q380：ゲージは【対抗】より前に払う。相手が先にこのカードを壊しても、払ったゲージは戻らない
      pay: async p => { await pay(p, {gauge: 1}); },
      value: async (p, c, t) => {
        if (areaOf(c)) await destroy(c);
        if (t) await destroy(t);
      }}] : []});
  def('BT04/0070', {name: 'デスシールド 死神の盾', type: 'spell', counter: true, attr: ['死', '防御', '破壊'], world: 'ダークネスドラゴンワールド', cost: {gauge: 1},
    text: ['■君が攻撃された時に使える。', '■【使用コスト】ゲージ１を払う。', '■【対抗】その攻撃を無効化し、攻撃してきた相手の場のサイズ１以下のモンスター１枚を破壊する。'],
    can: p => foeAttacking(p),
    play: async p => {
      if (G.battle) G.battle.nullified = true;
      const t = (G.battle?.atk || []).find(x => x.d.type === 'monster' && sizeOf(x) <= 1);
      if (t) await destroy(t);
    }});
  def('BT04/0071', {name: 'ギロチンカッター', type: 'spell', counter: true, attr: ['深淵', '破壊'], world: 'ダークネスドラゴンワールド', cost: {gauge: 1},
    text: ['■君がダメージを受けた時に使える。', '■【使用コスト】ゲージ１を払う。', '■【対抗】相手の場のアイテムか魔法１枚を破壊する！'],
    can: p => !!timing && timing.kind === 'damage' && timing.p === p,
    declare: p => pick(p, '破壊するアイテムか魔法を選ぶ', allField().filter(x => x.d.type === 'item' || x.d.type === 'spell')),
    play: async (p, c, t) => { if (t) await destroy(t); }});
  def('BT04/0077', {name: '竜騎士 ムサシ', type: 'monster', size: 1, pow: 5000, crit: 2, def: 3000, attr: ['竜騎士', '武士'], world: 'ドラゴンワールド',
    text: ['■君のドロップゾーンに《竜騎士》があるなら、このカードはコールできる。'],
    callCan: p => p.drop.some(x => x.d.attr.includes('竜騎士'))});
  def('BT04/0078', {name: 'レフトソード・ドラゴン', type: 'monster', size: 1, pow: 3000, crit: 2, def: 1000, attr: ['武装騎竜', '赤竜'], world: 'ドラゴンワールド',
    text: ['■このカードがレフトにいるなら、このカードの攻撃力＋2000、防御力＋2000する！'],
    aura: (p, c) => areaOf(c) === 'left' ? {pow: 2000, def: 2000} : null});
  def('BT04/0079', {name: 'ライトソード・ドラゴン', type: 'monster', size: 1, pow: 3000, crit: 2, def: 1000, attr: ['武装騎竜', '金竜'], world: 'ドラゴンワールド',
    text: ['■このカードがライトにいるなら、このカードの攻撃力＋2000、防御力＋2000する！'],
    aura: (p, c) => areaOf(c) === 'right' ? {pow: 2000, def: 2000} : null});
  def('BT04/0080', {name: 'センターソード・ドラゴン', type: 'monster', size: 1, pow: 3000, crit: 1, def: 4000, attr: ['武装騎竜', '白竜'], world: 'ドラゴンワールド',
    text: ['■このカードがセンターにいるなら、このカードの攻撃力＋2000、防御力＋2000する！'],
    aura: (p, c) => areaOf(c) === 'center' ? {pow: 2000, def: 2000} : null});
  def('BT04/0082', {name: 'エンチャントワンド・ドラゴン', type: 'monster', size: 1, pow: 1000, crit: 2, def: 6000, attr: ['武装騎竜', '赤竜'], world: 'ドラゴンワールド', cost: {gauge: 2},
    text: ['■【コールコスト】ゲージ２を払う。', '■このカードが場にいるなら、君の場の《武器》は、『貫通』を得る。'],
    auraAll: (p, x) => x.d.type === 'item' && x.d.attr.includes('武器') ? {kw: ['貫通']} : null});
  def('BT04/0089', {name: '英霊', type: 'spell', counter: true, attr: ['英雄', '強化'], world: 'レジェンドワールド',
    text: ['■【対抗】バトルしている《英雄》のモンスター１枚を選び、このバトル中、攻撃力＋3000、防御力＋3000し、『反撃』を与える！'],
    can: () => !!G.battle && battling().some(c => isHero(c)),
    declare: p => pick(p, '強化する《英雄》を選ぶ', battling().filter(c => isHero(c))),
    play: async (p, c, t) => {
      if (!t) return;
      t.bm.pow = (t.bm.pow || 0) + 3000; t.bm.def = (t.bm.def || 0) + 3000;
      (t.bm.kw ||= []).push('反撃');
    }});
  def('BT04/0090', {name: 'ザ・ワイダーサカー', type: 'spell', counter: true, attr: ['ワイダーサカー', '強化'], world: 'レジェンドワールド',
    text: ['■【対抗】バトルしている《ワイダーサカー》のモンスター１枚を選び、このバトル中、攻撃力＋3000、防御力＋3000し、『反撃』を与える！'],
    can: () => !!G.battle && battling().some(c => isWider(c)),
    declare: p => pick(p, '強化する《ワイダーサカー》を選ぶ', battling().filter(c => isWider(c))),
    play: async (p, c, t) => {
      if (!t) return;
      t.bm.pow = (t.bm.pow || 0) + 3000; t.bm.def = (t.bm.def || 0) + 3000;
      (t.bm.kw ||= []).push('反撃');
    }});
  def('BT04/0091', {name: 'ベルセルク・ガルド', type: 'spell', counter: true, attr: ['アースガルド', 'ルーン', '強化'], world: 'レジェンドワールド',
    text: ['■【対抗】バトルしているモンスター１枚を選び、このバトル中、攻撃力＋2000、防御力＋2000し、『反撃』を与える。'],
    can: () => !!G.battle && battling().length > 0,
    declare: p => pick(p, '強化するモンスターを選ぶ', battling()),
    play: async (p, c, t) => {
      if (!t) return;
      t.bm.pow = (t.bm.pow || 0) + 2000; t.bm.def = (t.bm.def || 0) + 2000;
      (t.bm.kw ||= []).push('反撃');
    }});
  def('BT04/0096', {name: 'デスルーラー ソウルブレイカー', type: 'monster', size: 2, pow: 6000, crit: 1, def: 5000, attr: ['死', '深淵'], world: 'ダークネスドラゴンワールド',
    text: ['■このカードがモンスターを攻撃した時、その相手のモンスター１枚のソウル１枚をドロップゾーンに置く。'],
    onAttack: async (p, c, atk, target) => {
      if (target !== 'fighter' && target.soul.length) { const x = target.soul.pop(); foe(p).drop.push(x); }
    }});
  def('BT04/0103', {name: 'アクターナイツ・デビル', type: 'monster', size: 2, pow: 6000, crit: 2, def: 1000, attr: ['タロット'], world: 'ジェネリック', noCenter: true,
    text: ['■このカードはセンターにコールできない。', '■このカードが登場した時、君の場のこのカード以外のカード名に「アクターナイツ」を含むカード１枚をゲージに置いてよい。'],
    onEnter: async p => {
      const t = await pick(p, 'ゲージに置く「アクターナイツ」を選ぶ', fieldCards(p).filter(x => x.id !== 'BT04/0103' && x.d.name.includes('アクターナイツ')), true);
      if (t) { toZone(t, G.p[t.owner].gauge); log(`${t.d.name} をゲージに置いた`); }
    }});
  def('BT04/0104', {name: 'フォーチュンシールド', type: 'spell', counter: true, attr: ['タロット', '防御'], world: 'ジェネリック',
    text: ['■【対抗】バトルしているモンスター１枚を選び、このバトル中、防御力＋2000し、『反撃』を与える！さらに、そのカードがカード名に「アクターナイツ」を含むなら、このバトル中、防御力＋3000！'],
    can: () => !!G.battle && battling().length > 0,
    declare: p => pick(p, '強化するモンスターを選ぶ', battling()),
    play: async (p, c, t) => {
      if (!t) return;
      t.bm.def = (t.bm.def || 0) + 2000 + (t.d.name.includes('アクターナイツ') ? 3000 : 0);
      (t.bm.kw ||= []).push('反撃');
    }});

  // ----- BT04 その2 -----
  def('BT04/0016', {name: 'スンベル・ガルド', type: 'spell', attr: ['アースガルド', 'ルーン', 'ドロー'], world: 'レジェンドワールド',
    text: ['■君のライフが６以下なら使える。', '■ドロップに「ブレッフェン・ガルド」があるなら、このカードの【使用コスト】を払わなくてよい。', '■【使用コスト】ゲージ１を払う。', '■カード２枚を引く。「スンベル・ガルド」は１ターンに１回だけ使える。'],
    can: p => G.phase === 'main' && p.life <= 6 && p.used.sumbel !== G.turnNo
      && (p.gauge.length >= 1 || p.drop.some(x => x.d.name === 'ブレッフェン・ガルド')),
    play: async p => {
      p.used.sumbel = G.turnNo;
      if (!p.drop.some(x => x.d.name === 'ブレッフェン・ガルド')) await pay(p, {gauge: 1});
      draw(p, 2);
    }});
  def('BT04/0017', {name: 'デスルーラー カース', type: 'monster', size: 3, pow: 5000, crit: 3, def: 6000, attr: ['死', '深淵'], world: 'ダークネスドラゴンワールド', cost: {gauge: 3}, kw: ['移動'], sneak: true,
    text: ['■【コールコスト】ゲージ３を払う。', '■“潜影”このカードは相手のセンターにモンスターがいても、相手を攻撃できる！', '『移動』']});
  def('BT04/0031', {name: 'アイスブレイド・ジョーカー', type: 'monster', size: 0, pow: 6000, crit: 2, def: 3000, attr: ['アースガルド', '水'], world: 'レジェンドワールド', cost: {gauge: 3},
    text: ['■【コールコスト】ゲージ３を払う。', '■このカードが君の手札から捨てられた時、ゲージ１を払ってよい。払ったら、ドロップゾーンにあるこのカードを【コールコスト】を払わずにコールする。'],
    onDiscard: async (p, c) => {
      if (!p.drop.includes(c) || !p.gauge.length) return;
      if (!await ask(p, `${c.d.name}：ゲージ１を払ってコールする？`, [{label: '払う', value: true}, {label: '払わない', value: false}], false, c)) return;
      await pay(p, {gauge: 1});
      const area = await askCallArea(p, c);
      if (area) await call(p, c, area, false, p.drop, {free: true, noRespond: true});
    }});
  def('BT04/0040', {name: 'デスルーラー ガロウズ', type: 'monster', size: 1, pow: 2000, crit: 2, def: 1000, attr: ['死', '深淵'], world: 'ダークネスドラゴンワールド', cost: {gauge: 1}, sneak: true,
    text: ['■【コールコスト】ゲージ１を払う。', '■“潜影”このカードは相手のセンターにモンスターがいても、相手を攻撃できる！', '■“魂を吸う鎖”このカードが相手にダメージを与えた時、君のライフを＋１する。'],
    onHit: async p => { heal(p, 1); }});
  def('BT04/0045', {name: 'デストロイハンマー・ドラゴン', type: 'monster', size: 2, pow: 4000, crit: 2, def: 6000, attr: ['武装騎竜', '赤竜'], world: 'ドラゴンワールド',
    text: ['■君が「ドラゴニック・デストロイ」を使った時、相手にダメージ３！！この能力は１ターンに１回だけ発動する。'],
    onSpellUse: async (p, c, used) => {
      if (used && used.d.name === 'ドラゴニック・デストロイ' && p.used.dhammer !== G.turnNo) {
        p.used.dhammer = G.turnNo; await damage(foe(p), 3);
      }
    }});
  def('BT04/0047', {name: 'ドラゴニック・カウンター', type: 'spell', counter: true, attr: ['ドラゴン', '強化'], world: 'ドラゴンワールド', cost: {gauge: 2},
    text: ['■君の場の《武装騎竜》のモンスターが攻撃されているなら使える。', '■【使用コスト】そのモンスター１枚を手札に戻し、ゲージ２を払う。', '■【対抗】相手の場のサイズ２以下のモンスター１枚を破壊する。'],
    can: p => foeAttacking(p) && !!G.battle && G.battle.target !== 'fighter' && G.battle.target.d.attr.includes('武装騎竜'),
    play: async p => {
      const t = G.battle && G.battle.target;
      if (t && areaOf(t)) toZone(t, p.hand);
      const x = await pick(p, '破壊するサイズ２以下のモンスターを選ぶ', monsters(foe(p)).filter(c => sizeOf(c) <= 2));
      if (x) await destroy(x);
    }});
  def('BT04/0049', {name: 'ドラゴニック・フォースフィールド', type: 'spell', counter: true, attr: ['ドラゴン', '防御'], world: 'ドラゴンワールド', cost: {gauge: 2},
    text: ['■【使用コスト】ゲージ２を払う。', '■【対抗】このターン中、君のレフトとライトのモンスターは破壊されない。'],
    play: p => { p.shieldSides = G.turnNo; }});
  def('BT04/0056', {name: '竜滅王 ベーオウルフ', type: 'monster', size: 1, pow: 3000, crit: 2, def: 2000, attr: ['英雄'], world: 'レジェンドワールド',
    text: ['■“ドラゴン殺し”このモンスターが属性に「ドラゴン」か「竜」を含むモンスターに攻撃した時、そのカードを破壊する。'],
    onAttack: async (p, c, atk, target) => {
      // 公式Q377：攻撃対象が変更されても、破壊するのは攻撃宣言時の対象
      const t = (G.battle && G.battle.declared) || target;
      if (t && t !== 'fighter' && areaOf(t) && t.d.attr.some(a => a.includes('竜') || a.includes('ドラゴン'))) await destroy(t);
    }});
  def('BT04/0058', {name: 'エインセルのダメージ反射', type: 'spell', counter: true, attr: ['ワイダーサカー', '火力', '防御'], world: 'レジェンドワールド', cost: {gauge: 3},
    text: ['■君が必殺技以外のダメージを受ける時に使える。', '■【使用コスト】ゲージ３を払う。', '■【対抗】そのダメージを０に減らし、相手にダメージ１！！'],
    can: p => !!timing && timing.kind === 'damage' && timing.phase === 'before' && timing.p === p,
    play: async p => {
      // 公式Q378：実際にダメージを減らした時だけ、相手に１ダメージ
      const tok = timing?.token || ++shieldSeq;
      p.damageZero = tok; p.reflectOnShield = tok;
    }});
  def('BT04/0059', {name: '大魔法 フィンブルの冬', type: 'spell', set: true, attr: ['アースガルド', 'ドロー'], world: 'レジェンドワールド',
    text: ['『設置』', '■このカードが設置された時、デッキの上から２枚をこのカードのソウルに入れる。', '■君のターン開始時、このカードのソウル１枚をドロップに置く。', '■このカードのソウルがなくなった時、カード１枚を引く。'],
    onSet: async (p, c) => { c.soul.push(...p.deck.splice(0, 2)); },
    // ロキなど、他の効果でソウルが空になった時も1枚引く（Q431）
    onSoulEmpty: async p => draw(p, 1),
    when: {onTurnStart: (p, c) => c.soul.length > 0},
    onTurnStart: async (p, c) => {
      if (!c.soul.length) return;
      p.drop.push(c.soul.pop());
      if (!c.soul.length) draw(p, 1);
    }});
  def('BT04/0063', {name: 'ルーンスタッフ', type: 'item', pow: 0, crit: 0, attr: ['アースガルド', 'ルーン', '杖'], world: 'レジェンドワールド', cost: {gauge: 1}, ignoreBigMagicLife: true,
    text: ['■【装備コスト】ゲージ１を払う。', '■君が使うカード名に「大魔法」を含むカードは、【使用コスト】のライフを払わなくてよい。', '■【起動】このカードを【レスト】する。レストしたらデッキの上から１枚をゲージに置く。'],
    acts: (p, c) => !c.rest ? [{
      label: '【起動】レストしてデッキの上から１枚をゲージへ',
      value: async () => { if (!areaOf(c) || c.rest) return; c.rest = true; chargeTop(p, 1); }}] : []});
  def('BT04/0067', {name: 'デスルーラー クリメイション', type: 'monster', size: 1, pow: 5000, crit: 1, def: 2000, attr: ['死', '深淵', '火'], world: 'ダークネスドラゴンワールド', sneak: true,
    text: ['■“潜影”このカードは相手のセンターにモンスターがいても、相手を攻撃できる！']});
  def('BT04/0068', {name: 'ブラックドラゴン コールドブレイド', type: 'monster', size: 1, pow: 5000, crit: 1, def: 1000, attr: ['黒竜', '水'], world: 'ダークネスドラゴンワールド',
    text: ['■“霊撃”このカードの攻撃で、相手のモンスターを破壊した時、相手にダメージ１。'],
    onDestroyHit: async p => { await damage(foe(p), 1); }});
  def('BT04/0069', {name: 'デスルーラー バーリオル', type: 'monster', size: 1, pow: 1000, crit: 2, def: 1000, attr: ['死', '深淵', '地'], world: 'ダークネスドラゴンワールド', sneak: true,
    text: ['■“潜影”このカードは相手のセンターにモンスターがいても、相手を攻撃できる！']});
  def('BT04/0072', {name: 'ルナティック', type: 'spell', attr: ['深淵', '破壊'], world: 'ダークネスドラゴンワールド', cost: {gauge: 1},
    text: ['■【使用コスト】ゲージ１を払う。', '■相手のゲージ１枚をドロップゾーンに置く。さらに、君の場に《黒竜》２枚以上があるなら、相手は手札１枚を選び、捨てる。'],
    // 公式Q382：相手のゲージが0枚でも使える（相手は捨てられないだけ）
    can: p => G.phase === 'main',
    play: async p => {
      const x = foe(p).gauge.pop();
      if (x) foe(p).drop.push(x);
      if (monsters(p).filter(isBlack).length >= 2 && foe(p).hand.length) {
        const h = await pick(foe(p), '捨てる手札を選ぶ', foe(p).hand);
        if (h) await discardHand(foe(p), h);
      }
    }});
  def('BT04/0074', {name: 'アクターナイツ・フォーチュン', type: 'monster', size: 3, pow: 3000, crit: 2, def: 7000, attr: ['タロット'], world: 'ジェネリック', cost: {gauge: 1}, noCenter: true,
    text: ['■このカードはセンターにコールできない。', '■【コールコスト】ゲージ１を払う。', '■“運命の輪”君のアタックフェイズ開始時、相手とジャンケンする。君がジャンケンに勝ったら、君のライフを＋２する！'],
    onAttackPhaseStart: async p => { if (await janken(p)) heal(p, 2); }});
  def('BT04/0075', {name: 'フォビドゥンエッジ・ドラゴン', type: 'monster', size: 2, pow: 5000, crit: 3, def: 3000, attr: ['武装騎竜', '白竜'], world: 'ドラゴンワールド',
    text: ['■【起動】手札のこのカードを公開し、ゲージ１を払う。そうしたら、手札のこのカードを君の場の「竜の封印」のソウルに裏向きで入れる。'],
    handAct: {
      label: '【起動】竜の封印のソウルに入れる',
      can: p => p.gauge.length >= 1,
      target: p => p.sets.some(s => s.d.name === '竜の封印'),
      pay: async (p, c) => { await pay(p, {gauge: 1}); remove(p.hand, c); },
      run: async (p, c) => {
        const s = p.sets.find(x => x.d.name === '竜の封印');
        if (s) { s.soul.push(c); log(`${c.d.name} を竜の封印のソウルに入れた`); }
        else { c.known = true; p.hand.push(c); }  // 入れる先がないので、公開したまま手札に残る
      }}});
  def('BT04/0081', {name: 'ヴァイキングソード・ドラゴン', type: 'monster', size: 1, pow: 3000, crit: 2, def: 1000, attr: ['武装騎竜', '赤竜'], world: 'ドラゴンワールド', ignoreNoAttack: true,
    text: ['■このカードが場にいる時、君のモンスター全ては、「デイ・オブ・ザ・ドラゴン」の効果を受けない。']});
  def('BT04/0088', {name: 'パワー・オブ・ミソロジー', type: 'spell', counter: true, attr: ['強化', '防御'], world: 'レジェンドワールド', cost: {gauge: 2},
    text: ['■【使用コスト】ゲージ２を払う。', '■【対抗】次の３つから１つを選ぶ。', '・君の場のモンスター全てを、そのターン中、攻撃力＋5000する。', '・君の場のモンスター１枚は、そのターン中、『貫通』を得る。', '・相手のターンの攻撃中、その攻撃を無効化する。'],
    can: () => true,
    declare: async p => {
      const mode = await ask(p, 'どの効果を使う？', [
        {label: '全场＋5000', value: 'all'},
        {label: '1枚に貫通', value: 'pierce'},
        {label: '攻撃を無効化', value: 'null'},
      ]);
      if (mode === 'pierce') {
        const t = await pick(p, '貫通を与えるモンスターを選ぶ', monsters(p));
        return {mode, t};
      }
      return {mode};
    },
    play: async (p, c, sel) => {
      if (!sel) return;
      // 公式Q390：この後でコールしたモンスターも＋5000（そのターン中ずっと）
      if (sel.mode === 'all') p.pomTurn = G.turnNo;
      else if (sel.mode === 'pierce' && sel.t) (sel.t.tm.kw ||= []).push('貫通');
      else if (sel.mode === 'null' && G.battle) G.battle.nullified = true;
    }});
  def('BT04/0094', {name: '神武装 アイギス', type: 'item', pow: 5000, crit: 2, attr: ['オリンピア', '武器'], world: 'レジェンドワールド', cost: {gauge: 1}, reduceNonAttack: true,
    text: ['■【装備コスト】ゲージ１を払う。', '■攻撃以外の君が受けるダメージを１減らす。']});
  def('BT04/0102', {name: '魔爪 ヴァンパイアクロウ', type: 'item', pow: 3000, crit: 1, attr: ['死', '武器'], world: 'ダークネスドラゴンワールド', sneak: true,
    text: ['■“潜影”このカードは相手のセンターにモンスターがいても、相手を攻撃できる！']});
  def('BT04/0035', {name: 'ブレッフェン・ガルド', type: 'spell', counter: true, attr: ['アースガルド', 'ルーン'], world: 'レジェンドワールド', cost: {gauge: 2},
    text: ['■【使用コスト】ゲージ２を払う。', '■【対抗】相手が使った魔法を無効化するか、場の魔法１枚を破壊する。さらに、君のドロップゾーンに「ベルセルク・ガルド」があるなら、手札１枚を捨て、ゲージ２を払ってよい。そうしたら、このカードを手札に戻す。'],
    can: p => (!!G.resp && !!G.resp.spell && G.resp.by === foe(p)) || [...setSpells(p), ...setSpells(foe(p))].length > 0,
    play: async (p, c) => {
      if (G.resp && G.resp.spell && G.resp.by === foe(p)) G.resp.nullified = true;
      else {
        const t = await pick(p, '破壊する魔法を選ぶ', [...setSpells(p), ...setSpells(foe(p))]);
        if (t) await destroy(t);
      }
      // ドロップに「ベルセルク・ガルド」があれば、手札1枚とゲージ2を払ってこのカードを手札に戻せる
      if (p.drop.some(x => x.d.name === 'ベルセルク・ガルド') && p.hand.length && p.gauge.length >= 2
        && await ask(p, '手札１枚とゲージ２を払って、このカードを手札に戻す？',
          [{label: '戻す', value: true}, {label: '戻さない', value: false}], false, c)) {
        const x = await pick(p, '捨てる手札を選ぶ', p.hand);
        if (x) await discardHand(p, x);
        await pay(p, {gauge: 2});
        c.movedToHand = true; log(`${c.d.name} を手札に戻した`);
      }
    }});

  // ----- BT04 その3 -----
  def('BT04/0003', {name: '魔狼 フェンリル', type: 'monster', size: 3, pow: 10000, crit: 6, def: 7000, attr: ['アースガルド'], world: 'レジェンドワールド', cost: {gauge: 5}, ignoreGleipnir: true,
    text: ['■【コールコスト】ゲージ５を払う。', '■場のこのカードは、「グレイプニル」の効果を受けず、攻撃できる。']});
  def('BT04/0009', {name: '竜騎士 ナポレオン', type: 'monster', size: 3, pow: 9000, crit: 3, def: 7000, attr: ['竜騎士'], world: 'ドラゴンワールド', cost: {gauge: 3}, noCenter: true,
    text: ['■このカードはセンターにコールできない。', '■【コールコスト】ゲージ３を払う。', '■このカードが登場した時、ドロップのサイズ２の《竜騎士》１枚を、【コールコスト】を払ってコールしてよい。そのカードは「竜騎士 ナポレオン」が場にいるなら、サイズ０になる。'],
    onEnter: async p => {
      const t = await pick(p, 'コールするサイズ２の《竜騎士》を選ぶ', p.drop.filter(x => x.d.type === 'monster' && x.d.attr.includes('竜騎士') && sizeOf(x) === 2));
      if (!t) return;
      const area = await askCallArea(p, t);
      if (!area) return;
      // 公式Q336：サイズ超過の処理より先にサイズ０になる
      t.sizeFromNapoleon = true;
      await call(p, t, area, false, p.drop, {noRespond: true});
      if (!areaOf(t) || !fieldCards(p).some(x => x.d.name === '竜騎士 ナポレオン')) t.sizeFromNapoleon = false;
    }});
  def('BT04/0020', {name: 'ナイトメア・ディスペアー', type: 'impact', attr: ['死', '深淵'], world: 'ダークネスドラゴンワールド', cost: {gauge: 3},
    text: ['■ドロップに《死》５枚以上があるなら使える。', '■【使用コスト】ゲージ３を払う。', '■相手のセンターのモンスターを【スタンド】し、そのターン中、打撃力＋１し、そのモンスターで相手を攻撃する！'],
    can: p => G.phase === 'final' && !(G.turnNo === 1 && G.attacks >= 1) && p.drop.filter(isDeath).length >= 5 && !!foe(p).field.center,
    play: async p => {
      const t = foe(p).field.center;
      if (!t) return;
      t.rest = false;
      t.tm.crit = (t.tm.crit || 0) + 1;
      await damage(foe(p), val(t, 'crit'));
    }});
  def('BT04/0026', {name: '魔獣 グレンデル', type: 'monster', size: 3, pow: 6000, crit: 2, def: 6000, attr: ['ワイダーサカー'], world: 'レジェンドワールド', cost: {gauge: 3}, kw: ['2回攻撃'], effectImmuneMagic: true, deathCurse: true,
    text: ['■【コールコスト】ゲージ３を払う。', '■“黄金の皮膚”このカードは魔法の効果によって破壊されない。', '■“デスカース”このカードに攻撃したモンスターは、ターン終了時に破壊される。', '『２回攻撃』']});
  def('BT04/0032', {name: '大魔法 ラグナロク', type: 'spell', attr: ['アースガルド', '破壊'], world: 'レジェンドワールド', cost: {gauge: 3, life: 2},
    text: ['■君の場にソウルのない「大魔法 フィンブルの冬」があるなら使える。', '■【使用コスト】ゲージ３を払い、ライフ２を払う。', '■君と相手の手札全てを捨て、場のモンスターの能力全てを無効化し、場のカード全てを破壊する。'],
    can: p => G.phase === 'main' && p.sets.some(x => x.d.name === '大魔法 フィンブルの冬' && !x.soul.length),
    play: async p => {
      for (const q of G.p) for (const x of [...q.hand]) await discardHand(q, x);
      G.noAbilities = true;
      for (const c of [...allField()]) if (areaOf(c)) await destroy(c);
      G.noAbilities = false;
    }});
  def('BT04/0073', {name: 'ダークエナジー', type: 'spell', counter: true, attr: ['黒竜', '強化'], world: 'ダークネスドラゴンワールド', cost: {gauge: 1},
    text: ['■君の場のモンスターが破壊される時に使える。', '■【使用コスト】ゲージ１を払う。', '■【対抗】そのモンスター１枚を選び、破壊を無効化し、そのターン中、『反撃』を与える。'],
    can: p => !!G.battle && monsters(p).length > 0,
    declare: p => pick(p, '破壊を無効化するモンスターを選ぶ', monsters(p)),
    play: async (p, c, t) => {
      if (!t) return;
      t.tm.stay = {heal: 0};
      (t.tm.kw ||= []).push('反撃');
    }});
  def('BT04/0076', {name: '迅雷騎士団 パラッシュソード・ドラゴン', type: 'monster', size: 1, pow: 6000, crit: 1, def: 4000, attr: ['武装騎竜', '青竜'], world: 'ドラゴンワールド', cost: {gauge: 1}, freeWithThunder: true,
    text: ['■このカードは君の場にカード名に「迅雷騎士団」を含むカードがあるなら【コールコスト】を払わずにコールできる。', '■【コールコスト】ゲージ１を払う。']});
  def('BT04/0092', {name: 'グレイプニル', type: 'spell', set: true, attr: ['アースガルド', '召喚'], world: 'レジェンドワールド',
    text: ['『設置』', '■【使用コスト】ドロップのサイズ３のモンスター１枚をこのカードのソウルに入れる。', '■このカードが破壊される場合、このカードのソウルのモンスターを【コールコスト】を払わずにコールしてよい。そのターン中、そのモンスターは攻撃できない。'],
    can: p => p.drop.some(x => x.d.type === 'monster' && sizeOf(x) === 3),
    onSet: async (p, c) => {
      const t = await pick(p, 'ソウルに入れるサイズ３のモンスターを選ぶ', p.drop.filter(x => x.d.type === 'monster' && sizeOf(x) === 3));
      if (t) { remove(p.drop, t); c.soul.push(t); }
    },
    onDestroyedSet: async (p, c) => {
      const t = c.soul.find(x => x.d.type === 'monster');
      if (!t) return;
      const area = await askCallArea(p, t);
      if (!area) return;
      await call(p, t, area, false, c.soul, {free: true, noRespond: true});
      if (areaOf(t)) t.noAttackTurn = G.turnNo;
    }});

  // ===== 2014年 世界大会の優勝デッキ =====
  const TK = c => c.d.name.includes('迅雷騎士団');
  // 「場の魔法」は、設置した魔法だけを指す。設置した必殺技は魔法ではない（公式Q174）
  const setSpells = p => p.sets.filter(s => s.d.type === 'spell');
  // 公式Q131・Q510：フラッグのワールドとジェネリック以外のカードは、カード名や属性の情報を失う
  const inFlag = (p, c) => c.d.world === p.flag || c.d.world === 'ジェネリック';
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
  const soloAttack = () => !!G.battle && G.battle.atk.filter(areaOf).length === 1;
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
      target.tm.stay = {heal: extra.heal || 0, kw: extra.kw, may: extra.may && c.d.name};
    }});

  // ----- BT05 その1 -----
  const isWater = c => !!c && c.d.attr.includes('水');
  const isMage = c => !!c && c.d.attr.includes('魔術師');
  const isAbyss = c => !!c && c.d.attr.includes('深淵');
  def('BT05/0001', {name: '超武装騎竜 ゼネラル・ボールドネス', type: 'monster', size: 3, pow: 7000, crit: 4, def: 7000, attr: ['武装騎竜', '白竜'], world: 'ドラゴンワールド',
    cost: {gauge: 3, soul: {from: 'hand', max: 2, optional: true, filter: c => c.d.type === 'monster' && c.d.size === 3}},
    kw: ['移動', 'ソウルガード'], lifelink: 2,
    text: ['■【コールコスト】ゲージ３を払い、君の手札のサイズ３のモンスター２枚までをこのカードのソウルに入れる。', '■【起動】ゲージ１を払う。払ったら、相手の場の魔法かアイテム１枚を破壊する。', '『移動』『ソウルガード』『ライフリンク２』'],
    acts: (p, c) => p.gauge.length >= 1 ? [{
      label: aimed(setSpells(foe(p)).length || foe(p).field.item, '【起動】ゲージ１で相手の魔法かアイテムを破壊'),
      declare: p => pick(p, '破壊する魔法かアイテムを選ぶ', [...setSpells(foe(p)), foe(p).field.item].filter(Boolean)),
      pay: p => pay(p, {gauge: 1}),
      value: async (p, c, t) => { if (t) await destroy(t); }}] : []});
  def('BT05/0003', {name: 'ヴェノムハルパー・ドラゴン', type: 'monster', size: 1, pow: 1000, crit: 2, def: 3000, attr: ['武装騎竜', '赤竜'], world: 'ドラゴンワールド',
    text: ['■このカードが相手にダメージを与えた時、君のデッキの上から１枚をゲージに置く。'],
    onHit: async p => chargeTop(p, 1)});
  def('BT05/0005', {name: '人造天使 ヴィルジニー・カスタ', type: 'monster', size: 3, pow: 8000, crit: 1, def: 6000, attr: ['魔術師'], world: 'マジックワールド', cost: {gauge: 2}, kw: ['2回攻撃'],
    sizeDown: (p, c) => monsters(p).some(x => x !== c && isMage(x) && x.d.size === 2) ? 3 : 0,
    text: ['■【コールコスト】ゲージ２を払う。', '■君の場にサイズ２の《魔術師》がいるなら、このカードのサイズを３減らす。', '『２回攻撃』']});
  def('BT05/0007', {name: 'デスルーラー サーティーン', type: 'monster', size: 3, pow: 13000, crit: 2, def: 3000, attr: ['死', '深淵'], world: 'ダークネスドラゴンワールド', cost: {gauge: 2}, kw: ['2回攻撃'],
    text: ['■【コールコスト】ゲージ２を払う。', '■このカードが登場した時、相手にダメージ１！相手のドロップゾーンが13枚ぴったりなら、かわりにダメージ５！！', '『２回攻撃』'],
    onEnter: async p => { const o = foe(p); await damage(o, o.drop.length === 13 ? 5 : 1); }});
  def('BT05/0008', {name: '終末の黒竜 デスタリカ', type: 'monster', size: 3, pow: 10000, crit: 2, def: 3000, attr: ['黒竜', '深淵'], world: 'ダークネスドラゴンワールド', cost: {gauge: 4}, kw: ['2回攻撃'], noSoulGuard: true,
    text: ['■【コールコスト】ゲージ４を払う。その後、君のドロップゾーンの《深淵》全てをこのカードのソウルに入れる。', '■このカードが攻撃された時か場から離れる時、このカードのソウル３枚をデッキの下に置いたら、その攻撃を無効化するか、このカードを場に残す。', '■このカードは『ソウルガード』を得られない。', '『２回攻撃』'],
    onCall: async (p, c) => { for (const x of p.drop.filter(isAbyss)) { remove(p.drop, x); c.soul.push(x); } },
    onDefend: async (p, c) => {
      if (c.soul.length < 3) return;
      const yes = await ask(p, `${c.d.name}：ソウル３枚をデッキの下に置いて攻撃を無効化する？`, [{label: '無効化する', value: true}, {label: 'しない', value: false}], false, c);
      if (!yes) return;
      for (let k = 0; k < 3 && c.soul.length; k++) p.deck.push(c.soul.pop());
      if (G.battle) G.battle.nullified = true;
    },
    leaveWithSoul: 3});
  def('BT05/0009', {name: '大邪竜 サマエル・アポカリプス', type: 'monster', size: 3, pow: 8000, crit: 1, def: 7000, attr: ['黒竜', '死'], world: 'ダークネスドラゴンワールド', cost: {gauge: 3}, kw: ['2回攻撃'],
    text: ['■【コールコスト】ゲージ３を払う。', '■“霊撃”このカードの攻撃で相手のモンスターを破壊した時、相手にダメージ２！', '『２回攻撃』'],
    onDestroyHit: async p => { await damage(foe(p), 2); }});
  def('BT05/0013', {name: 'ガントレットソード・ドラゴン', type: 'monster', size: 1, pow: 4000, crit: 3, def: 3000, attr: ['武装騎竜', '金竜'], world: 'ドラゴンワールド', cost: {gauge: 3}, freeIfLife: 5,
    text: ['■君のライフが５以下なら、このカードの【コールコスト】を払わずにコールできる。', '■【コールコスト】ゲージ３を払う。']});
  def('BT05/0014', {name: 'トマホーク・ドラゴン', type: 'monster', size: 0, pow: 2000, crit: 2, def: 1000, attr: ['武装騎竜', '赤竜'], world: 'ドラゴンワールド', cost: {gauge: 1}, returnAfterBattle: true,
    text: ['■【コールコスト】ゲージ１を払う。', '■このカードのバトル終了時、このカードを君の手札に戻す！']});
  def('BT05/0017', {name: '白竜仙人 七瀬', type: 'monster', size: 2, pow: 5000, crit: 2, def: 5000, attr: ['水'], world: 'カタナワールド', kw: ['ソウルガード'],
    cost: {gauge: 1, soul: {from: 'drop', max: 2, optional: true, filter: isWater}},
    text: ['■【コールコスト】ゲージ１を払い、君のドロップゾーンの《水》２枚までをこのカードのソウルに入れる。', '■【起動】このカードのソウル１枚をドロップゾーンに置く。置いたら、相手のゲージ１枚をドロップゾーンに置く。', '『ソウルガード』'],
    acts: (p, c) => c.soul.length ? [{
      label: '【起動】ソウル１枚で相手のゲージを１枚落とす',
      value: async p => {
        const x = c.soul.pop(); if (x) p.drop.push(x);
        // 公式Q307：相手のゲージは、能力を使った側が選ぶ
        if (foe(p).gauge.length) {
          const y = await pick(p, '相手のゲージから落とす1枚を選ぶ', foe(p).gauge);
          if (y) { remove(foe(p).gauge, y); foe(p).drop.push(y); }
        }
      }}] : []});
  def('BT05/0021', {name: 'デスルーラー グリューエン', type: 'monster', size: 2, pow: 4000, crit: 3, def: 3000, attr: ['死', '深淵', '火'], world: 'ダークネスドラゴンワールド', cost: {gauge: 1}, counterAct: true,
    text: ['■【コールコスト】ゲージ１を払う。', '■【対抗】【起動】このカードを破壊する。破壊したら、相手の場のサイズ１以下のモンスター１枚を破壊する！'],
    acts: (p, c) => areaOf(c) ? [{
      label: '【対抗】【起動】このカードを破壊してサイズ１以下を破壊',
      declare: p => pick(p, '破壊する相手のサイズ１以下のモンスターを選ぶ', monsters(foe(p)).filter(x => sizeOf(x) <= 1)),
      value: async (p, c, t) => { await destroy(c); if (t) await destroy(t); }}] : []});
  def('BT05/0022', {name: 'ブラックドラゴン スパインチラー', type: 'monster', size: 1, pow: 3000, crit: 0, def: 3000, attr: ['黒竜', '深淵'], world: 'ダークネスドラゴンワールド',
    text: ['■“霊撃”このカードの攻撃で相手のモンスターを破壊した時、相手にダメージ２！'],
    onDestroyHit: async p => { await damage(foe(p), 2); }});
  def('BT05/0027', {name: '竜騎士 モトナリ', type: 'monster', size: 2, pow: 4000, crit: 2, def: 4000, attr: ['竜騎士'], world: 'ドラゴンワールド',
    text: ['■君のメインフェイズ開始時、君のデッキの上から１枚をゲージに置く。'],
    onMainStart: async p => chargeTop(p, 1)});
  def('BT05/0028', {name: '竜騎士 ミツヒデ', type: 'monster', size: 1, pow: 2000, crit: 2, def: 1000, attr: ['竜騎士'], world: 'ドラゴンワールド',
    text: ['■このカードが打撃力３以上のモンスターに攻撃した時、そのモンスターを破壊する！！'],
    onAttack: async (p, c, atk, target) => { if (target !== 'fighter' && val(target, 'crit') >= 3) await destroy(target); }});
  def('BT05/0030', {name: 'ドラゴニック・トラスト', type: 'spell', attr: ['ドラゴン', '強化'], world: 'ドラゴンワールド', cost: {gauge: 2},
    text: ['■【使用コスト】ゲージ２を払う。', '■このカードを君の場のサイズ２以下のモンスター１枚のソウルに入れる。', '■このカードがサイズ２以下のモンスターのソウルにあるなら、そのモンスターは『貫通』と『ソウルガード』を得る。'],
    can: p => monsters(p).some(x => sizeOf(x) <= 2),
    declare: p => pick(p, 'ソウルに入れるサイズ２以下のモンスターを選ぶ', monsters(p).filter(x => sizeOf(x) <= 2)),
    play: async (p, c, t) => {
      if (!t || !areaOf(t)) return;
      t.soul.push(c); c.movedToSoul = true;
      log(`${t.d.name} のソウルにドラゴニック・トラスト`);
    }, soulAura: (p, host) => sizeOf(host) <= 2 ? {kw: ['貫通', 'ソウルガード']} : null});
  def('BT05/0032', {name: 'マジックアーティスト アンディ', type: 'monster', size: 1, pow: 1000, crit: 2, def: 2000, attr: ['魔術師', '芸術'], world: 'マジックワールド', mageCostDown: true,
    text: ['■君が《魔術師》を手札からコールする場合、【コールコスト】に書かれている払うゲージの数値は１少なくなる。']});
  def('BT05/0033', {name: 'ノゥペイン・ノゥゲイン', type: 'spell', attr: ['ドロー', '魔力'], world: 'マジックワールド', cost: {gauge: 2},
    text: ['■【使用コスト】ゲージ２を払う。', '■カード２枚を引き、手札１枚を捨てる。'],
    play: async p => { draw(p, 2); const x = await pick(p, '捨てる手札を選ぶ', p.hand); if (x) await discardHand(p, x); }});
  def('BT05/0034', {name: 'オゥバースタンド！', type: 'spell', counter: true, attr: ['芸術', 'チャージ'], world: 'マジックワールド',
    text: ['■君のカードが相手にダメージを与えた時に使える。', '■【対抗】君はその与えたダメージと同じ数値分、君のデッキの上からゲージに置く。'],
    can: p => !!timing && timing.kind === 'damage' && timing.phase === 'after' && timing.p === foe(p) && !!timing.n,
    play: async p => { if (timing?.n) chargeTop(p, timing.n); }});
  def('BT05/0035', {name: 'チェケラウ！', type: 'spell', counter: true, attr: ['召喚'], world: 'マジックワールド', cost: {gauge: 2}, once: true,
    text: ['■【使用コスト】ゲージ２を払う。', '■【対抗】君の場のモンスター全てを手札に戻す。その後、君の手札のモンスター１枚を、【コールコスト】を払って、センターにコールしてよい。「チェケラウ！」は１ターンに１回だけ使える。'],
    // 公式Q481：場のモンスターを戻した後、その同じカードをコールできるので、使用前に手札にいなくてよい
    can: p => monsters(p).length > 0,
    play: async p => {
      for (const m of [...monsters(p)]) toZone(m, p.hand);
      const x = await pick(p, 'センターにコールするモンスターを選ぶ', p.hand.filter(y => y.d.type === 'monster'), true);
      if (x) await call(p, x, 'center');
    }});
  def('BT05/0037', {name: '魔法学校 セフィロト', type: 'spell', set: true, counterAct: true, attr: ['芸術', '魔力'], world: 'マジックワールド', cost: {gauge: 1},
    text: ['■【使用コスト】ゲージ１を払う。', '■『設置』（このカードは場に置いて使う）', '■【対抗】【起動】相手が魔法を使った時、ライフ１を払い、君の手札の《芸術》１枚を捨てる。そうしたら、相手が使ったその魔法を無効化する。この能力は、１ターンに１回だけ使える。'],
    acts: (p, c) => G.resp && G.resp.spell && G.resp.by === foe(p) && p.used[c.uid] !== G.turnNo
      && p.life > 1 && p.hand.some(x => x.d.attr.includes('芸術')) ? [{
      label: '【対抗】魔法を無効化',
      pay: async p => {
        payLife(p, 1);
        const x = await pick(p, '捨てる《芸術》を選ぶ', p.hand.filter(y => y.d.attr.includes('芸術')));
        if (!x) return false;
        await discardHand(p, x);
      },
      run: async (p, c) => {
        p.used[c.uid] = G.turnNo;
        if (G.resp) { G.resp.nullified = true; log(`${p.name}：セフィロトで魔法を無効化`); }
      }}] : []});
  def('BT05/0038', {name: 'ガンロッド デルジェス', type: 'item', pow: 2000, crit: 0, attr: ['武器'], world: 'マジックワールド', cost: {gauge: 1},
    text: ['■【装備コスト】ゲージ１を払う。', '■【起動】このカードを【レスト】する。【レスト】したら、相手にダメージ１。', '■“バーストアウト”このカードで相手を攻撃した時、君の場のモンスター１枚をドロップゾーンに置いてよい。置いたら、そのターン中、このカードの打撃力を、そのモンスターの打撃力分増やす！'],
    acts: (p, c) => !c.rest ? [{
      label: '【起動】レストして相手にダメージ１',
      value: async p => { if (!areaOf(c) || c.rest) return; c.rest = true; await damage(foe(p), 1); }}] : [],
    onAttack: async (p, c, atk, target) => {
      if (!monsters(p).length) return;
      if (!await ask(p, `${c.d.name}：モンスター１枚をドロップに置いて打撃力を上げる？`, [{label: '上げる', value: true}, {label: '上げない', value: false}], false, c)) return;
      const m = await pick(p, 'ドロップに置くモンスターを選ぶ', monsters(p));
      if (m) { const n = val(m, 'crit'); await leave(m, () => toDrop(m)); c.tm.crit = (c.tm.crit || 0) + n; log(`${c.d.name} の打撃力＋${n}`); }
    }});
  def('BT05/0040', {name: '和錠忍者 雪意', type: 'monster', size: 1, pow: 5000, crit: 0, def: 4000, attr: ['忍者'], world: 'カタナワールド',
    text: ['■このカードの攻撃で、相手のモンスターを破壊した時、君のデッキの上から１枚をゲージに置く。'],
    onDestroyHit: async p => chargeTop(p, 1)});
  def('BT05/0042', {name: '秘剣 彗星', type: 'impact', counter: true, onlyFromSoul: true, attr: ['忍法', '秘剣'], world: 'カタナワールド', cost: {gauge: 3},
    text: ['■相手の場の攻撃力5000以上のモンスターが１枚で君を攻撃している攻撃中、このカードがカード名に「秘剣」を含むカードのソウルにあるなら使える。(このカードは手札から使えない)', '■【使用コスト】ゲージ３を払う。', '■【対抗】そのモンスターを破壊し、相手にダメージ３！'],
    can: p => foeAttacking(p) && G.battle.atk.length === 1 && val(G.battle.atk[0], 'pow') >= 5000,
    play: async p => { const a = G.battle?.atk?.[0]; if (a) await destroy(a); await damage(foe(p), 3); }});
  def('BT05/0043', {name: '秘剣 明星', type: 'impact', counter: true, onlyFromSoul: true, attr: ['忍法', '秘剣'], world: 'カタナワールド', cost: {gauge: 3},
    text: ['■相手の場の攻撃力3000以下のモンスターが１枚で君を攻撃している攻撃中、このカードがカード名に「秘剣」を含むカードのソウルにあるなら使える。(このカードは手札から使えない)', '■【使用コスト】ゲージ３を払う。', '■【対抗】そのモンスターを破壊し、相手にダメージ３！'],
    can: p => foeAttacking(p) && G.battle.atk.length === 1 && val(G.battle.atk[0], 'pow') <= 3000,
    play: async p => { const a = G.battle?.atk?.[0]; if (a) await destroy(a); await damage(foe(p), 3); }});
  def('BT05/0045', {name: '慟哭する黒鉄 バラムダール', type: 'monster', size: 3, pow: 7000, crit: 3, def: 5000, attr: ['黒竜'], world: 'ダークネスドラゴンワールド', cost: {gauge: 3}, kw: ['貫通'],
    text: ['■【コールコスト】ゲージ３を払う。', '■このモンスターが攻撃した時、相手にダメージ１！', '『貫通』'],
    onAttack: async p => { await damage(foe(p), 1); }});
  def('BT05/0047', {name: 'デスルーラー マスターマインド', type: 'monster', size: 2, pow: 4000, crit: 2, def: 5000, attr: ['死', '深淵'], world: 'ダークネスドラゴンワールド', cost: {gauge: 1},
    text: ['■【コールコスト】ゲージ１を払う。', '■このカードが登場した時、君の場にこのカード以外のモンスターがいないなら、君のドロップゾーンのサイズ１以下のカード名に「デスルーラー」を含むモンスター１枚を【コールコスト】を払って、コールしてよい。'],
    onEnter: async (p, c) => {
      if (monsters(p).some(x => x !== c)) return;
      const t = await pick(p, 'コールする「デスルーラー」を選ぶ', p.drop.filter(x => x.d.type === 'monster' && x.d.name.includes('デスルーラー') && sizeOf(x) <= 1), true);
      if (!t) return;
      const area = await askCallArea(p, t); if (!area) return;
      await call(p, t, area, false, p.drop);
    }});
  def('BT05/0048', {name: 'デスルーラー アヴァリア', type: 'monster', size: 1, pow: 1000, crit: 2, def: 1000, attr: ['死', '深淵'], world: 'ダークネスドラゴンワールド',
    text: ['■“デスダイブ”このカードが相手のカードに破壊された時、相手にダメージ１。（攻撃でも効果でも破壊されたらダメージ１だ！）'],
    onDestroyedAny: async p => { await damage(foe(p), 1); }});
  def('BT05/0050', {name: 'デスアストレイ', type: 'spell', once: true, attr: ['死', '深淵', 'ドロー'], world: 'ダークネスドラゴンワールド',
    text: ['■君のライフが４以上なら使える。', '■【使用コスト】君のライフを３にする。', '■君の手札全てを捨て、カード４枚を引く。「デスアストレイ」は１ターンに１回だけ使える。'],
    can: p => G.phase === 'main' && p.life >= 4,
    play: async p => {
      if (p.life > 3) payLife(p, p.life - 3);
      for (const x of [...p.hand]) await discardHand(p, x);
      draw(p, 4);
    }});
  def('BT05/0051', {name: 'ナイトメア・リバイブ', type: 'spell', attr: ['死', 'ゲット'], world: 'ダークネスドラゴンワールド', cost: {damage: 2},
    text: ['■【使用コスト】君にダメージ２。', '■君のドロップゾーンのカード名に「デスルーラー」を含むサイズ２以下のモンスター２枚までを選び、手札に加える。'],
    declare: p => pickFromDrop(p, x => x.d.type === 'monster' && x.d.name.includes('デスルーラー') && sizeOf(x) <= 2, '手札に加える「デスルーラー」を選ぶ（２枚まで）', 2),
    play: async (p, c, list) => addFromDrop(p, list)});
  def('BT05/0054', {name: 'ブルータル・ディザスター！', type: 'impact', attr: ['深淵'], world: 'ダークネスドラゴンワールド', cost: {gauge: 1},
    text: ['■相手のライフが４以下で、君の場にサイズ３のモンスターがいるなら使える。', '■【使用コスト】ゲージ１を払い、手札の《深淵》２枚を捨てる。', '■相手にダメージ４！！'],
    can: p => G.phase === 'final' && foe(p).life <= 4 && size3(p) && p.hand.filter(isAbyss).length >= 2,
    play: async p => {
      for (let k = 0; k < 2; k++) {
        const x = await pick(p, '捨てる《深淵》を選ぶ', p.hand.filter(isAbyss));
        if (x) await discardHand(p, x);
      }
      await damage(foe(p), 4);
    }});
  def('BT05/0055', {name: 'アクターナイツ・ジャッジメント', type: 'monster', size: 3, pow: 6000, crit: 3, def: 6000, attr: ['タロット', '破壊', '防御'], world: 'ジェネリック', cost: {gauge: 3},
    text: ['■【コールコスト】ゲージ３を払う。', '■このカードが登場した時、君のドロップゾーンに《タロット》５枚以上があるなら、カード２枚を引き、《破壊》５枚以上があるなら場のカード２枚までを破壊し、《防御》５枚以上があるなら、君のライフを＋３する！（条件を満たしたら全部発動できるぞ！）'],
    onEnter: async p => {
      const has = a => p.drop.filter(x => x.d.attr.includes(a)).length >= 5;
      if (has('タロット')) draw(p, 2);
      if (has('破壊')) {
        const d = p.drop.filter(x => x.d.attr.includes('破壊')).length >= 5;
        if (d) for (let k = 0; k < 2; k++) {
          const t = await pick(p, '破壊する場のカードを選ぶ', allField(), true);
          if (!t) break; await destroy(t);
        }
      }
      if (has('防御')) heal(p, 3);
    }});

  // ----- BT05 その2 -----
  const aloneAura = (p, c) => monsters(p).filter(x => x !== c && x.d.type === 'monster').length === 0 ? {pow: 2000, def: 2000} : null;
  def('BT05/0057', {name: 'グレイトラビリス・ドラゴン', type: 'monster', size: 2, pow: 5000, crit: 2, def: 5000, attr: ['武装騎竜', '青竜'], world: 'ドラゴンワールド',
    text: ['■君の場にこのカード以外のモンスターがいないなら、このカードを攻撃力＋2000、防御力＋2000！'], aura: aloneAura});
  def('BT05/0059', {name: 'ツインブルドナス・ドラゴン', type: 'monster', size: 1, pow: 4000, crit: 1, def: 3000, attr: ['武装騎竜', '青竜'], world: 'ドラゴンワールド',
    text: ['■このカードの攻撃で、相手のモンスターを破壊した時、君のデッキの上から１枚をゲージに置く。'],
    onDestroyHit: async p => chargeTop(p, 1)});
  def('BT05/0060', {name: 'ワン・トゥ・ワン', type: 'spell', set: true, attr: ['ドラゴン', '強化'], world: 'ドラゴンワールド',
    text: ['■『設置』（このカードは場に置いて使う）', '■君と相手がアイテムを装備しているなら、君と相手の場のアイテムの打撃力＋１！！', '■「ワン・トゥ・ワン」は君の場に１枚だけ『設置』できる。'],
    can: p => !p.sets.some(x => x.id === 'BT05/0060'),
    auraAny: (q, c) => c.d.type === 'item' && G.p[0].field.item && G.p[1].field.item ? {crit: 1} : null});
  def('BT05/0064', {name: '戦士 ハルファス', type: 'monster', size: 1, pow: 3000, crit: 2, def: 1000, attr: ['72柱'], world: 'マジックワールド',
    aura: p => fieldCards(p).some(x => x.d.name === '紳士 マルファス') ? {pow: 2000, def: 2000} : null,
    text: ['■君の場に「紳士 マルファス」がいるなら、このカードの攻撃力＋2000、防御力＋2000！']});
  def('BT05/0065', {name: '紳士 マルファス', type: 'monster', size: 1, pow: 1000, crit: 2, def: 3000, attr: ['72柱'], world: 'マジックワールド',
    aura: p => fieldCards(p).some(x => x.d.name === '戦士 ハルファス') ? {pow: 2000, def: 2000} : null,
    text: ['■君の場に「戦士 ハルファス」がいるなら、このカードの攻撃力＋2000、防御力＋2000！']});
  def('BT05/0066', {name: 'エピックフェイル！（大失敗だぜ）', type: 'spell', counter: true, attr: ['魔力'], world: 'マジックワールド',
    text: ['■相手の場のサイズ２以下のモンスターが１枚で攻撃しているなら使える。', '■【対抗】君の場にカード名に「ドラゴウィザード」を含むカードがあるなら、攻撃しているそのモンスターを、相手のゲージに置く。ないなら、そのモンスターを、相手の手札に戻す。'],
    can: p => foeAttacking(p) && G.battle.atk.length === 1 && sizeOf(G.battle.atk[0]) <= 2,
    play: async p => {
      const a = G.battle?.atk?.[0];
      if (!a || !areaOf(a)) return;
      if (fieldCards(p).some(x => x.d.name.includes('ドラゴウィザード'))) toZone(a, foe(p).gauge);
      else toZone(a, foe(p).hand);
    }});
  def('BT05/0067', {name: '祝融斥逐 白蛟', type: 'monster', size: 1, pow: 5000, crit: 3, def: 5000, attr: ['髑髏武者', '水'], world: 'カタナワールド', cost: {gauge: 2}, dieAtTurnEnd: true,
    text: ['■【コールコスト】ゲージ２を払う。', '■ターン終了時、このカードを破壊する。']});
  def('BT05/0068', {name: '陽炎の術', type: 'spell', attr: ['忍法', '強化', '火'], world: 'カタナワールド',
    text: ['■このカードを君の場のサイズ２以下の《忍者》のモンスター１枚のソウルに入れる。', '■このカードがサイズ２以下の《忍者》のソウルにあるなら、そのモンスターは『移動』と『ソウルガード』を得る。'],
    can: p => monsters(p).some(x => isNinja(x) && sizeOf(x) <= 2),
    declare: p => pick(p, 'ソウルに入れるサイズ２以下の《忍者》を選ぶ', monsters(p).filter(x => isNinja(x) && sizeOf(x) <= 2)),
    play: async (p, c, t) => {
      if (!t || !areaOf(t)) return;
      t.soul.push(c); c.movedToSoul = true; log(`${t.d.name} のソウルに陽炎の術`);
    }, soulAura: (p, host) => isNinja(host) && sizeOf(host) <= 2 ? {kw: ['移動', 'ソウルガード']} : null});
  def('BT05/0069', {name: '水術 水泡隠し', type: 'spell', counter: true, attr: ['忍法', '水'], world: 'カタナワールド', cost: {gauge: 2},
    text: ['■【使用コスト】ゲージ２を払う。', '■【対抗】場のモンスターかアイテムか魔法１枚を、持ち主の手札に戻す。'],
    declare: p => pick(p, '手札に戻すカードを選ぶ', allField()),
    play: async (p, c, t) => { if (t && areaOf(t)) toZone(t, G.p[t.owner].hand); }});
  def('BT05/0070', {name: '天下五剣 数珠丸', type: 'item', pow: 3000, crit: 3, attr: ['日本刀', '武器'], world: 'カタナワールド',
    equipPay: async p => { const x = await pick(p, '捨てる手札を選ぶ', p.hand, true); if (!x) return false; await discardHand(p, x); },
    aura: p => monsters(p).filter(isNinja).length >= 2 ? {pow: 3000} : null,
    text: ['■【装備コスト】手札１枚を捨てる。', '■君の場に《忍者》２枚以上があるなら、このカードの攻撃力＋3000！']});
  def('BT05/0071', {name: '秘剣 綺羅星', type: 'impact', counter: true, onlyFromSoul: true, attr: ['忍法', '秘剣'], world: 'カタナワールド', cost: {gauge: 3},
    text: ['■君が連携攻撃されている攻撃中、このカードがカード名に「秘剣」を含むカードのソウルにあるなら使える。(このカードは手札から使えない)', '■【使用コスト】ゲージ３を払う。', '■【対抗】その攻撃を無効化し、相手にダメージ５！'],
    can: p => foeAttacking(p) && G.battle.atk.filter(areaOf).length >= 2,
    play: async p => { if (G.battle) G.battle.nullified = true; await damage(foe(p), 5); }});
  def('BT05/0072', {name: '煉獄騎士団 マッドハルバード・ドラゴン', type: 'monster', size: 2, pow: 6000, crit: 2, def: 6000, attr: ['武装騎竜', '白竜'], world: 'ダークネスドラゴンワールド', cost: {gauge: 1},
    aura: (p, c) => fieldCards(p).some(x => x !== c && RK(x)) ? {kw: ['移動']} : null,
    text: ['■【コールコスト】ゲージ１を払う。', '■君の場にこのカード以外のカード名に「煉獄騎士団」を含むカードがあるなら、このカードは『移動』を得る。']});
  const pierceOff = async (p, c, atk) => { for (const x of atk) x.tm.noPierce = G.turnNo; log(`${c.d.name}：攻撃してきたカードの貫通を無効化`); };
  def('BT05/0073', {name: '黒騎士 ゴルドレッド', type: 'monster', size: 2, pow: 5000, crit: 3, def: 1000, attr: ['黒騎士', '深淵'], world: 'ダークネスドラゴンワールド',
    onDefend: pierceOff, text: ['■このカードが攻撃された時、攻撃してきたカードの『貫通』を、そのターン中、無効化する。']});
  def('BT05/0074', {name: '煉獄騎士団 クルーエル・コマンド', type: 'monster', size: 2, pow: 5000, crit: 2, def: 5000, attr: ['武装騎竜', '白竜'], world: 'ダークネスドラゴンワールド', cost: {gauge: 2},
    text: ['■【コールコスト】ゲージ２を払う。', '■【起動】君の場のこのカード以外のカード名に「煉獄騎士団」を含むモンスター１枚を破壊する。破壊したら、相手の場のモンスター１枚を破壊する。'],
    acts: (p, c) => monsters(p).some(x => x !== c && RK(x)) ? [{
      label: '【起動】煉獄騎士団を破壊して相手モンスターを破壊',
      declare: async p => {
        const s = await pick(p, '破壊する「煉獄騎士団」を選ぶ', monsters(p).filter(x => x !== c && RK(x)));
        if (!s) return null;
        const t = await pick(p, '破壊する相手モンスターを選ぶ', monsters(foe(p)));
        return {s, t};
      },
      value: async (p, c, sel) => {
        if (!sel) return;
        if (await destroy(sel.s) && sel.t) await destroy(sel.t);
      }}] : []});
  def('BT05/0077', {name: 'デッド・スクリーム', type: 'spell', attr: ['死', '破壊', '回復'], world: 'ダークネスドラゴンワールド',
    text: ['■場のサイズ１以下のモンスター１枚を破壊し、君のライフを＋１する。'],
    can: p => allMonsters().some(x => sizeOf(x) <= 1),
    declare: p => pick(p, '破壊するサイズ１以下のモンスターを選ぶ', allMonsters().filter(x => sizeOf(x) <= 1)),
    play: async (p, c, t) => { if (t) await destroy(t); heal(p, 1); }});
  def('BT05/0078', {name: 'デスゲーム', type: 'spell', attr: ['死', '破壊'], world: 'ダークネスドラゴンワールド', cost: {gauge: 1},
    text: ['■【使用コスト】ゲージ１を払う。', '■相手とジャンケンする。ジャンケンに勝ったファイターは、場のカード１枚を破壊する。'],
    play: async p => {
      const win = await janken(p), w = win ? p : foe(p);
      const t = await pick(w, '破壊する場のカードを選ぶ', allField());
      if (t) await destroy(t);
    }});
  def('BT05/0079', {name: 'デスカウンター', type: 'spell', counter: true, attr: ['死', '強化'], world: 'ダークネスドラゴンワールド',
    text: ['■君の《死》のモンスターが攻撃されている攻撃中に使える。', '■【対抗】君の場のバトルしている《死》のモンスター１枚を選び、このバトル中、防御力＋4000し、さらに『反撃』を与える。'],
    can: p => foeAttacking(p) && battling().some(isDeath),
    declare: p => pick(p, '強化する《死》のモンスターを選ぶ', battling().filter(isDeath)),
    play: async (p, c, t) => {
      if (!t || !areaOf(t)) return;
      t.bm.def = (t.bm.def || 0) + 4000; (t.bm.kw ||= []).push('反撃');
    }});
  def('BT05/0080', {name: 'アクセル・エンド', type: 'spell', attr: ['死', '深淵', 'チャージ'], world: 'ダークネスドラゴンワールド',
    text: ['■君のデッキの上から５枚をドロップゾーンに置き、君のデッキの上から１枚をゲージに置く。'],
    play: async p => { p.drop.push(...p.deck.splice(0, 5)); chargeTop(p, 1); }});
  def('BT05/0081', {name: 'リダプション・ブラッド', type: 'spell', counter: true, attr: ['死', '深淵'], world: 'ダークネスドラゴンワールド', cost: {life: 1},
    text: ['■君の場のレフトかライトのカード名に「デスルーラー」を含むモンスターが破壊された時に使える。', '■【使用コスト】ライフ１を払う。', '■【対抗】相手は手札１枚を選んで捨てる。'],
    can: p => p.destroyedThisTurn === G.turnNo,
    play: async p => {
      const o = foe(p);
      if (!o.hand.length) return;
      const x = await pick(o, '捨てる手札を選ぶ', o.hand);
      if (x) await discardHand(o, x);
    }});
  def('BT05/0083', {name: 'ペイン・フィールド', type: 'spell', set: true, blockHeal: true, attr: ['死'], world: 'ダークネスドラゴンワールド', cost: {gauge: 2, damage: 1},
    text: ['■【使用コスト】ゲージ２を払い、君にダメージ１。', '■『設置』（このカードは場に置いて使う）', '■君の場のカードの攻撃が相手に無効化された時、相手にダメージ１！！', '■「ペイン・フィールド」は君の場に１枚だけ『設置』でき、相手は、バディギフト以外でライフを回復できない！'],
    can: p => !p.sets.some(x => x.id === 'BT05/0083'),
    onAttackNullified: async p => { await damage(foe(p), 1); }});
  def('BT05/0084', {name: 'ブラック・アジェンダ', type: 'spell', set: true, attr: ['死', '召喚'], world: 'ダークネスドラゴンワールド',
    text: ['■『設置』（このカードは場に置いて使う）', '■君のレフトかライトのサイズ１の《死》のモンスターが破壊された時、ゲージ１を払ってよい。払ったら、君のドロップゾーンの、そのモンスターと違うカード名のサイズ１の《死》のモンスター１枚を、【コールコスト】を払って【レスト】でコールする。', '■「ブラック・アジェンダ」は君の場に１枚だけ『設置』できる。'],
    can: p => !p.sets.some(x => x.id === 'BT05/0084'),
    when: {onOwnDestroyed: (p, c, dead) => !!dead && (dead.lastArea === 'left' || dead.lastArea === 'right') && isDeath(dead) && sizeOf(dead) === 1 && p.gauge.length >= 1},
    onOwnDestroyed: async (p, c, dead) => {
      if (!dead || (dead.lastArea !== 'left' && dead.lastArea !== 'right') || !isDeath(dead) || sizeOf(dead) !== 1 || p.gauge.length < 1) return;
      if (!await ask(p, `${c.d.name}：ゲージ１を払ってサイズ１の《死》をコールする？`, [{label: '払う', value: true}, {label: '払わない', value: false}], false, c)) return;
      await pay(p, {gauge: 1});
      const t = await pick(p, 'コールするサイズ１の《死》を選ぶ', p.drop.filter(x => x.d.type === 'monster' && isDeath(x) && sizeOf(x) === 1 && x.d.name !== dead.d.name), true);
      if (!t) return;
      const area = await askCallArea(p, t); if (!area) return;
      await call(p, t, area, false, p.drop);
      if (areaOf(t)) t.rest = true;
    }});
  def('BT05/0086', {name: 'アクターナイツ・デス', type: 'monster', size: 1, pow: 5000, crit: 1, def: 2000, attr: ['タロット', '死', '破壊'], world: 'ジェネリック', cost: {life: 1},
    text: ['■【コールコスト】ライフ１を払う。', '■“タロットの呪い”このカードの攻撃で相手のモンスターを破壊した時、相手にダメージ１！'],
    onDestroyHit: async p => { await damage(foe(p), 1); }});
  def('BT05/0087', {name: 'ケルトクロス・スプレッド', type: 'spell', attr: ['タロット', '強化'], world: 'ジェネリック', cost: {gauge: 1},
    text: ['■【使用コスト】ゲージ１を払う。', '■君のドロップゾーンのサイズ２以下の《ジェネリック》のモンスター１枚を、【コールコスト】を払ってコールする。'],
    can: p => p.drop.some(x => x.d.type === 'monster' && x.d.world === 'ジェネリック' && sizeOf(x) <= 2),
    declare: p => pick(p, 'コールする《ジェネリック》を選ぶ', p.drop.filter(x => x.d.type === 'monster' && x.d.world === 'ジェネリック' && sizeOf(x) <= 2)),
    play: async (p, c, t) => {
      if (!t) return;
      const area = await askCallArea(p, t); if (!area) return;
      await call(p, t, area, false, p.drop);
    }});
  def('BT05/0088', {name: 'ワン・オラクル', type: 'spell', once: true, attr: ['タロット'], world: 'ジェネリック',
    text: ['■君のデッキの上から１枚をドロップゾーンに置く。そのカードがモンスターカードなら、相手にダメージ１。モンスター以外のカードが置かれたなら、君のライフを＋１する。', '■「ワン・オラクル」は１ターンに１回だけ使える。'],
    play: async p => {
      const t = p.deck.shift(); if (!t) return;
      p.drop.push(t); log(`${p.name}：${t.d.name} をデッキの上からドロップに置いた`);
      if (t.d.type === 'monster') await damage(foe(p), 1); else heal(p, 1);
    }});
  def('BT05/0089', {name: 'ブレイド・オブ・アサメイ', type: 'item', pow: 3000, crit: 1, attr: ['魔力', '武器'], world: 'ジェネリック',
    text: ['■このカードを装備した時、君のデッキの１番上のカードを見て、君のデッキの１番上か１番下に置く。'],
    onEquip: async p => {
      const t = p.deck[0]; if (!t) return;
      const top = await ask(p, `${t.d.name} をデッキの上に置く？`, [{label: '上に置く', value: true}, {label: '下に置く', value: false}], false, t);
      if (!top) { p.deck.shift(); p.deck.push(t); log(`${t.d.name} をデッキの下に置いた`); }
    }});

  // ----- BT05 その3 -----
  def('BT05/0093', {name: '蒼穹騎士団 ボンブレイド・ドラゴン', type: 'monster', size: 1, pow: 5000, crit: 1, def: 5000, attr: ['武装騎竜', '青竜'], world: 'ドラゴンワールド', cost: {gauge: 2},
    text: ['■【コールコスト】ゲージ２を払う。', '■“水晶爆撃”このカードが登場した時、相手の場のサイズ１以下のモンスター１枚を破壊し、君のライフを＋１する！'],
    onEnter: async p => {
      const t = await pick(p, '破壊する相手のサイズ１以下のモンスターを選ぶ', monsters(foe(p)).filter(x => sizeOf(x) <= 1), true);
      if (t) await destroy(t);
      heal(p, 1);
    }});
  def('BT05/0095', {name: 'セパレイトウィップ・ドラゴン', type: 'monster', size: 1, pow: 3000, crit: 2, def: 1000, attr: ['武装騎竜', '白竜'], world: 'ドラゴンワールド',
    text: ['■君の場にこのカード以外のモンスターがいないなら、このカードを攻撃力＋2000、防御力＋2000！'], aura: aloneAura});
  def('BT05/0097', {name: 'ドラゴニック・スーベイ', type: 'spell', attr: ['ドラゴン', '破壊'], world: 'ドラゴンワールド',
    text: ['■相手の場の魔法１枚を破壊する。'],
    can: p => setSpells(foe(p)).length > 0,
    declare: p => pick(p, '破壊する相手の魔法を選ぶ', setSpells(foe(p))),
    play: async (p, c, t) => { if (t) await destroy(t); }});
  def('BT05/0098', {name: 'ドラゴンシールド 金竜の盾', type: 'spell', counter: true, attr: ['金竜', '防御'], world: 'ドラゴンワールド', cost: {gauge: 1},
    text: ['■【使用コスト】ゲージ１を払う。', '■【対抗】そのターン中、次に君に与えられるダメージを０に減らす。（たとえば、君がダメージを受ける前に【対抗】として使うと、そのダメージを減らすことができるぞ！）'],
    play: p => { p.damageZero = timing?.token || ++shieldSeq; log(`${p.name}：金竜の盾で次のダメージを０にする`); }});
  def('BT05/0099', {name: '竜装 ドラゴキーパー', type: 'item', pow: 6000, crit: 1, attr: ['ドラゴン', '武器'], world: 'ドラゴンワールド', cost: {gauge: 1}, reduceNonAttack: true,
    text: ['■【装備コスト】ゲージ１を払う。', '■攻撃以外の君が受けるダメージを１減らす。（『貫通』のダメージも減るぞ！）']});
  def('BT05/0101', {name: 'ドラゴウィザード ガン・アルキミヤ', type: 'monster', size: 2, pow: 3000, crit: 3, def: 2000, attr: ['魔術師'], world: 'マジックワールド',
    text: ['■【起動】“錬金銃アトモス”ゲージ４を払う。払ったら、相手の場のカード１枚を破壊する。'],
    acts: (p, c) => p.gauge.length >= 4 ? [{
      label: aimed(fieldCards(foe(p)).length, '【起動】ゲージ４で相手の場のカードを破壊'),
      declare: p => pick(p, '破壊する相手の場のカードを選ぶ', fieldCards(foe(p))),
      pay: p => pay(p, {gauge: 4}),
      value: async (p, c, t) => { if (t) await destroy(t); }}] : []});
  def('BT05/0104', {name: 'ビィフル！(ダチだぜ)', type: 'spell', counter: true, attr: ['魔力', '強化'], world: 'マジックワールド',
    text: ['■【対抗】君の手札から《72柱》１枚を公開する。公開したら、バトルしている君の場の《72柱》１枚を選び、このバトル中、攻撃力と防御力を公開したカードに書かれているそれらの数値分増やし、『反撃』を与える。'],
    can: p => !!G.battle && p.hand.some(x => x.d.attr.includes('72柱')) && battling().some(x => x.d.attr.includes('72柱')),
    declare: async p => {
      const r = await pick(p, '公開する《72柱》を選ぶ', p.hand.filter(x => x.d.attr.includes('72柱')));
      if (!r) return null;
      const t = await pick(p, '強化する《72柱》を選ぶ', battling().filter(x => x.d.attr.includes('72柱')));
      return {r, t};
    },
    play: async (p, c, sel) => {
      if (!sel || !sel.t || !areaOf(sel.t)) return;
      log(`${p.name}：${sel.r.d.name} を公開`);
      sel.t.bm.pow = (sel.t.bm.pow || 0) + (sel.r.d.pow || 0);
      sel.t.bm.def = (sel.t.bm.def || 0) + (sel.r.d.def || 0);
      (sel.t.bm.kw ||= []).push('反撃');
    }});
  def('BT05/0106', {name: '八面玲瓏 白鷺拍子', type: 'monster', size: 1, pow: 3000, crit: 1, def: 3000, attr: ['髑髏武者', '水'], world: 'カタナワールド',
    onDefend: pierceOff, text: ['■このカードが攻撃された時、攻撃してきたカードの『貫通』を、そのターン中、無効化する。']});
  def('BT05/0107', {name: '抜け忍 くノ一雪代', type: 'monster', size: 1, pow: 2000, crit: 2, def: 1000, attr: ['忍者', '水'], world: 'カタナワールド',
    fieldCounter: {
      label: 'このカードをドロップして魔法を無効化',
      can: p => p.gauge.length >= 1 && !!G.resp && !!G.resp.spell && G.resp.by === foe(p) && G.turn !== p.i,
      run: async (p, c) => {
        if (areaOf(c)) { toDrop(c); log(`${c.d.name} をドロップに置いた`); }
        await pay(p, {gauge: 1});
        if (G.resp) { G.resp.nullified = true; log(`${p.name}：くノ一雪代で魔法を無効化`); }
      }},
    text: ['■【対抗】【起動】相手のメインフェイズに、相手が魔法を使った時、このカードをドロップゾーンに置き、ゲージ１を払う。そうしたら、相手が使ったその魔法を無効化する。']});
  def('BT05/0109', {name: 'ミネウチでござる！', type: 'spell', counter: true, attr: ['忍法', '火力'], world: 'カタナワールド',
    text: ['■君が《武器》で相手にダメージを与えた時に使える。', '■【対抗】相手にダメージ２！このダメージで相手のライフが０になるなら、かわりに相手のライフは１になる。'],
    can: p => !!timing && timing.kind === 'damage' && timing.dealtBy === p && !!timing.byWeapon,
    play: async p => {
      const o = foe(p);
      if (o.life <= 2) { o.life = 1; log(`${o.name} のライフは１になった`); }
      else await damage(o, 2);
    }});
  def('BT05/0110', {name: '鬼道 霧襖', type: 'spell', counter: true, attr: ['鬼道', '防御', '水'], world: 'カタナワールド',
    text: ['■【対抗】そのターン中、次に君に与えられるダメージを２減らす。（たとえば、君がダメージを受ける前に【対抗】として使うと、そのダメージを減らすことができるぞ！）'],
    play: p => { p.damageCut = {n: 2, token: timing?.token || ++shieldSeq}; log(`${p.name}：霧襖で次のダメージを２減らす`); }});
  def('BT05/0111', {name: '水術 シノツクアメ', type: 'spell', set: true, attr: ['忍法', '鬼道', '水'], world: 'カタナワールド', cost: {gauge: 1},
    text: ['■【使用コスト】ゲージ１を払う。', '■『設置』（このカードは場に置いて使う）', '■君の場の《水》のモンスター全てを攻撃力＋2000、防御力＋2000する！「水術 シノツクアメ」は君の場に１枚だけ『設置』できる。'],
    can: p => !p.sets.some(x => x.id === 'BT05/0111'),
    auraAll: (p, x) => isWater(x) ? {pow: 2000, def: 2000} : null});
  def('BT05/0114', {name: '魔黒帝 グロベウス', type: 'monster', size: 2, pow: 7000, crit: 0, def: 7000, attr: ['黒竜', '死'], world: 'ダークネスドラゴンワールド',
    callCan: p => p.drop.filter(isBlack).length >= 5,
    text: ['■君のドロップゾーンに《黒竜》５枚以上があるなら、コールできる。', '■“霊撃”このカードの攻撃で相手のモンスターを破壊した時、相手にダメージ２！'],
    onDestroyHit: async p => { await damage(foe(p), 2); }});
  def('BT05/0119', {name: '村正の使い手 カツキヨ', type: 'monster', size: 1, pow: 5000, crit: 1, def: 3000, attr: ['黒騎士', '深淵'], world: 'ダークネスドラゴンワールド',
    aura: (p, c) => fieldCards(p).some(x => x !== c && isAbyss(x)) ? {kw: ['貫通']} : null,
    text: ['■君の場にこのカード以外の《深淵》があるなら、このカードは『貫通』を得る。']});
  def('BT05/0120', {name: '渇望する者 ザンザーラ', type: 'monster', size: 1, pow: 5000, crit: 1, def: 1000, attr: ['黒竜'], world: 'ダークネスドラゴンワールド',
    text: ['■このカードが登場した時、相手の場のカード１枚のソウル１枚をドロップゾーンに置いてよい。'],
    onEnter: async (p, c) => {
      const cands = fieldCards(foe(p)).filter(x => x.soul.length);
      if (!cands.length) return;
      if (!await ask(p, `${c.d.name}：相手のカードのソウルを１枚ドロップに置く？`, [{label: '置く', value: true}, {label: '置かない', value: false}], false, c)) return;
      const t = await pick(p, 'ソウルを落とす相手のカードを選ぶ', cands);
      if (!t) return;
      const x = t.soul.pop(); if (x) G.p[t.owner].drop.push(x);
    }});
  def('BT05/0124', {name: '地獄騎士 ゴルドバ', type: 'monster', size: 1, pow: 3000, crit: 1, def: 6000, attr: ['黒騎士', '死'], world: 'ダークネスドラゴンワールド', cost: {gauge: 1},
    onDefend: pierceOff, text: ['■【コールコスト】ゲージ１を払う。', '■このカードが攻撃された時、攻撃してきたカードの『貫通』を、そのターン中、無効化する。']});
  def('BT05/0127', {name: 'ブラッディ・ダンス', type: 'spell', counter: true, attr: ['深淵', '強化'], world: 'ダークネスドラゴンワールド',
    text: ['■【対抗】バトルしている《深淵》のモンスター１枚を選び、このバトル中、攻撃力＋3000、防御力＋3000し、さらに『反撃』を与える。'],
    can: p => !!G.battle && battling().some(isAbyss),
    declare: p => pick(p, '強化する《深淵》のモンスターを選ぶ', battling().filter(isAbyss)),
    play: async (p, c, t) => {
      if (!t || !areaOf(t)) return;
      t.bm.pow = (t.bm.pow || 0) + 3000; t.bm.def = (t.bm.def || 0) + 3000;
      (t.bm.kw ||= []).push('反撃');
    }});
  def('BT05/0128', {name: 'ブラック・アーマー', type: 'spell', counter: true, attr: ['深淵', '防御'], world: 'ダークネスドラゴンワールド',
    text: ['■【対抗】そのターン中、次に君に与えられるダメージを２減らす。（たとえば、君がダメージを受ける前に【対抗】として使うと、そのダメージを減らすことができるぞ！）'],
    play: p => { p.damageCut = {n: 2, token: timing?.token || ++shieldSeq}; log(`${p.name}：ブラック・アーマーで次のダメージを２減らす`); }});
  def('BT05/0129', {name: 'クライシス・フィールド', type: 'spell', set: true, attr: ['死', '強化'], world: 'ダークネスドラゴンワールド', cost: {gauge: 1},
    text: ['■【使用コスト】ゲージ１を払う。', '■『設置』（このカードは場に置いて使う）', '■君の場の“霊撃”を持つモンスター全てを攻撃力＋2000！'],
    auraAll: (p, x) => x.d['onDestroyHit'] ? {pow: 2000} : null});
  def('BT05/0130', {name: '煉獄唱歌 “故郷は遠くに在りて呪うもの”', type: 'spell', set: true, attr: ['ドラゴン'], world: 'ダークネスドラゴンワールド',
    text: ['■『設置』（このカードは場に置いて使う）', '■君の場にカード名に「煉獄騎士団」を含むカードがあるなら、相手のセンターのモンスターの防御力を－2000する。'],
    auraFoe: (p, c, s) => areaOf(c) === 'center' && fieldCards(G.p[s.owner]).some(RK) ? {def: -2000} : null});
  def('BT05/0133', {name: 'アクターナイツ・テンペランス', type: 'monster', size: 1, pow: 2000, crit: 1, def: 2000, attr: ['タロット'], world: 'ジェネリック',
    text: ['■このカードが登場した時、君の場のこのカード以外の《タロット》のモンスター１枚をゲージに置いてよい。'],
    onEnter: async (p, c) => {
      const cands = monsters(p).filter(x => x !== c && x.d.attr.includes('タロット'));
      if (!cands.length) return;
      const t = await pick(p, 'ゲージに置く《タロット》を選ぶ', cands, true);
      if (t) { toZone(t, p.gauge); log(`${t.d.name} をゲージに置いた`); }
    }});
  def('BT05/0134', {name: 'バーンシップ・ソウル', type: 'spell', attr: ['タロット', '破壊'], world: 'ジェネリック', cost: {gauge: 3},
    text: ['■【使用コスト】ゲージ３を払い、手札１枚を捨てる。', '■場のカード１枚を破壊する！'],
    can: p => p.hand.length > 0 && allField().length > 0,
    declare: async p => {
      const d = await pick(p, '捨てる手札を選ぶ', p.hand);
      if (!d) return null;
      return {d};
    },
    play: async (p, c, sel) => {
      if (!sel) return;
      await discardHand(p, sel.d);
      const t = await pick(p, '破壊する場のカードを選ぶ', allField());
      if (t) await destroy(t);
    }});
  def('BT05/0135', {name: 'カードバーン', type: 'monster', size: 1, pow: 4000, crit: 1, def: 3000, attr: ['ブレイブマシン'], world: 'ヒーローワールド',
    text: ['■【起動】ゲージ４を払い、君の場の「カードライノ」と「カードサーペント」とこのカードをドロップゾーンに置いてよい。そうしたら、君のデッキか手札から「アルティメット・カードバーン」を『搭乗』させる。デッキを見たら、デッキをシャッフルする。', '『搭乗』〔ゲージ２を払う〕'],
    ride:true, rideCost:{gauge:2},
    acts: (p, c) => p.gauge.length >= 4 && fieldCards(p).some(x => x.d.name === 'カードライノ') && fieldCards(p).some(x => x.d.name === 'カードサーペント') ? [{
      label: '【起動】カードライノとカードサーペントと共に搭乗',
      value: async p => {
        const rhino = fieldCards(p).find(x => x.d.name === 'カードライノ');
        const serp = fieldCards(p).find(x => x.d.name === 'カードサーペント');
        await pay(p, {gauge: 4});
        for (const x of [rhino, serp, c]) if (x && areaOf(x)) toDrop(x);
        const t = [...p.hand, ...p.deck].find(x => x.d.name === 'アルティメット・カードバーン');
        if (!t) { log('アルティメット・カードバーンが見つからない'); return; }
        if (p.deck.includes(t)) { remove(p.deck, t); shuffle(p.deck); }
        else remove(p.hand, t);
        await placeTransformed(p,t,{},'搭乗');
      }}] : []});

  // ----- PP01（パーフェクトパック）-----
  def('PP01/0002', {name: 'ドロップアームズ・ドラゴン', type: 'monster', size: 2, pow: 6000, crit: 2, def: 5000, attr: ['武装騎竜', '緑竜'], world: 'ドラゴンワールド', cost: {gauge: 1},
    aura: p => p.drop.filter(x => x.d.attr.includes('武装騎竜')).length >= 5 ? {kw: ['2回攻撃']} : null,
    text: ['■【コールコスト】ゲージ１を払う。', '■君のドロップゾーンに《武装騎竜》５枚以上があるなら、このカードは『２回攻撃』を得る。']});
  def('PP01/0004', {name: '竜騎士 サノスケ', type: 'monster', size: 1, pow: 4000, crit: 2, def: 2000, attr: ['竜騎士', '新撰組'], world: 'ドラゴンワールド', cost: {gauge: 2},
    text: ['■【コールコスト】ゲージ２を払う。', '■このカードが登場した時、君のデッキから《新撰組》のモンスター１枚までを手札に加え、君のデッキをシャッフルする。'],
    onEnter: async p => { await searchDeck(p, c => c.d.type === 'monster' && isShin(c), '手札に加える《新撰組》を選ぶ', true); }});
  def('PP01/0006', {name: 'ディスターブハンド・ドラゴン', type: 'monster', size: 1, pow: 1000, crit: 2, def: 3000, attr: ['武装騎竜', '赤竜'], world: 'ドラゴンワールド', blockFoeDraw: true,
    text: ['■相手はカードの効果でカードを引くことができない。']});
  def('PP01/0008', {name: '竜騎士 スレイマン', type: 'monster', size: 0, pow: 2000, crit: 2, def: 1000, attr: ['竜騎士'], world: 'ドラゴンワールド',
    attackCan: (p, c) => fieldCards(p).some(x => x !== c && isDK(x)), text: ['■君の場にこのカード以外の《竜騎士》がないなら、このカードは攻撃できない。']});
  def('PP01/0009', {name: 'アーマナイト・リーサルドレイク', type: 'monster', size: 3, pow: 8000, crit: 0, def: 8000, attr: ['アーマナイト'], world: 'デンジャーワールド', cost: {gauge: 3, sacrifice: 1},
    text: ['■【コールコスト】ゲージ３を払い、君の場のモンスター１枚をドロップゾーンに置く。', '■このカードが攻撃した時、このバトル中、このカードの打撃力は、君の場のアイテムと相手の場のアイテムの打撃力を合計した数値分増える。'],
    onAttack: async (p, c) => {
      const n = (p.field.item ? val(p.field.item, 'crit') : 0) + (foe(p).field.item ? val(foe(p).field.item, 'crit') : 0);
      c.bm.crit = (c.bm.crit || 0) + n; log(`${c.d.name} の打撃力＋${n}`);
    }});
  def('PP01/0011', {name: '骸装竜 メドロギラス', type: 'monster', size: 1, pow: 3000, crit: 2, def: 3000, attr: ['デュエルドラゴン'], world: 'デンジャーワールド',
    text: ['■【起動】ゲージ１を払う。払ったら、場のこのカードを君の場の他のモンスターのソウルに入れる。'],
    acts: (p, c) => p.gauge.length >= 1 ? [{
      label: aimed(monsters(p).some(x => x !== c), '【起動】ゲージ１で他のモンスターのソウルに入る'),
      declare: p => pick(p, 'ソウルに入れるモンスターを選ぶ', monsters(p).filter(x => x !== c)),
      value: async (p, c, t) => {
        await pay(p, {gauge: 1});
        if (!t || !areaOf(c)) return;
        toZone(c, t.soul);  // このカードの下にあったカードは、場を離れるのでドロップに置く
        log(`${c.d.name} を ${t.d.name} のソウルに入れた`);
      }}] : []});
  def('PP01/0012', {name: 'アーマナイト・イーグル “A”', type: 'monster', size: 1, pow: 3000, crit: 2, def: 2000, attr: ['アーマナイト'], world: 'デンジャーワールド', soulProtectWeapon: true,
    text: ['■【起動】君のライフが５以下なら、場のこのカードを君の《武器》のソウルに入れる。', '■このカードが君の《武器》のソウルにあるなら、君の場の《武器》は手札に戻せず、破壊されない。'],
    acts: (p, c) => p.life <= 5 && p.field.item && p.field.item.d.attr.includes('武器') ? [{
      label: '【起動】このカードを《武器》のソウルに入れる',
      value: async (p, c) => {
        const w = p.field.item; if (!w || !areaOf(c)) return;
        toZone(c, w.soul);
        log(`${c.d.name} を ${w.d.name} のソウルに入れた`);
      }}] : []});
  def('PP01/0013', {name: '魔界騎士団長 サブナック', type: 'monster', size: 3, pow: 5000, crit: 2, def: 5000, attr: ['72柱'], world: 'マジックワールド', cost: {gauge: 3}, noHandReturn: true,
    onEnter: async p => draw(p, 2),
    text: ['■【コールコスト】ゲージ３を払う。', '■このカードが登場した時、カード２枚を引く。', '■このカードは場から手札に戻せない。']});
  def('PP01/0014', {name: '連鎖魔法の使い手 リンク', type: 'monster', size: 2, pow: 4000, crit: 2, def: 4000, attr: ['魔術師'], world: 'マジックワールド',
    text: ['■君が魔法を使った時、そのターン中、このカードの攻撃力＋2000、防御力＋2000！この能力は１ターンに１回だけ発動する。'],
    onSpellUse: async (p, c) => {
      if (p.used[c.uid] === G.turnNo) return;
      p.used[c.uid] = G.turnNo;
      c.tm.pow = (c.tm.pow || 0) + 2000; c.tm.def = (c.tm.def || 0) + 2000;
      log(`${c.d.name} の攻撃力・防御力＋2000`);
    }});
  def('PP01/0016', {name: '魔力研究者 レン・コウガサキ', type: 'monster', size: 1, pow: 2000, crit: 2, def: 2000, attr: ['魔術師'], world: 'マジックワールド',
    text: ['■君が魔法を使った時、そのターン中、このカードの打撃力＋１！この能力は１ターンに１回だけ発動する。'],
    onSpellUse: async (p, c) => {
      if (p.used[c.uid] === G.turnNo) return;
      p.used[c.uid] = G.turnNo;
      c.tm.crit = (c.tm.crit || 0) + 1;
      log(`${c.d.name} の打撃力＋１`);
    }});
  def('PP01/0019', {name: 'エージェント忍者 間宮', type: 'monster', size: 1, pow: 2000, crit: 2, def: 2000, attr: ['忍者'], world: 'カタナワールド',
    text: ['■このカードが登場した時、君の手札かドロップゾーンからカード１枚を選び、裏向きで君の場のカード名に「絶命陣」を含むカードのソウルに置いてよい。'],
    onEnter: async p => {
      const hosts = [...p.sets, ...fieldCards(p)].filter(x => x.d.name.includes('絶命陣'));
      const cands = [...p.hand, ...p.drop];
      if (!hosts.length || !cands.length) return;
      const x = await pick(p, 'ソウルに置くカードを選ぶ', uniqueCards(cands), true);
      if (!x) return;
      const h = await pick(p, 'ソウルに入れる「絶命陣」を選ぶ', hosts);
      if (!h) return;
      remove(p.hand, x); remove(p.drop, x); h.soul.push(x);
      log(`${p.name}：${x.d.name} を ${h.d.name} のソウルに入れた`);
    }});
  def('PP01/0021', {name: '鬼神竜王 エディルディアボロス', type: 'monster', size: 3, pow: 7000, crit: 2, def: 6000, attr: ['ドラゴンロード'], world: 'エンシェントワールド',
    cost: {gauge: 3, soul: {from: 'deckTop', max: 2}}, kw: ['2回攻撃', 'ソウルガード'], lifelink: 5,
    aura: (p, c) => c.soul.length ? null : {pow: 2000, def: 2000, crit: 1},
    text: ['■【コールコスト】ゲージ３を払い、君のデッキの上から２枚をこのカードのソウルに入れる。', '■このカードにソウルがないなら、このカードの攻撃力＋2000、防御力＋2000、打撃力＋１！！', '『２回攻撃』『ソウルガード』『ライフリンク５』']});
  def('PP01/0022', {name: '翠竜王 ジェダフライト', type: 'monster', size: 2, pow: 5000, crit: 2, def: 5000, attr: ['ドラゴンロード'], world: 'エンシェントワールド', lifelink: 1,
    text: ['■【対抗】【起動】君の場にサイズ３のモンスターがいるなら、手札のこのカードを捨て、ゲージ１を払う。そうしたら、そのターン中、君の場のモンスター１枚の攻撃力を＋5000！', '『ライフリンク１』'],
    handCounter: {
      label: '捨ててゲージ１でモンスターの攻撃力＋5000',
      can: p => size3(p) && p.gauge.length >= 1, recheckSize3: true,
      pay: async (p, c) => { remove(p.hand, c); p.drop.push(c); await pay(p, {gauge: 1}); },
      declare: p => pick(p, '攻撃力を＋5000するモンスターを選ぶ', monsters(p)),
      run: async (p, c, t) => { if (t && areaOf(t)) { t.tm.pow = (t.tm.pow || 0) + 5000; log(`${t.d.name} の攻撃力＋5000`); } }}});
  def('PP01/0023', {name: '探竜王 アズルデーア', type: 'monster', size: 2, pow: 4000, crit: 2, def: 6000, attr: ['ドラゴンロード'], world: 'エンシェントワールド', lifelink: 1,
    text: ['■【起動】君の場にサイズ３のモンスターがいるなら、手札のこのカードを捨て、ゲージ１を払う。そうしたら、そのターン中、君の場のモンスター１枚に『貫通』を与える。', '『ライフリンク１』'],
    handAct: {
      label: '【起動】捨ててゲージ１でモンスターに貫通',
      can: p => size3(p) && p.gauge.length >= 1, recheckSize3: true,
      pay: async (p, c) => { remove(p.hand, c); p.drop.push(c); await pay(p, {gauge: 1}); },
      declare: p => pick(p, '貫通を与えるモンスターを選ぶ', monsters(p)),
      run: async (p, c, t) => { if (t && areaOf(t)) { (t.tm.kw ||= []).push('貫通'); log(`${t.d.name} は貫通を得た`); } }}});
  def('PP01/0025', {name: '魔王城の番竜 デウクルーザ', type: 'monster', size: 3, pow: 8000, crit: 3, def: 7000, attr: ['Dエネミー', '魔王'], world: 'ダンジョンワールド',
    cost: {gauge: 2, soul: {from: 'deckTop', max: 1}}, kw: ['ソウルガード'], lifelink: 2,
    text: ['■【コールコスト】ゲージ２を払い、君のデッキの上から１枚をソウルに入れる。', '■このカードが登場した時、君のドロップゾーンの《破壊》か《魔王》１枚までを手札に加える。', '『ソウルガード』『ライフリンク２』'],
    onEnter: {
      declare: p => pickFromDrop(p, x => x.d.attr.includes('破壊') || x.d.attr.includes('魔王'), '手札に加える《破壊》か《魔王》を選ぶ', 1),
      run: async (p, c, list) => addFromDrop(p, list)}});
  def('PP01/0026', {name: 'さすらいのサラリーマンバディファイター アミーゴ★タカタ', type: 'monster', size: 3, pow: 7000, crit: 3, def: 6000, attr: ['冒険者'], world: 'ダンジョンワールド', cost: {gauge: 3}, tacoReduce: true,
    text: ['■【コールコスト】ゲージ３を払う。', '■“ありがトルティーヤ！！”このカードが攻撃した時、カード１枚を引く。', '■“めちゃ痛タコス！”相手のターン中、君が２以上のダメージを受ける時、君が「めちゃ痛タコス！」と言ったら、そのダメージを１減らす。'],
    onAttack: async p => draw(p, 1)});
  def('PP01/0027', {name: '若き法王 アレックス', type: 'monster', size: 1, pow: 3000, crit: 2, def: 1000, attr: ['冒険者'], world: 'ダンジョンワールド',
    text: ['■このカードが他の《冒険者》と連携攻撃した時、相手の場の魔法１枚を破壊する。'],
    onAttack: async (p, c, atk) => {
      if (atk.length < 2 || !atk.some(x => x !== c && isAdv(x))) return;
      const t = await pick(p, '破壊する相手の魔法を選ぶ', setSpells(foe(p)), true);
      if (t) await destroy(t);
    }});
  def('PP01/0028', {name: 'ワンゲージデーモン', type: 'monster', size: 1, pow: 3000, crit: 2, def: 1000, attr: ['Dエネミー'], world: 'ダンジョンワールド',
    text: ['■このカードが相手にダメージを与えた時、君のデッキの上から１枚をゲージに置く。'], onHit: async p => chargeTop(p, 1)});
  def('PP01/0029', {name: '壱の試練 ネメアの金獅子', type: 'monster', size: 2, pow: 4000, crit: 2, def: 3000, attr: ['オリンピア'], world: 'レジェンドワールド', cost: {gauge: 1},
    text: ['■【コールコスト】ゲージ１を払う。', '■このカードが登場した時、君のデッキから《オリンピア》のモンスター１枚までを手札に加え、君のデッキをシャッフルする。'],
    onEnter: async p => { await searchDeck(p, c => c.d.type === 'monster' && c.d.attr.includes('オリンピア'), '手札に加える《オリンピア》を選ぶ', true); }});
  def('PP01/0031', {name: '豹皮の騎士 タリエル', type: 'monster', size: 1, pow: 4000, crit: 1, def: 2000, attr: ['英雄'], world: 'レジェンドワールド',
    text: ['■このカードが他の《英雄》と連携攻撃した時、相手にダメージ１。'],
    onAttack: async (p, c, atk) => { if (atk.length >= 2 && atk.some(x => x !== c && isHero(x))) await damage(foe(p), 1); }});
  def('PP01/0033', {name: '魔剣の墓場 グレイバード', type: 'monster', size: 3, pow: 7000, crit: 2, def: 7000, attr: ['黒竜', '深淵'], world: 'ダークネスドラゴンワールド', cost: {gauge: 2},
    text: ['■【コールコスト】ゲージ２を払う。', '■このカードが登場した時、相手の場のモンスター１枚を破壊する。破壊したら、そのカードのサイズの数値分、相手にダメージ！'],
    onEnter: async p => {
      const t = await pick(p, '破壊する相手のモンスターを選ぶ', monsters(foe(p)), true);
      if (!t) return;
      const n = sizeOf(t);
      if (await destroy(t)) await damage(foe(p), n);
    }});
  def('PP01/0034', {name: '永遠の沈黙 オルビド', type: 'monster', size: 2, pow: 8000, crit: 1, def: 2000, attr: ['黒竜'], world: 'ダークネスドラゴンワールド', cost: {gauge: 1},
    text: ['■【コールコスト】ゲージ１を払う。', '■“霊撃”このカードの攻撃で、相手のモンスターを破壊した時、相手にダメージ２。'],
    onDestroyHit: async p => { await damage(foe(p), 2); }});
  def('PP01/0035', {name: '極牢獄 ツーヴィンガー', type: 'monster', size: 2, pow: 6000, crit: 2, def: 6000, attr: ['黒竜', '深淵'], world: 'ダークネスドラゴンワールド',
    text: ['■このカードが登場した時、君のデッキの上から２枚をドロップゾーンに置く。'],
    onEnter: async p => { p.drop.push(...p.deck.splice(0, 2)); }});
  def('PP01/0037', {name: 'デスルーラー マネファール', type: 'monster', size: 1, pow: 4000, crit: 1, def: 3000, attr: ['死'], world: 'ダークネスドラゴンワールド',
    text: ['■このカードが登場した時、相手のセンターにモンスターがいないなら、相手のレフトかライトのサイズ２以下のモンスター１枚を、相手のセンターに移動させる。'],
    onEnter: async p => {
      const o = foe(p);
      if (o.field.center) return;
      const cands = ['left', 'right'].map(a => o.field[a]).filter(x => x && sizeOf(x) <= 2);
      if (!cands.length) return;
      const t = await pick(p, 'センターに移動させるモンスターを選ぶ', cands);
      if (!t) return;
      const a = areaOf(t); if (!a) return;
      o.field[a] = null; o.field.center = t; log(`${t.d.name} をセンターへ移動`);
    }});
  def('PP01/0038', {name: 'デスルーラー ガルクハイト', type: 'monster', size: 1, pow: 3000, crit: 2, def: 1000, attr: ['死'], world: 'ダークネスドラゴンワールド',
    text: ['■君の場のカードの攻撃が無効化された時、相手のゲージ１枚をドロップゾーンに置く。'],
    onAttackNullified: async p => { const g = foe(p).gauge.pop(); if (g) foe(p).drop.push(g); }});
  def('PP01/0040', {name: '煉獄騎士団 ルナシーワンド・ドラゴン', type: 'monster', size: 1, pow: 2000, crit: 2, def: 2000, attr: ['武装騎竜', '白竜'], world: 'ダークネスドラゴンワールド',
    text: ['■アタックフェイズ中、このカードがモンスターの効果で破壊された時、君のライフを＋１する！'],
    onDestroyed: async p => heal(p, 1)});
  def('PP01/0056', {name: '終焉魔竜 アジ・ダハーカ', type: 'monster', size: 4, pow: 10000, crit: 3, def: 10000, attr: ['ドラゴン', '神'], world: 'ダークネスドラゴンワールド',
    cost: {gauge: 3, sacrifice: 1}, attackAll: true, attackAllFighter: true,
    text: ['■【コールコスト】君の場のカード１枚をドロップゾーンに置き、ゲージ３を払う。', '■“イラージュオブヒストリー”このカードが攻撃する時、かわりに相手のモンスター全てと相手に攻撃する。このカードが相手にダメージを与えた時、相手の場のアイテムを破壊する！', '■このカードが破壊された時、君の手札かデッキから「終焉魔剣 アクワルタ・グワルナフ」１枚を装備する。デッキを見たら、デッキをシャッフルする。'],
    onHit: async p => { const w = foe(p).field.item; if (w) await destroy(w); },
    onDestroyedAny: async p => {
      const t = [...p.hand, ...p.deck].find(x => x.d.name === '終焉魔剣 アクワルタ・グワルナフ');
      if (!t) return;
      if (p.deck.includes(t)) { remove(p.deck, t); shuffle(p.deck); }
      remove(p.hand, t);
      if (p.field.item) toDrop(p.field.item);
      p.field.item = t; log(`${p.name}：${t.d.name} を装備`);
    }});
  def('PP01/0058', {name: 'キャプテン・アンサー', type: 'monster', size: 2, pow: 5000, crit: 2, def: 4000, attr: ['ヒーロー'], world: 'ヒーローワールド', transform: true, transformCost: {gauge: 2},
    text: ['■【起動】“アンサークエスチョン”ゲージ１を払ってよい。払ったら、君はモンスターか魔法を宣言し、君のデッキの１番上のカードをドロップゾーンに置く。そのカードが宣言したカードの種類だった場合、そのターン中、このカードは『２回攻撃』を得る。この能力は１ターンに１回だけ使える。', '『変身』〔ゲージ２を払う〕'],
    acts: (p, c) => p.used[c.uid] !== G.turnNo && p.gauge.length >= 1 ? [{
      label: '【起動】ゲージ１で種類を宣言して２回攻撃',
      declare: p => ask(p, '宣言する種類を選ぶ', [{label: 'モンスター', value: 'monster'}, {label: '魔法', value: 'spell'}]),
      value: async (p, c, kind) => {
        p.used[c.uid] = G.turnNo;
        await pay(p, {gauge: 1});
        const t = p.deck.shift(); if (!t) return;
        p.drop.push(t); log(`${p.name}：${t.d.name} をドロップに置いた`);
        if (t.d.type === kind) { (c.tm.kw ||= []).push('2回攻撃'); log(`${c.d.name} は２回攻撃を得た`); }
      }}] : []});

  // ----- EB01 その2 -----
  def('EB01/0003', {name: '竜騎士 リチャード', type: 'monster', size: 2, pow: 4000, crit: 2, def: 4000, attr: ['竜騎士'], world: 'ドラゴンワールド',
    aura: p => new Set(p.drop.filter(isDK).map(x => x.d.name)).size >= 4 ? {pow: 4000, def: 4000} : null,
    text: ['■“騎士の王”君のドロップゾーンに、《竜騎士》が４種類以上あるなら、このカードの攻撃力＋4000、防御力＋4000する！']});
  def('EB01/0006', {name: '破邪顕正 剛竜火弾！', type: 'impact', attr: ['ドラゴン'], world: 'エンシェントワールド', cost: {gauge: 3},
    text: ['■【使用コスト】ゲージ３を払う。', '■君の場にサイズ３のモンスターがいて、相手の場にモンスターがいないなら使える。', '■相手にダメージ４！！'],
    can: p => G.phase === 'final' && size3(p) && !monsters(foe(p)).length,
    play: async p => { await damage(foe(p), 4); }});
  def('EB01/0009', {name: 'ドラゴバルク・ストームシュラーク', type: 'impact', attr: ['青竜', '破壊'], world: 'ドラゴンワールド', cost: {gauge: 6},
    text: ['■【使用コスト】ゲージ６を払う。', '■君のドロップゾーンに《武装騎竜》が８枚以上あり、君のセンターにモンスターがいないなら使える。', '■相手にダメージ５！'],
    can: p => G.phase === 'final' && !p.field.center && p.drop.filter(x => x.d.attr.includes('武装騎竜')).length >= 8,
    play: async p => { await damage(foe(p), 5); }});
  def('EB01/0010', {name: '無道八虐 撞木鮫', type: 'monster', size: 3, pow: 7000, crit: 3, def: 7000, attr: ['髑髏武者'], world: 'カタナワールド', cost: {gauge: 3},
    text: ['■【コールコスト】ゲージ３を払う。', '■このカードが登場した時、君のドロップゾーンの《鬼道》１枚を手札に加えてよい。加えたら、相手のドロップゾーンのカードを３枚まで選び、相手のデッキの下に好きな順番で置く。'],
    onEnter: async p => {
      const x = await pick(p, '手札に加える《鬼道》を選ぶ', p.drop.filter(y => y.d.attr.includes('鬼道')), true);
      if (!x) return;
      remove(p.drop, x); x.known = true; p.hand.push(x); log(`${p.name}：${x.d.name} を手札に加えた`);
      const picked = [];
      for (let k = 0; k < 3; k++) {
        const y = await pick(p, '相手のデッキの下に置くカードを選ぶ（選んだ順に下へ）', foe(p).drop.filter(z => !picked.includes(z)), true);
        if (!y) break;
        picked.push(y);
      }
      for (const y of picked) { remove(foe(p).drop, y); foe(p).deck.push(y); }
      if (picked.length) log(`${p.name}：相手のドロップ${picked.length}枚をデッキの下に置いた`);
    }});
  def('EB01/0011', {name: '盗賊忍者 五右衛門', type: 'monster', size: 2, pow: 3000, crit: 2, def: 5000, attr: ['忍者'], world: 'カタナワールド',
    text: ['■このカードが相手にダメージを与えた時、ゲージ１を払ってよい。払ったら、相手のゲージ１枚をドロップゾーンに置く。'],
    onHit: async p => {
      if (!p.gauge.length) return;
      if (!await ask(p, 'ゲージ１を払って相手のゲージを１枚落とす？', [{label: '払う', value: true}, {label: '払わない', value: false}])) return;
      await pay(p, {gauge: 1});
      if (!foe(p).gauge.length) return;
      const g = await pick(p, '相手のゲージから落とす1枚を選ぶ', foe(p).gauge);
      if (g) { remove(foe(p).gauge, g); foe(p).drop.push(g); }
    }});
  def('EB01/0015', {name: '炎竜王 マグマノヴァ', type: 'monster', size: 2, pow: 4000, crit: 3, def: 3000, attr: ['ドラゴンロード', '火'], world: 'エンシェントワールド', lifelink: 1,
    text: ['■【起動】“火炎弾” 君の場にサイズ３のモンスターがいるなら、手札のこのカードを捨ててよい。捨てたら、相手にダメージ１。', '『ライフリンク１』'],
    handAct: {
      label: '【起動】捨てて相手にダメージ１',
      can: size3,
      pay: async (p, c) => { remove(p.hand, c); p.drop.push(c); },
      run: async p => { await damage(foe(p), 1); }}});
  def('EB01/0017', {name: '竜炎瀑布', type: 'spell', counter: true, attr: ['ドラゴン', '火力'], world: 'エンシェントワールド', cost: {gauge: 2},
    text: ['■【使用コスト】ゲージ２を払う。', '■【対抗】相手の場の攻撃力か防御力が2000以下のモンスター全てを破壊する。'],
    can: p => monsters(foe(p)).some(x => val(x, 'pow') <= 2000 || val(x, 'def') <= 2000),
    play: async p => {
      for (const x of [...monsters(foe(p))]) if (areaOf(x) && (val(x, 'pow') <= 2000 || val(x, 'def') <= 2000)) await destroy(x);
    }});
  def('EB01/0018', {name: 'ブロウハンマー・ドラゴン', type: 'monster', size: 2, pow: 5000, crit: 2, def: 5000, attr: ['武装騎竜', '金竜'], world: 'ドラゴンワールド', cost: {gauge: 2}, noCenter: true,
    text: ['■【コールコスト】ゲージ２を払う。', '■このモンスターはセンターにコールできない。', '■“フラクチャープレス！”このカードが相手にダメージを与えた時、相手の場のアイテムか魔法１枚を破壊してもよい。'],
    onHit: async p => {
      const cands = [...setSpells(foe(p)), foe(p).field.item].filter(Boolean);
      if (!cands.length) return;
      if (!await ask(p, '相手のアイテムか魔法を破壊する？', [{label: '破壊する', value: true}, {label: '破壊しない', value: false}])) return;
      const t = await pick(p, '破壊するアイテムか魔法を選ぶ', cands, true);
      if (t) await destroy(t);
    }});
  def('EB01/0020', {name: '百面忍者 無楽', type: 'monster', size: 1, pow: 1000, crit: 1, def: 1000, attr: ['忍者'], world: 'カタナワールド', kw: ['反撃'], counterAct: true,
    text: ['■【対抗】【起動】手札１枚を捨ててよい。捨てたら、そのターン中、このカードの攻撃力と防御力と打撃力を、この能力で捨てたカードに書かれているそれらの数値分増やす。この能力は１ターンに１回だけ使える。', '『反撃』'],
    acts: (p, c) => p.used[c.uid] !== G.turnNo && p.hand.length ? [{
      label: '【対抗】【起動】手札を捨てて数値を上げる',
      declare: p => pick(p, '捨てる手札を選ぶ', p.hand),
      value: async (p, c, t) => {
        if (!t) return;
        const known = t.d.world === p.flag || t.d.world === 'ジェネリック';
        const n = known ? {pow: t.d.pow || 0, def: t.d.def || 0, crit: t.d.crit || 0} : {pow: 0, def: 0, crit: 0};
        p.used[c.uid] = G.turnNo;
        await discardHand(p, t);
        if (!areaOf(c)) return;
        c.tm.pow = (c.tm.pow || 0) + n.pow; c.tm.def = (c.tm.def || 0) + n.def; c.tm.crit = (c.tm.crit || 0) + n.crit;
        log(`${c.d.name} の攻撃力＋${n.pow}、防御力＋${n.def}、打撃力＋${n.crit}`);
      }}] : []});
  def('EB01/0025', {name: '竜羅万象', type: 'spell', set: true, attr: ['ドラゴンロード', 'ネイキッドドラゴン'], world: 'エンシェントワールド', cost: {gauge: 1},
    text: ['『設置』（このカードは場に置いて使う）', '■【使用コスト】ゲージ１を払う。', '■君の場に『ライフリンク』を持つモンスターが登場した時、君のライフを＋１する。', '■「竜羅万象」は君の場に１枚だけ『設置』できる。'],
    can: p => !p.sets.some(x => x.id === 'EB01/0025'),
    when: {onOwnEnter: (p, c, m) => !!m.d.lifelink},
    onOwnEnter: async (p, c, m) => { if (m.d.lifelink) heal(p, 1); }});
  def('EB01/0030', {name: '竜騎士 ソクラテス', type: 'monster', size: 1, pow: 2000, crit: 2, def: 2000, attr: ['竜騎士', '天才'], world: 'ドラゴンワールド',
    text: ['■【対抗】【起動】“無知の知”君が攻撃されている攻撃中、手札の《竜騎士》１枚を捨て、ライフ１を払ってよい。そうしたら、その攻撃を無効化する。'],
    fieldCounter: {
      label: '手札の《竜騎士》とライフ１で攻撃を無効化',
      can: p => foeAttacking(p) && p.life > 1 && p.hand.some(isDK),
      run: async p => {
        const x = await pick(p, '捨てる《竜騎士》を選ぶ', p.hand.filter(isDK));
        if (!x) return;
        await discardHand(p, x); payLife(p, 1);
        if (G.battle) { G.battle.nullified = true; log('無知の知：攻撃を無効化'); }
      }}});
  def('EB01/0031', {name: 'ドラゴニック・ダッシュ', type: 'spell', attr: ['ドラゴン'], world: 'ドラゴンワールド',
    text: ['■君の場のモンスター１枚を選び、そのターン中、『貫通』を与える。', '（貫通：このカードの攻撃で相手センターのモンスターを破壊したら、相手にも打撃力分ダメージを与える）'],
    can: p => monsters(p).length > 0,
    declare: p => pick(p, '貫通を与えるモンスターを選ぶ', monsters(p)),
    play: async (p, c, t) => { if (t && areaOf(t)) { (t.tm.kw ||= []).push('貫通'); log(`${t.d.name} は貫通を得た`); } }});
  def('EB01/0032', {name: 'ドラゴスピード', type: 'spell', attr: ['ドラゴン'], world: 'ドラゴンワールド', cost: {gauge: 2},
    text: ['■【使用コスト】ゲージ２を払う。', '■君の場のサイズ２以下の《武装騎竜》１枚は、そのターン中、相手のセンターにモンスターがいても、相手を攻撃できる。'],
    can: p => monsters(p).some(x => sizeOf(x) <= 2 && x.d.attr.includes('武装騎竜')),
    declare: p => pick(p, '相手を攻撃できるようにするモンスターを選ぶ', monsters(p).filter(x => sizeOf(x) <= 2 && x.d.attr.includes('武装騎竜'))),
    play: async (p, c, t) => { if (t && areaOf(t)) { t.tm.sneak = G.turnNo; log(`${t.d.name} は相手を攻撃できる`); } }});
  def('EB01/0047', {name: '竜の豪雷', type: 'spell', counter: true, attr: ['ドラゴン', '火力'], world: 'エンシェントワールド',
    text: ['■【対抗】場の攻撃力か防御力が2000以下のモンスター１枚を破壊する！'],
    can: p => allMonsters().some(x => val(x, 'pow') <= 2000 || val(x, 'def') <= 2000),
    declare: p => pick(p, '破壊するモンスターを選ぶ', allMonsters().filter(x => val(x, 'pow') <= 2000 || val(x, 'def') <= 2000)),
    play: async (p, c, t) => { if (t) await destroy(t); }});
  def('EB01/S003', {name: '竜騎士 リチャード', type: 'monster', size: 2, pow: 4000, crit: 2, def: 4000, attr: ['竜騎士'], world: 'ドラゴンワールド',
    aura: p => new Set(p.drop.filter(isDK).map(x => x.d.name)).size >= 4 ? {pow: 4000, def: 4000} : null,
    text: ['■“騎士の王”君のドロップゾーンに、《竜騎士》が４種類以上あるなら、このカードの攻撃力＋4000、防御力＋4000する！']});
  def('EB01/S005', {name: '破邪顕正 剛竜火弾！', type: 'impact', attr: ['ドラゴン'], world: 'エンシェントワールド', cost: {gauge: 3},
    text: ['■【使用コスト】ゲージ３を払う。', '■君の場にサイズ３のモンスターがいて、相手の場にモンスターがいないなら使える。', '■相手にダメージ４！！'],
    can: p => G.phase === 'final' && size3(p) && !monsters(foe(p)).length,
    play: async p => { await damage(foe(p), 4); }});

  // ----- EB02 その2 -----
  const isDuel = c => !!c && c.d.attr.includes('デュエルドラゴン');
  const isZanma = c => !!c && c.d.attr.includes('斬魔');
  const isSoukyu = c => !!c && c.d.name.includes('蒼穹騎士団');
  const duelKinds = p => new Set(p.drop.filter(isDuel).map(x => x.d.name)).size;
  def('EB02/0002', {name: 'アーマナイト・バハムート', type: 'monster', size: 3, pow: 11000, crit: 3, def: 11000, attr: ['アーマナイト'], world: 'デンジャーワールド', cost: {gauge: 3, sacrifice: 1},
    text: ['■【コールコスト】君の場のモンスター１枚をドロップゾーンに置き、ゲージ３を払う。', '■このカードが登場した時、君のライフを＋４する！！'],
    onEnter: async p => heal(p, 4)});
  def('EB02/0003', {name: '蒼穹騎士団団長 クリムゾンアロー・ドラゴン', type: 'monster', size: 3, pow: 8000, crit: 2, def: 7000, attr: ['武装騎竜', '赤竜'], world: 'ドラゴンワールド', cost: {gauge: 2}, kw: ['貫通'],
    text: ['■【コールコスト】ゲージ２を払う。', '■このカードが登場した時、君のドロップゾーンにカード名に「蒼穹騎士団」を含むカードがあるなら、君のライフを＋２する！', '『貫通』'],
    onEnter: async p => { if (p.drop.some(isSoukyu)) heal(p, 2); }});
  def('EB02/0004', {name: '蒼穹騎士団 ドラムバンカー・ドラゴン', type: 'monster', size: 2, pow: 5000, crit: 2, def: 3000, attr: ['武装騎竜', '赤竜'], world: 'ドラゴンワールド', cost: {gauge: 1, soul: {from: 'hand', max: 1, optional: true, filter: c => c.d.name.includes('蒼穹騎士団')}}, kw: ['ソウルガード'],
    text: ['■【コールコスト】ゲージ１を払い、君の手札のカード名に「蒼穹騎士団」を含むカード１枚をこのカードのソウルに入れてよい。', '■このカードが攻撃した時、君のライフを＋１する！', '『ソウルガード』'],
    onAttack: async p => heal(p, 1)});
  def('EB02/0005', {name: '暴竜 ザガラリス', type: 'monster', size: 3, pow: 9000, crit: 3, def: 8000, attr: ['デュエルドラゴン'], world: 'デンジャーワールド',
    callCan: p => duelKinds(p) >= 4,
    text: ['■君のドロップゾーンに《デュエルドラゴン》４種類以上があるなら、コールできる。', '■“稲妻の嵐”このカードが登場した時、相手の場の防御力2000以下のモンスター全てを破壊する！'],
    onEnter: async p => { for (const x of [...monsters(foe(p))]) if (areaOf(x) && val(x, 'def') <= 2000) await destroy(x); }});
  def('EB02/0006', {name: '闘神竜 デモンゴドル・アーク', type: 'monster', size: 2, pow: 7000, crit: 2, def: 4000, attr: ['デュエルドラゴン'], world: 'デンジャーワールド',
    cost: {gauge: 3}, stackOn: 'デュエルドラゴン', kw: ['ソウルガード', '反撃'], redirectAttack: true,
    text: ['■【コールコスト】ゲージ３を払い、このカードを君の場の《デュエルドラゴン》のモンスター１枚の上に重ねる。', '■相手のカードが攻撃した時、その対象をこのモンスターに変更する。', '■【対抗】【起動】相手が《武器》で攻撃した時、手札１枚を捨てる。捨てたら、その《武器》を破壊する。', '『ソウルガード』『反撃』'],
    fieldCounter: {
      label: '手札を捨てて攻撃してきた《武器》を破壊',
      can: p => foeAttacking(p) && p.hand.length && G.battle.atk.some(x => x.d.attr.includes('武器')),
      run: async p => {
        const x = await pick(p, '捨てる手札を選ぶ', p.hand);
        if (!x) return;
        await discardHand(p, x);
        for (const w of [...new Set(G.battle.atk.filter(x => x.d.attr.includes('武器')))]) if (areaOf(w)) await destroy(w);
      }}});
  def('EB02/0007', {name: 'アーマナイト・アスモダイ', type: 'monster', size: 1, pow: 5000, crit: 2, def: 1000, attr: ['アーマナイト', '72柱'], world: 'デンジャーワールド',
    cost: {gauge: 1, sacrifice: 1},
    text: ['■【コールコスト】君の場の《アーマナイト》のモンスター１枚をドロップゾーンに置き、ゲージ１を払う。', '■このカードが登場した時、相手のレフトとライトのモンスターを破壊する。'],
    onEnter: async p => {
      const o = foe(p);
      for (const a of ['left', 'right']) if (o.field[a]) await destroy(o.field[a]);
    }});
  def('EB02/0008', {name: 'ディルクショーテル・ドラゴン', type: 'monster', size: 2, pow: 6000, crit: 2, def: 5000, attr: ['武装騎竜', '緑竜'], world: 'ドラゴンワールド', cost: {gauge: 1}, notNullified: true,
    text: ['■【コールコスト】ゲージ１を払う。', '■このカードが１枚で攻撃しているなら、このカードの攻撃はカード名に「ドラゴンシールド」を含むカードによって無効化されない。']});
  def('EB02/0009', {name: 'ドラゴニック・バラッジ', type: 'spell', attr: ['ドラゴン', '破壊'], world: 'ドラゴンワールド', cost: {gauge: 2},
    text: ['■【使用コスト】ゲージ２を払う。', '■相手の場のサイズ１以下のモンスター全てを破壊する。'],
    can: p => monsters(foe(p)).some(x => sizeOf(x) <= 1),
    play: async p => { for (const x of [...monsters(foe(p))]) if (areaOf(x) && sizeOf(x) <= 1) await destroy(x); }});
  def('EB02/0010', {name: '超竜剣 ドラゴエターナル', type: 'item', pow: 7000, crit: 2, attr: ['ドラゴン', '武器'], world: 'ドラゴンワールド', cost: {gauge: 2}, kw: ['貫通'],
    // 公式Q284：手札がこのカードだけなら「手札全てを捨てる」を払えないので装備できない
    canEquip: (p, eq) => p.life <= 5 && p.hand.some(x => x !== eq),
    equipPay: async (p, eq) => {
      const cards = p.hand.filter(x => x !== eq);
      if (!cards.length) return false;
      for (const x of cards) await discardHand(p, x);
    },
    onEquip: async p => heal(p, 2),
    text: ['■君のライフが５以下なら装備できる。', '■【装備コスト】ゲージ２を払い、君の手札全てを捨てる。', '■このカードを装備した時、君のライフを＋２する。', '『貫通』']});
  def('EB02/0011', {name: '竜撃奥義 デュアル・ムービングフォース', type: 'impact', attr: ['ドラゴン'], world: 'ドラゴンワールド', cost: {gauge: 2},
    text: ['■君の《武器》が攻撃で相手にダメージを与えたターン中に使える。', '■【使用コスト】ゲージ２を払う。', '■君のライフを＋２し、相手にダメージ２！'],
    can: p => p.weaponHitTurn === G.turnNo,
    play: async p => { heal(p, 2); await damage(foe(p), 2); }});
  def('EB02/0012', {name: '覇王竜 ヴァルファレス・ブラッド', type: 'monster', size: 3, pow: 7000, crit: 3, def: 7000, attr: ['デュエルドラゴン'], world: 'デンジャーワールド',
    cost: {gauge: 2, soul: {from: 'deckTop', max: 1}}, kw: ['ソウルガード', '反撃'], noCenter: true, noLink: true,
    text: ['■【コールコスト】ゲージ２を払い、君のデッキの上から１枚をこのモンスターのソウルに入れる。', '■このカードはセンターにコールできず、連携攻撃されない。', '『ソウルガード』『反撃』']});
  def('EB02/0014', {name: '斬魔烈斬', type: 'spell', counter: true, attr: ['斬魔', '破壊'], world: 'デンジャーワールド', cost: {gauge: 1},
    text: ['■相手のモンスターの攻撃中、君のセンターにモンスターがいないなら使える。', '■【使用コスト】ゲージ１を払う。', '■【対抗】君の場の《武器》の攻撃力以下の攻撃力を持つ相手の場のモンスター１枚を破壊する！'],
    can: p => foeAttacking(p) && !p.field.center,
    declare: p => p.field.item ? pick(p, '破壊するモンスターを選ぶ', monsters(foe(p)).filter(x => val(x, 'pow') <= val(p.field.item, 'pow')), true) : null,
    // 公式Q286・Q287：武器がなくても使える。解決時に武器と攻撃力を確かめ直す
    play: async (p, c, t) => { if (t && p.field.item && val(t, 'pow') <= val(p.field.item, 'pow')) await destroy(t); }});
  def('EB02/0015', {name: '牙竜喝破', type: 'spell', counter: true, attr: ['闘気', '防御'], world: 'デンジャーワールド', cost: {gauge: 2, life: 1},
    text: ['■君の場のカードが１枚で攻撃していて、相手が魔法を使った時に使える。', '■【使用コスト】ゲージ２を払い、ライフ１を払う。', '■【対抗】相手が使ったその魔法を無効化する。'],
    can: p => !!G.resp && !!G.resp.spell && G.resp.by === foe(p) && !!G.battle && G.battle.att === p && G.battle.atk.filter(areaOf).length === 1,
    play: async p => { if (G.resp) G.resp.nullified = true; }});
  def('EB02/0016', {name: '爆斧 リクドウ斬魔', type: 'item', pow: 6000, crit: 3, attr: ['斬魔', '闘気', '武器'], world: 'デンジャーワールド', cost: {gauge: 1}, noCenterCall: true,
    text: ['■【装備コスト】ゲージ１を払う。', '■君はセンターにモンスターをコールできない。']});
  def('EB02/0017', {name: '最終闘技 MEGA斬魔', type: 'impact', attr: ['斬魔', '闘気'], world: 'デンジャーワールド', cost: {gauge: 4},
    text: ['■君のドロップゾーンに《斬魔》４枚以上があり、お互いのセンターにモンスターがいないなら使える。', '■【使用コスト】ゲージ４を払う。', '■相手にダメージ４！'],
    can: p => G.phase === 'final' && p.drop.filter(isZanma).length >= 4 && !p.field.center && !foe(p).field.center,
    play: async p => { await damage(foe(p), 4); }});
  def('EB02/0018', {name: '蒼穹騎士団 スラッシュイーグル・ドラゴン', type: 'monster', size: 2, pow: 6000, crit: 2, def: 3000, attr: ['武装騎竜', '金竜'], world: 'ドラゴンワールド',
    text: ['■このカードが登場した時、君のセンターにモンスターがいないなら、君のライフを＋１する。'],
    onEnter: async (p, c) => { if (monsters(p).every(x => x === c || areaOf(x) !== 'center')) heal(p, 1); }});
  def('EB02/0020', {name: 'ドラゴニック・メディック', type: 'spell', attr: ['ドラゴン', '回復'], world: 'ドラゴンワールド',
    text: ['■君のライフが４以下なら使える。', '■君のライフを＋３する！'],
    can: p => G.phase === 'main' && p.life <= 4, play: async p => heal(p, 3)});
  def('EB02/0022', {name: 'アーマナイト・スフィンクス', type: 'monster', size: 2, pow: 5000, crit: 2, def: 5000, attr: ['アーマナイト'], world: 'デンジャーワールド',
    text: ['■【対抗】【起動】君が攻撃された時、このカードがレフトかライトにいるならゲージ１を払う。払ったら、相手とジャンケンする。君がジャンケンに勝ったら、その攻撃を無効化する！'],
    fieldCounter: {
      label: 'ゲージ１でジャンケンして攻撃を無効化',
      can: (p, c) => foeAttacking(p) && (areaOf(c) === 'left' || areaOf(c) === 'right') && p.gauge.length >= 1,
      run: async (p, c) => {
        if (!areaOf(c) || !['left', 'right'].includes(areaOf(c))) return;
        await pay(p, {gauge: 1});
        if (await janken(p)) { if (G.battle) { G.battle.nullified = true; log('スフィンクス：攻撃を無効化'); } }
      }}});
  def('EB02/0023', {name: 'アーマナイト・ガーゴイル “A”', type: 'monster', size: 1, pow: 2000, crit: 1, def: 4000, attr: ['アーマナイト'], world: 'デンジャーワールド',
    text: ['■【起動】君のライフが５以下なら、場のこのカードを君の《武器》のソウルに入れる。', '■【対抗】【起動】相手のターンの攻撃中、君の《武器》のソウルにあるこのカードをドロップゾーンに置く。置いたら、その攻撃を無効化する。'],
    acts: (p, c) => p.life <= 5 && p.field.item && p.field.item.d.attr.includes('武器') ? [{
      label: '【起動】このカードを《武器》のソウルに入れる',
      value: async (p, c) => {
        const w = p.field.item; if (!w || !areaOf(c)) return;
        toZone(c, w.soul); log(`${c.d.name} を ${w.d.name} のソウルに入れた`);
      }}] : [],
    soulCounter: {
      label: 'ソウルからドロップして攻撃を無効化',
      can: p => foeAttacking(p),
      run: async (p, c) => {
        const w = p.field.item; if (!w || !w.soul.includes(c)) return;
        remove(w.soul, c); p.drop.push(c);
        if (G.battle) { G.battle.nullified = true; log('ガーゴイル “A”：攻撃を無効化'); }
      }}});
  def('EB02/0024', {name: '魔ッ破斬', type: 'spell', counter: true, attr: ['闘気', '破壊'], world: 'デンジャーワールド', cost: {gauge: 1},
    text: ['■相手のターンの攻撃中、君のセンターにモンスターがいないなら使える。', '■【使用コスト】ゲージ１を払う。', '■【対抗】相手の場のサイズ１以下のモンスター１枚を破壊する！'],
    can: p => foeAttacking(p) && !p.field.center && monsters(foe(p)).some(x => sizeOf(x) <= 1),
    declare: p => pick(p, '破壊するサイズ１以下のモンスターを選ぶ', monsters(foe(p)).filter(x => sizeOf(x) <= 1)),
    play: async (p, c, t) => { if (t) await destroy(t); }});
  def('EB02/0025', {name: '斬魔蘇生', type: 'spell', attr: ['斬魔', '回復'], world: 'デンジャーワールド', cost: {gauge: 1},
    text: ['■君のライフが６以下で、君のセンターにモンスターがいないなら使える。', '■【使用コスト】ゲージ１を払う。', '■君のライフを＋４する！'],
    can: p => G.phase === 'main' && p.life <= 6 && !p.field.center,
    play: async p => heal(p, 4)});
  def('EB02/0026', {name: '豪胆逆怒', type: 'spell', counter: true, attr: ['闘気', 'チャージ'], world: 'デンジャーワールド',
    text: ['■君がダメージを受けた時に使える。', '■【対抗】君はその受けたダメージと同じ数値分、君のデッキの上からゲージに置く。'],
    can: p => !!timing && timing.kind === 'damage' && timing.phase === 'after' && timing.p === p && !!timing.n,
    // 公式Q293：同時に2つ以上のダメージを受けたら、合計ではなく好きな1つを選ぶ
    declare: async p => {
      const v = timing && timing.nValues;
      if (!v || v.length <= 1) return null;
      return ask(p, 'ゲージに置くダメージを1つ選ぶ', [...new Set(v)].map(n => ({label: `${n}ダメージ分`, value: n})));
    },
    play: async (p, c, sel) => { const n = sel || timing?.n; if (n) chargeTop(p, n); }});
  def('EB02/0027', {name: '斬魔障壁', type: 'spell', counter: true, attr: ['斬魔', '防御'], world: 'デンジャーワールド',
    text: ['■君の場のカードが破壊される時、君のセンターにモンスターがいないなら使える。', '■【対抗】そのカード１枚を場に残せる。'],
    // 公式Q295〜Q299：攻撃だけでなく、破壊を含むカード・能力への対抗でも使える
    can: p => !p.field.center && ((!!G.battle && G.battle.target !== 'fighter') || (!!timing && (timing.kind === 'destroy' || timing.destroy) && timing.phase === 'before' && timing.p === p)) && fieldCards(p).length > 0,
    declare: p => pick(p, '場に残すカードを選ぶ', fieldCards(p)),
    play: async (p, c, t) => { if (t && areaOf(t)) { t.tm.stay = {heal: 0}; log(`${t.d.name} は場に残る`); } }});
  def('EB02/0031', {name: '蒼穹騎士団 スレインジ・ドラゴン', type: 'monster', size: 1, pow: 4000, crit: 1, def: 2000, attr: ['武装騎竜', '青竜'], world: 'ドラゴンワールド',
    text: ['■このカードが登場した時、君のセンターにモンスターがいないなら、君のライフを＋１する。'],
    onEnter: async (p, c) => { if (monsters(p).every(x => x === c || areaOf(x) !== 'center')) heal(p, 1); }});
  def('EB02/0034', {name: '蒼穹騎士団 シーカーペンギン・ドラゴン', type: 'monster', size: 1, pow: 3000, crit: 2, def: 2000, attr: ['武装騎竜', '白竜'], world: 'ドラゴンワールド', noMoveFoe: true,
    text: ['■相手の場のモンスター全ては、『移動』できない。']});
  def('EB02/0036', {name: '竜剣 ドラゴウイング', type: 'item', pow: 4000, crit: 2, attr: ['ドラゴン', '武器'], world: 'ドラゴンワールド', cost: {gauge: 1},
    aura: p => p.healedThisTurn === G.turnNo ? {crit: 1} : null,
    text: ['■【装備コスト】ゲージ１を払う。', '■君のライフが回復した時、そのターン中、このカードを打撃力＋１する。この能力は１ターンに１回だけ発動する。']});
  def('EB02/0037', {name: 'アーマナイト・グリフィン “A”', type: 'monster', size: 2, pow: 4000, crit: 3, def: 4000, attr: ['アーマナイト'], world: 'デンジャーワールド', soulAura: (p, host) => host.d.type === 'item' ? {kw: ['貫通']} : null,
    text: ['■【起動】君のライフが５以下なら、場のこのカードを君の《武器》のソウルに入れる。', '■このカードが君の《武器》のソウルにあるなら、その《武器》は『貫通』を得る。'],
    acts: (p, c) => p.life <= 5 && p.field.item && p.field.item.d.attr.includes('武器') ? [{
      label: '【起動】このカードを《武器》のソウルに入れる',
      value: async (p, c) => {
        const w = p.field.item; if (!w || !areaOf(c)) return;
        toZone(c, w.soul); log(`${c.d.name} を ${w.d.name} のソウルに入れた`);
      }}] : []});
  def('EB02/0038', {name: '暴竜 ザルド', type: 'monster', size: 1, pow: 6000, crit: 3, def: 4000, attr: ['デュエルドラゴン'], world: 'デンジャーワールド',
    callCan: p => duelKinds(p) >= 4, text: ['■君のドロップゾーンに《デュエルドラゴン》４種類以上があるなら、コールできる。']});
  def('EB02/0039', {name: 'アーマナイト・リザードマン', type: 'monster', size: 1, pow: 3000, crit: 2, def: 3000, attr: ['アーマナイト'], world: 'デンジャーワールド',
    text: ['■【起動】 ゲージ１を払う。払ったら、そのターン中、このカードを攻撃力＋3000する！'],
    acts: (p, c) => p.gauge.length >= 1 ? [{
      label: '【起動】ゲージ１で攻撃力＋3000',
      pay: p => pay(p, {gauge: 1}),
      value: async (p, c) => { c.tm.pow = (c.tm.pow || 0) + 3000; log(`${c.d.name} の攻撃力＋3000`); }}] : []});
  def('EB02/0041', {name: 'アーマナイト・カーリー', type: 'monster', size: 1, pow: 2000, crit: 2, def: 2000, attr: ['アーマナイト'], world: 'デンジャーワールド',
    text: ['■“修羅降臨の儀”このモンスターが登場したとき、手札のカード名に「“A”」を含むカード１枚を君のアイテムのソウルに入れてよい。'],
    onEnter: async p => {
      const cands = p.hand.filter(x => x.d.name.includes('“A”'));
      if (!cands.length || !p.field.item) return;
      const x = await pick(p, 'アイテムのソウルに入れる「“A”」を選ぶ', cands, true);
      if (!x) return;
      remove(p.hand, x); p.field.item.soul.push(x);
      log(`${x.d.name} を ${p.field.item.d.name} のソウルに入れた`);
    }});
  def('EB02/0042', {name: 'アーマナイト・ゴブリン', type: 'monster', size: 0, pow: 1000, crit: 1, def: 1000, attr: ['アーマナイト'], world: 'デンジャーワールド', soulToHand: true,
    text: ['■このカードが登場した時、君のドロップゾーンのサイズ１の《アーマナイト》のモンスター１枚をこのカードのソウルに入れる。', '■このカードが破壊される場合、このカードのソウル全てを手札に加える。'],
    onEnter: async (p, c) => {
      const t = await pick(p, 'ソウルに入れるサイズ１の《アーマナイト》を選ぶ', p.drop.filter(x => x.d.type === 'monster' && isArmor(x) && sizeOf(x) === 1), true);
      if (t) { remove(p.drop, t); c.soul.push(t); log(`${c.d.name} のソウルに ${t.d.name} を入れた`); }
    }});
  def('EB02/0043', {name: '闘魂注入', type: 'spell', counter: true, attr: ['闘気', '強化'], world: 'デンジャーワールド',
    text: ['■【対抗】バトルしているモンスター１枚を選び、このバトル中、攻撃力＋4000、防御力＋4000する！'],
    can: () => !!G.battle && battling().length > 0,
    declare: p => pick(p, '強化するモンスターを選ぶ', battling()),
    play: async (p, c, t) => {
      if (!t || !areaOf(t)) return;
      t.bm.pow = (t.bm.pow || 0) + 4000; t.bm.def = (t.bm.def || 0) + 4000;
    }});
  def('EB02/0044', {name: '斬魔次元斬', type: 'spell', attr: ['斬魔', '破壊', 'チャージ'], world: 'デンジャーワールド',
    text: ['■君のセンターにモンスターがいないなら使える。', '■相手のゲージ１枚をドロップゾーンに置き、君のデッキの上から１枚をゲージに置く。'],
    can: p => G.phase === 'main' && !p.field.center && foe(p).gauge.length > 0,
    play: async p => { const g = foe(p).gauge.pop(); if (g) foe(p).drop.push(g); chargeTop(p, 1); }});
  def('EB02/0045', {name: '鳳凰壁', type: 'spell', counter: true, attr: ['闘気', '防御'], world: 'デンジャーワールド',
    text: ['■君がダメージを受ける時に使える。', '■【対抗】そのダメージを２減らす。'],
    can: p => (!!timing && timing.kind === 'damage' && timing.phase === 'before' && timing.p === p) || G.damageIncomingFor === p.i,
    play: p => { p.damageCut = {n: 2, token: timing?.token || ++shieldSeq}; log(`${p.name}：鳳凰壁でダメージを２減らす`); }});
  def('EB02/0046', {name: '決戦闘技 MAJI斬魔', type: 'spell', set: true, noCenterSmall: true, attr: ['斬魔', '闘気'], world: 'デンジャーワールド',
    text: ['『設置』', '■君と相手はセンターにサイズ２以下のモンスターをコールできない。']});
  def('EB02/S001', {name: '蒼穹騎士団団長 クリムゾンアロー・ドラゴン', type: 'monster', size: 3, pow: 8000, crit: 2, def: 7000, attr: ['武装騎竜', '赤竜'], world: 'ドラゴンワールド', cost: {gauge: 2}, kw: ['貫通'],
    text: ['■【コールコスト】ゲージ２を払う。', '■このカードが登場した時、君のドロップゾーンにカード名に「蒼穹騎士団」を含むカードがあるなら、君のライフを＋２する！', '『貫通』'],
    onEnter: async p => { if (p.drop.some(isSoukyu)) heal(p, 2); }});
  def('EB02/S003', {name: '蒼穹騎士団 ドラムバンカー・ドラゴン', type: 'monster', size: 2, pow: 5000, crit: 2, def: 3000, attr: ['武装騎竜', '赤竜'], world: 'ドラゴンワールド', cost: {gauge: 1, soul: {from: 'hand', max: 1, optional: true, filter: c => c.d.name.includes('蒼穹騎士団')}}, kw: ['ソウルガード'],
    text: ['■【コールコスト】ゲージ１を払い、君の手札のカード名に「蒼穹騎士団」を含むカード１枚をこのカードのソウルに入れてよい。', '■このカードが攻撃した時、君のライフを＋１する！', '『ソウルガード』'],
    onAttack: async p => heal(p, 1)});
  def('EB02/S004', {name: '闘神竜 デモンゴドル・アーク', type: 'monster', size: 2, pow: 7000, crit: 2, def: 4000, attr: ['デュエルドラゴン'], world: 'デンジャーワールド',
    cost: {gauge: 3}, stackOn: 'デュエルドラゴン', kw: ['ソウルガード', '反撃'], redirectAttack: true,
    text: ['■【コールコスト】ゲージ３を払い、このカードを君の場の《デュエルドラゴン》のモンスター１枚の上に重ねる。', '■相手のカードが攻撃した時、その対象をこのモンスターに変更する。', '■【対抗】【起動】相手が《武器》で攻撃した時、手札１枚を捨てる。捨てたら、その《武器》を破壊する。', '『ソウルガード』『反撃』'],
    fieldCounter: {
      label: '手札を捨てて攻撃してきた《武器》を破壊',
      can: p => foeAttacking(p) && p.hand.length && G.battle.atk.some(x => x.d.attr.includes('武器')),
      run: async p => {
        const x = await pick(p, '捨てる手札を選ぶ', p.hand);
        if (!x) return;
        await discardHand(p, x);
        for (const w of [...new Set(G.battle.atk.filter(x => x.d.attr.includes('武器')))]) if (areaOf(w)) await destroy(w);
      }}});
  def('EB02/S005', {name: 'アーマナイト・アスモダイ', type: 'monster', size: 1, pow: 5000, crit: 2, def: 1000, attr: ['アーマナイト', '72柱'], world: 'デンジャーワールド',
    cost: {gauge: 1, sacrifice: 1},
    text: ['■【コールコスト】君の場の《アーマナイト》のモンスター１枚をドロップゾーンに置き、ゲージ１を払う。', '■このカードが登場した時、相手のレフトとライトのモンスターを破壊する。'],
    onEnter: async p => {
      const o = foe(p);
      for (const a of ['left', 'right']) if (o.field[a]) await destroy(o.field[a]);
    }});
  def('EB02/S006', {name: '最終闘技 MEGA斬魔', type: 'impact', attr: ['斬魔', '闘気'], world: 'デンジャーワールド', cost: {gauge: 4},
    text: ['■君のドロップゾーンに《斬魔》４枚以上があり、お互いのセンターにモンスターがいないなら使える。', '■【使用コスト】ゲージ４を払う。', '■相手にダメージ４！'],
    can: p => G.phase === 'final' && p.drop.filter(isZanma).length >= 4 && !p.field.center && !foe(p).field.center,
    play: async p => { await damage(foe(p), 4); }});

  // ----- TD（スタートデッキ）の残り -----
  def('TD01/0016', {name: '俺のバディ！（ドラゴンワールド）', type: 'monster', size: 1, pow: 1000, crit: 1, def: 1000, attr: ['バディ'], world: 'ドラゴンワールド', buddyCard: true,
    text: ['■君のデッキにバディが４枚入ってないなら、「俺のバディ！」はデッキに１枚だけ入れることができるぞ！', '■君はこのカードを使ってバディコールできる！']});
  def('TD02/0016', {name: '俺のバディ！（デンジャーワールド）', type: 'monster', size: 1, pow: 1000, crit: 1, def: 1000, attr: ['バディ'], world: 'デンジャーワールド', buddyCard: true,
    text: ['■君のデッキにバディが４枚入ってないなら、「俺のバディ！」はデッキに１枚だけ入れることができるぞ！', '■君はこのカードを使ってバディコールできる！']});
  def('ZD01/0014', {name: 'レックレスアンガァァァ!!', type: 'impact', attr: ['ドラゴン'], world: 'ドラゴンワールド', cost: {gauge: 4},
    text: ['■【使用コスト】ゲージ４を払う。', '■相手のライフが４以下で、君のセンターにモンスターがいないなら使える。', '■君の《武器》１枚を【スタンド】し、そのターン中、打撃力＋２し、その《武器》で攻撃する。この攻撃は無効化されない。'],
    can: p => G.phase === 'final' && !(G.turnNo === 1 && G.attacks >= 1) && foe(p).life <= 4 && !p.field.center && !!p.field.item && p.field.item.d.attr.includes('武器'),
    play: async p => {
      const w = p.field.item; if (!w) return;
      w.rest = false; w.tm.crit = (w.tm.crit || 0) + 2; w.tm.notNullified = true;
      await attack([w], 'fighter');
    }});
  def('TD03/0008', {name: 'スラッシュナイフ・ドラゴン', type: 'monster', size: 1, pow: 3000, crit: 1, def: 2000, attr: ['武装騎竜', '黒竜'], world: 'ドラゴンワールド',
    text: ['■【起動】“潜影走術”ゲージ１を払ってよい。払ったら、そのターン中、このカードは相手のセンターにモンスターがいても、相手を攻撃できる！'],
    acts: (p, c) => p.gauge.length >= 1 ? [{
      label: '【起動】ゲージ１で潜影',
      pay: p => pay(p, {gauge: 1}),
      value: async (p, c) => { c.tm.sneak = G.turnNo; log(`${c.d.name} は相手を攻撃できる`); }}] : []});
  def('TD03/0012', {name: 'ドラゴン・フレイム', type: 'spell', attr: ['ドラゴン', '赤竜'], world: 'ドラゴンワールド',
    text: ['■場の攻撃力5000以下のモンスター１枚を破壊する！'],
    can: p => allMonsters().some(x => val(x, 'pow') <= 5000),
    declare: p => pick(p, '破壊する攻撃力5000以下のモンスターを選ぶ', allMonsters().filter(x => val(x, 'pow') <= 5000)),
    play: async (p, c, t) => { if (t) await destroy(t); }});
  def('TD03/0018', {name: 'ドラゴニック・パニッシャー', type: 'impact', attr: ['ドラゴン'], world: 'ドラゴンワールド', cost: {gauge: 4, life: 2},
    text: ['■【使用コスト】ゲージ４を払い、ライフ２を払う。', '■相手のライフが４以下で、君の場にサイズ２以上の《武装騎竜》がいるなら使える。', '■相手にダメージ４！'],
    can: p => G.phase === 'final' && foe(p).life <= 4 && monsters(p).some(x => sizeOf(x) >= 2 && x.d.attr.includes('武装騎竜')),
    play: async p => { await damage(foe(p), 4); }});
  def('TD04/0001', {name: '銀の戦士 クェンツヴァイ', type: 'monster', size: 2, pow: 4000, crit: 3, def: 2000, attr: ['冒険者', '戦士'], world: 'ダンジョンワールド',
    text: ['■このカードが他の《冒険者》と連携攻撃した時、そのターン中、このカードは『貫通』を得る。'],
    onAttack: async (p, c, atk) => { if (atk.length >= 2 && atk.some(x => x !== c && isAdv(x))) (c.tm.kw ||= []).push('貫通'); }});
  def('TD04/0002', {name: '伝説の闘士 牙王', type: 'monster', size: 2, pow: 4000, crit: 2, def: 5000, attr: ['冒険者'], world: 'ダンジョンワールド',
    cost: {gauge: 2, soul: {from: 'deckTop', max: 1}}, kw: ['ソウルガード'], onDefend: pierceOff,
    text: ['■【コールコスト】ゲージ２を払い、デッキの上から１枚をこのカードのソウルに入れる。', '■このカードが攻撃された時、攻撃してきたカードの『貫通』を、そのターン中、無効化する。', '『ソウルガード』']});
  def('TD04/0004', {name: 'クラフトマン 爆', type: 'monster', size: 2, pow: 4000, crit: 2, def: 3000, attr: ['冒険者'], world: 'ダンジョンワールド',
    text: ['■このカードが他の《冒険者》と連携攻撃した時、君のデッキの上から１枚をゲージに置く。'],
    onAttack: async (p, c, atk) => { if (atk.length >= 2 && atk.some(x => x !== c && isAdv(x))) chargeTop(p, 1); }});
  def('TD04/0007', {name: '駆け出し戦士 オッカー・グレイザー', type: 'monster', size: 1, pow: 4000, crit: 1, def: 3000, attr: ['冒険者', '戦士', 'チームGM'], world: 'ダンジョンワールド',
    text: ['■このカードが他の《冒険者》と連携攻撃した時、そのターン中、このカードは『貫通』を得る。'],
    onAttack: async (p, c, atk) => { if (atk.length >= 2 && atk.some(x => x !== c && isAdv(x))) (c.tm.kw ||= []).push('貫通'); }});
  def('TD04/0008', {name: '賢者 くぐる', type: 'monster', size: 1, pow: 2000, crit: 2, def: 2000, attr: ['冒険者', '僧侶'], world: 'ダンジョンワールド',
    text: ['■君のセンターにモンスターがいなくて、このカードが他の《冒険者》と連携攻撃した時、君のライフを＋１する。'],
    onAttack: async (p, c, atk) => {
      if (!p.field.center && atk.length >= 2 && atk.some(x => x !== c && isAdv(x))) heal(p, 1);
    }});
  def('TD04/0010', {name: 'ローリング・ストーン', type: 'spell', attr: ['罠', '破壊'], world: 'ダンジョンワールド', cost: {gauge: 2},
    text: ['■【使用コスト】ゲージ２を払う。', '■“転がる巨大鉄球！”お互いのセンターのモンスターのソウルすべてをドロップゾーンに置き、お互いのセンターのモンスターを破壊する！（つまり君のモンスターがセンターにいなければ、損は無しだ！）'],
    play: async p => {
      for (const q of G.p) { const c = q.field.center; if (c) q.drop.push(...c.soul.splice(0)); }
      for (const q of G.p) if (q.field.center) await destroy(q.field.center);
    }});
  def('TD04/0011', {name: 'トゥバルの神託', type: 'spell', once: true, attr: ['ドロー'], world: 'ダンジョンワールド',
    text: ['■君のライフが５以下なら使える。', '■君の手札全てを捨て、カード３枚を引く！「トゥバルの神託」は１ターンに１回だけ使える。（捨てる手札が０枚でも使えるぞ！）'],
    can: p => G.phase === 'main' && p.life <= 5,
    play: async p => {
      for (const x of [...p.hand]) await discardHand(p, x);
      draw(p, 3);
    }});
  def('TD04/0013', {name: 'ダンジョン・ピット', type: 'spell', counter: true, attr: ['罠', '破壊'], world: 'ダンジョンワールド',
    text: ['■相手のセンターにサイズ２以下のモンスターが登場した時に使える。', '■【対抗】そのモンスターを【レスト】にする。'],
    can: p => !!G.callResp && G.callResp.by === foe(p) && !!G.callResp.card
      && areaOf(G.callResp.card) === 'center' && sizeOf(G.callResp.card) <= 2,
    play: async p => { const c = G.callResp?.card; if (c && areaOf(c)) c.rest = true; }});
  def('TD05/0001', {name: '豪族忍者 百地丹波', type: 'monster', size: 3, pow: 7000, crit: 2, def: 6000, attr: ['忍者'], world: 'カタナワールド', cost: {gauge: 2}, kw: ['2回攻撃'],
    text: ['■【コールコスト】ゲージ２を払う。', '■このカードが登場した時、君のライフを＋１する。', '『２回攻撃』'],
    onEnter: async p => heal(p, 1)});
  def('TD05/0002', {name: '絶剣忍者 斬鉄', type: 'monster', size: 2, pow: 6000, crit: 2, def: 3000, attr: ['忍者'], world: 'カタナワールド', cost: {gauge: 1}, noLinkPlayer: true,
    text: ['■【コールコスト】ゲージ１を払う。', '■君は相手の場のカードから連携攻撃されない。（君のモンスターは連携攻撃されるから注意だ！）']});
  def('TD05/0004', {name: 'エージェント忍者 林蔵', type: 'monster', size: 2, pow: 3000, crit: 2, def: 6000, attr: ['忍者'], world: 'カタナワールド', cost: {gauge: 1},
    text: ['■【コールコスト】ゲージ１を払う。', '■このカードが登場した時、君のデッキから「秘剣 絶命陣」１枚までを手札に加え、デッキをシャッフルする。'],
    onEnter: async p => { await searchDeck(p, c => c.d.name === '秘剣 絶命陣' || c.d.alsoNamed === '秘剣 絶命陣', '手札に加える「秘剣 絶命陣」を選ぶ', true); }});
  def('TD05/0005', {name: '月影 剣神もうど', type: 'monster', size: 1, pow: 5000, crit: 2, def: 1000, attr: ['忍者'], world: 'カタナワールド', cost: {gauge: 1},
    aura: p => p.drop.some(x => x.d.name.includes('月影')) ? {crit: 1} : null,
    text: ['■【コールコスト】ゲージ１を払う。', '■君のドロップゾーンにカード名に「月影」を含むカードがあるなら、このカードを打撃力＋１する！']});
  def('TD05/0006', {name: '充電忍者 エレキの輝', type: 'monster', size: 1, pow: 3000, crit: 1, def: 2000, attr: ['忍者'], world: 'カタナワールド',
    text: ['■このカードが相手にダメージを与えた時、君のデッキの上から１枚をゲージに置く。'], onHit: async p => chargeTop(p, 1)});
  def('TD06/0001', {name: '煉獄騎士団 サタンフォース・ドラゴン', type: 'monster', size: 3, pow: 8000, crit: 3, def: 5000, attr: ['武装騎竜', '白竜'], world: 'ダークネスドラゴンワールド', cost: {gauge: 2},
    text: ['■【コールコスト】ゲージ２を払う。', '■このカードが登場した時、相手の場のモンスター１枚を破壊する！'],
    onEnter: async p => { const t = await pick(p, '破壊する相手モンスターを選ぶ', monsters(foe(p)), true); if (t) await destroy(t); }});
  def('TD06/0002', {name: '只そこにある死 ダレオン', type: 'monster', size: 2, pow: 9000, crit: 1, def: 3000, attr: ['黒竜', '死'], world: 'ダークネスドラゴンワールド', cost: {gauge: 2},
    text: ['■【コールコスト】ゲージ２を払う。', '■“霊撃”このカードの攻撃で、相手のモンスターを破壊した時、相手にダメージ２。'],
    onDestroyHit: async p => { await damage(foe(p), 2); }});
  def('TD06/0004', {name: 'デスルーラー アブリル', type: 'monster', size: 2, pow: 5000, crit: 2, def: 4000, attr: ['死', '深淵'], world: 'ダークネスドラゴンワールド', cost: {gauge: 1}, sneak: true,
    text: ['■【コールコスト】ゲージ１を払う。', '■“潜影”このカードは相手のセンターにモンスターがいても、相手を攻撃できる！']});
  def('TD06/0007', {name: 'ブラックドラゴン デスグラシア', type: 'monster', size: 1, pow: 4000, crit: 1, def: 2000, attr: ['黒竜'], world: 'ダークネスドラゴンワールド',
    text: ['■“霊撃”このカードの攻撃で、相手のモンスターを破壊した時、相手にダメージ１。'],
    onDestroyHit: async p => { await damage(foe(p), 1); }});
  def('TD06/0010', {name: 'デスルーラー アーレア', type: 'monster', size: 1, pow: 2000, crit: 2, def: 2000, attr: ['死', '深淵'], world: 'ダークネスドラゴンワールド', frontFoeDef: 3000,
    text: ['■このカードの前の相手のモンスターの防御力を－3000する！']});
  def('TD06/0011', {name: 'デスダメージ', type: 'spell', attr: ['死', '破壊'], world: 'ダークネスドラゴンワールド',
    text: ['■相手の場のモンスター１枚を破壊する！'],
    can: p => monsters(foe(p)).length > 0,
    declare: p => pick(p, '破壊する相手モンスターを選ぶ', monsters(foe(p))),
    play: async (p, c, t) => { if (t) await destroy(t); }});
  def('TD06/0012', {name: 'サドン・DEATH！', type: 'spell', counter: true, attr: ['死', '破壊'], world: 'ダークネスドラゴンワールド', cost: {gauge: 1},
    text: ['■【使用コスト】ゲージ１を払う。', '■【対抗】相手の場のサイズ１以下のモンスター１枚を破壊する。'],
    can: p => monsters(foe(p)).some(x => sizeOf(x) <= 1),
    declare: p => pick(p, '破壊するサイズ１以下のモンスターを選ぶ', monsters(foe(p)).filter(x => sizeOf(x) <= 1)),
    play: async (p, c, t) => { if (t) await destroy(t); }});
  def('TD06/0013', {name: 'ヴァンパイア・ファング', type: 'spell', counter: true, attr: ['死', 'チャージ'], world: 'ダークネスドラゴンワールド',
    text: ['■【対抗】君のデッキの上から２枚をゲージに置く。'],
    play: async p => chargeTop(p, 2)});
  def('TD06/0014', {name: 'ブラック・リベンジャー', type: 'spell', attr: ['黒竜', 'ゲット'], world: 'ダークネスドラゴンワールド', cost: {gauge: 1},
    text: ['■君のライフが５以下なら使える。', '■【使用コスト】ゲージ１を払う。', '■君のドロップゾーンのサイズ１とサイズ２のモンスター１枚ずつまでを選び、手札に加える。'],
    can: p => G.phase === 'main' && p.life <= 5,
    // 公式Q401：コストを払った後にドロップから選ぶ（払ったゲージも選べる）
    play: async p => {
      const a = await pick(p, '手札に加えるサイズ１のモンスターを選ぶ', p.drop.filter(x => x.d.type === 'monster' && sizeOf(x) === 1), true);
      const b = await pick(p, '手札に加えるサイズ２のモンスターを選ぶ', p.drop.filter(x => x.d.type === 'monster' && sizeOf(x) === 2 && x !== a), true);
      addFromDrop(p, [a, b].filter(Boolean));
    }});
  def('TD06/0018', {name: '魔葬奥義 デスレクイエム', type: 'impact', attr: ['死'], world: 'ダークネスドラゴンワールド', cost: {gauge: 2},
    text: ['■相手のライフが３以下で、相手の場にモンスターがいないなら使える。', '■【使用コスト】ゲージ２を払う。', '■相手にダメージ３！！'],
    can: p => G.phase === 'final' && foe(p).life <= 3 && !monsters(foe(p)).length,
    play: async p => { await damage(foe(p), 3); }});
  def('TD07/0001', {name: 'チャンピオンレスラー・アスモダイ', type: 'monster', size: 3, pow: 9000, crit: 2, def: 1000, attr: ['72柱'], world: 'マジックワールド', cost: {gauge: 2}, kw: ['2回攻撃'],
    text: ['■【コールコスト】ゲージ２を払う。', '■“気が済むまでバックドロップ”このカードが登場した時、君の手札を好きな枚数捨ててよい。捨てたら、相手の場のカードを捨てた枚数分破壊する。', '『２回攻撃』'],
    onEnter: async p => {
      const discarded = [];
      for (;;) {
        const x = await pick(p, '好きな枚数だけ手札を捨てる（キャンセルで終了）', p.hand.filter(y => !discarded.includes(y)), true);
        if (!x) break;
        discarded.push(x);
      }
      for (const x of discarded) await discardHand(p, x);
      for (let k = 0; k < discarded.length; k++) {
        const t = await pick(p, '破壊する相手の場のカードを選ぶ', fieldCards(foe(p)), true);
        if (!t) break; await destroy(t);
      }
    }});
  def('TD07/0011', {name: 'スピードサモン', type: 'spell', counter: true, attr: ['召喚'], world: 'マジックワールド',
    text: ['■相手のターン中に使える。', '■【対抗】君の手札のモンスター１枚を、【コールコスト】を払ってコールし、そのターン中、そのモンスターを攻撃力＋2000、防御力＋2000！'],
    can: p => G.turn !== p.i && p.hand.some(x => x.d.type === 'monster'),
    declare: p => pick(p, 'コールするモンスターを選ぶ', p.hand.filter(x => x.d.type === 'monster')),
    play: async (p, c, t) => {
      if (!t) return;
      const area = await askCallArea(p, t); if (!area) return;
      await call(p, t, area);
      if (areaOf(t)) { t.tm.pow = (t.tm.pow || 0) + 2000; t.tm.def = (t.tm.def || 0) + 2000; }
    }});
  def('TD07/0015', {name: 'アイム・ウィッキド！', type: 'spell', set: true, attr: ['強化'], world: 'マジックワールド', cost: {gauge: 1},
    text: ['■【使用コスト】ゲージ１を払う。', '■『設置』（このカードは場に置いて使う）', '■君のセンターの《72柱》を、攻撃力＋2000、防御力＋2000する。', '■「アイム・ウィッキド！」は君の場に１枚だけ『設置』できる。'],
    can: p => !p.sets.some(x => x.id === 'TD07/0015'),
    auraAll: (p, x) => areaOf(x) === 'center' && x.d.attr.includes('72柱') ? {pow: 2000, def: 2000} : null});
  def('TD07/0017', {name: 'アスモダイ エターナルローリングバックドロップ！', type: 'impact', attr: ['72柱'], world: 'マジックワールド', cost: {gauge: 3},
    text: ['■【使用コスト】ゲージ３を払う。', '■君のデッキの上から５枚を公開する。その中のカード名に「アスモダイ」を含むカードの枚数＋１の数値分、相手にダメージ！！その後、公開したカードを君のデッキの下に好きな順番で置く。'],
    play: async p => {
      const top = p.deck.splice(0, 5), n = top.filter(x => x.d.name.includes('アスモダイ')).length + 1;
      log(`${p.name}：${top.map(x => x.d.name).join('・')} を公開`);
      await damage(foe(p), n);
      p.deck.push(...top);
    }});

  // ----- CP01（キャラクターパック）の残り -----
  const isArmorD = c => !!c && c.d.attr.includes('武装騎竜');
  def('CP01/0006', {name: '竜撃奥義 ドラゴニック・カイザーノヴァ', type: 'impact', attr: ['赤竜', '火力'], world: 'ドラゴンワールド', cost: {gauge: 4},
    text: ['■【使用コスト】ゲージ４を払う。', '■相手の場のサイズ２以下のモンスター全てを破壊し、相手にダメージ２！'],
    play: async p => {
      for (const x of [...monsters(foe(p))]) if (areaOf(x) && sizeOf(x) <= 2) await destroy(x);
      await damage(foe(p), 2);
    }});
  def('CP01/0007', {name: 'インフェルノアーマー・ドラゴン', type: 'monster', size: 3, pow: 7000, crit: 3, def: 7000, attr: ['武装騎竜', '赤竜'], world: 'ドラゴンワールド', cost: {gauge: 2, soul: {from: 'deckTop', max: 2}},
    text: ['■【コールコスト】ゲージ２を払い、君のデッキの上から２枚をこのカードのソウルに入れる。', '■“アンガーインフェルノ”このカードが登場した時、このカードのソウルに《武装騎竜》があるなら、相手の場のモンスター１枚を破壊する！', '■【起動】“インフェルノシュート”このカードのソウル２枚をドロップゾーンに置いてよい。置いたら、相手の場のモンスター１枚を破壊する。'],
    onEnter: async (p, c) => {
      if (!c.soul.some(isArmorD)) return;
      const t = await pick(p, '破壊する相手モンスターを選ぶ', monsters(foe(p)), true);
      if (t) await destroy(t);
    },
    acts: (p, c) => c.soul.length >= 2 ? [{
      label: aimed(monsters(foe(p)).length, '【起動】ソウル２枚で相手モンスターを破壊'),
      declare: p => pick(p, '破壊する相手モンスターを選ぶ', monsters(foe(p))),
      value: async (p, c, t) => {
        for (let k = 0; k < 2 && c.soul.length; k++) p.drop.push(c.soul.pop());
        if (t) await destroy(t);
      }}] : []});
  def('CP01/0008', {name: '超武装騎竜 オーラソード・ドラゴン', type: 'monster', size: 3, pow: 6000, crit: 3, def: 6000, attr: ['武装騎竜', '金竜'], world: 'ドラゴンワールド',
    cost: {gauge: 3, soul: {from: 'hand', max: 1}}, kw: ['貫通', 'ソウルガード'], counterAct: true,
    callCan: p => p.hand.length > 0,
    text: ['■【コールコスト】ゲージ３を払い、君の手札１枚をこのモンスターのソウルに入れる。', '■【対抗】【起動】“オーラブースト”ライフ１を払ってよい。払ったら、そのターン中、このカードの攻撃力を＋3000！', '『貫通』『ソウルガード』'],
    acts: (p, c) => p.life > 0 ? [{
      label: '【対抗】【起動】ライフ１で攻撃力＋3000',
      pay: async p => { payLife(p, 1); },
      value: async (p, c) => { c.tm.pow = (c.tm.pow || 0) + 3000; log(`${c.d.name} の攻撃力＋3000`); }}] : []});
  def('CP01/0009', {name: '竜騎士 カミツミヤオウ', type: 'monster', size: 3, pow: 6000, crit: 3, def: 4000, attr: ['竜騎士'], world: 'ドラゴンワールド',
    callCan: p => p.life <= 5 && monsters(p).filter(isDK).length >= 2,
    onCall: async p => {
      for (let k = 0; k < 2; k++) {
        const t = await pick(p, 'ゲージに置く《竜騎士》を選ぶ', monsters(p).filter(isDK));
        if (t) toZone(t, p.gauge);
      }
    },
    onDestroyedAny: async p => draw(p, 2),
    text: ['■【コールコスト】君の場の《竜騎士》２枚をゲージに置く。', '■君のライフが５以下ならコールできる。', '■“兼知未然”このカードが破壊された時、カード２枚を引く。']});
  def('CP01/0015', {name: '竜騎士 ハムラビ大王', type: 'monster', size: 2, pow: 6000, crit: 2, def: 6000, attr: ['竜騎士'], world: 'ドラゴンワールド', cost: {gauge: 3},
    onDestroyedAny: async p => { const t = await pick(p, '破壊する相手モンスターを選ぶ', monsters(foe(p)), true); if (t) await destroy(t); },
    text: ['■【コールコスト】ゲージ３を払う。', '■“ハムラビ法典”このカードが破壊された時、相手の場のモンスター１枚を破壊する。']});
  def('CP01/0018', {name: '竜騎士 ルーデル', type: 'monster', size: 2, pow: 5000, crit: 2, def: 5000, attr: ['竜騎士'], world: 'ドラゴンワールド', cost: {gauge: 1},
    text: ['■【コールコスト】ゲージ１を払う。', '■【起動】“カノーネンフォーゲル”手札の《竜騎士》１枚を捨ててよい。捨てたら、このカードを手札に戻し、相手にダメージ２！「カノーネンフォーゲル」は１ターンに１回だけ使える。'],
    acts: (p, c) => p.hand.some(isDK) ? [{
      label: '【起動】《竜騎士》を捨てて手札に戻し2ダメージ',
      declare: p => pick(p, '捨てる《竜騎士》を選ぶ', p.hand.filter(isDK)),
      value: async (p, c, t) => {
        if (!t) return;
        if (p.used.kannon === G.turnNo) return;
        p.used.kannon = G.turnNo;
        await discardHand(p, t);
        if (areaOf(c)) toZone(c, p.hand);
        await damage(foe(p), 2);
      }}] : []});
  def('CP01/0019', {name: '竜騎士 ワイアットアープ', type: 'monster', size: 2, pow: 4000, crit: 3, def: 3000, attr: ['竜騎士'], world: 'ドラゴンワールド',
    text: ['■【起動】“バントライン・スペシャル”このカードを【レスト】してよい。【レスト】したら、場の攻撃力4000以下のモンスター１枚を破壊する！'],
    acts: (p, c) => !c.rest ? [{
      label: aimed(allMonsters().some(x => val(x, 'pow') <= 4000), '【起動】レストして攻撃力4000以下を破壊'),
      declare: p => pick(p, '破壊するモンスターを選ぶ', allMonsters().filter(x => val(x, 'pow') <= 4000)),
      value: async (p, c, t) => { if (c.rest) return; c.rest = true; if (t) await destroy(t); }}] : []});
  def('CP01/0021', {name: 'ドラゴニック・フォーメーション', type: 'spell', counter: true, attr: ['ドラゴン', '移動'], world: 'ドラゴンワールド',
    text: ['■君が攻撃されているなら使える。', '■【対抗】君の場の《武装騎竜》のモンスター１枚をセンターに移動させ、その攻撃の対象をそのモンスターに変更する。'],
    can: p => foeAttacking(p) && monsters(p).some(x => isArmorD(x) && areaOf(x) !== 'center'),
    declare: p => pick(p, 'センターに移動させる《武装騎竜》を選ぶ', monsters(p).filter(x => isArmorD(x) && areaOf(x) !== 'center')),
    play: async (p, c, t) => {
      if (!t || !areaOf(t)) return;
      const a = areaOf(t);
      if (p.field.center && p.field.center !== t) { toDrop(p.field.center); log('センターにいたモンスターをドロップへ'); }
      p.field[a] = null; p.field.center = t;
      if (G.battle) G.battle.target = t;
    }});
  def('CP01/0022', {name: 'ドラゴン・クラッシュ', type: 'spell', attr: ['黒竜', '破壊'], world: 'ドラゴンワールド', cost: {gauge: 2},
    text: ['■【使用コスト】ゲージ２を払う。', '■場のアイテムか魔法、１枚を破壊する。'],
    can: p => [...setSpells(G.p[0]), ...setSpells(G.p[1]), G.p[0].field.item, G.p[1].field.item].filter(Boolean).length > 0,
    declare: p => pick(p, '破壊するアイテムか魔法を選ぶ', [...setSpells(G.p[0]), ...setSpells(G.p[1]), G.p[0].field.item, G.p[1].field.item].filter(Boolean)),
    play: async (p, c, t) => { if (t) await destroy(t); }});
  def('CP01/0026', {name: 'ファイヤーロッド・ドラゴン', type: 'monster', size: 2, pow: 4000, crit: 2, def: 5000, attr: ['武装騎竜', '青竜'], world: 'ドラゴンワールド',
    text: ['■【起動】“炎の杖”ゲージ１を払ってよい。払ったら、そのターン中、君の《武装騎竜》のモンスター１枚を、攻撃力＋3000！'],
    acts: (p, c) => p.gauge.length >= 1 && monsters(p).some(isArmorD) ? [{
      label: '【起動】ゲージ１で《武装騎竜》を＋3000',
      declare: p => pick(p, '攻撃力を＋3000する《武装騎竜》を選ぶ', monsters(p).filter(isArmorD)),
      pay: p => pay(p, {gauge: 1}),
      value: async (p, c, t) => { if (t) { t.tm.pow = (t.tm.pow || 0) + 3000; log(`${t.d.name} の攻撃力＋3000`); } }}] : []});
  def('CP01/0035', {name: 'デスラトル・ドラゴン', type: 'monster', size: 1, pow: 2000, crit: 1, def: 4000, attr: ['武装騎竜', '青竜'], world: 'ドラゴンワールド',
    auraAll: (p, x, self) => x !== self && isArmorD(x) ? {pow: 1000, def: 1000} : null,
    text: ['■このカード以外の君の《武装騎竜》のモンスター全てを攻撃力＋1000、防御力＋1000する！']});
  def('CP01/0036', {name: '超斬撃 ドラゴスラッシャー', type: 'spell', attr: ['竜騎士'], world: 'ドラゴンワールド',
    text: ['■君のドロップゾーンに《竜騎士》のカードがあるなら使える。', '■そのターン中、君の《武器》１枚の攻撃力を＋5000する。', '■そのターン中、君が《武器》で攻撃した時、相手モンスター１枚のソウル１枚をドロップゾーンに置く。'],
    can: p => p.drop.some(isDK) && p.field.item,
    play: async p => {
      if (!p.field.item) return;
      p.field.item.tm.pow = (p.field.item.tm.pow || 0) + 5000;
      p.weaponSoulStrike = G.turnNo;
      log(`${p.field.item.d.name} の攻撃力＋5000`);
    }});
  def('CP01/0037', {name: 'ドラゴニック・サンダー', type: 'spell', counter: true, attr: ['青竜', '破壊'], world: 'ドラゴンワールド', cost: {gauge: 1},
    text: ['■【使用コスト】ゲージ１を払う。', '■【対抗】相手の場のサイズ１以下のモンスター１枚を破壊する。'],
    can: p => monsters(foe(p)).some(x => sizeOf(x) <= 1),
    declare: p => pick(p, '破壊するサイズ１以下のモンスターを選ぶ', monsters(foe(p)).filter(x => sizeOf(x) <= 1)),
    play: async (p, c, t) => { if (t) await destroy(t); }});
  def('CP01/0039', {name: 'アストラル・フォース', type: 'spell', counter: true, attr: ['緑竜'], world: 'ドラゴンワールド', cost: {gauge: 3},
    text: ['■【使用コスト】ゲージ３を払う。', '■【対抗】バトルしている《武装騎竜》を１枚選び、このバトル中、攻撃力＋10000、防御力＋10000し、さらに『反撃』を与える！(反撃：このカードが攻撃された後、このカードが場にいるなら、このカードの攻撃力以下の防御力を持つ攻撃してきたモンスター１枚を破壊する）'],
    can: () => battling().some(isArmorD),
    declare: p => pick(p, '強化する《武装騎竜》を選ぶ', battling().filter(isArmorD)),
    play: async (p, c, t) => {
      if (!t || !areaOf(t)) return;
      t.bm.pow = (t.bm.pow || 0) + 10000; t.bm.def = (t.bm.def || 0) + 10000;
      (t.bm.kw ||= []).push('反撃');
    }});
  def('CP01/0042', {name: '赤竜騎士団 “曠野焼く進撃の歌', type: 'spell', set: true, attr: ['赤竜', '火力'], world: 'ドラゴンワールド', cost: {gauge: 1},
    text: ['『設置』（このカードは場に置いて使う）', '■【使用コスト】ゲージ１を払う。', '■君の《武装騎竜》がレフトかライトに登場した時、ゲージ１を払ってよい。払ったら、相手にダメージ１。この能力は１ターンに１回だけ使える。'],
    when: {onOwnEnter: (p, c, m, area) => isArmorD(m) && ['left', 'right'].includes(area || areaOf(m)) && p.used[c.uid] !== G.turnNo && p.gauge.length >= 1},
    onOwnEnter: async (p, c, m, area) => {
      if (!isArmorD(m) || !['left', 'right'].includes(area || areaOf(m)) || p.used[c.uid] === G.turnNo || p.gauge.length < 1) return;
      if (!await ask(p, `${c.d.name}：ゲージ１を払って相手に１ダメージ？`, [{label: '払う', value: true}, {label: '払わない', value: false}], false, c)) return;
      p.used[c.uid] = G.turnNo;
      await pay(p, {gauge: 1}); await damage(foe(p), 1);
    }});
  def('CP01/0043', {name: '青竜騎士団 “誇り高き魂の歌”', type: 'spell', set: true, attr: ['青竜', '強化'], world: 'ドラゴンワールド', cost: {gauge: 1},
    text: ['『設置』（このカードは場に置いて使う）', '■【使用コスト】ゲージ１を払う。', '■君の場の《武装騎竜》全てを、攻撃力＋2000する。'],
    auraAll: (p, x) => isArmorD(x) ? {pow: 2000} : null});
  def('CP01/S002', {name: '竜騎士 カミツミヤオウ', type: 'monster', size: 3, pow: 6000, crit: 3, def: 4000, attr: ['竜騎士'], world: 'ドラゴンワールド',
    callCan: p => p.life <= 5 && monsters(p).filter(isDK).length >= 2,
    onCall: async p => {
      for (let k = 0; k < 2; k++) {
        const t = await pick(p, 'ゲージに置く《竜騎士》を選ぶ', monsters(p).filter(isDK));
        if (t) toZone(t, p.gauge);
      }
    },
    onDestroyedAny: async p => draw(p, 2),
    text: ['■【コールコスト】君の場の《竜騎士》２枚をゲージに置く。', '■君のライフが５以下ならコールできる。', '■“兼知未然”このカードが破壊された時、カード２枚を引く。']});
  def('CP01/S006', {name: '竜撃奥義 ドラゴニック・カイザーノヴァ', type: 'impact', attr: ['赤竜', '火力'], world: 'ドラゴンワールド', cost: {gauge: 4},
    text: ['■【使用コスト】ゲージ４を払う。', '■相手の場のサイズ２以下のモンスター全てを破壊し、相手にダメージ２！'],
    play: async p => {
      for (const x of [...monsters(foe(p))]) if (areaOf(x) && sizeOf(x) <= 2) await destroy(x);
      await damage(foe(p), 2);
    }});

  // ----- CR（キャラクターパック）の残り -----
  def('CR/0002', {name: 'ドラムバンカー・ドラゴン “１００００”', type: 'monster', size: 2, pow: 10000, crit: 3, def: 6000, attr: ['武装騎竜', '赤竜'], world: 'ドラゴンワールド', cost: {gauge: 1}, onlyArea: 'right',
    text: ['■【コールコスト】ゲージ１を払う。', '■このカードはライトにしかコールできない。']});
  def('CR/0003', {name: 'メテオキック・ドラゴン', type: 'monster', size: 2, pow: 4000, crit: 2, def: 4000, attr: ['武装騎竜', '赤竜'], world: 'ドラゴンワールド',
    text: ['【起動】このカードがセンターにいるなら、ゲージ４を払ってよい。払ったら、そのターン中、このカードを打撃力＋３する！！'],
    acts: (p, c) => areaOf(c) === 'center' && p.gauge.length >= 4 ? [{
      label: '【起動】ゲージ４で打撃力＋3',
      pay: p => pay(p, {gauge: 4}),
      value: async (p, c) => { c.tm.crit = (c.tm.crit || 0) + 3; log(`${c.d.name} の打撃力＋3`); }}] : []});
  def('CR/0004', {name: 'ブルードバグナグ・ドラゴン', type: 'monster', size: 2, pow: 4000, crit: 3, def: 4000, attr: ['武装騎竜', '金竜'], world: 'ドラゴンワールド',
    text: ['【起動】ゲージ１を払ってよい。払ったら、そのターン中、このカードを攻撃力＋3000する！'],
    acts: (p, c) => p.gauge.length >= 1 ? [{
      label: '【起動】ゲージ１で攻撃力＋3000',
      pay: p => pay(p, {gauge: 1}),
      value: async (p, c) => { c.tm.pow = (c.tm.pow || 0) + 3000; log(`${c.d.name} の攻撃力＋3000`); }}] : []});
  def('CR/0017', {name: 'タフだぜ！アスモダイ', type: 'monster', size: 2, pow: 5000, crit: 2, def: 1000, attr: ['72柱'], world: 'マジックワールド',
    cost: {gauge: 3, soul: {from: 'deckTop', max: 1}}, kw: ['ソウルガード'],
    text: ['■【コールコスト】ゲージ３を払い、君のデッキの上から１枚をこのカードのソウルに入れる。', '■このカードが登場した時、君の手札１枚を捨ててよい。捨てたら、相手の場のモンスター１枚を破壊し、相手の場のモンスター１枚を手札に戻す！', '『ソウルガード』'],
    onEnter: async p => {
      if (!p.hand.length) return;
      const d = await pick(p, '捨てる手札を選ぶ', p.hand, true);
      if (!d) return;
      await discardHand(p, d);
      const t = await pick(p, '破壊する相手モンスターを選ぶ', monsters(foe(p)), true);
      if (t) await destroy(t);
      const b = await pick(p, '手札に戻す相手モンスターを選ぶ', monsters(foe(p)), true);
      if (b && areaOf(b)) toZone(b, foe(p).hand);
    }});
  def('CR/0020', {name: '風の癒し手 リスペル', type: 'monster', size: 1, pow: 4000, crit: 1, def: 4000, attr: ['魔術師'], world: 'マジックワールド', cost: {gauge: 1},
    text: ['■【コールコスト】ゲージ１を払う。', '■このカードが登場した時、君のライフを＋１する。'],
    onEnter: async p => heal(p, 1)});
  def('CR/0025', {name: 'アーマナイト・ケルベロス “１００００”', type: 'monster', size: 2, pow: 10000, crit: 3, def: 7000, attr: ['アーマナイト'], world: 'デンジャーワールド', cost: {gauge: 1}, onlyArea: 'left',
    text: ['■【コールコスト】ゲージ１を払う。', '■このカードはレフトにしかコールできない。']});

  // ----- SS01（スペシャルシリーズ）の残り -----
  const isRedDragon = c => !!c && c.d.attr.includes('赤竜');
  const isAsgard = c => !!c && c.d.attr.includes('アースガルド');
  def('SS01/0002', {name: '超武装騎竜 ヴァジュラブラスター・ドラゴン', type: 'monster', size: 3, pow: 9000, crit: 2, def: 7000, attr: ['武装騎竜', '赤竜'], world: 'ドラゴンワールド',
    callCan: p => p.drop.filter(isRedDragon).length >= 4,
    cost: {gauge: 3, soul: {from: 'deckTop', max: 1}}, kw: ['2回攻撃', 'ソウルガード'], onDefend: pierceOff,
    text: ['■君のドロップゾーンに《赤竜》４枚以上があるなら、コールできる。', '■【コールコスト】ゲージ３を払い、君のデッキの上から１枚をこのカードのソウルに入れる。', '■このカードが攻撃された時、攻撃してきたカードの『貫通』を、そのターン中、無効化する。', '『２回攻撃』『ソウルガード』']});
  def('SS01/0009', {name: 'ドラゴンシールド 赤竜の盾', type: 'spell', counter: true, attr: ['赤竜', '火力', '防御'], world: 'ドラゴンワールド', cost: {gauge: 2},
    text: ['■相手のターンの攻撃中、君のセンターにモンスターがいないなら使える。', '■【使用コスト】ゲージ２を払う。', '■【対抗】その攻撃を無効化し、相手にダメージ１！'],
    can: p => foeAttacking(p) && !p.field.center,
    play: async p => { if (G.battle) G.battle.nullified = true; await damage(foe(p), 1); }});
  def('SS01/0010', {name: 'ドラゴニック・アサルト', type: 'spell', counter: true, once: true, attr: ['ドラゴン', '強化'], world: 'ドラゴンワールド', cost: {gauge: 1},
    text: ['■【使用コスト】ゲージ１を払う。', '■【対抗】君の場の《武装騎竜》１枚を選び、そのターン中、打撃力＋１！！「ドラゴニック・アサルト」は１ターンに１回だけ使える。'],
    can: p => monsters(p).some(isArmorD),
    declare: p => pick(p, '打撃力＋1する《武装騎竜》を選ぶ', monsters(p).filter(isArmorD)),
    play: async (p, c, t) => { if (t && areaOf(t)) { t.tm.crit = (t.tm.crit || 0) + 1; log(`${t.d.name} の打撃力＋1`); } }});
  def('SS01/0013', {name: 'Ｄ・Ｒ・システム', type: 'spell', set: true, reviveSet: true, attr: ['ドラゴン'], world: 'ドラゴンワールド',
    can: p => !p.sets.some(x => x.id === 'SS01/0013'),
    onMonsterReturn: (p, s) => { chargeTop(p, 1); log(`${s.d.name}：モンスターが戻ってゲージ＋1`); },
    text: ['■『設置』（このカードは場に置いて使う）', '■君の場のモンスターが手札かデッキに戻った時、君のデッキの上から１枚をゲージに置く。この能力は１ターンに１回だけ発動する。', '■君のライフが０になるなら、このカードをドロップゾーンに置き、君のデッキの上から１枚をドロップゾーンに置く。そのカードが魔法なら、君のライフは２になる！', '■「Ｄ・Ｒ・システム」は君の場に１枚だけ『設置』できる。']});
  def('SS01/0016', {name: '竜剣 ドラムソード', type: 'item', pow: 6000, crit: 2, attr: ['赤竜', '武器'], world: 'ドラゴンワールド',
    equipPay: async p => {
      payLife(p, 1);
      if (!fieldCards(p).some(x => x.d.name.includes('ドラム'))) payLife(p, 1);
    },
    onMonsterReturn: (p, s) => {
      if (s.boostTurn === G.turnNo) return; // 1ターンに1回だけ
      s.boostTurn = G.turnNo;
      s.tm.crit = (s.tm.crit || 0) + 1; log(`${s.d.name} の打撃力＋1`);
    },
    text: ['■【装備コスト】ライフ１を払う。君の場にカード名に「ドラム」を含むモンスターがいないなら、さらにライフ１を払う。', '■君の場のモンスターが手札かデッキに戻った時、そのターン中、このカードの打撃力を＋１する。この能力は１ターンに１回だけ発動する。']});
  def('SS01/0018', {name: 'ブラスタートルネード 赤竜轟覇', type: 'impact', attr: ['ドラゴン', '赤竜'], world: 'ドラゴンワールド', cost: {gauge: 3},
    can: (p, c) => G.phase === 'final' && foe(p).life <= 4 && !p.field.center && p.hand.some(x => x !== c && isRedDragon(x)),
    play: async (p, c) => {
      const d = await pick(p, '捨てる《赤竜》を選ぶ', p.hand.filter(x => x !== c && isRedDragon(x)), true);
      if (d) await discardHand(p, d);
      await damage(foe(p), 4);
    },
    text: ['■相手のライフが４以下で、君のセンターにモンスターがいないなら使える。', '■【使用コスト】ゲージ３を払い、君の手札の《赤竜》１枚を捨てる。', '■相手にダメージ４！！']});
  def('SS01/0020', {name: 'アイスブレイド “アストラルクス”', type: 'monster', size: 3, pow: 10000, crit: 4, def: 10000, attr: ['アースガルド', '神', '光', '水'], world: 'レジェンドワールド', cost: {gauge: 4},
    onDiscard: async (p, c) => {
      if (!p.drop.includes(c) || p.gauge.length < 2) return;
      if (!await ask(p, `${c.d.name}：ゲージ２を払ってコールする？`, [{label: '払う', value: true}, {label: '払わない', value: false}], false, c)) return;
      await pay(p, {gauge: 2});
      const area = await askCallArea(p, c); if (!area) return;
      await call(p, c, area, false, p.drop, {free: true, noRespond: true});
    },
    text: ['■【コールコスト】ゲージ４を払う。', '■このカードが君の手札から捨てられた時、ゲージ２を払ってよい。払ったら、ドロップゾーンにあるこのカードを【コールコスト】を払わずにコールする。']});
  def('SS01/0021', {name: '月狼 マーナガルム', type: 'monster', size: 3, pow: 9000, crit: 3, def: 6000, attr: ['アースガルド'], world: 'レジェンドワールド', cost: {gauge: 2}, kw: ['貫通'], ignoreGleipnir: true,
    text: ['■【コールコスト】ゲージ２を払う。', '■場のこのカードは、「グレイプニル」の効果を受けず、攻撃できる。', '『貫通』']});
  def('SS01/0023', {name: '炎の巨人 スルト', type: 'monster', size: 2, pow: 5000, crit: 2, def: 5000, attr: ['アースガルド', '火'], world: 'レジェンドワールド',
    text: ['■【起動】“豪炎剣”手札１枚を捨てる。捨てたら、相手にダメージ１！「豪炎剣」は１ターンに１回だけ使える。'],
    acts: (p, c) => p.used[c.uid] !== G.turnNo && p.hand.length ? [{
      label: '【起動】手札を捨てて1ダメージ',
      declare: p => pick(p, '捨てる手札を選ぶ', p.hand),
      value: async (p, c, t) => {
        if (!t) return;
        p.used[c.uid] = G.turnNo;
        await discardHand(p, t); await damage(foe(p), 1);
      }}] : []});
  def('SS01/0024', {name: '神王の影兵 ヴォータンシャドウ', type: 'monster', size: 2, pow: 4000, crit: 2, def: 6000, attr: ['アースガルド'], world: 'レジェンドワールド', cost: {gauge: 2},
    text: ['■【コールコスト】ゲージ２を払う。', '■このカードが登場した時、以下の２つから１つを選んで使ってよい。', '・君のドロップゾーンのアイテム１枚を、【装備コスト】を払って装備する。', '・君のドロップゾーンの『設置』を持つ魔法１枚を、【使用コスト】を払って使う。'],
    onEnter: async p => {
      const item = p.drop.find(x => x.d.type === 'item');
      const setSpell = p.drop.find(x => x.d.type === 'spell' && x.d.set);
      const opts = [];
      if (item) opts.push({label: `《武器》${item.d.name} を装備`, value: {kind: 'item', card: item}});
      if (setSpell) opts.push({label: `《魔法》${setSpell.d.name} を使う`, value: {kind: 'spell', card: setSpell}});
      if (!opts.length) return;
      const m = await ask(p, 'どちらを使う？', [...opts, {label: '何もしない', value: null}]);
      if (!m) return;
      if (m.kind === 'item') {
        remove(p.drop, m.card); m.card.known = true; p.hand.push(m.card);
        await equip(p, m.card);
      } else {
        await useCard(p, m.card, p.drop);
      }
    }});
  def('SS01/0026', {name: '神王の騎馬 スレイプニル', type: 'monster', size: 1, pow: 3000, crit: 1, def: 3000, attr: ['アースガルド'], world: 'レジェンドワールド',
    text: ['■【対抗】手札のこのカードをコールする。'],
    handCounter: {
      label: '手札からコール',
      can: () => true,
      pay: async (p, c) => { remove(p.hand, c); },
      run: async (p, c) => {
        const area = await askCallArea(p, c); if (!area) { p.hand.push(c); return; }
        // 公式Q425：能力によるコールは【対抗】で無効化できない
        await call(p, c, area, false, p.hand, {free: true, noRespond: true});
      }}});
  def('SS01/0028', {name: 'ロキ・ザ・エアガイツ', type: 'monster', size: 0, pow: 3000, crit: 0, def: 5000, attr: ['アースガルド'], world: 'レジェンドワールド',
    text: ['■このカードが登場した時、場のカード１枚のソウル全てをドロップゾーンに置いてよい。'],
    onEnter: async p => {
      const cands = allField().filter(x => x.soul.length);
      if (!cands.length) return;
      const t = await pick(p, 'ソウルを落とす場のカードを選ぶ', cands, true);
      if (!t) return;
      const tp = G.p[t.owner];
      tp.drop.push(...t.soul.splice(0));
      if (t.d.onSoulEmpty && !t.soul.length) await setAbility(tp, t, 'onSoulEmpty', /ソウルがなくなった時/);
    }});
  def('SS01/0029', {name: '霧の壁 ネーヴェルヴァンズ', type: 'monster', size: 0, pow: 0, crit: 0, def: 1000, attr: ['アースガルド', '水'], world: 'レジェンドワールド', centerAttackImmune: true,
    text: ['■君の場に他の《アースガルド》のモンスターがいるなら、センターにいるこのカードは攻撃で破壊されない。']});
  def('SS01/0032', {name: '終末の角笛 ギャラホルン', type: 'spell', attr: ['アースガルド'], world: 'レジェンドワールド', cost: {gauge: 1},
    text: ['■【使用コスト】ゲージ１を払う。', '■君のデッキから「大魔法 フィンブルの冬」１枚までを選び、手札に加え、さらに！君が！小学生なら！君のデッキから「大魔法 ラグナロク」１枚までを手札に加える！その後、君のデッキをシャッフルする。'],
    play: async p => {
      await searchDeck(p, c => c.d.name === '大魔法 フィンブルの冬', '手札に加える「大魔法 フィンブルの冬」を選ぶ', true);
      // 公式Q440：小学生かどうかは対戦前に取り決める。isElementary の席だけラグナロクも加える
      if (p.isElementary) await searchDeck(p, c => c.d.name === '大魔法 ラグナロク', '手札に加える「大魔法 ラグナロク」を選ぶ', true);
    }});
  def('SS01/0037', {name: '必殺大魔法 豪炎剣 レーヴァティン！', type: 'impact', attr: ['アースガルド'], world: 'レジェンドワールド', cost: {gauge: 3, life: 2},
    text: ['■【使用コスト】ゲージ３を払い、ライフ２を払う。', '■相手の場のモンスター全てを破壊し、相手にダメージ２！！！'],
    play: async p => {
      for (const x of [...monsters(foe(p))]) if (areaOf(x)) await destroy(x);
      await damage(foe(p), 2);
    }});

  // ----- ZD02（ゼクスデッキ）の残り -----
  def('ZD02/0002', {name: 'ジャックナイフ・ドラム', type: 'monster', size: 2, pow: 6000, crit: 2, def: 2000, attr: ['武装騎竜', '赤竜'], world: 'ドラゴンワールド', cost: {gauge: 2},
    text: ['■【コールコスト】ゲージ２を払う。', '■このカードが登場した時、相手の場のサイズ２以下のモンスター１枚を破壊する。さらに、君のライフが４以下なら、相手にダメージ１！！'],
    onEnter: async p => {
      const t = await pick(p, '破壊する相手のサイズ２以下のモンスターを選ぶ', monsters(foe(p)).filter(x => sizeOf(x) <= 2), true);
      if (t) await destroy(t);
      if (p.life <= 4) await damage(foe(p), 1);
    }});
  def('ZD02/0016', {name: '竜撃奥義 ドラゴニック・ダブルブレイク!!', type: 'impact', attr: ['ドラゴン'], world: 'ドラゴンワールド', cost: {gauge: 2},
    text: ['■相手のライフが３以下で、相手の場にモンスターがいないなら使える。', '■【使用コスト】ゲージ２を払う。', '■相手にダメージ３！'],
    can: p => G.phase === 'final' && foe(p).life <= 3 && !monsters(foe(p)).length,
    play: async p => { await damage(foe(p), 3); }});
  def('ZD02/0018', {name: '極鍵騎竜 マスター・クラヴィス', type: 'monster', size: 3, pow: 7000, crit: 2, def: 5000, attr: ['武装騎竜', '白竜'], world: 'ドラゴンワールド', cost: {gauge: 3}, kw: ['貫通'],
    text: ['■【コールコスト】ゲージ３を払う。', '■このカードが登場した時、君のドロップゾーンのサイズ１とサイズ２のモンスター１枚ずつまでを手札に加える。', '『貫通』'],
    onEnter: async p => {
      const a = await pick(p, '手札に加えるサイズ１のモンスターを選ぶ', p.drop.filter(x => x.d.type === 'monster' && sizeOf(x) === 1), true);
      const b = await pick(p, '手札に加えるサイズ２のモンスターを選ぶ', p.drop.filter(x => x.d.type === 'monster' && sizeOf(x) === 2 && x !== a), true);
      addFromDrop(p, [a, b].filter(Boolean));
    }});
  def('ZD02/0019', {name: 'クリアストリングス・ドラゴン', type: 'monster', size: 2, pow: 5000, crit: 2, def: 5000, attr: ['武装騎竜', '白竜'], world: 'ドラゴンワールド',
    aura: p => p.life <= 4 ? {kw: ['2回攻撃']} : null,
    text: ['■君のライフが４以下なら、このカードは『２回攻撃』を得る。']});
  def('ZD02/0020', {name: 'フィンガーショット・ドラゴン', type: 'monster', size: 1, pow: 3000, crit: 1, def: 3000, attr: ['武装騎竜', '赤竜'], world: 'ドラゴンワールド',
    text: ['■【起動】“反動ガン”このカードを【レスト】する。【レスト】したら、相手にダメージ１！“反動ガン”は１ターンに１回だけ使える。'],
    acts: (p, c) => !c.rest && p.used[c.uid] !== G.turnNo ? [{
      label: '【起動】レストして1ダメージ',
      value: async (p, c) => {
        if (!areaOf(c) || c.rest) return;
        p.used[c.uid] = G.turnNo; c.rest = true; await damage(foe(p), 1);
      }}] : []});

  // ----- PR（プロモーションカード）の残り -----
  const isStar = c => !!c && c.d.attr.includes('星');
  const isHeroAttr = c => !!c && c.d.attr.includes('ヒーロー');
  const hasFist = c => !!c && c.d.type === 'item' && c.d.name.includes('拳');
  const isBuddyMonster = (p, c) => !!c && c.d.type === 'monster' && (c.d.name === p.buddyName || p.blackBuddy===G.turnNo&&G.phase==='attack'&&hBlackKnight(c)&&!!areaOf(c));
  def('PR/0003', {name: 'ドラゴン・ハート', type: 'spell', counter: true, attr: ['ドラゴン'], world: 'ドラゴンワールド', cost: {gauge: 3},
    text: ['■君の場にバディモンスターがいて、相手が必殺技を使ったなら使える。', '■【使用コスト】ゲージ３を払う。', '■【対抗】そのターン中、次にその必殺技によって君のライフが０になるなら、君のライフは１になる！'],
    can: p => !!G.resp && !!G.resp.impact && G.resp.by === foe(p) && monsters(p).some(x => isBuddyMonster(p, x)),
    play: async p => { p.lifeGuard = G.turnNo; log(`${p.name}：ドラゴン・ハート`); }});
  def('PR/0007', {name: 'ダモクレス・ドラゴン', type: 'monster', size: 3, pow: 8000, crit: 3, def: 6000, attr: ['武装騎竜', '黒竜'], world: 'ドラゴンワールド', cost: {gauge: 3},
    text: ['■【コールコスト】ゲージ３を払う。', '■このカードが登場した時、相手のレフトかライトのモンスター１枚を破壊する！'],
    onEnter: async p => {
      const o = foe(p);
      const cands = ['left', 'right'].map(a => o.field[a]).filter(Boolean);
      if (!cands.length) return;
      const t = await pick(p, '破壊するモンスターを選ぶ', cands);
      if (t) await destroy(t);
    }});
  def('PR/0008', {name: '電撃竜 ガルジリオン', type: 'monster', size: 2, pow: 4000, crit: 2, def: 7000, attr: ['デュエルドラゴン'], world: 'デンジャーワールド',
    text: ['■“ビーストオーラ”このカードがレフトかライトに登場した時、ゲージ１を払ってよい。払ったら、君のライフを＋１する。'],
    onEnter: async (p, c) => {
      if (!['left', 'right'].includes(areaOf(c)) || !p.gauge.length) return;
      if (!await ask(p, `${c.d.name}：ゲージ１を払ってライフ＋１？`, [{label: '払う', value: true}, {label: '払わない', value: false}], false, c)) return;
      await pay(p, {gauge: 1}); heal(p, 1);
    }});
  def('PR/0015', {name: '閃撃忍者 斬龍', type: 'monster', size: 2, pow: 5000, crit: 3, def: 3000, attr: ['忍者'], world: 'カタナワールド', cost: {gauge: 2},
    text: ['■【コールコスト】ゲージ２を払う。', '■“必殺分身殺法！”このカードが攻撃された時、このカードがレフトかライトにいるなら、手札の《忍者》１枚を捨て、ライフ１を払ってよい。そうしたら、その攻撃を無効にし、逆に！攻撃してきたモンスター１枚を破壊する！'],
    onDefend: async (p, c, atk) => {
      if (!['left', 'right'].includes(areaOf(c)) || p.life <= 1 || !p.hand.some(x => x.d.attr.includes('忍者'))) return;
      if (!await ask(p, `${c.d.name}：忍者を捨ててライフ１で攻撃を無効化する？`, [{label: '使う', value: true}, {label: '使わない', value: false}], false, c)) return;
      const n = await pick(p, '捨てる《忍者》を選ぶ', p.hand.filter(x => x.d.attr.includes('忍者')));
      if (!n) return;
      await discardHand(p, n); payLife(p, 1);
      if (G.battle) G.battle.nullified = true;
      const t = atk.find(areaOf); if (t) await destroy(t);
    }});
  def('PR/0016', {name: '風車手裏剣 月輪丸', type: 'item', pow: 8000, crit: 2, attr: ['武器'], world: 'カタナワールド', cost: {gauge: 1},
    text: ['■【装備コスト】ゲージ１を払う。', '■君のターンの終了時、君の場に「閃撃忍者 斬龍」がいないなら、このカードを破壊する。', '■このカードが破壊される場合、ゲージ１を払ってよい。払ったら、このカードを場に残せる。'],
    onOwnTurnEnd: async (p, c) => {
      if (fieldCards(p).some(x => x.d.name === '閃撃忍者 斬龍')) return;
      if (p.gauge.length && await ask(p, `${c.d.name}：ゲージ１を払って場に残す？`, [{label: '払う', value: true}, {label: '払わない', value: false}], false, c)) {
        await pay(p, {gauge: 1}); return;
      }
      await destroy(c);
    }});
  def('PR/0017', {name: 'アーマナイト・ギラファ', type: 'monster', size: 3, pow: 9000, crit: 5, def: 9000, attr: ['アーマナイト'], world: 'デンジャーワールド', cost: {gauge: 4},
    callCan: p => new Set(p.drop.filter(x => x.d.type === 'monster').map(x => x.d.name)).size >= 6,
    text: ['■【コールコスト】ゲージ４を払う。', '■君のドロップゾーンのモンスターが６種類以上あるならコールできる。', '■このカードがレフトかライトに登場した時、君のライフを＋４する。'],
    onEnter: async (p, c) => { if (['left', 'right'].includes(areaOf(c))) heal(p, 4); }});
  def('PR/0018', {name: 'ファイヤーウォール・ドラゴン', type: 'monster', size: 3, pow: 6000, crit: 2, def: 6000, attr: ['武装騎竜'], world: 'ドラゴンワールド', cost: {gauge: 2}, kw: ['2回攻撃'],
    text: ['■【コールコスト】ゲージ２を払う。', '■“ファイヤーミラージュ”このカードが連携攻撃された時、相手とジャンケンする。君がジャンケンに勝ったら、その連携攻撃を無効化する！', '『２回攻撃』'],
    onDefend: async (p, c, atk) => {
      if (atk.filter(areaOf).length < 2) return;
      if (await janken(p)) { if (G.battle) { G.battle.nullified = true; log('ファイヤーミラージュ：連携攻撃を無効化'); } }
    }});
  def('PR/0019', {name: '極大奥技 破天炎魔', type: 'impact', attr: ['ドラゴン'], world: 'ドラゴンワールド', cost: {gauge: 3},
    text: ['■君のライフが５以下で、君のセンターにモンスターがいなくて、相手のセンターにモンスターがいるなら使える。', '■【使用コスト】ゲージ３を払う。', '■相手のセンターのモンスターをレフトかライトに置き、相手にダメージ３！！'],
    can: p => G.phase === 'final' && p.life <= 5 && !p.field.center && !!foe(p).field.center,
    play: async p => {
      const o = foe(p), t = o.field.center; if (!t) return;
      const a = await ask(p, 'どちらへ動かす？', ['left', 'right'].map(x => ({label: AN[x], value: x, target: {area: x, owner: o.i}})));
      if (o.field[a]) toDrop(o.field[a]);
      o.field.center = null; o.field[a] = t;
      await damage(o, 3);
    }});
  def('PR/0025', {name: 'アンガーフィスト・ドラゴン', type: 'monster', size: 1, pow: 2000, crit: 2, def: 3000, attr: ['武装騎竜', '白竜'], world: 'ドラゴンワールド',
    text: ['■このカードが登場した時、そのターン中、このカードの攻撃力を＋2000！'],
    onEnter: async (p, c) => { c.tm.pow = (c.tm.pow || 0) + 2000; }});
  def('PR/0299', {name: 'ブラッディカード・ドラゴン', type: 'monster', size: 1, pow: 2000, crit: 2, def: 2000, attr: ['武装騎竜', '黒竜'], world: 'ドラゴンワールド', cost: {gauge: 1},
    text: ['■【コールコスト】ゲージ１を払う。', '■このカードが登場した時、君のゲージ１枚を選んで手札に加えてもよい。'],
    onEnter: async p => {
      if (!p.gauge.length) return;
      const t = await pick(p, '手札に加えるゲージを選ぶ', p.gauge, true);
      if (t) { remove(p.gauge, t); p.hand.push(t); log(`${t.d.name} をゲージから手札に加えた`); }
    }});
  def('PR/0029', {name: '地獄忍者 残叫', type: 'monster', size: 2, pow: 4000, crit: 3, def: 4000, attr: ['忍者', '火'], world: 'カタナワールド', noCenter: true, noNullifyNinpo: true,
    text: ['■このカードはセンターにコールできない。', '■君が使う《忍法》は無効化されない。']});
  def('PR/0037', {name: 'ドラムバンカー・ドラゴン・ファーザー', type: 'monster', size: 2, pow: 6000, crit: 1, def: 5000, attr: ['武装騎竜', '赤竜'], world: 'ドラゴンワールド',
    cost: {gauge: 2, soul: {from: 'deckTop', max: 1}}, kw: ['ソウルガード'],
    aura: p => foe(p).isChild ? {crit: 3} : null,
    text: ['■【コールコスト】ゲージ２を払い、君のデッキの上から１枚をこのモンスターのソウルに入れる。', '■相手が君の子供なら、このカードの打撃力＋３。', '『ソウルガード』']});
  def('PR/0043', {name: '竜騎士 ヴィットマン', type: 'monster', size: 2, pow: 3000, crit: 2, def: 6000, attr: ['竜騎士'], world: 'ドラゴンワールド',
    text: ['■【起動】“キャノンファイヤー”君の場にこのカード以外の《竜騎士》があるなら、このカードを【レスト】し、ゲージ１を払ってよい。そうしたら、相手にダメージ２！「キャノンファイヤー」は１ターンに１回だけ使える。'],
    acts: (p, c) => p.used[c.uid] !== G.turnNo && !c.rest && p.gauge.length >= 1 && monsters(p).some(x => x !== c && isDK(x)) ? [{
      label: '【起動】レストして2ダメージ',
      value: async (p, c) => {
        if (!areaOf(c) || c.rest) return;
        p.used[c.uid] = G.turnNo; c.rest = true; await pay(p, {gauge: 1}); await damage(foe(p), 2);
      }}] : []});
  def('PR/0044', {name: '義賊忍者 鼠次郎', type: 'monster', size: 1, pow: 2000, crit: 1, def: 4000, attr: ['忍者'], world: 'カタナワールド',
    text: ['■このカードが相手にダメージを与えた時、相手のゲージ１枚をドロップゾーンに置く。'],
    onHit: async p => { const g = foe(p).gauge.pop(); if (g) foe(p).drop.push(g); }});
  def('PR/0045', {name: '撃炎神 アゴスブルフ', type: 'monster', size: 2, pow: 6000, crit: 2, def: 5000, attr: ['ドラゴンロード', '火'], world: 'エンシェントワールド', lifelink: 1, counterAct: true,
    text: ['■【対抗】【起動】場のこのカードをドロップゾーンに置いてよい。置いたら、場のサイズ１以下のモンスター１枚を破壊する。', '『ライフリンク１』'],
    acts: (p, c) => areaOf(c) ? [{
      label: aimed(allMonsters().some(x => sizeOf(x) <= 1), '【対抗】【起動】このカードをドロップしてサイズ1以下を破壊'),
      declare: p => pick(p, '破壊するサイズ１以下のモンスターを選ぶ', allMonsters().filter(x => sizeOf(x) <= 1)),
      value: async (p, c, t) => { toDrop(c); if (t) await destroy(t); }}] : []});
  def('PR/0047', {name: 'マスター・スケルトン', type: 'monster', size: 3, pow: 8000, crit: 3, def: 5000, attr: ['Dエネミー', 'アンデッド'], world: 'ダンジョンワールド',
    cost: {gauge: 3, soul: {from: 'deckTop', max: 1}}, kw: ['ソウルガード'],
    text: ['■【コールコスト】ゲージ３を払い、君のデッキの上から１枚をこのカードのソウルに入れる。', '■このカードが登場した時、君のドロップゾーンのサイズ０の《Dエネミー》１枚を【コールコスト】を払わずにコールしてよい。', '『ソウルガード』'],
    onEnter: async p => {
      const t = await pick(p, 'コールするサイズ０の《Dエネミー》を選ぶ', p.drop.filter(x => x.d.type === 'monster' && x.d.attr.includes('Dエネミー') && sizeOf(x) === 0), true);
      if (!t) return;
      const area = await askCallArea(p, t); if (!area) return;
      await call(p, t, area, false, p.drop, {free: true, noRespond: true});
    }});
  const sunHero = {name: '太陽の勇者 牙王', type: 'monster', size: 3, pow: 6000, crit: 3, def: 7000, attr: ['冒険者', '勇者'], world: 'ダンジョンワールド',
    cost: {gauge: 3, soul: {from: 'deckTop', max: 1}}, kw: ['ソウルガード'],
    text: ['■【コールコスト】ゲージ３を払い、君のデッキの上から１枚をこのカードのソウルに入れる。', '■“固い絆”このカードが君と連携攻撃した時、君のデッキの上から１枚をゲージに置き、君のライフを＋１する！', '『ソウルガード』'],
    onAttack: async (p, c, atk) => { if (atk.length >= 2) { chargeTop(p, 1); heal(p, 1); } }};
  def('PR/0049', {name: '太陽の勇者 牙王', type: 'monster', size: 3, pow: 6000, crit: 3, def: 7000, attr: ['冒険者', '勇者'], world: 'ダンジョンワールド',
    cost: {gauge: 3, soul: {from: 'deckTop', max: 1}}, kw: ['ソウルガード'],
    text: ['■【コールコスト】ゲージ３を払い、君のデッキの上から１枚をこのカードのソウルに入れる。', '■“固い絆”このカードが君と連携攻撃した時、君のデッキの上から１枚をゲージに置き、君のライフを＋１する！', '『ソウルガード』'],
    onAttack: async (p, c, atk) => { if (atk.length >= 2) { chargeTop(p, 1); heal(p, 1); } }});
  def('PR/0122', {name: '太陽の勇者 牙王', type: 'monster', size: 3, pow: 6000, crit: 3, def: 7000, attr: ['冒険者', '勇者'], world: 'ダンジョンワールド',
    cost: {gauge: 3, soul: {from: 'deckTop', max: 1}}, kw: ['ソウルガード'],
    text: ['■【コールコスト】ゲージ３を払い、君のデッキの上から１枚をこのカードのソウルに入れる。', '■“固い絆”このカードが君と連携攻撃した時、君のデッキの上から１枚をゲージに置き、君のライフを＋１する！', '『ソウルガード』'],
    onAttack: async (p, c, atk) => { if (atk.length >= 2) { chargeTop(p, 1); heal(p, 1); } }});
  def('PR/0298', {name: 'スマイル・チャーム', type: 'spell', attr: ['魔力'], world: 'ダンジョンワールド',
    text: ['■君のデッキの上から１枚をゲージに置き、君のライフを＋１する。'],
    play: async p => { chargeTop(p, 1); heal(p, 1); }});
  def('PR/0057', {name: 'ジェイドゴーレム・シャイターン', type: 'monster', size: 2, pow: 4000, crit: 2, def: 5000, attr: ['Dエネミー', 'コンストラクト'], world: 'ダンジョンワールド', cost: {gauge: 1},
    text: ['■【コールコスト】ゲージ１を払う。', '■このモンスターが登場した時、君のライフを＋１する。'],
    onEnter: async p => heal(p, 1)});
  def('PR/0058', {name: 'ライジングフレア “ヒートエッジ”', type: 'monster', size: 2, pow: 6000, crit: 2, def: 4000, attr: ['武装騎竜', '赤竜'], world: 'ドラゴンワールド',
    aura: p => p.drop.some(x => x.d.name === 'ライジングフレア・ドラゴン') ? {pow: 2000, def: 2000} : null,
    text: ['■君のドロップゾーンに「ライジングフレア・ドラゴン」があるなら、このカードの攻撃力＋2000、防御力＋2000する。']});
  def('PR/0059', {name: '暴竜 マグナグラン', type: 'monster', size: 2, pow: 6000, crit: 4, def: 5000, attr: ['デュエルドラゴン'], world: 'デンジャーワールド', cost: {gauge: 2}, kw: ['貫通'],
    callCan: p => new Set(p.drop.filter(isDuel).map(x => x.d.name)).size >= 4,
    text: ['■君のドロップゾーンに《デュエルドラゴン》４種類以上があるなら、コールできる。', '■【コールコスト】ゲージ２を払う。', '『貫通』']});
  def('PR/0060', {name: 'ウィンドラス・ドラゴン', type: 'monster', size: 2, pow: 5000, crit: 2, def: 4000, attr: ['武装騎竜', '金竜'], world: 'ドラゴンワールド',
    text: ['■【起動】ゲージ１を払い、このカードを【レスト】する。そうしたら、相手の場のサイズ１以下の【レスト】しているモンスター全てを破壊する。'],
    acts: (p, c) => !c.rest && p.gauge.length ? [{
      label: '【起動】レストしてサイズ1以下のレストを全破壊',
      value: async (p, c) => {
        if (!areaOf(c) || c.rest) return;
        c.rest = true; await pay(p, {gauge: 1});
        for (const x of [...monsters(foe(p))]) if (areaOf(x) && x.rest && sizeOf(x) <= 1) await destroy(x);
      }}] : []});
  def('PR/0062', {name: '破壊竜王 ガタストル', type: 'monster', size: 3, pow: 6000, crit: 3, def: 7000, attr: ['ドラゴンロード'], world: 'エンシェントワールド', lifelink: 1,
    text: ['■【起動】君の場にサイズ３のモンスターがいるなら、手札のこのカードを捨て、ゲージ１を払う。そうしたら、相手の場のサイズ２以下のモンスター１枚を破壊する。', '『ライフリンク１』'],
    handAct: {
      label: '【起動】捨ててゲージ１でサイズ2以下を破壊',
      can: p => size3(p) && p.gauge.length >= 1,
      pay: async (p, c) => { remove(p.hand, c); p.drop.push(c); await pay(p, {gauge: 1}); },
      declare: p => pick(p, '破壊するサイズ２以下のモンスターを選ぶ', monsters(foe(p)).filter(x => sizeOf(x) <= 2)),
      // 公式Q206：宣言後にサイズ３のモンスターがいなくなったら解決できず、このカードは手札に戻る
      run: async (p, c, t) => {
        if (!size3(p)) { if (p.drop.includes(c)) { remove(p.drop, c); c.known = true; p.hand.push(c); } return; }
        if (t) await destroy(t);
      }}});
  def('PR/0064', {name: 'トレジャーハンター パル子', type: 'monster', size: 1, pow: 4000, crit: 2, def: 2000, attr: ['冒険者'], world: 'ダンジョンワールド', cost: {gauge: 1},
    text: ['■【コールコスト】ゲージ１を払う。', '■このカードが他の《冒険者》と連携攻撃した時、君は相手の手札を見る。'],
    onAttack: async (p, c, atk) => {
      if (atk.length >= 2 && atk.some(x => x !== c && isAdv(x))) log(`${p.name}：相手の手札 ${foe(p).hand.map(x => x.d.name).join('・')}`);
    }});
  def('PR/0065', {name: '竜騎士 ツタンカーメン', type: 'monster', size: 3, pow: 6000, crit: 3, def: 7000, attr: ['竜騎士'], world: 'ドラゴンワールド', cost: {gauge: 3},
    text: ['■【コールコスト】ゲージ３を払う。', '■このカードが登場した時、君のドロップゾーンに《竜騎士》５種類以上があるなら、君のドロップゾーンのカード１枚を手札に加えてもよい。'],
    onEnter: async p => {
      if (new Set(p.drop.filter(isDK).map(x => x.d.name)).size < 5 || !p.drop.length) return;
      const t = await pick(p, '手札に加えるカードを選ぶ', p.drop, true);
      if (t) { remove(p.drop, t); t.known = true; p.hand.push(t); }
    }});
  def('PR/0066', {name: '悪戯な魔女 アイリス・ザ・トリッカー', type: 'monster', size: 2, pow: 5000, crit: 2, def: 4000, attr: ['魔術師'], world: 'マジックワールド', cost: {gauge: 2},
    text: ['■【コールコスト】ゲージ２を払う。', '■このカードが登場した時、場のモンスターかアイテム１枚を、持ち主の手札に戻す。'],
    onEnter: async p => {
      const cands = [...allMonsters(), G.p[0].field.item, G.p[1].field.item].filter(Boolean);
      if (!cands.length) return;
      const t = await pick(p, '手札に戻すカードを選ぶ', cands);
      if (t) toZone(t, G.p[t.owner].hand);
    }});
  def('PR/0067', {name: '必殺！梨汁パニッぶしゃぁぁぁあ！！', type: 'impact', attr: ['梨', '妖精'], world: 'ドラゴンワールド', cost: {gauge: 3},
    text: ['■相手のライフが３以下で、君と相手のセンターにモンスターがいないなら使えるなっしー。', '■【使用コスト】ゲージ３を払い、「梨汁ぶしゃぁぁぁあ！！」と叫ぶなっしー。', '■相手にダメージ３だなっしー。'],
    can: p => G.phase === 'final' && foe(p).life <= 3 && !p.field.center && !foe(p).field.center,
    play: async p => { await damage(foe(p), 3); }});
  def('PR/0069', {name: '覆い尽くす闇 ガフナー', type: 'monster', size: 2, pow: 5000, crit: 2, def: 4000, attr: ['黒竜', '深淵', '闇'], world: 'ダークネスドラゴンワールド', cost: {gauge: 2},
    text: ['■【コールコスト】ゲージ２を払う。', '“霊撃”このカードの攻撃で、相手のモンスターを破壊した時、相手にダメージ２。'],
    onDestroyHit: async p => { await damage(foe(p), 2); }});
  def('PR/0070', {name: 'ブラックドラゴン ディエンテス', type: 'monster', size: 3, pow: 8000, crit: 2, def: 8000, attr: ['黒竜', '深淵'], world: 'ダークネスドラゴンワールド', cost: {gauge: 3},
    text: ['■【コールコスト】ゲージ３を払う。', '“霊撃”このカードの攻撃で、相手のモンスターを破壊した時、相手にダメージ２。'],
    onDestroyHit: async p => { await damage(foe(p), 2); }});
  def('PR/0073', {name: '虹玉騎竜 マーブル・ティカー', type: 'monster', size: 2, pow: 6000, crit: 2, def: 5000, attr: ['武装騎竜', '赤竜'], world: 'ドラゴンワールド', cost: {gauge: 1},
    text: ['■【コールコスト】ゲージ１を払う。', '■このカードが登場した時、君のライフが４以下なら、カード１枚を引く。'],
    onEnter: async p => { if (p.life <= 4) draw(p, 1); }});
  def('PR/0074', {name: 'ハイディングソード・ドラゴン', type: 'monster', size: 1, pow: 4000, crit: 1, def: 3000, attr: ['武装騎竜', '赤竜'], world: 'ドラゴンワールド',
    text: ['■【起動】このカードを【レスト】する。【レスト】したら、相手の場のサイズ１以下のモンスター１枚を破壊する。'],
    acts: (p, c) => !c.rest ? [{
      label: aimed(monsters(foe(p)).some(x => sizeOf(x) <= 1), '【起動】レストしてサイズ1以下を破壊'),
      declare: p => pick(p, '破壊するサイズ１以下のモンスターを選ぶ', monsters(foe(p)).filter(x => sizeOf(x) <= 1)),
      value: async (p, c, t) => { if (c.rest) return; c.rest = true; if (t) await destroy(t); }}] : []});
  def('PR/0075', {name: 'アーマナイト・ハティー', type: 'monster', size: 1, pow: 2000, crit: 2, def: 2000, attr: ['アーマナイト'], world: 'デンジャーワールド', noMoveFoe: true,
    text: ['■相手の場のカードは連携攻撃できない。']});
  def('PR/0076', {name: 'この一撃に、世界の運命をかけて！', type: 'impact', attr: ['冒険者'], world: 'ダンジョンワールド', cost: {gauge: 4},
    text: ['■相手のライフが４以下で、君が《武器》を装備していて、君と相手のセンターにモンスターがいないなら使える。', '■【使用コスト】ゲージ４を払う。', '■相手にダメージ４！！'],
    can: p => G.phase === 'final' && foe(p).life <= 4 && !!p.field.item && !p.field.center && !foe(p).field.center,
    play: async p => { await damage(foe(p), 4); }});
  def('PR/0077', {name: '戦乙女 強襲のカーラ', type: 'monster', size: 2, pow: 4000, crit: 2, def: 4000, attr: ['アースガルド', '英雄'], world: 'レジェンドワールド', cost: {gauge: 2},
    onEnter: async p => { const t = await pick(p, '破壊する相手モンスターを選ぶ', monsters(foe(p)), true); if (t) await destroy(t); },
    text: ['■【コールコスト】ゲージ２を払う。', '■このカードが登場した時、相手の場のモンスター１枚を破壊する！']});
  def('PR/0078', {name: 'ブラックドラゴン エル・ウラカン', type: 'monster', size: 2, pow: 6000, crit: 1, def: 2000, attr: ['黒竜'], world: 'ダークネスドラゴンワールド',
    text: ['■“霊撃”このカードの攻撃で、相手のモンスターを破壊した時、相手にダメージ２。'],
    onDestroyHit: async p => { await damage(foe(p), 2); }});
  def('PR/0079', {name: 'デスルーラー エフィアルティス', type: 'monster', size: 1, pow: 3000, crit: 2, def: 1000, attr: ['死'], world: 'ダークネスドラゴンワールド', cost: {gauge: 1}, sneak: true,
    text: ['■【コールコスト】ゲージ１を払う。', '■“潜影”このカードは相手のセンターにモンスターがいても、相手を攻撃できる！']});
  def('PR/0080', {name: 'デスルーラー ヴリコラカス', type: 'monster', size: 2, pow: 3000, crit: 2, def: 3000, attr: ['死', '深淵'], world: 'ダークネスドラゴンワールド', cost: {gauge: 1, soul: {from: 'deckTop', max: 1}}, kw: ['ソウルガード'], sneak: true,
    text: ['■【コールコスト】ゲージ１を払い、君のデッキの上から１枚をこのカードのソウルに入れる。', '■“潜影”このカードは相手のセンターにモンスターがいても、相手を攻撃できる。', '『ソウルガード』']});
  def('PR/0081', {name: '煉獄騎士団 アンダーブレイド・ドラゴン', type: 'monster', size: 1, pow: 2000, crit: 2, def: 2000, attr: ['武装騎竜', '白竜'], world: 'ダークネスドラゴンワールド',
    text: ['■このカードが登場した時、そのターン中、君の場のモンスター１枚を、攻撃力＋3000！'],
    onEnter: async p => {
      const t = await pick(p, '攻撃力を＋3000するモンスターを選ぶ', monsters(p), true);
      if (t) { t.tm.pow = (t.tm.pow || 0) + 3000; }
    }});
  def('PR/0082', {name: '超武装騎竜 ガトリングブラスター・ドラゴン', type: 'monster', size: 3, pow: 7000, crit: 2, def: 7000, attr: ['武装騎竜', '赤竜'], world: 'ドラゴンワールド', cost: {gauge: 2},
    text: ['■【コールコスト】ゲージ２を払う。', '■“メガガトリングブラスト!!” このカードが登場した時、相手の場のモンスター１枚を破壊するか、相手にダメージ２！！“メガガトリングブラスト!!”は１ターンに１回だけ使える。'],
    onEnter: async p => {
      if (p.used.gatling === G.turnNo) return;
      p.used.gatling = G.turnNo;
      const m = await ask(p, 'どちらを使う？', [{label: 'モンスターを破壊', value: 'destroy'}, {label: '2ダメージ', value: 'damage'}]);
      if (m === 'destroy') { const t = await pick(p, '破壊するモンスターを選ぶ', monsters(foe(p)), true); if (t) await destroy(t); }
      else await damage(foe(p), 2);
    }});
  def('PR/0083', {name: 'デスルーラー ブリクスト', type: 'monster', size: 2, pow: 4000, crit: 2, def: 3000, attr: ['死', '深淵'], world: 'ダークネスドラゴンワールド', cost: {gauge: 2}, kw: ['2回攻撃'], sneak: true,
    text: ['■【コールコスト】ゲージ２を払う。', '■“潜影”このカードは相手のセンターにモンスターがいても、相手を攻撃できる！', '『２回攻撃』']});
  def('PR/0084', {name: '超武装騎竜 グランレールガン・ドラゴン', type: 'monster', size: 3, pow: 7000, crit: 2, def: 5000, attr: ['武装騎竜', '金竜'], world: 'ドラゴンワールド',
    text: ['■【起動】“ローレンツカノン”ゲージ３を払う。払ったら、相手にダメージ３！“ローレンツカノン”は１ターンに１回だけ使える。'],
    acts: (p, c) => p.used[c.uid] !== G.turnNo && p.gauge.length >= 3 ? [{
      label: '【起動】ゲージ３で3ダメージ',
      pay: p => pay(p, {gauge: 3}),
      value: async (p, c) => { p.used[c.uid] = G.turnNo; await damage(foe(p), 3); }}] : []});
  def('PR/0085', {name: 'フューチャーラジオ バディファイト', type: 'spell', attr: ['バディ'], world: 'ドラゴンワールド',
    text: ['君は家に帰ったら、「フューチャーラジオ　バディファイト」を聞かなければならない。']});
  def('PR/0086', {name: 'ファイヤーストーン・ドラゴン', type: 'monster', size: 2, pow: 7000, crit: 2, def: 6000, attr: ['武装騎竜'], world: 'ドラゴンワールド', cost: {gauge: 1},
    text: ['■【コールコスト】ゲージ１を払う。', '■君の場に《武装騎竜》が登場した時、そのターン中、そのモンスターの攻撃力を＋2000！（このカードが登場した時も攻撃力があがるぞ！）'],
    onEnter: async (p, c) => { if (isArmorD(c)) c.tm.pow = (c.tm.pow || 0) + 2000; },
    onFellowEnter: async (p, c, m) => { if (m !== c && isArmorD(m)) m.tm.pow = (m.tm.pow || 0) + 2000; }});
  def('PR/0087', {name: '太陽と死の神 ブラッディ・キング', type: 'monster', size: 3, pow: 8000, crit: 3, def: 7000, attr: ['アースガルド', '星', '死'], world: 'レジェンドワールド',
    cost: {gauge: 2, soul: {from: 'deckTop', max: 1}}, kw: ['ソウルガード'],
    text: ['■【コールコスト】ゲージ２を払い、君のデッキの上から１枚をこのカードのソウルに入れる。', '■【起動】手札１枚を捨てる。捨てたら、相手の場のサイズ２以下のモンスター１枚を破壊する！', '『ソウルガード』'],
    acts: (p, c) => p.hand.length ? [{
      label: aimed(monsters(foe(p)).some(x => sizeOf(x) <= 2), '【起動】手札を捨ててサイズ2以下を破壊'),
      declare: async p => {
        const d = await pick(p, '捨てる手札を選ぶ', p.hand);
        if (!d) return null;
        const t = await pick(p, '破壊するサイズ２以下のモンスターを選ぶ', monsters(foe(p)).filter(x => sizeOf(x) <= 2));
        return {d, t};
      },
      value: async (p, c, sel) => { if (!sel) return; await discardHand(p, sel.d); if (sel.t) await destroy(sel.t); }}] : []});
  def('PR/0089', {name: '革命竜 エヴォルシオン', type: 'monster', size: 2, pow: 5000, crit: 2, def: 5000, attr: ['ドラゴンロード'], world: 'エンシェントワールド', lifelink: 1,
    text: ['【起動】君の場にサイズ３のモンスターがいるなら、手札のこのカードを捨て、ゲージ１を払ってよい。そうしたら、君の場のモンスター１枚を選び、そのターン中、打撃力を＋１する！！', '『ライフリンク１』'],
    handAct: {
      label: '【起動】捨ててゲージ１で打撃力＋1',
      can: p => size3(p) && p.gauge.length >= 1,
      pay: async (p, c) => { remove(p.hand, c); p.drop.push(c); await pay(p, {gauge: 1}); },
      declare: p => pick(p, '打撃力＋1するモンスターを選ぶ', monsters(p)),
      run: async (p, c, t) => {
        if (!size3(p)) { if (p.drop.includes(c)) { remove(p.drop, c); c.known = true; p.hand.push(c); } return; }
        if (t) t.tm.crit = (t.tm.crit || 0) + 1;
      }}});
  def('PR/0094', {name: '蒼穹騎士団 ヴァローナハーケン・ドラゴン', type: 'monster', size: 2, pow: 5000, crit: 2, def: 6000, attr: ['武装騎竜', '青竜'], world: 'ドラゴンワールド', cost: {gauge: 1},
    text: ['■【コールコスト】ゲージ１を払う。', '■君の場のモンスターが手札かデッキに戻った時、このカードが場にいるなら、君のライフを＋１する！'],
    onMonsterReturn: (p, s) => heal(p, 1)});
  def('PR/0095', {name: '竜騎士 ユーティライネン', type: 'monster', size: 1, pow: 3000, crit: 2, def: 2000, attr: ['竜騎士'], world: 'ドラゴンワールド',
    aura: p => p.field.item && val(p.field.item, 'pow') >= 7000 ? {crit: 1} : null,
    text: ['■君が攻撃力7000以上の《武器》を装備しているなら、このカードの打撃力を＋１する！！']});
  def('PR/0096', {name: '戦乙女 救済のエイル', type: 'monster', size: 2, pow: 6000, crit: 2, def: 4000, attr: ['アースガルド', '英雄'], world: 'レジェンドワールド', cost: {gauge: 2},
    text: ['■【コールコスト】ゲージ２を払う。', '■このカードが登場した時、君のドロップゾーンのサイズ１以下の《英雄》１枚を【コールコスト】を払って、コールしてよい。'],
    onEnter: async p => {
      const t = await pick(p, 'コールする《英雄》を選ぶ', p.drop.filter(x => x.d.type === 'monster' && isHero(x) && sizeOf(x) <= 1), true);
      if (!t) return;
      const area = await askCallArea(p, t); if (!area) return;
      await call(p, t, area, false, p.drop);
    }});
  def('PR/0098', {name: '煉獄騎士団 トルバドゥール・ドラゴン', type: 'monster', size: 1, pow: 6000, crit: 2, def: 2000, attr: ['武装騎竜', '白竜'], world: 'ダークネスドラゴンワールド', noCenter: true,
    text: ['■このカードはセンターにコールできない。']});
  def('PR/0099', {name: '現れよ、血盟の騎士', type: 'spell', attr: ['ドラゴン', 'ゲット'], world: 'ダークネスドラゴンワールド', cost: {gauge: 2},
    text: ['■【使用コスト】ゲージ２を払う。', '■君の場のカード名に「煉獄騎士団」を含むモンスター１枚を破壊する。破壊したら、君のデッキからカード名に「煉獄騎士団」を含むモンスター１枚までを手札に加え、デッキをシャッフルする。'],
    can: p => monsters(p).some(RK),
    declare: p => pick(p, '破壊する「煉獄騎士団」を選ぶ', monsters(p).filter(RK)),
    play: async (p, c, t) => {
      if (!t) return;
      if (!await destroy(t)) return;
      await searchDeck(p, x => x.d.type === 'monster' && RK(x), '手札に加える「煉獄騎士団」を選ぶ', true);
    }});
  def('PR/0100', {name: 'プリン大好き ドラム', type: 'monster', size: 2, pow: 5000, crit: 2, def: 5000, attr: ['武装騎竜', '赤竜', 'プリン'], world: 'ドラゴンワールド', cost: {gauge: 1},
    aura: p => p.life <= 6 ? {pow: 2000, def: 2000, crit: 1} : null,
    text: ['■【コールコスト】ゲージ１を払う。', '■君のライフが６以下なら、このカードの攻撃力＋2000、防御力＋2000、打撃力＋１！']});
  def('PR/0101', {name: 'バディバディBAAAAAN!!', type: 'spell', counter: true, attr: ['バディ'], world: 'ドラゴンワールド',
    text: ['■【対抗】君の場のバディモンスター全てを、そのターン中、攻撃力＋4000！！'],
    play: async p => { for (const x of monsters(p)) if (isBuddyMonster(p, x)) x.tm.pow = (x.tm.pow || 0) + 4000; }});
  def('PR/0102', {name: 'シャイニーアップ!! 花子', type: 'monster', size: 0, pow: 3000, crit: 1, def: 2000, attr: ['冒険者'], world: 'ダンジョンワールド', cost: {gauge: 1},
    auraAll: (p, x, self) => x !== self && x.d.type === 'monster' ? {pow: 1000, def: 1000} : null,
    text: ['■【コールコスト】ゲージ１を払う。', '■君の場のこのカード以外のモンスターを攻撃力＋1000、防御力＋1000！']});
  def('PR/0103', {name: 'ラウンドシールド・ドラゴン', type: 'monster', size: 1, pow: 3000, crit: 1, def: 3000, attr: ['武装騎竜', '赤竜'], world: 'ドラゴンワールド',
    auraAll: (p, x, self) => x !== self && isArmorD(x) ? {def: 2000} : null,
    text: ['■このカード以外の君の《武装騎竜》のモンスター全てを防御力＋2000する！']});
  def('PR/0104', {name: '魔界海人 フォルネウス', type: 'monster', size: 2, pow: 5000, crit: 2, def: 4000, attr: ['72柱'], world: 'マジックワールド',
    text: ['■“獲ったどー！”このカードが登場した時、君の場のサイズ１の《72柱》１枚を手札に戻してよい。“獲ったどー！”は１ターンに１回だけ使える。'],
    onEnter: async p => {
      if (p.used.forneus === G.turnNo) return;
      const t = await pick(p, '手札に戻すサイズ１の《72柱》を選ぶ', monsters(p).filter(x => x.d.attr.includes('72柱') && sizeOf(x) === 1), true);
      if (!t) return;
      p.used.forneus = G.turnNo; toZone(t, p.hand);
    }});
  def('PR/0105', {name: '狂瀾怒涛 魔海象', type: 'monster', size: 1, pow: 4000, crit: 3, def: 4000, attr: ['髑髏武者', '水'], world: 'カタナワールド', cost: {gauge: 1}, dieAtTurnEnd: true,
    text: ['■【コールコスト】ゲージ１を払う。', '■ターン終了時、このカードを破壊する。']});
  def('PR/0106', {name: '魂の渇きを血で潤して', type: 'spell', attr: ['チャージ', 'ゲット'], world: 'ダークネスドラゴンワールド', cost: {life: 1},
    text: ['■【使用コスト】ライフ１を払う。', '■君のデッキの上から１枚をゲージに置き、君のドロップゾーンの《ダークネスドラゴンワールド》のバディモンスター１枚を手札に加えてよい。'],
    play: async p => {
      chargeTop(p, 1);
      const t = await pick(p, '手札に加えるバディモンスターを選ぶ', p.drop.filter(x => x.d.type === 'monster' && x.d.world === 'ダークネスドラゴンワールド' && x.d.name === p.buddyName), true);
      if (t) addFromDrop(p, [t]);
    }});
  def('PR/0108', {name: '煉獄騎士団 カースファルクス・ドラゴン', type: 'monster', size: 1, pow: 5000, crit: 2, def: 2000, attr: ['武装騎竜', '白竜'], world: 'ダークネスドラゴンワールド',
    callCan: p => new Set(p.drop.filter(RK).map(x => x.d.name)).size >= 3,
    text: ['■君のドロップゾーンにカード名に「煉獄騎士団」を含むカード３種類以上があるならコールできる。', '■このカードが登場した時、相手の場の『設置』を持つ魔法カード１枚を破壊する。'],
    onEnter: async p => {
      const t = await pick(p, '破壊する相手の設置魔法を選ぶ', setSpells(foe(p)), true);
      if (t) await destroy(t);
    }});
  def('PR/0110', {name: '光るぜ！アスモダイ', type: 'monster', size: 1, pow: 5000, crit: 1, def: 1000, attr: ['72柱'], world: 'マジックワールド',
    text: ['■このカードが登場した時、君のドロップゾーンのカード名に「アスモダイ」を含むカードを好きな枚数選び君のデッキに戻してよい。戻したら、デッキをシャッフルする。'],
    onEnter: async p => {
      const c = p.drop.filter(x => x.d.name.includes('アスモダイ'));
      for (;;) {
        const t = await pick(p, 'デッキに戻す「アスモダイ」を選ぶ（キャンセルで終了）', c.filter(x => p.drop.includes(x)), true);
        if (!t) break;
        remove(p.drop, t); p.deck.push(t);
      }
      shuffle(p.deck);
    }});
  def('PR/0111', {name: 'ドラムバンカー・ドラゴン “スピニングランス”', type: 'monster', size: 2, pow: 5000, crit: 2, def: 4000, attr: ['武装騎竜', '赤竜'], world: 'ドラゴンワールド', cost: {gauge: 2}, kw: ['貫通'],
    text: ['■【コールコスト】ゲージ２を払う。', '■このカードが相手にダメージを与えた時、相手の場のサイズ１以下のモンスター１枚を破壊する。', '『貫通』'],
    onHit: async p => { const t = await pick(p, '破壊するサイズ１以下のモンスターを選ぶ', monsters(foe(p)).filter(x => sizeOf(x) <= 1), true); if (t) await destroy(t); }});
  def('PR/0112', {name: '煉獄騎士団 イレイザーハンド・ドラゴン', type: 'monster', size: 1, pow: 4000, crit: 1, def: 3000, attr: ['武装騎竜', '白竜'], world: 'ダークネスドラゴンワールド',
    text: ['■【起動】“アナザーハンド”君の場のこのカード以外のカード名に「煉獄騎士団」を含むカード１枚を破壊する。破壊したら、相手は手札１枚を選んで捨てる。“アナザーハンド”は１ターンに１回だけ使える。'],
    acts: (p, c) => p.used[c.uid] !== G.turnNo && fieldCards(p).some(x => x !== c && RK(x)) ? [{
      label: '【起動】煉獄騎士団を破壊して相手に捨てさせる',
      declare: p => pick(p, '破壊する「煉獄騎士団」を選ぶ', fieldCards(p).filter(x => x !== c && RK(x))),
      value: async (p, c, t) => {
        if (!t) return;
        p.used[c.uid] = G.turnNo;
        if (!await destroy(t)) return;
        const o = foe(p); if (!o.hand.length) return;
        const x = await pick(o, '捨てる手札を選ぶ', o.hand); if (x) await discardHand(o, x);
      }}] : []});
  def('PR/0113', {name: 'ゴルクラッシュ･ドラゴン', type: 'monster', size: 2, pow: 4000, crit: 3, def: 4000, attr: ['武装騎竜', '赤竜'], world: 'ドラゴンワールド', cost: {gauge: 2},
    text: ['■【コールコスト】ゲージ２を払う。', '■このカードが相手にダメージを与えた時、手札２枚を捨ててよい。捨てたら、相手にこのカードの打撃力分ダメージ！！この能力は１ターンに１回だけ使える。'],
    onHit: async (p, c) => {
      if (p.used.golcrash === G.turnNo || p.hand.length < 2) return;
      if (!await ask(p, `${c.d.name}：手札２枚を捨てて打撃力分ダメージ？`, [{label: '捨てる', value: true}, {label: '捨てない', value: false}], false, c)) return;
      p.used.golcrash = G.turnNo;
      for (let k = 0; k < 2; k++) { const x = await pick(p, '捨てる手札を選ぶ', p.hand); if (x) await discardHand(p, x); }
      await damage(foe(p), val(c, 'crit'));
    }});
  def('PR/0114', {name: 'バトルウィザード ザ・エース', type: 'monster', size: 0, pow: 2000, crit: 1, def: 2000, attr: ['魔術師'], world: 'マジックワールド',
    text: ['■このカードが手札から捨てられた時、ライフ１を払ってよい。払ったら、カード１枚を引く。'],
    onDiscard: async (p, c) => {
      if (p.life <= 1 || !p.drop.includes(c)) return;
      if (!await ask(p, `${c.d.name}：ライフ１を払って1枚引く？`, [{label: '払う', value: true}, {label: '払わない', value: false}], false, c)) return;
      payLife(p, 1); draw(p, 1);
    }});
  def('PR/0115', {name: '煉獄騎士団 アングリーハンド・ドラゴン', type: 'monster', size: 1, pow: 3000, crit: 2, def: 2000, attr: ['武装騎竜', '白竜'], world: 'ダークネスドラゴンワールド',
    text: ['■このカードがモンスターの効果で破壊された時、相手の場のアイテム１枚を選び、ゲージ１を払ってよい。払ったら、選んだアイテムを破壊する。'],
    onDestroyedByEffect: async p => {
      const w = foe(p).field.item; if (!w || p.gauge.length < 1) return;
      if (!await ask(p, 'ゲージ１を払って相手のアイテムを破壊する？', [{label: '払う', value: true}, {label: '払わない', value: false}])) return;
      await pay(p, {gauge: 1}); if (areaOf(w)) await destroy(w);
    }});
  def('PR/0123', {name: '爆熱騎竜 リヴォル・バースト', type: 'monster', size: 3, pow: 6000, crit: 3, def: 6000, attr: ['武装騎竜', '赤竜'], world: 'ドラゴンワールド', cost: {gauge: 3},
    aura: p => p.field.item ? {crit: 1, kw: ['貫通']} : null,
    text: ['■【コールコスト】ゲージ３を払う。', '■君の場にアイテムがあるなら、このカードの打撃力を＋１し、このカードは『貫通』を得る！！']});
  def('PR/0127', {name: '朽ち果てぬ骸 ソルダリオン', type: 'monster', size: 1, pow: 4000, crit: 1, def: 2000, attr: ['死', '深淵'], world: 'ダークネスドラゴンワールド', noCenter: true, sneak: true,
    text: ['■このカードはセンターにコールできない。', '■“霊撃”このカードの攻撃で、相手のモンスターを破壊した時、相手にダメージ１。', '■“潜影”このカードは相手のセンターにモンスターがいても、相手を攻撃できる！'],
    onDestroyHit: async p => { await damage(foe(p), 1); }});
  def('PR/0128', {name: '煉獄騎士団 ヴァイキングアクス・ドラゴン', type: 'monster', size: 2, pow: 6000, crit: 3, def: 1000, attr: ['武装騎竜', '白竜'], world: 'ダークネスドラゴンワールド', cost: {gauge: 1},
    auraAll: (p, x) => x.d.type === 'item' && x.d.attr.includes('武器') ? {crit: 1} : null,
    text: ['■【コールコスト】ゲージ１を払う。', '■君の場の《武器》の打撃力＋１！']});
  def('PR/0130', {name: '煉獄騎士団 ウチガタナ・ドラゴン', type: 'monster', size: 1, pow: 3000, crit: 1, def: 3000, attr: ['武装騎竜', '白竜'], world: 'ダークネスドラゴンワールド',
    text: ['■【起動】ゲージ１を払う。払ったら、そのターン中、場のカード１枚の防御力を、－2000する！'],
    acts: (p, c) => p.gauge.length ? [{
      label: '【起動】ゲージ１で防御力－2000',
      declare: p => pick(p, '防御力を－2000する場のカードを選ぶ', allField()),
      pay: p => pay(p, {gauge: 1}),
      value: async (p, c, t) => { if (t) t.tm.def = (t.tm.def || 0) - 2000; }}] : []});
  def('PR/0131', {name: '熱血捜査官 デッカー・ドラム', type: 'monster', size: 2, pow: 5000, crit: 2, def: 5000, attr: ['ヒーロー'], world: 'ヒーローワールド', cost: {gauge: 2},
    text: ['■【コールコスト】ゲージ２を払う。', '■このカードが登場した時、相手の場のアイテム１枚を破壊するか、相手の場のサイズ１以下のモンスター全てを破壊する。'],
    onEnter: async p => {
      const o = foe(p);
      const opts = [];
      if (o.field.item) opts.push({label: 'アイテムを破壊', value: 'item'});
      if (monsters(o).some(x => sizeOf(x) <= 1)) opts.push({label: 'サイズ1以下を全て破壊', value: 'small'});
      if (!opts.length) return;
      const m = await ask(p, 'どちらを使う？', opts);
      if (m === 'item') await destroy(o.field.item);
      else for (const x of [...monsters(o)]) if (areaOf(x) && sizeOf(x) <= 1) await destroy(x);
    }});
  def('PR/0132', {name: '烈火の紅蓮闘士 ドラム', type: 'monster', size: 2, pow: 5000, crit: 3, def: 2000, attr: ['武装騎竜', '赤竜'], world: 'ドラゴンワールド', cost: {gauge: 1},
    text: ['■【コールコスト】ゲージ１を払う。', '■このカードが登場した時、君がアイテムを装備していないなら、君のドロップゾーンの、カード名に「拳」を含むアイテム１枚を【装備コスト】を払って装備してよい。'],
    onEnter: async p => {
      if (p.field.item) return;
      const t = await pick(p, '装備する「拳」のアイテムを選ぶ', p.drop.filter(hasFist), true);
      if (!t) return;
      remove(p.drop, t); p.hand.push(t); await equip(p, t);
    }});
  def('PR/0133', {name: '光速特急 エクスブレイザー', type: 'monster', size: 2, pow: 6000, crit: 2, def: 3000, attr: ['ブレイブマシン'], world: 'ヒーローワールド', cost: {gauge: 1}, ride: true, rideCost: {gauge: 1},
    text: ['■【コールコスト】ゲージ１を払う。', '■このカードの攻撃で相手にダメージを与えた時、ライフ１を払ってよい。払ったら、相手にダメージ２！！', '『搭乗』〔ゲージ１を払う〕'],
    onHit: async (p, c) => {
      if (p.life <= 1) return;
      if (!await ask(p, `${c.d.name}：ライフ１を払って2ダメージ？`, [{label: '払う', value: true}, {label: '払わない', value: false}], false, c)) return;
      payLife(p, 1); await damage(foe(p), 2);
    }});
  def('PR/0134', {name: 'RD ドラグショーベル', type: 'monster', size: 2, pow: 5000, crit: 2, def: 5000, attr: ['ヒーロー'], world: 'ヒーローワールド', cost: {gauge: 1},
    text: ['■【コールコスト】ゲージ１を払う。', '■このカードが登場した時、相手の場のサイズ２以下のモンスター１枚を破壊する。君が『変身』しているなら、さらに相手にダメージ１！'],
    onEnter: async p => {
      const t = await pick(p, '破壊するサイズ２以下のモンスターを選ぶ', monsters(foe(p)).filter(x => sizeOf(x) <= 2), true);
      if (t) await destroy(t);
      if (isTransformed(p)) await damage(foe(p), 1);
    }});
  def('PR/0135', {name: 'ここは任せて先に行け！', type: 'spell', set: true, attr: ['強化'], world: 'ヒーローワールド',
    auraAll: (p, x) => (x.d.transform || x.d.ride) ? {pow: 1000, def: 1000} : null,
    text: ['■『設置』（このカードは場に置いて使う）', '■君の場の『変身』か『搭乗』を持つカード全てを、攻撃力＋1000、防御力＋1000する。']});
  def('PR/0136', {name: '三ツ星騎竜 ピザー・ランド “36”', type: 'monster', size: 2, pow: 6000, crit: 2, def: 4000, attr: ['武装騎竜'], world: 'ドラゴンワールド',
    text: ['■【対抗】【起動】相手のターン中、ゲージ１を払ってよい。払ったら、手札のこのカードをコールする。'],
    handCounter: {
      label: 'ゲージ１で手札からコール',
      can: p => G.turn !== p.i && p.gauge.length >= 1,
      pay: async (p, c) => { remove(p.hand, c); await pay(p, {gauge: 1}); },
      run: async (p, c) => { const area = await askCallArea(p, c); if (area) await call(p, c, area, false, p.hand, {free: true}); }}});
  def('PR/0147', {name: '紅蓮闘士 ヘビーインパクト・ドラゴン', type: 'monster', size: 2, pow: 4000, crit: 2, def: 4000, attr: ['武装騎竜', '赤竜'], world: 'ドラゴンワールド',
    text: ['■このカードがカード名に「拳」を含むアイテムと連携攻撃した時、相手の場のカード１枚を破壊する！'],
    onAttack: async (p, c, atk) => {
      if (atk.length < 2 || !atk.some(x => x !== c && hasFist(x))) return;
      const t = await pick(p, '破壊する相手の場のカードを選ぶ', fieldCards(foe(p)), true);
      if (t) await destroy(t);
    }});
  def('PR/0149', {name: '喧嘩竜等', type: 'spell', once: true, attr: ['怒羅魂頭'], world: 'エンシェントワールド', cost: {life: 1},
    text: ['■【使用コスト】君の手札のサイズ３のモンスター１枚を捨て、ライフ１を払う。', '■カード２枚を引く。「喧嘩竜等」は１ターンに１回だけ使える。'],
    can: p => G.phase === 'main' && p.life > 1 && p.hand.some(x => x.d.type === 'monster' && sizeOf(x) === 3),
    play: async p => {
      const x = await pick(p, '捨てるサイズ３のモンスターを選ぶ', p.hand.filter(y => y.d.type === 'monster' && sizeOf(y) === 3));
      if (x) await discardHand(p, x);
      draw(p, 2);
    }});
  def('PR/0150', {name: 'ペルセウス・アルゴル', type: 'monster', size: 0, pow: 2000, crit: 1, def: 2000, attr: ['オリンピア', '星'], world: 'レジェンドワールド',
    text: ['■このカードが場か手札からドロップゾーンに置かれた時、相手のゲージ１枚をドロップゾーンに置く。'],
    onDiscard: async p => { const g = foe(p).gauge.pop(); if (g) foe(p).drop.push(g); },
    onDestroyedAny: async p => { const g = foe(p).gauge.pop(); if (g) foe(p).drop.push(g); }});
  def('PR/0151', {name: 'RD フォースアームズ', type: 'monster', size: 3, pow: 8000, crit: 2, def: 7000, attr: ['ヒーロー'], world: 'ヒーローワールド', cost: {gauge: 3}, kw: ['2回攻撃', 'ソウルガード'],
    text: ['■【コールコスト】ゲージ３を払う。', '■【起動】君のドロップゾーンの《ヒーロー》１枚をこのカードのソウルに入れる。この能力は１ターンに１回だけ使える。', '『２回攻撃』『ソウルガード』'],
    acts: (p, c) => p.used[c.uid] !== G.turnNo && p.drop.some(isHeroAttr) ? [{
      label: '【起動】ドロップの《ヒーロー》をソウルへ',
      declare: p => pick(p, 'ソウルに入れる《ヒーロー》を選ぶ', p.drop.filter(isHeroAttr)),
      value: async (p, c, t) => { if (!t) return; p.used[c.uid] = G.turnNo; remove(p.drop, t); c.soul.push(t); }}] : []});
  def('PR/0152', {name: '紅蓮闘士 イグナイテッド・ドラゴン', type: 'monster', size: 1, pow: 3000, crit: 2, def: 1000, attr: ['武装騎竜', '赤竜'], world: 'ドラゴンワールド',
    aura: p => hasFist(p.field.item) ? {crit: 1} : null,
    text: ['■君がカード名に「拳」を含むカードを装備しているなら、このカードの打撃力＋１！']});
  def('PR/0153', {name: 'アーマナイト・リトルドレイク', type: 'monster', size: 0, pow: 2000, crit: 1, def: 1000, attr: ['アーマナイト'], world: 'デンジャーワールド',
    text: ['■このカードが登場した時、君の手札１枚を捨ててよい。捨てたら、君のドロップゾーンのカード１枚を君の場のカードのソウルに入れてよい。'],
    onEnter: async p => {
      if (!p.hand.length) return;
      // 公式Q635：入れるドロップのカードは能力の発動時に選ぶ。捨てた手札は対象にできない
      const pool = [...p.drop];
      const d = await pick(p, '捨てる手札を選ぶ', p.hand, true);
      if (!d) return;
      await discardHand(p, d);
      const hosts = fieldCards(p); if (!hosts.length || !pool.length) return;
      const card = await pick(p, 'ソウルに入れるドロップのカードを選ぶ', pool, true);
      if (!card) return;
      const h = await pick(p, 'ソウルに入れるカードを選ぶ', hosts);
      if (!h) return;
      remove(p.drop, card); h.soul.push(card);
    }});
  def('PR/0154', {name: '我道竜王 オニストリート', type: 'monster', size: 3, pow: 7000, crit: 3, def: 7000, attr: ['怒羅魂頭'], world: 'エンシェントワールド', lifelink: 2, redirectAttack: true,
    text: ['■相手のカードが攻撃した時、その対象をこのモンスターに変更する。', '『ライフリンク２』（このカードが場から離れた時、君はライフリンクの数値分のダメージを受ける）']});
  def('PR/0155', {name: '女王 カシオペア', type: 'monster', size: 1, pow: 2000, crit: 2, def: 2000, attr: ['オリンピア', '星'], world: 'レジェンドワールド',
    text: ['■【起動】“プレアデスの右手”ゲージ２を払い、このカードをドロップゾーンに置く。そうしたら、君のドロップゾーンのサイズ２以下の《星》２枚までを【コールコスト】を払ってコールする。「プレアデスの右手」は１ターンに１回だけ使える。'],
    acts: (p, c) => p.used[c.uid] !== G.turnNo && p.gauge.length >= 2 ? [{
      label: aimed(p.drop.some(x => x.d.type === 'monster' && isStar(x) && sizeOf(x) <= 2), '【起動】ゲージ２で《星》を2枚までコール'),
      // 公式Q636：対象は使用宣言時に選ぶ。解決時に自分がドロップに置かれても、その自分は選べない
      declare: async (p, c) => {
        const out = [];
        for (let k = 0; k < 2; k++) {
          const t = await pick(p, 'コールする《星》を選ぶ', p.drop.filter(x => x !== c && x.d.type === 'monster' && isStar(x) && sizeOf(x) <= 2 && !out.includes(x)), true);
          if (!t) break;
          out.push(t);
        }
        return out;
      },
      value: async (p, c, list) => {
        p.used[c.uid] = G.turnNo;
        await pay(p, {gauge: 2}); toDrop(c);
        for (const t of list || []) {
          if (!p.drop.includes(t)) continue;
          const area = await askCallArea(p, t); if (!area) break;
          await call(p, t, area, false, p.drop);
        }
      }}] : []});
  def('PR/0156', {name: 'RD メタモルエフェクト', type: 'monster', size: 1, pow: 4000, crit: 2, def: 2000, attr: ['ヒーロー'], world: 'ヒーローワールド',
    text: ['■【起動】ゲージ１を払う。払ったら、君のデッキからモンスター１枚までをドロップゾーンに置き、デッキをシャッフルする。そのターン中、場のこのカードはドロップゾーンに置いたカードと同じカード名としても扱う。この能力は１ターンに１回だけ使える。'],
    acts: (p, c) => p.used[c.uid] !== G.turnNo && p.gauge.length ? [{
      label: aimed(p.deck.some(x => x.d.type === 'monster'), '【起動】ゲージ１でデッキのモンスターを落として名前を借りる'),
      declare: p => pick(p, 'ドロップに置くモンスターを選ぶ', p.deck.filter(x => x.d.type === 'monster')),
      pay: p => pay(p, {gauge: 1}),
      value: async (p, c, t) => {
        p.used[c.uid] = G.turnNo;
        if (!t) { shuffle(p.deck); return; }
        remove(p.deck, t); p.drop.push(t); shuffle(p.deck);
        c.originalName = c.d.name; c.d = {...c.d, name: t.d.name}; c.aliasUntil = G.turnNo;
        log(`${c.originalName} は ${t.d.name} としても扱う`);
      }}] : []});
  def('PR/0157', {name: 'こんな事もあろうかと…', type: 'spell', once: true, attr: ['強化'], world: 'ヒーローワールド', cost: {gauge: 1},
    text: ['■【使用コスト】ゲージ１を払う。', '■君のドロップゾーンの『変身』を持つカード１枚を『変身』コストを払って、『変身』する。「こんな事もあろうかと…」は１ターンに１回だけ使える。'],
    can: p => G.phase === 'main' && p.drop.some(x => x.d.transform),
    declare: p => pick(p, '変身させるカードを選ぶ', p.drop.filter(x => x.d.transform)),
    play: async (p, c, t) => { if (t) await transformFromDrop(p, t); }});
  def('PR/0158', {name: '紅蓮闘士 ロックバンカー・ドラゴン', type: 'monster', size: 1, pow: 4000, crit: 2, def: 1000, attr: ['武装騎竜', '赤竜'], world: 'ドラゴンワールド',
    text: ['■このカードが登場した時、君がカード名に「拳」を含むカードを装備しているなら、君のデッキの上から１枚をゲージに置く。'],
    onEnter: async p => { if (hasFist(p.field.item)) chargeTop(p, 1); }});
  def('PR/0159', {name: '炎装機 ダイナマイザー', type: 'monster', size: 2, pow: 5000, crit: 1, def: 3000, attr: ['ブレイブマシン'], world: 'ヒーローワールド', cost: {gauge: 1}, kw: ['2回攻撃'], ride: true, rideCost: {gauge: 2},
    text: ['■【コールコスト】ゲージ１を払う。', '『搭乗』〔ゲージ２を払う〕', '『２回攻撃』']});
  def('PR/0160', {name: 'ドラムバンカー・ドラゴン “ファーザー”', type: 'monster', size: 2, pow: 7000, crit: 2, def: 4000, attr: ['武装騎竜', '赤竜'], world: 'ドラゴンワールド',
    aura: p => ({pow: (p.field.item ? 3000 : 0) + (foe(p).isChild ? 10000 : 0)}),
    text: ['■君の場にアイテムがあるなら、このカードの攻撃力＋3000！さらに！相手が！!君の子供なら！このカードの攻撃力＋10000！']});
  def('PR/0161', {name: 'RD セブンレンジャー', type: 'monster', size: 2, pow: 5000, crit: 2, def: 5000, attr: ['ヒーロー'], world: 'ヒーローワールド', cost: {gauge: 1},
    text: ['■【コールコスト】ゲージ１を払う。', '■君の場の《ヒーロー》の攻撃で相手のモンスターを破壊した時、相手の場の魔法１枚をドロップゾーンに置く。'],
    onFellowDestroyHit: async p => { const t = await pick(p, 'ドロップに置く相手の魔法を選ぶ', setSpells(foe(p)), true); if (t) toDrop(t); }});
  def('PR/0162', {name: 'Buddy Lights', type: 'spell', attr: ['バディ'], world: 'スタードラゴンワールド',
    text: ['■君のライフを＋２する。さらに、君の場にカード名に「ジャックナイフ」を含むカードがあるなら、君のデッキの上から１枚をゲージに置く。'],
    play: async p => { heal(p, 2); if (fieldCards(p).some(x => x.d.name.includes('ジャックナイフ'))) chargeTop(p, 1); }});
  def('PR/0163', {name: 'たこ焼大好き 牙王', type: 'monster', size: 1, pow: 3000, crit: 2, def: 2000, attr: ['太陽', 'たこ焼'], world: 'ドラゴンワールド',
    text: ['■このカードが登場した時か攻撃した時、君の場に「たこ焼大好き ドラム」がいるなら、君のデッキの上から１枚をゲージに置く。'],
    onEnter: async p => { if (fieldCards(p).some(x => x.d.name === 'たこ焼大好き ドラム')) chargeTop(p, 1); },
    onAttack: async p => { if (fieldCards(p).some(x => x.d.name === 'たこ焼大好き ドラム')) chargeTop(p, 1); }});
  def('PR/0164', {name: 'たこ焼大好き ドラム', type: 'monster', size: 2, pow: 5000, crit: 2, def: 3000, attr: ['武装騎竜', '赤竜', 'たこ焼'], world: 'ドラゴンワールド',
    cost: {soul: {from: 'hand', max: 1}}, kw: ['ソウルガード'], callCan: p => p.hand.length > 0,
    text: ['■【コールコスト】君の手札１枚をこのカードのソウルに入れる。', '■このカードが登場した時か攻撃した時、君の場に「たこ焼大好き 牙王」がいるなら、そのターン中、このカードの打撃力＋１！', '『ソウルガード』'],
    onEnter: async (p, c) => { if (fieldCards(p).some(x => x.id === 'PR/0163')) c.tm.crit = (c.tm.crit || 0) + 1; },
    onAttack: async (p, c) => { if (fieldCards(p).some(x => x.id === 'PR/0163')) c.tm.crit = (c.tm.crit || 0) + 1; }});
  def('PR/0165', {name: 'GL シルバリア', type: 'monster', size: 1, pow: 2000, crit: 2, def: 2000, attr: ['ヒーロー', 'ブレイブマシン'], world: 'ヒーローワールド', cost: {gauge: 1},
    text: ['■【コールコスト】ゲージ１を払う。', '■このカードが登場した時、君が『変身』しているなら、カード１枚を引く。'],
    onEnter: async p => { if (isTransformed(p)) draw(p, 1); }});
  def('PR/0166', {name: '想刻騎竜 メモリー・グレイブ', type: 'monster', size: 2, pow: 5000, crit: 2, def: 5000, attr: ['武装騎竜'], world: 'ドラゴンワールド', cost: {gauge: 2},
    text: ['■【コールコスト】ゲージ２を払う。', '■“メモリー・リコール”このカードが登場した時、君のデッキの１番下のカード１枚を手札に加える。「メモリー・リコール」は１ターンに１回だけ発動する。'],
    onEnter: async p => {
      if (p.used.memory === G.turnNo || !p.deck.length) return;
      p.used.memory = G.turnNo;
      const t = p.deck.pop(); p.hand.push(t); log(`${t.d.name} をデッキの下から手札に加えた`);
    }});
  def('PR/0168', {name: '堕威万竜王 エバーロック', type: 'monster', size: 3, pow: 6000, crit: 3, def: 6000, attr: ['怒羅魂頭'], world: 'エンシェントワールド', lifelink: 2, redirectAttack: true, cost: {gauge: 1},
    aura: p => monsters(p).length && monsters(foe(p)).length ? {pow: 2000, def: 2000} : null,

    effectImmuneBoth: true,
    text: ['■【コールコスト】ゲージ１を払う。', '■相手のカードが攻撃した時、その対象をこのモンスターに変更する。', '■君と相手の場にモンスター１枚ずつがいるなら、このカードの攻撃力＋2000、防御力＋2000し、このカードは効果で破壊されない。', '『ライフリンク２』']});
  def('PR/0169', {name: 'アーマナイト・ベヒーモス', type: 'monster', size: 2, pow: 6000, crit: 2, def: 4000, attr: ['アーマナイト'], world: 'デンジャーワールド',
    text: ['【起動】このカードを【レスト】してよい。【レスト】したら、相手の場のサイズ２以下のモンスター１枚を破壊する。'],
    acts: (p, c) => !c.rest ? [{
      label: aimed(monsters(foe(p)).some(x => sizeOf(x) <= 2), '【起動】レストしてサイズ2以下を破壊'),
      declare: p => pick(p, '破壊するサイズ２以下のモンスターを選ぶ', monsters(foe(p)).filter(x => sizeOf(x) <= 2)),
      value: async (p, c, t) => { if (c.rest) return; c.rest = true; if (t) await destroy(t); }}] : []});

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
    when: {onEnter: (p, c) => fieldCards(p).some(x => x !== c && TK(x))},
    onEnter: async (p, c) => { if (fieldCards(p).some(x => x !== c && TK(x))) draw(p, 1); }});
  def('BT03/0047', {name: 'タックソード・ドラゴン', type: 'monster', size: 1, pow: 5000, crit: 1, def: 2000, attr: ['武装騎竜', '青竜'], kw: ['貫通'], text: ['『貫通』（このカードの攻撃で相手センターのモンスターを破壊したら、相手にも打撃力分ダメージを与える）']});
  def('BT03/0080', {name: '迅雷騎士団 ブロードソード・ドラゴン', type: 'monster', size: 1, pow: 5000, crit: 2, def: 3000, attr: ['武装騎竜', '青竜'], noCenter: true,
    text: ['■このカードはセンターにコールできない。']});
  def('BT01/0024', {name: 'ドラゴンシールド 青竜の盾', type: 'spell', counter: true, attr: ['青竜', '防御'],
    text: ['■相手のターンの攻撃中、君のセンターにモンスターがいないなら使える。', '■【対抗】その攻撃を無効化し、君のデッキの上から１枚をゲージに置く。'],
    can: p => foeAttacking(p) && !p.field.center,
    play: async p => { if (!shieldBlocked()) G.battle.nullified = true; chargeTop(p, 1); }});
  def('BT01/0079', {name: 'ドラゴニック・シュート', type: 'spell', counter: true, attr: ['青竜'],
    text: ['■【対抗】場の攻撃力3000以下のモンスター１枚を破壊する。'],
    can: () => allMonsters().some(c => val(c, 'pow') <= 3000),
    declare: p => pick(p, '破壊するモンスターを選ぶ', allMonsters().filter(c => val(c, 'pow') <= 3000)),
    play: async (p, c, t) => destroy(t)});
  def('BT02/0079', {name: 'ドラゴ・ボンド', type: 'spell', counter: true, attr: ['金竜'],
    text: ['■君のセンターにモンスターがいないなら使える。', '■【対抗】君の場のモンスター１枚を選ぶ。そのターン中、次にそのモンスターが破壊される場合、君のライフを＋２し、そのモンスターを場に残せる。'],
    can: p => !p.field.center && monsters(p).length > 0,
    ...stayOnce('守るモンスターを選ぶ', {heal: 2, may: true})});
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
    when: {onAttack: (p, c, atk) => atk.some(x => x !== c && x.d.type === 'monster' && x.d.name === p.buddyName)},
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
    when: {onAttack: (p, c, atk, target) => target !== 'fighter' && areaOf(target) === 'center'},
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
    when: {onAttack: (p, c, atk) => p.used[c.uid] !== G.turnNo && atk.some(x => x !== c && isAdv(x))},
    onAttack: {
      declare: (p, c, atk) => {
        if (p.used[c.uid] === G.turnNo || !atk.some(x => x !== c && isAdv(x))) return null;
        return pick(p, '“デフ、リリック！”『２回攻撃』を与えるカードを選ぶ', [...atk.filter(x => x !== c), c].filter(areaOf));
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
    when: {onOtherSet: (p, self, other) => isMission(other)},
    onOtherSet: async (p, self, other) => {
      if (!isMission(other)) return;
      log('パーティ結成！ 達成'); heal(p, 1);
      await searchDeck(p, isAdv, '手札に加える《冒険者》を選ぶ');
      toDrop(self);
    }});
  def('TD04/0016', {name: 'ミッションカード “モンスター討伐！”', type: 'spell', set: true, soulFaceDown: true, attr: ['ドロー'], cost: {gauge: 1},
    text: ['『設置』（このカードは場に置いて使う）', '■【使用コスト】ゲージ１を払う。', '■君の《冒険者》の攻撃で、相手のモンスターを破壊した時、君のデッキの上から１枚を、裏向きでこのカードのソウルに入れる。', '■このカードのソウルが２枚以上になった時、このカードのソウル全てを手札に加え、このカードをドロップゾーンに置く。', '■「ミッションカード “モンスター討伐！”」は君の場に１枚だけ『設置』できる。'],
    can: (p, c) => !p.sets.some(x => x.id === c.id),
    when: {onFoeKilled: p => p.deck.length > 0},
    onFoeKilled: async (p, self) => {
      if (!p.deck.length) return;
      self.soul.push(p.deck.shift()); log(`モンスター討伐！（${self.soul.length}/2）`);
      if (self.soul.length >= 2) { log('モンスター討伐！ 達成'); p.hand.push(...self.soul.splice(0)); toDrop(self); }
    }});
  def('BT03/0041', {name: 'コンティニュー！', type: 'spell', attr: ['冒険者', 'Dエネミー'], cost: {gauge: 1},
    text: ['■【使用コスト】ゲージ１を払う。', '■君のドロップのサイズ２以下の《冒険者》と《Dエネミー》１枚ずつを、【コールコスト】を払ってコールする。'],
    // legacyCont: 学習時の版と同じく、対象がなければ選択肢に出さない（学習したNNに見せる盤面だけで使う）
    can: p => !legacyCont || (p.drop.some(x => x.d.type === 'monster' && sizeOf(x) <= 2 && isAdv(x)) && p.drop.some(x => x.d.type === 'monster' && sizeOf(x) <= 2 && isEnemy(x))),
    // 両方がドロップにないと、使えてもコールはできない（公式Q251。対象がなくても使えるのは公式Q178と同じ）
    declare: async p => {
      const out = {}, ok = f => p.drop.some(x => x.d.type === 'monster' && sizeOf(x) <= 2 && f(x));
      if (!ok(isAdv) || !ok(isEnemy)) return out;
      for (const [f, t] of [[isAdv, '《冒険者》'], [isEnemy, '《Dエネミー》']])
        out[t] = await pick(p, `コールする${t}を選ぶ`, p.drop.filter(x => x.d.type === 'monster' && sizeOf(x) <= 2 && f(x) && canPay(p, x.d.cost)));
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
        G.setDrops.push([p, self]);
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
    handAct: {label: '【起動】魔風撃（捨ててアイテムか魔法を破壊）', can: p => size3(p) && p.gauge.length >= 1, target: () => allField().some(x => x.d.type !== 'monster'), recheckSize3: true,
      pay: async (p, c) => { remove(p.hand, c); p.drop.push(c); await pay(p, {gauge: 1}); },
      declare: p => pick(p, '破壊するアイテムか魔法を選ぶ', allField().filter(x => x.d.type !== 'monster')),
      run: async (p, c, t) => { log('魔風撃！'); if (t) await destroy(t); }}});
  def('EB01/0038', {name: '氷竜王 グラキエス', type: 'monster', size: 2, pow: 3000, crit: 3, def: 4000, attr: ['ドラゴンロード', '水'], lifelink: 1,
    text: ['■【対抗】【起動】“氷結弾”相手のターンの攻撃中、君の場にサイズ３のモンスターがいるなら、手札のこのカードを捨て、ライフ１を払ってよい。そうしたら、その攻撃を無効化する。', '『ライフリンク１』'],
    handCounter: {label: '氷結弾（捨てて攻撃を無効化）', can: p => foeAttacking(p) && size3(p) && p.life > 1, recheckSize3: true,
      pay: async (p, c) => { remove(p.hand, c); p.drop.push(c); payLife(p, 1); },
      run: async () => { if (G.battle) { G.battle.nullified = true; log('氷結弾！'); } }}});
  def('PR/0050', {name: '偽りの邪竜 デモニカ', type: 'monster', size: 2, pow: 5000, crit: 2, def: 4000, attr: ['ドラゴンロード'], lifelink: 1,
    text: ['■【対抗】【起動】相手が魔法を使った時、君の場にサイズ３のモンスターがいるなら、手札のこのカードを捨て、ゲージ２を払い、ライフ１を払ってよい。そうしたら、相手が使ったその魔法を無効化する。', '『ライフリンク１』'],
    handCounter: {label: '魔法を無効化（捨ててゲージ２とライフ１）', can: p => !!G.resp && G.resp.spell && G.resp.by === foe(p) && size3(p) && p.gauge.length >= 2 && p.life > 1,
      pay: async (p, c) => { remove(p.hand, c); p.drop.push(c); await pay(p, {gauge: 2}); payLife(p, 1); },
      run: async (p, c) => {
        if (!size3(p)) { if (p.drop.includes(c)) { remove(p.drop, c); c.known = true; p.hand.push(c); } return; }
        G.resp.nullified = true; log(`${p.name}：デモニカで魔法を無効化`);
      }}});
  def('EB01/0005', {name: '幸いの竜 フォーボルカ', type: 'monster', size: 1, pow: 4000, crit: 0, def: 5000, attr: ['ドラゴンロード', '光'], lifelink: 1,
    text: ['■【起動】君の場にサイズ３のモンスターがいるなら、手札のこのカードを捨ててよい。捨てたら、君のデッキの上から２枚をゲージに置く。', '『ライフリンク１』'],
    handAct: {label: '【起動】捨ててデッキの上から２枚をゲージへ', can: size3, recheckSize3: true,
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
    handAct: {label: '【起動】アースエナジー（捨ててライフ＋２）', can: size3, recheckSize3: true,
      pay: async (p, c) => { remove(p.hand, c); p.drop.push(c); },
      run: async p => { heal(p, 2); log('アースエナジー！'); }}});
  def('EB01/0046', {name: '同床竜夢', type: 'spell', attr: ['ドラゴン', '回復'],
    text: ['■君のライフを＋３する。'],
    play: async p => heal(p, 3)});
  def('PR/0046', {name: '逆鱗', type: 'spell', counter: true, attr: ['ドラゴン'], cost: {life: 1, gauge: 1},
    text: ['■【使用コスト】ゲージ１を払い、ライフ１を払う。', '■【対抗】君の場のモンスター１枚を選ぶ。そのターン中、次にそのモンスターが破壊される場合、そのモンスターを場に残し、そのターン中、『反撃』を与える。'],
    can: p => monsters(p).length > 0,
    ...stayOnce('選ぶモンスター', {kw: '反撃'})});
  def('PR/0052', {name: '大器竜成', type: 'spell', attr: ['ドラゴン'], cost: {life: 2},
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
    when: {onHit: p => p.gauge.length > 0},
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
  def('PR/0031', {name: 'ドラゴウィザード メディウム', type: 'monster', size: 1, pow: 1000, crit: 2, def: 3000, attr: ['魔術師'],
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
    // 公式Q131：フラッグ外ワールドのカードは情報を失うので《魔術師》として数えない
    can: p => new Set(p.drop.filter(c => isWiz(c) && inFlag(p, c)).map(c => c.d.name)).size >= 6,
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
    when: {onEnter: (p, c) => p.hand.some(x => x !== c)},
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
    when: {onEnter: p => p.drop.some(x => inFlag(p, x) && x.d.name.includes('アスモダイ'))},
    onEnter: async p => {
      if (p.drop.some(x => inFlag(p, x) && x.d.name.includes('アスモダイ'))) { heal(p, 1); log('遊ぶぜ！アスモダイ：ライフ＋１'); }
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
        // 公式Q463：この能力のコールでもバディコールできる（call が聞く）
        p.hand.push(c); c.rest = false;
        await call(p, c, 'center', false, p.hand, {free: true, noRespond: true});
        const m = p.field.center;
        if (!G.battle || !m || m.d.name !== c.d.name) return;
        G.battle.target = m;
        log(`${c.d.name} が攻撃の対象になった`);
      }},
    when: {onDestroyedAny: (p, c) => p.life > 1 && p.drop.includes(c)},
    onDestroyedAny: async (p, c) => {
      if (p.life <= 1 || !p.drop.includes(c)) return;
      if (!await ask(p, `${c.d.name}：ライフ１を払って手札に戻しますか？`,
        [{label: '戻す', value: true}, {label: '戻さない', value: false}], false, c)) return;
      payLife(p, 1);
      if (!p.drop.includes(c) || G.over) return;
      remove(p.drop, c); c.known = true; p.hand.push(c);
      log(`${p.name}：${c.d.name} を手札に戻した`);
    }});
  def('BT01/0082', {name: '堕天使 パイモン', type: 'monster', size: 1, pow: 4000, crit: 2, def: 1000, attr: ['72柱']});
  def('BT01/0029', {name: '悪魔医師 ブエル', type: 'monster', size: 1, pow: 1000, crit: 1, def: 3000, attr: ['72柱'],
    text: ['■“来たりて去る”このカードが登場した時、君のデッキの上から１枚をゲージに置いてよい。置いたら、相手のターン終了時、このカードを破壊する。'],
    when: {onEnter: p => p.deck.length > 0},
    onEnter: async (p, c) => {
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
    can: foeAttacking,  // 連携攻撃にも使えるが、無効化しない（呪い氷鏡のQ182と同じ。Q41）
    play: async () => { if (soloAttack() && !shieldBlocked()) { G.battle.nullified = true; log('ソロモンの盾！'); } }});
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
        const area = await askCallArea(p, x, list.slice(list.indexOf(x)));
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
    // 公式Q43：コストで払ったゲージもドロップに置かれた後に選ぶ
    can: p => G.phase === 'main',
    play: async p => {
      const g = {};
      for (const x of p.drop) if (is72(x)) (g[x.d.name] || (g[x.d.name] = [])).push(x);
      const ok = Object.entries(g).filter(([, v]) => v.length >= 2);
      if (!ok.length) return;
      const name = await ask(p, '手札に加える《72柱》を選ぶ（同じ名前２枚）',
        ok.map(([n, v]) => ({label: `${n} ×２`, value: n, card: cardView(v[0])})), true);
      if (name) addFromDrop(p, p.drop.filter(x => x.d.name === name).slice(0, 2));
    }});
  // サイズ2軸ソロモン（令和のバディファイトのデッキ紹介から）
  def('BT02/0012', {name: '大公爵 アスタロト', type: 'monster', size: 2, pow: 5000, crit: 2, def: 5000, attr: ['72柱'], kw: ['ソウルガード', '2回攻撃'], cost: {gauge: 3}, costDown: true,
    text: ['■【コールコスト】ゲージ３を払い、君の手札の《72柱》２枚までをこのカードのソウルに入れる。', '■君の使う《マジックワールド》の魔法の【使用コスト】に書かれている払うゲージの数値は１少なくなる。', '『ソウルガード』『２回攻撃』'],
    onCall: async (p, c) => {
      // ０〜２枚を選べる（選ばなくてもコールできる。公式Q138）
      for (let k = 0; k < 2; k++) {
        const x = await pick(p, `ソウルに入れる《72柱》を選ぶ（あと${2 - k}枚まで）`, p.hand.filter(is72), true);
        if (!x) break;
        remove(p.hand, x); c.soul.push(x);
      }
    }});
  def('BT05/0031', {name: '悪魔ソムリエ ザガン', type: 'monster', size: 2, pow: 4000, crit: 2, def: 2000, attr: ['72柱', '芸術'], costDown: true,
    text: ['■君の使う《マジックワールド》の魔法の【使用コスト】に書かれている払うゲージの数値は１少なくなる。']});
  def('BT01/0013', {name: '魔界交渉人 グシオン', type: 'monster', size: 2, pow: 3000, crit: 2, def: 3000, attr: ['72柱'],
    text: ['■“ディアボリック交渉術”このカードが登場した時、ゲージ１を払ってよい。払ったら、カード１枚を引く。'],
    when: {onEnter: p => p.gauge.length > 0},
    onEnter: async (p, c) => {
      if (!p.gauge.length) return;
      if (!await ask(p, 'ディアボリック交渉術：ゲージ１を払ってカード１枚を引きますか？',
        [{label: '払う', value: true}, {label: '払わない', value: false}], false, c)) return;
      await pay(p, {gauge: 1}); draw(p, 1);
    }});
  def('BT05/0100', {name: '天空詩人 アモン', type: 'monster', size: 2, pow: 6000, crit: 3, def: 1000, attr: ['72柱', '芸術']});
  def('BT05/0063', {name: '魔界建築士 ガミジン', type: 'monster', size: 1, pow: 5000, crit: 1, def: 1000, attr: ['72柱', '芸術'], cost: {gauge: 1},
    text: ['■【コールコスト】ゲージ１を払う。', '■このカードが登場した時、君のデッキから『設置』を持つ《マジックワールド》の魔法１枚までを手札に加え、デッキをシャッフルする。'],
    onEnter: async p => searchDeck(p, x => x.d.type === 'spell' && x.d.set && x.d.world === 'マジックワールド', '手札に加える『設置』の《マジックワールド》の魔法を選ぶ', true)});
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
  def('BT05/0010', {name: '煉獄騎士団 ガイラムランス・ドラゴン', type: 'monster', size: 2, pow: 6000, crit: 2, def: 2000, attr: ['武装騎竜', '白竜'],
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
  def('BT05/0024', {name: '煉獄騎士団 クロスボウ・ドラゴン', type: 'monster', size: 0, pow: 2000, crit: 1, def: 2000, attr: ['武装騎竜', '白竜'],
    text: ['■君の場にカード名に「煉獄騎士団」を含むカードがあるなら、コールできる。', '■このカードが相手にダメージを与えた時、君のデッキの上から１枚をゲージに置く。'],
    callCan: p => fieldCards(p).some(RK),
    onHit: async p => chargeTop(p, 1)});
  def('PP01/0039', {name: '煉獄騎士団 エヴィルグレイブ・ドラゴン', type: 'monster', size: 1, pow: 3000, crit: 1, def: 3000, attr: ['武装騎竜', '白竜'],
    text: ['■アタックフェイズ中、このカードがモンスターの効果で破壊された時、カード１枚を引く。'],
    onDestroyed: async p => { draw(p, 1); log(`${p.name}：エヴィルグレイブでカードを１枚引いた`); }});
  def('BT05/0118', {name: '煉獄騎士団 シルバースタッフ・ドラゴン', type: 'monster', size: 1, pow: 5000, crit: 1, def: 4000, attr: ['武装騎竜', '白竜']});
  def('BT05/0121', {name: '煉獄騎士団 アイアンゲルド・ドラゴン', type: 'monster', size: 1, pow: 4000, crit: 2, def: 2000, attr: ['武装騎竜', '白竜']});
  def('BT05/0023', {name: '煉獄騎士団 ソードブレイカー・ドラゴン', type: 'monster', size: 1, pow: 3000, crit: 1, def: 1000, attr: ['武装騎竜', '白竜'],
    text: ['■このカードが相手にダメージを与えた時、君のライフが６以下なら、相手の場のアイテム１枚を破壊する。'],
    when: {onHit: p => p.life <= 6 && !!foe(p).field.item},
    onHit: async p => { if (p.life <= 6 && foe(p).field.item) await destroy(foe(p).field.item); }});
  def('BT05/0049', {name: '煉獄騎士団 ナックルダスター・ドラゴン', type: 'monster', size: 0, pow: 2000, crit: 2, def: 1000, attr: ['武装騎竜', '白竜'],
    text: ['■君の場にカード名に「煉獄騎士団」を含むカードがあるなら、コールできる。'],
    callCan: p => fieldCards(p).some(RK)});
  def('BT04/0042', {name: 'アビス・シンフォニア', type: 'spell', attr: ['ドロー', '深淵'], cost: {gauge: 1}, once: true,
    text: ['■君のライフが６以下なら使える。', '■【使用コスト】ゲージ１を払う。', '■カード２枚を引く。「アビス・シンフォニア」は１ターンに１回だけ使える。'],
    can: p => p.life <= 6,
    play: async p => draw(p, 2)});
  def('BT05/0025', {name: '煉獄騎士よ、永遠なれ', type: 'spell', attr: ['ゲット', 'ドラゴン'], cost: {gauge: 1, damage: 1},
    text: ['■【使用コスト】ゲージ１を払い、君にダメージ１。', '■君のドロップゾーンのカード名に「煉獄騎士団」を含むモンスター２枚までを手札に加える。'],
    ...fromDropEffect(c => c.d.type === 'monster' && RK(c), '手札に加える「煉獄騎士団」を選ぶ（２枚まで）', 2)});
  // いま解決している効果の【対抗】のタイミング。カードは can でこれを見て、出るかどうかを自分で決める
  // （kind: 'damage' など、phase: 'before' は解決の前、'after' は解決の後）
  let timing = null;
  // 盾（黒竜の盾・飛竜の盾）を使った対抗のまとまり。別のダメージに効果が残らないよう、使った場面と結びつける
  let shieldSeq = 0;
  // 王剣エクスカリバー：1枚で攻撃しているなら、名前の「盾」を含むカードでは無効化されない
  const shieldBlocked = () => !!G.battle && G.battle.atk.filter(areaOf).length === 1 && !!G.battle.atk.filter(areaOf)[0].d.shieldProof;
  // 文章に「破壊する」効果があるか。「破壊された時」などの誘発文は除く（斬魔障壁 Q297/Q299）
  const dealsDestroyText = text => (Array.isArray(text) ? text : [text]).some(x => {
    const s = String(x || '');
    if (/破壊され|破壊する時/.test(s)) return false;
    return /破壊する|破壊し、/.test(s);
  });
  // 文章に「相手にダメージ」があるか。「ダメージを与えた時」「受けた時」の誘発文は除く
  const dealsDamageText = text => (Array.isArray(text) ? text : [text]).some(x => {
    const s = String(x || '');
    if (/ダメージを(与えた|受けた)時|ダメージを(与える|受ける)たび/.test(s)) return false;
    if (/ダメージは減ら/.test(s)) return false;   // 「このカードのダメージは減らない」は盾で軽減できない
    return /相手.*ダメージ/.test(s);
  });
  def('BT04/0101', {name: 'ドラゴンシールド 黒竜の盾', type: 'spell', counter: true, attr: ['防御', '黒竜'],
    text: ['■君がダメージを受ける時、君のセンターにモンスターがいないなら使える。', '■【対抗】そのダメージを０に減らし、君のライフを＋１する。'],
    // ダメージという効果の解決前の対抗タイミングだけ出る（ほかの対抗と同じく can で判断する）
    can: p => timing && timing.kind === 'damage' && timing.phase === 'before' && timing.p === p && !p.field.center,
    play: async p => { p.damageShield = timing?.token || ++shieldSeq; log(`${p.name}：黒竜の盾`); }});
  def('TD06/0015', {name: 'ミッドナイト・シャドウ', type: 'spell', counter: true, attr: ['死', '防御'],
    text: ['■相手のターンの攻撃中に使える。', '■【対抗】その攻撃が連携攻撃でないなら、無効化する。'],
    can: foeAttacking,
    play: async p => { if (soloAttack()) { G.battle.nullified = true; log(`ミッドナイト・シャドウ！`); } }});
  def('BT04/0041', {name: 'デスグリップ', type: 'spell', counter: true, attr: ['死', '破壊'], cost: {gauge: 1},
    text: ['■【使用コスト】ゲージ１を払う。', '■【対抗】場のサイズ２以下のモンスター１枚を破壊する！！'],
    can: () => allMonsters().some(c => sizeOf(c) <= 2),
    declare: p => pick(p, '破壊するモンスターを選ぶ', allMonsters().filter(c => sizeOf(c) <= 2)),
    play: async (p, c, t) => destroy(t)});
  // 地獄の炎も、生ぬるいは「相手のターン中、君がダメージを受けた時」なので、ダメージという効果の解決後のタイミングで出る
  def('BT05/0082', {name: '地獄の炎も、生ぬるい', type: 'spell', counter: true, attr: ['ドラゴン', 'ドロー'],
    text: ['■相手のターン中、君がダメージを受けた時に使える。', '■【対抗】カード１枚を引く。君の場にカード名に「煉獄騎士団」を含むモンスターがいるなら、さらにカード１枚を引く。'],
    can: p => timing && timing.kind === 'damage' && timing.phase === 'after' && timing.p === p && G.turn !== p.i,
    play: async p => { draw(p, 1); if (monsters(p).some(RK)) draw(p, 1); }});
  def('BT05/0076', {name: '煉獄の炎をその身に宿し', type: 'spell', counter: true, attr: ['ドラゴン', '火力', '防御'], cost: {gauge: 2},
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
  def('BT05/0052', {name: 'その身を砕き、我を支えよ', type: 'spell', set: true, attr: ['ドラゴン'], reviveSet: true,
    text: ['■『設置』（このカードは場に置いて使う）', '■君の場のカード名に「煉獄騎士団」を含むモンスターが効果で破壊された時、君のデッキの上から１枚をゲージに置く。', '■君のライフが０になるなら、このカードをドロップゾーンに置き、君のデッキの上から１枚をドロップゾーンに置く。そのカードが魔法なら、君のライフは２になる！', '■「その身を砕き、我を支えよ」は君の場に１枚だけ『設置』できる。'],
    can: p => !p.sets.some(x => x.id === 'BT05/0052'),
    onTKDestroyed: (p, s, c) => { chargeTop(p, 1); log(`${s.d.name}：${c.d.name} が効果で破壊されたのでゲージ＋１`); }});
  def('BT05/0085', {name: '煉獄剣 フェイタル', type: 'item', pow: 4000, crit: 2, attr: ['ドラゴン', '武器'], cost: {gauge: 1},
    text: ['■【装備コスト】ゲージ１を払う。', '■君の場のモンスターが破壊された時、そのターン中、このカードを打撃力＋１する。この能力は１ターンに１回だけ発動する。'],
    onMonsterDestroyed: (p, it) => { it.tm.crit = (it.tm.crit || 0) + 1; log(`${it.d.name}：打撃力＋１（このターン）`); }});
  def('BT05/0053', {name: 'ディストーション・パニッシャー!!', type: 'impact', counter: true, attr: ['ドラゴン'], cost: {gauge: 4},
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
      declare: p => ask(p, '置くエリアを選ぶ', AREAS.filter(a => !p.field[a]).map(x => ({label: AN[x], value: x, target: {area: x, owner: p.i}}))),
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
    acts: (p, c) => p.gauge.length >= 1 ? [{
      label: aimed(p.drop.some(t => isDrum(t) && canPay(p, sdCost(t))), '【起動】ドロップの「ドラム」を重ねてコール'),
      declare: p => pick(p, '重ねてコールする「ドラム」を選ぶ', p.drop.filter(x => isDrum(x) && canPay(p, sdCost(x)))),
      value: async (p, c, t) => {
        if (!t) { await pay(p, {gauge: 1}); return; }  // コールできる「ドラム」がないので、ゲージ１を払うだけ
        if (!p.drop.includes(t)) return;  // 【対抗】でドロップを離れていたら不発
        if (!canPay(p, sdCost(t))) { log('コストが足りない'); return; }
        const area = areaOf(c); if (!area) return;
        await pay(p, sdCost(t));
        remove(p.drop, t); t.soul.push(c, ...c.soul.splice(0)); p.field[area] = t;
        log(`${p.name}：${c.d.name} の上に ${t.d.name} を重ねてコール`);
        while (monsters(p).reduce((s, x) => s + sizeOf(x), 0) > hSizeLimit(p)) {
          const cands = monsters(p).filter(x => x !== t && x.d.type === 'monster');
          const x = cands.length ? await pick(p, 'サイズ合計が上限を超えた。ドロップに置くモンスターを選ぶ', cands) : t;
          toDrop(x); log(`${x.d.name} をドロップへ（サイズ超過）`);
        }
        if (t.d.onCall) await t.d.onCall(p, t);
        if (t.d.onEnter) {
          const e = typeof t.d.onEnter === 'function' ? (() => t.d.onEnter(p, t)) : t.d.onEnter;
          await trigger(p, t, e, abilityText(t, /登場した時/));
        }
      }}] : []});
  def('EB01/0019', {name: 'アイアンチェーン・ドラゴン', type: 'monster', size: 1, pow: 3000, crit: 1, def: 3000, attr: ['武装騎竜', '青竜'],
    text: ['■【起動】“リスティックチェーン！” ゲージ１を払ってよい。払ったら、そのターン中、場のカード１枚の防御力を、－3000する！'],
    acts: (p, c) => p.gauge.length >= 1 && allField().length ? [{
      label: '【起動】場のカードの防御力を−3000',
      declare: p => pick(p, '防御力を−3000するカードを選ぶ', allField()),
      pay: p => pay(p, {gauge: 1}),
      value: async (p, c, t) => {
        if (!t || !areaOf(t)) return;  // 【対抗】で場を離れていたら何もしない
        t.tm.def = (t.tm.def || 0) - 3000; log(`${t.d.name} の防御力−3000`);
      }}] : []});
  def('SS01/0008', {name: 'ブーメラン・ドラゴン', type: 'monster', size: 0, pow: 2000, crit: 1, def: 2000, attr: ['武装騎竜', '緑竜'], bounce: true,
    text: ['■このカードのバトル終了時、このカードを君の手札に戻す！']});
  def('BT05/0029', {name: 'ミサイルバンカー・ドラゴン', type: 'monster', size: 0, pow: 4000, crit: 1, def: 1000, attr: ['武装騎竜', '金竜'], kw: ['貫通'], battleEnd: true,
    text: ['■“ミサイル発射！”このカードのバトル終了時、このカードを君のデッキの下に置き、君のデッキの上から１枚をゲージに置く。', '『貫通』']});
  def('BT03/0088', {name: 'ドラゴジーニアス', type: 'spell', attr: ['ドラゴン'], cost: {gauge: 2}, once: true,
    text: ['■【使用コスト】ゲージ２を払う。', '■君のライフが５以下なら使える。', '■カード２枚を引く。「ドラゴジーニアス」は１ターンに１回だけ使える。'],
    can: p => p.life <= 5,
    play: async p => draw(p, 2)});
  def('H-BT01/0003', {name: '究極未来竜 ドラム・ザ・フューチャー', type: 'monster', size: 2, pow: 11000, crit: 3, def: 4000, attr: ['武装騎竜', '赤竜'], cost: {gauge: 2},
    text: ['■【コールコスト】ゲージ２を払う。', '■【対抗】【起動】君のライフが５以下で、このカードが君と連携攻撃しているなら、ゲージ１を払い、手札１枚を捨ててよい。そうしたら、この攻撃は無効化されず、そのダメージは減らない。'],
    fieldCounter: {label: '攻撃を無効化されず、ダメージも減らさない', can: (p, c) => G.battle && G.battle.att === p && G.battle.atk.includes(c) && G.battle.atk.includes(p.field.item) && p.life <= 5 && p.gauge.length >= 1 && p.hand.filter(x => x !== c).length >= 1,
      pay: p => pay(p, {gauge: 1, discard: 1}),
      run: async (p, c) => { if (G.battle) { G.battle.nullified = false; G.battle.unreduce = true; } log(`${c.d.name}：この攻撃は無効化されず、ダメージも減らない`); }}});

  // 月影大盾（カタナワールド）
  W = 'カタナワールド';
  def('PR/0063', {name: '月影 大盾', type: 'monster', size: 3, pow: 5000, crit: 2, def: 9000, attr: ['忍者'], kw: ['2回攻撃'], cost: {gauge: 2},
    text: ['■【コールコスト】ゲージ２を払う。', '■このカードが連携攻撃された時、ゲージ２を払ってよい。払ったら、その攻撃を無効化する。', '『２回攻撃』'],
    when: {onDefend: p => !!G.battle && G.battle.atk.filter(areaOf).length >= 2 && p.gauge.length >= 2},
    onDefend: async (p, c) => {
      // 相手の【対抗】で連携攻撃でなくなっていたら無効化できない（ハーティのQ137と同じ）
      if (!G.battle || G.battle.atk.filter(areaOf).length < 2 || p.gauge.length < 2) return;
      if (!await ask(p, `${c.d.name}：ゲージ２で無効化する？`, [{label: '払う', value: true}, {label: '払わない', value: false}], false, c)) return;
      await pay(p, {gauge: 2}); G.battle.nullified = true; log('月影 大盾：連携攻撃を無効化');
    }});
  def('BT02/0017', {name: '電子忍者 紫電', type: 'monster', size: 1, pow: 3000, crit: 1, def: 1000, attr: ['忍者'],
    text: ['■【起動】“サイバー・アナライズ”手札の《忍法》１枚を捨て、ゲージ１を払ってよい。そうしたら、カード２枚を引く。この能力は１ターンに１回だけ使える。'],
    acts: (p, c) => p.used[c.uid] !== G.turnNo && p.gauge.length >= 1 && p.hand.some(isNinpo) ? [{label: '【起動】忍法を捨てて２枚引く', value: async () => {
      const h = await pick(p, '捨てる《忍法》を選ぶ', p.hand.filter(isNinpo)); if (!h) return;
      await pay(p, {gauge: 1}); remove(p.hand, h); p.drop.push(h); p.used[c.uid] = G.turnNo; draw(p, 2);
    }}] : []});
  def('PR/0178', {name: '月影 天狼もうど', type: 'monster', size: 0, pow: 2000, crit: 1, def: 1000, attr: ['忍者'], kw: ['移動'],
    text: ['『移動』']});
  def('BT02/0038', {name: '忍び巻物', type: 'spell', set: true, soulFaceDown: true, attr: ['忍法'], soulUse: '忍法',
    text: ['■『設置』（このカードは場に置いて使う）', '■【起動】ゲージ１を払い、君の手札１枚を裏向きでこのカードのソウルに入れてよい。そうしたら、カード１枚を引く。この能力は１ターンに１回だけ使える。', '■君はこのカードのソウルを見て、そのソウルから《忍法》を【使用コスト】を払って使える。'],
    acts: (p, c) => p.used[c.uid] !== G.turnNo && p.gauge.length >= 1 && p.hand.length ? [{label: '【起動】手札をソウルに入れて１枚引く', value: async () => {
      const h = await pick(p, 'ソウルに入れる手札を選ぶ', p.hand); if (!h) return;
      await pay(p, {gauge: 1}); remove(p.hand, h); c.soul.push(h); p.used[c.uid] = G.turnNo; draw(p, 1);
    }}] : []});
  def('BT02/0037', {name: '明鏡止水', type: 'spell', counter: true, attr: ['忍法', '鬼道'], once: true,
    text: ['■【対抗】君のデッキの上から３枚をゲージに置く。「明鏡止水」は１ターンに１回だけ使える。'],
    play: async p => chargeTop(p, 3)});
  def('BT02/0018', {name: '爆殺奈落送りの術', type: 'spell', set: true, soulFaceDown: true, attr: ['土', '忍法'], cost: {gauge: 1},
    text: ['■『設置』', '■【使用コスト】ゲージ１を払い、君のデッキの中から１枚を選び、裏向きでこのカードのソウルに入れ、君のデッキをシャッフルする。', '■相手の場にモンスターが登場した時、このカードのソウル全てをドロップゾーンに置いてよい。置いたら、そのカードの中に、登場したモンスターのサイズと同じサイズのカードがあるなら、そのモンスターを破壊し、相手にダメージ２。その後、このカードをドロップゾーンに置く。'],
    play: async (p, c) => {
      if (!p.deck.length) return;
      const x = await pick(p, 'ソウルに入れるカードをデッキから選ぶ', uniqueCards(p.deck));
      if (!x) return;
      remove(p.deck, x); c.soul.push(x); shuffle(p.deck);
      log(`${p.name}：奈落送りの術のソウルを１枚入れた`);
    },
    when: {onFoeEnter: (p, self) => self.soul.length > 0},
    onFoeEnter: async (p, self, m) => {
      // 公式Q1569：サイズが合わなくてもソウルを全て落として使える（モンスターは破壊できずダメージもなし）
      if (!self.soul.length) return;
      const use = await ask(p, `${self.d.name}のソウルを全てドロップに置いて使う？（${m.d.name} サイズ${sizeOf(m)}）`,
        [{label: '使う', value: true}, {label: '使わない', value: false}], false, self);
      if (!use) return;
      const souls = self.soul.splice(0); p.drop.push(...souls);
      // 公式Q267：対抗で手札に戻されてモンスターを破壊できなくても、サイズが合っていればダメージ２は入る
      if (souls.some(x => x.d.type === 'monster' && x.d.size === sizeOf(m))) {
        if (areaOf(m)) await destroy(m);
        await damage(foe(p), 2);
      }
      toDrop(self);
    }});
  def('BT02/0098', {name: '鬼道 呪い氷鏡', type: 'spell', counter: true, attr: ['水', '鬼道'], cost: {gauge: 1},
    text: ['■【使用コスト】ゲージ１を払う。', '■相手のモンスターが君のセンターのモンスターを攻撃した時に使える。', '■【対抗】その攻撃が連携攻撃でないなら、無効化する。無効化したら、サイズ２以下の攻撃してきたモンスター１枚を破壊する。'],
    can: p => foeAttacking(p) && G.battle.target && G.battle.target !== 'fighter' && areaOf(G.battle.target) === 'center',
    play: async p => {
      if (G.battle.atk.filter(areaOf).length !== 1) return; // 連携攻撃なら何もしない（Q182）
      const a = G.battle.atk[0]; G.battle.nullified = true; if (areaOf(a) && sizeOf(a) <= 2) await destroy(a);
    }});
  def('BT02/0063', {name: 'うつせみの術', type: 'spell', counter: true, attr: ['忍法', '風'],
    text: ['■相手のターンの攻撃中に使える。', '■【対抗】その攻撃が連携攻撃でないなら、無効化する。'],
    can: foeAttacking,
    play: async () => { if (soloAttack()) G.battle.nullified = true; }});
  def('BT03/0059', {name: '忍法 蛇睨み', type: 'spell', counter: true, attr: ['忍法', '魔法'], cost: {life: 1},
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
  def('BT02/0044', {name: 'アルティメット・バディ！', type: 'spell', attr: ['強化'], cost: {gauge: 1},
    text: ['■【使用コスト】ゲージ１を払う。', '■このカードを君のバディモンスターのソウルに入れる。', '■このカードが君のバディモンスターのソウルにあるなら、君のバディモンスターは『ソウルガード』を得て、攻撃力＋5000する。'],
    play: async (p, c) => {
      const b = monsters(p).find(x => x.d.name === p.buddyName) || p.buddy;
      if (b) { b.soul.push(c); c.movedToSoul = true; log(`${b.d.name} のソウルにアルティメット・バディ！`); }
    }});
  def('PR/0014', {name: 'バディチャージ', type: 'spell', attr: ['魔力'],
    text: ['■君のデッキの上から１枚をゲージに置く。さらに、君の場にバディモンスターがいるなら、君のデッキの上から１枚をゲージに置く。'],
    play: async p => { chargeTop(p, 1); if (monsters(p).some(c => c.d.name === p.buddyName)) chargeTop(p, 1); }});
  def('PR/0055', {name: '疾風剣 巻嵐', type: 'item', pow: 3000, crit: 1, attr: ['日本刀', '武器'], cost: {life: 1}, attackWithCenter: true,
    text: ['■【装備コスト】ライフ１を払う。', '■このカードは、君のセンターにモンスターがいても攻撃できる。']});
  def('BT05/0006', {name: '超・絶命陣', alsoNamed: '秘剣 絶命陣', type: 'impact', set: true, soulFaceDown: true, attr: ['忍法'], cost: {gauge: 1}, soulUse: '秘剣',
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
  def('BT02/0008', {name: '秘剣 星砕き', type: 'impact', counter: true, attr: ['忍法', '秘剣'], cost: {gauge: 3}, onlyFromSoul: true,
    text: ['■【使用コスト】ゲージ３を払う。', '■相手が魔法を使った時、このカードが「秘剣 絶命陣」のソウルにあるなら使える。(このカードは手札から使えない)', '■【対抗】相手にダメージ３！相手が使ったその魔法を無効化する。'],
    can: p => !!G.resp && !!G.resp.spell && G.resp.by === foe(p),
    play: async p => { await damage(foe(p), 3); const r = G.resp; if (r) r.nullified = true; }});

  // 髑髏武者（カタナワールド）
  def('BT02/0007', {name: '包蔵禍心 闇狐', type: 'monster', size: 1, pow: 5000, crit: 2, def: 1000, attr: ['髑髏武者', '闇'], cost: {gauge: 1},
    text: ['■【コールコスト】ゲージ１を払う。', '■“無明送り”君の《髑髏武者》が相手にダメージを与えた時、そのカードをドロップゾーンに置いてよい。置いたら、カード１枚を引く。'],
    umyo: true});
  def('BT05/0018', {name: '猫影 葵姫', type: 'monster', size: 2, pow: 5000, crit: 2, def: 4000, attr: ['髑髏武者', '水'], cost: {life: 1},
    text: ['■【コールコスト】ライフ１を払う。', '■このカードが登場した時、君の手札１枚を捨ててよい。捨てたら、君のデッキから『設置』を持つ《鬼道》１枚までを手札に加え、デッキをシャッフルする。'],
    when: {onEnter: (p, c) => p.hand.some(x => x !== c)},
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
    when: {onEnter: p => p.deck.some(x => x.d.type === 'monster')},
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
    // 公式Q178：ドロップに対象がなくても起動してゲージを払える。対象は起動時に選ぶ（Q179）
    acts: (p, c) => p.used[c.uid] !== G.turnNo && p.gauge.length >= 1 ? [{
      label: '【起動】ゲージ１でサイズ１以下の《髑髏武者》をコール',
      value: async () => {
        const t = await pick(p, 'コールする《髑髏武者》を選ぶ', p.drop.filter(x => isSkull(x) && x.d.type === 'monster' && sizeOf(x) <= 1), true);
        const area = t ? await askCallArea(p, t) : null;
        await pay(p, {gauge: 1}); p.used[c.uid] = G.turnNo;
        if (t && area) await call(p, t, area, false, p.drop, {free: true, noRespond: true});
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
  def('CP01/0012', {name: '竜騎士 エル・キホーテ', type: 'monster', size: 1, pow: 2000, crit: 2, def: 2000, attr: ['竜騎士'],
    text: ['■“栄光の突撃”このカードが相手にダメージを与えた時、君のデッキの上から１枚をゲージに置く。'],
    onHit: async p => chargeTop(p, 1)});
  def('BT01/0009', {name: '竜騎士 マクシミリアン', type: 'monster', size: 1, pow: 1000, crit: 1, def: 1000, attr: ['偉人', '竜騎士'],
    text: ['■このカードが登場した時、手札の《竜騎士》１枚を公開してよい。公開したら、そのカードをゲージに置き、カード１枚を引く。'],
    when: {onEnter: p => p.hand.some(isDK)},
    onEnter: async p => {
      const t = p.hand.filter(isDK); if (!t.length) return;
      const x = await pick(p, 'ゲージに置く《竜騎士》を選ぶ', t, true); if (!x) return;
      remove(p.hand, x); p.gauge.push(x); draw(p, 1);
    }});
  def('CP01/0020', {name: '竜騎士 レッドバロン', type: 'monster', size: 1, pow: 4000, crit: 1, def: 3000, attr: ['竜騎士'], kw: ['移動'],
    text: ['『移動』']});
  def('BT05/0012', {name: '竜騎士 トモエ', type: 'monster', size: 1, pow: 5000, crit: 1, def: 2000, attr: ['竜騎士'], cost: {gauge: 1}, onceCall: true,
    text: ['■「竜騎士 トモエ」は１ターンに１枚だけコールできる。', '■【コールコスト】ゲージ１を払う。', '■このカードが登場した時、君のドロップゾーンに《竜騎士》があるなら、カード１枚を引く。'],
    when: {onEnter: p => p.drop.some(isDK)},
    onEnter: async p => { if (p.drop.some(isDK)) draw(p, 1); }});
  def('CP01/0011', {name: '竜騎士 イワモト', type: 'monster', size: 2, pow: 3000, crit: 3, def: 3000, attr: ['竜騎士'],
    text: ['■【起動】“送り狼”君の場にこのカード以外の《竜騎士》がいるなら、このカードを【レスト】してよい。【レスト】したら、相手の場のモンスター１枚を破壊する！'],
    acts: (p, c) => !c.rest && fieldCards(p).some(x => x !== c && isDK(x)) ? [{
      label: '【起動】レストして相手のモンスターを破壊',
      declare: p => pick(p, '破壊する相手のモンスターを選ぶ', monsters(foe(p))),
      pay: async (p, c) => { if (!areaOf(c)) return false; c.rest = true; },
      value: async (p, c, t) => { if (t) await destroy(t); }
    }] : []});
  def('BT05/0058', {name: '竜騎士 ボクデン', type: 'monster', size: 2, pow: 5000, crit: 2, def: 5000, attr: ['竜騎士'],
    text: ['■このカードが登場した時、君のゲージ全てを見て、その中の《竜騎士》好きな枚数を選び、ドロップゾーンに置く。その後、ドロップゾーンに置いた枚数と同じ枚数分、君のデッキの上からゲージに置く。'],
    when: {onEnter: p => p.gauge.some(isDK)},
    onEnter: async p => {
      let n = 0;
      for (;;) {
        const t = p.gauge.filter(isDK); if (!t.length) break;
        const x = await pick(p, 'ドロップに置くゲージの《竜騎士》を選ぶ', t, true); if (!x) break;
        remove(p.gauge, x); p.drop.push(x); n++;
      }
      if (n) chargeTop(p, n);
    }});
  def('BT02/0009', {name: '竜騎士 ヴラド・ドラキュラ', type: 'monster', size: 2, pow: 5000, crit: 0, def: 5000, attr: ['竜騎士'], cost: {gauge: 3},
    text: ['■【コールコスト】ゲージ３を払う。', '■“ブラッディチャージ”このカードの打撃力は、君のドロップゾーンの《竜騎士》のモンスターの枚数分増える。このカードの打撃力は最大６だぞ！！'],
    aura: p => ({crit: Math.min(6, p.drop.filter(c => c.d.type === 'monster' && isDK(c)).length)})});
  def('CP01/0002', {name: '竜騎士 ジェロニモ', type: 'monster', size: 3, pow: 1000, crit: 2, def: 7000, attr: ['竜騎士'], kw: ['2回攻撃', 'ソウルガード'], cost: {gauge: 3},
    text: ['■【コールコスト】ゲージ３を払い、君のデッキの上から１枚をこのカードのソウルに入れる。', '■君のドロップゾーンの《竜騎士》の枚数分、このカードを攻撃力＋1000！', '『２回攻撃』『ソウルガード』'],
    onCall: async (p, c) => { if (p.deck.length) c.soul.push(p.deck.shift()); },
    aura: p => ({pow: 1000 * p.drop.filter(isDK).length})});
  def('BT05/0096', {name: 'ナイトカウンター', type: 'spell', counter: true, attr: ['破壊', '竜騎士'], cost: {gauge: 3},
    text: ['■君の場に《竜騎士》があり、相手のサイズ２以下のモンスターの攻撃中に使える。', '■【使用コスト】ゲージ３を払う。', '■【対抗】相手の場のサイズ２以下のモンスター全てを破壊する。'],
    can: p => fieldCards(p).some(isDK) && foeAttacking(p) && G.battle.atk.some(c => sizeOf(c) <= 2),
    play: async p => { for (const c of monsters(foe(p)).filter(c => sizeOf(c) <= 2)) await destroy(c); }});
  def('BT01/0050', {name: '大空を手に入れて', type: 'spell', counter: true, attr: ['ドラゴン'], cost: {gauge: 1}, once: true,
    text: ['■【使用コスト】ゲージ１を払う。', '■【対抗】君の場のモンスター全てを手札に戻す。「大空を手に入れて」は１ターンに１回だけ使える。'],
    can: p => monsters(p).length > 0,
    play: async p => { for (const c of [...monsters(p)]) { toZone(c, p.hand); log(`${c.d.name} を手札に戻した`); } }});
  def('EB02/0035', {name: 'ドラゴンシールド 飛竜の盾', type: 'spell', counter: true, attr: ['ドラゴン', '防御'], cost: {gauge: 1},
    text: ['■君が攻撃によってダメージを受ける時、君のセンターにモンスターがいないなら使える。', '■【使用コスト】ゲージ１を払う。', '■【対抗】そのダメージを０に減らし、君のライフを＋１する！'],
    can: p => timing && timing.kind === 'damage' && timing.phase === 'before' && timing.p === p && timing.fromAttack && !p.field.center,
    play: async p => { p.damageShield = timing?.token || ++shieldSeq; log(`${p.name}：飛竜の盾`); }});
  def('BT05/0004', {name: '騎竜 ハイペリオン', type: 'item', pow: 7000, crit: 2, attr: ['ドラゴン', '武器'], cost: {gauge: 2}, restrictDK: true,
    text: ['■【装備コスト】ゲージ２を払う。', '■君は《竜騎士》以外のモンスターをコールできない。', '■このカードの攻撃で、相手のモンスターを破壊した時か相手にダメージを与えた時、君のデッキの上から１枚をゲージに置く。'],
    onHit: async p => chargeTop(p, 1), onDestroyHit: async p => chargeTop(p, 1)});
  def('CP01/0013', {name: '双竜剣 ドラゴアンセム', type: 'item', pow: 5000, crit: 1, attr: ['ドラゴン', '武器'], kw: ['2回攻撃'], cost: {gauge: 2}, noSide: true,
    text: ['■【装備コスト】ゲージ２を払う。', '■このカードは、レフトとライトに攻撃できない。', '『２回攻撃』']});
  def('BT05/0061', {name: '竜騎奥義 ザ・グロリアスレガシー', type: 'impact', attr: ['ドロー', '竜騎士'], cost: {gauge: 2}, once: true,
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
  def('BT04/0002', {name: 'ジャックナイフ “ゴルドリッター”', type: 'item', size: 3, pow: 10000, crit: 5, def: 10000, attr: ['武装騎竜', '竜騎士', '武器'], kw: ['貫通'],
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
  def('BT01/0105', {name: 'ジャックナイフ・ドラゴン', type: 'monster', size: 2, pow: 5000, crit: 3, def: 6000, attr: ['武装騎竜', '緑竜'], cost: {gauge: 1},
    text: ['■【コールコスト】ゲージ１を払う。', '■【起動】ゲージ２を払ってよい。払ったら、君のデッキからカード名に「ジャックナイフ」を含むモンスター１枚を【コールコスト】を払わずにこのカードの上に重ねてコールし、デッキをシャッフルする。'],
    acts: (p, c) => {
      const area = areaOf(c);
      const targets = p.deck.filter(x => isJackMonster(x) && !(x.d.noCenter && area === 'center'));
      // 重ねられるカードがデッキになくても起動はできる（公式Q341・Q178）
      return p.gauge.length >= 2 ? [{
        label: '【起動】デッキの「ジャックナイフ」を重ねてコール',
        declare: () => pick(p, '重ねてコールする「ジャックナイフ」を選ぶ', uniqueCards(targets)),
        pay: p => pay(p, {gauge: 2}),
        value: async (p, c, t) => {
          if (!t || !p.deck.includes(t)) { shuffle(p.deck); return; }
          const a = areaOf(c); if (!a) return;
          await call(p, t, a, false, p.deck, {free: true, noRespond: true, stack: true});
          shuffle(p.deck);
        }}] : [];
    }});
  def('BT04/0011', {name: 'ジャックナイフ “バーンエナジー”', type: 'monster', size: 2, pow: 6000, crit: 2, def: 6000, attr: ['武装騎竜', '緑竜'],
    noCenter: true, stackOn: 'ジャックナイフ', kw: ['ソウルガード'],
    text: ['■このカードはセンターにコールできない。', '■【コールコスト】このカードを君の場のカード名に「ジャックナイフ」を含むモンスター１枚の上に重ねる。', '■このカードが登場した時、君のデッキの上から２枚をゲージに置く。'],
    onEnter: async p => chargeTop(p, 2)});
  def('CP01/0010', {name: 'ジャックナイフ “サンダーストーム”', type: 'monster', size: 2, pow: 6000, crit: 3, def: 6000, attr: ['武装騎竜', '緑竜'],
    stackOn: 'ジャックナイフ', kw: ['ソウルガード'], cost: {gauge: 1},
    text: ['■【コールコスト】ゲージ１を払い、このカードを君の場のカード名に「ジャックナイフ」を含むモンスター１枚の上に重ねる。', '■【起動】“サンダーレイド”このカードがレフトかライトにいるなら、ライフ２を払ってよい。払ったら、相手の場のモンスター１枚を破壊する！', '『ソウルガード』'],
    acts: (p, c) => (areaOf(c) === 'left' || areaOf(c) === 'right') && p.life >= 1 ? [{
      label: aimed(monsters(foe(p)).length, '【起動】サンダーレイド（ライフ２で相手モンスターを破壊）'),
      declare: p => pick(p, '破壊する相手のモンスターを選ぶ', monsters(foe(p))),
      pay: async p => {
        const yes = await ask(p, 'サンダーレイド：ライフ２を払いますか？', [{label: '払う', value: true}, {label: '払わない', value: false}]);
        if (!yes) return false;  // 宣言だけして払わない（公式Q95）
        payLife(p, 2);
      },
      value: async (p, c, t) => { if (t && areaOf(t)) await destroy(t); }}] : []});
  def('H-BT02/0009', {name: 'ジャックナイフ “アンゼスター”', type: 'monster', size: 2, pow: 7000, crit: 2, def: 6000, attr: ['武装騎竜', '緑竜'],
    stackOn: 'ジャックナイフ', kw: ['ソウルガード'], cost: {gauge: 1},
    text: ['■【コールコスト】ゲージ１を払い、このカードを君の場のカード名に「ジャックナイフ」を含むモンスターの上に重ねる。', '■このカードがレフトかライトにいるなら、このカードは『２回攻撃』を得る。', '『ソウルガード』'],
    aura: (p, c) => (areaOf(c) === 'left' || areaOf(c) === 'right') ? {kw: ['2回攻撃']} : null});
  def('BT03/0001', {name: 'ジャックナイフ “バイシュタント”', type: 'monster', size: 2, pow: 6000, crit: 2, def: 6000, attr: ['武装騎竜', '緑竜'],
    stackOn: 'ジャックナイフ', kw: ['ソウルガード'], cost: {gauge: 2},
    text: ['■【コールコスト】ゲージ２を払い、このカードを君の場のカード名に「ジャックナイフ」を含むモンスター１枚の上に重ねる。', '■このカードが登場した時、君のドロップゾーンのカード名に「ドラゴンシールド」を含むカード１枚を手札に加える。', '『ソウルガード』'],
    onEnter: {
      declare: p => pickFromDrop(p, x => x.d.name.includes('ドラゴンシールド'), '手札に加える「ドラゴンシールド」を選ぶ', 1),
      run: async (p, c, list) => addFromDrop(p, list)}});
  def('CP01/0045', {name: 'ジャックナイフ “ディアスパシィ”', type: 'monster', size: 2, pow: 6000, crit: 3, def: 5000, attr: ['武装騎竜', '緑竜'],
    stackOn: 'ジャックナイフ', kw: ['ソウルガード'], cost: {gauge: 1},
    text: ['■【コールコスト】ゲージ１を払い、このカードを君の場のカード名に「ジャックナイフ」を含むモンスターの上に重ねる。', '■このカードがレフトかライトにいるなら、このカードは『貫通』を得る。', '『ソウルガード』'],
    aura: (p, c) => (areaOf(c) === 'left' || areaOf(c) === 'right') ? {kw: ['貫通']} : null});
  def('TD03/0002', {name: 'ジャックナイフ “ディアスパシィ”', type: 'monster', size: 2, pow: 6000, crit: 3, def: 5000, attr: ['武装騎竜', '緑竜'],
    stackOn: 'ジャックナイフ', kw: ['ソウルガード'], cost: {gauge: 1},
    text: ['■【コールコスト】ゲージ１を払い、このカードを君の場のカード名に「ジャックナイフ」を含むモンスターの上に重ねる。', '■このカードがレフトかライトにいるなら、このカードは『貫通』を得る。', '『ソウルガード』'],
    aura: (p, c) => (areaOf(c) === 'left' || areaOf(c) === 'right') ? {kw: ['貫通']} : null});
  def('BT04/0048', {name: 'ジャックナイフ・ギフト', type: 'spell', attr: ['緑竜', 'ドロー'], cost: {gauge: 1},
    text: ['■ゲージ１を払う。払ったら、次の２つから１つを選んで使う。', '・君のドロップゾーンのカード名に「ジャックナイフ」を含むモンスター１枚を、君の場のカード名に「ジャックナイフ」を含むモンスターのソウルに入れる。入れたら、君のデッキから「ジャックナイフ “ゴルドリッター”」１枚を選び、手札に加える。', '・君の場に「ジャックナイフ “ゴルドリッター”」があるなら、カード１枚を引き、君のライフを＋３する。'],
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
      await searchDeck(p, x => x.id === 'BT04/0002', '手札に加える「ジャックナイフ “ゴルドリッター”」を選ぶ', false);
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
  def('H-BT01/0042', {name: 'ダメージ・コントロール', type: 'spell', set: true, attr: ['戦神機', '防御'],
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
        // ２枚分は同じ「次に受けるダメージ」にどちらも効く（公式Q49：設置した枚数だけ１回ずつ使える）
        const prev = p.damageDown && p.damageDown.turn === G.turnNo ? p.damageDown.n : 0;
        p.damageDown = {n: prev + (c.tm.dmg || 2), turn: G.turnNo};
        p.used[c.uid] = G.turnNo;
        log(`${c.d.name}：次に受けるダメージを${p.damageDown.n}減らす`);
      }}});

  for (const [w, wn, local] of [['01', 'ドラゴンワールド', 'myBuddy'], ['02', 'デンジャーワールド', 'myBuddy2']]) {
    def(`TD${w}/0016`, {name: `俺のバディ！（${wn}）`, type: 'monster', size: 1, pow: 1000, crit: 1, def: 1000, attr: ['バディ'], myBuddy: true, local,
      text: ['■君のデッキにバディが４枚入ってないなら、「俺のバディ！」はデッキに１枚だけ入れることができるぞ！', '■君はこのカードを使ってバディコールできる！']});
  }

  // ===== エクスカリバー（レジェンドワールド） =====
  W = 'レジェンドワールド';
  def('BT04/0004', {name: '大魔術師 マーリン', type: 'monster', size: 1, pow: 2000, crit: 2, def: 1000, attr: ['英雄', '魔術師'],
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
        for (const x of takes) { remove(top, x); x.known = true; p.hand.push(x); log(`${p.name}：デッキの上から ${x.d.name} を手札に加えた`); }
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
    when: {onAttack: (p, c, atk) => atk.some(x => x !== c && isHero(x))},
    onAttack: async (p, c, atk) => {
      if (!atk.some(x => x !== c && isHero(x))) return;
      (c.tm.kw ||= []).push('貫通'); log(`${c.d.name} は『貫通』を得た`);
    }});
  def('BT04/0014', {name: '森の王 ズラトロク', type: 'monster', size: 2, pow: 3000, crit: 2, def: 2000, attr: ['ワイダーサカー'],
    text: ['■このカードが登場した時、君のデッキの上から２枚をゲージに置く。'],
    onEnter: async p => { chargeTop(p, 2); log(`${p.name}：デッキの上から２枚をゲージに置いた`); }});
  def('BT04/0055', {name: '円卓の騎士 ガラハッド', type: 'monster', size: 1, pow: 3000, crit: 2, def: 2000, attr: ['英雄', '騎士'],
    text: ['■“聖杯探索”このカードが他の《英雄》と連携攻撃した時、ゲージ３を払ってよい。払ったら、君のドロップゾーンの「聖杯」１枚を手札に加える！'],
    when: {onAttack: (p, c, atk) => atk.some(x => x !== c && isHero(x)) && p.gauge.length >= 3 && p.drop.some(x => x.d.name === '聖杯')},
    onAttack: {
      declare: async (p, c, atk) => {
        if (!atk.some(x => x !== c && isHero(x)) || p.gauge.length < 3) return null;
        if (!p.drop.some(x => x.d.name === '聖杯')) return null;
        if (!await ask(p, 'ゲージ３を払って「聖杯」を手札に加える？', [{label: '払う', value: true}, {label: '払わない', value: false}], false, c)) return null;
        return pick(p, '手札に加える「聖杯」を選ぶ', p.drop.filter(x => x.d.name === '聖杯'));
      },
      run: async (p, c, g) => {
        if (!g || !p.drop.includes(g) || p.gauge.length < 3) return;
        await pay(p, {gauge: 3});
        remove(p.drop, g); g.known = true; p.hand.push(g); log(`${p.name}：${g.d.name} をドロップから手札に加えた`);
      }}});
  def('BT04/0093', {name: '聖杯', type: 'spell', counter: true, attr: ['英雄', '防御'],
    text: ['■相手のターンの攻撃中、君のセンターにモンスターがいないなら使える。', '■【対抗】その攻撃を無効化する。'],
    can: p => !!G.battle && G.battle.def === p && !p.field.center,
    play: async () => { if (G.battle) { G.battle.nullified = true; log('聖杯で攻撃を無効化'); } }});
  def('H-BT02/0067', {name: '幻想の書 マビノギオン', type: 'spell', set: true, attr: ['英雄', '設置', 'ドロー'], cost: {gauge: 1},
    text: ['■【使用コスト】ゲージ１を払う。', '■『設置』', '■君の場の《英雄》が連携攻撃した時、カード１枚を引く。この能力は１ターンに１回だけ発動する。', '■「幻想の書 マビノギオン」は君の場に１枚だけ『設置』できる。'],
    can: p => !p.sets.some(x => x.id === 'H-BT02/0067'),
    onHeroCoAttack: async p => { draw(p, 1); log(`${p.name}：マビノギオンで１枚引いた`); }});
  def('H-PP01/0058', {name: 'ひとときの夢', type: 'spell', set: true, attr: ['英雄', '設置'], cost: {gauge: 1},
    text: ['■【使用コスト】ゲージ１を払う。', '■『設置』', '■君の場にサイズ２以上の《レジェンドワールド》のモンスターが登場した時、君のデッキからサイズ１以下の《英雄》１枚までを【コールコスト】を払ってコールし、デッキをシャッフルする。この能力は１ターンに１回だけ発動する。', '■「ひとときの夢」は君の場に１枚だけ『設置』できる。'],
    can: p => !p.sets.some(x => x.id === 'H-PP01/0058'),
    when: {onOwnEnter: (p, s, m) => m.d.type === 'monster' && m.d.world === 'レジェンドワールド' && sizeOf(m) >= 2 && p.used[s.uid] !== G.turnNo},
    onOwnEnter: async (p, s, m) => {
      if (!(m.d.type === 'monster' && m.d.world === 'レジェンドワールド' && sizeOf(m) >= 2)) return;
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
    can: p => (!!timing && timing.kind === 'damage' && timing.phase === 'before' && timing.p === p) || G.damageIncomingFor === p.i,
    play: async p => { p.damageCut = {n: 2, token: timing?.token || ++shieldSeq}; log(`${p.name}：アキレウスの盾でダメージを２減らす`); }});
  def('BT04/0036', {name: '不滅剣 デュランダル', type: 'item', pow: 6000, crit: 1, attr: ['英雄', '武器'], kw: ['装備変更'], equipChange: true, effectImmune: true, buddyOk: true,
    text: ['■このカードは相手のカードの効果で破壊されない。', '■このカードはバディにすることができる！', '『装備変更』']});
  def('BT04/0095', {name: '名剣 フルンティング', type: 'item', pow: 1000, crit: 3, attr: ['英雄', '武器'], kw: ['装備変更'], equipChange: true,
    text: ['『装備変更』']});
  def('BT04/0028', {name: '黄金の剣 クリュサオル', type: 'monster', size: 2, pow: 5000, crit: 3, def: 1000, attr: ['オリンピア', 'ワイダーサカー'],
    text: ['■君のドロップゾーンにカード名に「ゴルゴン」を含むカード３枚以上があるなら、このカードは『貫通』を得る。'],
    aura: p => ({kw: p.drop.filter(x => x.d.name.includes('ゴルゴン')).length >= 3 ? ['貫通'] : []})});
  def('BT04/0005', {name: '王剣 エクスカリバー', type: 'item', pow: 10000, crit: 3, attr: ['英雄', '武器'], kw: ['装備変更', '2回攻撃'], equipChange: true, shieldProof: true,
    cost: {dropHero: 10, discardName: '聖杯'},
    text: ['■【装備コスト】君のドロップゾーンに《英雄》10枚以上がある時、君の手札の「聖杯」１枚を捨てる。', '■このカードが１枚で攻撃しているなら、このカードの攻撃はカード名に「盾」を含むカードによって無効化されない。', '『装備変更』『２回攻撃』']});
  def('BT04/0062', {name: '竜滅剣 バルムンク', type: 'item', pow: 3000, crit: 2, attr: ['英雄', '武器'], kw: ['装備変更'], equipChange: true,
    text: ['■このカードが属性に「ドラゴン」か「竜」を含むモンスターに攻撃した時、そのカードを破壊する！', '『装備変更』'],
    when: {onAttack: (p, c, atk, target) => { const t = (G.battle && G.battle.declared) || target; return !!t && t !== 'fighter' && !!areaOf(t) && isDragonAttr(t); }},
    onAttack: async (p, c, atk, target) => {
      // 公式Q376・Q377：対象変更後も、破壊するのは攻撃宣言時の対象だけ
      const t = (G.battle && G.battle.declared) || target;
      if (!t || t === 'fighter' || !areaOf(t) || !isDragonAttr(t)) return;
      log(`${c.d.name}：${t.d.name} を破壊する！`);
      await destroy(t);
    }});
  def('BT04/0037', {name: '聖護 プリドゥエン', type: 'item', pow: 0, crit: 0, attr: ['英雄', '盾'], kw: ['装備変更'], equipChange: true,
    text: ['■君がダメージを受ける時、ゲージ２を払ってよい。払ったら、そのダメージを２減らす。', '■【対抗】手札のこのカードを装備する。', '『装備変更』'],
    // 【対抗】ではなく、ダメージを受ける時に発動する能力。ほかの【対抗】を使ったバトルでも使える（公式Q364）
    payCut: {gauge: 2, n: 2},
    handCounter: {
      label: '手札から装備',
      // 【対抗】を使えるタイミングなら、ダメージを受けない時でも装備できる（公式Q362）。
      // この選択肢は対抗の窓でしか出さないので、ここでは常に選べる。
      can: () => true,
      run: async (p, c) => {
        remove(p.hand, c);
        await replaceItem(p, c);
        p.field.item = c; log(`${p.name}：${c.d.name} を装備`);
      }}});
  def('H-EB01/0011', {name: '王波 カリバーン・グリフ', type: 'impact', counter: true, attr: ['英雄', '破壊'], cost: {gauge: 2},
    text: ['■君のドロップゾーンに《英雄》４種類以上があるなら使える。', '■【使用コスト】ゲージ２を払う。', '■【対抗】場のモンスターと魔法全てを破壊する！！'],
    can: p => new Set(p.drop.filter(isHero).map(x => x.d.name)).size >= 4,
    play: async () => {
      for (const c of [...allMonsters()]) await destroy(c);
      for (const q of G.p) for (const s of [...q.sets]) await destroy(s);
      log('王波 カリバーン・グリフ：場のモンスターと魔法を全て破壊');
    }});

  // ===== 小さな道具 =====
  // 別番号の再録は同じ定義を指すので、カードの id は定義側の番号にそろえる（id で判定する能力を正しく動かすため）
  const mk = (id, owner) => { const d = D[id]; return {uid: ++uid, id: d ? d.id : id, d, owner, rest: false, soul: [], tm: {}, bm: {}}; };
  // 場にいる間の常在効果（aura: 自分だけ、auraAll: 君の場のカード全てに）を足し合わせる
  function aura(c) {
    const o = {pow: 0, crit: 0, def: 0, kw: []};
    if (!areaOf(c) || areaOf(c) === 'set') return o;
    if (abilityOff(c)) return o;
    const p = G.p[c.owner];
    const add = r => { if (!r) return; for (const k of ['pow', 'crit', 'def']) o[k] += r[k] || 0; o.kw.push(...(r.kw || [])); };
    if (c.d.aura) add(c.d.aura(p, c));
    for (const s of fieldCards(p)) if (s.d.auraAll && !abilityOff(s)) add(s.d.auraAll(p, c, s));
    // 相手の【設置】による常在効果（煉獄唱歌）と、どちらの【設置】でも効く常在効果（ワン・トゥ・ワン）
    for (const s of foe(p).sets) if (s.d.auraFoe && !abilityOff(s)) add(s.d.auraFoe(p, c, s));
    for (const q of G.p) for (const s of q.sets) if (s.d.auraAny && !abilityOff(s)) add(s.d.auraAny(q, c, s));
    // ソウルにある間だけ効く効果（ドラゴニック・トラスト・陽炎の術）
    for (const s of (c.soul || [])) if (s.d.soulAura) add(s.d.soulAura(p, c, s));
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
  const val = (c, k, au) => {
    let n = (c.d[k] || 0) + (c.tm[k] || 0) + (c.bm[k] || 0) + (c.km?.[k] || 0) + (au || aura(c))[k];
    if(c.weakenUntil>=G.turnNo)n-=k==='crit'?2:3000;
    // デスルーラー アーレア：このカードの前の相手モンスターの防御力を－3000
    if (k === 'def') {
      const a = areaOf(c), o = G.p[1 - c.owner];
      if (a === 'left' || a === 'center' || a === 'right') {
        for (const x of monsters(o)) {
          const xa = areaOf(x);
          if (xa && x.d.frontFoeDef && (xa === 'left' ? 'right' : xa === 'right' ? 'left' : 'center') === a) n -= x.d.frontFoeDef;
        }
      }
    }
    // 竜騎士 ヴラド・ドラキュラ：他の効果で増えても打撃力は最大6（Q1735）
    if (k === 'crit' && c.d.id === 'BT02/0009') n = Math.min(6, n);
    // パワー・オブ・ミソロジー：そのターン中、後から出たモンスターも攻撃力＋5000（Q390）
    if (k === 'pow') {
      const pp = G.p[c.owner], a = areaOf(c);
      if (pp && pp.pomTurn === G.turnNo && c.d.type === 'monster' && ['left', 'center', 'right'].includes(a)) n += 5000;
    }
    // ジャッジメント・デイ：そのターン中、後から出た《死》も打撃力＋1（Q344）
    if (k === 'crit') {
      const pp = G.p[c.owner];
      if (pp && pp.judgmentDay === G.turnNo && c.d.attr.includes('死')) n += 1;
    }
    if (k === 'def') n = Math.max(0, n);
    return n;
  };
  // 場で変わるサイズ（ガイラムランスの「バディが煉獄騎士団ならサイズ−１」など）
  const sizeOf = c => {
    const p = G.p[c.owner];
    if(c.zeroSize)return 0;
    if(c.zeroSource&&fieldCards(p).some(t=>t.uid===c.zeroSource))return 0;
    // 竜騎士 ナポレオン：能力でコールしたモンスターは、ナポレオンが場にいる間だけサイズ０（Q339）
    if (c.sizeFromNapoleon && monsters(p).some(x => x.d.name === '竜騎士 ナポレオン')) return 0;
    if (c.sizeFix != null) return Math.max(0, c.sizeFix);
    const a = areaOf(c);
    // 公式Q458：サイズを減らす効果は場にあるときだけ。ドロップなどでは印刷されたサイズのまま
    const onField = a === 'left' || a === 'center' || a === 'right';
    let n = (c.d.size || 0) - (onField && c.d.sizeDown ? c.d.sizeDown(p, c) : 0);
    // ソロモンの大結界：元々のサイズが２の《72柱》を１減らす（場にあるモンスターだけ。公式Q484）
    if ((a === 'left' || a === 'center' || a === 'right') && c.d.type === 'monster' && c.d.size === 2
      && c.d.attr.includes('72柱') && p.sets.some(s => s.id === 'BT05/0036')) n -= 1;
    return Math.max(0, n);
  };
  const NOAURA = {pow: 0, crit: 0, def: 0, kw: []};
  const kws = (c, au) => {
    if (abilityOff(c)) return [];
    let list = [...new Set([...c.d.kw, ...(c.tm.kw || []), ...(c.bm.kw || []), ...(au || aura(c)).kw])];
    // デスタリカは『ソウルガード』を得られない
    if (c.d.noSoulGuard || c.tm.noSoulGuard === G.turnNo) list = list.filter(k => k !== 'ソウルガード');
    // 黒騎士 ゴルドレッド・白鷺拍子：攻撃してきたカードの『貫通』をそのターン中無効化する
    if (c.tm.noPierce === G.turnNo) list = list.filter(k => k !== '貫通');
    // デュラハンの号令：そのターン中、後から出た《ワイダーサカー》も２回攻撃（Q359・Q1164）
    const pp = G.p[c.owner];
    if (pp && pp.widerDouble === G.turnNo && c.d.attr.includes('ワイダーサカー') && !list.includes('2回攻撃')) list.push('2回攻撃');
    return list;
  };
  const has = (c, k) => kws(c).includes(k);
  const isWeapon = c => !!c && c.d.attr.includes('武器');
  const me = () => G.p[G.turn];
  const foe = p => G.p[1 - p.i];
  // asMonster: 装備中だけモンスターとして数えるアイテム（ゴルドリッター）
  const monsters = p => { const f = p.field, o = []; for (const a of AREAS) if (f[a]) o.push(f[a]); if (f.item && f.item.d.asMonster) o.push(f.item); return o; };
  const allMonsters = () => [...monsters(G.p[0]), ...monsters(G.p[1])];
  // sets: 【設置】した魔法（場に置いたままのミッションカード）
  // asMonster のアイテムは monsters にも入るので、同じカードを二重に数えない
  const fieldCards = p => { const f = p.field, o = []; if (f.left) o.push(f.left); if (f.center) o.push(f.center); if (f.right) o.push(f.right); if (f.item) o.push(f.item); if (f.item2) o.push(f.item2); for (const s of p.sets) if (s) o.push(s); return o; };
  const allField = () => [...fieldCards(G.p[0]), ...fieldCards(G.p[1])];
  const areaOf = c => { const p = G.p[c.owner], f = p.field; return f.left === c ? 'left' : f.center === c ? 'center' : f.right === c ? 'right' : f.item === c ? 'item' : f.item2 === c ? 'item2' : p.sets.includes(c) ? 'set' : undefined; };
  // 「〜の上に重ねる」コールの相手。モンスターのエリアにいる、名前を含むモンスターだけ（アイテムは重ね先にしない）。
  // センターにコールできないカード（バーンエナジー）は、センターのモンスターを重ね先にしない
  const stackTargets = (p, c) => !c.d.stackOn ? [] : monsters(p).filter(x =>
    x.d.type === 'monster' && (c.d.stackTest?c.d.stackTest(x):x.d.name.includes(c.d.stackOn) || x.d.attr.includes(c.d.stackOn) || c.d.stackAlso&&hAttr(x,c.d.stackAlso))
    && !(c.d.noCenter && areaOf(x) === 'center'));
  const canStack = (p, c) => stackTargets(p, c).length > 0;
  // 相手の場のモンスターの能力を無効化する（妖精王 オベロン）。場のモンスターだけが対象
  const hSizeLimit = p => p.sets.some(x=>x.d.throne) ? 4 : 3;
  const throneGuard = c => G.p[c.owner].field.item===c && hSizeLimit(G.p[c.owner])===4;
  const ignoreOwnCenter = (p,c) => c.d.attackWithCenter || (c.d.centerWider&&hAttr(p.field.center,'ワイダーサカー')) || (c.d.centerBigAttack&&p.field.center&&sizeOf(p.field.center)===3) || (c.transformed && c.d.quartetWeapon && hAttr(p.field.center,'カルテットファイブ'));
  const abilityOff = c => {
    if(c && (c.d.alwaysActive || c.d.throne))return false;
    if(c && areaOf(c) && G.p[1-c.owner].sets.some(x=>x.d.muteOpposite?.(G.p[1-c.owner])))return true;
    if (!c || c.d.type !== 'monster') return false;
    if (G.noAbilities) return true;  // 大魔法 ラグナロク：無効化されるのは「場のモンスターの能力」だけ
    if(c.d.size<=2 && G.battle?.atk){
      const b=G.battle, other=b.atk.includes(c)?[b.target]:b.target===c?b.atk:[];
      if(other.some(x=>x && x!=='fighter' && x.d.attr.includes('ネオドラゴン') && x.soul.some(y=>y.d.sealSmall)))return true;
    }
    if (!areaOf(c) || areaOf(c) === 'set') return false;
    const o = G.p[1 - c.owner];
    return fieldCards(o).some(x => x !== c && x.d.disableFoeAbilities && x.d.disableFoeAbilities(o, x));
  };
  const chargeTop = (p, n) => { const cards=p.deck.splice(0,n);p.gauge.push(...cards);if(cards.length)hGaugeAdded(p);check(); };
  // ライフを払う（コスト・能力）。払ったことが分かるよう、ダメージとは別の演出（lifeCost）を出す
  const payLife = (p, n) => {
    p.life -= n;
    log(`${p.name}：ライフ${n}を払った（ライフ ${p.life}）`);
    if (n > 0) fx('lifeCost', String(n), {to: p.i});
    check();
  };
  // 場を離れて zone（手札・ゲージなど）へ。ソウルはドロップへ
  // 『ライフリンク』を持つモンスターが場を離れたら G.links に積み、flushLinks で解決する（破壊のときは destroy が自分で扱うので holdLink）
  const toZone = (c, zone) => {
    const p = G.p[c.owner], a = areaOf(c);
    if (!a) return;  // 【対抗】で先に場を離れていたら、二重に動かさない
    // 電子式神：元の手札のカードだけを裏向きのまま手札に戻す（公式Q186）
    if (c.id === 'TOKEN/式神' && (zone === p.hand || zone === p.deck)) {
      const a = areaOf(c); if (a === 'set') remove(p.sets, c); else p.field[a] = null;
      for (const x of c.soul.splice(0)) zone.push(x);
      log(`${c.d.name} を手札に戻した`); return;
    }
    if ((c.d.noHandReturn || hProtectedDead(p,c) || throneGuard(c)) && G.p.some(q => q.hand === zone)) { log(`${c.d.name} は手札に戻らない`); return; }
    // アーマナイト・イーグル “A”：ソウルにある間、君の《武器》は手札に戻せない
    if (zone === p.hand && c.d.type === 'item' && c.soul.some(s => s.d.soulProtectWeapon)) { log(`${c.d.name} は手札に戻らない（アーマナイト・イーグル “A”）`); return; }
    // グミスライム：相手のモンスターは手札に戻せない
    if (zone === p.hand && Object.values(G.p[1 - c.owner].field).some(x => x && x.d.noMoveFoe)) {
      log(`${c.d.name} は手札に戻らない`); return;
    }
    if (a === 'set') remove(p.sets, c); else p.field[a] = null;
    if(a==='item'&&p.field.item2){p.field.item=p.field.item2;delete p.field.item2;}
    if(a==='item2')delete p.field.item2;
    if(zone===p.hand&&hAttr(c,'竜騎士'))for(const s of p.sets)if(s.d.onKnightBack)(G.drawTriggers||=[]).push(s);
    if(zone===p.drop&&c.d.onMilled)(G.drawTriggers||=[]).push(c);
    hRestored(c);
    c.dieAtFoeTurnEnd = false;delete c.zeroSource;delete c.zeroSize;delete c.weakenUntil;
    if (a !== 'set' && c.d.lifelink && !c.holdLink&&!c.tm.noLink&&!c.d.suppressLink?.(p)) G.links.push(c);
    p.drop.push(...c.soul.splice(0)); c.tm = {}; c.bm = {}; c.rest = false;
    if (zone === p.hand) c.known = true; else delete c.known;
    zone.push(c);
    if(a==='set'&&zone===p.drop&&c.d.onSetLeft)(G.drawTriggers||=[]).push(c);
    if(zone===p.hand)hHandGain(p);
    if(AREAS.includes(a)&&G.phase==='attack'&&p.hand.some(t=>t.id==='H-PP01/0065'))(G.drawTriggers||=[]).push({owner:p.i,left:true});
    if(AREAS.includes(a)&&G.phase==='attack'&&G.turn===p.i){
      for(const s of fieldCards(p))if(s.d.onAllyLeft&&p.used[s.uid]!==G.turnNo){
        p.used[s.uid]=G.turnNo;(G.drawTriggers||=[]).push(s);
      }
    }
    // Ｄ・Ｒ・システム／竜剣 ドラムソード：君のモンスターが手札かデッキに戻った時（1ターンに1回）
    if (c.d.type === 'monster' && (zone === p.hand || zone === p.deck)) {
      for (const s of [...fieldCards(p)]) if (s.d.onMonsterReturn && p.used[s.uid] !== G.turnNo) {
        p.used[s.uid] = G.turnNo; s.d.onMonsterReturn(p, s, c);
      }
    }
  };
  // 場を離れる効果。ソウルガードがあればソウル1枚を捨てて残り、fn は実行しない
  // 場から離れるとき、『ソウルガード』を使うかを持ち主に聞く（使えばソウル１枚を捨てて場に残る）
  async function leave(c, fn) {
    if (!areaOf(c)) return true;  // 【対抗】で先に場を離れていたら、何もしない
    if(c.d.backSoul&&c.soul.length>=2){
      const p=G.p[c.owner];let stay=false;
      await ability(p,c,async()=>{stay=await hBackSoul(p,c);},c.d.text);if(stay)return false;
    }
    if(hRage(c)){
      const p=G.p[c.owner],s=monsters(p).find(x=>x!==c&&x.d.saveRage);
      if(s&&await hConfirm(p,'代わりに'+s.d.name+'をドロップ？')){await ability(p,s,()=>toDrop(s),s.d.text);return false;}
    }
    if(c.d.stayCost&&canPay(G.p[c.owner],c.d.stayCost,c)){
      const p=G.p[c.owner];
      if(await hConfirm(p,c.d.stayCost.discard?'手札2枚とゲージ1を払って残る？':'ゲージ2を払って残る？')){
        await ability(p,c,()=>pay(p,c.d.stayCost),c.d.text);return false;
      }
    }
    if (has(c, 'ソウルガード') && c.soul.length) {
      let use = false;
      // キーワード能力も「能力発動」で見せる（説明文はキーワード名だけ）
      await ability(G.p[c.owner], c, async () => {
        use = await ask(G.p[c.owner], `${c.d.name}のソウルガードを使う？`,
          [{label: '使う', value: true}, {label: '使わない', value: false}], false, c);
        if (use && areaOf(c)) {
          // ソウルが2枚以上なら、捨てる1枚を持ち主が選ぶ（カードを見せて選ばせる）
          const s = c.soul.length > 1
            ? await ask(G.p[c.owner], `${c.d.name}のソウルガードで捨てるソウルを選ぶ`, c.soul.map(x => ({label: x.d.name, value: x, card: cardView(x)})))
            : c.soul[c.soul.length - 1];
          if (!areaOf(c)) { use = false; return; }
          remove(c.soul, s); G.p[c.owner].drop.push(s);
          log(`${c.d.name} はソウルガードで場に残った（${s.d.name} を捨てた）`); use = 'stay';
        }
      }, ['『ソウルガード』']);
      if (use === 'stay') return false;
    }
    fn();
    await flushLinks();
    // ソロモンの大結界が場を離れてサイズが戻り、合計が3を超えたら、3以下になるまでドロップに置く（公式Qの処理）
    await fixSize(G.p[c.owner]);
    return true;
  }
  // 場のモンスターのサイズ合計が3を超えたら、持ち主が3以下になるまでドロップに置く
  async function fixSize(p) {
    while (!G.over && monsters(p).reduce((s, x) => s + sizeOf(x), 0) > hSizeLimit(p)) {
      const x = await pick(p, 'サイズ合計が上限を超えた。ドロップに置くモンスターを選ぶ', monsters(p).filter(x => x.d.type === 'monster'));
      if (!x) break;
      toDrop(x); log(`${x.d.name} をドロップへ（サイズ超過）`);
      await flushLinks();
    }
  }
  // 『ライフリンク』：場から離れたら持ち主にダメージ（即死なら負け）。自動能力なので相手は【対抗】を使える（詳細ルール ver.2.01 ⑤）
  async function lifelink(c) {
    const p = G.p[c.owner];
    if (c.d.size===3 && hAttr(c,'怒羅魂頭') && fieldCards(p).some(x=>x.d.suppressDragonLink&&!abilityOff(x))) return;
    const kw = c.d.lifelink === 'lose' ? '『ライフリンク即死』' : `『ライフリンク${c.d.lifelink}』`;
    await trigger(p, c, async () => {
      if (c.d.lifelink === 'lose') { p.lost = true; log(`${p.name}：ライフリンク即死`); check(); }
      else { log(`${c.d.name} のライフリンク`); await damage(p, Math.max(0,c.d.lifelink-(hAttr(c,'ネイキッドドラゴン')?fieldCards(p).filter(x=>x.d.reduceNaked).length:0))); }
    }, [kw], 'のライフリンク');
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
      remove(p.drop, x); x.known = true; p.hand.push(x); hHandGain(p); log(`${p.name}：${x.d.name} をドロップから手札に加えた`);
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
    if (x) { remove(p.deck, x); x.known = true; p.hand.push(x); hHandGain(p); log(`${p.name}：デッキから ${x.d.name} を手札に加えた`); }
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
    G.jankenTie = a === b;
    return a !== b && (b - a + 3) % 3 === 1;
  }
  const battling = () => {
    if (!G.battle) return [];
    const arr = [...G.battle.atk, G.battle.target];
    // 防御力を持つアイテム（ゴルドリッター）を装備したファイターへの攻撃では、そのアイテムもバトル中のカード（公式Q325）
    const it = G.battle.target === 'fighter' && G.battle.def.field.item;
    if (it && (it.d.asMonster||it.transformed)) arr.push(it);
    return arr.filter(c => c && c !== 'fighter' && areaOf(c));
  };
  const log = s => { G.log.unshift(s); G.log.length = Math.min(G.log.length, 300); };
  const label = c => `${G.p[c.owner].name} ${AN[areaOf(c)] || ''}：${c.d.name}${c.d.type === 'monster' ? `（${val(c, 'pow')}/${val(c, 'crit')}/${val(c, 'def')}）` : ''}`;

  // プレイヤー p に質問して、選ばれた value を返す
  // target を付けた選択肢は、画面で盤面のカード（{uid}）や置き場（{area, owner}）をタップしても選べる
  function ask(p, title, opts, cancel, card, extra) {
    if (check()) return new Promise(() => {});  // 決着したら、その先の処理は進めない（新しいゲームで作り直す）  // 決着したら、その先の処理は進めない（新しいゲームで作り直す）
    if (cancel) opts = [...opts, {label: 'キャンセル', value: null}];
    return new Promise(res => {
      // cards: 場にないカード（ソウルなど）から選ぶときに、選択肢ごとのカードを画面に出す
      // extra: 画面の都合で添える情報（ゲージの払う枚数など）
      // G.declaring: 使用宣言のあいだ（対象・モードを選んでいる途中）のカード。手札から出しただけの
      // 選択肢の段階とは区別し、画面の「置き場所」は pending のときだけ出す（相手の画面には送らない）
      const declaring = G.declaring && G.declaring.owner === p.i ? G.declaring : null;
      const shown = card || declaring;
      pending[p.i] = {id: ++promptSeq, title, labels: opts.map(o => o.label), targets: opts.map(o => o.target || null),
        opts,
        card: shown ? cardView(shown) : null, pending: !!declaring,
        queue: (extra && extra.queue) || null, ...extra, resolve: (i, deck) => res(deck ?? opts[i].value)};
      onChange();
    });
  }
  // 選べるカードがないときは聞かずに null（相手の【対抗】で対象がいなくなることがある）
  // ゲージそのものから選ぶときは、裏向きなので何のカードかは見せず、払うときと同じく位置で選ぶ
  const pick = (p, title, cards, cancel) => {
    const g = G.p.find(q => q.gauge === cards);
    if (g && cards.length) return ask(p, title, cards.map((c, k) => ({label: `ゲージ 上から${k + 1}枚目`, value: c, target: {gauge: k, owner: g.i}})), cancel, null, {gaugeCost: 1});
    return !cards.length ? Promise.resolve(null) : ask(p, title, cards.map(c => ({label: areaOf(c) ? label(c) : c.d.name, value: c, target: {uid: c.uid}})), cancel);
  };
  // コストのゲージで払う（ドロップに置く）カードを、場のゲージから選ぶ。ゲージは裏向きなので、何のカードかは見せず位置（上から何枚目）で選ぶ。
  // 選んでいる最中のカードは G.gaugePick に置き、画面で光らせる。全部払うときは聞かない。
  // 1枚も聞かなかったときは、3DS版と同じく払う前に確かめる。やめたら null（cancel が false ならやめられず、確かめもしない）
  async function chooseGauge(p, cost, c, cancel = true) {
    const n = cost.gauge || 0, chosen = [];
    if (!n) return chosen;
    // ガッチャ！：君のゲージで足りない分を相手のゲージから払う（そのターンの次の支払いで使う）
    if (p.gatcha === G.turnNo) {
      const q = foe(p);
      if (p.gauge.length + q.gauge.length < n) return null;
      // 自分のゲージだけで足りる場合も、お互いのゲージから任意の枚数を選べる（公式Q2294）
      if (p.gauge.length >= n) {
        const chosen2 = [];
        G.gaugePick = {owner: p.i, cards: chosen2};
        try {
          while (chosen2.length < n) {
            const opts = [
              ...p.gauge.map((x, k) => ({x, k, owner: p.i, label: `自分のゲージ 上から${k + 1}枚目`})),
              ...q.gauge.map((x, k) => ({x, k, owner: q.i, label: `相手のゲージ 上から${k + 1}枚目`})),
            ].filter(o => !chosen2.includes(o.x))
              .map(o => ({label: o.label, value: o.x, target: {gauge: o.k, owner: o.owner}}));
            const x = await ask(p, `ガッチャ！どちらのゲージから払う？（あと${n - chosen2.length}枚）`, opts, cancel, c, {gaugeCost: n});
            if (!x) return null;
            chosen2.push(x);
          }
          p.gatcha = null;
          return chosen2;
        } finally { G.gaugePick = null; }
      }
      p.gatcha = null;
      return [...p.gauge, ...q.gauge.slice(0, n - p.gauge.length)];
    }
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
  async function askCallArea(p, c, queue) {
    // 爆斧 リクドウ斬魔：センターにコールできない。決戦闘技 MAJI斬魔：サイズ２以下をセンターにコールできない
    const noCenter = c.d.noCenter||G.p.some(q=>q.sets.some(s=>s.d.banCenter))
      || (p.field.item && p.field.item.d.noCenterCall)
      || (sizeOf(c) <= 2 && G.p.some(q => q.sets.some(s => s.d.noCenterSmall)));
    return ask(p, 'コールするエリアを決めよう！', AREAS.filter(a => !(noCenter && a === 'center') && !(c.d.onlyArea && a !== c.d.onlyArea)).map(a => ({label: AN[a], value: a, target: {area: a, owner: p.i}})), true, c,
      {pending: true, queue: queue ? queue.map(x => cardView(x)) : null});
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
    if(m.d.optionalNeo&&!opts.stack){
      const t=await pick(p,'重ねるネオドラゴン（キャンセルで通常コール）',monsters(p).filter(x=>hNeo(x)&&sizeOf(x)>=2),true);
      if(t)return call(p,c,areaOf(t),buddy,from,{...opts,stack:true});
    }
    if(m.d.optionalJack&&!opts.stack){
      const t=await pick(p,'重ねるジャックナイフ（キャンセルで通常コール）',monsters(p).filter(hJack),true);
      if(t)return call(p,c,areaOf(t),buddy,from,{...opts,stack:true});
    }
    const a = await askCallArea(p, m);
    if (a) await call(p, c, a, buddy, from, opts);
  }

  // name はログや質問に書くファイターの名前。見る人ごとに「自分」「相手」へ置き換える（view）。deckName はデッキの名前
  const NAME = i => `⟪P${i}⟫`;
  function mkPlayer(i, dk) {
    // used: カード1枚ごとの「この能力は1ターンに1回」。nameUsed: カード名・能力名ごとの「「○○」は1ターンに1回」
    const p = {i, set: dk.set, flagSet: dk.set || dk.flagSet, local: dk.local, name: NAME(i), deckName: dk.name, flag: dk.flag, life: 10, deck: [], hand: [], gauge: [], drop: [], sets: [], field: {left: null, center: null, right: null, item: null}, buddyCalled: false, used: {}, nameUsed: {},
      // 対戦前に決める条件（「相手が君の子供」「君が小学生」）。席ごとに真偽を持つ
      isChild: !!child[i], isElementary: !!elementary[i]};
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
    // 試合ごとに番号を振り直す。前の試合の番号を引きずると、記録を新しいゲームで再生したときに質問番号が合わなくなる
    uid = 0; promptSeq = 0; busy = false; answering = false; pending[0] = pending[1] = null; lastIdle = {snap: null, acts: []}; undoStack = []; timing = null;
    // 種を渡されなければ、毎試合ランダムに種を決める（決めた種を seed0 に残し、あとから同じ試合を再生できるようにする）
    // firstSeed は最初の1試合だけの種（配信版が、閉じた試合の続きに戻すときに使う）
    const seed0 = typeof seed === 'number' ? seed | 0 : typeof firstSeed === 'number' ? firstSeed | 0 : (Math.random() * 4294967296) | 0;
    firstSeed = null;
    if (moves) moves = [];
    G = {rng: seed0, seed0, saturday:saturday??(new Date().getDay()===6), p: [mkPlayer(0, DECKS[0]), mkPlayer(1, DECKS[1])], turn: 0, turnNo: 1, phase: 'deck', attacks: 0, battle: null, over: null, sel: [], log: [], casting: [], fx: [], extraTurn: null, links: [], effectDepth: 0, setDrops: []};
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
      G.p = ks.map((k, i) => mkPlayer(i, typeof k === 'number' ? DECKS[k] : k));
      for (const p of G.p) p.startDeck = [...p.deck];  // 試合後のデッキレシピ用
      for (const p of G.p) {
        const ein = p.flag === 'ドラゴン・アイン';
        if (ein) p.life = 12;
        draw(p, ein ? 4 : 6);
        p.gauge.push(...p.deck.splice(0, 2));
      }
      log(`${G.p[0].name}：${G.p[0].deckName} 対 ${G.p[1].name}：${G.p[1].deckName}。${me().name} の先攻`);
      await startTurn();
    });
  }

  // 同じカードの別番号（再録・別デッキ）を、同じ名前の定義に結びつける。
  // 公式カード一覧の1224枚すべてを、番号から引けるようにするため。
  const CARD_ALIASES = {
    "ZD01/0001": "TD01/0001",
    "ZD01/0002": "TD01/0004",
    "ZD01/0004": "TD01/0005",
    "ZD01/0005": "TD01/0006",
    "ZD01/0006": "TD01/0007",
    "ZD01/0008": "BT01/0049",
    "ZD01/0009": "BT01/0079",
    "ZD01/0010": "TD01/0011",
    "ZD01/0011": "TD01/0012",
    "ZD01/0012": "TD01/0013",
    "ZD01/0013": "TD01/0014",
    "ZD01/0016": "TD02/0001",
    "ZD01/0017": "TD02/0002",
    "ZD01/0018": "TD02/0004",
    "ZD01/0019": "TD02/0005",
    "ZD01/0021": "TD02/0007",
    "ZD01/0023": "BT01/0094",
    "ZD01/0024": "BT01/0064",
    "ZD01/0025": "BT01/0065",
    "ZD01/0026": "TD02/0011",
    "ZD01/0027": "TD02/0013",
    "ZD01/0028": "TD02/0014",
    "ZD01/0029": "TD02/0015",
    "BT01/0012": "TD01/0015",
    "BT01/0037": "TD02/0003",
    "BT01/0041": "TD02/0013",
    "BT01/0042": "TD02/0015",
    "BT01/0071": "PR/0014",
    "BT01/0080": "TD01/0013",
    "BT01/0095": "TD02/0014",
    "BT01/S004": "BT01/0006",
    "BT01/S006": "BT01/0011",
    "BT01/S007": "TD01/0015",
    "BT01/S008": "BT01/0016",
    "BT01/S010": "BT01/0021",
    "BT01/S011": "TD02/0003",
    "BT01/S012": "TD02/0015",
    "CP01/0016": "BT01/0105",
    "CP01/0017": "BT01/0021",
    "CP01/0023": "TD01/0012",
    "CP01/0034": "TD01/0008",
    "CP01/0038": "TD01/0010",
    "CP01/0041": "TD01/0011",
    "CP01/0044": "TD01/0014",
    "CP01/S004": "CP01/0004",
    "CP01/S005": "CP01/0012",
    "CR/0005": "TD01/0005",
    "CR/0007": "TD01/0007",
    "CR/0008": "TD01/0009",
    "CR/0009": "CP01/0037",
    "CR/0010": "BT01/0079",
    "CR/0011": "TD01/0011",
    "CR/0012": "TD01/0012",
    "CR/0013": "TD01/0013",
    "CR/0014": "TD01/0015",
    "TD03/0001": "CP01/0010",
    "TD03/0004": "BT01/0105",
    "TD03/0010": "TD01/0008",
    "TD03/0013": "TD01/0011",
    "TD03/0015": "TD01/0012",
    "TD03/0016": "TD01/0013",
    "TD03/0017": "TD01/0014",
    "BT02/0075": "TD01/0005",
    "BT02/0105": "EB01/0013",
    "BT02/S001": "BT02/0001",
    "BT02/S002": "BT02/0002",
    "BT02/S003": "BT02/0004",
    "BT02/S006": "BT02/0007",
    "BT02/S007": "BT02/0009",
    "BT02/S009": "BT02/0012",
    "BT02/S010": "BT02/0016",
    "BT02/S011": "BT02/0017",
    "EB01/0048": "BT03/0024",
    "EB01/S001": "EB01/0001",
    "EB01/S002": "EB01/0002",
    "EB01/S004": "EB01/0004",
    "CR/0021": "BT01/0087",
    "CR/0022": "BT01/0088",
    "CR/0023": "BT02/0052",
    "CR/0026": "TD02/0004",
    "CR/0030": "BT01/0094",
    "CR/0031": "TD02/0014",
    "CR/0032": "TD02/0015",
    "BT03/S001": "BT03/0002",
    "BT03/S002": "BT03/0024",
    "BT03/S003": "BT03/0003",
    "BT03/S004": "BT03/0012",
    "BT03/S005": "BT03/0030",
    "BT03/S006": "BT03/0004",
    "BT03/S007": "BT03/0016",
    "BT03/S008": "BT03/0006",
    "BT03/S009": "BT03/0036",
    "BT03/S010": "BT03/0017",
    "BT03/S011": "BT03/0007",
    "BT03/S012": "BT03/0020",
    "TD04/0014": "BT03/0068",
    "TD05/0009": "BT02/0067",
    "TD05/0010": "BT02/0098",
    "TD05/0011": "BT02/0065",
    "TD05/0012": "BT02/0064",
    "TD05/0013": "BT02/0037",
    "TD05/0014": "BT02/0062",
    "TD05/0015": "BT02/0063",
    "TD05/0016": "BT02/0099",
    "TD05/0017": "BT02/0020",
    "TD05/0018": "BT02/0042",
    "TD05/0019": "BT02/0041",
    "EB02/0013": "BT03/0105",
    "EB02/0048": "BT04/0039",
    "BT04/0105": "BT05/0046",
    "BT04/S001": "BT04/0001",
    "BT04/S002": "BT04/0002",
    "BT04/S003": "BT04/0024",
    "BT04/S004": "BT04/0013",
    "BT04/S005": "BT04/0031",
    "BT04/S006": "BT04/0032",
    "BT04/S007": "BT04/0036",
    "BT04/S008": "BT04/0006",
    "BT04/S009": "BT04/0039",
    "BT04/S010": "BT04/0040",
    "BT04/S011": "BT04/0041",
    "BT04/S012": "BT04/0008",
    "SS01/0003": "BT01/0021",
    "SS01/0005": "TD01/0006",
    "SS01/0011": "CP01/0040",
    "SS01/0012": "TD03/0014",
    "SS01/0014": "TD01/0009",
    "SS01/0015": "BT01/0024",
    "SS01/0027": "BT04/0031",
    "SS01/0030": "BT04/0032",
    "SS01/0031": "BT04/0059",
    "SS01/0033": "BT04/0092",
    "SS01/0034": "BT04/0061",
    "SS01/0035": "BT04/0093",
    "SS01/0036": "BT04/0063",
    "TD07/0006": "BT01/0082",
    "TD07/0009": "BT01/0087",
    "TD07/0010": "BT02/0027",
    "TD07/0012": "BT01/0031",
    "TD07/0013": "BT01/0088",
    "TD07/0014": "BT02/0054",
    "TD07/0016": "BT01/0034",
    "BT05/S001": "BT05/0001",
    "BT05/S002": "BT05/0002",
    "BT05/S003": "BT05/0004",
    "BT05/S004": "BT05/0005",
    "BT05/S005": "BT05/0016",
    "BT05/S006": "BT05/0017",
    "BT05/S007": "BT05/0006",
    "BT05/S008": "BT05/0007",
    "BT05/S009": "BT05/0008",
    "BT05/S010": "BT05/0009",
    "BT05/S011": "BT05/0046",
    "BT05/S012": "BT05/0053",
    "ZD02/0004": "BT04/0046",
    "ZD02/0005": "TD01/0005",
    "ZD02/0008": "BT01/0079",
    "ZD02/0009": "TD03/0014",
    "ZD02/0010": "TD01/0011",
    "ZD02/0011": "BT03/0088",
    "ZD02/0012": "EB02/0035",
    "ZD02/0013": "EB02/0020",
    "ZD02/0015": "BT03/0050",
    "PP01/0042": "BT01/0021",
    "PP01/0043": "CP01/0012",
    "PP01/0046": "BT02/0002",
    "PP01/0047": "BT01/0006",
    "PP01/0048": "BT02/0006",
    "PP01/0049": "BT02/0007",
    "PP01/0050": "EB01/0002",
    "PP01/0051": "EB01/0012",
    "PP01/0052": "BT03/0017",
    "PP01/0053": "BT03/0007",
    "PP01/0054": "BT04/0015",
    "PP01/0055": "BT04/0036",
    "PP01/0057": "BT04/0040",
    "PR/0001": "BT01/0021",
    "PR/0004": "TD01/0015",
    "PR/0009": "BT01/0021",
    "PR/0010": "BT01/0105",
    "PR/0011": "BT01/0006",
    "PR/0012": "TD02/0003",
    "PR/0013": "BT01/0044",
    "PR/0022": "TD01/0015",
    "PR/0023": "TD01/0012",
    "PR/0026": "PR/0299",
    "PR/0032": "TD01/0002",
    "PR/0033": "TD02/0002",
    "PR/0036": "TD03/0018",
    "PR/0039": "TD01/0015",
    "PR/0040": "TD03/0018",
    "PR/0041": "TD05/0004",
    "PR/0048": "BT01/0105",
    "PR/0053": "H-BT02/0061",
    "PR/0054": "PR/0298",
    "PR/0090": "BT04/0031",
    "PR/0091": "BT03/0024",
    "PR/0092": "SS01/0008",
    "PR/0093": "BT04/0032",
    "PR/0109": "TD06/0015",
    "PR/0117": "TD03/0011",
    "PR/0118": "BT01/0011",
    "PR/0119": "BT03/0105",
    "PR/0120": "BT01/0033",
    "PR/0121": "BT02/0017",
    "PR/0124": "BT01/0021",
    "PR/0125": "BT01/0105",
    "PR/0148": "TD01/0015",
  };
  for (const [alias, target] of Object.entries(CARD_ALIASES)) if (!D[alias] && D[target]) D[alias] = D[target];
  // フラッグも番号から引けるようにする（試合では名前を使うが、一覧の全番号を解決するため）。
  const FLAG_DEFS = {
    "ZD01/0015": {name: "ドラゴンワールド", world: "ジェネリック", text: ["■君は《ドラゴンワールド》と《ジェネリック》のカードを使える。"]},
    "ZD01/0030": {name: "デンジャーワールド", world: "ジェネリック", text: ["■君は《デンジャーワールド》と《ジェネリック》のカードを使える。"]},
    "TD01/0017": {name: "ドラゴンワールド", world: "ジェネリック", text: ["■君は《ドラゴンワールド》と《ジェネリック》のカードを使える。"]},
    "TD02/0017": {name: "デンジャーワールド", world: "ジェネリック", text: ["■君は《デンジャーワールド》と《ジェネリック》のカードを使える。"]},
    "CR/0015": {name: "ドラゴンワールド", world: "ジェネリック", text: ["■君は《ドラゴンワールド》と《ジェネリック》のカードを使える。"]},
    "TD03/0019": {name: "ドラゴンワールド", world: "ジェネリック", text: ["■君は《ドラゴンワールド》と《ジェネリック》のカードを使える。"]},
    "CR/0024": {name: "マジックワールド", world: "ジェネリック", text: ["■君は《マジックワールド》と《ジェネリック》のカードを使える。"]},
    "CR/0033": {name: "デンジャーワールド", world: "ジェネリック", text: ["■君は《デンジャーワールド》と《ジェネリック》のカードを使える。"]},
    "TD04/0020": {name: "ダンジョンワールド", world: "ジェネリック", text: ["■君は《ダンジョンワールド》と《ジェネリック》のカードを使える。"]},
    "TD05/0020": {name: "カタナワールド", world: "ジェネリック", text: ["■君は《カタナワールド》と《ジェネリック》のカードを使える。"]},
    "TD06/0019": {name: "ダークネスドラゴンワールド", world: "ジェネリック", text: ["■君は《ダークネスドラゴンワールド》と《ジェネリック》のカードを使える。"]},
    "SS01/0019": {name: "ドラゴンワールド", world: "ジェネリック", text: ["■君は《ドラゴンワールド》と《ジェネリック》のカードを使える。"]},
    "SS01/0038": {name: "レジェンドワールド", world: "ジェネリック", text: ["■君は《レジェンドワールド》と《ジェネリック》のカードを使える。"]},
    "TD07/0018": {name: "マジックワールド", world: "ジェネリック", text: ["■君は《マジックワールド》と《ジェネリック》のカードを使える。"]},
    "ZD02/0017": {name: "ドラゴンワールド", world: "ジェネリック", text: ["■君は《ドラゴンワールド》と《ジェネリック》のカードを使える。"]},
    "PR/0071": {name: "ドラゴンワールド", world: "ジェネリック", text: ["■君は《ドラゴンワールド》と《ジェネリック》のカードを使える。"]},
    "PR/0072": {name: "ダンジョンワールド", world: "ジェネリック", text: ["■君は《ダンジョンワールド》と《ジェネリック》のカードを使える。"]},
    "PR/0137": {name: "ドラゴンワールド", world: "ジェネリック", text: ["■君は《ドラゴンワールド》と《ジェネリック》のカードを使える。"]},
    "PR/0138": {name: "デンジャーワールド", world: "ジェネリック", text: ["■君は《デンジャーワールド》と《ジェネリック》のカードを使える。"]},
    "PR/0139": {name: "マジックワールド", world: "ジェネリック", text: ["■君は《マジックワールド》と《ジェネリック》のカードを使える。"]},
    "PR/0140": {name: "カタナワールド", world: "ジェネリック", text: ["■君は《カタナワールド》と《ジェネリック》のカードを使える。"]},
    "PR/0141": {name: "エンシェントワールド", world: "ジェネリック", text: ["■君は《エンシェントワールド》と《ジェネリック》のカードを使える。"]},
    "PR/0142": {name: "ダンジョンワールド", world: "ジェネリック", text: ["■君は《ダンジョンワールド》と《ジェネリック》のカードを使える。"]},
    "PR/0143": {name: "レジェンドワールド", world: "ジェネリック", text: ["■君は《レジェンドワールド》と《ジェネリック》のカードを使える。"]},
    "PR/0144": {name: "ダークネスドラゴンワールド", world: "ジェネリック", text: ["■君は《ダークネスドラゴンワールド》と《ジェネリック》のカードを使える。"]},
    "PR/0145": {name: "ヒーローワールド", world: "ジェネリック", text: ["■君は《ヒーローワールド》と《ジェネリック》のカードを使える。"]},
    "PR/0146": {name: "ドラゴン・アイン", world: "ジェネリック", text: ["■君は属性に「竜」か「ドラゴン」を含むカードと《ジェネリック》のカードを使える。","■君の最初の手札は４枚、ゲージは２枚、ライフは12になる！"]},
  };
  for (const [id, f] of Object.entries(FLAG_DEFS)) if (!D[id]) D[id] = {id, type: "flag", attr: [], kw: [], cost: {}, ...f};

  // 以前のデッキで使う番号と効果はそのまま残し、再録を同じ定義に結びつける。
  // 100。名前・数値・定型能力は一覧から読み込み、選択や誘発を伴うものを番号で結び付ける。
  const hShield = condition => ({
    counter: true,
    can: p => foeAttacking(p) && condition(p),
    play: async () => {
      if (G.battle) G.battle.nullified = true;
    },
    text: ['対抗 ／ 攻撃を無効化'],
  });
  const openShield = hShield(p => !p.field.center);
  const finisher = (n, condition, fixed = false) => ({
    can: p => G.phase === 'final' && condition(p, foe(p), p.field.item),
    play: async p => damage(foe(p), n, fixed),
    text: ['相手にダメージ' + n + (fixed ? '（軽減不可）' : '')],
  });
  const bothOpen = (p, q) => !p.field.center && !q.field.center;
  const hBreak = (targets, counter = false, gain = 0) => ({
    counter,
    can: p => targets(p).length > 0,
    declare: p => pick(p, '破壊するカードを選ぶ', targets(p)),
    play: async (p, c, t) => {
      if (t && areaOf(t)) await destroy(t);
      if (gain) heal(p, gain);
    },
    text: ['■' + (counter ? '【対抗】' : '') + '対象を破壊する' + (gain ? ' ／ ライフ＋' + gain : '')],
  });
  const opposing = (p, max) => monsters(foe(p)).filter(x => sizeOf(x) <= max);
  const exchangeHand = {
    once: true,
    can: p => p.life <= 5,
    play: async p => {
      for (const x of [...p.hand]) await discardHand(p, x);
      draw(p, 3);
    },
    text: ['■ライフ5以下 ／ 手札を全て捨てて3枚引く ／ ターン1回'],
  };
  const breakSmall = (condition = () => true) => ({
    when: {onEnter: (p, c) => condition(p, c) && opposing(p, 2).length > 0},
    onEnter: {
      declare: p => pick(p, '破壊するモンスターを選ぶ', opposing(p, 2)),
      run: async (p, c, t) => {
        if (t && areaOf(t)) await destroy(t);
      },
    },
    text: ['■登場した時、相手のサイズ2以下を1枚破壊'],
  });
  const starHosts = (p, c) => monsters(p).filter(x => x !== c && x.d.attr.includes('ネオドラゴン'));
  const starFusion = (p, c) =>
    starHosts(p, c).length
      ? [
          {
            label: '星合体',
            declare: () => pick(p, '星合体するネオドラゴンを選ぶ', starHosts(p, c)),
            value: async (p, c, t) => {
              if (!monsters(p).includes(c) || !starHosts(p, c).includes(t)) return;
              p.field[areaOf(c)] = null;
              p.drop.push(...c.soul.splice(0));
              c.tm = {};
              c.bm = {};
              c.rest = false;
              t.soul.push(c);
              await hSoulJoined(p, t, c);
              log(c.d.name + ' が ' + t.d.name + ' と星合体');
            },
          },
        ]
      : [];
  const starBonus = bonus => ({
    soulAura: (p, host) => (host.d.attr.includes('ネオドラゴン') ? bonus : null),
    text: ['■星合体 ／ ネオドラゴンに' + (bonus.kw?.join('・') || '防御力＋' + bonus.def)],
  });
  const guardFighter = after => ({
    counter: true,
    can: p => foeAttacking(p) && G.battle.target === 'fighter',
    play: async p => {
      if (G.battle) G.battle.nullified = true;
      after(p);
    },
    text: ['■対抗 ／ 自分への攻撃を無効化'],
  });
  const burst = (size, n) => ({
    burstKeys: ['onFoeEnter'],
    when: {onFoeEnter: (p, c, m) => sizeOf(m) === size && p.used[c.uid] !== G.turnNo},
    onFoeEnter: async (p, c) => {
      p.used[c.uid] = G.turnNo;
      await damage(foe(p), n);
    },
    text: ['■爆雷 ／ 相手のサイズ' + size + 'が登場した時、相手にダメージ' + n + ' ／ ターン1回'],
  });
  const hAttr = (x, a) => !!x && x.d.attr.includes(a);
  const hNamed = (x, n) => !!x && x.d.name.includes(n);
  const hFist = p => hNamed(p.field.item, '拳');
  const hOpp = p => fieldCards(foe(p));
  const hEnemies = p => [...monsters(foe(p)), foe(p).field.item].filter(Boolean);
  const hAll = () => G.p.flatMap(fieldCards);
  const hRecover = f => ({
    can: p => p.drop.some(f),
    declare: p => pick(p, '手札に戻すカードを選ぶ', p.drop.filter(f)),
    play: async (p, c, t) => {
      if (t) addFromDrop(p, [t]);
    },
  });
  const hSearch = f => ({once: true, play: async p => searchDeck(p, f, '手札に加えるカードを選ぶ', true)});
  const hDropGauge = p => {
    const x = p.gauge.pop();
    if (x) p.drop.push(x);
  };
  const hMod = (c, pow = 0, def = 0, crit = 0, ...kw) => {
    if (!c || !areaOf(c)) return;
    for (const [k, v] of Object.entries({pow, def, crit})) if (v) c.tm[k] = (c.tm[k] || 0) + v;
    if (kw.length) (c.tm.kw ||= []).push(...kw);
  };
  const hChoose = (targets, apply) => ({
    can: p => targets(p).length > 0,
    declare: p => pick(p, '対象を選ぶ', targets(p)),
    play: async (p, c, t) => {
      if (t && areaOf(t)) await apply(t, p, c);
    },
  });
  const hClear = async targets => {
    for (const t of targets) if (areaOf(t)) await destroy(t);
  };
  const hUse = (label, test, run, options = {}) => ({
    acts: (p, c) => (test(p, c) ? [{label, ...options, value: run}] : []),
    text: ['■【起動】' + label],
  });
  const hDiscard = async (p, n, f = () => true, optional = false) => {
    let count = 0;
    while (count < n && !G.over) {
      const x = await pick(p, '捨てるカードを選ぶ', p.hand.filter(f), optional);
      if (!x) break;
      await discardHand(p, x);
      count++;
    }
    return count;
  };
  const hDestroyAct = (n, targets, once = false) =>
    hUse(
      'ゲージ' + n + 'で1枚破壊',
      (p, c) => p.gauge.length >= n && targets(p).length && (!once || p.used[c.uid] !== G.turnNo),
      async (p, c, t) => {
        if (t && areaOf(t)) await destroy(t);
      },
      {
        declare: p => pick(p, '破壊するカードを選ぶ', targets(p)),
        pay: async (p, c) => {
          if (once) p.used[c.uid] = G.turnNo;
          await pay(p, {gauge: n});
        },
      },
    );
  const hUniq = {set: true, can: (p, c) => !p.sets.some(x => x.d.name === c.d.name)};
  const hMainLife = {onMainStart: async p => heal(p, 1), text: ['■メインフェイズ開始時にライフ＋1']};
  const hBuffPunch = {aura: p => (hFist(p) ? {kw: ['貫通']} : null), text: ['拳の装備中に貫通']};
  const hSmallStar = x => x.d.type === 'monster' && x.d.size <= 1 && hAttr(x, '星');
  const hLegend2 = x => x.d.type === 'monster' && x.d.size === 2 && x.d.world === 'レジェンドワールド';
  const hFromDrop = (p, f) => p.drop.filter(x => f(x) && canPay(p, costOf(p, x), x) && (!x.d.callCan || x.d.callCan(p, x)));
  const hCallDrop = async (p, t) => {
    if (t && p.drop.includes(t)) await chooseArea(p, t, false, p.drop, {noRespond: true});
  };
  const hMon = a => x => x.d.type === 'monster' && hAttr(x, a);
  const hCount = (p, a) => fieldCards(p).filter(x => hAttr(x, a)).length;
  const hWeapon = p => hAttr(p.field.item, '武器');
  const hHandOrDrop = (p, f) => [...p.hand, ...p.drop].filter(f);
  const hMove = (from, to, x) => {
    if (x && from.includes(x)) {
      remove(from, x);
      to.push(x);
      return true;
    }
    return false;
  };
  const hConfirm = (p, title) =>
    ask(p, title, [
      {label: 'はい', value: true},
      {label: 'いいえ', value: false},
    ]);
  const hFreeDrop = async (p, f, n = 1) => {
    for (let i = 0; i < n && !G.over; i++) {
      const t = await pick(
        p,
        'ドロップからコールする',
        p.drop.filter(x => f(x) && (!x.d.callCan || x.d.callCan(p, x))),
        true,
      );
      if (!t) return;
      await chooseArea(p, t, false, p.drop, {free: true, noRespond: true});
    }
  };
  const hDeckCall = async (p, f, free = false) => {
    const t = await pick(
      p,
      '山札からコールする',
      uniqueCards(p.deck.filter(x => f(x) && (!x.d.callCan || x.d.callCan(p, x)) && (free || canPay(p, costOf(p, x), x)))),
      true,
    );
    shuffle(p.deck);
    if (t) await chooseArea(p, t, false, p.deck, {free, noRespond: true});
  };
  const hBattlePair = (a, f) => ({
    onHit: f,
    onDestroyHit: f,
    when: {onHit: p => monsters(p).some(hMon(a)), onDestroyHit: p => monsters(p).some(hMon(a))},
  });
  const hBuddyDrop = p => hFromDrop(p, x => isBuddyMonster(p, x));
  const hWeapons = p => hHandOrDrop(p, x => hAttr(x, '武器'));
  const hMission = p => fieldCards(p).filter(x => hNamed(x, 'ミッション'));
  const hSoulMission = async (p, s) => {
    if (!s || !areaOf(s) || !p.deck.length) return;
    s.soul.push(p.deck.shift());
    if (s.d.adventureMission && s.soul.length >= 2) {
      const t = await pick(p, '手札に加えるカードを選ぶ', s.soul);
      hMove(s.soul, p.hand, t);
      p.gauge.push(...s.soul.splice(0));
      toDrop(s);
      heal(p, 1);
    }
  };
  const hLink = (a, f) => ({
    when: {onAttack: (p, c, atk) => atk.some(x => x !== c && hAttr(x, a))},
    onAttack: f,
  });
  const hOption = (p, title, labels) =>
    ask(
      p,
      title,
      labels.map((label, value) => ({label, value})),
    );
  const hDemonSources = p => p.hand.filter(x => hAttr(x, 'Dエネミー'));
  const hOnDraw = {
    onEffectDraw: async (p, c) => {
      chargeTop(p, 1);
      heal(p, 1);
    },
    text: ['■効果で引いた時にゲージとライフ＋1 ／ ターン1回'],
  };
  const hEnter = (label, onEnter, test) => ({onEnter, ...(test ? {when: {onEnter: test}} : {}), text: ['■登場した時、' + label]});
  const hDestroyOnEnter = (targets, cond = () => true) =>
    hEnter(
      '対象を破壊',
      {
        declare: p => pick(p, '破壊するカードを選ぶ', targets(p)),
        run: async (p, c, t) => {
          if (t && areaOf(t)) await destroy(t);
        },
      },
      (p, c) => cond(p, c) && targets(p).length,
    );
  const hAutoDamage = n => async p => damage(foe(p), n);
  const hCharge = n => async p => chargeTop(p, n);
  const hDraw = n => async p => draw(p, n);
  const hHeal = n => async p => heal(p, n);
  const hDrawIf = (label, can, n = 2) => ({can, once: true, play: hDraw(n), text: [label + ' ／ ' + n + '枚引く ／ ターン1回']});
  const hHit = (label, onHit, test) => ({onHit, ...(test ? {when: {onHit: test}} : {}), text: ['■ダメージを与えた時、' + label]});
  const hOnKill = (label, onDestroyHit, test) => ({
    onDestroyHit,
    ...(test ? {when: {onDestroyHit: test}} : {}),
    text: ['■攻撃で破壊した時、' + label],
  });
  const hCond = (label, test, bonus) => ({aura: (p, c) => (test(p, c) ? bonus : null), text: [label]});
  const hWith = (p, c, f) => fieldCards(p).some(x => x !== c && f(x));
  const hArea = (a, name) => ({
    onlyArea: a,
    when: {onOwnTurnEnd: p => fieldCards(p).some(x => x.d.name === name)},
    onOwnTurnEnd: hDraw(1),
    text: [AN[a] + '専用', '■自分のターン終了時、' + name + 'がいればドロー1'],
  });
  const hUnit = x => x.d.type === 'monster';
  const hSide = p => monsters(foe(p)).filter(x => areaOf(x) !== 'center');
  const hIsThunder = x => hNamed(x, '迅雷騎士団');
  const h4000 = x => hMon('武装騎竜')(x) && x.d.pow === 4000 && x.d.size === 1;
  const hFairies = p => p.drop.filter(x => hAttr(x, '妖精')).length;
  const hWalker = {rightWider: true, text: ['右にワイダーサカーがいれば中央・左で攻撃破壊を防ぐ']};
  const hDiscardOne = (p, f) => hDiscard(p, 1, f);
  const hReviveAct = (label, test, f, cost, free) =>
    hUse(
      label,
      (p, c) => p.used[c.uid] !== G.turnNo && test(p) && p.drop.some(f),
      async (p, c, t) => {
        p.used[c.uid] = G.turnNo;
        if (t && p.drop.includes(t)) await chooseArea(p, t, false, p.drop, {free, noRespond: true});
      },
      {declare: p => pick(p, 'コールする対象を選ぶ', p.drop.filter(f)), pay: p => pay(p, cost)},
    );
  const hCallFoe = (p, f) => G.callResp?.by === foe(p) && f(G.callResp.card);
  const hSpellFoe = p => G.resp?.by === foe(p) && G.resp.spell;
  const hNegateCall = (label, f) => ({
    counter: true,
    can: p => hCallFoe(p, f),
    play: async () => {
      if (G.callResp) G.callResp.negated = true;
    },
    text: ['対抗 ／ ' + label + 'のコールを無効化'],
  });
  const hInterrupt = (label, condition, apply, fee) => ({
    fieldCounter: {label, can: condition, run: apply, pay: fee},
    text: ['■【対抗】【起動】' + label],
  });
  const hGuardBreak = (can, f) => ({
    counter: true,
    can: p => foeAttacking(p) && can(p) && G.battle.atk.some(f),
    declare: p => pick(p, '破壊する攻撃カードを選ぶ', (G.battle?.atk || []).filter(f)),
    play: async (p, c, t) => {
      if (G.battle) G.battle.nullified = true;
      if (t && areaOf(t)) await destroy(t);
    },
    text: ['対抗 ／ 攻撃を無効化して攻撃カードを1枚破壊'],
  });
  const hTargeted = (p, c) =>
    foeAttacking(p) && (G.battle.target === c || (G.battle.target === 'fighter' && p.field.item === c && c.transformed));
  const hNoAttack = async () => {
    if (G.battle) G.battle.nullified = true;
  };
  const hClone = (label, n = 1) => ({
    text: [label],
    handCounter: {
      label,
      can: p => foeAttacking(p) && p.gauge.length >= n,
      pay: p => pay(p, {gauge: n}),
      run: async (p, c) => {
        if (!p.hand.includes(c) || !G.battle) return;
        await call(p, c, 'center', false, p.hand, {free: true, noRespond: true});
        if (G.battle && p.field.center === c) G.battle.target = c;
      },
    },
  });
  const hSoulDrop = (label, f, n = 1) =>
    hEnter(
      label,
      async (p, c) => {
        for (let i = 0; i < n && areaOf(c); i++) {
          const x = await pick(p, 'ソウルに入れるカードを選ぶ', p.drop.filter(f), true);
          if (!x) break;
          hMove(p.drop, c.soul, x);
        }
      },
      p => p.drop.some(f),
    );
  const hDiscardDraw = (a, healN = 0) =>
    hEnter(
      a + 'を捨ててドロー1',
      async p => {
        if (await hDiscard(p, 1, x => hAttr(x, a), true)) {
          draw(p, 1);
          if (healN) heal(p, healN);
        }
      },
      p => p.hand.some(x => hAttr(x, a)),
    );
  const hFate = x => x.d.type === 'monster' && x.d.size === 1;
  const hWormDrop = p => hFromDrop(p, x => hUnit(x) && x.d.size <= 2);
  const hRiding = p => !!(p.field.item?.transformed && (p.field.item.d.ride || p.field.item.d.rideOnly));
  const hForm = p => !!(p.field.item?.transformed && p.field.item.d.transform);
  const hDark = x => hAttr(x, 'ダークヒーロー');
  const hMachine = x => hAttr(x, 'ブレイブマシン');
  const hGai = x => hNamed(x, 'ガイグレンダー');
  const hFindGai = async p => searchDeck(p, hGai, 'ガイグレンダーを探す', true);
  const hDarkActive = (p, c) => hWith(p, c, hDark);
  const hAfterDeath = {afterCombat: async (p, c) => destroy(c), text: ['■バトル終了時に自身を破壊']};
  const hRideSoul = bonus => {
    const act = {
      label: '搭乗カードのソウルに入る',
      can: p => hRiding(p),
      run: async (p, c) => {
        if (!hRiding(p)) return;
        const w = p.field.item;
        if (p.hand.includes(c)) hMove(p.hand, w.soul, c);
        else if (areaOf(c)) toZone(c, w.soul);
      },
    };
    return {
      handAct: act,
      acts: p => (hRiding(p) ? [{label: act.label, value: act.run}] : []),
      soulAura: (p, w) => (w.transformed && w.d.ride ? bonus : null),
      text: ['■【起動】' + act.label, bonus?.kw ? '貫通を付与' : '攻撃力・防御力＋1000'],
    };
  };
  const hFormChange = own => ({
    transform: true,
    transformCost: {gauge: 1, returnForm: hGai},
    handCounter: {
      label: 'ガイグレンダーを戻して変身',
      can: (p, c) => G.phase === 'attack' && (G.turn === p.i) === own && (!own || p.gaiTurn !== G.turnNo) && canPay(p, c.d.transformCost, c),
      pay: async (p, c) => {
        await pay(p, c.d.transformCost);
        if (own) p.gaiTurn = G.turnNo;
      },
      run: async (p, c) => {
        if (p.hand.includes(c)) {
          remove(p.hand, c);
          await placeTransformed(p, c, c.d.transformCost, '変身');
        }
      },
    },
    text: [
      '■【対抗】【起動】' +
        (own ? '自分の攻撃フェイズにターン1回' : '相手の攻撃フェイズ中') +
        '、ゲージ1と変身中のガイグレンダーを戻して変身',
    ],
  });
  const hFightBoost = (a, boost) => ({
    counter: true,
    ...hChoose(
      () => battling().filter(x => hAttr(x, a)),
      t => {
        const [pow, def, ...kw] = boost(t);
        t.bm.pow = (t.bm.pow || 0) + pow;
        t.bm.def = (t.bm.def || 0) + def;
        (t.bm.kw ||= []).push(...kw);
      },
    ),
  });
  const hWhenMachine = (p, c, t) => hMachine(t) && p.used[c.uid] !== G.turnNo;
  const hMachineCharge = async (p, c) => {
    p.used[c.uid] = G.turnNo;
    chargeTop(p, 1);
  };
  const hBattleSoul = hSoulDrop('ブレイブマシンを1枚までソウルへ', hMachine);
  const hFellowKill = (label, fn, test) => ({
    onHeroKill: fn,
    when: {onHeroKill: test || (() => true)},
    text: ['■ヒーローの攻撃で破壊した時、' + label],
  });
  const hSneak = c => c.d.sneak || c.tm.sneak === G.turnNo || c.d.canSneak?.(G.p[c.owner], c);
  const hDropGet = async (p, f, optional = true) => {
    const x = await pick(p, '手札に加える', p.drop.filter(f), optional);
    if (x) addFromDrop(p, [x]);
    return x;
  };
  const hHundred = x => hAttr(x, '百鬼');
  const hEither = a => x => hHundred(x) || hAttr(x, a);
  const hEnemy = hEither('Dエネミー');
  const hBig = x => hUnit(x) && x.d.size === 3;
  const hSmall = x => hUnit(x) && x.d.size <= 2;
  const hAnyDragon = x => x.d.attr.some(a => /ドラゴン|竜/.test(a));
  const hBurst = (key, condition, label, n = 1) => ({
    burstKeys: [key],
    when: {[key]: (p, c, t) => p.used[c.uid] !== G.turnNo && condition(t, p, c)},
    [key]: async (p, c) => {
      p.used[c.uid] = G.turnNo;
      await damage(foe(p), n);
    },
    text: ['■爆雷 ／ ' + label + 'で相手にダメージ' + n + '（ターン1回）'],
  });
  const hBurstDragon = hBurst('onFoeEnter', hAnyDragon, 'ドラゴン・竜属性の登場か魔法');
  const hBurstDragSpell = hBurst('onFoeSpell', hAnyDragon, 'ドラゴン・竜属性の魔法');
  const hBurstSoul = (gauge, max, optional) => ({
    copyBurst: true,
    cost: {gauge, soul: {from: 'drop', max, optional, filter: x => hSmall(x) && hHundred(x)}},
    text: ['サイズ2以下の百鬼をドロップからソウルへ。ソウルの爆雷を引き継ぐ'],
  });
  const hGaugeAdded = p => {
    if (hReactive(foe(p), 'onFoeGauge').length) (G.drawTriggers ||= []).push({owner: foe(p).i, gaugeEvent: true});
  };
  const hReactive = (p, key) =>
    fieldCards(p).filter(c => !abilityOff(c) && (c.d[key] || (c.d.copyBurst && c.soul.some(x => x.d.burstKeys?.includes(key)))));
  const hReact = async (p, key, re, ...args) => {
    for (const c of hReactive(p, key)) {
      if (G.over || !areaOf(c)) continue;
      if (c.d[key]) await autoFire(p, c, key, abilityText(c, re), ...args);
      if (c.d.copyBurst)
        for (const x of [...c.soul]) {
          if (G.over || !areaOf(c) || !x.d.burstKeys?.includes(key) || !c.soul.includes(x)) continue;
          if (whenOK(x.d, key, p, x, ...args)) await trigger(p, c, {run: () => x.d[key](p, x, ...args)}, abilityText(x, /爆雷/));
        }
    }
  };
  const hSpendField = async (p, f) => {
    const t = await pick(p, 'ドロップに置く', fieldCards(p).filter(f));
    if (!t) return false;
    toDrop(t);
    return true;
  };
  const hBurstDrop = p => hFromDrop(p, x => hSmall(x) && x.d.burstKeys);
  const hSidesCall = async p => {
    if (!p.gauge.length || !(await hConfirm(p, 'ゲージ1で左右にコール？'))) return;
    await pay(p, {gauge: 1});
    const sides = ['left', 'right'];
    while (sides.length && !G.over) {
      const x = await pick(
        p,
        '左右にコール',
        hFromDrop(p, t => hUnit(t) && t.d.size <= 1 && !t.d.stackOn),
        true,
      );
      if (!x) return;
      const a =
        sides.length === 1
          ? sides[0]
          : await ask(
              p,
              'エリアを選ぶ',
              sides.map(value => ({value, label: AN[value]})),
            );
      remove(sides, a);
      await call(p, x, a, false, p.drop, {noRespond: true});
    }
  };
  const hIntercept = a => ({
    counter: true,
    can: p => foeAttacking(p) && G.battle.target === 'fighter' && monsters(p).some(hMon(a)),
    declare: p => pick(p, 'センターへ移す' + a, monsters(p).filter(hMon(a))),
    play: async (p, c, t) => {
      if (!t || !areaOf(t) || !G.battle) return;
      if (p.field.center && p.field.center !== t) toDrop(p.field.center);
      p.field[areaOf(t)] = null;
      p.field.center = t;
      G.battle.target = t;
    },
    text: ['対抗 ／ ' + a + 'をセンターに移しファイターへの攻撃を引き受ける'],
  });
  const hWinSoul = async (p, s) => {
    if (p.deck.length) s.soul.push(p.deck.shift());
    if (s.soul.filter(x => hUnit(x) && hEither('ダークヒーロー')(x)).length >= 5) {
      foe(p).lost = true;
      check();
    }
  };
  const hEnemyReady = p => monsters(p).some(hEnemy);
  const hEnemySources = p => hFromDrop(p, t => hBig(t) && hEither('魔王')(t));
  const hFoeBack = p => [foe(p).field.item, ...foe(p).sets].filter(Boolean);
  const hRetaliate = async p => {
    if (!p.gauge.length || !hFoeBack(p).length || !(await hConfirm(p, 'ゲージ1でアイテムか魔法を破壊？'))) return;
    await pay(p, {gauge: 1});
    const t = await pick(p, '破壊する対象', hFoeBack(p));
    if (t) await destroy(t);
  };
  const hItems = p => [p.field.item, p.field.item2].filter(Boolean);
  const hHasItem = (p, a) => hItems(p).some(t => hAttr(t, a));
  const hFive = x => hNamed(x, '五角');
  const hFiveMon = x => hUnit(x) && hFive(x);
  const hRage = x => hAttr(x, '怒羅魂頭');
  const hBigRage = x => hBig(x) && hRage(x);
  const hRager = p => monsters(p).some(hBigRage);
  const hSpell = x => x.d.type === 'spell';
  const hAncient = x => hUnit(x) && x.d.world === 'エンシェントワールド';
  const hVariety = (xs, f) => new Set(xs.filter(f).map(x => x.d.name)).size;
  const hRest = async (p, c) => {
    c.rest = true;
    if (G.phase === 'main' && hAttr(c, '竜騎士')) await hReact(p, 'onKnightRest', /レストした時/, c);
  };
  const hFee = n => p => pay(p, {gauge: n});
  const hDropSoul = (gauge, max, filter, optional = false) => ({gauge, soul: {from: 'drop', max, filter, optional}});
  const hOnceEvent = (key, label, fn, test = () => true) => ({
    when: {[key]: (p, c, ...args) => p.used[c.uid] !== G.turnNo && test(p, c, ...args)},
    [key]: async (p, c, ...args) => {
      p.used[c.uid] = G.turnNo;
      await fn(p, c, ...args);
    },
    text: ['■' + label + '（ターン1回）'],
  });
  const hTaken = (label, fn, test, once = false) =>
    once
      ? hOnceEvent('onTaken', 'ダメージを受けた時、' + label, fn, test)
      : {onTaken: fn, when: {onTaken: test || (() => true)}, text: ['■ダメージを受けた時、' + label]};
  const hWasHit = p => timing?.kind === 'damage' && timing.phase === 'after' && timing.p === p;
  const hEmpty = async p => {
    for (const x of [...p.hand]) await discardHand(p, x);
  };
  const hPickN = async (p, title, choices, n) => {
    const pool = [...choices],
      selected = [];
    while (pool.length && selected.length < n && !G.over) {
      const t = await pick(p, title, pool, true);
      if (!t) break;
      remove(pool, t);
      selected.push(t);
    }
    return selected;
  };
  const hKillOne = async (p, targets) => {
    const x = await pick(p, '破壊する対象', targets);
    if (x && areaOf(x)) return destroy(x);
  };
  const hPayKill = async (p, targets) => {
    if (p.gauge.length && targets.length && (await hConfirm(p, 'ゲージ1を払って破壊？'))) {
      await pay(p, {gauge: 1});
      await hKillOne(p, targets);
    }
  };
  const hPayEquip = async p => hPayKill(p, hItems(foe(p)));
  const hHandAction = (label, can, run, fee) => ({handCounter: {label, can, run, pay: fee}, text: ['■【対抗】【起動】' + label]});
  const hThrow = async (p, c) => discardHand(p, c);
  const hBigHand = (label, fn) => hHandAction(label, p => size3(p), fn, hThrow);
  const hTopSoul = async (p, c) => {
    if (p.deck.length && areaOf(c)) c.soul.push(p.deck.shift());
  };
  const hMultiKill = async (p, c, ts) => {
    let n = 0;
    for (const t of ts || []) if (areaOf(t) && (await destroy(t))) n++;
    if (n && !G.over) await damage(foe(p), n);
  };
  const hRedirectSet = async (p, c, t) => {
    if (t && areaOf(t)) t.tm.redirect = true;
  };
  const hFoeTarget = p => foeAttacking(p) && G.battle.target !== 'fighter';
  const hMaster = x => hAttr(x, '魔王');
  const hSpear = x => hNamed(x, '猛虎の槍 アイゼンティーガー');
  const hReviveFive = async (p, c, t) => {
    if (t && p.drop.includes(t)) {
      const a = await ask(p, 'コール先', [
        {label: '左', value: 'left'},
        {label: '右', value: 'right'},
      ]);
      await call(p, t, a, false, p.drop, {noRespond: true});
    }
  };
  const hFivePool = p => hFromDrop(p, t => hSmall(t) && hFive(t));
  const hKillSmall = async p => hKillOne(p, opposing(p, 1));
  const hB3Double = async (p, c) => hMod(c, 0, 0, 0, '2回攻撃');
  const hRestoreSize = async (p, f) => {
    for (const n of [0, 1, 2, 3, 4]) await hDropGet(p, t => hUnit(t) && t.d.size === n && f(t));
  };
  const hLayerBurst = (key, f) => ({
    when: (p, c, t) => p.used[c.uid + key] !== G.turnNo && f(t),
    run: async (p, c) => {
      p.used[c.uid + key] = G.turnNo;
      await damage(foe(p), 1);
    },
  });
  const hMineA = hLayerBurst('equip', () => true),
    hMineB = hLayerBurst('set', t => t?.d?.set);
  const hNeo = x => hAttr(x, 'ネオドラゴン');
  const hPart = x => hAttr(x, '竜装機');
  const hParts = p =>
    fieldCards(p)
      .flatMap(t => [t, ...t.soul])
      .filter(hPart);
  const hEject = async (p, t, n = 1) => {
    let k = 0;
    while (t?.soul.length && k < n && !G.over) {
      const zone = G.p[t.owner];
      const x = t.d.soulFaceDown && zone !== p ? t.soul.at(-1) : await pick(p, 'ソウルから落とすカード', t.soul);
      if (!hMove(t.soul, zone.drop, x)) break;
      k++;
    }
    return k;
  };
  const hCostSoul = async (p, c) => {
    if (!c.soul.length) return false;
    return hEject(p, c);
  };
  const hEnemySoul = async p =>
    hEject(
      p,
      await pick(
        p,
        'ソウルを落とす対象',
        hOpp(p).filter(t => t.soul.length),
      ),
    );
  const hSoulJoined = async (p, t, x) => {
    if (hNeo(t) && x.d.onJoinNeo) await autoFire(p, x, 'onJoinNeo', abilityText(x, /ソウルに入った時/), t);
  };
  const hMill = async (p, n) => {
    const cards = p.deck.splice(0, n);
    p.drop.push(...cards);
    for (const t of cards) if (t.d.onMilled) await autoFire(p, t, 'onMilled', abilityText(t, /置かれた時/));
    return cards;
  };
  const hMillHeal = async p => {
    await hMill(p, 2);
    heal(p, 1);
  };
  const hDeckDrop = async (p, f) => {
    const x = await pick(p, '山札からドロップに置く', p.deck.filter(f), true);
    if (x) hMove(p.deck, p.drop, x);
    shuffle(p.deck);
    if (x?.d.onMilled) await autoFire(p, x, 'onMilled', abilityText(x, /置かれた時/));
    return x;
  };
  const hCopyRage = async (p, c) => {
    p.used[c.uid] = G.turnNo;
    const t = await pick(p, '捨てて能力を得る', p.hand.filter(hMon('怒羅魂頭')), true);
    if (!t) return;
    await discardHand(p, t);
    if (!areaOf(c)) return;
    const d = {...c.d, kw: [...new Set([...c.d.kw, ...t.d.kw])], text: [...c.d.text, ...t.d.text]};
    for (const k of [
      'redirectAttack',
      'aura',
      'auraAll',
      'effectImmuneBoth',
      'suppressDragonLink',
      'acts',
      'when',
      'onEnter',
      'onMilled',
      'onSoulAttack',
      'sizeDown',
    ])
      if (t.d[k]) d[k] = t.d[k];
    if (t.d.fieldCounter && t.id !== c.id) d.fieldCounter = t.d.fieldCounter;
    c.copyTurn = G.turnNo;
    c.d = d;
  };
  const hRestored = c => {
    if (c.copyTurn) {
      c.d = D[c.id];
      delete c.copyTurn;
    }
  };
  const hOpenParts = async p => {
    const free = AREAS.filter(a => !p.field[a]);
    for (const n of [1, 0]) {
      if (!free.length || G.over) return;
      const t = await pick(
        p,
        'サイズ' + n + 'の竜装機をコール',
        hFromDrop(p, x => hPart(x) && hUnit(x) && x.d.size === n),
        true,
      );
      if (!t) continue;
      const slots = free.filter(a => !(t.d.noCenter && a === 'center'));
      if (!slots.length) continue;
      const a = await ask(
        p,
        '空きエリアを選ぶ',
        slots.map(value => ({value, label: AN[value]})),
      );
      remove(free, a);
      await call(p, t, a, false, p.drop, {noRespond: true});
    }
  };
  const hShieldPart = {
    label: 'ソウルの竜装機で魔法を無効化',
    can: (p, c) => hSpellFoe(p) && p.life > 1 && p.gauge.length && monsters(p).some(t => hNeo(t) && t.soul.includes(c)),
    pay: async (p, c) => {
      const t = monsters(p).find(t => hNeo(t) && t.soul.includes(c));
      if (!t) return false;
      hMove(t.soul, p.drop, c);
      await pay(p, {gauge: 1, life: 1});
    },
    run: async () => {
      if (G.resp) G.resp.nullified = true;
    },
  };
  const hDropAsSoul = (label, targets) =>
    hUse(
      label,
      (p, c) => targets(p, c).length,
      async (p, c, t) => {
        if (t && areaOf(t) && areaOf(c)) toZone(c, t.soul);
      },
      {declare: (p, c) => pick(p, 'ソウルに入れる先', targets(p, c))},
    );
  const hNamedUnit = n => x => hUnit(x) && hNamed(x, n);
  const hAsmo = hNamedUnit('アスモダイ');
  const hDrum = hNamedUnit('ドラム');
  const hJack = hNamedUnit('ジャックナイフ');
  const hSkull = x => hAttr(x, '髑髏武者');
  const hKnight = x => hAttr(x, '騎士');
  const hArmor = x => hAttr(x, 'アーマナイト');
  const hNeoTwo = t => hNeo(t) && hUnit(t) && t.d.size === 2;
  const hStarSides = p => hAttr(p.field.left, '星') && hAttr(p.field.right, '星');
  const hRecoverKnight = x => hKnight(x) && (hUnit(x) || x.d.type === 'item');
  const hBounce = async t => {
    if (t && areaOf(t)) await leave(t, () => toZone(t, G.p[t.owner].hand));
  };
  const hBackSoul = async (p, c) => {
    if (c.soul.length < 2 || !(await hConfirm(p, 'ソウル2枚を山札の下に置いて防ぐ？'))) return false;
    for (let i = 0; i < 2; i++) hMove(c.soul, p.deck, await pick(p, 'デッキの下に戻す', c.soul));
    return true;
  };
  const hBothSmall = p => [...opposing(p, 2), ...hItems(foe(p))];
  const hHandDrop = (label, can, pay, run) => ({handAct: {label, can, pay, run}, text: ['■【起動】' + label]});
  const hDiscardFee = n => async (p, c) => {
    await discardHand(p, c);
    await pay(p, {gauge: n});
  };
  const hLifeCharge = async p => {
    chargeTop(p, 1);
    draw(p, 1);
  };
  const hAttackEvent = (label, fn, test) => ({onAttack: fn, when: {onAttack: test || (() => true)}, text: ['■攻撃した時、' + label]});
  const hTeamKill = (label, fn, test) => ({onTeamHit: fn, when: {onTeamHit: test}, text: ['■味方がダメージを与えた時、' + label]});
  const hNameEnter = (k, label, fn) =>
    hEnter(
      label + '（同名ターン1回）',
      async (p, c) => {
        p.nameUsed[k] = G.turnNo;
        await fn(p, c);
      },
      p => p.nameUsed[k] !== G.turnNo,
    );
  const hReviveItem = async (p, x) => {
    if (!x || !p.drop.includes(x)) return;
    hMove(p.drop, p.hand, x);
    await equip(p, x);
    if (p.hand.includes(x)) hMove(p.hand, p.drop, x);
  };
  const hLady = p => monsters(p).filter(t => hBig(t) && hAttr(t, 'ドラゴンロード'));
  const hDeath = x => hAttr(x, '死');
  const hBlackKnight = x => hAttr(x, '黒騎士');
  const hBlackDragon = x => hAttr(x, '黒竜');
  const hDuel = x => hAttr(x, 'デュエルドラゴン');
  const hSlay = x => hAttr(x, '斬魔');
  const hOtherBlack = (p, c) => hWith(p, c, hBlackKnight);
  const hTotalSoul = p => fieldCards(p).reduce((n, t) => n + t.soul.length, 0);
  const hReveal = (n, f, label) => ({
    once: true,
    play: async p => {
      const ts = p.deck.splice(0, n);
      log('公開：' + ts.map(t => t.d.name).join('、'));
      const t = await pick(p, '手札に加える', ts.filter(f), true);
      if (t) {
        t.known = true;
        hMove(ts, p.hand, t);
      }
      p.drop.push(...ts);
    },
    text: ['上から' + n + '枚を公開し' + label + '1枚までを手札へ。残りを落とす（ターン1回）'],
  });
  const hRestoreWeapon = {
    label: 'ゲージ1で武器をスタンド',
    can: (p, c) => hWeapon(p) && p.field.item.soul.includes(c) && p.gauge.length && p.used[c.uid] !== G.turnNo,
    pay: hFee(1),
    run: async (p, c) => {
      p.used[c.uid] = G.turnNo;
      if (hWeapon(p) && p.field.item.soul.includes(c)) p.field.item.rest = false;
    },
  };
  const hSoulSide = a => ({...hSoulDrop('竜装機1枚までをソウルへ', hPart), when: {onEnter: (p, c) => areaOf(c) === a && p.drop.some(hPart)}});
  const hNeoAtt = (label, fn) => ({
    when: {onSoulAttack: (p, c, t) => hNeo(t)},
    onSoulAttack: fn,
    text: ['■ソウルの持ち主のネオドラゴンが攻撃した時、' + label],
  });
  const hShiftAll = async p => {
    const q = foe(p),
      free = [...AREAS],
      dest = [];
    for (const t of monsters(q).filter(x => AREAS.includes(areaOf(x)))) {
      const a = await ask(
        p,
        t.d.name + 'の移動先',
        free.map(value => ({label: AN[value], value})),
      );
      remove(free, a);
      dest.push([t, a]);
    }
    for (const [t] of dest) q.field[areaOf(t)] = null;
    for (const [t, a] of dest) q.field[a] = t;
  };
  const hDeathRush = async p => {
    const free = [...AREAS],
      sizes = new Set();
    while (sizes.size < 2 && !G.over) {
      const t = await pick(
        p,
        '死をコール',
        hFromDrop(p, x => hUnit(x) && hDeath(x) && !sizes.has(x.d.size)),
        true,
      );
      if (!t) break;
      const slots = free.filter(a => !(t.d.noCenter && a === 'center') && (!t.d.onlyArea || a === t.d.onlyArea));
      if (!slots.length) break;
      const a = await ask(
        p,
        'コール先',
        slots.map(value => ({label: AN[value], value})),
      );
      remove(free, a);
      sizes.add(t.d.size);
      await call(p, t, a, false, p.drop, {noRespond: true});
    }
    G.extraAttack = p.i;
  };
  const hDragonShield = {
    label: 'ディヴォーションウォール',
    can: (p, c) => foeAttacking(p) && monsters(p).some(t => hNeo(t) && t.soul.includes(c) && (hJack(t) || p.gauge.length)),
    pay: async (p, c) => {
      const t = monsters(p).find(x => hNeo(x) && x.soul.includes(c));
      if (!t) return false;
      if (!hJack(t)) await pay(p, {gauge: 1});
      hMove(t.soul, p.drop, c);
    },
    run: hNoAttack,
  };
  const hBeforeMain = (label, fn) => ({mainOpening: true, can: p => G.mainOpening === p.i, play: fn, text: ['自分のメイン開始時、' + label]});
  const hRaiseFist = p => fieldCards(p).filter(t => hNamedUnit('紅蓮')(t) || (hItems(p).includes(t) && hNamed(t, '拳')));
  const hSpirit = p => p.drop.filter(t => hSlay(t) || hAttr(t, '闘気')).length;
  const hRevealSlay = hReveal(3, hSlay, '斬魔');
  const hAttackShield = (label, can, fn) => ({
    counter: true,
    can: p => foeAttacking(p) && can(p),
    play: async p => {
      await hNoAttack();
      if (fn) await fn(p);
    },
    text: ['対抗 ／ ' + label + 'で攻撃を無効化'],
  });
  const hOnceAct = (label, can, fn, fee) =>
    hUse(label + '（ターン1回）', (p, c) => p.used[c.uid] !== G.turnNo && can(p, c), fn, {
      pay: async (p, c) => {
        p.used[c.uid] = G.turnNo;
        if (fee) return fee(p, c);
      },
    });
  const hTeamProtection = p => monsters(p).some(t => t.d.teamShield && !abilityOff(t));
  const hProtectedDead = (p, t) => hDeath(t) && hUnit(t) && p.sets.some(s => s.d.protectDead);
  const hDistinctAreas = async (p, ts) => {
    const slots = [...AREAS];
    while (ts.length && slots.length && !G.over) {
      const x = await pick(p, 'コールするモンスター', ts, true);
      if (!x) break;
      remove(ts, x);
      const areas = slots.filter(a => !(x.d.noCenter && a === 'center') && (!x.d.onlyArea || x.d.onlyArea === a));
      if (!areas.length || !p.drop.includes(x)) continue;
      const a = await ask(
        p,
        'コールする場所',
        areas.map(value => ({value, label: AN[value]})),
      );
      remove(slots, a);
      await call(p, x, a, false, p.drop, {noRespond: true, free: true});
    }
  };
  const hPPMove = hBurst('onFoeEnter', x => has(x, '移動'), '移動持ちの登場か移動');
  const hForce = {
    label: 'フォース・リベレート',
    can: (p, c) => p.gauge.length && p.forceTurn !== G.turnNo && monsters(p).some(t => hNeo(t) && t.soul.includes(c)),
    pay: async p => {
      p.forceTurn = G.turnNo;
      await pay(p, {gauge: 1});
    },
    run: async (p, c) => {
      const t = monsters(p).find(x => hNeo(x) && x.soul.includes(c));
      if (t) t.tm.stay = {};
    },
  };
  const hUnitSoul = (f, bonus, label) => ({
    ...hChoose(
      p => monsters(p).filter(f),
      (t, p, c) => {
        t.soul.push(c);
        c.movedToSoul = true;
      },
    ),
    soulAura: (p, t) => (hUnit(t) ? bonus : null),
    text: [label],
  });
  const hSmallAncient = t => hAncient(t) && t.d.size <= 1;
  const hHandGain = p => {
    if (!G.naturalDraw && G.phase !== 'deck' && hReactive(foe(p), 'onHandGain').length)
      (G.drawTriggers ||= []).push({owner: foe(p).i, gain: true});
  };
  const hIsKnight = x => hAttr(x, '竜騎士');
  const hWider = hMon('ワイダーサカー');
  const hWaterSmall = t => hUnit(t) && (hAttr(t, '水') || t.d.size <= 1);
  const hRecoverZero = t => hUnit(t) && t.d.size === 0;
  const hAllyBuff = (a, pow, def, crit, ...kw) => ({
    counter: true,
    ...hChoose(
      p => monsters(p).filter(hMon(a)),
      t => hMod(t, pow, def, crit, ...kw),
    ),
    text: ['対抗 ／ ' + a + 'に攻撃力＋' + pow + '・防御力＋' + def + ' ' + kw.join('・')],
  });
  const hFistLink = (p, atk) => hItems(p).filter(t => hNamed(t, '拳') && atk.includes(t));
  const hPRBreak = async p => hKillOne(p, hItems(foe(p)));
  const hPRBreakOnce = async (p, c) => {
    p.used[c.uid] = G.turnNo;
    await hPRBreak(p);
  };
  const hPRReady = (p, c) => p.used[c.uid] !== G.turnNo && !!foe(p).field.item;
  const hHyakkiCall = {gauge: 2, soul: {from: 'field', min: 1, max: 4, optional: true, filter: hMon('百鬼')}};
  const hAttackMine = (p, c, atk) => p.used[c.uid] !== G.turnNo && atk.some(t => hUnit(t) && !t.transformed);
  const hNeoPart = async p => {
    const x = await pick(p, 'ソウルに入れる竜装機', p.drop.filter(hPart));
    const t = await pick(p, 'ネオドラゴン', monsters(p).filter(hNeo));
    if (t && hMove(p.drop, t.soul, x)) await hSoulJoined(p, t, x);
  };
  const hPlays = {
    'H-SD01/0001': {
      cost: {gauge: 2, soul: {from: 'drop', max: 2, filter: x => x.d.name.includes('紅蓮')}},
      text: ['紅蓮2枚をドロップからソウルへ'],
    },
    'H-SD01/0003': {aura: p => (p.field.item?.d.name.includes('拳') ? {kw: ['移動']} : null), text: ['拳の装備中に移動']},
    'H-SD01/0004': {aura: p => (p.field.item ? {pow: 3000, def: 3000} : null), text: ['装備中に攻防＋3000']},
    'H-SD01/0008': {
      when: {onEnter: (p, c) => fieldCards(p).some(x => x !== c && x.d.name.includes('紅蓮'))},
      onEnter: async p => heal(p, 1),
      text: ['■登場した時、他の紅蓮があればライフ＋1'],
    },
    'H-SD01/0009': hBreak(p => [foe(p).field.center].filter(Boolean)),
    'H-SD01/0010': {
      once: true,
      can: p => p.life <= 4,
      play: async p => draw(p, Math.max(0, 3 - p.hand.length)),
      text: ['ライフ4以下 ／ 手札が3枚になるまで引く ／ ターン1回'],
    },
    'H-SD01/0011': guardFighter(p => {
      if (p.life === 1) draw(p, 1);
    }),
    'H-SD01/0012': {
      can: p => p.field.item?.d.attr.includes('武器'),
      play: async p => {
        chargeTop(p, 2);
        heal(p, 1);
      },
      text: ['武器の装備中 ／ ゲージ＋2・ライフ＋1'],
    },
    'H-SD01/0016': finisher(4, (p, q, w) => q.life <= 4 && !!w && !p.field.center),
    'H-SD02/0003': {
      heroCostDown: true,
      when: {
        onSpellUse: (p, c, used) =>
          used.d.type === 'spell' &&
          G.turn !== p.i &&
          !!G.battle &&
          p.used[c.uid] !== G.turnNo &&
          fieldCards(p).some(x => x.d.attr.includes('ヒーロー')),
      },
      onSpellUse: {
        declare: p =>
          pick(
            p,
            'ヒーローを選ぶ',
            fieldCards(p).filter(x => x.d.attr.includes('ヒーロー')),
          ),
        run: async (p, c, t) => {
          p.used[c.uid] = G.turnNo;
          if (t && areaOf(t)) {
            t.bm.pow = (t.bm.pow || 0) + 1000;
            t.bm.def = (t.bm.def || 0) + 1000;
          }
        },
      },
      text: ['ヒーローワールドの魔法のゲージを1軽減', '■相手ターンのバトル中に魔法を使った時、ヒーロー1枚の攻防＋1000 ／ ターン1回'],
    },
    'H-SD02/0008': hBreak(p => opposing(p, 2).filter(x => areaOf(x) !== 'center')),
    'H-SD02/0009': hBreak(p => opposing(p, 1), true),
    'H-SD02/0010': {
      counter: true,
      can: p => battling().some(x => x.owner === p.i && x.d.attr.includes('ヒーロー')),
      declare: p =>
        pick(
          p,
          'ヒーローを選ぶ',
          battling().filter(x => x.owner === p.i && x.d.attr.includes('ヒーロー')),
        ),
      play: boost(() => true, '', {pow: 3000, def: 3000, kw: ['反撃']}).play,
      text: ['対抗 ／ 自分のヒーローに攻防＋3000と反撃'],
    },
    'H-SD02/0011': {once: true, can: p => p.life <= 6, play: async p => draw(p, 2), text: ['ライフ6以下 ／ 2枚引く ／ ターン1回']},
    'H-SD02/0012': openShield,
    'H-SD02/0013': {
      play: async p => {
        chargeTop(p, 1);
        heal(p, 1);
      },
      text: ['ゲージ＋1・ライフ＋1'],
    },
    'H-SD02/0014': {
      counter: true,
      can: p => !p.survived && timing?.kind === 'damage' && timing.phase === 'before' && timing.p === p && timing.n >= p.life,
      play: async p => {
        p.survived = true;
        p.lifeGuard = G.turnNo;
      },
      text: ['■対抗 ／ ライフが0になるダメージを受ける前に使用。次に0になる時に1残す ／ 試合中1回'],
    },
    'H-SD02/0015': {
      acts: (p, c) =>
        p.gauge.length >= 2 && foe(p).field.item
          ? [
              {
                label: '【起動】相手のアイテムを破壊する（ゲージ2）',
                declare: p => foe(p).field.item,
                pay: p => pay(p, {gauge: 2}),
                value: async (p, c, t) => {
                  if (areaOf(c)) toDrop(c);
                  if (t && foe(p).field.item === t) await destroy(t);
                },
              },
            ]
          : [],
      text: ['■【起動】ゲージ2 ／ 自身をドロップに置き相手のアイテムを破壊'],
    },
    'H-SD02/0016': finisher(3, (p, q) => q.life <= 3 && monsters(p).some(x => x.d.attr.includes('ヒーロー')) && !monsters(q).length),
    'H-BT01/0001': {auraAll: (p, t) => (p.field.item === t && hFist(p) ? {crit: 1} : null), text: ['拳のアイテムに打撃力＋1']},
    'H-BT01/0002': {onEnter: destroyAllFoe, text: ['■登場した時、相手モンスターを全て破壊']},
    'H-BT01/0004': {
      aura: p => (p.drop.filter(x => hAttr(x, '怒羅魂頭')).length >= 3 ? {pow: 6000} : null),
      text: ['攻撃を引き受ける ／ ドロップに怒羅魂頭3枚以上で攻撃力＋6000'],
    },
    'H-BT01/0005': {
      when: {onHit: p => hEnemies(p).length > 0},
      onHit: {
        declare: p => pick(p, '破壊する対象を選ぶ', hEnemies(p)),
        run: async (p, c, t) => {
          if (t && areaOf(t)) await destroy(t);
        },
      },
      text: ['■ダメージを与えた時、相手モンスターかアイテムを破壊'],
    },
    'H-BT01/0006': hUse(
      '星を2枚まで捨て、同じ枚数引く',
      (p, c) => p.used[c.uid] !== G.turnNo && p.hand.some(x => hAttr(x, '星')),
      async (p, c) => {
        p.used[c.uid] = G.turnNo;
        draw(p, await hDiscard(p, 2, x => hAttr(x, '星'), true));
      },
    ),
    'H-BT01/0007': {
      callCan: () => false,
      undestroyable: true,
      noHandReturn: true,
      rideOnly: true,
      text: ['カードバーン専用 ／ 破壊・手札への移動を防ぐ'],
    },
    'H-BT01/0009': hUse(
      '竜騎士をレストして相手ゲージ−1',
      p => monsters(p).some(x => hAttr(x, '竜騎士') && !x.rest),
      async p => hDropGauge(foe(p)),
      {
        pay: async p => {
          const x = await pick(
            p,
            'レストする竜騎士を選ぶ',
            monsters(p).filter(x => hAttr(x, '竜騎士') && !x.rest),
          );
          if (!x) return false;
          x.rest = true;
        },
      },
    ),
    'H-BT01/0010': hBuffPunch,
    'H-BT01/0012': {
      ...hDestroyAct(3, hOpp),
      onEnter: async p => {
        hDropGauge(foe(p));
        chargeTop(p, 1);
      },
      text: ['■登場した時、相手ゲージ−1・自分ゲージ＋1', '■【起動】ゲージ3で相手のカードを1枚破壊'],
    },
    'H-BT01/0013': {
      when: {onEnter: p => hFromDrop(p, hLegend2).length > 0},
      onEnter: {declare: p => pick(p, 'ドロップからコールする', hFromDrop(p, hLegend2), true), run: (p, c, t) => hCallDrop(p, t)},
      text: ['■登場した時、レジェンドのサイズ2をドロップからコールできる'],
    },
    'H-BT01/0014': {
      counter: true,
      can: p => p.i !== G.turn && hFromDrop(p, hSmallStar).length > 0,
      declare: p => pick(p, 'ドロップからコールする', hFromDrop(p, hSmallStar)),
      play: (p, c, t) => hCallDrop(p, t),
      text: ['対抗 ／ 相手ターンにサイズ1以下の星をドロップからコール'],
    },
    'H-BT01/0016': {
      callCan: p => fieldCards(p).filter(x => hAttr(x, 'カルテットファイブ')).length >= 3,
      onCall: async (p, c) => {
        for (const m of monsters(p).filter(x => hAttr(x, 'カルテットファイブ'))) toZone(m, c.soul);
      },
      text: ['カルテットファイブ3枚以上でコール ／ 同属性のモンスターを全てソウルへ'],
    },
    'H-BT01/0017': hUse(
      '火星人ビリビリビーム',
      (p, c) => c.transformed && p.gauge.length && p.nameUsed.beam !== G.turnNo,
      async (p, c, name) => {
        log(p.name + 'の宣言：' + name);
        const hand = foe(p).hand;
        await ask(p, '相手の手札を確認', [{label: '確認', value: true}], false, null, {queue: hand.map(x => cardView(x))});
        if (hand.some(x => x.d.name === name)) await damage(foe(p), 2);
      },
      {
        declare: async p => {
          const names = [
            ...new Set(
              Object.values(D)
                .filter(x => x.type !== 'flag')
                .map(x => x.name),
            ),
          ].sort((a, b) => a.localeCompare(b, 'ja'));
          const groups = Array.from({length: Math.ceil(names.length / 40)}, (_, i) => names.slice(i * 40, i * 40 + 40));
          const group = await ask(
            p,
            '宣言するカード名の範囲を選ぶ',
            groups.map(g => ({label: g[0] + ' 〜 ' + g.at(-1), value: g})),
          );
          return ask(
            p,
            'カード名を宣言する',
            group.map(name => ({label: name, value: name})),
          );
        },
        pay: async p => {
          p.nameUsed.beam = G.turnNo;
          await pay(p, {gauge: 1});
        },
      },
    ),
    'H-BT01/0018': {
      handCounter: {
        label: 'センターで攻撃を引き受ける',
        can: p => foeAttacking(p) && p.gauge.length > 0,
        pay: p => pay(p, {gauge: 1}),
        run: async (p, c) => {
          if (!p.hand.includes(c) || !G.battle) return;
          await call(p, c, 'center', false, p.hand, {free: true, noRespond: true});
          if (G.battle && p.field.center === c) G.battle.target = c;
        },
      },
      text: ['■【対抗】【起動】ゲージ1でセンターにコールして攻撃対象を変更'],
    },
    'H-BT01/0019': {...hSearch(x => hAttr(x, 'ブレイブマシン')), text: ['ブレイブマシンを1枚まで探す ／ ターン1回']},
    'H-BT01/0020': {aura: p => (monsters(p).some(x => isBuddyMonster(p, x)) ? {kw: ['貫通']} : null), text: ['バディが場にいる間は貫通']},
    'H-BT01/0021': hBuffPunch,
    'H-BT01/0023': {
      counter: true,
      can: p => foeAttacking(p) && monsters(p).includes(G.battle.target),
      declare: p =>
        pick(
          p,
          '守るモンスターを選ぶ',
          battling().filter(x => x.owner === p.i && x.d.type === 'monster'),
        ),
      play: boost(() => true, '', {pow: 0, def: 4000, kw: ['反撃']}).play,
      text: ['対抗 ／ 攻撃されたモンスターに防御力＋4000・反撃'],
    },
    'H-BT01/0025': finisher(4, (p, q, w) => q.life <= 4 && bothOpen(p, q) && w?.d.name.includes('拳'), true),
    'H-BT01/0026': {
      can: p => p.life <= 6 && !!hOpp(p).length,
      declare: p => pick(p, '破壊するカードを選ぶ', hOpp(p)),
      play: async (p, c, t) => {
        if (t && areaOf(t)) await destroy(t);
        await damage(foe(p), 2);
      },
      text: ['ライフ6以下 ／ 相手の場から1枚破壊して相手にダメージ2'],
    },
    'H-BT01/0028': {onDestroyHit: async (p, c) => hMod(c, 0, 0, 0, '2回攻撃'), text: ['■攻撃で破壊した時、2回攻撃を得る']},
    'H-BT01/0029': {suppressDragonLink: true, text: ['サイズ3の怒羅魂頭のライフリンクを無効化']},
    'H-BT01/0030': {
      can: size3,
      play: async p => {
        await destroyAllFoe(p);
        if (!G.over) await damage(foe(p), 2);
      },
      text: ['サイズ3がいる時、相手モンスターを全て破壊し相手にダメージ2'],
    },
    'H-BT01/0031': {guardStars: true, text: ['左右の星を破壊から守る']},
    'H-BT01/0033': {
      ...hUniq,
      alwaysActive: true,
      muteOpposite: p => hAttr(p.field.left, '星') && hAttr(p.field.right, '星'),
      text: ['設置 ／ 両脇に星がいる間、相手の場とソウルの能力を無効化'],
    },
    'H-BT01/0034': hDestroyAct(2, p => monsters(foe(p)), true),
    'H-BT01/0036': {onDestroyHit: async p => chargeTop(p, 1), text: ['■攻撃で破壊した時、ゲージ＋1']},
    'H-BT01/0038': {quartetWeapon: true, text: ['変身中はセンターのカルテットファイブ越しに攻撃可能']},
    'H-BT01/0039': {once: true, play: async p => chargeTop(p, 4), text: ['ゲージ＋4 ／ ターン1回']},
    'H-BT01/0040': finisher(5, (p, q, w) => bothOpen(p, q) && w?.transformed && w.d.name === 'アルティメット・カードバーン'),
    'H-BT01/0041': finisher(3, (p, q, w) => q.life <= 3 && w?.transformed && w.d.name === '爆逮 ランペイジソニック'),
    'H-BT01/0044': {
      aura: p => (new Set(p.drop.filter(x => x.d.type === 'monster').map(x => x.d.name)).size >= 5 ? {pow: 3000, kw: ['貫通']} : null),
      text: ['ドロップのモンスター5種以上で攻撃力＋3000・貫通'],
    },
    'H-BT01/0047': hBreak(hAll, true),
    'H-BT01/0048': {set: true, auraAll: (p, t) => (isBuddyMonster(p, t) ? {kw: ['貫通']} : null), text: ['設置 ／ バディに貫通を付与']},
    'H-BT01/0049': {onDestroyHit: async p => heal(p, 2), text: ['■攻撃で破壊した時、ライフ＋2']},
    'H-BT01/0050': hUse(
      'レストして相手の防御力2000以下を全て破壊',
      (p, c) => size3(p) && !c.rest,
      async p => hClear(monsters(foe(p)).filter(x => val(x, 'def') <= 2000)),
      {pay: (p, c) => (c.rest = true)},
    ),
    'H-BT01/0051': hUse(
      'レストして相手モンスターの防御力−5000',
      (p, c) => size3(p) && !c.rest,
      async p => monsters(foe(p)).forEach(x => hMod(x, 0, -5000)),
      {pay: (p, c) => (c.rest = true)},
    ),
    'H-BT01/0052': {
      once: true,
      play: async p => {
        draw(p, 3);
        await hDiscard(p, 2);
      },
      text: ['3枚引き2枚捨てる ／ ターン1回'],
    },
    'H-BT01/0053': {...hUniq, ...hMainLife},
    'H-BT01/0057': {attackWithCenter: true, text: ['センターに味方がいても攻撃可能']},
    'H-BT01/0058': {
      ...hChoose(
        p => monsters(p).filter(x => sizeOf(x) >= 2 && hAttr(x, '星')),
        t => hMod(t, 0, 0, 0, '2回攻撃'),
      ),
      text: ['サイズ2以上の星に2回攻撃'],
    },
    'H-BT01/0060': hUse(
      'ゲージ1で攻撃力＋2000・貫通',
      p => p.gauge.length > 0,
      async (p, c) => hMod(c, 2000, 0, 0, '貫通'),
      {pay: p => pay(p, {gauge: 1})},
    ),
    'H-BT01/0061': {
      onAttack: async p => {
        if (p.gauge.length) await pay(p, {gauge: 1});
      },
      text: ['■攻撃した時、ゲージ1を払う'],
    },
    'H-BT01/0063': {
      ...hSearch(x => x.d.type === 'monster' && x.d.size <= 2 && hAttr(x, 'カルテットファイブ')),
      text: ['サイズ2以下のカルテットファイブを1枚まで探す ／ ターン1回'],
    },
    'H-BT01/0064': {
      counter: true,
      can: p => G.resp?.spell && G.resp.by === foe(p),
      play: async () => {
        if (G.resp) G.resp.nullified = true;
      },
      text: ['対抗 ／ 相手の魔法を無効化'],
    },
    'H-BT01/0065': {
      counter: true,
      can: p => G.callResp?.by === foe(p) && G.callResp.card === foe(p).field.center && sizeOf(G.callResp.card) <= 2,
      declare: () => G.callResp?.card,
      play: async (p, c, t) => {
        if (t && areaOf(t)) t.rest = true;
      },
      text: ['対抗 ／ 相手センターに登場するサイズ2以下をレスト'],
    },
    'H-BT01/0066': {
      counter: true,
      once: true,
      can: p => p.heroKills >= 2 && !!p.field.item,
      declare: p => p.field.item,
      play: async (p, c, t) => {
        heal(p, 2);
        if (t && p.field.item === t) t.rest = false;
      },
      text: ['対抗 ／ ヒーローが攻撃で2枚以上破壊したターンに回復2・アイテムをスタンド'],
    },
    'H-BT01/0068': hMainLife,
    'H-BT01/0069': {
      counter: true,
      ...hChoose(
        () => battling().filter(x => x.d.type === 'monster'),
        t => {
          const n = hAttr(t, '戦神機') ? 4000 : 0;
          hMod(t, n, n, 0, '反撃');
        },
      ),
      text: ['対抗 ／ 反撃と戦神機への攻防＋4000'],
    },
    'H-BT01/0074': {aura: p => (p.field.item ? {pow: 2000, def: 2000} : null), text: ['装備中に攻防＋2000']},
    'H-BT01/0075': hBreak(() => allMonsters().filter(x => val(x, 'pow') <= 6000), true),
    'H-BT01/0076': {...hRecover(x => x.d.type === 'item'), text: ['ドロップからアイテム1枚を回収']},
    'H-BT01/0077': {...hRecover(x => hNamed(x, 'ドラゴンシールド')), text: ['ドロップからドラゴンシールド1枚を回収']},
    'H-BT01/0081': {
      counter: true,
      ...boost(x => x.d.type === 'monster' && hAttr(x, '怒羅魂頭'), '怒羅魂頭を選ぶ', {pow: 3000, def: 3000, kw: ['反撃']}),
      text: ['対抗 ／ 怒羅魂頭に攻防＋3000・反撃'],
    },
    'H-BT01/0082': openShield,
    'H-BT01/0087': {...hChoose(monsters, t => hMod(t, 2000, 0, 0, '貫通')), text: ['味方1枚に攻撃力＋2000・貫通']},
    'H-BT01/0094': {
      play: async p => hClear(monsters(foe(p)).filter(x => Math.min(val(x, 'pow'), val(x, 'def')) <= 3000)),
      text: ['攻撃力か防御力が3000以下の相手モンスターを全て破壊'],
    },
    'H-BT01/0095': {
      ...hChoose(monsters, t => {
        hMod(t, 5000, 0, 0, '貫通');
        t.tm.toGauge = true;
      }),
      text: ['攻撃力＋5000・貫通 ／ 終了時にゲージへ'],
    },
    'H-BT01/0102': {
      when: {onEnter: p => p.life > 2},
      onEnter: async p => {
        if (
          await ask(p, 'ライフ2を払って探す？', [
            {label: '払う', value: true},
            {label: 'やめる', value: false},
          ])
        ) {
          payLife(p, 2);
          await searchDeck(
            p,
            x => ['終焉魔竜 アジ・ダハーカ', 'ドラゴンスローン 竜の玉座'].includes(x.d.name),
            '手札に加えるカードを選ぶ',
            true,
          );
        }
      },
      text: ['■登場した時、ライフ2でアジ・ダハーカか竜の玉座を探す'],
    },
    'H-BT01/0103': {
      set: true,
      can: p => p.flag === 'ドラゴン・アイン',
      throne: true,
      undestroyable: true,
      noHandReturn: true,
      text: ['ドラゴン・アイン用 ／ サイズ上限4・アイテムと自身を守る'],
    },
    'H-BT01/0104': {
      callCan: () => false,
      disableTargetSoul: true,
      fieldCounter: {
        label: '単独攻撃を無効化',
        can: p => foeAttacking(p) && G.battle.atk.length === 1 && G.battle.target === 'fighter',
        run: async () => {
          if (G.battle) G.battle.nullified = true;
        },
      },
      text: ['専用装備 ／ 攻撃先のソウルガードを無効化', '■【対抗】【起動】自分への単独攻撃を無効化'],
    },
    'H-EB01/0001': {
      cost: {soul: {from: 'field', max: 99, optional: true, filter: x => hAttr(x, 'アーマナイト')}},
      aura: (p, c) => ({pow: c.soul.length * 3000}),
      text: ['センター不可 ／ 場のアーマナイトを任意枚数ソウルへ ／ 1枚ごとに攻撃力＋3000'],
    },
    'H-EB01/0002': {centerAttackOnly: true, text: ['左右のモンスターへの攻撃不可']},
    'H-EB01/0003': {
      onEnter: async p => {
        chargeTop(p, 1);
        heal(p, 1);
      },
      afterCombat: async (p, c) => toDrop(c),
      text: ['■登場した時、ゲージとライフ＋1', '■バトル終了時にドロップへ'],
    },
    'H-EB01/0004': {
      when: {onAttack: (p, c, a) => p.used[c.uid] !== G.turnNo && a.some(x => x !== c && hAttr(x, 'ヒーロー'))},
      onAttack: {
        declare: (p, c, a) => pick(p, 'スタンドさせるカードを選ぶ', a),
        run: async (p, c, t) => {
          p.used[c.uid] = G.turnNo;
          if (t && areaOf(t)) {
            t.rest = false;
            if (t.transformed && t.d.transform) await damage(foe(p), 1);
          }
        },
      },
      text: ['■他のヒーローと連携攻撃した時、1枚スタンド ／ 変身なら相手にダメージ1'],
    },
    'H-EB01/0005': {
      cost: {gauge: 2, soul: {from: 'field', names: ['兄弟竜 フンバルティス', '兄弟竜 キバルティス']}},
      text: ['場から兄弟竜2種をソウルに入れる'],
    },
    'H-EB01/0006': {
      aura: p => (hWeapon(p) && p.field.item.soul.length >= 3 ? {kw: ['貫通'], crit: p.field.item.soul.length >= 5 ? 1 : 0} : null),
      text: ['武器のソウル3枚以上で貫通、5枚以上で打撃力＋1'],
    },
    'H-EB01/0007': {
      ...hUse(
        'ゲージ1で武器をソウルへ',
        (p, c) => p.gauge.length && p.used[c.uid] !== G.turnNo && hWeapons(p).length,
        async (p, c, t) => {
          p.used[c.uid] = G.turnNo;
          if (areaOf(c)) hMove(p.hand, c.soul, t) || hMove(p.drop, c.soul, t);
        },
        {pay: p => pay(p, {gauge: 1}), declare: p => pick(p, '武器を選ぶ', hWeapons(p))},
      ),
      aura: (p, c) => ({
        crit: c.soul.filter(x => hAttr(x, '武器')).reduce((n, x) => n + x.d.crit, 0),
        kw: c.soul.length >= 3 ? ['貫通'] : [],
      }),
    },
    'H-EB01/0008': {
      onEnter: async p => hFreeDrop(p, x => hMon('Dエネミー')(x) && x.d.size === 0, 2),
      text: ['■登場した時、サイズ0のDエネミーを2枚までドロップから無料コール'],
    },
    'H-EB01/0009': {sneak: true, onHit: async p => heal(p, 1), text: ['潜影', '■ダメージを与えた時、ライフ＋1']},
    'H-EB01/0010': hUse(
      'レストしてコンストラクトをドロップから無料コール',
      (p, c) => !c.rest && p.drop.some(hMon('コンストラクト')),
      async p => hFreeDrop(p, hMon('コンストラクト')),
      {pay: (p, c) => (c.rest = true)},
    ),
    'H-EB01/0012': {
      onEnter: {
        declare: p => pick(p, '破壊するモンスターを選ぶ', monsters(foe(p))),
        run: async (p, c, t) => {
          if (t && areaOf(t)) await destroy(t);
        },
      },
      when: {onEnter: p => monsters(foe(p)).length > 0},
      alsoTransform: true,
      text: ['■登場した時と変身した時、相手モンスター1枚を破壊'],
    },
    'H-EB01/0013': {
      can: p => p.buddyCalled && hBuddyDrop(p).length,
      declare: p => pick(p, 'バディを選ぶ', hBuddyDrop(p)),
      play: async (p, c, t) => {
        await hCallDrop(p, t);
        heal(p, 1);
      },
      text: ['バディコール済みならドロップからバディをコール・回復1'],
    },
    'H-EB01/0014': {
      when: {onEnter: (p, c) => ['left', 'right'].includes(areaOf(c)) && p.gauge.length >= 2},
      onEnter: async p => {
        if (await hConfirm(p, 'ゲージ2でライフを2回復する？')) {
          await pay(p, {gauge: 2});
          heal(p, 2);
        }
      },
      text: ['■左右に登場した時、ゲージ2で回復2'],
    },
    'H-EB01/0015': hBreak(hAll),
    'H-EB01/0016': {...hRecover(hMon('デュエルドラゴン')), text: ['ドロップからデュエルドラゴン1枚を回収']},
    'H-EB01/0017': {
      can: p => new Set(p.drop.filter(x => hAttr(x, 'デュエルドラゴン')).map(x => x.d.name)).size >= 3,
      play: p => hDeckCall(p, hMon('デュエルドラゴン')),
      text: ['ドロップにデュエルドラゴン3種以上で山札からコール'],
    },
    'H-EB01/0018': {
      ...guardFighter(p => heal(p, 1)),
      can: p => foeAttacking(p) && G.battle.target === 'fighter' && hWeapon(p),
      text: ['対抗 ／ 武器装備時、自分への攻撃を無効化・回復1'],
    },
    'H-EB01/0019': {
      play: async p => {
        let win = 0,
          loss = 0;
        for (let n = 0; n < 3; n++) {
          if (await janken(p)) win++;
          else if (!G.jankenTie) loss++;
        }
        if (win) draw(p, win);
        if (loss === 3) draw(foe(p), 3);
      },
      text: ['ジャンケン3回 ／ 勝った数だけ引く。全敗なら相手が3枚引く'],
    },
    'H-EB01/0020': {...hUniq, ...hOnDraw},
    'H-EB01/0021': {
      ...hChoose(
        p => opposing(foe(p), 1),
        async (t, p) => {
          for (let i = 0; i < 3; i++) {
            const x = await pick(
              p,
              '同名カードを手札に加える',
              p.deck.filter(x => x.d.name === t.d.name),
              true,
            );
            if (!x) break;
            hMove(p.deck, p.hand, x);
            x.known = true;
          }
          shuffle(p.deck);
        },
      ),
      text: ['自分のサイズ1以下と同名のカードを山札から3枚まで取得'],
    },
    'H-EB01/0022': {
      cost: {dropTrait: 'lifelink'},
      play: p => hDeckCall(p, x => hMon('ネイキッドドラゴン')(x) && x.d.size === 3),
      text: ['ライフリンク持ちを場からドロップ ／ 山札からサイズ3のネイキッドドラゴンをコール'],
    },
    'H-EB01/0023': {
      bothTurns: true,
      counterAct: true,
      ...hUse(
        'Dエネミー2枚を捨てて1枚破壊',
        p => hDemonSources(p).length >= 2 && allMonsters().length,
        async (p, c, t) => {
          if (t && areaOf(t)) await destroy(t);
        },
        {
          pay: async p => (await hDiscard(p, 2, x => hAttr(x, 'Dエネミー'))) === 2,
          declare: p => pick(p, '破壊するモンスターを選ぶ', allMonsters()),
        },
      ),
    },
    'H-EB01/0024': {saveDungeon: true, text: ['サイズ3のダンジョンワールドの味方を自身と引き換えに場に残せる']},
    'H-EB01/0026': hBreak(p => monsters(foe(p)).filter(x => val(x, 'def') <= 3000), true),
    'H-EB01/0027': {
      ...hBattlePair('Dエネミー', async p => chargeTop(p, 1)),
      text: ['■Dエネミーがいて攻撃で破壊した時かダメージを与えた時、ゲージ＋1'],
    },
    'H-EB01/0028': {
      can: p => p.life <= 5 && monsters(p).some(hMon('Dエネミー')) && hAttr(p.field.item, '冒険者'),
      play: async p => {
        await destroyAllFoe(p);
        if (!G.over) await damage(foe(p), 3);
      },
      text: ['ライフ5以下・Dエネミーと冒険者装備 ／ 相手モンスター全破壊・ダメージ3'],
    },
    'H-EB01/0029': {
      once: true,
      can: p => monsters(p).filter(hMon('アースガルド')).length >= 2,
      declare: p => (p.life <= 4 ? hOption(p, '効果を選ぶ', ['ゲージとドロー', 'アースガルドの魔法を探す']) : 0),
      play: async (p, c, t) => {
        if (t) await searchDeck(p, x => x.d.type === 'spell' && hAttr(x, 'アースガルド'), '魔法を選ぶ', true);
        else {
          chargeTop(p, 1);
          draw(p, 1);
        }
      },
      text: ['アースガルド2枚以上 ／ ゲージとドロー、またはライフ4以下で魔法を探す'],
    },
    'H-EB01/0030': {
      counter: true,
      can: p => hCount(p, '黒竜') >= 2,
      play: async p => {
        p.spiritBonus = (p.spiritBonus || 0) + 1;
      },
      text: ['黒竜2枚以上 ／ このターンの霊撃＋1'],
    },
    'H-EB01/0031': {effectImmune: true, noHandReturn: true, text: ['効果破壊と手札への移動を防ぐ']},
    'H-EB01/0032': {
      set: true,
      can: (p, c) => hUniq.can(p, c) && p.nameUsed[c.d.name] !== G.turnNo,
      onRide: async (p, c) => {
        p.nameUsed[c.d.name] = G.turnNo;
        draw(p, 2);
        toDrop(c);
      },
      text: ['■搭乗した時、2枚引いて自身をドロップ ／ ターン中は再設置不可'],
    },
    'H-EB01/0033': {
      counter: true,
      cost: {gauge: 2, dropFist: true},
      play: async p => {
        p.noAttackDamage = G.turnNo;
      },
      text: ['対抗 ／ 拳をドロップし、ターン中の攻撃ダメージを0にする'],
    },
    'H-EB01/0037': {
      ...hUse(
        '武器のソウルへ入れる',
        p => p.life <= 5 && hWeapon(p),
        async (p, c) => {
          if (hWeapon(p)) toZone(c, p.field.item.soul);
        },
      ),
      soulAura: (p, t) => (hAttr(t, '武器') ? {pow: 5000} : null),
    },
    'H-EB01/0040': {can: p => !!p.field.item, play: p => hClear(opposing(p, 2)), text: ['装備中、相手のサイズ2以下を全て破壊']},
    'H-EB01/0041': {
      can: p => !!p.field.item,
      play: async p => {
        chargeTop(p, 2);
        heal(p, 1);
      },
      text: ['装備中、ゲージ＋2・ライフ＋1'],
    },
    'H-EB01/0043': {
      cost: {mill: 5},
      can: p => !!p.field.item,
      declare: p => pick(p, 'ソウルを増やすカードを選ぶ', fieldCards(p)),
      play: async (p, c, t) => {
        if (t && areaOf(t)) hMove(p.drop, t.soul, await pick(p, 'ソウルに入れるカードを選ぶ', p.drop));
      },
      text: ['装備中、山札5枚をドロップ ／ ドロップ1枚を場のカードのソウルへ'],
    },
    'H-EB01/0044': {
      play: async p => {
        let n = 0;
        while (!G.over) {
          const t = await pick(p, 'ドロップする髑髏武者を選ぶ', monsters(p).filter(hMon('髑髏武者')), true);
          if (!t) break;
          toDrop(t);
          n++;
        }
        if (n) draw(p, n);
      },
      text: ['髑髏武者を好きな数ドロップして同じ枚数引く'],
    },
    'H-EB01/0045': {
      once: true,
      play: async p => {
        chargeTop(p, 4);
        chargeTop(foe(p), 4);
      },
      text: ['両者のゲージ＋4 ／ ターン1回'],
    },
    'H-EB01/0046': {onDefend: pierceOff, text: ['■攻撃された時、攻撃したカードの貫通を無効化']},
    'H-EB01/0050': {
      callCan: p => hAttr(p.buddy, '冒険者'),
      aura: p => (fieldCards(p).some(x => hNamed(x, 'アカツキ')) || p.drop.some(x => hNamed(x, 'ミッション')) ? {kw: ['移動']} : null),
      text: ['バディが冒険者ならコール可能 ／ アカツキまたはドロップのミッションで移動'],
    },
    'H-EB01/0051': {
      ...hLink('冒険者', async p => hSoulMission(p, await pick(p, 'ミッションを選ぶ', hMission(p), true))),
      text: ['■冒険者と連携攻撃した時、ミッションのソウル＋1'],
    },
    'H-EB01/0052': {onDefend: async (p, c) => pierceOff(p, c, hOpp(p)), text: ['■攻撃された時、相手の場の貫通を無効化']},
    'H-EB01/0053': {
      counter: true,
      can: p => !p.field.center,
      play: async p => {
        p.damageDown = {turn: G.turnNo, n: 3};
      },
      text: ['自分のセンターが空なら次のダメージを3軽減'],
    },
    'H-EB01/0054': {
      set: true,
      soulFaceDown: true,
      adventureMission: true,
      onAdventureLink: hSoulMission,
      text: ['■冒険者が連携攻撃した時にソウル＋1 ／ 2枚以上で手札とゲージに分けて回復1'],
    },
    'H-EB01/0055': {
      counter: true,
      once: true,
      can: p => p.life <= 4 && ((G.phase === 'final' && p.i === G.turn) || p.drop.length > 0),
      declare: async p =>
        G.phase === 'final' && p.i === G.turn && (!p.drop.length || !(await hOption(p, '効果を選ぶ', ['2枚引く', 'ドロップから山札の上へ'])))
          ? null
          : pick(p, '山札の上に置くカードを選ぶ', p.drop),
      play: async (p, c, t) => {
        if (!t) draw(p, 2);
        else if (p.drop.includes(t)) {
          remove(p.drop, t);
          p.deck.unshift(t);
        }
      },
      text: ['ライフ4以下 ／ 2枚引くかドロップ1枚を山札の上へ'],
    },
    'H-EB01/0056': {
      can: p => monsters(p).some(x => sizeOf(x) === 3 && hAttr(x, '深淵')) && !!foe(p).field.item,
      declare: p => foe(p).field.item,
      play: async (p, c, t) => {
        if (t && areaOf(t)) await destroy(t);
        const m = await pick(p, 'ソウルに入れる（キャンセルでゲージ）', monsters(p), true);
        if (m) {
          m.soul.push(c);
          c.movedToSoul = true;
        } else {
          p.gauge.push(c);
          c.inGauge = true;
        }
      },
      text: ['深淵のサイズ3がいる時、相手アイテムを破壊して自身をソウルかゲージへ'],
    },
    'H-EB01/0057': {
      auraAll: (p, t) => (t.d.transform || t.d.ride || t.d.rideOnly ? {pow: 1000, def: 1000} : null),
      text: ['変身・搭乗持ちに攻防＋1000'],
    },
    'H-EB01/0058': {
      counter: true,
      ...hChoose(
        p => fieldCards(p).filter(x => hAttr(x, 'ヒーロー')),
        t => {
          t.tm.stay = {};
        },
      ),
      text: ['対抗 ／ ヒーロー1枚を次の破壊から守る'],
    },
    'H-EB01/0059': finisher(3, (p, q, w) => q.life <= 3 && w?.transformed && (w.d.ride || w.d.rideOnly)),
    'H-EB01/0060': {
      counter: true,
      can: p =>
        p.field.item?.transformed &&
        p.field.item.d.transform &&
        timing?.kind === 'damage' &&
        timing.phase === 'after' &&
        timing.dealtBy === p &&
        p.hand.some(x => x.d.transform && canPay(p, x.d.transformCost, x)),
      play: async p => {
        const t = await pick(
          p,
          '変身するカードを選ぶ',
          p.hand.filter(x => x.d.transform && canPay(p, x.d.transformCost, x)),
        );
        if (t) {
          if (p.field.item) toDrop(p.field.item);
          await transformCard(p, t);
        }
      },
      text: ['対抗 ／ 変身中に相手にダメージを与えた後で変身を交代'],
    },
    'H-TD01/0002': breakSmall(),
    'H-TD01/0006': starBonus({kw: ['貫通']}),
    'H-TD01/0007': starBonus({kw: ['移動']}),
    'H-TD01/0009': starBonus({def: 2000}),
    'H-TD01/0010': hBreak(() => G.p.flatMap(q => [q.field.item, ...q.sets.filter(x => x.d.type === 'spell')]).filter(Boolean)),
    'H-TD01/0011': exchangeHand,
    'H-TD01/0012': {
      counter: true,
      ...boost(x => x.d.attr.includes('ネオドラゴン'), 'ネオドラゴンを選ぶ', {pow: 3000, def: 3000, kw: ['反撃']}),
      text: ['対抗 ／ ネオドラゴンに攻防＋3000と反撃'],
    },
    'H-TD01/0013': {
      counter: true,
      can: p => G.turn !== p.i && G.resp?.spell && G.resp.by === foe(p),
      play: async () => {
        if (G.resp) G.resp.nullified = true;
      },
      text: ['対抗 ／ 相手ターンに相手の魔法を無効化'],
    },
    'H-TD01/0014': guardFighter(p => chargeTop(p, 1)),
    'H-TD01/0015': {onEquip: async p => heal(p, 1), text: ['■装備した時、ライフ＋1']},
    'H-TD01/0017': finisher(4, (p, q, w) => q.life <= 4 && !p.field.center && w?.d.attr.includes('武器')),
    'H-TD02/0001': {
      cost: {gauge: 2, soul: {from: 'drop', max: 1, filter: x => x.d.attr.includes('百鬼')}},
      aura: (p, c) => (p.field.center === c ? {kw: ['2回攻撃']} : null),
      text: ['百鬼1枚をドロップからソウルへ ／ センターで2回攻撃'],
    },
    'H-TD02/0003': breakSmall((p, c) => p.field.center === c && fieldCards(p).some(x => x !== c && x.d.attr.includes('百鬼'))),
    'H-TD02/0007': {aura: (p, c) => (p.field.center === c ? {def: 2000, crit: 1} : null), text: ['センターで防御力＋2000・打撃力＋1']},
    'H-TD02/0009': {
      play: async p => {
        await damage(foe(p), 1);
        heal(p, 1);
      },
      text: ['相手にダメージ1 ／ 自分のライフ＋1'],
    },
    'H-TD02/0010': hBreak(p => opposing(p, 1), true, 1),
    'H-TD02/0011': exchangeHand,
    'H-TD02/0012': {
      set: true,
      can: (p, c) => !p.sets.some(x => x.d.name === c.d.name),
      onOwnDestroyed: async p => chargeTop(p, 1),
      text: ['■設置 ／ 自分のモンスターが破壊された時、ゲージ＋1'],
    },

    'H-TD02/0013': hShield(p => fieldCards(p).some(x => x.d.attr.includes('百鬼'))),
    'H-TD02/0016': finisher(3, (p, q, w) => !!p.field.center && w?.d.attr.includes('武器')),
    'H-BT02/0001': {cost: {gauge: 2, soul: {from: 'hand', max: 1}}, centerAttackOnly: true, text: ['手札1枚をソウルへ ／ 左右には攻撃不可']},
    'H-BT02/0002': {
      bothTurns: true,
      counterAct: true,
      actInAttack: true,
      ...hUse(
        '単独攻撃を無効化されなくする',
        (p, c) => p.gauge.length && !c.tm.notNullified,
        async (p, c) => {
          c.tm.notNullified = true;
        },
        {pay: p => pay(p, {gauge: 1})},
      ),
    },
    'H-BT02/0003': {
      sneak: true,
      counterAct: true,
      bothTurns: true,
      actInAttack: true,
      ...hUse(
        'モンスター以外を捨ててスタンド',
        (p, c) => c.rest && p.hand.some(x => !hUnit(x)),
        async (p, c) => {
          c.rest = false;
        },
        {pay: p => hDiscardOne(p, x => !hUnit(x))},
      ),
    },
    'H-BT02/0005': {
      when: {dropStart: p => p.life > 1},
      dropStart: async (p, c) => {
        if (p.drop.includes(c) && (await hConfirm(p, 'ライフ1でドロップからコール？'))) {
          payLife(p, 1);
          await hCallDrop(p, c);
        }
      },
      text: ['■自分のターン開始時、ライフ1でドロップからコール可能'],
    },
    'H-BT02/0006': {
      cost: {gauge: 3, topChoice: 3},
      onCall: async (p, c) => {
        const a = p.deck.splice(0, 3);
        const t = await pick(p, 'ソウルに入れる1枚を選ぶ', a);
        hMove(a, c.soul, t);
        p.drop.push(...a);
      },
      text: ['山札上3枚のうち1枚をソウル、残りをドロップへ'],
    },
    'H-BT02/0007': {cost: {gauge: 2, soul: {from: 'hand', max: 99, optional: true}}, text: ['手札を好きな枚数ソウルへ']},
    'H-BT02/0008': hSoulDrop('ドロップからモンスター1枚までソウルへ', hUnit),
    'H-BT02/0010': {
      sneak: true,
      callCan: p => monsters(p).some(x => hNamed(x, '月影') && monsters(p).some(y => x !== y && hNamed(y, '白夜'))),
      onCall: async (p, c) => {
        for (const n of ['月影', '白夜']) {
          const t = await pick(
            p,
            n + 'を選ぶ',
            monsters(p).filter(x => hNamed(x, n)),
          );
          if (t) toZone(t, c.soul);
        }
      },
      text: ['場の月影・白夜を1枚ずつソウルへ ／ 潜影'],
    },
    'H-BT02/0011': hEnter('サイズ1以下の忍者を探す', p =>
      searchDeck(p, x => hAttr(x, '忍者') && x.d.size != null && x.d.size <= 1, '忍者を選ぶ', true),
    ),
    'H-BT02/0012': hClone('ゲージ1でセンターにコールして攻撃対象を変更'),
    'H-BT02/0013': {
      dropMain: async (p, c) => {
        if (p.life > 1 && p.drop.includes(c) && (await hConfirm(p, 'ライフ1で村雨を手札に戻す？'))) {
          payLife(p, 1);
          addFromDrop(p, [c]);
        }
      },
      onOwnTurnEnd: async (p, c) => destroy(c),
      text: ['■メインフェイズ開始時にライフ1で回収', '■ターン終了時、自身を破壊'],
    },
    'H-BT02/0015': hEnter('ゲージ＋1', hCharge(1)),
    'H-BT02/0016': {onTurnStart: async p => damage(p, 1), text: ['■自分のターン開始時、自分にダメージ1']},
    'H-BT02/0017': hSoulDrop('竜装機を3枚までソウルへ', x => hAttr(x, '竜装機'), 3),
    'H-BT02/0018': {cost: {discardAttr: '竜装機'}, once: true, play: hDraw(2), text: ['竜装機を1枚捨て2枚引く ／ ターン1回']},
    'H-BT02/0019': {
      counter: true,
      can: p => p.hand.some(hFate) || (p.i === G.turn && G.phase === 'main' && hWormDrop(p).length),
      declare: p =>
        pick(p, 'コールするモンスターを選ぶ', [...p.hand.filter(hFate), ...(p.i === G.turn && G.phase === 'main' ? hWormDrop(p) : [])]),
      play: async (p, c, t) => {
        if (t && canPay(p, costOf(p, t), t) && (p.hand.includes(t) || p.drop.includes(t)))
          await chooseArea(p, t, false, p.hand.includes(t) ? p.hand : p.drop, {noRespond: true});
      },
      text: ['手札からサイズ1を対抗コール、またはドロップからサイズ2以下をコール'],
    },
    'H-BT02/0020': {
      counterAct: true,
      actInAttack: true,
      ...hUse(
        'センター破壊で打撃力＋1',
        (p, c) => G.turn === p.i && p.field.center && p.used[c.uid] !== G.turnNo,
        async (p, c, t) => {
          p.used[c.uid] = G.turnNo;
          if (t && (await destroy(t))) hMod(c, 0, 0, 1);
        },
        {declare: p => p.field.center},
      ),
    },
    'H-BT02/0022': {
      aura: (p, c) => ({left: {crit: 1}, right: {kw: ['貫通']}, center: {def: 4000}})[areaOf(c)],
      text: ['中央は防御力＋4000、左は打撃力＋1、右は貫通'],
    },
    'H-BT02/0023': hOnKill(
      '拳装備中なら相手1枚のソウルを全て落とす',
      async p => {
        const t = await pick(
          p,
          'ソウルを全て落とすカードを選ぶ',
          hOpp(p).filter(x => x.soul.length),
          true,
        );
        if (t) foe(p).drop.push(...t.soul.splice(0));
      },
      p => hFist(p) && hOpp(p).some(x => x.soul.length),
    ),
    'H-BT02/0024': hDestroyOnEnter(hSide, hFist),
    'H-BT02/0025': {
      onKnightHit: async p => {
        if (p.gauge.length && (await hConfirm(p, 'ゲージ1で1枚引く？'))) {
          await pay(p, {gauge: 1});
          draw(p, 1);
        }
      },
      text: ['■竜騎士がダメージを与えた時、ゲージ1でドロー1'],
    },
    'H-BT02/0026': hEnter('ドラゴンワールドの設置魔法を探す', p =>
      searchDeck(p, x => x.d.world === 'ドラゴンワールド' && x.d.type === 'spell' && x.d.set, '設置魔法を選ぶ', true),
    ),
    'H-BT02/0027': {
      when: {onOwnTurnEnd: (p, c) => !hWith(p, c, x => hAttr(x, '竜騎士'))},
      onOwnTurnEnd: (p, c) => destroy(c),
      text: ['■ターン終了時、他の竜騎士がいないと自身を破壊'],
    },
    'H-BT02/0028': {
      aura: (p, c) => (hWith(p, c, x => hAttr(x, '竜騎士')) ? {kw: ['移動']} : null),
      onMoved: hCharge(1),
      text: ['他の竜騎士がいると移動', '■移動した時にゲージ＋1'],
    },
    'H-BT02/0029': {
      ...hUse(
        'ゲージ1で防御力−3000',
        p => p.gauge.length,
        async (p, c, t) => hMod(t, 0, -3000),
        {declare: p => pick(p, '対象を選ぶ', hAll()), pay: p => pay(p, {gauge: 1})},
      ),
      aura: (p, c) => (hWith(p, c, hIsThunder) ? {kw: ['移動']} : null),
    },
    'H-BT02/0030': {
      set: true,
      auraAll: (p, t) => (h4000(t) ? {kw: ['貫通']} : null),
      ...hReviveAct('ゲージ1で攻撃力4000のサイズ1武装騎竜をコール', p => p.gauge.length, h4000, {gauge: 1}, false),
    },
    'H-BT02/0031': {
      set: true,
      saveFist: true,
      auraAll: (p, t) => (hUnit(t) && hNamed(t, '紅蓮') ? {pow: 2000} : null),
      text: ['設置 ／ 紅蓮の攻撃力＋2000・拳を破壊から救う'],
    },
    'H-BT02/0032': hEnter('サイズ1以下の爆雷をコール', async p =>
      hCallDrop(
        p,
        await pick(
          p,
          '爆雷を選ぶ',
          hFromDrop(p, x => hUnit(x) && x.d.size <= 1 && x.d.text.some(t => t.includes('爆雷'))),
          true,
        ),
      ),
    ),
    'H-BT02/0034': {sneak: true, ...hHit('ゲージ＋1', hCharge(1))},
    'H-BT02/0035': hDrawIf('ライフ6以下で百鬼がいる', p => p.life <= 6 && hCount(p, '百鬼')),
    'H-BT02/0036': {
      set: true,
      ...hReviveAct(
        'ライフ1で髑髏武者を無料コール',
        p => p.life > 1,
        x => hMon('髑髏武者')(x) && x.d.size <= 2,
        {life: 1},
        true,
      ),
    },
    'H-BT02/0037': {
      counter: true,
      declare: async p => (G.turn === p.i && G.phase === 'final' ? hOption(p, '効果を選ぶ', ['相手にダメージ2', 'ライフ0に備える']) : 1),
      play: async (p, c, t) => {
        if (t) p.escapeHit = G.turnNo;
        else await damage(foe(p), 2);
      },
      text: ['相手にダメージ2、または手札全てと引き換えにライフ1で耐えてダメージ2'],
    },
    'H-BT02/0038': hWalker,
    'H-BT02/0041': {
      auraAll: (p, t) => (hAttr(t, '武器') && hFairies(p) >= 10 ? {crit: 3} : null),
      onDestroyedAny: async p => {
        p.drop.push(...p.deck.splice(0, 2));
      },
      text: ['妖精10枚以上で武器の打撃力＋3', '■破壊された時、山札2枚をドロップへ'],
    },
    'H-BT02/0042': hArea('center', '超青竜 テスラマグナ'),
    'H-BT02/0043': {
      soulAura: (p, t) => (hAttr(t, 'ネオドラゴン') ? {pow: 2000, crit: 1} : null),
      text: ['星合体 ／ ネオドラゴンに攻撃力＋2000・打撃力＋1'],
    },
    'H-BT02/0044': hBreak(p => monsters(foe(p)).filter(x => val(x, 'def') <= 3000), true),
    'H-BT02/0045': guardFighter(hHeal(1)),
    'H-BT02/0046': {
      ...finisher(4, (p, q) => bothOpen(p, q) && monsters(p).some(x => sizeOf(x) >= 2 && x.d.attr.includes('ネオドラゴン')), true),
      notNullified: true,
    },
    'H-BT02/0047': {
      onlyWarMachines: true,
      ...hInterrupt(
        '戦神機を捨てて反撃',
        (p, c) => hTargeted(p, c) && p.hand.some(x => hAttr(x, '戦神機')),
        async (p, c) => hMod(c, 0, 0, 0, '反撃'),
        p => hDiscardOne(p, x => hAttr(x, '戦神機')),
      ),
    },
    'H-BT02/0050': {
      callCan: p => fieldCards(p).some(hIsThunder),
      auraAll: (p, t) => (hUnit(t) && hIsThunder(t) ? {kw: ['移動']} : null),
      text: ['迅雷騎士団がいる時にコール・迅雷騎士団へ移動を付与'],
    },
    'H-BT02/0051': hGuardBreak(
      p => hNamed(p.field.left, '紅蓮') && hNamed(p.field.right, '紅蓮'),
      () => true,
    ),
    'H-BT02/0052': {
      counter: true,
      can: p => foeAttacking(p) && monsters(p).includes(G.battle.target) && sizeOf(G.battle.target) <= 2,
      declare: () => G.battle?.target,
      play: async (p, c, t) => {
        if (t && t !== 'fighter' && areaOf(t)) await leave(t, () => toZone(t, p.hand));
        chargeTop(p, 1);
      },
      text: ['攻撃されたサイズ2以下を手札へ ／ ゲージ＋1'],
    },
    'H-BT02/0053': hEnter(
      '相手にダメージ1 ／ 同名ターン1回',
      async (p, c) => {
        p.nameUsed.roar = G.turnNo;
        await damage(foe(p), 1);
      },
      p => p.nameUsed.roar !== G.turnNo,
    ),
    'H-BT02/0054': {...hDestroyOnEnter(p => monsters(foe(p)).filter(x => sizeOf(x) === 2)), dieAtTurnEnd: true},
    'H-BT02/0055': hEnter(
      '相手の手札から1枚を山札の下へ、相手が2枚引く',
      async p => {
        const o = foe(p);
        const t = await ask(
          p,
          '山札の下に戻すカードを選ぶ',
          o.hand.map(x => ({label: x.d.name, card: cardView(x), value: x})),
        );
        if (hMove(o.hand, o.deck, t)) draw(o, 2);
      },
      p => foe(p).hand.length > 0,
    ),
    'H-BT02/0058': hGuardBreak(p => G.battle.atk.length > 1 && monsters(p).includes(G.battle.target), hUnit),
    'H-BT02/0059': {
      ...hUniq,
      onOwnTurnEnd: async p => {
        const t = await pick(
          p,
          'センターにコールする百鬼を選ぶ',
          hFromDrop(p, x => hMon('百鬼')(x) && x.d.size <= 1),
          true,
        );
        if (t) await call(p, t, 'center', false, p.drop, {noRespond: true});
      },
      text: ['■ターン終了時、ドロップのサイズ1以下の百鬼をセンターへ'],
    },
    'H-BT02/0060': hNegateCall('サイズ2以下', x => sizeOf(x) <= 2),
    'H-BT02/0062': hInterrupt('自身をドロップして攻撃を無効化', foeAttacking, hNoAttack, (p, c) => toDrop(c)),
    'H-BT02/0064': hEnter(
      '手札1枚を交換',
      async p => {
        if (await hDiscard(p, 1, () => true, true)) draw(p, 1);
      },
      (p, c) => hWith(p, c, x => hUnit(x) && (hAttr(x, 'ワイダーサカー') || hAttr(x, '妖精'))),
    ),
    'H-BT02/0065': hWalker,
    'H-BT02/0066': {...hBreak(hAll), can: p => hFairies(p) >= 6 && hAll().length},
    'H-BT02/0068': {
      counter: true,
      once: true,
      can: p => G.turn !== p.i && hCount(p, 'ワイダーサカー') >= 2 && (hSpellFoe(p) || hCallFoe(p, x => sizeOf(x) === 3)),
      play: async p => {
        if (hSpellFoe(p)) G.resp.nullified = true;
        else if (G.callResp) G.callResp.negated = true;
      },
      text: ['相手ターン、ワイダーサカー2枚以上でサイズ3のコールか魔法を無効化'],
    },
    'H-BT02/0069': {
      can: p => ['アースガルド', 'オリンピア', '英雄', 'ワイダーサカー', '神', '妖精'].every(a => p.drop.some(x => hAttr(x, a))),
      play: async p => {
        p.deck.push(...p.drop.splice(0));
        shuffle(p.deck);
        await damage(foe(p), 6);
      },
      text: ['6属性がドロップにそろえば全て山札に戻し相手にダメージ6'],
    },
    'H-BT02/0070': hEnter('ゲージ＋1', hCharge(1)),
    'H-BT02/0071': hArea('left', '超玄武 マトリクス'),
    'H-BT02/0072': {sealSmall: true, text: ['星合体 ／ ネオドラゴンと戦う元のサイズ2以下の能力を無効化']},
    'H-BT02/0074': hHit('ゲージ＋1', hCharge(1)),
    'H-BT02/0075': {
      cost: {discard: 1},
      ...hInterrupt(
        'ジェネリックを捨てて攻撃を無効化',
        (p, c) => hTargeted(p, c) && p.hand.some(x => x.d.world === 'ジェネリック'),
        hNoAttack,
        p => hDiscardOne(p, x => x.d.world === 'ジェネリック'),
      ),
    },
    'H-BT02/0076': hOnKill('ゲージ＋1', hCharge(1)),
    'H-BT02/0077': {
      counter: true,
      cost: {discard: 1},
      freeWithWar: true,
      play: async p => {
        p.damageZero = true;
      },
      text: ['手札1枚、戦神機がいれば無料 ／ 次のダメージを0にする'],
    },
    'H-BT02/0078': hCond('他の迅雷騎士団がいれば貫通', (p, c) => hWith(p, c, hIsThunder), {kw: ['貫通']}),
    'H-BT02/0080': hCond('拳の装備中に移動', hFist, {kw: ['移動']}),
    'H-BT02/0081': hUse(
      '他のシステミックをドロップして打撃力＋1・2回攻撃',
      (p, c) => hWith(p, c, x => hNamed(x, 'システミック')),
      async (p, c) => hMod(c, 0, 0, 1, '2回攻撃'),
      {
        pay: async (p, c) => {
          const t = await pick(
            p,
            'ドロップするカードを選ぶ',
            fieldCards(p).filter(x => x !== c && hNamed(x, 'システミック')),
          );
          if (t) toDrop(t);
        },
      },
    ),
    'H-BT02/0083': {
      can: p => new Set(monsters(p).map(x => x.d.name)).size >= 3,
      play: async p => monsters(p).forEach(x => hMod(x, 10000)),
      text: ['モンスター3種で味方モンスターの攻撃力＋10000'],
    },
    'H-BT02/0085': {dieAtTurnEnd: true, text: ['ターン終了時に自身を破壊']},
    'H-BT02/0087': {
      burstKeys: ['onFoeEquip'],
      when: {onFoeEquip: (p, c) => p.used[c.uid] !== G.turnNo},
      onFoeEquip: async (p, c) => {
        p.used[c.uid] = G.turnNo;
        await damage(foe(p), 1);
      },
      text: ['■爆雷 ／ 相手が装備した時にダメージ1'],
    },
    'H-BT02/0088': hBreak(p => foe(p).sets.filter(x => x.d.type === 'spell')),
    'H-BT02/0089': {
      counter: true,
      ...hChoose(monsters, t => {
        if (G.battle) G.battle.target = t;
      }),
      can: p => foeAttacking(p) && monsters(p).length,
      text: ['攻撃対象を自分のモンスターに変更'],
    },
    'H-BT02/0090': hCond('ドロップに天下五剣があれば打撃力＋1・貫通', p => p.drop.some(x => hNamed(x, '天下五剣')), {crit: 1, kw: ['貫通']}),
    'H-BT02/0091': hCond('ウェルシュと並ぶと打撃力＋1', p => fieldCards(p).some(x => x.d.name === '赤竜 ウェルシュ'), {crit: 1}),
    'H-BT02/0092': hEnter('山札上3枚をドロップ', async p => {
      p.drop.push(...p.deck.splice(0, 3));
    }),
    'H-BT02/0093': hCond('グウィバーと並ぶと打撃力＋1', p => fieldCards(p).some(x => x.d.name === '白竜 グウィバー'), {crit: 1}),
    'H-BT02/0095': {
      counter: true,
      can: p => G.turn !== p.i && G.afterFirst && !G.endAttacks,
      play: async () => {
        G.endAttacks = true;
      },
      text: ['相手の最初のバトル終了時、アタックフェイズを終了'],
    },
    'H-BT02/0096': {
      once: true,
      can: p => p.drop.filter(x => hAttr(x, 'ルーン')).length >= 5,
      play: async p => {
        chargeTop(p, 1);
        draw(p, 1);
      },
      text: ['ルーン5枚以上がドロップにあればゲージ＋1・1枚引く'],
    },
    'H-BT02/0099': hArea('right', '超白虎 アキシオン'),
    'H-BT02/0102': {breakItemOnHit: true, text: ['星合体 ／ ネオドラゴンが相手にダメージを与えた時、相手のアイテムを破壊']},
    'H-BT02/0105': {
      can: p => monsters(p).filter(x => x.d.world === 'ジェネリック').length >= 2,
      play: () => hClear(hAll()),
      text: ['ジェネリック2枚以上で場の全カードを破壊'],
    },
    'H-BT02/0106': {...hRecover(hMon('戦神機')), text: ['ドロップから戦神機を回収']},
    'H-BT02/0107': {
      counter: true,
      ...hChoose(
        p => opposing(p, 2),
        t => {
          t.rest = true;
        },
      ),
      text: ['対抗 ／ 相手のサイズ2以下をレスト'],
    },
    'H-BT02/0109': {
      burstKeys: ['onAttackNullified'],
      cost: {gauge: 2, soul: {from: 'field', filter: hMon('百鬼'), max: 3, min: 1, optional: true}},
      onAttackNullified: hAutoDamage(1),
      text: ['百鬼1枚以上をソウルへ', '■爆雷 ／ 攻撃が無効化された時に1ダメージ'],
    },
    'H-BT02/0111': {...hDiscardDraw('百鬼', 1), soulAura: (p, t) => (hUnit(t) ? {kw: ['移動']} : null)},
    'H-EB02/0001': {
      ...hBattleSoul,
      alsoTransform: true,
      aura: (p, c) => (c.soul.length >= 3 ? {crit: 1} : null),
      text: ['■登場した時・搭乗した時、ドロップのブレイブマシンを1枚までソウルへ', 'ソウル3枚以上で打撃力＋1'],
    },
    'H-EB02/0002': hUse(
      'ゲージ1で山札の種類を当てて破壊・2回攻撃',
      (p, c) =>
        p.used[c.uid] !== G.turnNo && p.gauge.length && new Set(p.drop.filter(x => hAttr(x, 'ヒーロー')).map(x => x.d.name)).size >= 2,
      async (p, c) => {
        const kind = await ask(p, '種類を宣言', [
          {label: 'モンスター', value: 'monster'},
          {label: '魔法', value: 'spell'},
        ]);
        const x = p.deck.shift();
        if (!x) return;
        p.drop.push(x);
        log(x.d.name + 'を公開');
        if (x.d.type === kind) {
          const t = await pick(p, '破壊するモンスター', monsters(foe(p)));
          if (t) await destroy(t);
          hMod(c, 0, 0, 0, '2回攻撃');
        }
      },
      {
        pay: async (p, c) => {
          p.used[c.uid] = G.turnNo;
          await pay(p, {gauge: 1});
        },
      },
    ),
    'H-EB02/0003': {
      ...hDestroyOnEnter(p => monsters(foe(p))),
      cost: {gauge: 1, discardAttr: 'ダークヒーロー'},
      returnAfterBattle: true,
      text: ['■登場した時、相手モンスターを1枚破壊', 'バトル終了時に手札へ戻る'],
    },
    'H-EB02/0004': hOnKill(
      '変身中ならスタンド',
      async (p, c) => {
        if (areaOf(c)) c.rest = false;
      },
      hForm,
    ),
    'H-EB02/0005': hOnKill('ドロー1', hDraw(1)),
    'H-EB02/0007': hEnter('山札からガイグレンダーを1枚まで手札へ', hFindGai),
    'H-EB02/0008': hFellowKill(
      'ヒーローのモンスターなら打撃力＋1',
      async (p, c) => hMod(c, 0, 0, 1),
      (p, c, atk) => atk?.some(x => hAttr(x, 'ヒーロー') && areaOf(x) !== 'item'),
    ),
    'H-EB02/0009': {
      ...hUse('ゲージ2でガイグレンダーを探す', (p, c) => c.transformed && p.gauge.length >= 2, hFindGai, {pay: p => pay(p, {gauge: 2})}),
      transform: true,
      transformCost: {gauge: 1, optionalForm: hGai},
    },
    'H-EB02/0010': {canSneak: hDarkActive, ...hHit('自身を手札に戻す。仲間のダークヒーローがいれば潜影', async (p, c) => toZone(c, p.hand))},
    'H-EB02/0011': {
      play: async p => {
        const mon = await hConfirm(p, '同じサイズのモンスターを最大2枚？（いいえでアイテム）');
        const x = await hDropGet(p, t => hDark(t) && (mon ? hUnit(t) : t.d.type === 'item'));
        if (mon && x) await hDropGet(p, t => hDark(t) && hUnit(t) && t.d.size === x.d.size);
      },
      text: ['ダークヒーローの同サイズ2体までかアイテム1枚までを回収'],
    },
    'H-EB02/0012': {
      canSneak: hDarkActive,
      onAllyLeft: hDraw(1),
      text: ['他のダークヒーローがいれば潜影', '■自分の攻撃フェイズに味方モンスターが離れた時、ドロー1（ターン1回）'],
    },
    'H-EB02/0013': {
      transform: true,
      transformCost: {gauge: 2, returnForm: x => hAttr(x, 'カルテットファイブ')},
      callCan: () => false,
      capAttack: 3,
      ...hUse(
        'カルテットファイブを捨ててサイズ2以下を破壊',
        p => p.hand.some(x => hAttr(x, 'カルテットファイブ')),
        async p => {
          if (await hDiscard(p, 1, x => hAttr(x, 'カルテットファイブ'), true)) {
            const t = await pick(
              p,
              '破壊する対象',
              G.p.flatMap(monsters).filter(x => sizeOf(x) <= 2),
            );
            if (t) await destroy(t);
          }
        },
      ),
    },
    'H-EB02/0015': {
      onEnter: hCharge(1),
      ...hAfterDeath,
      when: {afterCombat: hDarkActive},
      text: ['■登場した時、ゲージ＋1', '■バトル終了時に他のダークヒーローがいれば自身を破壊'],
    },
    'H-EB02/0017': hEnter('ライフ1でRDを回収', async p => {
      if (p.life > 1 && (await hConfirm(p, 'ライフ1を払う？'))) {
        await pay(p, {life: 1});
        await hDropGet(p, x => hNamed(x, 'RD'));
      }
    }),
    'H-EB02/0018': {
      noCenter: true,
      auraAll: (p, t) => (monsters(p).includes(t) && monsters(p).filter(x => hNamed(x, 'RD')).length >= 2 ? {kw: ['移動']} : null),
      text: ['センター不可。RDが2体以上なら味方全員に移動'],
    },
    'H-EB02/0019': {
      handAct: {label: '捨ててゲージ＋2', can: hForm, pay: (p, c) => discardHand(p, c), run: hCharge(2)},
      text: ['■【起動】変身中に手札から捨ててゲージ＋2'],
    },
    'H-EB02/0020': {...hFellowKill('ゲージ＋1', hCharge(1)), auraAll: (p, t, s) => (t !== s && hAttr(t, 'ヒーロー') ? {pow: 1000} : null)},
    'H-EB02/0022': {
      ...hRideSoul(null),
      soulDouble: true,
      text: ['■【起動】搭乗カードのソウルへ', '■【起動】ライフ6以下でゲージ1を払い搭乗カードに2回攻撃'],
    },
    'H-EB02/0023': {
      when: {dropEnter: (p, c, m) => hDark(m) && sizeOf(m) >= 2 && p.armyTurn !== G.turnNo},
      dropEnter: async (p, c) => {
        if (p.drop.includes(c) && (await hConfirm(p, 'ドロップからコール？'))) {
          p.armyTurn = G.turnNo;
          await hCallDrop(p, c);
        }
      },
      text: ['■サイズ2以上のダークヒーローが登場した時、ドロップからコール（ターン1回）'],
    },
    'H-EB02/0024': {
      ...hBreak(hOpp),
      can: p => p.life <= 6 && hRiding(p) && hOpp(p).length > 0,
      text: ['搭乗中でライフ6以下なら相手のカードを1枚破壊'],
    },
    'H-EB02/0025': {...hFightBoost('ブレイブマシン', () => [0, 5000, '反撃']), text: ['対抗 ／ 戦闘中のブレイブマシンの防御力＋5000・反撃']},
    'H-EB02/0026': exchangeHand,
    'H-EB02/0027': {
      counter: true,
      once: true,
      cost: {destroyAttr: 'ダークヒーロー'},
      play: async p => {
        chargeTop(p, 1);
        draw(p, 1);
      },
      text: ['対抗 ／ ダークヒーローを破壊してゲージ＋1・ドロー1（ターン1回）'],
    },
    'H-EB02/0028': {
      ...hUniq,
      when: {onOwnEnter: (p, c, m) => hDark(m) && p.used[c.uid] !== G.turnNo},
      onOwnEnter: async (p, c) => {
        p.used[c.uid] = G.turnNo;
        draw(p, 1);
      },
      text: ['■ダークヒーローが登場した時、ドロー1（ターン1回）'],
    },
    'H-EB02/0029': {
      ...hUniq,
      when: {onOwnEnter: hWhenMachine, onRide: hWhenMachine},
      onRide: hMachineCharge,
      onOwnEnter: hMachineCharge,
      saveRide: true,
      text: ['■ブレイブマシンが登場した時か搭乗した時、ゲージ＋1（ターン1回）', '■ライフ0で搭乗カードを破壊してライフ1で復活'],
    },
    'H-EB02/0030': {...hRecover(hMon('ヒーロー')), extraUnlessForm: true, text: ['変身していなければ追加ゲージ1。ヒーローを回収']},
    'H-EB02/0031': {
      ...hSearch(x => hDark(x) && (hUnit(x) || x.d.type === 'item')),
      counter: true,
      can: p => G.darkBroken === p,
      text: ['対抗 ／ 小型ダークヒーローが破壊された時、山札からダークヒーロー1枚（ターン1回）'],
    },
    'H-EB02/0032': finisher(4, (p, q, w) => q.life <= 4 && !monsters(p).length && w?.d.attr.includes('ダークヒーロー'), true),
    'H-EB02/0033': {
      can: p => hRiding(p) && foe(p).life <= 5,
      play: async p => {
        await damage(foe(p), 2, true);
        if (!G.over && hRiding(p) && p.field.item.soul.length) await damage(foe(p), p.field.item.soul.length, true);
      },
      text: ['搭乗中で相手ライフ5以下なら軽減不能のダメージ2とソウル枚数分'],
    },
    'H-EB02/0034': {
      cost: {gauge: 1, soul: {from: 'field', max: 2, filter: hMon('ブレイブマシン')}},
      text: ['場のブレイブマシン2体をソウルへ'],
    },
    'H-EB02/0035': hAfterDeath,
    'H-EB02/0036': {
      onAttack: async p => {
        if (p.gauge.length) await pay(p, {gauge: 1});
      },
      text: ['■攻撃した時、ゲージ1を払う'],
    },
    'H-EB02/0037': hFormChange(true),
    'H-EB02/0038': hFormChange(false),
    'H-EB02/0039': {
      ...hAfterDeath,
      ...hUse(
        'ダークヒーローを捨てダメージ1（バトル終了時に自身を破壊）',
        (p, c) => p.used[c.uid] !== G.turnNo && p.hand.some(hDark),
        async (p, c) => {
          p.used[c.uid] = G.turnNo;
          if (await hDiscard(p, 1, hDark, true)) await damage(foe(p), 1);
        },
      ),
    },
    'H-EB02/0041': hOnKill('ゲージ＋1', hCharge(1)),
    'H-EB02/0042': hAfterDeath,
    'H-EB02/0043': hRideSoul({kw: ['貫通']}),
    'H-EB02/0045': hFellowKill(
      '相手の設置魔法を破壊',
      async p => {
        const t = await pick(p, '破壊する設置魔法', foe(p).sets);
        if (t) await destroy(t);
      },
      p => foe(p).sets.length,
    ),
    'H-EB02/0046': {...hAfterDeath, ...hHit('相手ゲージを1枚落とす。バトル終了時に自身を破壊', async p => hDropGauge(foe(p)))},
    'H-EB02/0047': hFellowKill(
      'ライフ＋1（ターン1回）',
      async (p, c) => {
        p.used[c.uid] = G.turnNo;
        heal(p, 1);
      },
      (p, c) => p.used[c.uid] !== G.turnNo,
    ),
    'H-EB02/0049': {afterCombat: async (p, c) => toZone(c, p.deck), text: ['■バトル終了時にデッキの下へ']},
    'H-EB02/0051': hRideSoul({pow: 1000, def: 1000}),
    'H-EB02/0052': {
      cost: {gauge: 2, mill: 1},
      play: async (p, c, t) => {
        if (hDark(t)) {
          if (foe(p).field.item) await destroy(foe(p).field.item);
          heal(p, 2);
        } else c.movedToHand = true;
      },
      declare: p => p.deck[0],
      text: ['山札の上を落とし、ダークヒーローなら相手のアイテムを破壊してライフ＋2。それ以外は自身を回収'],
    },
    'H-EB02/0053': {
      counter: true,
      can: p => p.i !== G.turn && G.phase === 'main',
      play: async () => hClear(G.p.flatMap(monsters)),
      text: ['対抗 ／ 相手メインフェイズに全モンスターを破壊'],
    },
    'H-EB02/0054': {
      ...hBreak(hOpp, true),
      cost: {life: 1, dropRide: true},
      can: p => hRiding(p) && hOpp(p).length > 0,
      text: ['対抗 ／ 搭乗中のカードをドロップし相手のカードを破壊'],
    },
    'H-EB02/0055': {
      ...hFightBoost('ヒーロー', t => (t.transformed ? [6000, 6000] : [2000, 2000])),
      text: ['対抗 ／ 戦闘中のヒーローの攻防＋2000、変身中なら合計＋6000'],
    },
    'H-EB02/0056': {
      can: p => hRiding(p) || hForm(p),
      declare: p => p.field.item,
      play: async (p, c, t) => hMod(t, 5000, 0, 1, '貫通'),
      text: ['変身か搭乗中のアイテムに攻撃力＋5000・打撃力＋1・貫通'],
    },
    'H-EB02/0057': {
      can: hRiding,
      play: async p => {
        if (hRiding(p)) p.field.item.tm.sneak = G.turnNo;
      },
      text: ['搭乗中のカードに潜影'],
    },
    'H-EB02/0058': hIntercept('ヒーロー'),
    'H-EB02/0059': {
      counter: true,
      can: p => foeAttacking(p) && G.battle.atk.length === 1 && val(G.battle.atk[0], 'pow') <= 4000,
      play: hNoAttack,
      text: ['対抗 ／ 攻撃力4000以下の単独攻撃を無効化'],
    },
    'H-EB02/0060': {
      counter: true,
      play: async p => {
        p.damageCut = {n: 2};
      },
      text: ['対抗 ／ 次のダメージを2減らす'],
    },
    'H-EB02/0062': {
      can: p => foe(p).brokenTurn === G.turnNo && foe(p).brokenCount >= 2,
      play: hAutoDamage(3),
      text: ['このターン相手モンスターが2体以上破壊されていればダメージ3'],
    },
    'H-EB02/0063': {
      can: p => p.life <= 3,
      play: async (p, c) => {
        const won = await janken(p);
        if (!G.jankenTie) await damage(won ? foe(p) : p, 3);
        if (!G.over && p.gauge.length >= 2 && (await hConfirm(p, 'ゲージ2で同名カードを探す？'))) {
          await pay(p, {gauge: 2});
          await searchDeck(p, x => x.d.name === c.d.name, '同名カードを探す', true);
        }
      },
      text: ['ライフ3以下でジャンケン、敗者にダメージ3。ゲージ2で同名を検索'],
    },
    'H-EB03/0001': {
      suppressLink: p => p.drop.filter(hEither('武装騎竜')).length >= 10,
      ...hInterrupt(
        '武装騎竜か百鬼をドロップしてスタンド（ターン1回）',
        (p, c) => G.turn === p.i && p.used[c.uid] !== G.turnNo && fieldCards(p).some(hEither('武装騎竜')),
        async (p, c) => {
          if (areaOf(c)) c.rest = false;
        },
        async (p, c) => {
          p.used[c.uid] = G.turnNo;
          return hSpendField(p, hEither('武装騎竜'));
        },
      ),
    },
    'H-EB03/0002': {
      dropAct: {
        label: 'ライフ1と髑髏武者か百鬼でコール',
        can: (p, c) => p.life > 1 && canPay(p, c.d.cost, c) && fieldCards(p).some(hEither('髑髏武者')),
        pay: async p => {
          if (!(await hSpendField(p, hEither('髑髏武者')))) return false;
          payLife(p, 1);
        },
        run: hCallDrop,
      },
      text: ['■【起動】ライフ1と場の髑髏武者か百鬼を払い、ドロップからコール'],
    },
    'H-EB03/0003': {
      handCounter: {
        label: '味方をドロップしてコール',
        can: (p, c) => G.turn === p.i && p.arrived !== G.turnNo && fieldCards(p).some(hEither('ダークヒーロー')) && canPay(p, c.d.cost, c),
        pay: async p => {
          p.arrived = G.turnNo;
          return hSpendField(p, hEither('ダークヒーロー'));
        },
        run: async (p, c) => {
          if (p.hand.includes(c)) await chooseArea(p, c, false, p.hand, {noRespond: true});
        },
      },
      when: {afterCombat: (p, c) => G.battle?.atk.includes(c)},
      afterCombat: async (p, c) => toZone(c, p.hand),
      text: ['■【対抗】【起動】自ターンにダークヒーローか百鬼をドロップしてコール', '■自身の攻撃のバトル終了時に手札へ'],
    },
    'H-EB03/0004': {
      copyBurst: true,
      cost: {gauge: 2, soul: {from: 'field', filter: hMon('百鬼'), min: 1, max: 4, optional: true}},
      ...hUse(
        '百鬼を手札からソウルに入れ、爆雷を引き継ぐ',
        (p, c) => p.used[c.uid] !== G.turnNo && p.hand.some(hHundred),
        async (p, c) => {
          p.used[c.uid] = G.turnNo;
          if (areaOf(c)) hMove(p.hand, c.soul, await pick(p, 'ソウルへ', p.hand.filter(hHundred), true));
        },
      ),
    },
    'H-EB03/0005': {
      counter: true,
      notNullified: true,
      can: p => foeAttacking(p) && hCount(p, '百鬼') >= 2,
      play: async p => {
        await hNoAttack();
        await damage(foe(p), 1);
      },
      text: ['対抗 ／ 百鬼2枚以上で攻撃を無効化しダメージ1。無効化されない'],
    },
    'H-EB03/0006': {
      weaponDouble: true,
      ...hUse(
        'ライフ5以下で武器のソウルへ。ソウルから捨てて2回攻撃',
        p => p.life <= 5 && hWeapon(p),
        async (p, c) => {
          if (hWeapon(p)) toZone(c, p.field.item.soul);
        },
      ),
    },
    'H-EB03/0007': hEnter('山札から百鬼の設置魔法を探す', hSearch(x => hHundred(x) && x.d.set && x.d.type === 'spell').play),
    'H-EB03/0008': {
      when: {onEffectHit: p => p.mist !== G.turnNo},
      onEffectHit: async p => {
        p.mist = G.turnNo;
        draw(p, 1);
      },
      text: ['■効果ダメージを与えた時、ドロー1（同名ターン1回）'],
    },
    'H-EB03/0009': hUse(
      'ライフ2で手札のサイズ3を無料コール',
      (p, c) => p.life > 2 && p.hand.some(hBig) && p.used[c.uid] !== G.turnNo,
      async (p, c, t) => {
        if (t && p.hand.includes(t)) await chooseArea(p, t, false, p.hand, {free: true, noRespond: true});
      },
      {
        declare: p => pick(p, 'コールするサイズ3', p.hand.filter(hBig)),
        pay: async (p, c) => {
          p.used[c.uid] = G.turnNo;
          payLife(p, 2);
        },
      },
    ),
    'H-EB03/0010': {
      ...hUniq,
      when: {onFoeMain: p => p.gauge.length && p.drop.some(t => hUnit(t) && t.d.size <= 1)},
      onFoeMain: hSidesCall,
      onSetLeft: hAutoDamage(1),
      text: ['■相手メインフェイズ開始時、ゲージ1で小型2体までを左右にコール', '■ドロップに置かれた時、ダメージ1'],
    },
    'H-EB03/0011': hBurst('onFoeSpell', () => true, '相手の魔法'),
    'H-EB03/0012': {
      ...hUniq,
      copyBurst: true,
      cost: {gauge: 2, soul: {from: 'drop', max: 2}},
      text: ['設置 ／ ドロップ2枚をソウルへ。爆雷を引き継ぐ'],
    },
    'H-EB03/0013': hBurstSoul(1, 2, true),
    'H-EB03/0014': {cost: {sacrifice: 1, gauge: 2}, ...hBurst('onFoeEnter', () => true, '相手モンスターの登場')},
    'H-EB03/0015': {
      counter: true,
      ...hChoose(
        p => monsters(p),
        async (t, p) => {
          if (await destroy(t)) heal(p, 3);
        },
      ),
      can: p => hCount(p, '百鬼') && monsters(p).length,
      text: ['対抗 ／ 百鬼がいれば味方1体を破壊してライフ＋3'],
    },
    'H-EB03/0016': {
      centerAttackOnly: true,
      onHit: hCharge(1),
      onDestroyHit: hCharge(1),
      text: ['左右への攻撃不可', '■攻撃で破壊した時かダメージを与えた時、ゲージ＋1'],
    },
    'H-EB03/0017': hBurstSoul(1, 1, false),
    'H-EB03/0018': {onAttack: async p => damage(p, 1), text: ['■攻撃した時、自分にダメージ1']},
    'H-EB03/0019': {
      handCounter: {
        label: '自身を捨てサイズ3を回収',
        can: p => monsters(p).some(t => sizeOf(t) === 3) && p.gauge.length > 0,
        declare: p => pick(p, '回収するサイズ3', p.drop.filter(hBig)),
        pay: async (p, c) => {
          await discardHand(p, c);
          await pay(p, {gauge: 1});
        },
        run: async (p, c, t) => {
          if (t && p.drop.includes(t)) addFromDrop(p, [t]);
        },
      },
      text: ['■【対抗】【起動】サイズ3がいればゲージ1と自身を捨てサイズ3を回収'],
    },
    'H-EB03/0020': {noCenter: true, ...hBurst('onFoeGauge', () => true, '相手のゲージ増加'), onBurstHit: async (p, c) => toDrop(c)},
    'H-EB03/0021': {
      once: true,
      counter: true,
      ...hChoose(
        p => monsters(p),
        async (t, p) => {
          await destroy(t);
          chargeTop(p, 1);
        },
      ),
      text: ['対抗 ／ 味方1体を破壊してゲージ＋1（ターン1回）'],
    },
    'H-EB03/0023': {
      callCan: hEnemyReady,
      onEffectHit: async (p, c) => {
        if (areaOf(c)) {
          toDrop(c);
          chargeTop(p, 1);
          draw(p, 1);
        }
      },
      text: ['Dエネミーか百鬼が必要', '■効果ダメージを与えた時、自身をドロップしゲージ＋1・ドロー1'],
    },
    'H-EB03/0024': {
      callCan: hEnemyReady,
      when: {onEffectHit: (p, c) => p.used[c.uid] !== G.turnNo},
      onEffectHit: async (p, c) => {
        p.used[c.uid] = G.turnNo;
        chargeTop(p, 2);
      },
      text: ['Dエネミーか百鬼が必要', '■効果ダメージを与えた時、ゲージ＋2（ターン1回）'],
    },
    'H-EB03/0025': {
      ...hUniq,
      soulFaceDown: true,
      when: {onSpellUse: (p, s, x) => x?.d?.type === 'spell'},
      onSpellUse: async (p, s) => {
        if (p.deck.length) s.soul.push(p.deck.shift());
        if (s.soul.length >= 3) {
          toDrop(s);
          const t = await pick(p, '破壊する対象', hOpp(p));
          if (t) await destroy(t);
        }
      },
      text: ['■魔法を使った時、山札の上をソウルへ。3枚で自身をドロップし相手のカードを破壊'],
    },
    'H-EB03/0027': {
      counter: true,
      can: p => foeAttacking(p),
      play: async () => {
        if (G.battle?.atk.length === 1) await hNoAttack();
      },
      text: ['対抗 ／ 単独攻撃を無効化'],
    },
    'H-EB03/0028': {
      when: {onAttack: (p, c, a, t) => t && t !== 'fighter'},
      onAttack: async (p, c, a, t) => {
        if (t && t !== 'fighter') await destroy(t);
      },
      text: ['■モンスターを攻撃した時、その対象を破壊'],
    },
    'H-EB03/0029': hEnter('ドロップの小型ダークヒーローか百鬼をコール。自身がいればサイズ0', async (p, c) => {
      const t = await pick(
        p,
        'コールする対象',
        hFromDrop(p, x => hSmall(x) && hEither('ダークヒーロー')(x)),
        true,
      );
      if (t) await chooseArea(p, t, false, p.drop, {noRespond: true, zeroSource: c.uid});
    }),
    'H-EB03/0030': {
      set: true,
      privateSoul: true,
      onFoeBroken: hWinSoul,
      text: ['■相手モンスターを破壊した時、山札の上をソウルへ。ダークヒーローか百鬼のモンスター5枚で勝利'],
    },
    'H-EB03/0031': {
      ...hBurstDragon,
      burstKeys: ['onFoeEnter', 'onFoeSpell'],
      when: {...hBurstDragon.when, ...hBurstDragSpell.when},
      onFoeSpell: hBurstDragSpell.onFoeSpell,
    },
    'H-EB03/0032': {
      ...hUniq,
      ...hInterrupt(
        '相手メインにドロップからサイズ2以下の爆雷をコール',
        (p, c) => G.phase === 'main' && p.i !== G.turn && p.used[c.uid] !== G.turnNo && hBurstDrop(p).length,
        async (p, c) => {
          p.used[c.uid] = G.turnNo;
          await hCallDrop(p, await pick(p, '爆雷を選ぶ', hBurstDrop(p)));
        },
      ),
    },
    'H-EB03/0033': {
      set: true,
      noDropSmall: true,
      onSetLeft: hCharge(2),
      text: ['双方ドロップからサイズ1以下のコール禁止', '■ドロップに置かれた時、ゲージ＋2'],
    },
    'H-EB03/0035': {
      handCounter: {
        label: 'ゲージ1でコールし相手のアイテムを弱体化',
        can: p => p.i !== G.turn && p.gauge.length && foe(p).field.item,
        pay: p => pay(p, {gauge: 1}),
        run: async (p, c) => {
          if (p.hand.includes(c)) await chooseArea(p, c, false, p.hand, {noRespond: true});
          const w = foe(p).field.item;
          if (w) w.weakenUntil = G.turnNo + 1;
        },
      },
      text: ['■【対抗】【起動】相手ターンにコールし、次の自ターン終了まで相手アイテムの攻防−3000、打撃力−2'],
    },
    'H-EB03/0036': {
      when: {onBurstHit: p => p.gauge.length && hFoeBack(p).length},
      onBurstHit: hRetaliate,
      text: ['■爆雷でダメージを与えた時、ゲージ1で相手のアイテムか魔法を破壊'],
    },
    'H-EB03/0037': hEnter('ジャンケンの勝者が1枚破壊。ゲージ2でやり直せる', async p => {
      let won = await janken(p);
      while (!G.over && p.gauge.length >= 2 && (await hConfirm(p, 'ゲージ2で再勝負？'))) {
        await pay(p, {gauge: 2});
        won = await janken(p);
      }
      if (G.jankenTie) return;
      const t = await pick(won ? p : foe(p), '破壊する対象', hAll());
      if (t) await destroy(t);
    }),
    'H-EB03/0038': {
      ...hBreak(p => opposing(p, 2), true),
      can: p => G.brokenOwner === p && fieldCards(p).some(hEither('魔術師')) && opposing(p, 2).length,
      text: ['対抗 ／ 味方が破壊された時、魔術師か百鬼があれば相手のサイズ2以下を破壊'],
    },
    'H-EB03/0039': {
      ...hChoose(
        p => monsters(p),
        (t, p, c) => {
          t.tm.shatter = c.uid;
        },
      ),
      text: ['■味方1体が攻撃した時、相手モンスターのソウルを1枚落として破壊'],
    },
    'H-EB03/0040': {set: true, auraAll: (p, t) => (monsters(p).includes(t) ? {kw: ['移動']} : null), text: ['味方モンスターに移動を付与']},
    'H-EB03/0042': hHit('相手の次のスタート時にアイテムをスタンドさせない', async p => {
      foe(p).freezeWeapon = true;
    }),
    'H-EB03/0043': hIntercept('百鬼'),
    'H-EB03/0044': {
      counter: true,
      can: p => foeAttacking(p),
      play: async p => {
        const t = p.deck.shift();
        if (t) {
          p.drop.push(t);
          if (hUnit(t)) {
            await hNoAttack();
            heal(p, 2);
          }
        }
      },
      text: ['対抗 ／ 山札の上を落としモンスターなら攻撃無効化・ライフ＋2'],
    },
    'H-EB03/0045': hEnter(
      'ダメージ1（同名ターン1回）',
      async p => {
        p.flame = G.turnNo;
        await damage(foe(p), 1);
      },
      p => p.flame !== G.turnNo,
    ),
    'H-EB03/0046': {
      counter: true,
      ...hChoose(
        () => battling().filter(t => hUnit(t) && hEither('ネイキッドドラゴン')(t)),
        t => {
          t.bm.pow = (t.bm.pow || 0) + 3000;
          t.bm.def = (t.bm.def || 0) + 3000;
          (t.bm.kw ||= []).push('反撃');
        },
      ),
      text: ['対抗 ／ ネイキッドドラゴンか百鬼に戦闘中攻防＋3000・反撃'],
    },
    'H-EB03/0047': {
      set: true,
      auraAll: (p, t) => (['left', 'right'].includes(areaOf(t)) ? {pow: 1000, def: 1000} : null),
      onSetLeft: hSearch(t => hUnit(t) && t.d.size === 0).play,
      text: ['左右の攻防＋1000', '■ドロップに置かれた時、サイズ0を山札から手札へ'],
    },
    'H-EB03/0049': {
      set: true,
      cost: {soul: {from: 'deckTop', max: 3}},
      onOwnDestroyed: async (p, s) => {
        if (!p.sets.includes(s)) return;
        if (s.soul.length) p.drop.push(s.soul.pop());
        if (!s.soul.length) {
          toDrop(s);
          const t = await pick(p, 'センターにコール', hEnemySources(p), true);
          if (t && !t.d.noCenter) await call(p, t, 'center', false, p.drop, {noRespond: true});
        }
      },
      text: ['設置時に山札からソウル3', '■味方が破壊された時、ソウルを1枚落とす。空なら自身をドロップし魔王か百鬼のサイズ3を中央にコール'],
    },
    'H-EB03/0050': {
      can: p => monsters(p).filter(hEnemy).length >= 2,
      declare: p => hConfirm(p, '相手のサイズ2以下を全て破壊？（いいえで場の魔法全て）'),
      play: async (p, c, small) => {
        await hClear(small ? opposing(p, 2) : G.p.flatMap(q => q.sets));
        if (!G.over) await damage(foe(p), 2);
      },
      text: ['Dエネミーか百鬼が2体以上で、小型か魔法を全て破壊しダメージ2'],
    },
    'H-EB03/0051': {cost: {discard: 2}, text: ['手札2枚を捨ててコール']},
    'H-EB03/0052': {stackOn: 'ワイダーサカー', stackAlso: '百鬼', text: ['ワイダーサカーか百鬼に重ねてコール']},
    'H-EB03/0053': {noMoveFoe: true, text: ['相手モンスターの移動と手札への帰還を禁止']},
    'H-EB03/0054': hBreak(() => G.p.map(p => p.field.item).filter(Boolean), true),
    'H-EB03/0055': hHit(
      'ドロップに英雄か百鬼が4種類以上なら相手のアイテムを破壊',
      async p => {
        if (foe(p).field.item) await destroy(foe(p).field.item);
      },
      p => new Set(p.drop.filter(hEither('英雄')).map(x => x.d.name)).size >= 4,
    ),
    'H-EB03/0056': {
      ...hBurst('onFoeEnter', t => areaOf(t) === 'left', '相手の左への登場'),
      onDestroyHit: hAutoDamage(1),
      text: ['■霊撃 ／ 攻撃で破壊した時、ダメージ1', '■爆雷 ／ 相手の左に登場した時、ダメージ1（ターン1回）'],
    },
    'H-EB03/0057': {
      once: true,
      preCast: async p => {
        let n = 0;
        while (!G.over) {
          const x = await pick(p, '破壊するモンスター', monsters(p), true);
          if (!x) break;
          if (await destroy(x)) n++;
          else break;
        }
        return n;
      },
      play: async (p, c, n) => {
        if (n) draw(p, n);
      },
      text: ['味方を任意の数破壊し、破壊数だけドロー（ターン1回）'],
    },
    'H-EB03/0058': {
      ...hChoose(
        p => monsters(foe(p)),
        (t, p, c) => {
          t.tm.reward = c.uid;
        },
      ),
      text: ['■選んだ相手モンスターが破壊された時、ドロー1とライフ＋1'],
    },
    'H-EB03/0059': {
      ...hInterrupt(
        'ゲージ1で攻撃力＋2000',
        p => p.gauge.length,
        async (p, c) => hMod(c, 2000),
        p => pay(p, {gauge: 1}),
      ),
      onHit: hCharge(1),
      text: ['■ダメージを与えた時、ゲージ＋1', '■【対抗】【起動】ゲージ1で攻撃力＋2000'],
    },
    'H-EB03/0060': {
      counter: true,
      can: p => timing?.kind === 'damage' && timing.phase === 'after' && timing.p === p && timing.dealtBy === foe(p),
      play: async p => {
        draw(p, 1);
        if (monsters(p).some(hEither('ダークヒーロー'))) await damage(foe(p), 1);
      },
      text: ['対抗 ／ ダメージを受けた時、ドロー1。ダークヒーローか百鬼がいればダメージ1'],
    },
    'H-BT03/0001': {
      noCenter: true,
      when: {onPlayerAttack: p => p.gauge.length},
      onPlayerAttack: async p => {
        if (await hConfirm(p, 'ゲージ1で1枚引く？')) {
          await pay(p, {gauge: 1});
          draw(p, 1);
        }
      },
      text: ['センター不可', '■ファイターが攻撃された時、ゲージ1でドロー1'],
    },
    'H-BT03/0002': hUse('レストでドロー1（同名ターン1回）', (p, c) => !c.rest && p.historyTurn !== G.turnNo, hDraw(1), {
      pay: async (p, c) => {
        p.historyTurn = G.turnNo;
        await hRest(p, c);
      },
    }),
    'H-BT03/0003': {stayCost: {discard: 2, gauge: 1}, text: ['場を離れる代わりに手札2枚とゲージ1を払える']},
    'H-BT03/0004': {
      ...hInterrupt(
        '魔術師を捨て、相手1枚に攻防−2000・打撃力−1',
        p => p.hand.some(x => hAttr(x, '魔術師')) && hOpp(p).length,
        async p => hMod(await pick(p, '弱体化する対象', hOpp(p)), -2000, -2000, -1),
        p => hDiscardOne(p, x => hAttr(x, '魔術師')),
      ),
      ...hOnceEvent('onSpellUse', '自ターンに魔法を使った時、ドロー1', hDraw(1), (p, c, t) => G.turn === p.i && t?.d?.type === 'spell'),
    },
    'H-BT03/0005': {callCan: p => monsters(p).some(hHundred), ...hBurst('onBurstHit', () => true, '爆雷ダメージ')},
    'H-BT03/0006': {
      rescueCall: true,
      callCan: p => p.rescuing === true,
      ...hEnter('手札を全て捨て、他の味方全てをドロップ。このターン破壊されない', async (p, c) => {
        await hEmpty(p);
        for (const x of fieldCards(p)) if (x !== c) toDrop(x);
        c.tm.indestructible = true;
      }),
    },
    'H-BT03/0007': {cost: hDropSoul(2, 2, hSpell, true), text: ['ドロップの魔法2枚までをソウルへ']},
    'H-BT03/0008': {
      when: {onEnter: p => !!p.field.item, onAttack: p => hItems(p).length === 2},
      onEnter: hSearch(x => x.d.type === 'item' && hAttr(x, '騎士')).play,
      onAttack: hCharge(1),
      text: ['■登場した時、装備中なら山札から騎士のアイテムを手札へ', '■攻撃した時、2枚装備中ならゲージ＋1'],
    },
    'H-BT03/0009': {noCenter: true, ...hTaken('ゲージ＋1', hCharge(1), undefined, true)},
    'H-BT03/0010': hInterrupt(
      '自ターンに自身をドロップしてゲージ＋1',
      p => G.turn === p.i,
      hCharge(1),
      async (p, c) => toDrop(c),
    ),
    'H-BT03/0011': {
      cost: {gauge: 1, damage: 1},
      reduceNonAttack: true,
      ...hCond('攻撃以外のダメージを1軽減。ドラムがいれば攻撃力＋3000・貫通', p => monsters(p).some(x => hNamed(x, 'ドラム')), {
        pow: 3000,
        kw: ['貫通'],
      }),
    },
    'H-BT03/0012': hInterrupt(
      '72柱を捨てて小型かアイテムを手札へ',
      p => p.hand.some(x => hAttr(x, '72柱')),
      async p => {
        const t = await pick(
          p,
          '手札へ戻す',
          hAll().filter(x => hSmall(x) || hItems(G.p[x.owner]).includes(x)),
        );
        if (t) await leave(t, () => toZone(t, G.p[t.owner].hand));
      },
      p => hDiscardOne(p, x => hAttr(x, '72柱')),
    ),
    'H-BT03/0013': {
      sizeDown: (p, c) => (monsters(p).some(x => x !== c && x.d.size === 3) ? 1 : 0),
      ...hUse(
        'ライフ2で72柱を回収（ターン1回）',
        (p, c) => p.life > 2 && p.used[c.uid] !== G.turnNo && p.drop.some(x => hAttr(x, '72柱')),
        async p => hDropGet(p, x => hAttr(x, '72柱'), false),
        {
          pay: async (p, c) => {
            p.used[c.uid] = G.turnNo;
            payLife(p, 2);
          },
        },
      ),
    },
    'H-BT03/0014': {
      dropAct: {
        label: 'ゲージ1でドロップからコール',
        can: p => p.gauge.length && p.scratch !== G.turnNo,
        pay: async p => {
          p.scratch = G.turnNo;
          await pay(p, {gauge: 1});
        },
        run: hCallDrop,
      },
      text: ['■【起動】ゲージ1でドロップからコール（同名ターン1回）'],
    },
    'H-BT03/0015': {
      once: true,
      play: async p => {
        chargeTop(p, 2);
        if (!p.hand.length) draw(p, 2);
      },
      text: ['ゲージ＋2。手札0ならドロー2（ターン1回）'],
    },
    'H-BT03/0016': {
      cost: {soul: {from: 'hand', max: 2, filter: hSpell}},
      blockSpells: true,
      ...hInterrupt(
        'ゲージ1と魔法1枚で相手の魔法を無効化。自分は魔法使用不可',
        p => hSpellFoe(p) && p.gauge.length && p.hand.some(hSpell),
        async () => {
          if (G.resp) G.resp.nullified = true;
        },
        async p => {
          await pay(p, {gauge: 1});
          await hDiscardOne(p, hSpell);
        },
      ),
    },
    'H-BT03/0017': {redirectAttack: true, ...hDestroyOnEnter(p => monsters(foe(p)))},
    'H-BT03/0018': {
      callCan: hRager,
      dropAct: {
        label: 'ゲージ2で手札に戻す',
        can: p => hRager(p) && p.gauge.length >= 2 && p.brother !== G.turnNo,
        pay: async p => {
          p.brother = G.turnNo;
          await pay(p, {gauge: 2});
        },
        run: async (p, c) => addFromDrop(p, [c]),
      },
      ...hUse(
        'ゲージ1で他の怒羅魂頭に攻撃力＋5000・貫通',
        (p, c) => p.gauge.length && hWith(p, c, hRage),
        async (p, c, t) => hMod(t, 5000, 0, 0, '貫通'),
        {
          declare: (p, c) =>
            pick(
              p,
              '強化する対象',
              fieldCards(p).filter(x => x !== c && hRage(x)),
            ),
          pay: hFee(1),
        },
      ),
    },
    'H-BT03/0019': {dualSpear: true, ...hCond('猛虎の槍と同時装備でき、揃えば攻撃力＋4000', p => hItems(p).some(hSpear), {pow: 4000})},
    'H-BT03/0020': {
      declare: p => hPickN(p, '破壊する対象', hOpp(p), p.drop.filter(t => t.d.burstKeys).length),
      play: hMultiKill,
      text: ['ドロップの爆雷枚数まで相手のカードを破壊し、破壊数分ダメージ'],
    },
    'H-BT03/0021': {cost: {gaugeAllies: '竜騎士', count: 2}, ...hDestroyOnEnter(hOpp, p => hVariety(p.drop, x => hAttr(x, '竜騎士')) >= 3)},
    'H-BT03/0022': {
      noCenter: true,
      payReduce: true,
      ...hCond('他の五角がいれば貫通。ゲージ1でダメージを1軽減', (p, c) => monsters(p).some(x => x !== c && hFive(x)), {kw: ['貫通']}),
    },
    'H-BT03/0023': {
      aura: (p, c) => (hWith(p, c, hIsThunder) ? {kw: ['移動']} : null),
      when: {onMoved: p => p.i !== G.turn},
      onMoved: hDraw(1),
      text: ['他の迅雷騎士団がいれば移動', '■相手ターンに移動した時、ドロー1'],
    },
    'H-BT03/0024': {
      once: true,
      can: p => p.life <= 5,
      play: async p => {
        await hEmpty(p);
        chargeTop(p, 2);
        draw(p, 2);
      },
      text: ['ライフ5以下で手札を捨てゲージ＋2・ドロー2（ターン1回）'],
    },
    'H-BT03/0025': {
      counter: true,
      can: p => hWasHit(p) && hFivePool(p).length,
      declare: p => pick(p, 'コールする五角', hFivePool(p)),
      play: hReviveFive,
      text: ['対抗 ／ ダメージを受けた時、ドロップの小型五角を左右にコール'],
    },
    'H-BT03/0026': {
      can: p =>
        !!p.field.item && !p.field.center && !foe(p).field.center && monsters(p).some(x => isBuddyMonster(p, x) || hNamed(x, 'ドラム')),
      declare: async p => [await pick(p, 'モンスターを選ぶ', monsters(p)), await pick(p, 'アイテムを選ぶ', hItems(p))],
      play: async (p, c, ts) => {
        if (ts?.every(t => t && areaOf(t)))
          await damage(
            foe(p),
            ts.reduce((n, t) => n + val(t, 'crit'), 0),
            true,
          );
      },
      text: ['両中央が空でバディかドラムとアイテムがあれば、モンスターとアイテムの打撃力合計で軽減不能ダメージ'],
    },
    'H-BT03/0027': {
      cost: hDropSoul(2, 2, x => hAttr(x, '魔術師'), true),
      ...hUse(
        'レストでダメージ1、ソウル2枚以上なら2',
        (p, c) => !c.rest && p.ball !== G.turnNo,
        async (p, c) => damage(foe(p), c.soul.length >= 2 ? 2 : 1),
        {
          pay: async (p, c) => {
            p.ball = G.turnNo;
            await hRest(p, c);
          },
        },
      ),
    },
    'H-BT03/0029': {
      can: p => hVariety(p.drop, x => hAttr(x, '魔術師')) >= 7,
      preCast: hEmpty,
      play: async p => {
        await hDropGet(p, () => true, false);
        p.deck.push(...p.drop.splice(0));
        shuffle(p.deck);
        p.life = 10;
      },
      text: ['魔術師7種以上。手札を捨てドロップ1枚を回収し、残りを山札へ。ライフ10'],
    },
    'H-BT03/0030': {
      once: true,
      can: p => monsters(p).filter(hMon('72柱')).length >= 2,
      play: hCharge(3),
      text: ['72柱が2体以上でゲージ＋3（ターン1回）'],
    },
    'H-BT03/0031': {
      acts: (p, c) => [
        ...(!c.rest ? [{label: 'レストしてダメージ1', pay: hRest, value: hAutoDamage(1)}] : []),
        ...(p.gauge.length && p.drop.some(x => hNamed(x, '大魔法'))
          ? [
              {
                label: 'ゲージ1と自身の破壊で大魔法を回収',
                pay: async () => {
                  await pay(p, {gauge: 1});
                  return destroy(c);
                },
                value: async () => hDropGet(p, x => hNamed(x, '大魔法'), false),
              },
            ]
          : []),
      ],
      text: ['■【起動】レストしてダメージ1、またはゲージ1と自身の破壊で大魔法を回収'],
    },
    'H-BT03/0032': {
      can: p => monsters(p).some(hMon('72柱')),
      play: async p => damage(foe(p), 1 + hCount(p, '72柱')),
      text: ['72柱のモンスターがいれば場の72柱の枚数＋1ダメージ'],
    },
    'H-BT03/0033': {
      redirectAttack: true,
      auraAll: (p, t, c) => (c !== t && hRage(t) ? {crit: 1} : null),
      text: ['攻撃を引き受け、他の怒羅魂頭の打撃力＋1'],
    },
    'H-BT03/0034': {
      effectImmune: true,
      noHandReturn: true,
      onDestroyedAny: async p => {
        for (const n of [1, 2]) await hDropGet(p, x => hAncient(x) && x.d.size === n);
      },
      text: ['効果破壊・手札戻し不可', '■破壊された時、エンシェントのサイズ1と2を各1枚まで回収'],
    },
    'H-BT03/0037': {
      ...hChoose(
        p => monsters(p),
        (t, p, c) => {
          c.movedToSoul = true;
          t.soul.push(c);
        },
      ),
      soulAura: (p, t) => (hUnit(t) ? {pow: 1000, def: 1000} : null),
      text: ['味方のソウルに入り攻防＋1000'],
    },
    'H-BT03/0038': {
      play: async p => {
        for (const t of await hPickN(p, 'ドロップに置く', p.deck.filter(hAncient), 2)) hMove(p.deck, p.drop, t);
        shuffle(p.deck);
        chargeTop(p, 1);
      },
      text: ['山札のエンシェントモンスター2枚までを落としゲージ＋1'],
    },
    'H-BT03/0039': {cost: hDropSoul(2, 1, x => hAttr(x, '騎士')), text: ['ドロップの騎士をソウルへ']},
    'H-BT03/0040': {onEnter: hKillSmall, onDestroyedAny: hKillSmall, text: ['■登場した時か破壊された時、相手のサイズ1以下を破壊']},
    'H-BT03/0041': {
      callCan: p => hHasItem(p, '冒険者'),
      aura: p => ({crit: hVariety(p.drop, hMon('冒険者'))}),
      text: ['冒険者を装備中にコール可能。ドロップの冒険者モンスターの種類分、打撃力増加'],
    },
    'H-BT03/0042': hEnter(
      '装備中にサイズ1以下を破壊。2枚装備ならさらにサイズ2以下を破壊',
      async p => {
        await hKillSmall(p);
        if (hItems(p).length === 2) await hKillOne(p, opposing(p, 2));
      },
      p => !!p.field.item,
    ),
    'H-BT03/0043': {
      when: {onAttack: (p, c, atk) => atk.some(x => x !== c && hAttr(x, '冒険者'))},
      onAttack: async (p, c) => {
        chargeTop(p, 1);
        if (hHasItem(p, '冒険者')) hMod(c, 0, 0, 1, '貫通');
      },
      text: ['■冒険者と連携攻撃した時、ゲージ＋1。冒険者装備なら打撃力＋1・貫通'],
    },
    'H-BT03/0044': {
      callCan: p => monsters(p).some(hMaster),
      when: {onAttack: (p, c, a, t) => t && t === foe(p).field.center},
      onAttack: async (p, c, a, t) => {
        if (t && t !== 'fighter') await destroy(t);
      },
      text: ['魔王がいればコール可能', '■センターを攻撃した時、その対象を破壊'],
    },
    'H-BT03/0045': hCond('閃虎の槍と同時装備で打撃力＋1', p => hItems(p).some(x => x.d.dualSpear), {crit: 1}),
    'H-BT03/0046': {
      can: p => hCount(p, '冒険者') >= 2 && !p.field.center,
      play: async p => {
        const allies = fieldCards(p).filter(t => hAttr(t, '冒険者'));
        for (const t of allies) t.rest = false;
        const team = allies.filter(t => !p.sets.includes(t));
        if (team.length) await attack(team, await chooseTarget(p));
      },
      text: ['中央が空で冒険者2枚以上なら全てスタンドして総攻撃'],
    },
    'H-BT03/0047': {
      set: true,
      soulFaceDown: true,
      when: {onTeamAttack: (p, s, a) => a.some(hMaster), onAttackEnd: (p, s) => s.soul.length >= 5},
      onTeamAttack: hTopSoul,
      onAttackEnd: async (p, c) => {
        await hClear(hOpp(p));
        foe(p).life = 1;
        await destroy(c);
      },
      text: ['■魔王が攻撃した時、ソウル＋1', '■アタックフェイズ終了時に5枚以上なら相手の場全体を破壊し相手ライフ1。自身を破壊'],
    },
    'H-BT03/0048': hEnter(
      '他に味方がいなければドロップの小型五角をコール',
      async p =>
        hCallDrop(
          p,
          await pick(
            p,
            'コールする五角',
            hFivePool(p).filter(x => x.d.size <= 1),
            true,
          ),
        ),
      (p, c) => !monsters(p).some(t => t !== c),
    ),
    'H-BT03/0049': hCond('他の五角があれば打撃力＋1', (p, c) => hWith(p, c, hFive), {crit: 1}),
    'H-BT03/0050': hCond('元の攻撃力4000の仲間がいれば打撃力＋1', (p, c) => monsters(p).some(t => t !== c && t.d.pow === 4000), {crit: 1}),
    'H-BT03/0051': hOnceEvent(
      'onTeamMove',
      '迅雷騎士団が移動した時、相手のソウルを1枚落とす',
      async p => {
        const x = await pick(
          p,
          'ソウルを減らす対象',
          hOpp(p).filter(t => t.soul.length),
        );
        if (x) {
          const t = x.d.soulFaceDown ? x.soul.at(-1) : await pick(p, '落とすソウル', x.soul);
          hMove(x.soul, foe(p).drop, t);
        }
      },
      (p, c, t) => hIsThunder(t),
    ),
    'H-BT03/0052': hTaken('ゲージ1で相手のサイズ1以下を破壊', async p => hPayKill(p, opposing(p, 1))),
    'H-BT03/0053': {
      play: async p => {
        draw(p, 1);
        p.blockLinkReply = G.turnNo;
      },
      text: ['ドロー1。このターンのモンスターへの連携攻撃中は相手の対抗禁止'],
    },
    'H-BT03/0054': {
      counter: true,
      notNullified: true,
      can: p => foeAttacking(p) && !p.field.center,
      play: async p => {
        await hNoAttack();
        await damage(p, 1);
      },
      text: ['対抗 ／ 中央が空なら攻撃無効化、自分にダメージ1。無効化されない'],
    },
    'H-BT03/0055': {...hUniq, ...hOnceEvent('onKnightRest', 'メインに竜騎士がレストした時、ライフ＋1', hHeal(1))},
    'H-BT03/0056': {cutThree: true, text: ['3以上のダメージを1軽減']},
    'H-BT03/0058': {
      when: {onDiscard: p => p.life > 1},
      onDiscard: async p => {
        if (await hConfirm(p, 'ライフ1でゲージ＋2？')) {
          payLife(p, 1);
          chargeTop(p, 2);
        }
      },
      text: ['■捨てられた時、ライフ1でゲージ＋2'],
    },
    'H-BT03/0059': {...hRecover(hUnit), once: true, text: ['ドロップのモンスター1枚を手札へ（ターン1回）']},
    'H-BT03/0060': hShield(p => monsters(p).some(x => x === G.battle.target && sizeOf(x) >= 2)),
    'H-BT03/0061': {
      ...hUniq,
      onFoeAttackStart: {declare: p => pick(p, '攻撃を引き受ける魔術師', monsters(p).filter(hMon('魔術師'))), run: hRedirectSet},
      text: ['■相手のアタックフェイズ開始時に魔術師1体を選び攻撃を引き受けさせる'],
    },
    'H-BT03/0062': {
      ...hInterrupt(
        '手札1枚で攻撃力か防御力＋4000',
        p => p.hand.length > 0,
        async (p, c) => {
          if (await hConfirm(p, '攻撃力を上げる？（いいえで防御力）')) hMod(c, 4000);
          else hMod(c, 0, 4000);
        },
        p => hDiscard(p, 1),
      ),
      onDestroyHit: hB3Double,
    },
    'H-BT03/0063': hHandAction(
      '自身を捨てライフ1で味方のライフリンク無効',
      p => size3(p) && p.life > 1,
      async p => {
        for (const t of fieldCards(p)) t.tm.noLink = true;
      },
      async (p, c) => {
        await discardHand(p, c);
        payLife(p, 1);
      },
    ),
    'H-BT03/0064': {onBurstHit: hKillSmall, text: ['■爆雷でダメージを与えた時、相手のサイズ1以下を破壊']},
    'H-BT03/0065': {callCan: p => hCount(p, 'ネイキッドドラゴン') > 0, text: ['ネイキッドドラゴンがいればコールできる']},
    'H-BT03/0067': {
      counter: true,
      can: p => foeAttacking(p),
      play: async () => {
        if (G.battle?.atk.length === 1) await hNoAttack();
      },
      text: ['対抗 ／ 単独攻撃を無効化'],
    },
    'H-BT03/0068': {counter: true, play: hHeal(2), text: ['対抗 ／ ライフ＋2']},
    'H-BT03/0069': {notNullified: true, centerBigAttack: true, text: ['単独攻撃は無効化されない。中央がサイズ3でも攻撃可能']},
    'H-BT03/0070': {discountDungeon: true, text: ['攻撃フェイズ中、ダンジョンワールドの魔法コストをゲージ2軽減']},
    'H-BT03/0072': hCond('騎士の装備中に攻撃力＋3000', p => hHasItem(p, '騎士'), {pow: 3000}),
    'H-BT03/0073': {
      when: {onFoeEnter: p => p.life > 2},
      onFoeEnter: async (p, c, t) => {
        if (t && areaOf(t) && (await hConfirm(p, 'ライフ2で相手をレスト？'))) {
          payLife(p, 2);
          t.rest = true;
        }
      },
      text: ['■相手モンスターが登場した時、ライフ2でレスト'],
    },
    'H-BT03/0074': hEnter('ライフ2で山札のミッションを手札へ', async p => {
      if (p.life > 2 && (await hConfirm(p, 'ライフ2を払う？'))) {
        payLife(p, 2);
        await searchDeck(p, t => hNamed(t, 'ミッション'), 'ミッションを選ぶ', true);
      }
    }),
    'H-BT03/0075': {
      ...hUniq,
      soulFaceDown: true,
      when: {onTeamAttack: (p, c, a) => a.some(t => hItems(p).includes(t))},
      onTeamAttack: hTopSoul,
      ...hUse(
        'アイテム攻撃でソウル＋1。4枚以上なら自身を捨てアイテムに2回攻撃',
        (p, c) => c.soul.length >= 4 && !!p.field.item,
        async (p, c, t) => hMod(t, 0, 0, 0, '2回攻撃'),
        {declare: p => pick(p, 'アイテムを選ぶ', hItems(p)), pay: async (p, c) => toDrop(c)},
      ),
    },
    'H-BT03/0076': {
      onlyWarMachines: true,
      ...hUse(
        '手札1枚を捨てて貫通',
        p => p.hand.length,
        async (p, c) => hMod(c, 0, 0, 0, '貫通'),
        {pay: p => hDiscard(p, 1)},
      ),
    },
    'H-BT03/0077': {
      ...hChoose(
        p => hItems(foe(p)),
        t => {
          t.rest = true;
        },
      ),
      counter: true,
      text: ['対抗 ／ 相手のアイテムをレスト'],
    },
    'H-BT03/0078': hOnKill('2回攻撃を得る', hB3Double),
    'H-BT03/0079': {cost: hDropSoul(2, 1, hFiveMon), ...hTaken('相手にダメージ1', hAutoDamage(1), undefined, true)},
    'H-BT03/0080': {fistUnblocked: true, text: ['拳の単独攻撃は無効化されない']},
    'H-BT03/0081': hHit('装備中ならゲージ＋1', hCharge(1), p => !!p.field.item),
    'H-BT03/0082': {
      noCenter: true,
      ...hTaken('ゲージ1枚を手札へ', async p => hMove(p.gauge, p.hand, await pick(p, '手札に戻すゲージ', p.gauge, true)), undefined, true),
    },
    'H-BT03/0083': hTaken('ゲージ1で相手アイテムを破壊', hPayEquip),
    'H-BT03/0084': hEnter('竜騎士を1枚スタンド', async p => {
      const t = await pick(
        p,
        'スタンドする竜騎士',
        fieldCards(p).filter(x => hAttr(x, '竜騎士')),
      );
      if (t) t.rest = false;
    }),
    'H-BT03/0085': {
      noCenter: true,
      onDestroyedAny: async p => {
        chargeTop(p, 1);
        heal(p, 1);
      },
      ...hTaken(
        '空のセンターに移動できる。破壊された時ゲージとライフ＋1',
        async (p, c) => {
          if (areaOf(c) && !p.field.center && (await hConfirm(p, 'センターへ移動？'))) {
            p.field[areaOf(c)] = null;
            p.field.center = c;
          }
        },
        p => !p.field.center,
      ),
    },
    'H-BT03/0086': hEnter(
      '他に竜騎士がいればレストでゲージ＋2',
      async (p, c) => {
        p.sailTurn = G.turnNo;
        if (await hConfirm(p, 'レストしてゲージ＋2？')) {
          await hRest(p, c);
          chargeTop(p, 2);
        }
      },
      (p, c) => p.sailTurn !== G.turnNo && hWith(p, c, x => hAttr(x, '竜騎士')),
    ),
    'H-BT03/0087': {
      counter: true,
      can: hFoeTarget,
      play: async p => {
        if (G.battle) G.battle.target = 'fighter';
        draw(p, 1);
      },
      text: ['対抗 ／ モンスターへの攻撃を自分に向けドロー1'],
    },
    'H-BT03/0088': {
      counter: true,
      can: p => hFoeTarget(p) && ['left', 'right'].includes(areaOf(G.battle.target)),
      declare: () => G.battle?.target,
      play: async (p, c, t) => {
        if (!t?.bm) return;
        t.bm.pow = (t.bm.pow || 0) + 5000;
        t.bm.def = (t.bm.def || 0) + 5000;
        (t.bm.kw ||= []).push('反撃');
      },
      text: ['対抗 ／ 攻撃された左右の味方に戦闘中攻防＋5000・反撃'],
    },
    'H-BT03/0089': {
      cost: {damage: 1},
      counter: true,
      ...hChoose(
        p => monsters(p).filter(hFive),
        t => {
          t.tm.stay = {};
        },
      ),
      text: ['対抗 ／ 自分にダメージ1で五角1体を次の破壊から守る'],
    },
    'H-BT03/0090': {
      can: p => fieldCards(p).filter(hFive).length >= 2,
      play: async p => {
        chargeTop(p, 1);
        heal(p, 2);
      },
      text: ['五角が2枚以上ならゲージ＋1・ライフ＋2'],
    },
    'H-BT03/0091': {
      once: true,
      counter: true,
      declare: async p => {
        const labels = ['ライフ＋1', 'ゲージ＋1', '装備の攻撃力＋1000', '自分にダメージ1'];
        const options = labels
          .map((label, value) => ({label, value}))
          .filter(t => (t.value >= 2 || (G.turn === p.i && G.phase === 'main' && !G.resp && !G.battle)) && (t.value !== 2 || p.field.item));
        const mode = await ask(p, '効果を選ぶ', options);
        return mode === 2 ? await pick(p, '装備を選ぶ', hItems(p)) : mode;
      },
      play: async (p, c, t) => {
        if (t === 0) heal(p, 1);
        else if (t === 1) chargeTop(p, 1);
        else if (t === 3) await damage(p, 1);
        else hMod(t, 1000);
      },
      text: ['ライフ＋1かゲージ＋1。対抗でも使える効果は装備の攻撃力＋1000か自分にダメージ1（ターン1回）'],
    },
    'H-BT03/0092': {set: true, ...hOnceEvent('onKnightBack', '竜騎士が手札に戻った時、ゲージ＋1', hCharge(1))},
    'H-BT03/0093': {cost: {gauge: 1, discard: 1}, centerAttackOnly: true, text: ['手札1枚を捨てて装備。左右への攻撃不可']},
    'H-BT03/0094': hInterrupt(
      'ゲージ5で他の全モンスターとアイテムを破壊',
      p => p.gauge.length >= 5,
      async (p, c) => hClear(hAll().filter(x => x !== c && areaOf(x) !== 'set')),
      hFee(5),
    ),
    'H-BT03/0095': hEnter(
      '両者は手札1枚を捨てるかダメージ2',
      async p => {
        p.fightTurn = G.turnNo;
        for (const q of [p, foe(p)]) if (!G.over && !(await hDiscard(q, 1, () => true, true))) await damage(q, 2);
      },
      p => p.fightTurn !== G.turnNo,
    ),
    'H-BT03/0096': hInterrupt(
      '自身とゲージ1で攻撃無効化',
      p => foeAttacking(p) && p.gauge.length,
      hNoAttack,
      async (p, c) => {
        toDrop(c);
        await pay(p, {gauge: 1});
      },
    ),
    'H-BT03/0098': {
      play: async p => {
        for (const t of opposing(p, 2)) await leave(t, () => toZone(t, foe(p).hand));
      },
      text: ['相手のサイズ2以下を全て手札に戻す'],
    },
    'H-BT03/0099': openShield,
    'H-BT03/0100': {
      counter: true,
      play: async p =>
        hOpp(p)
          .filter(x => areaOf(x) !== 'set')
          .forEach(x => hMod(x, -2000)),
      text: ['対抗 ／ 相手のモンスターとアイテムの攻撃力−2000'],
    },
    'H-BT03/0102': hBigHand('サイズ3がいれば捨てて次のダメージを2軽減', async p => {
      p.damageCut = {n: 2};
    }),
    'H-BT03/0103': hEnter(
      'ネイキッドドラゴンか百鬼が他に2枚以上ならゲージ1で相手アイテム破壊',
      hPayEquip,
      (p, c) => fieldCards(p).filter(t => t !== c && hEither('ネイキッドドラゴン')(t)).length >= 2,
    ),
    'H-BT03/0106': hCond('他の怒羅魂頭があれば打撃力＋1', (p, c) => hWith(p, c, hRage), {crit: 1}),
    'H-BT03/0107': hInterrupt(
      '自身をドロップしサイズ3の怒羅魂頭に攻防＋1000',
      hRager,
      async p => hMod(await pick(p, '強化する対象', monsters(p).filter(hBigRage)), 1000, 1000),
      async (p, c) => toDrop(c),
    ),
    'H-BT03/0108': {
      cost: {discard: 1, gauge: 3},
      once: true,
      can: p => p.life <= 6,
      play: async p => hRestoreSize(p, () => true),
      text: ['ライフ6以下なら手札1枚を捨てドロップから各サイズ1枚まで回収（ターン1回）'],
    },
    'H-BT03/0109': {
      counter: true,
      can: p => p.life >= 5 && p.hand.some(hBigRage),
      preCast: async p => {
        p.life = 4;
      },
      play: async p => {
        const t = await pick(
          p,
          'サイズ3の怒羅魂頭',
          p.hand.filter(x => hBigRage(x) && canPay(p, costOf(p, x), x)),
        );
        if (t) await chooseArea(p, t, false, p.hand, {noRespond: true});
      },
      text: ['対抗 ／ ライフ5以上から4にしてサイズ3の怒羅魂頭をコール'],
    },
    'H-BT03/0110': {set: true, banCenter: true, text: ['双方のセンターへのコール禁止']},
    'H-BT03/0111': {
      reduceNaked: true,
      auraAll: (p, t) => (hMon('ネイキッドドラゴン')(t) ? {pow: 1000, def: 1000} : null),
      text: ['ネイキッドドラゴンの攻防＋1000、ライフリンクを1軽減'],
    },
    'H-BT03/0112': {
      can: p => p.life <= 5,
      play: async p => {
        await hEmpty(p);
        if (foe(p).field.center) await destroy(foe(p).field.center);
        if (!G.over) await damage(foe(p), 3);
      },
      text: ['ライフ5以下なら手札を全て捨て、相手の中央を破壊しダメージ3'],
    },
    'H-BT03/0115': hHit('自身をドロップしてジャンケン、敗者にダメージ2', async (p, c) => {
      if (!areaOf(c)) return;
      toDrop(c);
      const won = await janken(p);
      if (!G.jankenTie) await damage(won ? foe(p) : p, 2);
    }),
    'H-BT03/0118': {
      burstKeys: ['onFoeEquip', 'onFoeSpell'],
      when: {onFoeEquip: hMineA.when, onFoeSpell: hMineB.when},
      onFoeEquip: hMineA.run,
      onFoeSpell: hMineB.run,
      text: ['■爆雷 ／ 相手が装備した時と設置魔法使用時に各ダメージ1（各ターン1回）'],
    },
    'H-BT03/0119': hBreak(hOpp),
    'H-BT03/0120': {
      counter: true,
      once: true,
      ...hChoose(
        p => fieldCards(p).filter(hMaster),
        t => {
          t.rest = false;
        },
      ),
      can: p => timing?.phase === 'after' && timing.p === foe(p) && timing.master && fieldCards(p).some(hMaster),
      text: ['対抗 ／ 魔王がダメージを与えた時、魔王をスタンド（ターン1回）'],
    },
    'H-BT03/0121': hHandAction(
      '自身とゲージ1で相手アイテムの攻防−2000・打撃力−2',
      p => p.gauge.length && !!foe(p).field.item,
      async p => hMod(foe(p).field.item, -2000, -2000, -2),
      async (p, c) => {
        await discardHand(p, c);
        await pay(p, {gauge: 1});
      },
    ),
    'H-BT03/0122': {
      set: true,
      auraAll: (p, c) => (isBuddyMonster(p, c) ? {pow: 1000, def: 1000} : null),
      text: ['バディモンスターの攻防＋1000'],
    },
    'H-BT03/0123': {
      noCenter: true,
      ...hTaken(
        'ライフ6以下なら相手モンスターを破壊',
        async p => hKillOne(p, monsters(foe(p))),
        p => p.life <= 6 && monsters(foe(p)).length,
      ),
    },
    'H-BT03/0126': {
      callCan: p => hFive(p.buddy),
      ...hEnter(
        'ライフ6以下で五角竜王 ドラムを山札から手札に加えると自分にダメージ1',
        async p => {
          const n = p.hand.length;
          await searchDeck(p, t => t.d.name === '五角竜王 ドラム', 'ドラムを探す', true);
          if (p.hand.length > n) await damage(p, 1);
        },
        p => p.life <= 6,
      ),
    },
    'H-SS01/0001': {
      aura: p => {
        const n = hVariety(p.drop, hFive);
        return {kw: n >= 5 ? ['2回攻撃', '貫通'] : n >= 3 ? ['2回攻撃'] : [], crit: n >= 4 ? 1 : 0};
      },
      text: ['ドロップの五角が3種で2回攻撃、4種で打撃力＋1、5種で貫通'],
    },
    'H-SS01/0003': {
      noCenter: true,
      cost: hDropSoul(3, 2, hFiveMon),
      ...hUse(
        'ソウル1枚でサイズ2以下を破壊',
        (p, c) => c.soul.length && opposing(p, 2).length,
        async (p, c, t) => {
          if (t && areaOf(t)) await destroy(t);
        },
        {declare: p => pick(p, '破壊する対象', opposing(p, 2)), pay: hCostSoul},
      ),
    },
    'H-SS01/0004': {
      when: {onPlayerAttack: p => p.life > 1},
      onPlayerAttack: async (p, c) => {
        if (G.battle && areaOf(c) && (await hConfirm(p, 'ライフ1で攻撃を引き受ける？'))) {
          payLife(p, 1);
          G.battle.target = c;
        }
      },
      text: ['■ファイターが攻撃された時、ライフ1で自身へ対象変更'],
    },
    'H-SS01/0005': hUse(
      'ゲージ＋2と自身にダメージ2（同名ターン1回）',
      p => p.lightning !== G.turnNo,
      async p => {
        p.lightning = G.turnNo;
        chargeTop(p, 2);
        await damage(p, 2);
      },
    ),
    'H-SS01/0006': hInterrupt(
      '自分にダメージ1で打撃力＋1か攻撃力＋3000',
      (p, c) => G.turn === p.i && p.used[c.uid] !== G.turnNo,
      async (p, c) => {
        if (await hConfirm(p, '打撃力を上げる？（いいえで攻撃力）')) hMod(c, 0, 0, 1);
        else hMod(c, 3000);
      },
      async (p, c) => {
        p.used[c.uid] = G.turnNo;
        await damage(p, 1);
      },
    ),
    'H-SS01/0007': {
      noCenter: true,
      ...hOnceEvent('onTeamAttack', '五角が攻撃した時、ライフ＋1', hHeal(1), (p, c, a) => a.some(hFive)),
      aura: (p, c) => (monsters(p).some(t => t.d.name !== c.d.name && hFive(t)) ? {crit: 1} : null),
    },
    'H-SS01/0008': hHandAction(
      'ダメージを受けた時、ゲージ1で中央にコールしてライフ＋1',
      p => hWasHit(p) && p.gauge.length,
      async (p, c) => {
        if (p.hand.includes(c)) {
          await call(p, c, 'center', false, p.hand, {noRespond: true});
          heal(p, 1);
        }
      },
      hFee(1),
    ),
    'H-SS01/0009': {
      cost: {gauge: 1, damage: 1},
      counter: true,
      ...hChoose(
        p => [...opposing(p, 2), ...hItems(foe(p))],
        t => {
          t.rest = true;
        },
      ),
      text: ['対抗 ／ 自分にダメージ1。相手の小型かアイテムをレスト'],
    },
    'H-SS01/0014': {
      can: p => hVariety(p.drop, t => hAttr(t, '武装騎竜')) >= 5,
      play: hHeal(4),
      text: ['ドロップの武装騎竜5種類以上でライフ＋4'],
    },
    'H-SS01/0017': {auraAll: (p, t) => (hAttr(t, '武装騎竜') ? {pow: 1000, def: 1000} : null), text: ['武装騎竜の攻防＋1000']},
    'H-SS01/0020': {
      counter: true,
      can: p => foeAttacking(p) && G.battle.target === 'fighter' && !!p.field.item,
      play: async p => {
        await hNoAttack();
        await damage(foe(p), 2);
      },
      text: ['対抗 ／ 装備中にファイターへの攻撃を無効化しダメージ2'],
    },
    'H-SS01/0022': hInterrupt(
      '怒羅魂頭のモンスターを捨てターン中その能力を得る',
      (p, c) => p.used[c.uid] !== G.turnNo && p.hand.some(hMon('怒羅魂頭')),
      hCopyRage,
    ),
    'H-SS01/0026': {redirectAttack: true, notNullified: true, text: ['攻撃を引き受け、単独攻撃は無効化されない']},
    'H-SS01/0027': {
      handAct: {
        label: 'ゲージ1でサイズ3のソウルへ',
        can: p => hRager(p) && p.gauge.length,
        declare: p =>
          pick(
            p,
            'ソウルに入れる先',
            monsters(p).filter(x => sizeOf(x) === 3),
          ),
        pay: hFee(1),
        run: async (p, c, t) => {
          if (t && areaOf(t)) hMove(p.hand, t.soul, c);
        },
      },
      when: {onSoulAttack: (p, c, t) => hRage(t)},
      onSoulAttack: async (p, c, t) => {
        hMod(t, 3000);
        await hEnemySoul(p);
      },
      text: ['■【起動】サイズ3の怒羅魂頭がいればゲージ1でサイズ3のソウルへ', '■怒羅魂頭が攻撃した時、攻撃力＋3000と相手ソウル1枚を除去'],
    },
    'H-SS01/0029': {
      callCan: p => hRage(p.buddy),
      onEnter: async p => hDeckDrop(p, hMon('怒羅魂頭')),
      onMilled: hCharge(1),
      text: ['■登場した時、山札から怒羅魂頭1体までをドロップへ', '■山札か場からドロップに置かれた時、ゲージ＋1'],
    },
    'H-SS01/0030': hHandAction(
      'サイズ3がいれば捨ててライフ1で防御力＋5000',
      p => size3(p) && p.life > 1 && battling().some(x => x.owner === p.i && hUnit(x)),
      async p => {
        const t = await pick(
          p,
          '防御力を上げる',
          battling().filter(x => x.owner === p.i && hUnit(x)),
        );
        if (t) t.bm.def = (t.bm.def || 0) + 5000;
      },
      async (p, c) => {
        await discardHand(p, c);
        payLife(p, 1);
      },
    ),
    'H-SS01/0032': hUse(
      '自身と手札1枚を捨ててドロップから怒羅魂頭をコール',
      p => p.hand.length,
      async p => hCallDrop(p, await pick(p, 'コールする怒羅魂頭', hFromDrop(p, hMon('怒羅魂頭')))),
      {
        pay: async (p, c) => {
          toDrop(c);
          await hDiscard(p, 1);
        },
      },
    ),
    'H-SS01/0033': {sizeDown: p => (hRager(p) ? 1 : 0), text: ['元のサイズ3の怒羅魂頭がいればサイズ−1']},
    'H-SS01/0034': {auraAll: (p, t) => (hRage(t) && sizeOf(t) === 3 ? {crit: 1} : null), text: ['サイズ3の怒羅魂頭の打撃力＋1']},
    'H-SS01/0036': {
      cost: {gauge: 1, discard: 1},
      ...hSearch(hBigRage),
      text: ['手札1枚を捨て、山札からサイズ3の怒羅魂頭を手札へ（ターン1回）'],
    },
    'H-SS01/0040': {
      counter: true,
      ...hChoose(
        p => fieldCards(p).filter(hRage),
        t => {
          t.tm.stay = {};
        },
      ),
      text: ['対抗 ／ 怒羅魂頭の次の破壊を防ぐ'],
    },
    'H-SS01/0041': {when: {onAttack: hRager}, onAttack: hCharge(1), text: ['■攻撃した時、サイズ3の怒羅魂頭がいればゲージ＋1']},
    'H-SS01/0042': {
      can: p => p.life <= 6 && hRager(p) && monsters(p).some(x => hRage(x) && sizeOf(x) === 0) && hOpp(p).length,
      declare: p => pick(p, '破壊する対象', hOpp(p)),
      play: async (p, c, t) => {
        if (t && areaOf(t)) await destroy(t);
        if (!G.over) await damage(foe(p), 2);
      },
      text: ['ライフ6以下、サイズ0と3の怒羅魂頭で相手1枚を破壊しダメージ2'],
    },
    'H-SS01/0044': {cost: {gauge: 3, soul: {from: 'field', max: 3, optional: true, filter: hPart}}, text: ['場の竜装機3枚までをソウルへ']},
    'H-SS01/0045': {
      cost: hDropSoul(2, 1, () => true),
      ...hInterrupt(
        'ライフ1で攻撃力4000以下を破壊',
        (p, c) => p.life > 1 && p.used[c.uid] !== G.turnNo && monsters(foe(p)).some(t => val(t, 'pow') <= 4000),
        async p =>
          hKillOne(
            p,
            monsters(foe(p)).filter(t => val(t, 'pow') <= 4000),
          ),
        async (p, c) => {
          p.used[c.uid] = G.turnNo;
          payLife(p, 1);
        },
      ),
    },
    'H-SS01/0047': hEnter('サイズ1と0の竜装機各1枚までを空きエリアにコール', hOpenParts),
    'H-SS01/0048': {onEnter: hMillHeal, onDestroyedAny: hMillHeal, text: ['■登場した時か破壊された時、山札2枚を落としライフ＋1']},
    'H-SS01/0049': {neoDouble: true, text: ['■【起動】ライフ6以下でゲージ1を払いソウルの持ち主のネオドラゴンに2回攻撃']},
    'H-SS01/0050': {
      when: {onJoinNeo: p => p.gauge.length && p.bariTurn !== G.turnNo},
      onJoinNeo: async p => {
        p.bariTurn = G.turnNo;
        if (await hConfirm(p, 'ゲージ1でドロー1？')) {
          await pay(p, {gauge: 1});
          draw(p, 1);
        }
      },
      text: ['■場かドロップからネオドラゴンのソウルに入った時、ゲージ1でドロー1'],
    },
    'H-SS01/0053': {
      when: {onSoulAttack: (p, c, t) => hNeo(t) && p.edgeTurn !== G.turnNo},
      onSoulAttack: async p => {
        p.edgeTurn = G.turnNo;
        await damage(foe(p), 1);
      },
      text: ['■ソウルの持ち主のネオドラゴンが攻撃した時、ダメージ1（同名ターン1回）'],
    },
    'H-SS01/0054': {neoCounter: hShieldPart, text: ['■【対抗】【起動】ネオドラゴンのソウルから捨て、ゲージ1とライフ1で魔法無効']},
    'H-SS01/0055': {
      ...hUniq,
      ...hOnceEvent('onOwnEnter', '竜装機が登場した時、ゲージ＋1', hCharge(1), (p, c, t) => hPart(t)),
      reviveSet: async p => {
        const t = p.deck.shift();
        if (t) {
          p.drop.push(t);
          if (hSpell(t)) p.life = 2;
        }
      },
    },
    'H-SS01/0056': {
      play: async p => {
        const t = await hDeckDrop(p, hUnit);
        if (t && p.drop.includes(t) && (await hConfirm(p, '山札の一番上に置く？'))) {
          remove(p.drop, t);
          p.deck.unshift(t);
        }
      },
      text: ['山札のモンスター1枚までをドロップへ。その後山札の一番上へ移せる'],
    },
    'H-SS01/0058': {
      can: p => hParts(p).length,
      preCast: async p => {
        const t = await pick(p, 'ドロップする竜装機', hParts(p));
        if (t && areaOf(t)) toDrop(t);
        else for (const c of fieldCards(p)) if (hMove(c.soul, p.drop, t)) break;
      },
      play: hHeal(4),
      text: ['場かソウルの竜装機を1枚落としライフ＋4'],
    },
    'H-SS01/0059': {
      aura: p => (fieldCards(p).some(x => x.soul.length >= 3) ? {crit: 2} : null),
      handAct: {
        label: 'ジャックナイフを探す',
        can: p => p.gauge.length >= 2,
        pay: async (p, c) => {
          await discardHand(p, c);
          await pay(p, {gauge: 2});
        },
        run: hSearch(t => hUnit(t) && hNamed(t, 'ジャックナイフ')).play,
      },
      text: ['ソウル3枚以上の味方がいれば打撃力＋2', '■【起動】自身を捨てゲージ2で山札からジャックナイフを手札へ'],
    },
    'H-SS01/0060': hUse(
      '手札1枚とゲージ1で竜装機をドロップからネオドラゴンのソウルへ',
      (p, c) => p.hand.length && p.gauge.length && p.used[c.uid] !== G.turnNo && monsters(p).some(hNeo),
      async p => {
        const t = await pick(p, 'ネオドラゴン', monsters(p).filter(hNeo)),
          x = await pick(p, '竜装機', p.drop.filter(hPart));
        if (t && hMove(p.drop, t.soul, x)) await hSoulJoined(p, t, x);
      },
      {
        pay: async (p, c) => {
          p.used[c.uid] = G.turnNo;
          await pay(p, {discard: 1, gauge: 1});
        },
      },
    ),
    'H-SS01/0061': {
      can: p => p.life <= 5 && hNeo(p.field.center) && sizeOf(p.field.center) >= 2 && !foe(p).field.center,
      play: async p => {
        await damage(foe(p), 2);
        if (G.over) return;
        const t = await pick(
          p,
          'ソウルを落とすカード',
          fieldCards(p).filter(x => x.soul.length),
          true,
        );
        if (!t) return;
        const xs = await hPickN(p, 'ドロップするソウル', t.soul, 3);
        for (const x of xs) hMove(t.soul, p.drop, x);
        if (xs.length) await damage(foe(p), xs.length);
      },
      text: ['ライフ5以下、中央にサイズ2以上のネオドラゴン・相手中央は空。ダメージ2とソウル3枚までの追加ダメージ'],
    },
    'H-EB04/0001': {
      stackOn: 'ジャックナイフかドラム',
      stackTest: t => hJack(t) || hDrum(t),
      aura: (p, c) => ({
        kw: [
          ...(c.soul.some(x => hNamed(x, 'ジャックナイフ')) ? ['移動', '2回攻撃'] : []),
          ...(c.soul.some(x => hNamed(x, 'ドラム')) ? ['貫通'] : []),
        ],
        crit: c.soul.some(x => hNamed(x, 'ドラム')) ? 1 : 0,
      }),
      text: ['ジャックナイフに重ねると移動・2回攻撃、ドラムなら貫通・打撃力＋1'],
    },
    'H-EB04/0002': hInterrupt(
      '自身をドロップしアスモダイをドロップからコール',
      p => p.i === G.turn && p.asmoTurn !== G.turnNo,
      async p => hCallDrop(p, await pick(p, 'アスモダイを選ぶ', hFromDrop(p, hAsmo))),
      async (p, c) => {
        p.asmoTurn = G.turnNo;
        toDrop(c);
      },
    ),
    'H-EB04/0003': hAttackEvent('Dエネミーがいれば2回攻撃', hB3Double, p => hCount(p, 'Dエネミー')),
    'H-EB04/0004': hUse(
      'ドロップからサイズ2のネオドラゴンを重ねる',
      p => hFromDrop(p, hNeoTwo).length,
      async (p, c, t) => {
        if (t && areaOf(c) && p.drop.includes(t)) await call(p, t, areaOf(c), false, p.drop, {stack: true, noRespond: true});
      },
      {declare: p => pick(p, '重ねる対象', hFromDrop(p, hNeoTwo))},
    ),
    'H-EB04/0005': {
      when: {dropEnter: (p, c, t) => hDrum(t) && p.goTurn !== G.turnNo && p.gauge.length},
      dropEnter: async (p, c, t) => {
        if (!p.drop.includes(c) || !areaOf(t) || !(await hConfirm(p, 'ゲージ1を払う？'))) return;
        p.goTurn = G.turnNo;
        await pay(p, {gauge: 1});
        if (await hConfirm(p, 'ソウルに入れる？（いいえでコール）')) hMove(p.drop, t.soul, c);
        else await hCallDrop(p, c);
      },
      text: ['■ドラムが登場した時、ゲージ1でドロップからソウルへ入るかコール（ターン1回）'],
    },
    'H-EB04/0006': hEnter('相手サイズ1以下を破壊かソウル1枚除去', async p => {
      if (await hConfirm(p, 'モンスターを破壊？（いいえでソウル除去）')) await hKillSmall(p);
      else await hEnemySoul(p);
    }),
    'H-EB04/0007': {
      ...hEnter('ゲージ1でドロップから白夜をコール', async p => {
        if (p.gauge.length && (await hConfirm(p, 'ゲージ1でコール？'))) {
          await pay(p, {gauge: 1});
          await hCallDrop(p, await pick(p, '白夜を選ぶ', hFromDrop(p, hNamedUnit('白夜'))));
        }
      }),
      soulAura: (p, t) => (hAttr(t, '忍者') ? {pow: 1000, def: 1000} : null),
    },
    'H-EB04/0008': {
      afterCombat: async (p, c) => {
        if (await hConfirm(p, '手札に戻す？')) toZone(c, p.hand);
      },
      text: ['■バトル終了時に手札に戻せる'],
    },
    'H-EB04/0009': {
      stackOn: 'サイズ3の深淵',
      stackTest: x => sizeOf(x) === 3 && hAttr(x, '深淵'),
      backSoul: true,
      noSoulGuard: true,
      when: {onDefend: (p, c) => c.soul.length >= 2},
      onDefend: async (p, c) => {
        if (await hBackSoul(p, c)) await hNoAttack();
      },
      text: ['サイズ3の深淵に重ねる。ソウルガード不可', '■攻撃された時か場を離れる時、ソウル2枚を山札の下に戻して防ぐ'],
    },
    'H-EB04/0010': {
      stackOn: '煉獄騎士団',
      stackTest: t => RK(t) && t.d.size >= 2,
      ...hInterrupt(
        '煉獄騎士団を破壊してスタンドし相手小型を破壊',
        p => G.turn === p.i && opposing(p, 2).length && monsters(p).some(RK),
        async (p, c) => {
          const t = await pick(p, '相手の対象', opposing(p, 2));
          if (await hKillOne(p, monsters(p).filter(RK))) {
            if (areaOf(c)) c.rest = false;
            if (t) await destroy(t);
          }
        },
      ),
    },
    'H-EB04/0011': {
      ...hEnter('ダークヒーローを捨てゲージ＋2。バトル終了時手札へ', async p => {
        if (await hDiscard(p, 1, hDark, true)) chargeTop(p, 2);
      }),
      returnAfterBattle: true,
    },
    'H-EB04/0012': {
      ...hInterrupt(
        'ファイナルに山札からサイズ3のヤミゲドウをコール',
        (p, c) => G.turn === p.i && G.phase === 'final' && p.used[c.uid] !== G.turnNo,
        async (p, c) => {
          p.used[c.uid] = G.turnNo;
          await hDeckCall(p, t => hBig(t) && hNamed(t, 'ヤミゲドウ'));
        },
      ),
      soulMine: true,
      burstKeys: ['onItemStrike'],
      onItemStrike: async (p, c) => {
        p.used['mine' + c.uid] = G.turnNo;
        await damage(foe(p), 1);
      },
      text: [
        '■【対抗】【起動】ファイナルに山札からサイズ3のヤミゲドウをコール',
        '■爆雷 ／ ソウルにある時、相手アイテムの攻撃でダメージ1（ターン1回）',
      ],
    },
    'H-EB04/0013': hHit('ゲージ＋1・ドロー1', hLifeCharge),
    'H-EB04/0014': {
      ...hNameEnter('demonSearch', '山札のデモンゴドルを手札へ', hSearch(hNamedUnit('デモンゴドル')).play),
      soulAura: (p, t) => (hNamed(t, 'デモンゴドル') ? {pow: 2000, def: 2000} : null),
    },
    'H-EB04/0015': {
      ...hDropAsSoul('他のアーマナイトのソウルへ', (p, c) => monsters(p).filter(x => x !== c && hArmor(x))),
      when: {onSoulAttack: (p, c, t) => hArmor(t)},
      onSoulAttack: async p => hPayKill(p, monsters(foe(p))),
    },
    'H-EB04/0016': {once: true, play: async p => draw(p, hWeapon(p) ? 2 : 1), text: ['ドロー1。武器装備ならさらに1（ターン1回）']},
    'H-EB04/0017': hNameEnter('allMine', 'サイズ2以下1枚を手札へ戻せる', async p =>
      hBounce(
        await pick(
          p,
          '戻す対象',
          G.p.flatMap(monsters).filter(x => sizeOf(x) <= 2),
          true,
        ),
      ),
    ),
    'H-EB04/0018': {
      ...hBreak(p => monsters(foe(p)).filter(x => sizeOf(x) === 3), true),
      can: p => monsters(p).some(t => sizeOf(t) === 2 && hAttr(t, '魔術師')) && size3(foe(p)),
    },
    'H-EB04/0019': {sneak: true, ...hCond('潜影。月影がいれば打撃力＋1', p => monsters(p).some(hNamedUnit('月影')), {crit: 1})},
    'H-EB04/0020': hTeamKill(
      '髑髏武者をドロップしてそのサイズ分追加ダメージ',
      async (p, c, t) => {
        p.syncTurn = G.turnNo;
        if (areaOf(t) && (await hConfirm(p, 'ドロップする？'))) {
          const n = sizeOf(t);
          toDrop(t);
          await damage(foe(p), n);
        }
      },
      (p, c, t) => p.syncTurn !== G.turnNo && hSkull(t) && hUnit(t),
    ),
    'H-EB04/0021': {
      counter: true,
      once: true,
      can: p => p.skullTurn === G.turnNo && p.skulls >= 2,
      play: hDraw(3),
      text: ['対抗 ／ 髑髏武者がこのターン2枚以上破壊されていればドロー3（ターン1回）'],
    },
    'H-EB04/0022': {
      alsoId: 'EB01/0013',
      ...hHandDrop(
        '自身を捨てゲージ1でデュエルズィーガーを探す',
        p => p.gauge.length,
        hDiscardFee(1),
        hSearch(t => hNamed(t, 'デュエルズィーガー')).play,
      ),
    },
    'H-EB04/0023': {
      sizeDown: (p, c) => (monsters(p).some(t => t !== c && hBigRage(t)) ? 3 : 0),
      text: ['他に元サイズ3の怒羅魂頭がいればサイズ−3'],
    },
    'H-EB04/0024': {saveRage: true, text: ['他の怒羅魂頭が場を離れる時に自身をドロップして残せる']},
    'H-EB04/0025': hDestroyOnEnter(
      p => monsters(foe(p)),
      p => hCount(p, '冒険者'),
    ),
    'H-EB04/0026': {
      ...hDropAsSoul('サイズ2以上でソウルのない魔王に入りソウルガードを付与', p =>
        monsters(p).filter(t => hMaster(t) && sizeOf(t) >= 2 && !t.soul.length),
      ),
      soulAura: (p, t) => (hMaster(t) ? {kw: ['ソウルガード']} : null),
    },
    'H-EB04/0027': {
      once: true,
      play: async p => {
        if (p.drop.some(hMon('魔王')) && (await hConfirm(p, '魔王を回収？（いいえでゲージとダメージ）')))
          await hDropGet(p, hMon('魔王'), false);
        else {
          chargeTop(p, 1);
          await damage(foe(p), 1);
        }
      },
      text: ['魔王1枚を回収かゲージ＋1とダメージ1（ターン1回）'],
    },
    'H-EB04/0028': hEnter('ドロップのアイテムを装備かワイダーサカーをコール', async p => {
      const x = await pick(
        p,
        '装備かコール',
        hFromDrop(p, t => t.d.type === 'item' || hMon('ワイダーサカー')(t)),
        true,
      );
      if (x?.d.type === 'item') await hReviveItem(p, x);
      else await hCallDrop(p, x);
    }),
    'H-EB04/0029': {
      callCan: p => hAttr(p.buddy, '黒竜'),
      ...hOnKill('霊撃でダメージ1、相手ゲージ1枚除去', async p => {
        await damage(foe(p), 1);
        hDropGauge(foe(p));
      }),
    },
    'H-EB04/0031': hInterrupt(
      '自身をドロップしてサイズ1以下を破壊',
      p => opposing(p, 1).length,
      hKillSmall,
      async (p, c) => toDrop(c),
    ),
    'H-EB04/0032': {
      once: true,
      play: async p => {
        const t = await pick(
          p,
          '搭乗先を選ぶ（キャンセルでライフ＋2）',
          p.drop.filter(t => t.d.ride && canPay(p, t.d.rideCost, t)),
          true,
        );
        if (!t) return heal(p, 2);
        const g = await chooseGauge(p, t.d.rideCost, t);
        if (!g) return;
        remove(p.drop, t);
        await pay(p, t.d.rideCost, g);
        await placeTransformed(p, t, t.d.rideCost, '搭乗');
      },
      text: ['ライフ＋2かドロップから搭乗（ターン1回）'],
    },
    'H-EB04/0033': {once: true, can: p => p.life >= 7, play: hLifeCharge, text: ['ライフ7以上でゲージ＋1・ドロー1（ターン1回）']},
    'H-EB04/0034': {
      can: p => monsters(p).some(hNeo),
      play: async p => {
        const t = await pick(
          p,
          'ネオドラゴンをコール',
          hHandOrDrop(p, x => hMon('ネオドラゴン')(x) && canPay(p, costOf(p, x), x)),
          true,
        );
        if (t) await chooseArea(p, t, false, p.hand.includes(t) ? p.hand : p.drop, {noRespond: true});
        if (monsters(p).filter(hNeo).length >= 3) await damage(foe(p), 3);
      },
      text: ['ネオドラゴンがいれば手札かドロップから追加コール。3体以上でダメージ3'],
    },
    'H-EB04/0035': {
      ...hUniq,
      ...hOnceEvent('onOwnEnter', '自ターンに爆雷が登場した時、ドロー1', hDraw(1), (p, c, t) => G.turn === p.i && t?.d?.burstKeys),
    },
    'H-EB04/0037': hCond('拳を装備中は攻防＋2000・移動', hFist, {pow: 2000, def: 2000, kw: ['移動']}),
    'H-EB04/0038': {counter: true, once: true, can: hWasHit, play: hCharge(3), text: ['対抗 ／ ダメージを受けた時、ゲージ＋3（ターン1回）']},
    'H-EB04/0039': {
      ...hBreak(p => opposing(p, 2), true),
      can: p => hWeapon(p) && !p.field.center && opposing(p, 2).length,
      text: ['対抗 ／ 武器を装備し中央が空なら相手のサイズ2以下を破壊'],
    },
    'H-EB04/0040': {noCenterCall: true, ...hAttackEvent('相手のサイズ1以下を破壊。中央へのコール不可', hKillSmall)},
    'H-EB04/0041': hAttackEvent('どちらかにダメージ1', async p =>
      damage((await hConfirm(p, '相手にダメージ？（いいえで自分）')) ? foe(p) : p, 1),
    ),
    'H-EB04/0042': {
      counter: true,
      can: p => hVariety(fieldCards(p), t => hAttr(t, '72柱')) >= 3,
      declare: p => hPickN(p, '手札に戻す', G.p.flatMap(monsters), 2),
      play: async (p, c, ts) => {
        for (const t of ts || []) await hBounce(t);
      },
      text: ['対抗 ／ 72柱が3種以上でモンスター2枚までを手札へ'],
    },
    'H-EB04/0043': {
      counter: true,
      once: true,
      ...hChoose(
        p => monsters(p).filter(hAsmo),
        t => {
          t.rest = false;
        },
      ),
      text: ['対抗 ／ アスモダイをスタンド（ターン1回）'],
    },
    'H-EB04/0044': {
      play: async p => {
        chargeTop(p, 2);
        if (
          hMove(
            p.drop,
            p.deck,
            await pick(
              p,
              '山札に戻す',
              p.drop.filter(t => hAttr(t, '秘剣') || hNamed(t, '絶命陣')),
              true,
            ),
          )
        )
          shuffle(p.deck);
      },
      text: ['ゲージ＋2。ドロップの秘剣か絶命陣1枚を山札に戻せる'],
    },
    'H-EB04/0045': {
      counter: true,
      onlyFromSoul: true,
      can: (p, c) => G.brokenOwner === p && p.sets.some(x => hNamed(x, '秘剣 絶命陣') && x.soul.includes(c)) && hBothSmall(p).length,
      declare: p => pick(p, '破壊する対象', hBothSmall(p)),
      play: async (p, c, t) => {
        if (t && (await destroy(t))) await damage(foe(p), 2);
      },
      text: ['対抗 ／ 味方破壊時に秘剣 絶命陣のソウルから使い相手の小型かアイテムを破壊しダメージ2'],
    },
    'H-EB04/0046': {
      can: p => monsters(p).some(t => hAncient(t) && sizeOf(t) === 3),
      play: async (p, c) => {
        if (hLady(p).length && (await hConfirm(p, 'ドラゴンロードのソウルへ？'))) {
          const t = await pick(p, 'ソウルに入れる先', hLady(p));
          if (t) {
            t.soul.push(c);
            c.movedToSoul = true;
          }
        } else await hDeckCall(p, t => hUnit(t) && t.d.size === 0, true);
      },
      ...hOnceEvent('onSoulAttack', 'ドラゴンロードが攻撃した時、ゲージ＋1', hCharge(1), (p, c, t) => hAttr(t, 'ドラゴンロード')),
      text: [
        'サイズ3のエンシェントがいれば山札からサイズ0を無料コールか、ドラゴンロードのソウルへ',
        '■ソウルの持ち主が攻撃した時、ゲージ＋1（ターン1回）',
      ],
    },
    'H-EB04/0047': {...hFightBoost('怒羅魂頭', () => [6000, 6000]), text: ['対抗 ／ 戦闘中の怒羅魂頭の攻防＋6000']},
    'H-EB04/0048': {noCenter: true, ...hCond('センター不可。ライフ5以下で攻撃力＋1000・打撃力＋1', p => p.life <= 5, {pow: 1000, crit: 1})},
    'H-EB04/0050': {
      counter: true,
      can: p => G.knightBroken === p,
      play: async p => {
        heal(p, 1);
        await hDropGet(p, hRecoverKnight, false);
      },
      text: ['対抗 ／ 騎士が破壊された時、ライフ＋1と騎士1枚を回収'],
    },
    'H-EB04/0051': {
      when: {onMainStart: hStarSides},
      onMainStart: async p => {
        draw(p, 1);
        await damage(foe(p), 1);
      },
      text: ['■メインフェイズ開始時に左右に星がいればドロー1とダメージ1'],
    },
    'H-EB04/0052': {
      counter: true,
      ...hChoose(
        p => fieldCards(p).filter(x => hAttr(x, '星')),
        (t, p) => {
          t.tm.stay = {};
          if (hStarSides(p)) chargeTop(p, 1);
        },
      ),
      text: ['対抗 ／ 星1枚を次の破壊から守り、左右が星ならゲージ＋1'],
    },
    'H-EB04/0053': {
      ...hUniq,
      ...hOnceEvent(
        'onSpellUse',
        '大魔法を使った時、ドロー2して自身をドロップ',
        async (p, c) => {
          draw(p, 2);
          toDrop(c);
        },
        (p, c, t) => hNamed(t, '大魔法'),
      ),
    },
    'H-EB04/0056': {
      callCan: p => p.drop.some(t => hAttr(t, '死')),
      sneak: true,
      ...hHit('他に死があればライフ＋1', hHeal(1), (p, c) => hWith(p, c, t => hAttr(t, '死'))),
    },
    'H-EB04/0057': {
      play: async p => {
        p.noMonsterReply = G.turnNo;
      },
      text: ['このターン相手モンスターへの攻撃中は相手の対抗不可'],
    },
    'H-EB04/0058': {...hRecover(t => hUnit(t) && t.d.sneak), text: ['ドロップから潜影のモンスターを回収']},
    'H-EB04/0059': {
      returnAfterBattle: true,
      ...hEnter(
        '他のダークヒーローがいれば相手ソウル1枚を除去可能。バトル終了時に手札へ',
        async p =>
          hEject(
            p,
            await pick(
              p,
              '対象',
              monsters(foe(p)).filter(x => x.soul.length),
              true,
            ),
          ),
        hDarkActive,
      ),
    },
    'H-EB04/0060': {
      play: async p => {
        chargeTop(p, 1);
        if (p.deck.length && (await hConfirm(p, p.deck[0].d.name + 'をドロップへ？'))) await hMill(p, 1);
      },
      text: ['ゲージ＋1後、山札の一番上を見て落とすか決める'],
    },
    'H-EB04/0061': {
      counter: true,
      ...hChoose(
        p => monsters(foe(p)),
        t => {
          t.rest = true;
        },
      ),
      can: p => !monsters(p).length && monsters(foe(p)).length,
      text: ['対抗 ／ 自分のモンスターがいなければ相手1体をレスト'],
    },
    'H-EB04/0062': hHandDrop(
      'サイズ2のネオドラゴンがいれば捨ててライフ＋1、2枚でドロー1、3枚で回収',
      p => p.seeker !== G.turnNo && monsters(p).some(hNeoTwo),
      async (p, c) => {
        p.seeker = G.turnNo;
        await discardHand(p, c);
      },
      async p => {
        heal(p, 1);
        if (hCount(p, 'ネオドラゴン') >= 2) draw(p, 1);
        if (hCount(p, 'ネオドラゴン') >= 3) await hDropGet(p, () => true, false);
      },
    ),
    'H-EB04/0063': {neoBreak: true, text: ['■【起動】ネオドラゴンのソウルからゲージ2で相手モンスターを破壊']},
    'H-EB04/0064': {...hRecover(hMon('竜装機')), text: ['ドロップから竜装機のモンスターを回収']},
    'H-EB04/0065': {
      can: p => p.life <= 6,
      once: true,
      play: async p => {
        for (let i = 0; i < 2; i++) if (!(await hDropGet(p, t => hHundred(t) && t.d.size <= 1))) break;
      },
      text: ['ライフ6以下でドロップのサイズ1以下の百鬼2枚までを回収（ターン1回）'],
    },
    'H-BT04/0001': {
      stackOn: 'ドラム',
      bond: true,
      onAttackPhaseStart: async p => hKillOne(p, hOpp(p)),
      text: ['ドラムに重ねる', '■ライフ0の時ソウル1枚でライフ1', '■アタックフェイズ開始時、相手のカード1枚を破壊'],
    },
    'H-BT04/0002': {
      sizeDown: (p, c) => (monsters(p).some(t => t !== c && t.d.size === 3) ? 2 : 0),
      saveBig: true,
      text: ['サイズ3がいればサイズ−2。サイズ3の破壊を自身のドロップで防げる'],
    },
    'H-BT04/0003': hEnter('山札からソウル＋3', async (p, c) => {
      if (areaOf(c)) c.soul.push(...p.deck.splice(0, 3));
    }),
    'H-BT04/0004': {
      cost: {gauge: 2, sacrifice: 1},
      soulCounter: hRestoreWeapon,
      ...hInterrupt(
        'ライフ5以下で武器のソウルへ。ゲージ1で武器をスタンド',
        p => p.life <= 5 && hWeapon(p),
        async (p, c) => {
          if (hWeapon(p)) toZone(c, p.field.item.soul);
        },
      ),
    },
    'H-BT04/0005': {
      cost: hDropSoul(3, 2, hBlackDragon, true),
      onBattleDestroyed: hAutoDamage(1),
      text: ['黒竜2枚までをソウルへ', '■攻撃で破壊された時、ダメージ1'],
    },
    'H-BT04/0006': {
      cost: hDropSoul(3, 3, hBlackKnight, true),
      onCall: async (p, c) => {
        if (isBuddyMonster(p, c)) await soulCost(p, c, {from: 'drop', max: 2, filter: hBlackKnight, optional: true});
      },
      ...hInterrupt(
        'サイズ以上のソウルを山札の下に置いて相手1体を破壊',
        (p, c) => monsters(foe(p)).some(x => sizeOf(x) <= c.soul.length),
        async (p, c) => {
          const t = await pick(
            p,
            '破壊する対象',
            monsters(foe(p)).filter(x => sizeOf(x) <= c.soul.length),
          );
          if (!t) return;
          const n = sizeOf(t),
            ts = await hPickN(p, '山札の下へ戻す順番', c.soul, c.soul.length);
          if (ts.length < n) return;
          for (const x of ts) hMove(c.soul, p.deck, x);
          await destroy(t);
        },
      ),
    },
    'H-BT04/0007': {
      cost: hDropSoul(1, 1, () => true),
      ...hOnceAct(
        'ソウルの竜装機を落とし相手1枚を破壊',
        (p, c) => c.soul.some(hPart) && hOpp(p).length,
        async p => hKillOne(p, hOpp(p)),
        async (p, c) => hMove(c.soul, p.drop, await pick(p, 'ドロップする竜装機', c.soul.filter(hPart))),
      ),
    },
    'H-BT04/0008': {
      cost: {gauge: 3, soul: {from: 'field', max: 4, min: 1, optional: true, filter: hMon('百鬼')}},
      burstKeys: ['onFoeDraw'],
      when: {onFoeDraw: p => p.life <= 6},
      onFoeDraw: hAutoDamage(1),
      text: ['百鬼1体以上をソウルへ', '■爆雷 ／ ライフ6以下で相手が引いた時、ダメージ1'],
    },
    'H-BT04/0009': hTaken(
      'ゲージ1でドロー1',
      async p => {
        if (p.gauge.length && (await hConfirm(p, 'ゲージ1で引く？'))) {
          await pay(p, {gauge: 1});
          draw(p, 1);
        }
      },
      undefined,
      true,
    ),
    'H-BT04/0010': {
      aura: (p, c) => ({crit: c.soul.length}),
      ...hOnceAct('ゲージ1で山札からソウル＋1。ソウル枚数分の打撃力増加', p => p.gauge.length, hTopSoul, hFee(1)),
    },
    'H-BT04/0012': hOnceAct(
      '山札2枚を落として防御力5000以下を破壊か2回攻撃',
      p => p.deck.length >= 2,
      async (p, c) => {
        if (await hConfirm(p, '相手を破壊？（いいえで2回攻撃）'))
          await hKillOne(
            p,
            monsters(foe(p)).filter(t => val(t, 'def') <= 5000),
          );
        else await hB3Double(p, c);
      },
      async p => hMill(p, 2),
    ),
    'H-BT04/0013': {
      once: true,
      play: async p => {
        chargeTop(p, 1);
        await hRevealSlay.play(p);
      },
      text: ['ゲージ＋1後、上3枚から斬魔1枚までを手札へ。残りを落とす（ターン1回）'],
    },
    'H-BT04/0014': hOnKill('霊撃1、ドロップの黒竜モンスター4種以上なら4', async p =>
      damage(foe(p), hVariety(p.drop, hMon('黒竜')) >= 4 ? 4 : 1),
    ),
    'H-BT04/0015': {
      ...hChoose(
        p => monsters(foe(p)),
        async (t, p) => {
          const n = sizeOf(t);
          if (await destroy(t)) heal(p, n);
        },
      ),
      text: ['相手モンスターを破壊し、そのサイズ分回復'],
    },
    'H-BT04/0016': {
      counter: true,
      play: async p => {
        if (foeAttacking(p) && (await hConfirm(p, '攻撃を無効化？（いいえで黒騎士をバディ扱い）'))) await hNoAttack();
        else p.blackBuddy = G.turnNo;
      },
      text: ['対抗 ／ 攻撃無効か、攻撃フェイズに黒騎士をバディとして扱う'],
    },
    'H-BT04/0017': {cost: {gauge: 1, damage: 1}, sneak: true, ...hHit('ドロー1。潜影持ち', hDraw(1))},
    'H-BT04/0018': hInterrupt(
      'ファイナルにゲージ1とソウル3枚で追加ターン',
      (p, c) => G.phase === 'final' && G.turn === p.i && c.soul.length >= 3 && p.gauge.length,
      async p => {
        G.extraTurn = p.i;
      },
      async (p, c) => {
        await pay(p, {gauge: 1});
        await hEject(p, c, 3);
      },
    ),
    'H-BT04/0019': hEnter(
      'ソウルを持つネオドラゴンがいればゲージ＋1とドロー1',
      async p => {
        p.dust = G.turnNo;
        await hLifeCharge(p);
      },
      p => p.dust !== G.turnNo && monsters(p).some(t => hNeo(t) && t.soul.length),
    ),
    'H-BT04/0020': {
      auraAll: (p, t) => (hJack(t) ? {kw: ['移動']} : null),
      aura: p => ({pow: 1000 * hTotalSoul(p)}),
      text: ['ジャックナイフに移動。味方のソウル1枚ごとに攻撃力＋1000'],
    },
    'H-BT04/0021': {noCenter: true, ...hTaken('相手のゲージを1枚落とす', async p => hDropGauge(foe(p)), undefined, true)},
    'H-BT04/0022': hInterrupt(
      '五角を手札から捨て相手サイズ2以下をレスト',
      (p, c) => p.used[c.uid] !== G.turnNo && p.hand.some(hFiveMon) && opposing(p, 2).length,
      async p => {
        const t = await pick(p, 'レストする対象', opposing(p, 2));
        if (t) t.rest = true;
      },
      async (p, c) => {
        p.used[c.uid] = G.turnNo;
        await hDiscardOne(p, hFiveMon);
      },
    ),
    'H-BT04/0023': {cost: hDropSoul(1, 1, x => hAttr(x, '竜騎士')), text: ['ドロップの竜騎士をソウルへ']},
    'H-BT04/0024': {
      cost: {damage: 1},
      can: p => fieldCards(p).some(hFive),
      once: true,
      play: hLifeCharge,
      text: ['五角がいれば自分にダメージ1、ゲージ＋1とドロー1（ターン1回）'],
    },
    'H-BT04/0025': {
      set: true,
      cost: {soul: {from: 'deckTop', max: 2}},
      ...hInterrupt(
        'ソウル1枚で次のダメージ1軽減。空なら自身をドロップ',
        (p, c) => c.soul.length,
        async (p, c) => {
          p.damageCut = {n: (p.damageCut?.n || 0) + 1};
          if (!c.soul.length) toDrop(c);
        },
        hCostSoul,
      ),
    },
    'H-BT04/0026': {
      centerAttackOnly: true,
      ...hCond('左右への攻撃不可。他の竜騎士で攻撃力＋3000', (p, c) => hWith(p, c, x => hAttr(x, '竜騎士')), {pow: 3000}),
    },
    'H-BT04/0027': {
      aura: (p, c) => (hWith(p, c, hArmor) ? {kw: ['貫通']} : null),
      ...hAttackEvent('他にデュエルドラゴンがいれば2回攻撃', hB3Double, (p, c) => hWith(p, c, hDuel)),
    },
    'H-BT04/0028': hHandAction(
      'ゲージ1とライフ1で中央にコールし攻撃を引き受ける',
      p => foeAttacking(p) && p.life > 1 && p.gauge.length,
      async (p, c) => {
        if (p.hand.includes(c)) {
          await call(p, c, 'center', false, p.hand, {noRespond: true});
          if (G.battle && p.field.center === c) G.battle.target = c;
        }
      },
      p => pay(p, {gauge: 1, life: 1}),
    ),
    'H-BT04/0030': {
      cost: {gauge: 2, discard: 1},
      play: async p => hDeckCall(p, t => hBig(t) && hDuel(t), true),
      text: ['手札1枚を捨て山札からサイズ3のデュエルドラゴンを無料コール'],
    },
    'H-BT04/0031': {
      ...hUniq,
      when: {onAttackEnd: p => p.gauge.length},
      onAttackEnd: async p => {
        if (await hConfirm(p, 'ゲージ1でソウルを増やす？')) {
          await pay(p, {gauge: 1});
          await hTopSoul(
            p,
            await pick(
              p,
              'ソウルを増やす',
              fieldCards(p).filter(t => !t.d.privateSoul),
            ),
          );
        }
      },
      text: ['■攻撃フェイズ終了時にゲージ1で味方のソウル＋1'],
    },
    'H-BT04/0033': {
      can: p => hSpirit(p) >= 5 && p.field.item,
      play: async p => {
        const t = await pick(p, 'スタンドするアイテム', hItems(p));
        if (t) {
          t.rest = false;
          hMod(t, 0, 0, 1);
        }
        G.extraAttack = p.i;
      },
      text: ['ドロップの斬魔と闘気が5枚以上でアイテムをスタンド・打撃力＋1、追加攻撃フェイズ'],
    },
    'H-BT04/0036': {
      callCan: p => hVariety(p.drop, hDeath) >= 3,
      sneak: true,
      auraAll: (p, t, c) => (t !== c && hMon('死')(t) ? {pow: 2000, crit: 1} : null),
      text: ['ドロップに死3種でコール。潜影と他の死の攻撃力＋2000・打撃力＋1'],
    },
    'H-BT04/0037': {
      ...hAttackShield(
        '味方を破壊',
        p => G.battle.target === 'fighter' && monsters(p).length,
        async p => {
          chargeTop(p, 1);
          heal(p, 1);
        },
      ),
      notNullified: true,
      preCast: async p => hKillOne(p, monsters(p)),
    },
    'H-BT04/0038': hUse('手札1枚を捨てレストして相手モンスターの配置を変更', (p, c) => !c.rest && p.hand.length, hShiftAll, {
      pay: async (p, c) => {
        await hDiscard(p, 1);
        await hRest(p, c);
      },
    }),
    'H-BT04/0039': {play: hDeathRush, text: ['ドロップからサイズの異なる死を2体まで別エリアにコールし追加攻撃フェイズ']},
    'H-BT04/0040': hNeoAtt('ゲージ1で相手1枚を破壊', async p => hPayKill(p, hOpp(p))),
    'H-BT04/0041': hNeoAtt('相手ソウルを1枚落とす', hEnemySoul),
    'H-BT04/0042': {onlyArea: 'left', neoDiscount: true, text: ['レフト限定。ネオドラゴンのコールコストをゲージ1軽減']},
    'H-BT04/0043': hReveal(3, x => hSmall(x) || x.d.type === 'item', '小型モンスターかアイテム'),
    'H-BT04/0044': {...hNegateCall('サイズ3', hBig), cost: {gauge: 1, discard: 1}},
    'H-BT04/0046': {
      can: p => p.drop.filter(hPart).length >= 5,
      preCast: async p => {
        for (let i = 0; i < 5; i++) hMove(p.drop, p.deck, await pick(p, '山札の下に戻す順番', p.drop.filter(hPart)));
      },
      play: async p => {
        const t = await pick(p, 'スタンドするモンスター', monsters(p));
        if (t) t.rest = false;
        for (const w of hItems(p)) if (hAttr(w, '武器')) w.rest = false;
        G.extraAttack = p.i;
        p.sealedExtra = true;
      },
      text: ['竜装機5枚を山札の下へ。武器とモンスター1枚をスタンドし相手対抗不可の追加攻撃フェイズ'],
    },
    'H-BT04/0047': {
      onlyWarMachines: true,
      ...hInterrupt(
        '手札1枚で相手の攻撃力か防御力−2000',
        p => p.hand.length && hOpp(p).length,
        async p => {
          const t = await pick(p, '弱体化する対象', hOpp(p));
          if (await hConfirm(p, '攻撃力を下げる？（いいえで防御力）')) hMod(t, -2000);
          else hMod(t, 0, -2000);
        },
        p => hDiscard(p, 1),
      ),
    },
    'H-BT04/0048': {callCan: p => p.life <= 5, text: ['ライフ5以下でコール']},
    'H-BT04/0049': {
      noCenter: true,
      ...hEnter('装備に貫通を付与。センター不可', async p => hMod(await pick(p, 'アイテムを選ぶ', hItems(p)), 0, 0, 0, '貫通')),
    },
    'H-BT04/0050': {onDestroyedByEffect: hDraw(1), text: ['■効果で破壊された時、ドロー1']},
    'H-BT04/0051': hBeforeMain('山札から必殺技を探しファイナルへ', async p => {
      await searchDeck(p, x => x.d.type === 'impact', '必殺技を探す', true);
      G.jumpPhase = 'final';
    }),
    'H-BT04/0052': hShield(p => fieldCards(p).some(x => x.d.name.includes('五角'))),
    'H-BT04/0053': {cost: {gauge: 1, damage: 1}, ...hTaken('攻撃以外ならライフ＋1', hHeal(1), (p, c, n, attack) => !attack, true)},
    'H-BT04/0054': finisher(2, p => ['武装騎竜', '竜騎士'].every(a => fieldCards(p).some(x => x.d.attr.includes(a)))),
    'H-BT04/0055': hDestroyOnEnter(hOpp, p => hVariety(p.drop, hDuel) >= 3),
    'H-BT04/0057': hAttackEvent(
      'ライフ5以下でソウル入り武器があれば2回攻撃',
      hB3Double,
      p => p.life <= 5 && hItems(p).some(t => hAttr(t, '武器') && t.soul.length),
    ),
    'H-BT04/0058': {
      ...hChoose(
        p => monsters(p),
        t => hMod(t, 0, 0, 0, '2回攻撃'),
      ),
      can: p => !p.field.center && monsters(p).length,
      once: true,
      text: ['中央が空ならモンスター1体に2回攻撃を付与（ターン1回）'],
    },
    'H-BT04/0059': {counter: true, once: true, play: hCharge(3), text: ['対抗 ／ ゲージ＋3（ターン1回）']},
    'H-BT04/0060': {
      counter: true,
      can: p => p.drop.some(hSlay),
      play: async p => {
        p.damageZero = true;
        heal(p, 1);
      },
      text: ['対抗 ／ ドロップに斬魔があれば次のダメージ0・ライフ＋1'],
    },
    'H-BT04/0061': {foeProof: true, ...hCond('相手の効果破壊を防ぐ。ライフ6以上なら打撃力−1', p => p.life >= 6, {crit: -1})},
    'H-BT04/0063': hOnKill(
      '他の黒騎士がいればダメージ1、バディなら2',
      async (p, c) => damage(foe(p), isBuddyMonster(p, c) ? 2 : 1),
      hOtherBlack,
    ),
    'H-BT04/0064': {buddyProof: true, ...hCond('他の黒騎士がいれば防御力＋5000。バディなら相手の効果破壊を防ぐ', hOtherBlack, {def: 5000})},
    'H-BT04/0065': {
      aura: (p, c) => ({...(hOtherBlack(p, c) ? {pow: 3000, def: 3000} : {}), crit: isBuddyMonster(p, c) ? 2 : 0}),
      text: ['他の黒騎士がいれば攻防＋3000。バディなら打撃力＋2'],
    },
    'H-BT04/0066': hDropAsSoul('味方のサイズ2以上のソウルへ', (p, c) => monsters(p).filter(t => t !== c && sizeOf(t) >= 2)),
    'H-BT04/0067': {set: true, protectDead: true, text: ['死のモンスターの手札戻しと相手効果による破壊を防ぐ']},
    'H-BT04/0068': {
      play: async p => {
        let n = 0;
        for (const t of monsters(p).filter(hBlackDragon)) {
          const hit = val(t, 'crit');
          if (await destroy(t)) n += hit;
        }
        if (n && !G.over) await damage(foe(p), n);
      },
      text: ['味方の黒竜を全て破壊し、破壊した打撃力の合計分ダメージ'],
    },
    'H-BT04/0069': hSoulSide('left'),
    'H-BT04/0071': hSoulSide('right'),
    'H-BT04/0072': {
      counter: true,
      ...hChoose(
        p => hItems(p).filter(t => hAttr(t, '武器')),
        t => {
          t.rest = false;
        },
      ),
      can: p => timing?.phase === 'after' && timing.byWeapon && timing.dealtBy === p && hWeapon(p),
      text: ['対抗 ／ 武器がダメージを与えた時、武器をスタンド'],
    },
    'H-BT04/0073': hBeforeMain('ゲージ＋2とドロー2でメイン終了', async p => {
      chargeTop(p, 2);
      draw(p, 2);
      G.jumpPhase = 'attack';
    }),
    'H-BT04/0074': {
      counter: true,
      can: p => foeAttacking(p),
      play: async () => {
        if (G.battle?.atk.length === 1) await hNoAttack();
      },
      text: ['対抗 ／ 単独攻撃を無効化'],
    },
    'H-BT04/0075': {cost: {gauge: 2, discard: 1}, notNullified: true, text: ['手札1枚を捨てて装備。単独攻撃は無効化されない']},
    'H-BT04/0076': hNameEnter('leon', '戦神機を捨てドロー2', async p => {
      if (await hDiscard(p, 1, t => hAttr(t, '戦神機'), true)) draw(p, 2);
    }),
    'H-BT04/0077': {
      cost: {gauge: 3, discard: 1},
      ...hChoose(hOpp, async (t, p) => {
        await hEject(p, t);
        await destroy(t);
      }),
      text: ['手札1枚を捨てて相手のソウル1枚を落とし持ち主のカードを破壊'],
    },
    'H-BT04/0078': {aura: p => ({pow: 1000 * p.drop.filter(t => hAttr(t, '武器')).length}), text: ['ドロップの武器1枚ごとに攻撃力＋1000']},
    'H-BT04/0080': {callCan: p => fieldCards(p).some(hFive), text: ['場に五角があればコール可能']},
    'H-BT04/0081': hInterrupt(
      '自身をドロップして紅蓮か拳の打撃力＋1',
      p => hRaiseFist(p).length,
      async p => hMod(await pick(p, '強化する対象', hRaiseFist(p)), 0, 0, 1),
      async (p, c) => toDrop(c),
    ),
    'H-BT04/0082': {
      once: true,
      can: p => p.life <= 5 && p.hand.length <= 2 && foe(p).hand.length <= 2,
      play: async p => {
        for (const q of [p, foe(p)]) await hEmpty(q);
        for (const q of [p, foe(p)]) draw(q, 4);
      },
      text: ['ライフ5以下で双方手札2枚以下なら、双方全て捨てて4枚引く（ターン1回）'],
    },
    'H-BT04/0083': {
      ...hBreak(hFoeBack, true),
      can: p => hWasHit(p) && hFoeBack(p).length,
      text: ['対抗 ／ ダメージを受けた時、相手アイテムか魔法を破壊'],
    },
    'H-BT04/0084': {
      counter: true,
      once: true,
      ...hChoose(p => fieldCards(p).filter(t => hAttr(t, '竜騎士')), hBounce),
      text: ['対抗 ／ 竜騎士1枚を手札へ（ターン1回）'],
    },
    'H-BT04/0088': {
      noCenter: true,
      callCan: p => hVariety(p.drop, hDuel) >= 4,
      text: ['センター不可。ドロップのデュエルドラゴン4種以上でコール可能'],
    },
    'H-BT04/0089': {
      play: async p => {
        if (foe(p).sets.length && (await hConfirm(p, '設置魔法を破壊？（いいえでソウルを落とす）'))) await hKillOne(p, foe(p).sets);
        else await hEnemySoul(p);
      },
      text: ['相手の設置魔法1枚を破壊か相手のソウル1枚除去'],
    },
    'H-BT04/0090': {
      counter: true,
      lastChance: true,
      can: p => !p.hellReturn && G.lethal === p,
      play: async p => {
        p.hellReturn = true;
        p.lifeGuard = G.turnNo;
      },
      text: ['対抗 ／ ライフ0になる時、次のライフ0を1に置換（試合1回）'],
    },
    'H-BT04/0093': {onlyArea: 'center', sneak: true, text: ['センター限定。潜影']},
    'H-BT04/0094': {
      sneak: true,
      ...hHit(
        'ライフ6以下なら相手の設置魔法かアイテムを破壊',
        async p => hKillOne(p, hFoeBack(p)),
        p => p.life <= 6,
      ),
    },
    'H-BT04/0095': hHandAction(
      'コールして自分にダメージ1',
      (p, c) => canPay(p, c.d.cost, c),
      async (p, c) => {
        if (p.hand.includes(c)) {
          await chooseArea(p, c, false, p.hand, {noRespond: true});
          if (areaOf(c)) await damage(p, 1);
        }
      },
    ),
    'H-BT04/0097': {
      counter: true,
      can: p => G.resp?.by === foe(p) && G.resp.impact,
      play: hHeal(4),
      text: ['対抗 ／ 相手が必殺技を使った時、ライフ＋4'],
    },
    'H-BT04/0098': {
      counter: true,
      play: async p => {
        p.safeSides = G.turnNo;
      },
      text: ['対抗 ／ このターン左右の味方は破壊されない'],
    },
    'H-BT04/0099': hInterrupt(
      '自分のターンに味方1体を破壊してスタンド',
      (p, c) => p.i === G.turn && p.used[c.uid] !== G.turnNo && monsters(p).length,
      async (p, c) => {
        p.used[c.uid] = G.turnNo;
        if ((await hKillOne(p, monsters(p))) && areaOf(c)) c.rest = false;
      },
    ),
    'H-BT04/0100': {
      when: {onSoulHit: (p, c, t) => hNeo(t)},
      onSoulHit: async p => {
        if (await hConfirm(p, 'ゲージを増やす？（いいえで回復）')) chargeTop(p, 1);
        else heal(p, 1);
      },
      text: ['■ソウルの持ち主のネオドラゴンの攻撃でダメージを与えた時、ゲージかライフ＋1'],
    },
    'H-BT04/0102': {...hFightBoost('ネオドラゴン', () => [5000, 5000]), text: ['対抗 ／ 戦闘中のネオドラゴンの攻防＋5000']},
    'H-BT04/0103': {
      ...hBreak(p => opposing(p, 2), true),
      can: p => G.turn !== p.i && monsters(p).some(t => t.soul.length) && opposing(p, 2).length,
      preCast: async p =>
        hEject(
          p,
          await pick(
            p,
            'ソウルを落とす',
            monsters(p).filter(t => t.soul.length),
          ),
        ),
      text: ['対抗 ／ 相手ターンに味方ソウル1枚で相手サイズ2以下を破壊'],
    },
    'H-BT04/0104': {
      ...hUniq,
      ...hOnceAct(
        'ゲージ1で手札の竜装機をネオドラゴンのソウルへ',
        p => p.gauge.length && p.hand.some(hPart) && monsters(p).some(hNeo),
        async p => {
          const x = await pick(p, '竜装機を選ぶ', p.hand.filter(hPart), true);
          if (x) {
            const t = await pick(p, 'ネオドラゴンを選ぶ', monsters(p).filter(hNeo));
            if (t) hMove(p.hand, t.soul, x);
          }
        },
        hFee(1),
      ),
    },
    'H-BT04/0105': {onDefend: pierceOff, text: ['■攻撃された時、攻撃カードの貫通を無効化']},
    'H-BT04/0106': {
      ...hAttackShield('手札1枚を捨てファイターへの攻撃', p => G.battle.target === 'fighter'),
      cost: {gauge: 2, discard: 1},
      notNullified: true,
    },
    'H-BT04/0107': {
      genericEquip: true,
      cost: {discard: 1},
      ...hUse('レストして相手にダメージ1', (p, c) => !c.rest, hAutoDamage(1), {pay: hRest}),
    },
    'H-BT04/0109': {
      optionalJack: true,
      teamShield: true,
      text: ['ジャックナイフに重ねられる。相手の効果ダメージとアイテムの効果破壊を防ぐ。竜装機がソウルにあれば相手ターンの効果破壊も防ぐ'],
    },
    'H-BT04/0112': {
      neoCounter: hDragonShield,
      text: ['■【対抗】【起動】相手攻撃中にソウルの自身とゲージ1で攻撃無効。ジャックナイフならゲージ不要'],
    },
    'H-PP01/0001': hInterrupt(
      'ゲージ1で単独攻撃を無効化されなくする',
      (p, c) => p.gauge.length && !c.tm.notNullified,
      async (p, c) => {
        c.tm.notNullified = true;
      },
      hFee(1),
    ),
    'H-PP01/0002': {
      onDestroyedAny: async p => hDistinctAreas(p, (await hMill(p, 3)).filter(hUnit)),
      text: ['■破壊された時、山札の上3枚を落とし、その中のモンスター3枚までを別々のエリアに無料コール'],
    },
    'H-PP01/0003': {
      cost: hDropSoul(2, 1, hSpell, true),
      onDestroyedAny: hHeal(1),
      text: ['魔法1枚までをソウルへ', '■破壊された時、ライフ＋1'],
    },
    'H-PP01/0004': {stayCost: {gauge: 2}, text: ['場を離れる代わりにゲージ2を払える']},
    'H-PP01/0005': hEnter('相手モンスターかアイテムのソウルを1枚落として破壊', {
      declare: p => pick(p, '相手カード', hEnemies(p)),
      run: async (p, c, t) => {
        if (t && areaOf(t)) {
          await hEject(p, t);
          await destroy(t);
        }
      },
    }),
    'H-PP01/0006': hUse(
      'ゲージ2で山札からソウルへ1枚',
      p => p.gauge.length >= 2,
      async (p, c) => {
        const t = await pick(p, 'ソウルに入れる', uniqueCards(p.deck));
        if (areaOf(c)) hMove(p.deck, c.soul, t);
        shuffle(p.deck);
      },
      {pay: hFee(2)},
    ),
    'H-PP01/0007': hTaken(
      'ライフ＋1・相手にダメージ1',
      async p => {
        heal(p, 1);
        await damage(foe(p), 1);
      },
      undefined,
      true,
    ),
    'H-PP01/0008': {onEnter: hTopSoul, onAttack: hAutoDamage(1), text: ['■登場した時、山札からソウル＋1', '■攻撃した時、ダメージ1']},
    'H-PP01/0009': hOnceEvent(
      'afterCombat',
      'バトル終了時、味方モンスターがいなければゲージ1でスタンドと打撃力＋1',
      async (p, c) => {
        if (await hConfirm(p, 'ゲージ1でスタンド？')) {
          await pay(p, {gauge: 1});
          c.rest = false;
          hMod(c, 0, 0, 1);
        }
      },
      p => !monsters(p).length && p.gauge.length,
    ),
    'H-PP01/0010': hAttackEvent(
      'ライフ5以下なら手札を捨てダメージ2',
      async p => {
        if (await hDiscard(p, 1, () => true, true)) await damage(foe(p), 2);
      },
      p => p.life <= 5 && p.hand.length,
    ),
    'H-PP01/0011': {
      sizeDown: hTotalSoul,
      ...hAttackEvent('味方のソウル合計3枚以上なら2回攻撃。枚数分サイズ減少', hB3Double, p => hTotalSoul(p) >= 3),
    },
    'H-PP01/0012': hEnter('手札1枚を捨てて相手1枚を手札へ', async p => {
      if (await hDiscard(p, 1, () => true, true)) await hBounce(await pick(p, '手札に戻す', hOpp(p)));
    }),
    'H-PP01/0013': hUse(
      'ゲージ1でドロップの小型エンシェントを他の場所にサイズ0でコール',
      p => p.gauge.length && p.drop.some(hSmallAncient),
      async (p, c) => {
        const t = await pick(p, 'コールする対象', p.drop.filter(hSmallAncient));
        if (!t) return;
        const slots = AREAS.filter(a => a !== areaOf(c) && !(a === 'center' && t.d.noCenter) && (!t.d.onlyArea || t.d.onlyArea === a));
        if (slots.length)
          await call(
            p,
            t,
            await ask(
              p,
              'コールする場所',
              slots.map(value => ({label: AN[value], value})),
            ),
            false,
            p.drop,
            {free: true, noRespond: true, zeroSize: true},
          );
      },
      {pay: hFee(1)},
    ),
    'H-PP01/0014': hUse(
      'ワイダーサカー1体を落とし小型をドロップからコール',
      p => p.queen !== G.turnNo && monsters(p).some(hWider),
      async p =>
        hCallDrop(
          p,
          await pick(
            p,
            'コールする対象',
            hFromDrop(p, t => hWider(t) && t.d.size <= 1),
          ),
        ),
      {
        pay: async p => {
          p.queen = G.turnNo;
          return hSpendField(p, hWider);
        },
      },
    ),
    'H-PP01/0015': {
      onEnemyLoss: async (p, c, t, n) => {
        if (n > 0) await damage(foe(p), n);
      },
      text: ['■相手モンスターが破壊された時、そのサイズ分のダメージ'],
    },
    'H-PP01/0016': {
      ...hChoose(
        p => monsters(foe(p)),
        async (t, p, c) => {
          const n = sizeOf(t);
          if ((await destroy(t)) && n <= 2 && p.gauge.length && (await hConfirm(p, 'ゲージ1で手札に戻す？'))) {
            await pay(p, {gauge: 1});
            c.movedToHand = true;
          }
        },
      ),
      text: ['相手モンスターを破壊。サイズ2以下ならゲージ1で自身を回収'],
    },
    'H-PP01/0017': hOnceAct(
      '相手の山札を1枚落とし、モンスターなら2回攻撃、魔法ならゲージ1で破壊',
      () => true,
      async (p, c) => {
        const [x] = await hMill(foe(p), 1);
        if (!x) return;
        if (hUnit(x)) await hB3Double(p, c);
        if (hSpell(x)) await hPayKill(p, hEnemies(p));
      },
    ),
    'H-PP01/0018': {neoCounter: hForce, text: ['■【対抗】【起動】ゲージ1でソウルの持ち主の次の破壊を防ぐ（同名ターン1回）']},
    'H-PP01/0019': hEnter('ドロップから五角を回収したら自分にダメージ1', async p => {
      if (await hDropGet(p, hFiveMon)) await damage(p, 1);
    }),
    'H-PP01/0020': {cost: {damage: 1}, counter: true, play: hHeal(3), text: ['対抗 ／ 自分にダメージ1でライフ＋3']},
    'H-PP01/0021': hBurst('onFoeSpell', () => true, '相手の魔法'),
    'H-PP01/0022': {
      ...hUse(
        'ゲージ1で他のデュエルドラゴンのソウルへ。貫通付与',
        (p, c) => p.gauge.length && hWith(p, c, hDuel),
        async (p, c, t) => {
          if (t && areaOf(t)) toZone(c, t.soul);
        },
        {
          pay: hFee(1),
          declare: (p, c) =>
            pick(
              p,
              '対象',
              fieldCards(p).filter(t => t !== c && hDuel(t)),
            ),
        },
      ),
      soulAura: (p, t) => (hDuel(t) ? {kw: ['貫通']} : null),
    },
    'H-PP01/0023': {
      once: true,
      play: async p => {
        chargeTop(p, 1);
        if (p.life <= 6) draw(p, 1);
      },
      text: ['ゲージ＋1。ライフ6以下でドロー1（ターン1回）'],
    },
    'H-PP01/0024': {
      ...hUniq,
      ...hOnceEvent('onHandGain', 'スタート以外で相手の手札が増えた時、相手は1枚捨てる', async p => hDiscard(foe(p), 1)),
    },
    'H-PP01/0025': hDestroyOnEnter(
      p => monsters(foe(p)),
      p => hCount(p, '忍法'),
    ),
    'H-PP01/0026': {
      once: true,
      play: async p => {
        chargeTop(p, 1);
        const n = hCount(p, '髑髏武者');
        if (n >= 2) draw(p, 1);
        if (n >= 3) heal(p, 1);
      },
      text: ['ゲージ＋1。髑髏武者2枚以上でドロー1、3枚以上でライフ＋1（ターン1回）'],
    },
    'H-PP01/0027': {callCan: hRager, ...hEnter('ゲージ＋1。サイズ3の怒羅魂頭が必要', hCharge(1))},
    'H-PP01/0028': {
      play: async p => {
        if (hCount(p, '冒険者')) await hKillOne(p, hItems(foe(p)));
        if (hCount(p, 'Dエネミー')) await hKillOne(p, foe(p).sets);
        if (hCount(p, '魔王')) await hKillOne(p, monsters(foe(p)));
      },
      text: ['冒険者で相手アイテム、Dエネミーで魔法、魔王でモンスターを各1枚破壊'],
    },
    'H-PP01/0029': hEnter('山札のモンスター1枚までをドロップへ', async p => hDeckDrop(p, hUnit)),
    'H-PP01/0030': hEnter('両者が挨拶するか選ぶ。挨拶で回復し手札1枚を捨て、しなければゲージ＋1', async p => {
      for (const q of [p, foe(p)])
        if (await hConfirm(q, '挨拶する？')) {
          heal(q, 1);
          await hDiscard(q, 1);
        } else chargeTop(q, 1);
    }),
    'H-PP01/0031': hEnter(
      '手札からならゲージ1で山札の同名1枚をコール',
      async (p, c) => {
        if (await hConfirm(p, 'ゲージ1を払う？')) {
          await pay(p, {gauge: 1});
          await hDeckCall(p, t => t.d.name === c.d.name);
        }
      },
      (p, c) => c.enterHand && p.gauge.length,
    ),
    'H-PP01/0032': {
      once: true,
      can: p => p.hand.length >= 2,
      play: async p => {
        if (await hDiscard(p, 1)) await hDropGet(p, hRecoverZero, false);
      },
      text: ['手札1枚を捨ててサイズ0のモンスターを回収（ターン1回）'],
    },
    'H-PP01/0033': hEnter('ドロップの破壊1枚までを手札へ', async p => hDropGet(p, x => hAttr(x, '破壊'))),
    'H-PP01/0034': {sneak: true, text: ['潜影']},
    'H-PP01/0035': hInterrupt(
      '場の自身に変身する',
      (p, c) => !c.transformed && canPay(p, c.d.transformCost, c),
      async (p, c) => {
        if (areaOf(c)) await transformOnField(p, c);
      },
    ),
    'H-PP01/0036': {
      returnAfterBattle: true,
      ...hEnter('ダークヒーローを捨て相手アイテムを破壊。バトル終了時に手札へ', async p => {
        if (await hDiscard(p, 1, hDark, true)) await hKillOne(p, hItems(foe(p)));
      }),
    },
    'H-PP01/0037': hOnKill('ドロップの竜装機1枚までをソウルへ', async (p, c) => {
      const x = await pick(p, 'ソウルへ入れる竜装機', p.drop.filter(hPart), true);
      if (x && areaOf(c) && hMove(p.drop, c.soul, x)) await hSoulJoined(p, c, x);
    }),
    'H-PP01/0039': hEnter(
      '他に竜騎士がいればドロップから装備',
      async p =>
        hReviveItem(
          p,
          await pick(
            p,
            '装備するアイテム',
            hFromDrop(p, t => t.d.type === 'item'),
            true,
          ),
        ),
      (p, c) => hWith(p, c, hIsKnight),
    ),
    'H-PP01/0040': {
      ...hChoose(
        p => fieldCards(p).filter(hIsKnight),
        t => {
          t.tm.notNullified = true;
        },
      ),
      text: ['竜騎士1枚の単独攻撃は無効化されない'],
    },
    'H-PP01/0041': {
      ...hPPMove,
      burstKeys: ['onFoeEnter', 'onFoeMove'],
      when: {...hPPMove.when, onFoeMove: (p, c) => p.used[c.uid] !== G.turnNo},
      onFoeMove: hPPMove.onFoeEnter,
    },
    'H-PP01/0042': {
      ...hFightBoost('デュエルドラゴン', () => [3000, 3000, '反撃']),
      text: ['対抗 ／ 戦闘中のデュエルドラゴンに攻防＋3000・反撃'],
    },
    'H-PP01/0043': hOnKill('2回攻撃を得る', hB3Double),
    'H-PP01/0044': hEnter(
      '効果コールならゲージとライフ＋1',
      async p => {
        chargeTop(p, 1);
        heal(p, 1);
      },
      (p, c) => c.enterEffect,
    ),
    'H-PP01/0045': hUnitSoul(
      t => t.d.size >= 2 && hAttr(t, '72柱'),
      {pow: 1000, def: 1000, kw: ['ソウルガード']},
      'サイズ2以上の72柱のソウルへ。攻防＋1000とソウルガード',
    ),
    'H-PP01/0046': {
      counter: true,
      discount72: true,
      play: async p => hClear(monsters(foe(p))),
      text: ['対抗 ／ 72柱の枚数分ゲージ軽減。相手モンスター全破壊'],
    },
    'H-PP01/0047': {dieAtTurnEnd: true, ...hEnter('相手のゲージを1枚落とす。ターン終了時に破壊', async p => hDropGauge(foe(p)))},
    'H-PP01/0049': {katanaDiscount: true, text: ['手札のサイズ2以上のカタナワールドのコールコストをゲージ1軽減']},
    'H-PP01/0050': {
      counter: true,
      ...hRecover(hWaterSmall),
      can: p => G.brokenOwner === p && p.drop.some(hWaterSmall),
      text: ['対抗 ／ 味方破壊時に水かサイズ1以下のモンスターを回収'],
    },
    'H-PP01/0051': hInterrupt(
      '自分の攻撃フェイズに味方1体を破壊して攻撃力＋5000',
      p => p.i === G.turn && G.phase === 'attack' && monsters(p).length,
      async (p, c) => {
        if (await hKillOne(p, monsters(p))) hMod(c, 5000);
      },
    ),
    'H-PP01/0052': exchangeHand,
    'H-PP01/0053': {
      counter: true,
      can: size3,
      play: async p => {
        p.damageCut = {n: 3};
      },
      text: ['対抗 ／ サイズ3がいれば次のダメージを3軽減'],
    },
    'H-PP01/0054': hOnceAct(
      'ライフ1で相手にダメージ1',
      p => p.life > 1,
      hAutoDamage(1),
      async p => payLife(p, 1),
    ),
    'H-PP01/0055': hAttackEvent(
      '冒険者装備で貫通、2枚装備なら2回攻撃',
      async (p, c) => hMod(c, 0, 0, 0, '貫通', ...(hItems(p).length >= 2 ? ['2回攻撃'] : [])),
      p => hHasItem(p, '冒険者'),
    ),
    'H-PP01/0056': hUnitSoul(t => hAttr(t, 'Dエネミー'), {pow: 3000}, 'Dエネミーのソウルへ。攻撃力＋3000'),
    'H-PP01/0057': hAllyBuff('Dエネミー', 1000, 1000, 0, '反撃'),
    'H-PP01/0059': {centerWider: true, reduceNonAttack: true, text: ['中央がワイダーサカーでも攻撃可能。攻撃以外のダメージを1軽減']},
    'H-PP01/0060': {
      counter: true,
      once: true,
      play: async p => {
        chargeTop(p, 3);
        p.emptyGauge = G.turnNo;
      },
      text: ['対抗 ／ ゲージ＋3。ターン終了時にゲージを全て落とす（ターン1回）'],
    },
    'H-PP01/0061': {
      counter: true,
      ...hChoose(
        p => battling().filter(t => t.owner === p.i && hUnit(t)),
        t => {
          t.bm.def = (t.bm.def || 0) + val(t, 'pow');
        },
      ),
      text: ['対抗 ／ 戦闘中の味方の攻撃力分、防御力増加'],
    },
    'H-PP01/0062': hAfterDeath,
    'H-PP01/0063': {
      onDiscard: async p => {
        if (await hConfirm(p, '自分のゲージを増やす？（いいえで相手ゲージ除去）')) chargeTop(p, 1);
        else hDropGauge(foe(p));
      },
      when: {afterCombat: p => hHasItem(p, 'ダークヒーロー')},
      afterCombat: async (p, c) => toZone(c, p.hand),
      text: ['■捨てられた時、ゲージ＋1か相手ゲージを1枚除去', '■バトル終了時にダークヒーロー装備なら手札へ'],
    },
    'H-PP01/0065': {
      ...hBreak(p => monsters(foe(p)), true),
      can: p => G.leftOwner === p && monsters(foe(p)).length,
      text: ['対抗 ／ 攻撃フェイズ中の味方退場時、相手モンスターを破壊'],
    },
    'H-PP01/0067': {
      counter: true,
      can: p => hFoeTarget(p) && sizeOf(G.battle.target) <= 2 && !G.battle.target.soul.length,
      declare: () => G.battle?.target,
      play: async (p, c, t) => {
        if (t && t !== 'fighter') await hBounce(t);
        chargeTop(p, 1);
      },
      text: ['対抗 ／ 攻撃されたソウルのない小型を手札へ戻しゲージ＋1'],
    },
    'H-PP01/0068': {play: async p => chargeTop(p, monsters(p).length), text: ['自分のモンスター数だけゲージを増やす']},
    'PR/0170': {auraAll: (p, t) => (G.saturday && monsters(p).includes(t) ? {pow: 100} : null), text: ['土曜は味方モンスターの攻撃力＋100']},
    'PR/0172': {onlyArea: 'center', cost: {gauge: 1, soul: {from: 'hand', max: 1}}, text: ['センター限定。手札1枚をソウルへ']},
    'PR/0173': hCond('ソウル2枚以上で攻撃力＋2000・打撃力＋1', (p, c) => c.soul.length >= 2, {pow: 2000, crit: 1}),
    'PR/0174': {
      when: {onSoulKill: (p, c, t) => hNeo(t)},
      onSoulKill: hAutoDamage(1),
      text: ['■ソウルの持ち主のネオドラゴンが攻撃で破壊した時、ダメージ1'],
    },
    'PR/0175': {...hRecover(t => hNeo(t) && isBuddyMonster(G.p[t.owner], t)), once: true, text: ['ネオドラゴンのバディを回収（ターン1回）']},
    'PR/0176': hInterrupt(
      'ブレイブマシンを捨て次のダメージを2軽減',
      p => p.grandWall !== G.turnNo && p.hand.some(hMachine),
      async p => {
        p.damageCut = {n: 2};
      },
      async p => {
        p.grandWall = G.turnNo;
        await hDiscardOne(p, hMachine);
      },
    ),
    'PR/0177': hOnceEvent(
      'onAttack',
      '拳と連携攻撃した時、その拳に2回攻撃',
      async (p, c, atk) => hMod(await pick(p, '強化する拳', hFistLink(p, atk)), 0, 0, 0, '2回攻撃'),
      (p, c, atk) => atk.length > 1 && hFistLink(p, atk).length,
    ),
    'PR/0179': hUse(
      'ワイダーサカーとゲージ1でドロー2',
      p => p.eyeTurn !== G.turnNo && p.gauge.length && p.hand.some(t => hAttr(t, 'ワイダーサカー')),
      hDraw(2),
      {
        pay: async p => {
          p.eyeTurn = G.turnNo;
          await pay(p, {gauge: 1, discardAttr: 'ワイダーサカー'});
        },
      },
    ),
    'PR/0180': hOnceAct(
      '手札1枚を捨てドロップの竜装機をソウルへ',
      p => p.hand.length,
      async (p, c) => {
        const t = await pick(p, '竜装機を選ぶ', p.drop.filter(hPart));
        if (t && areaOf(c) && hMove(p.drop, c.soul, t)) await hSoulJoined(p, c, t);
      },
      p => hDiscard(p, 1),
    ),
    'PR/0181': {
      once: true,
      play: async p => {
        const t = await pick(p, '竜装機を選ぶ', p.deck.filter(hPart), true);
        if (t) {
          if (await hConfirm(p, 'ゲージへ？（いいえでドロップ）')) {
            hMove(p.deck, p.gauge, t);
            hGaugeAdded(p);
          } else hMove(p.deck, p.drop, t);
        }
        shuffle(p.deck);
      },
      text: ['山札の竜装機1枚までをゲージかドロップへ（ターン1回）'],
    },
    'PR/0186': {onJoinNeo: hCharge(1), text: ['■場かドロップからネオドラゴンのソウルに入った時、ゲージ＋1']},
    'PR/0187': {sneak: true, ...hBurst('onEnemyLoss', (t, p) => G.turn === p.i, '自分のターンに相手モンスター破壊')},
    'PR/0188': {
      can: p => p.life <= 6,
      play: async p => {
        const ts = await hPickN(p, 'ブレイブマシンを回収', p.drop.filter(hMon('ブレイブマシン')), 2);
        addFromDrop(p, ts);
        if (ts.length === 2) await hDiscard(p, 1);
      },
      text: ['ライフ6以下でブレイブマシンを2体まで回収。2枚なら手札1枚を捨てる'],
    },
    'PR/0190': hEnter('山札からソウルへ1枚', async (p, c) => {
      const t = await pick(p, 'ソウルに入れる', uniqueCards(p.deck));
      if (areaOf(c)) hMove(p.deck, c.soul, t);
      shuffle(p.deck);
    }),
    'PR/0191': {cost: hDropSoul(1, 1, () => true), text: ['ドロップ1枚をソウルへ']},
    'PR/0192': {
      can: hWeapon,
      play: async p => {
        chargeTop(p, 2);
        heal(p, 1);
      },
      text: ['武器装備中にゲージ＋2・ライフ＋1'],
    },
    'PR/0193': {cost: hHyakkiCall, ...hBurst('onFoeEnter', () => true, '相手モンスターの登場')},
    'PR/0195': hTaken('ライフ＋1', hHeal(1), undefined, true),
    'PR/0196': {
      ...hHandDrop('自身を捨てゲージ2で相手のアイテムを破壊', p => p.gauge.length >= 2 && foe(p).field.item, hDiscardFee(2), hPRBreak),
      ...hHandAction(
        '相手攻撃フェイズは自身とゲージ3で相手装備破壊',
        p => G.phase === 'attack' && p.i !== G.turn && p.gauge.length >= 3 && foe(p).field.item,
        hPRBreak,
        hDiscardFee(3),
      ),
    },
    'PR/0197': {counter: true, play: hCharge(2), text: ['対抗 ／ ゲージ＋2']},
    'PR/0198': {
      ...hChoose(
        p => fieldCards(p).filter(t => hAttr(t, '武装騎竜')),
        t => hMod(t, 3000, 0, 0, '貫通'),
      ),
      text: ['武装騎竜に攻撃力＋3000と貫通'],
    },
    'PR/0199': {
      allFlags: true,
      counter: true,
      can: p => opposing(p, 2).length || (p.i === G.turn && G.phase === 'main' && !G.battle && !G.resp),
      declare: async p => {
        if (
          p.i === G.turn &&
          G.phase === 'main' &&
          !G.battle &&
          !G.resp &&
          (!opposing(p, 2).length || (await hConfirm(p, '角王を探す？（いいえでレスト）')))
        )
          return 'king';
        return pick(p, 'レストする対象', opposing(p, 2));
      },
      play: async (p, c, t) => {
        if (t === 'king') await searchDeck(p, x => hUnit(x) && x.d.kw.includes('角王'), '角王を選ぶ', true);
        else if (t && areaOf(t)) t.rest = true;
      },
      text: ['全フラッグ対応。山札から角王を手札へ、または対抗で相手サイズ2以下をレスト'],
    },
    'PR/0200': hCond(
      '変身中で指定のドラムがいるかライフ6以下なら貫通',
      (p, c) => c.transformed && (p.life <= 6 || monsters(p).some(t => hNamed(t, 'プリンで幸せ ドラム'))),
      {kw: ['貫通']},
    ),
    'PR/0201': {
      when: {onEnter: p => !p.field.item, onAttack: p => fieldCards(p).some(t => hNamed(t, '牙王'))},
      onEnter: async p => {
        const t = await pick(
          p,
          '変身するカード',
          p.drop.filter(x => x.d.transform && canPay(p, x.d.transformCost, x)),
        );
        if (t) await transformFromDrop(p, t);
      },
      onAttack: hHeal(1),
      text: ['■登場した時、未装備ならドロップから変身', '■攻撃した時、牙王がいればライフ＋1'],
    },
    'PR/0202': hAttackEvent('自身を破壊か自分にダメージ1', async (p, c) => {
      if (await hConfirm(p, '自身を破壊？')) await destroy(c);
      else await damage(p, 1);
    }),
    'PR/0204': {
      when: {onEnter: hPRReady, onTaken: hPRReady},
      onEnter: hPRBreakOnce,
      onTaken: hPRBreakOnce,
      text: ['■登場した時かダメージを受けた時、相手アイテムを破壊（ターン1回）'],
    },
    'PR/0206': {
      cost: hDropSoul(2, 1, () => true),
      ...hCond('ソウル2枚以上で攻撃力＋2000・貫通', (p, c) => c.soul.length >= 2, {pow: 2000, kw: ['貫通']}),
    },
    'PR/0207': {
      redirectAttack: true,
      ...hOnceAct(
        'ライフ1で貫通と2回攻撃。相手の攻撃を引き受ける',
        p => p.life > 1,
        async (p, c) => hMod(c, 0, 0, 0, '貫通', '2回攻撃'),
        async p => payLife(p, 1),
      ),
    },
    'PR/0208': {
      burstKeys: ['onEnemyAttack'],
      when: {onEnemyAttack: hAttackMine},
      onEnemyAttack: async (p, c) => {
        p.used[c.uid] = G.turnNo;
        if (!(await hConfirm(p, '山札1枚を落とす？'))) return;
        const [x] = await hMill(p, 1);
        if (x) await damage(hSpell(x) ? p : foe(p), x.d.type === 'impact' ? 3 : 1);
      },
      text: ['■爆雷 ／ 相手モンスターが攻撃した時に山札1枚を落とす。魔法なら自分に1、必殺技なら相手に3、他は相手に1（ターン1回）'],
    },
    'PR/0209': hEnter('手札を1枚捨てて同名以外のモンスターを回収', async (p, c) => {
      if (await hDiscard(p, 1, () => true, true)) await hDropGet(p, x => hUnit(x) && x.d.name !== c.d.name, false);
    }),
    'PR/0210': hAttackEvent('ドロップ1枚をソウルへ', async (p, c) => {
      if (areaOf(c)) hMove(p.drop, c.soul, await pick(p, 'ソウルに入れる', p.drop));
    }),
    'PR/0211': hInterrupt(
      '相手のモンスターを破壊して自分にダメージ2',
      (p, c) => p.used[c.uid] !== G.turnNo && monsters(foe(p)).length,
      async (p, c) => {
        p.used[c.uid] = G.turnNo;
        await hKillOne(p, monsters(foe(p)));
        if (!G.over) await damage(p, 2);
      },
    ),
    'PR/0212': {
      counter: true,
      once: true,
      can: p => G.turn !== p.i && monsters(p).some(hNeo) && p.drop.some(hPart),
      play: hNeoPart,
      text: ['対抗 ／ 相手ターンにドロップの竜装機をネオドラゴンのソウルへ（ターン1回）'],
    },
    'PR/0220': {
      optionalNeo: true,
      ...hCond('サイズ2以上のネオドラゴンに重ねられる。ソウルの竜装機で攻防＋2000・打撃力＋1', (p, c) => c.soul.some(hPart), {
        pow: 2000,
        def: 2000,
        crit: 1,
      }),
    },
    'PR/0222': {text: ['記念カード ／ 追加効果なし']},
    'PR/0223': {
      unlimited: true,
      soulAura: (p, t, c) => {
        if (!hNeo(t)) return null;
        const n = p.drop.filter(x => x.d.name === c.d.name).length;
        return n >= 2 ? {pow: 1000 * n, kw: ['移動', '貫通']} : {pow: 1000};
      },
      text: ['枚数制限なし。ネオドラゴンのソウルで攻撃力＋1000。ドロップに同名2枚以上なら枚数×1000と移動・貫通'],
    },
    'PR/0225': {
      cost: hHyakkiCall,
      burstKeys: ['onEnemyAttack'],
      when: {onEnemyAttack: hAttackMine},
      onEnemyAttack: async (p, c) => {
        p.used[c.uid] = G.turnNo;
        await damage(foe(p), 1);
      },
      text: ['■爆雷 ／ 相手モンスターが攻撃した時、ダメージ1（ターン1回）'],
    },
  };
  const hundred = typeof process !== 'undefined' && process.versions?.node ? require('../cards-hundred.json').cards : [];
  for (const c of hundred) {
    if (D[c.no] || c.no !== c.engineNo) continue;
    const {name, type, world, size, pow, crit, def: defense, kw, cost, text, requiresRule} = c;
    const lifelink = kw.find(k => k.startsWith('ライフリンク'));
    def(c.no, {
      name,
      type,
      world,
      size,
      pow,
      crit,
      def: defense,
      attr: c.attrs,
      kw,
      cost,
      ...c.traits,
      lifelink: Number(lifelink?.replace('ライフリンク', '')) || 0,
      ...(kw.includes('装備変更') ? {equipChange: true} : {}),
      text: requiresRule ? [...text, '固有効果は未対応'] : text,
      ...(kw.includes('星合体') ? {acts: starFusion} : {}),
      ...(c.burst ? burst(...c.burst) : {}),
      ...(hPlays[c.no] || ((type === 'spell' || type === 'impact') && requiresRule ? {can: () => false} : {})),
    });
    const d = D[c.no];
    const fee = d.cost;
    const costs = [
      fee.gauge && 'ゲージ' + fee.gauge,
      fee.life && 'ライフ' + fee.life,
      fee.damage && '自分にダメージ' + fee.damage,
      fee.discard && '手札' + fee.discard + '枚',
      fee.discardAttr && fee.discardAttr + 'を捨てる',
      fee.sacrifice && '味方' + fee.sacrifice + '体をドロップ',
      fee.soul?.from === 'deckTop' && '山札からソウル＋' + fee.soul.max,
    ].filter(Boolean);
    const details = [
      costs.length && 'コスト　' + costs.join('・'),
      kw.join('・'),
      d.noCenter && 'センター不可',
      d.transformCost?.gauge && '変身 ゲージ' + d.transformCost.gauge,
      d.rideCost?.gauge && '搭乗 ゲージ' + d.rideCost.gauge,
      d.transformCost?.life && '変身 ライフ' + d.transformCost.life,
      d.rideCost?.life && '搭乗 ライフ' + d.rideCost.life,
    ];
    if (d.text !== text) details.push(...d.text);
    else
      details.push(
        ...text.filter(
          t => !t.startsWith('ゲージ −') && !t.startsWith('ライフ −') && !t.startsWith('山札からソウル') && !kw.some(k => t.includes(k)),
        ),
      );
    d.text = [...new Set(details.filter(Boolean))];
  }
  for (const c of hundred) if (!D[c.no] && D[c.engineNo]) D[c.no] = {...D[c.engineNo], id: c.no};

  // 「このカードは無効化されず」と書かれた必殺技は、無効化されない（公式Q158）
  for (const d of Object.values(D))
    if (Array.isArray(d.text) && d.text.some(t => String(t).includes('このカードは無効化されず'))) d.notNullified = true;

  // ===== 基本処理 =====
  function draw(p, n) {
    // ディスターブハンド・ドラゴン：相手はカードの効果でカードを引けない（ターンのドローは効果ではない）
    if (!G.naturalDraw && fieldCards(foe(p)).some(x => x.d.blockFoeDraw) && p.deck.length) {
      log(`${p.name} はカードの効果で引けない（ディスターブハンド）`);
      return;
    }
    if(n>0&&p.deck.length)hHandGain(p);
    if(n>0&&p.deck.length&&G.phase!=='deck'&&hReactive(foe(p),'onFoeDraw').length)(G.drawTriggers||=[]).push({owner:foe(p).i,foeDraw:true});
    if(n>0 && p.deck.length && !G.naturalDraw && G.phase!=='deck'){
      for(const s of p.sets)if(s.d.onEffectDraw && p.used[s.uid]!==G.turnNo && !abilityOff(s)){
        p.used[s.uid]=G.turnNo;
        (G.drawTriggers ||= []).push(s);
      }
    }
    for (let k = 0; k < n && p.deck.length; k++) { const c = p.deck.shift(); delete c.known; p.hand.push(c); }
    check();
  }
  // fixed: 減らないダメージ（必殺技）。チェレックス！で0にできない
  // 戻り値は実際にダメージを与えたか（０に減らした時は false。「ダメージを与えた時」の能力は発動しない）
  // fromAttack: 攻撃によるダメージか（飛竜の盾は攻撃によるダメージだけ軽減できる）
  async function damage(p, n, fixed, fromAttack, pierce, deferCheck) {
    if(!fromAttack&&G.casting.at(-1)?.p===foe(p)&&hTeamProtection(p))return false;
    const battle = G.battle;
    if(!fromAttack && foe(p).spiritBonus && G.casting.at(-1)?.text?.some(t=>t.includes('霊撃'))) n+=foe(p).spiritBonus;
    // 解決前に構えた軽減（黒竜の盾・飛竜の盾・チェレックス！）を使い切る。減らないダメージでは使わない
    if (p.damageShield) {
      const shield = p.damageShield;
      p.damageShield = null;
      if (!fixed) {
        log(`${p.name}：受けるダメージを0にした`); heal(p, 1);
        if (p.reflectOnShield === shield) { p.reflectOnShield = null; log(`${p.name}：エインセルのダメージ反射`); await damage(foe(p), 1); }
        return false;
      }
    }
    // 金竜の盾：次のダメージを０にする（黒竜の盾と違い、ライフは回復しない）
    if (p.damageZero) {
      const zero = p.damageZero;
      p.damageZero = null;
      if (!fixed) {
        log(`${p.name}：受けるダメージを0にした`);
        if (p.reflectOnShield === zero) { p.reflectOnShield = null; log(`${p.name}：エインセルのダメージ反射`); await damage(foe(p), 1); }
        return false;
      }
    }
    if (p.chillax === G.turnNo && n > 0) {
      p.chillax = null;
      if (!fixed) { log(`${p.name}：チェレックス！でダメージを0にした`); heal(p, 1); return false; }
      log(`${p.name}：チェレックス！のライフ＋１（ダメージは減らせない）`); heal(p, 1);
    }
    // ゴルドリッター：連携攻撃で受けるダメージは２になる（装備している側だけ）
    if(!fixed && fromAttack && p.noAttackDamage===G.turnNo)return false;
    if (fromAttack && G.battle && G.battle.def === p
      && G.battle.atk.filter(areaOf).length >= 2 && p.field.item && p.field.item.id === 'BT04/0002') {
      if (n !== 2) log(`${p.name}：${p.field.item.d.name}で連携攻撃のダメージは２`);
      n = 2;
    }
    // アミーゴ★タカタ：相手のターン中、２以上のダメージを１減らす。
    // 公式Q686：軽減カードより先に適用できる（4ダメージ→タコスで3→軽減3で0）
    if(p.invincible===G.turnNo)return false;
    if(!fixed&&n>=3&&fieldCards(p).some(t=>t.d.cutThree))n--;
    if(!fixed)for(const x of fieldCards(p))if(n>0&&x.d.payReduce&&p.gauge.length&&!abilityOff(x)&&await hConfirm(p,'ゲージ1でダメージを1減らす？')){
      await ability(p,x,()=>pay(p,{gauge:1}),x.d.text);n--;
    }
    if(!fixed&&fromAttack&&p.field.item?.d.capAttack)n=Math.min(n,p.field.item.d.capAttack);
    if (!fixed && G.turn !== p.i && n >= 2 && fieldCards(p).some(x => x.d.tacoReduce)) {
      n -= 1; log(`${p.name}：めちゃ痛タコス！でダメージを１減らした`);
    }
    // ダメージ・コントロール：そのターン中、次に受けるダメージを２（戦神機なら４）減らす
    if (!fixed && p.damageDown && p.damageDown.turn === G.turnNo) {
      const cut = Math.min(n, p.damageDown.n);
      p.damageDown = null;
      n -= cut; log(`${p.name}：受けるダメージを${cut}減らした`);
    }
    // 「そのダメージを２減らす」（アキレウスの盾など）。減らないダメージには使えない
    if (!fixed && p.damageCut) {
      const cut = p.damageCut.n || 0; p.damageCut = null;
      const before = n; n = Math.max(0, n - cut);
      log(`${p.name}：受けるダメージを${before - n}減らした`);
    }
    // 聖護 プリドゥエン：ダメージを受ける時、ゲージを払ってそのダメージを減らしてよい
    const guard = p.field.item, cutBy = guard && !abilityOff(guard) && guard.d.payCut;
    if (!fixed && n > 0 && cutBy && canPay(p, {gauge: cutBy.gauge})
      && await ask(p, `${guard.d.name}：ゲージ${cutBy.gauge}を払って、受けるダメージ${n}を${cutBy.n}減らす？`, [{label: '使う', value: true}, {label: '使わない', value: false}], false, guard)) {
      await ability(p, guard, async () => {
        await pay(p, {gauge: cutBy.gauge}); n = Math.max(0, n - cutBy.n);
        log(`${p.name}：${guard.d.name}で受けるダメージを${cutBy.n}減らした`);
      }, abilityText(guard, /ダメージを受ける時/));
    }
    // 神武装 アイギス：攻撃以外のダメージを１減らす
    if (!fromAttack && p.field.item && p.field.item.d.reduceNonAttack && n > 0) n = Math.max(0, n - 1);
    if (n <= 0) { log(`${p.name} はダメージを受けなかった`); return false; }
    if(n>=p.life&&!G.lethal&&p.lifeGuard!==G.turnNo&&p.hand.some(t=>t.d.lastChance)){
      G.lethal=p;
      try{
        const t=await pick(p,'ライフ0になる時の対抗',p.hand.filter(t=>t.d.lastChance&&canUse(p,t)),true);
        if(t)await useCard(p,t);
      }finally{delete G.lethal;}
    }
    if(n>=p.life&&p.lifeGuard!==G.turnNo)for(const t of monsters(p))if(t.d.bond&&t.soul.length){
      let saved=false;
      await ability(p,t,async()=>{if(await hConfirm(p,'ソウル1枚でライフ1を残す？')){await hEject(p,t);saved=true;}},abilityText(t,/ライフ0/));
      if(saved){p.lifeGuard=G.turnNo;break;}
    }
    let rescued=false;
    if(n>=p.life&&p.lifeGuard!==G.turnNo&&G.turn!==p.i&&p.gauge.length>=3&&p.hand.some(x=>x.d.rescueCall)){
      const t=await pick(p,'ライフが0になる前にゲージ3でコール？',p.hand.filter(x=>x.d.rescueCall),true);
      if(t){
        const area=await askCallArea(p,t);
        if(area){
          p.rescuing=true;p.life=1;p.invincible=G.turnNo;
          try{await call(p,t,area,false,p.hand,{noRespond:true});}finally{delete p.rescuing;}
          rescued=true;
        }
      }
    }
    if(!rescued)p.life = Math.max(0, p.life - n); log(`${p.name} に ${n} ダメージ（ライフ ${p.life}）`); fx('damage', String(n), {to: p.i});
    if(!p.life && p.escapeHit===G.turnNo){
      delete p.escapeHit;
      p.life=1;
      for(const x of [...p.hand])await discardHand(p,x);
      await damage(foe(p),2);
    }
    // ドラゴン・ハート：そのターン中、次に必殺技でライフが０になるならライフは１になる
    if (p.life === 0 && p.lifeGuard === G.turnNo) {
      p.lifeGuard = null; p.life = 1; log(`${p.name}：ライフは１になった！`);
    }
    // ライフが０になるなら発動する復活能力。アイテムの「奇跡の復活」→【設置】の「その身を砕き、我を支えよ」の順
    if (p.life === 0) {
      const it = p.field.item;
      if (it && it.d.revive) {
        // カードに書かれた能力なので、ほかの自動能力と同じく「能力発動」を出してから解決する
        await ability(p, it, () => {
          toDrop(it); log(`${it.d.name} の奇跡の復活`);
          const top = p.deck.shift();
          if (top) { p.drop.push(top); log(`${top.d.name} を公開して捨てた`); if (top.d.type === 'spell' && (top.d.world === p.flag || top.d.world === 'ジェネリック')) { p.life = 3; log(`${p.name} のライフは3になった！`); } }
        }, abilityText(it, /復活/));
      }
      // 公式Q46：設置が2枚あれば、1枚目でライフが2になっても2枚目も発動する
      for(const s of [...p.sets])if(s.d.saveRide&&hRiding(p))await ability(p,s,async()=>{
        if(await destroy(p.field.item)){p.life=1;await destroy(s);}
      },abilityText(s,/復活/));
      for (const s of [...p.sets].filter(x => x.d.reviveSet)) {
        if (!p.sets.includes(s)) continue;
        await ability(p, s, async () => {
          remove(p.sets, s); p.drop.push(s); log(`${s.d.name} をドロップに置いた`);
          // 聖櫃のように、ソウルを見て復活するカードは関数で書く
          if (typeof s.d.reviveSet === 'function') { await s.d.reviveSet(p, s); return; }
          const top = p.deck.shift();
          // 公式Q415：フラッグのワールドかジェネリックの魔法だけが「魔法」として扱われる
          if (top) { p.drop.push(top); log(`${top.d.name} を公開して捨てた`); if (top.d.type === 'spell' && (top.d.world === p.flag || top.d.world === 'ジェネリック')) { p.life = 2; log(`${p.name} のライフは2になった！`); } }
        }, abilityText(s, /ライフが０になるなら/));
      }
    }
    if (!deferCheck) check();
    if (battle && p === battle.def) {
      battle.defDamaged = true; battle.hitDamage = (battle.hitDamage || 0) + n;
      // 公式Q293：同時に起きたダメージは合計せず、1つずつ覚えておく（豪胆逆怒で選ぶ）
      (battle.damageValues || (battle.damageValues = [])).push(n);
    }
    // 超竜剣 ドラゴエターナルなどの「武器でダメージを与えたターン」を覚える
    if (!pierce && battle && battle.atk.some(x => x.d.attr.includes('武器'))) G.p[battle.atk[0].owner].weaponHitTurn = G.turnNo;
    if(!G.over&&p.life>0)await later(p,()=>hReact(p,'onTaken',/ダメージを受けた時/,n,!!fromAttack));
    const source=G.casting.at(-1);
    if(!G.over&&!fromAttack&&source?.p===foe(p)){
      await hReact(foe(p),'onEffectHit',/ダメージを与えた時/);
      if(source.text?.some(t=>t.includes('爆雷')))await hReact(foe(p),'onBurstHit',/爆雷/);
    }
    // 「君のカードが相手にダメージを与えた時」の【対抗】タイミング（オゥバースタンド！）
    if (!G.over && !battle && G.turn === foe(p).i) {
      const prev = timing;
      timing = {kind: 'damage', phase: 'after', p, n, fromAttack: !!fromAttack, dealtBy: foe(p),master:source?.c&&hMaster(source.c)};
      try {
        // 公式Q480：1回のダメージで複数枚使える
        for (let f; !G.over && (f = await askCounter(foe(p), '対抗を使うかを決めよう！（ダメージを与えた時）'));) await f();
      } finally { timing = prev; }
    }
    // ダメージという効果の解決後の【対抗】タイミング（「ダメージを受けた時」）。
    // 公式Q466：自分のターンにコストで受けたダメージでも使える。
    // 公式Q294：1回のダメージで何枚でも使える。バトル中のダメージは「バトルの後」にまとめて聞く
    if (!G.over && !battle) {
      const prev = timing;
      timing = {kind: 'damage', phase: 'after', p, n, fromAttack: !!fromAttack,dealtBy:source?.p};
      try {
        for (let f; !G.over && (f = await askCounter(p, '対抗を使うかを決めよう！（ダメージを受けた時）'));) await f();
      } finally { timing = prev; }
    }
    return true;
  }
  function heal(p, n, gift) {
    // ペイン・フィールド：相手はバディギフト以外でライフを回復できない
    if (!gift && foe(p).sets.some(s => s.d.blockHeal)) { log(`${p.name} はライフを回復できない（ペイン・フィールド）`); return; }
    p.life += n; p.healedThisTurn = G.turnNo;
    log(`${p.name} のライフ +${n}（ライフ ${p.life}）`); fx('heal', `+${n}`, {to: p.i});
  }
  // ★ルール処理★（詳細ルール ver.2.01）：ライフが0以下かデッキが0枚のファイターは負け。ダメージ・ドロー・質問の前に見る
  function check() {
    if (G.over) return true;
    if (G.phase === 'deck') return false;
    // デッキを見ている途中（効果の解決中）に一時的に0枚になっても、まだ負けにしない。
    // 解決が終わってから0枚なら負け（公式ルールのチェックタイミング）。
    const losers = G.p.filter(p => p.lost || p.life <= 0 || (!p.deck.length && !(G.effectDepth > 0)));
    if (losers.length >= 2) {
      // 同時に負けたら引き分け（公式Q246対応）
      G.over = {i: -1, name: '引き分け', draw: true};
      log('引き分け！'); fx('win', '引き分け', {to: -1});
      pending[0] = pending[1] = null;
      onChange();
      return true;
    }
    if (losers.length === 1) {
      const p = losers[0];
      G.over = foe(p); log(`${foe(p).name} の勝ち！`); fx('win', '勝利', {to: foe(p).i});
      pending[0] = pending[1] = null;  // 出ていた質問は取り下げる
      onChange();
      return true;
    }
    return false;
  }
  const toDrop = c => toZone(c, G.p[c.owner].drop);
  // ctx.by: このカードを攻撃で破壊したカードたち（ミッションカードの判定に使う）
  // 破壊されたら true を返す。逆鱗・ドラゴン・バリアー・ソウルガードなどで場に残っても、破壊はされたので true（『貫通』の判定に使う）
  async function destroy(c, ctx = {}) {
    if (!c || !areaOf(c)) return false;
    if(G.p[c.owner].safeSides===G.turnNo&&['left','right'].includes(areaOf(c)))return false;
    if(c.tm.indestructible)return false;
    if(ctx.by && c.d.rightWider && areaOf(c)!=='right' && hAttr(G.p[c.owner].field.right,'ワイダーサカー'))return false;
    if (c.d.undestroyable || throneGuard(c) || (['left','right'].includes(areaOf(c)) && hAttr(c,'星') && fieldCards(G.p[c.owner]).some(x=>x.d.guardStars && !abilityOff(x)))) { log(`${c.d.name} は破壊されない`); return false; }
    // 不滅剣 デュランダル：相手のカードの効果では破壊されない（攻撃による破壊は受ける）
    if ((c.d.effectImmune || c.tm.effectImmune) && !ctx.by && G.casting.at(-1)?.p !== G.p[c.owner]) { log(`${c.d.name} は効果では破壊されない`); return false; }
    // 堕威万竜王 エバーロック：お互いの場にモンスターがいれば効果で破壊されない
    if (c.d.effectImmuneBoth && !ctx.by && monsters(G.p[c.owner]).length && monsters(G.p[1 - c.owner]).length) {
      log(`${c.d.name} は効果では破壊されない`); return false;
    }
    // アーマナイト・イーグル “A”：ソウルにある間、君の《武器》は破壊されない
    if (c.d.type === 'item' && c.soul.some(s => s.d.soulProtectWeapon)) { log(`${c.d.name} は破壊されない（アーマナイト・イーグル “A”）`); return false; }
    if (c.d.effectImmuneMagic && G.effectType === 'spell' && !ctx.by) { log(`${c.d.name} は魔法の効果では破壊されない`); return false; }
    const p = G.p[c.owner], area = areaOf(c);
    c.lastArea = area;
    // いま解決している効果がモンスターのものか（『反撃』も含む。公式Q519）
    const byMonster = G.casting.at(-1)?.c.d.type === 'monster';
    // 「モンスターの効果で破壊された時」の判定。攻撃でも、ターン終了時のルール破壊でもないとき
    const effectKill = !ctx.by && (ctx.effect != null ? ctx.effect : (G.effectDepth || 0) > 0);
    if(effectKill&&G.casting.at(-1)?.p!==p&&(c.d.foeProof||hProtectedDead(p,c)||c.d.buddyProof&&isBuddyMonster(p,c)||
      c.d.teamShield&&p.i!==G.turn&&c.soul.some(hPart)||hItems(p).includes(c)&&hTeamProtection(p)))return false;
    if(hUnit(c)&&sizeOf(c)===3){
      const s=monsters(p).find(t=>t!==c&&t.d.saveBig);
      if(s&&await hConfirm(p,'代わりに'+s.d.name+'をドロップ？')){await ability(p,s,()=>toDrop(s),s.d.text);return false;}
    }
    // ドラゴニック・フォースフィールド：そのターン中、レフトとライトのモンスターは破壊されない
    if (p.shieldSides === G.turnNo && (area === 'left' || area === 'right')) { log(`${c.d.name} は破壊されない`); return false; }
    // ナノマシン忍者 月影：手札のモンスター以外のカードを捨てて場に残せる
    // 隻眼の魔王 キース：手札の《Dエネミー》を捨てて場に残せる
    const stayCards = c.d.stayDiscardAttr
      ? p.hand.filter(x => x.d.attr.includes(c.d.stayDiscardAttr))
      : c.d.stayDiscard ? p.hand.filter(x => x.d.type !== 'monster') : [];
    if (stayCards.length) {
      if (await ask(p, `${c.d.name}：手札の${c.d.stayDiscardAttr ? `《${c.d.stayDiscardAttr}》` : 'モンスター以外のカード'}１枚を捨てて場に残す？`,
        [{label: '残す', value: true}, {label: '残さない', value: false}], false, c)) {
        const x = await pick(p, '捨てるカードを選ぶ', stayCards);
        if (x) { await discardHand(p, x); log(`${c.d.name} は場に残った`); return false; }
      }
    }
    // 「破壊された時」に誘発する設置カード（ナザロの温泉宿・モンスター討伐！）。ソウルガードなどで場に残っても破壊されたので誘発する
    const lostSize=sizeOf(c);
    const rewardId=c.tm.reward;
    const killed = async () => {
      if(ctx.by&&c.d.onBattleDestroyed)await autoFire(p,c,'onBattleDestroyed',abilityText(c,/破壊された時/));
      if(hSkull(c)){p.skulls=p.skullTurn===G.turnNo?p.skulls+1:1;p.skullTurn=G.turnNo;}
      if(hKnight(c)&&!G.over){
        const prev=G.knightBroken;G.knightBroken=p;
        try{const f=await askCounter(p,'騎士が破壊された時の対抗');if(f)await f();}finally{G.knightBroken=prev;}
      }
      if(hUnit(c)&&!c.transformed){
        p.brokenCount=p.brokenTurn===G.turnNo?p.brokenCount+1:1;p.brokenTurn=G.turnNo;
        const q=foe(p);
        if(!G.over)await hReact(q,'onEnemyLoss',/破壊された時/,c,lostSize);
        if((ctx.by||G.casting.at(-1)?.p===q)&&!G.over)await hReact(q,'onFoeBroken',/破壊した時/,c);
        if(rewardId){const x=q.drop.find(t=>t.uid===rewardId);if(x&&!G.over)await ability(q,x,()=>{draw(q,1);heal(q,1);},abilityText(x,/破壊された時/));}
        if(!G.over&&(fieldCards(p).some(hEither('魔術師'))||p.sets.some(t=>t.d.soulUse==='秘剣')||p.hand.some(t=>t.id==='H-PP01/0050'))){
          const prev=G.brokenOwner;G.brokenOwner=p;
          try{const f=await askCounter(p,'味方が破壊された時の対抗');if(f)await f();}finally{G.brokenOwner=prev;}
        }
        if(hDark(c)&&c.d.size<=1&&!G.over){
          const prev=G.darkBroken;G.darkBroken=p;
          try{const f=await askCounter(p,'ダークヒーローが破壊された時の対抗');if(f)await f();}finally{G.darkBroken=prev;}
        }
      }
      if (c.d.type === 'monster') for (const s of [...p.sets]) if (s.d.onOwnDestroyed) await autoFire(p,s,'onOwnDestroyed',abilityText(s,/破壊された時/),c);
      if (!ctx.by || c.d.type !== 'monster') return;
      const a = foe(p);
      if (ctx.by.some(x=>hAttr(x,'ヒーロー'))) a.heroKills=(a.heroKills||0)+1;
      if (ctx.by.some(isAdv)) for (const s of [...a.sets]) if (s.d.onFoeKilled) await later(a, () => setAbility(a, s, 'onFoeKilled', /破壊された時/));
      if (isAdv(c)) for (const s of [...p.sets]) if (s.d.onOwnKilled) await later(p, () => setAbility(p, s, 'onOwnKilled', /破壊された時/));
    };
    // 破壊されたモンスター自身・自分の場のカードが誘発する能力。ソウルガードなどで場に残っても「破壊された」ので誘発する
    const destroyedAbilities = async () => {
      if (c.d.type !== 'monster') return;
      if (c.d.onDestroyed && !ctx.by && byMonster && G.phase === 'attack') await autoFire(p, c, 'onDestroyed', abilityText(c, /破壊された時/));
      // 攻撃で破壊されても誘発する「破壊された時」（走り屋 エリゴス）
      if (c.d.onDestroyedAny) await autoFire(p, c, 'onDestroyedAny', abilityText(c, /破壊された時/));
      // 「モンスターの効果で破壊された時」（攻撃以外）: アタックフェイズ以外でも誘発する
      if (effectKill && c.d.onDestroyedByEffect) await autoFire(p, c, 'onDestroyedByEffect', abilityText(c, /破壊された時/));
      if (effectKill && RK(c)) for (const s of [...p.sets]) if (s.d.onTKDestroyed) await setAbility(p, s, 'onTKDestroyed', /破壊された時/, c);
      const it = p.field.item;
      if (it && it.d.onMonsterDestroyed && p.used[it.uid] !== G.turnNo) {
        p.used[it.uid] = G.turnNo;
        await autoFire(p, it, 'onMonsterDestroyed', abilityText(it, /破壊された時/));
      }
    };
    if(c===p.field.item && hFist(p)){
      const s=p.sets.find(t=>t.d.saveFist && !abilityOff(t));
      if(s && await hConfirm(p,s.d.name+'をドロップして拳を手札に戻す？')){
        await ability(p,s,async()=>{toDrop(s);toZone(c,p.hand);},s.d.text);
        return true;
      }
    }
    if(c.d.world==='ダンジョンワールド' && sizeOf(c)===3 && areaOf(c)){
      const protector=monsters(p).find(x=>x!==c && x.d.saveDungeon && !abilityOff(x));
      if(protector && await hConfirm(p,protector.d.name+'をドロップして場に残す？')){
        await ability(p,protector,async()=>toDrop(protector),protector.d.text);
        await killed(); return true;
      }
    }
    // 「場に残せる」は残さないことも選べる。「場に残し」（逆鱗）は選べない
    const keep = name => ask(p, `${name}：場に残す？`, [{label: '残す', value: true}, {label: '残さない', value: false}], false, c);
    const stay = c.tm.stay;
    delete c.tm.stay;
    if (stay && (!stay.may || await keep(stay.may))) {
      log(`${c.d.name} は場に残った`);
      if (stay.kw) (c.tm.kw ||= []).push(stay.kw);
      if (stay.heal) heal(p, stay.heal);
      await killed(); return true;
    }
    // デスタリカ：場から離れる時、ソウル３枚をデッキの下に置いて場に残る
    if (c.d.leaveWithSoul && c.soul.length >= c.d.leaveWithSoul) {
      if (await ask(p, `${c.d.name}：ソウル${c.d.leaveWithSoul}枚をデッキの下に置いて場に残す？`,
        [{label: '残す', value: true}, {label: '残さない', value: false}], false, c)) {
        for (let k = 0; k < c.d.leaveWithSoul && c.soul.length; k++) p.deck.push(c.soul.pop());
        log(`${c.d.name} は場に残った`); await killed(); return true;
      }
    }
    if (c.d.type === 'monster' && sizeOf(c) >= 2 && p.barrier === G.turnNo && (p.barrier = null, await keep('ドラゴン・バリアー'))) { log(`ドラゴン・バリアーで ${c.d.name} は場に残った`); await killed(); return true; }
    // アーマナイト・ゴブリン：破壊される場合、ソウル全てを手札に加える
    if (c.d.soulToHand && c.soul.length) {
      p.hand.push(...c.soul.splice(0)); log(`${c.d.name} のソウルを手札に加えた`);
    }
    // 【設置】カードが破壊される場合（グレイプニル）。ソウルを動かす前に解決する
    // 霧の壁 ネーヴェルヴァンズ：他の《アースガルド》がいれば、センターのこのカードは攻撃で破壊されない
    if (c.d.centerAttackImmune && area === 'center' && ctx.by
      && monsters(p).some(x => x !== c && x.d.attr.includes('アースガルド'))) { log(`${c.d.name} は攻撃では破壊されない`); return false; }
    if (c.d.type === 'spell' && c.d.set && c.d.onDestroyedSet) await autoFire(p, c, 'onDestroyedSet', abilityText(c, /破壊される場合/));
    const preventLink=c.tm.noLink||c.d.suppressLink?.(p);
    c.holdLink = true;
    const gone = await leave(c, () => toDrop(c));
    delete c.holdLink;
    if (!gone) { await destroyedAbilities(); await killed(); return true; }  // ソウルガードで場に残った（破壊されたことにはなる）
    log(`${c.d.name} を破壊`);
    if (c.d.type === 'monster') { p.destroyedThisTurn = G.turnNo; if (G.turn !== p.i) G.destroyAsk = true; }
    await destroyedAbilities();
    // 破壊された時にコールできるカード（デュエルズィーガーの進化）。コールしたらライフリンクは無効
    let linked = !!c.d.lifelink&&!preventLink;
    const evo = p.hand.filter(x => (x.d.evolveFrom === c.id || c.d.alsoId&&x.d.evolveFrom===c.d.alsoId) && canPay(p, x.d.cost, x));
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
  // 天竺 総一朗・ザガン・アスタロト：君の場にいる枚数だけ、《マジックワールド》の魔法の使用コストをゲージ１少なくする
  // 効果は重なる（公式Q474）
  const costOf = (p, c) => {
    if(c.d.discount72)return {...c.d.cost,gauge:Math.max(0,c.d.cost.gauge-hCount(p,'72柱'))};
    if(c.d.world==='カタナワールド'&&hUnit(c)&&c.d.size>=2&&p.hand.includes(c)){
      const n=fieldCards(p).filter(t=>t.d.katanaDiscount).length;
      if(n)return {...c.d.cost,gauge:Math.max(0,(c.d.cost.gauge||0)-n)};
    }
    if(c.d.genericEquip&&!monsters(p).some(t=>t.d.world==='ジェネリック'))return {...c.d.cost,gauge:2};
    if(hUnit(c)&&hNeo(c)&&monsters(p).some(t=>t.d.neoDiscount))return {...c.d.cost,gauge:Math.max(0,(c.d.cost.gauge||0)-1)};
    if(hSpell(c)&&c.d.world==='ダンジョンワールド'&&G.phase==='attack'){
      const n=fieldCards(p).filter(t=>t.d.discountDungeon).length;
      if(n)return {...c.d.cost,gauge:Math.max(0,(c.d.cost.gauge||0)-2*n)};
    }
    if(c.d.extraUnlessForm&&!hForm(p))return {...c.d.cost,gauge:(c.d.cost.gauge||0)+1};
    if(c.d.freeWithWar && hCount(p,'戦神機'))return {};
    const down = c.d.type === 'spell' && c.d.world === 'マジックワールド' ? monsters(p).filter(x => x.d.costDown).length : 0;
    let cost = down ? {...c.d.cost, gauge: Math.max(0, (c.d.cost.gauge || 0) - down)} : c.d.cost;
    if (c.d.type === 'spell' && c.d.world === 'ヒーローワールド') {
      const reduction = monsters(p).filter(x => x.d.heroCostDown && !abilityOff(x)).length;
      if (reduction) cost = {...cost, gauge: Math.max(0, (cost.gauge || 0) - reduction)};
    }
    // ルーンスタッフ：大魔法のライフの使用コストを払わない
    if (cost.life && c.d.name.includes('大魔法') && p.field.item && p.field.item.d.ignoreBigMagicLife) cost = {...cost, life: 0};
    // 迅雷騎士団 パラッシュソード：迅雷騎士団がいればコールコストを払わない
    if (c.d.freeWithThunder && fieldCards(p).some(x => x.d.name.includes('迅雷騎士団'))) cost = {...cost, gauge: 0};
    // ガントレットソード：ライフ５以下ならコールコストを払わない
    if (c.d.freeIfLife && p.life <= c.d.freeIfLife) cost = {...cost, gauge: 0};
    // マジックアーティスト アンディ：魔術師のコールコストを１少なくする（重なる／公式Q479）
    if (c.d.type === 'monster' && c.d.attr.includes('魔術師')) {
      const down = fieldCards(p).filter(x => x.d.mageCostDown).length;
      if (down) cost = {...cost, gauge: Math.max(0, (cost.gauge || 0) - down)};
    }
    return cost;
  };
  // コールコストでソウルに入れるカードの条件。デッキの上・ドロップ・手札・場から選ぶ。
  // 「〜枚まで」「〜入れてよい」は optional で、足りなくてもコールできる。
  function soulCanPay(p, s, self) {
    if (s.from === 'deckTop') return p.deck.length >= (s.max || 1);
    const zone = s.from === 'drop' ? p.drop : s.from === 'hand' ? p.hand : [...monsters(p), ...p.sets];
    if (s.names) return s.names.every(n => zone.some(c => c !== self && c.d.name === n));
    const n = zone.filter(c => c !== self && (!s.filter || s.filter(c))).length;
    return n >= (s.min ?? (s.optional ? 0 : s.max || 1));
  }
  // ライフを払うコストは、払った後にライフが残るときだけ払える
  // dropHero: ドロップの《英雄》が指定枚数以上（王剣エクスカリバーの装備条件）
  // discardName: 手札から指定の名前を含むカードを1枚捨てる（王剣エクスカリバーの「聖杯」）
  // sacrifice: 君の場のモンスターを指定枚数ドロップに置く（オースィラ・ガルド）
  const canPay = (p, cost, self) => (p.gauge.length + (p.gatcha === G.turnNo ? foe(p).gauge.length : 0)) >= (cost.gauge || 0) && p.hand.filter(x => x !== self).length >= (cost.discard || 0) && p.life > (cost.life || 0) && p.life > (cost.damage || 0)
    && (cost.dropHero == null || p.drop.filter(isHero).length >= cost.dropHero)
    && (cost.discardName == null || p.hand.some(x => x !== self && x.d.name === cost.discardName))
    && (!cost.topChoice || p.deck.length>=cost.topChoice)
    && (!cost.gaugeAllies||hCount(p,cost.gaugeAllies)>=cost.count)
    && (!cost.returnForm || (hForm(p)&&cost.returnForm(p.field.item)))
    && (!cost.dropRide || hRiding(p))
    && (!cost.destroyAttr || monsters(p).some(hMon(cost.destroyAttr)))
    && (!cost.discardAttr || p.hand.some(x=>x!==self && hAttr(x,cost.discardAttr)))
    && (!cost.dropFist || hFist(p)) && (!cost.dropTrait || monsters(p).some(x=>x.d[cost.dropTrait]))
    && (!cost.mill || p.deck.length>=cost.mill)
    && (cost.sacrifice == null || monsters(p).length >= cost.sacrifice)
    && (!cost.soul || soulCanPay(p, cost.soul, self));
  // gauge: chooseGauge で選んだカード。選んでいないとき（能力のコストなど）は、ここで選ぶ
  async function pay(p, cost, gauge) {
    gauge ||= await chooseGauge(p, cost, null, false) || [];
    if(cost.gaugeAllies)for(let i=0;i<cost.count;i++){
      const t=await pick(p,'ゲージに置くカード',fieldCards(p).filter(x=>hAttr(x,cost.gaugeAllies)));if(t){toZone(t,p.gauge);hGaugeAdded(p);}
    }
    if(cost.returnForm || (cost.optionalForm&&hForm(p)&&cost.optionalForm(p.field.item)&&await hConfirm(p,'変身中のカードを手札に戻す？')))toZone(p.field.item,p.hand);
    if(cost.dropRide&&hRiding(p))toDrop(p.field.item);
    if(cost.destroyAttr){const x=await pick(p,'破壊するモンスター',monsters(p).filter(hMon(cost.destroyAttr)));if(x)await destroy(x);}
    if(cost.discardAttr)await hDiscardOne(p,x=>hAttr(x,cost.discardAttr));
    if(cost.mill)p.drop.push(...p.deck.splice(0,cost.mill));
    if(cost.dropFist && hFist(p))toDrop(p.field.item);
    if(cost.dropTrait){
      const t=await pick(p,'ドロップするモンスターを選ぶ',monsters(p).filter(x=>x.d[cost.dropTrait]));
      if(t)toDrop(t);
    }
    for (let k = 0; k < (cost.discard || 0); k++) { const x = await pick(p, '捨てる手札を選ぶ', p.hand); await discardHand(p, x); }
    if (cost.discardName) {
      const x = await pick(p, `捨てる「${cost.discardName}」を選ぶ`, p.hand.filter(z => z.d.name === cost.discardName));
      if (x) await discardHand(p, x);
    }
    for (let k = 0; k < (cost.sacrifice || 0); k++) {
      const x = await pick(p, 'ドロップに置くモンスターを選ぶ', monsters(p));
      if (x) await leave(x, () => { toDrop(x); log(`${p.name}：${x.d.name} をドロップに置いた（コスト）`); });
    }
    for (const x of gauge) {
      if (p.gauge.includes(x)) { remove(p.gauge, x); p.drop.push(x); }
      else if (foe(p).gauge.includes(x)) { remove(foe(p).gauge, x); G.p[x.owner].drop.push(x); }
    }
    if (cost.life) payLife(p, cost.life);
    if (cost.damage) await damage(p, cost.damage);
  }
  // コールコストで、デッキの上・ドロップ・手札・場からソウルに入れる。
  // コールするカードはまだ場に出ていないので、場から選ぶときは出る前の場を見る。
  async function soulCost(p, m, s) {
    const put = x => { if(areaOf(x)){toZone(x,m.soul);return;} m.soul.push(x); log(`${m.d.name} のソウルに ${x.d.name} を入れた`); };
    if (s.from === 'deckTop') {
      for (const x of p.deck.splice(0, s.max || 1)) put(x);
      return;
    }
    const zoneOf = () => s.from === 'drop' ? p.drop : s.from === 'hand' ? p.hand : [...monsters(p), ...p.sets];
    if (s.names) {
      for (const name of s.names) {
        const x = zoneOf().find(c => c.d.name === name);
        if (x) { if(!areaOf(x))remove(zoneOf(), x); put(x); }
      }
      return;
    }
    for (let k = 0; k < (s.max || 1); k++) {
      const cands = zoneOf().filter(c => c !== m && (!s.filter || s.filter(c)));
      if (!cands.length) break;
      if (s.optional && k >= (s.min||0)) {
        const yes = await ask(p, `${m.d.name}のコールコストで、${cands.map(c => c.d.name).join('・')}をソウルに入れる？`,
          [{label: '入れる', value: true}, {label: '入れない', value: false}], false, m);
        if (!yes) break;
      }
      const x = await pick(p, 'ソウルに入れるカードを選ぶ', cands);
      if (!x) break;
      // 場から選んだときは、モンスターと設置カードのどちらから来たかを確かめて取り除く
      const z = [p.hand, p.drop, p.sets, monsters(p)].find(z => z.includes(x));
      if (z && !areaOf(x)) remove(z, x);
      put(x);
    }
  }
  // 手札からドロップに置く（「捨てられた時」の能力を誘発する）
  async function discardHand(p, x) {
    if (!x || !p.hand.includes(x)) return;
    remove(p.hand, x); p.drop.push(x); log(`${p.name}：${x.d.name} を捨てた`);
    if (x.d.onDiscard) await autoFire(p, x, 'onDiscard', abilityText(x, /捨てられた時/));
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
  const canUse = (p, c) => !(hSpell(c)&&fieldCards(p).some(x=>x.d.blockSpells&&!abilityOff(x)))&&canPay(p, costOf(p, c), c) && !onceUsed(p, c) && (!c.d.can || c.d.can(p, c));

  // ===== ターン =====
  // 各フェイズの開始時と終了時に、相手（非ターンファイター）へ【対抗】を使うか聞く。
  // 使える【対抗】がないときは聞かない（質問の有無で手札が分かることは許容する）。
  // ターンファイターは自分のターン中なら、手札をタップしていつでも【対抗】を使える。
  const PN = {charge: 'チャージ＆ドロー', main: 'メインフェイズ', attack: 'アタックフェイズ', final: 'ファイナルフェイズ'};
  async function startTurn() {
    const p = me();
    // 前のターンへは戻せない（そのターンの中だけで「1手戻す」を使う）
    undoStack = [];
    for(const q of G.p){q.heroKills=0;q.spiritBonus=0;}
    G.phase = 'charge'; G.attacks = 0; G.sel = [];
    // 3DS版と同じく、ターン開始時にスタートフェイズの帯を出す
    fx('phase', 'スタートフェイズ');
    for (const c of fieldCards(p)) if(!(p.freezeWeapon&&c===p.field.item))c.rest = false;
    p.freezeWeapon=false;
    for(const c of [...p.drop]) if(c.d.dropStart && p.drop.includes(c)&&!G.over)await autoFire(p,c,'dropStart',abilityText(c,/ターン開始時/));
    for(const c of fieldCards(p)) if(c.d.onTurnStart&&!c.d.set&&!G.over)await autoFire(p,c,'onTurnStart',abilityText(c,/ターン開始時/));
    // 君のターン開始時に誘発する設置カード（魔王のダンジョン）
    for (const s of [...p.sets]) if (s.d.onTurnStart) await setAbility(p, s, 'onTurnStart', /ターン開始時/);
    // 2018/6/2 の改定より前のルール：先攻1ターン目のスタートフェイズはドローしない
    if (G.turnNo !== 1) { G.naturalDraw = true; draw(p, 1); G.naturalDraw = false; }
    if(G.drawTriggers?.length)await flushEffectDraws();
    log(`── ${G.turnNo}ターン目 ${p.name} ──`);
    fx('phase', `${p.name}のターン`);
    if (G.turnNo !== 1) fx('phase', 'ドロー');
    if (!check()) await counterTiming(`${PN.charge}開始時`);
  }
  async function nextPhase() {
    await counterTiming(`${PN[G.phase]}終了時`);
    if (G.over) return;
    if (G.phase === 'final') {
      // 迅雷フォーメーション！：もう一度アタックフェイズを行う
      if (G.extraAttack === me().i) {
        G.extraAttack = null;me().blockExtra=!!me().sealedExtra;me().sealedExtra=false;
        G.phase = 'attack'; G.attacks = 0; G.sel = [];
        fx('phase', PN.attack);
        await moveTiming();
        if (!G.over) await counterTiming(`${PN.attack}開始時`);
        return;
      }
      return endTurn();
    }
    if(G.phase==='attack')await hReact(me(),'onAttackEnd',/アタックフェイズ終了時/);
    if(G.phase==='attack')me().blockExtra=false;
    G.phase = {charge: 'main', main: 'attack', attack: 'final'}[G.phase];
    G.sel = [];
    fx('phase', PN[G.phase]);
    // 君のメインフェイズ開始時に誘発するカード（闇忍術 毒瘴陣、竜騎士 モトナリ）
    if (G.phase === 'main') {
      const p=me();
      G.mainOpening=p.i;
      try{
        const t=await pick(p,'メインフェイズ開始時の魔法',p.hand.filter(x=>x.d.mainOpening&&canUse(p,x)),true);
        if(t)await useCard(p,t);
      }finally{delete G.mainOpening;}
      await hReact(foe(me()),'onFoeMain',/メインフェイズ開始時/);
      for(const c of [...me().drop])if(c.d.dropMain && me().drop.includes(c) && !G.over)await autoFire(me(),c,'dropMain',abilityText(c,/メインフェイズ開始時/));
      for (const s of [...me().sets]) if (s.d.onMainStart) await setAbility(me(), s, 'onMainStart', /メインフェイズ開始時/);
      for (const c of [...fieldCards(me())]) if (c.d.onMainStart && !c.d.set) await autoFire(me(), c, 'onMainStart', abilityText(c, /メインフェイズ開始時/));
    }
    if(G.jumpPhase){G.phase=G.jumpPhase;delete G.jumpPhase;fx('phase',PN[G.phase]);}
    // 君のファイナルフェイズ開始時に誘発する設置カード（迅雷フォーメーション！）
    if (G.phase === 'final') for (const s of [...me().sets]) if (s.d.onFinalStart) await setAbility(me(), s, 'onFinalStart', /ファイナルフェイズの開始時/);
    // 『移動』はアタックフェイズの開始時、プレイタイミング（【対抗】）より前（詳細ルール ver.2.01 ③1.1.）
    if(G.phase==='attack')await hReact(foe(me()),'onFoeAttackStart',/アタックフェイズ開始時/);
    if (G.phase === 'attack') await moveTiming();
    // アタックフェイズ開始時に誘発する能力（アクターナイツ・フォーチュン）
    if (G.phase === 'attack' && !G.over) for (const c of [...fieldCards(me())]) if (c.d.onAttackPhaseStart)
      await autoFire(me(), c, 'onAttackPhaseStart', abilityText(c, /アタックフェイズ開始時/));
    if (!G.over) await counterTiming(`${PN[G.phase]}開始時`);
  }
  async function endTurn() {
    fx('turnend', 'ターンエンド');
    let broke = false;
    // 「相手のターン終了時、このカードを破壊する」（悪魔医師 ブエル）
    for (const p of G.p) if (G.turn !== p.i) for (const c of [...fieldCards(p)]) {
      if (c.dieAtFoeTurnEnd && areaOf(c) && !G.over) broke = (await destroy(c)) || broke;
    }
    // デスカース：このカードに攻撃したモンスターはターン終了時に破壊される
    for (const p of G.p) for (const c of [...fieldCards(p)]) {
      if (c.tm.toGauge && areaOf(c)) await leave(c,()=>toZone(c,p.gauge));
      if (c.doomedAtTurnEnd === G.turnNo && areaOf(c) && !G.over) await destroy(c);
    }
    // 君のターン終了時に誘発する能力（常勝無敗 絶獅子・天下五剣 鬼丸）
    for(const q of G.p)if(q.emptyGauge===G.turnNo){q.drop.push(...q.gauge.splice(0));delete q.emptyGauge;}
    const tp = me();
    for (const c of [...fieldCards(tp)]) if (c.d.onOwnTurnEnd && areaOf(c) && !G.over)
      await autoFire(tp, c, 'onOwnTurnEnd', abilityText(c, /ターン終了時/));
    // 「ターン終了時、このカードを破壊する」（髑髏武者・餓狼王）
    for (const p of G.p) for (const c of [...fieldCards(p)]) {
      if ((c.dieAtTurnEnd || c.d.dieAtTurnEnd) && areaOf(c) && !G.over) broke = (await destroy(c)) || broke;
    }
    // ターン終了時に破壊された後も、そのプレイタイミングは続く（詳細ルール ver.2.01 ③5.1.）。
    // 「君のモンスターが破壊された時に使える」【対抗】（鬼道 月白斬り）を、破壊された側も使える
    if (broke && !G.over) await turnEndCounterTiming();
    if (G.over) return;
    for (const p of G.p) for (const c of fieldCards(p)) {
      // RD メタモルエフェクト：借りた名前はターン終了時に元へ戻す
      if (c.aliasUntil === G.turnNo) { c.d = {...c.d, name: c.originalName}; c.originalName = null; c.aliasUntil = null; }
      hRestored(c);
      c.tm = {};
    }
    // アキレウスの盾などの軽減は、そのターンのうちに使わなければ消える
    for (const p of G.p) { p.damageCut = null; p.damageZero = null; }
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
        const noMove = fieldCards(foe(q)).some(x => x.d.noMoveFoe);
        for (const c of monsters(q)) if (has(c, '移動') && !moved.has(c) && !noMove) for (const a of free) o.push({label: `${c.d.name} を${AN[a]}へ`, value: [c, a], target: {uid: c.uid}});
        if (!o.length) break;
        const m = await ask(q, '『移動』しますか？', [...o, {label: '移動しない', value: null}]);
        if (!m) break;
        const [c, a] = m;
        await ability(q, c, () => {
          q.field[areaOf(c)] = null; q.field[a] = c; moved.add(c);
          log(`${q.name}：${c.d.name} を${AN[a]}へ移動`);
        }, ['『移動』']);
        await hReact(foe(q),'onFoeMove',/移動/,c);
        await hReact(q,'onTeamMove',/移動した時/,c);
        if(c.d.onMoved) await autoFire(q,c,'onMoved',abilityText(c,/移動した時/));
        for (const s of [...q.sets]) if (s.d.onMove) await setAbility(q, s, 'onMove', /移動した時/, c);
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
    for (const c of fieldCards(q)) if ((G.turn === q.i || c.d.bothTurns) && c.d.counterAct && c.d.acts && !abilityOff(c))
      for (const a of c.d.acts(q, c)) opts.push({label: `${c.d.name}：${a.label}`, value: () => useAbility(q, c, a, {noRespond: true}), target: {uid: c.uid}});
    // 相手の攻撃中に、場のカードを自分からドロップして無効化する（結界師 閃影）
    for (const c of fieldCards(q)) if (G.turn !== q.i && c.d.fieldCounter && !abilityOff(c) && c.d.fieldCounter.can(q, c))
      opts.push({label: `${c.d.name}：${c.d.fieldCounter.label}`, value: () => useAbility(q, c, c.d.fieldCounter, {noRespond: true}), target: {uid: c.uid}});
    // 相手のターン中に使える【設置】カードの【対抗】【起動】（竜の封印）
    for (const s of q.sets) if (G.turn !== q.i && s.d.counterAct && s.d.acts && !abilityOff(s))
      for (const a of s.d.acts(q, s)) opts.push({label: `${s.d.name}：${a.label}`, value: () => useAbility(q, s, a, {noRespond: true}), target: {uid: s.uid}});
    // 【設置】したカードのソウルから使う魔法・必殺技（忍び巻物の《忍法》、超・絶命陣の《秘剣》など）
    for (const s of q.sets) if (s.d.soulUse) for (const c of s.soul)
      if (c.d.counter && (c.d.type === 'spell' || c.d.type === 'impact') && c.d.attr.includes(s.d.soulUse) && canUse(q, c)) {
        opts.push({label: `${c.d.name}（${s.d.name}のソウル）`, value: () => useCard(q, c, s.soul), target: {uid: c.uid}});
      }
    for(const t of monsters(q))if(hNeo(t))for(const x of t.soul)if(x.d.neoCounter?.can(q,x))
      opts.push({label:x.d.name+'（ソウル）',value:()=>useAbility(q,x,x.d.neoCounter,{noRespond:true}),target:{uid:t.uid}});
    // 武器のソウルにあるカードの【対抗】能力（アーマナイト・ガーゴイル “A”）
    if (q.field.item) for (const c of q.field.item.soul)
      if (c.d.soulCounter && c.d.soulCounter.can(q, c)) {
        opts.push({label: `${c.d.name}（${q.field.item.d.name}のソウル）`, value: () => useAbility(q, c, c.d.soulCounter, {noRespond: true}), target: {uid: c.uid}});
      }
    return opts;
  };
  // 【対抗】【起動】の能力：対象を宣言し、コストを払ってから相手の【対抗】、そのあと効果
  // （詳細ルール ver.2.01 ⑤1.、対象は使用宣言時）。noRespond は【対抗】の手順の中で使う能力用
  const useAbility = async (q, c, a, {noRespond = false} = {}) => { await ability(q, c, async () => {
    const sel = a.declare ? await a.declare(q, c) : undefined;
    if (a.pay) { const paid = await a.pay(q, c); if (paid === false) return; }
    const token = noRespond ? null : await respond(q, `${c.d.name}の${(a.label || '').replace(/（.*/, '')}`, {damage: dealsDamageText(a.text || c.d.text), destroy: dealsDestroyText(a.text || c.d.text)});
    // 公式Q206：宣言後にサイズ3のモンスターがいなくなったら解決せず、手札に戻す
    if (a.recheckSize3 && !size3(q)) {
      if (q.drop.includes(c)) { remove(q.drop, c); c.known = true; q.hand.push(c); }
      return;
    }
    if (!G.over) await (a.run || a.value)(q, c, sel);
    if (token && foe(q).damageShield === token) foe(q).damageShield = null;
  }, a.text || abilityText(c, /【起動】/)); await afterDestroy(); };
  // 【対抗】の確認。
  // 人には「対抗／パス」で一度聞き、「対抗」なら使うものを選んでもらう。AIの席は画面がないので一覧を1つにまとめる。
  // 使える【対抗】がないときも人には必ず聞く。聞かないと展開が速くなり、相手に「対抗を持っていない」と悟られるため
  async function askCounter(q, title) {
    if(foe(q).blockExtra&&G.phase==='attack')return null;
    if(G.battle?.def===q&&G.battle.target!=='fighter'&&foe(q).noMonsterReply===G.turnNo)return null;
    if(G.battle?.def===q&&G.battle.atk?.length>=2&&G.battle.target!=='fighter'&&foe(q).blockLinkReply===G.turnNo)return null;
    // 決着の直前なら聞かない（ask は決着後に永久に返らない約束を返すため）。
    // ここでは check() を呼ばず、決着の判定だけを見る（check() は勝敗を確定させるので、質問のたびには呼ばない）
    if (G.over || (G.phase !== 'deck' && G.p.some(x => x.lost || x.life <= 0 || (!x.deck.length && !(G.effectDepth > 0))))) return null;
    const opts = counterOptions(q);
    if (q.i === botSeat) return opts.length ? ask(q, title, [...opts, {label: 'パス', value: null}]) : null;
    if (!await ask(q, title, [{label: '対抗', value: true}, {label: 'パス', value: null}])) return null;
    if (!opts.length) {
      // 使えるものがないときは、それを伝えてその回はパス扱いで終える
      // （昔のように最初の質問へ戻すと、ランダムに答えるテストが止まることがある）
      await ask(q, '今使える【対抗】はない', [{label: 'もどる', value: null}]);
      return null;
    }
    const c = await ask(q, '使う【対抗】を選ぼう！', opts, true);
    return c;
  }
  // プレイタイミング（詳細ルール ver.2.01 ②）。ターンファイターは自分で操作して使うので、ここでは非ターンファイターに聞く（②6.）。
  // 非ターンファイターが使ったら、その解決の前にターンファイターが【対抗】を1回返せる（②7.、respond が聞く）。使ったらもう一度聞く
  async function counterTiming(when) {
    const q = foe(me());
    G.destroyAsk = false;  // ここで聞くので、破壊の後の分は重ねて聞かない
    for (let f; !G.over && (f = await askCounter(q, `対抗を使うかを決めよう！（${me().name}の${when}）`));) await f();
  }

  // 相手のターンに、効果で君のモンスターが破壊された：その効果の解決が全部終わった後のプレイタイミング（公式Q167。1回の破壊に何枚でも使える＝公式Q177）
  // バトル中の分は「バトルの後」の counterTiming が聞く
  async function afterDestroy() {
    if (!G.destroyAsk || G.battle || G.effectDepth || answering || G.over) return;
    await counterTiming('効果でモンスターが破壊された後');
  }

  // ===== コール・装備・使用 =====
  // from: コールする前にカードがあるところ（手札。コンティニュー！ならドロップ）
  // opts.free: 【コールコスト】を払わずにコールする（大魔法サタデーナイトデビルフィーバー）
  // opts.noRespond: 解決中に続けてコールするので、1回ずつ相手に【対抗】を聞かない
  async function call(p, c, area, buddy, from = p.hand, opts = {}) {
    // 効果でドロップゾーンからコールするときも、バディゾーンに同名のカードがスタンドであればバディコールを選べる（公式Q3010）。
    // バディコールにすると、コールするカードはバディゾーンへ置かれ、バディゾーンのカードが場に出る。
    if (!buddy && !p.buddyCalled && (from === p.drop || (from === p.hand && (G.effectDepth || 0) > 0)) && c.d.name === p.buddy.d.name && !p.buddy.rest) {
      buddy = await ask(p, `${c.d.name}をバディコールするか？`, [
        {label: 'する（ライフ+1）', value: true},
        {label: 'しない', value: false}
      ]);
      if (G.over) return;
    }
    if(from===p.drop&&c.d.size<=1&&hAll().some(t=>t.d.noDropSmall))return;
    if(area==='center'&&(p.field.item?.d.noCenterCall||G.p.some(q=>q.sets.some(s=>s.d.banCenter))))return;
    const called = buddy ? p.buddy : c;
    // 公式Q314：決戦闘技 MAJI斬魔がある間は、効果によるコールでもサイズ2以下をセンターに置けない
    if (area === 'center' && sizeOf(called) <= 2 && G.p.some(q => q.sets.some(s => s.d.noCenterSmall))) { log(`${called.d.name} はセンターにコールできない`); return; }
    // 公式Q121・Q404：重ねるコールは、正しい重ね先がいないならコールできない（効果によるコールでも）
    if (called.d.stackOn && !opts.stack && !stackTargets(p,called).includes(p.field[area])) {
      log(`${called.d.name} は重ねる相手がいないとコールできない`); return;
    }
    // 騎竜 ハイペリオン：効果によるコールでも《竜騎士》以外はコールできない（Q444）
    if (p.field.item && p.field.item.d.restrictDK && !called.d.attr.includes('竜騎士')) { log(`${p.field.item.d.name}：竜騎士以外はコールできない`); return; }
    if(p.field.item?.transformed && p.field.item.d.onlyWarMachines && !hAttr(called,'戦神機'))return;
    if (called.d.callCan && !called.d.callCan(p, called)) return;
    const calledCost = opts.free ? {} : costOf(p, called);
    const g = opts.free ? null : await chooseGauge(p, calledCost, called);
    if (!opts.free && !g) return;
    remove(from, c);
    let m = c;
    if (buddy) { m = p.buddy; p.buddy = c; }  // 手札の同名カード（俺のバディ！）をバディゾーンへ置き、バディゾーンのカードをコール
    if (!opts.free) {
      // 公式Q195：ソウルに入れるカードはコストを払う前に選ぶ（払ったゲージをソウルに選べない）
      if (m.d.cost.soul) await soulCost(p, m, m.d.cost.soul);
      await pay(p, calledCost, g);
      if (m.d.onCall) await m.d.onCall(p, m);  // コストの残り（ソウルに入れるなど）
    }
    // 公式Q52：モンスターが場に登場した後で【対抗】を聞く。Q116：重ねるコールの下のカードは、
    // この時点で新しいモンスターのソウルにある（マジカルグッバイの対象にならない）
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
        if (G.over) { p.drop.push(m, ...m.soul.splice(0)); return; }  // 『ライフリンク』で負けたら、コールの続きはしない（場に出すとサイズの合計が3を超えたまま終わる）
      }
    }
    p.field[area] = m; m.transformed = false;
    m.enterHand=from===p.hand;m.enterEffect=!!(opts.noRespond||G.effectDepth);
    if(opts.zeroSize)m.zeroSize=true;
    if(opts.zeroSource)m.zeroSource=opts.zeroSource;
    const prevCallResp = G.callResp;
    const callResp = {call: true, card: m, by: p, negated: false};
    G.callResp = callResp;
    // 公式Q425：カードの能力によるコールは【対抗】で無効化できない
    const cannotNegate = opts.noRespond || (G.effectDepth || 0) > 0;
    if (!cannotNegate) await respond(p, `${m.d.name}の${buddy ? 'バディ' : ''}コール`);
    G.callResp = prevCallResp;
    // 公式Q461：コールを無効化されても、宣言した時点で「1ターンに1枚」は使った扱い
    if (m.d.onceCall) (p.nameUsed || (p.nameUsed = {}))[`call:${m.d.name}`] = G.turnNo;
    // ゴー・トゥ・ヘル!!：コールそのものを無効化する。場に出さず、効果も処理しない
    if (callResp.negated) {
      const a = areaOf(m);
      if (a) p.field[a] = null;
      p.drop.push(m, ...m.soul.splice(0));
      log(`${m.d.name} のコールは無効化された`);
      return;
    }
    // 【対抗】で新しいモンスターが場を離れても、「登場した時」の能力は誘発済みなので解決する（公式Q1476・Q2847）
    if (G.over) return;
    log(`${p.name}：${m.d.name} を${AN[area]}に${buddy ? 'バディ' : ''}コール`);
    fx('call', buddy ? 'バディコール' : 'コール', {card: cardView(m), by: p.name});
    while (monsters(p).reduce((s, x) => s + sizeOf(x), 0) > hSizeLimit(p)) {
      const cands = monsters(p).filter(x => x !== m && x.d.type === 'monster');
      const x = cands.length ? await pick(p, 'サイズ合計が上限を超えた。ドロップに置くモンスターを選ぶ', cands) : m;
      toDrop(x); log(`${x.d.name} をドロップへ（サイズ超過）`);
      await flushLinks();
    }
    if (buddy) { p.buddyCalled = true; log('バディギフト'); heal(p, 1, true); }
    // 【対抗】で新しいモンスターが場を離れても、「登場した時」の能力は誘発済みなので解決する（公式Q1476・Q2847）
    if (!G.over) await autoFire(p, m, 'onEnter', abilityText(m, /登場した時/));
    // 味方の登場で誘発する能力（アクターナイツ・ハイプリースト）
    if(!opts.free&&['field','drop'].includes(m.d.cost.soul?.from))for(const x of [...m.soul])if(!G.over)await hSoulJoined(p,m,x);
    if (!G.over) for (const x of monsters(p)) if (x !== m && x.d.onFellowEnter) await autoFire(p, x, 'onFellowEnter', abilityText(x, /コールした時/), m);
    // 自分の場にモンスターが登場した時に誘発する設置カード（ひとときの夢・竜羅万象・進撃の歌）
    // 【対抗】でモンスターが場を離れても、登場した事実は残るため解決する
    if(!G.over)for(const s of [...p.drop])if(s.d.dropEnter&&p.drop.includes(s))await autoFire(p,s,'dropEnter',abilityText(s,/登場した時/),m);
    if (!G.over) for (const s of [...p.sets]) if (s.d.onOwnEnter) await setAbility(p, s, 'onOwnEnter', /登場した時/, m, area);
    // 「このカードがドロップゾーンからコールされた時」（魔神童 飛雲丸）
    if (from === p.drop && !G.over) await autoFire(p, m, 'onCallFromDrop', abilityText(m, /ドロップゾーンからコールされた時/));
    // 相手の場にモンスターが登場した時に誘発する設置カード
    if(!G.over)await hReact(foe(p),'onFoeEnter',/登場した時/,m);
  }
  // 『変身』『搭乗』：モンスターをアイテムエリアに置き、アイテムとして扱う（公式Q526・Q561）
  const isTransformed = p => !!(p.field.item && (p.field.item.d.transform || p.field.item.d.ride || p.field.item.d.rideOnly));
  async function placeTransformed(p, c, cost, label) {
    if(p.field.item2)toDrop(p.field.item2);
    const old = p.field.item;
    if (old) { toDrop(old); log(`${old.d.name} をドロップへ（${label}のため）`); }
    p.field.item = c; c.transformed = true; c.rest = false;
    // 変身・搭乗したカードは別のカードとして扱う（公式Q561）。ソウル・効果・使用回数を引き継がない
    c.soul.splice(0); c.tm = {}; c.bm = {}; delete p.used[c.uid];
    if (c.d.name === p.buddy.d.name && !p.buddyCalled) { p.buddyCalled = true; heal(p, 1, true); log('バディギフト'); }
    log(`${p.name}：${c.d.name} に${label}`);
    if(c.d.alsoTransform) await autoFire(p,c,'onEnter',abilityText(c,/変身した時/));
    if(label==='搭乗')for(const s of [...p.sets])if(s.d.onRide)await setAbility(p,s,'onRide',/搭乗した時/,c);
  }
  async function transformCard(p, c) {
    const kind = c.d.ride ? '搭乗' : '変身';
    const cost = c.d.ride ? c.d.rideCost : c.d.transformCost;
    const g = await chooseGauge(p, cost, c);
    if (!g) return;
    remove(p.hand, c);
    await pay(p, cost, g);
    await placeTransformed(p, c, cost, kind);
  }
  // 公式の『変身』『搭乗』は「手札かモンスタースペースのこのカードを装備し、モンスターではなくアイテムとして扱う」。
  // 場のモンスターからも同じコストでアイテムエリアへ移せる（カード固有のアイテム面があるわけではない）
  async function transformOnField(p, c) {
    const kind = c.d.ride ? '搭乗' : '変身';
    const cost = c.d.ride ? c.d.rideCost : c.d.transformCost;
    const g = await chooseGauge(p, cost, c);
    if (!g) return;
    const a = areaOf(c);
    if (!a || a === 'item' || a === 'set') return;
    p.field[a] = null;
    await pay(p, cost, g);
    await placeTransformed(p, c, cost, kind);
  }
  async function transformFromDrop(p, c) {
    const cost = c.d.transformCost || {};
    const g = await chooseGauge(p, cost, c);
    if (!g) return false;
    remove(p.drop, c);
    await pay(p, cost, g);
    await placeTransformed(p, c, cost, '変身');
    return true;
  }
  // 元のアイテムをどかす。『装備変更』があれば1ターンに1回、手札に戻せる
  async function replaceItem(p, eq) {
    const old = p.field.item;
    if (!old) return;
    if (eq.d.equipChange && p.used.equipChange !== G.turnNo
      && await ask(p, `『装備変更』：${old.d.name} を手札に戻す？`, [{label: '手札に戻す', value: true}, {label: 'ドロップに置く', value: false}], false, eq)) {
      await ability(p, eq, () => {
        p.used.equipChange = G.turnNo;
        toZone(old, p.hand); log(`${old.d.name} を手札に戻した（装備変更）`);
      }, ['『装備変更』']);
    } else { toDrop(old); log(`${old.d.name} をドロップへ（装備を替えたため）`); }
  }
  async function equip(p, c) {
    // 不滅剣 デュランダル：バディにできるアイテム。装備する時、ゲーム中1度だけバディコールと同じ手順で装備できる（Q360）
    const buddy = !p.buddyCalled && c.d.buddyOk && c.d.name === p.buddy.d.name && !p.buddy.rest
      ? await ask(p, `${c.d.name}をバディコールして装備するか？`, [
          {label: 'する（ライフ+1）', value: true},
          {label: 'しない', value: false}
        ])
      : false;
    if (G.over) return;
    const eq = buddy ? p.buddy : c;
    if (eq.d.callCan && !eq.d.callCan(p, eq)) return;
    if (eq.d.canEquip && !eq.d.canEquip(p, eq)) return;
    const fee=costOf(p,eq),g=await chooseGauge(p,fee,eq);
    if (!g) return;
    // 装備コストのうち、場のカードを選んで動かすもの（ゴルドリッター）。ゲージを払う前に済ませる
    if (eq.d.equipCost) {
      const x = await eq.d.equipCost.declare(p, eq);
      if (!x) return;
      if (!(await eq.d.equipCost.pay(p, eq, x))) return;
    }
    remove(p.hand, c);
    if (buddy) { p.buddy = c; p.buddyCalled = true; }  // 手札の同名カードをバディゾーンへ置き、バディゾーンのカードを装備する
    if(fee.soul)await soulCost(p,eq,fee.soul);
    await pay(p,fee,g);
    // 装備の追加コスト（王剣エクスカリバーの「聖杯」を捨てるなど）。払えなければ装備しない
    if (eq.d.equipPay && await eq.d.equipPay(p, eq) === false) { p.drop.push(eq); log(`${eq.d.name} は装備できなかった`); return; }
    await respond(p, `${eq.d.name}の${buddy ? 'バディ' : ''}装備`);
    if (G.over) { p.drop.push(eq); return; }
    if(p.field.item?.d.dualSpear&&hSpear(eq)){
      if(p.field.item2)toDrop(p.field.item2);
      p.field.item2=eq;
    }else{
      if(p.field.item2)toDrop(p.field.item2);
      await replaceItem(p,eq);p.field.item=eq;
    }
    eq.transformed=false;
    log(`${p.name}：${eq.d.name} を装備`);
    fx('equip', '装備', {card: cardView(eq), by: p.name});
    if(eq.d.onEquip)await autoFire(p,eq,'onEquip',abilityText(eq,/装備した時/));
    if(!G.over)await hReact(foe(p),'onFoeEquip',/装備した時/,eq);
    if (buddy) { heal(p, 1, true); log('バディギフト'); }
  }
  // 能力が発動したら、魔法と同じく場の真ん中に「能力発動」とそのカード、その能力の文章（text）を出してから解決する
  // 同時に複数の《冒険者》が破壊された時、設置カードを1回ごとに落とさず、解決の最後にまとめて落とす（Q277）
  function flushSetDrops() {
    while (G.setDrops.length) {
      const [p, s] = G.setDrops.shift();
      if (p.sets.includes(s)) { remove(p.sets, s); p.drop.push(s); }
    }
  }
  async function flushEffectDraws(){
    while(!G.over && G.drawTriggers?.length){
      const s=G.drawTriggers.shift(), p=G.p[s.owner];
      if(s.gain){await hReact(p,'onHandGain',/手札が増えた時/);continue;}
      if(s.left){
        const prev=G.leftOwner;G.leftOwner=p;
        try{const f=await askCounter(p,'味方が離れた時の対抗');if(f)await f();}finally{G.leftOwner=prev;}
        continue;
      }
      if(s.foeDraw){await hReact(p,'onFoeDraw',/引いた時/);continue;}
      if(s.gaugeEvent){await hReact(p,'onFoeGauge',/ゲージ/);continue;}
      if(s.d.onMilled){await autoFire(p,s,'onMilled',abilityText(s,/置かれた時/));continue;}
      if(s.d.onKnightBack){if(p.sets.includes(s))await autoFire(p,s,'onKnightBack',abilityText(s,/戻った時/));continue;}
      if(s.d.onSetLeft){await autoFire(p,s,'onSetLeft',abilityText(s,/ドロップに置かれた時/));continue;}
      if(s.d.onAllyLeft&&areaOf(s))await autoFire(p,s,'onAllyLeft',abilityText(s,/離れた時/));
      if(p.sets.includes(s))await setAbility(p,s,'onEffectDraw',/引いた時/);
    }
  }
  async function ability(p, c, fn, text) {
    if (abilityOff(c)) { log(`${c.d.name} の能力は無効化されている`); return; }
    const e = {c, p, ability: true, text};
    G.casting.push(e); onChange();
    await sleep(castDelay * 0.7);
    G.effectDepth = (G.effectDepth || 0) + 1;
    try { await fn(); } finally {
      G.effectDepth = Math.max(0, (G.effectDepth || 1) - 1);
      if (!G.effectDepth && !G.destroyBatch) flushSetDrops();
      onChange();
      await sleep(castDelay / 3);
      remove(G.casting, e);
      if(!G.effectDepth && G.drawTriggers?.length)await flushEffectDraws();
    }
  }
  // 自動能力（「〜した時」）と【起動】の解決：対象を宣言し、相手に【対抗】のタイミングがあり、そのあと効果を解決する。
  // fn は関数（従来）か {declare, run}。declare は【対抗】より前に一度だけ呼ばれる
  // 【対抗】で発生源が場を離れても解決する（離れたら解決しないという決まりは詳細ルール ver.2.01 にない）
  const trigger = async (p, c, effect, text, what = 'の能力') => { await ability(p, c, async () => {
    const e = typeof effect === 'function' ? {run: effect} : effect;
    const sel = e.declare ? await e.declare(p, c) : undefined;
    const token = await respond(p, `${c.d.name}${what}`, {damage: dealsDamageText(text), destroy: dealsDestroyText(text)});
    if (!G.over) await e.run(p, c, sel);
    if (token && foe(p).damageShield === token) foe(p).damageShield = null;
  }, text); await afterDestroy(); };
  // 自動能力の条件（カードの when マップ）。タイミングや状態の条件を満たさないときは「能力発動」を出さない。
  // when は能力と同じ引数を受け取る（例：when: {onOwnEnter: (p, s, m) => ...}）
  const whenOK = (d, key, ...args) => !(d.when && d.when[key] && !d.when[key](...args));
  // カードに書かれた自動能力を発動する。条件を満たさないときは、帯も【対抗】の確認も出さない
  const autoFire = (p, c, key, text, ...args) => {
    if (!c.d[key] || !whenOK(c.d, key, p, c, ...args)) return Promise.resolve();
    const h = c.d[key];
    const effect = typeof h === 'function'
      ? {run: () => h(p, c, ...args)}
      : {declare: () => h.declare && h.declare(p, c, ...args), run: (pp, cc, sel) => h.run(pp, cc, sel, ...args)};
    return trigger(p, c, effect, text);
  };
  // 【設置】したカードの能力。効果でそのカード自身を動かすので、まだ置かれているときだけ解決する
  const setAbility = (p, s, key, re, ...args) => {
    if (!whenOK(s.d, key, p, s, ...args)) return Promise.resolve();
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
  async function useCard(p, c, from = p.hand, opts = {}) {
    // free: 手札から【使用コスト】を払わずに使う（虚言者 フルフール）
    const cost = opts.free ? {} : costOf(p, c), g = opts.free ? null : await chooseGauge(p, cost, c);
    if (!opts.free && !g) return false;
    // 対象やモードは使用宣言時（コストを払う前、相手の【対抗】より前）に選ぶ（詳細ルール 1.4、Q1415・Q369）
    // 選んでいるあいだは G.declaring に置き、画面の置き場所にカードを出す（相手の画面には送らない）
    const prevDecl = G.declaring;
    G.declaring = c;
    let sel;
    try { sel = c.d.declare ? await c.d.declare(p, c) : undefined; }
    finally { G.declaring = prevDecl; }
    remove(from, c);
    if(!opts.free&&cost.soul)await soulCost(p,c,cost.soul);
    if(!opts.free&&c.d.preCast)sel=await c.d.preCast(p,c);
    if (!opts.free) await pay(p, cost, g);
    log(`${p.name}：${c.d.name}`);
    // 「同時に何枚でも使える」（ドラゴエナジー。使用コストなし）。まとめて宣言し、相手の【対抗】は全体で1回。無効化されるのは1枚だけ（公式Q185）
    const more = [];
    if (c.d.together) for (let x; (x = from.find(y => y.d.name === c.d.name))
      && await ask(p, `${c.d.name}：もう１枚同時に使う？`, [{label: '使わない', value: false}, {label: '使う', value: true}], false, x);) {
      remove(from, x); more.push(x); log(`${p.name}：${x.d.name}（同時）`);
    }
    // 解決が終わるまで場の真ん中に出しておく（必殺技は横向き）。【対抗】で重なることがあるので積んでおく
    G.casting.push({c, p}); onChange();
    await sleep(castDelay);
    // 偽りの邪竜 デモニカは、この宣言への【対抗】として魔法を無効化できる（G.resp を見る）
    const prev = G.resp;
    const r = {spell: c.d.type === 'spell', impact: c.d.type === 'impact', card: c, by: p, nullified: false, prev};
    G.resp = r;
    const token = await respond(p, `${c.d.name}のキャスト`, {damage: dealsDamageText(c.d.text), destroy: dealsDestroyText(c.d.text)});
    G.resp = prev;
    // 戦乙女 全知のアルヴィドル：君の使うカード名に「大魔法」を含むカードは無効化されない
    if (r.nullified && c.d.name.includes('大魔法') && fieldCards(p).some(x => x.d.noNullifyBigMagic)) {
      r.nullified = false; log(`${c.d.name} は無効化されない`);
    }
    // 地獄忍者 残叫：君が使う《忍法》は無効化されない
    if (r.nullified && c.d.attr.includes('忍法') && fieldCards(p).some(x => x.d.noNullifyNinpo)) {
      r.nullified = false; log(`${c.d.name} は無効化されない`);
    }
    if(c.d.notNullified)r.nullified=false;
    if (r.nullified) log(`${c.d.name} は無効化された`);
    else {
      G.effectType = c.d.type;
      G.effectDepth = (G.effectDepth || 0) + 1;
      try { if (!G.over && c.d.play) await c.d.play(p, c, sel); }
      finally { G.effectDepth = Math.max(0, (G.effectDepth || 1) - 1); if (!G.effectDepth) flushSetDrops(); }
      G.effectType = null;
      if(!G.effectDepth && G.drawTriggers?.length)await flushEffectDraws();
      // 1ターンに1回の制限は、能力やカードの解決時に決まる。無効化されたカードはテキスト全てが解決されないため、
      // 「1ターンに1回」も消費しない（公式ルールブック p.37「1ターンに1回」Q3）。
      markOnce(p, c);
    }
    // 魔法を使った時に誘発する能力（デストロイハンマー・ドラゴン）。
    // 公式Q367：魔法が無効化されても「使った」ことには変わりないので誘発する
    if(!G.over&&c.d.type==='spell')await hReact(foe(p),'onFoeSpell',/魔法/,c);
    if (!G.over) for (const x of [...fieldCards(p)]) if (x.d.onSpellUse) await autoFire(p, x, 'onSpellUse', abilityText(x, /を使った時/), c);
    if (token && foe(p).damageShield === token) foe(p).damageShield = null;
    onChange();
    await sleep(castDelay / 2);
    remove(G.casting, G.casting.find(x => x.c === c && !x.ability));
    if (!r.nullified && c.d.set) {
      p.sets.push(c); log(`${c.d.name} を【設置】`);
      if (c.d.onSet) await c.d.onSet(p, c);
      for (const s of [...p.sets]) if (s !== c && s.d.onOtherSet && p.sets.includes(s)) await setAbility(p, s, 'onOtherSet', /【設置】された時/, c);
    } else if (!r.nullified && c.inGauge) {
      delete c.inGauge;
    } else if (!r.nullified && c.movedToSoul) {
      delete c.movedToSoul;
      log(`${c.d.name} をソウルに入れた`);
    } else if (!r.nullified && c.movedToHand) {
      delete c.movedToHand; p.hand.push(c);
    } else {p.drop.push(c);if(c.soul.length)p.drop.push(...c.soul.splice(0));}
    for (const x of more) {
      G.effectType = x.d.type;
      G.effectDepth = (G.effectDepth || 0) + 1;
      try { if (!G.over) await x.d.play(p, x); }
      finally { G.effectDepth = Math.max(0, (G.effectDepth || 1) - 1); G.effectType = null; }
      if (!G.over) for (const y of [...fieldCards(p)]) if (y.d.onSpellUse) await autoFire(p, y, 'onSpellUse', abilityText(y, /を使った時/), x);
      p.drop.push(x);
    }
    await afterDestroy();
    return true;
  }

  function handOptions(p, c) {
    const d = c.d, o = [];
    if (G.phase === 'main') {
      const dkOK = (!p.field.item?.d.restrictDK || d.attr.includes('竜騎士')) &&
        (!p.field.item?.transformed || !p.field.item.d.onlyWarMachines || d.attr.includes('戦神機'));
      const cc = costOf(p, c), bc = costOf(p, p.buddy);
      if (d.type === 'monster' && !d.evolveFrom && dkOK && (!d.onceCall || p.nameUsed?.[`call:${d.name}`] !== G.turnNo) && canPay(p, cc, c) && (!d.callCan || d.callCan(p, c)) && (!d.stackOn || canStack(p, c))) o.push({label: 'コール', value: () => chooseArea(p, c, false)});
      if (d.type === 'monster' && dkOK && !p.buddyCalled && (d.name === p.buddy.d.name || d.myBuddy || d.buddyCard) && canPay(p, bc, c))
        o.push({label: `バディコール（${p.buddy.d.name}・ライフ+1）`, value: () => chooseArea(p, c, true)});
      if (d.type === 'item' && canPay(p, cc, c) && (!d.callCan || d.callCan(p, c))) o.push({label: '装備', value: () => equip(p, c)});
      // 『変身』『搭乗』：手札のモンスターをアイテムエリアに置く
      if (d.type === 'monster' && (d.transform || d.ride) && canPay(p, d.ride ? d.rideCost : d.transformCost, c))
        o.push({label: `『${d.ride ? '搭乗' : '変身'}』`, value: () => transformCard(p, c)});
      if ((d.type === 'spell' || d.counter) && !d.onlyFromSoul && canUse(p, c)) o.push({label: 'キャスト', value: () => useCard(p, c)});
      if(d.handCounter?.can(p,c))o.push({label:d.handCounter.label,value:()=>useAbility(p,c,d.handCounter)});
      if (d.handAct && d.handAct.can(p, c)) o.push({label: aimed(!d.handAct.target || d.handAct.target(p, c), d.handAct.label), value: () => useAbility(p, c, d.handAct)});
    } else if (G.phase === 'attack' || G.phase === 'final') {
      if(d.handCounter?.can(p,c))o.push({label:d.handCounter.label,value:()=>useAbility(p,c,d.handCounter)});
      if ((d.counter || (d.type === 'impact' && G.phase === 'final')) && !d.onlyFromSoul && canUse(p, c)) o.push({label: 'キャスト', value: () => useCard(p, c)});
    }
    // 手札から使う【対抗】の能力（スレイプニルのコールなど）は、自分のターンにも使える（公式Q422・Q423）。
    // 相手のターンだけ・攻撃中だけのものは、can が止める
    if (G.phase !== 'charge' && d.handCounter && d.handCounter.can(p, c)) o.push({label: d.handCounter.label, value: () => useAbility(p, c, d.handCounter)});
    return o;
  }

  // 【設置】したカードのソウルから使える魔法（忍び巻物の《忍法》など）。必殺技は【対抗】のタイミングで counterOptions が出す
  // 【設置】のソウルから使えるカード（忍び巻物の《忍法》など）。手札から使うときと同じ条件で選べる
  // （公式Q173：対抗を持つカードは相手のターン中にも使える。条件は手札からの使用と同じ）
  const soulUseOptions = (p, c) => !c.d.soulUse ? [] : c.soul
    .filter(x => (x.d.type === 'spell' || x.d.type === 'impact') && x.d.attr.includes(c.d.soulUse) && canUse(p, x))
    .map(x => ({label: `ソウルの《${x.d.name}》を使う`, soul: true, value: () => useCard(p, x, c.soul)}));

  // ===== 攻撃 =====
  const canAttack = () => {
    if (G.turnNo === 1 && G.attacks >= 1) return false;
    if (me().noAttack !== G.turnNo) return true;
    if (fieldCards(me()).some(x => x.d.ignoreNoAttack)) return true;
    // デイ・オブ・ザ・ドラゴンはモンスターだけを止める。武器は攻撃できる（Q44）
    const it = me().field.item;
    return !!it && (!me().field.center || ignoreOwnCenter(me(),it));
  };
  function chooseTarget(p) {
    const o = foe(p), t = monsters(o).map(c => ({label: label(c), value: c, target: {uid: c.uid}}));
    // 『潜影』：センターにモンスターがいてもファイターを攻撃できる
    // 公式Q203：選んだ攻撃側の全部が『潜影』を持たないと、ファイターを攻撃できない
    const sneak = G.sel.length > 0 && G.sel.every(hSneak);
    if (!o.field.center || sneak) t.push({label: `${o.name}のフラッグ（ファイターを攻撃）`, value: 'fighter'});
    return ask(p, '攻撃するモンスターや装備、相手を決めよう！', t);
  }
  async function attack(atk, target) {
    const p = me(), o = foe(p);
    const declaredTarget = target;
    // 公式Q28：先攻1ターン目は、カードの効果による攻撃でも1回しか攻撃できない
    if (G.turnNo === 1 && G.attacks >= 1) { log('先攻1ターン目は1回しか攻撃できない'); return; }
    // デイ・オブ・ザ・ドラゴン：そのターン中、使った側のモンスターは攻撃できない
    if (p.noAttack === G.turnNo && atk.some(c => c.d.type === 'monster') && !fieldCards(p).some(x => x.d.ignoreNoAttack)) { log('このターンはモンスターは攻撃できない'); return; }
    // グレイプニルでコールしたモンスターはそのターン攻撃できない（フェンリルは受けない）
    if (atk.some(c => c.noAttackTurn === G.turnNo && !c.d.ignoreGleipnir)) { log('このモンスターはこのターン攻撃できない'); return; }
    // 幻魔忍者 果心居士：連携攻撃されない
    if (atk.length >= 2 && target !== 'fighter' && target.d.noLink) { log(`${target.d.name} は連携攻撃されない`); return; }
    // 絶剣忍者 斬鉄：君（ファイター）は相手の場のカードから連携攻撃されない
    if (atk.length >= 2 && target === 'fighter' && monsters(o).some(x => x.d.noLinkPlayer)) {
      log(`${o.name} は連携攻撃されない`); return;
    }
    // アクターナイツ・エンペラー：ほかの《タロット》がいないと攻撃できない
    if (atk.length === 1 && atk[0].d.attackCan && !atk[0].d.attackCan(p, atk[0])) { log(`${atk[0].d.name} は攻撃できない`); return; }
    // 血戦のジョジョー大橋：攻撃宣言時にレフト・ライトを選べない（対象変更より前 ＝ Q557）
    if (target !== 'fighter' && ['left', 'right'].includes(areaOf(target)) && (atk.some(x => x.d.centerAttackOnly) || [...p.sets, ...o.sets].some(s => s.d.noSideAttack))) {
      log('レフトとライトのモンスターには攻撃できない');
      return;
    }
    // 闘神竜 デモンゴドル・アーク：相手のカードが攻撃した時、対象をこのモンスターに変更する
    const red = monsters(o).find(x => (x.d.redirectAttack||x.tm.redirect) && !abilityOff(x));
    let redirected = false;
    if (red && target !== red) { log(`${red.d.name} が攻撃の対象を引き受ける`); target = red; redirected = true; }
    if(target!=='fighter' && atk.some(x=>x.d.disableTargetSoul && !abilityOff(x)))target.tm.noSoulGuard=G.turnNo;
    // 遊び人 ザ・ゴールド：モンスターに攻撃するかわりに、相手のモンスター全てに攻撃する
    if (atk.length === 1 && atk[0].d.attackAll && target !== 'fighter' && !redirected) {
      const a = atk[0]; a.rest = true; G.attacks++; G.sel = [];
      // 同時にヒット判定するので、破壊される前の盤面で「攻撃で破壊されない」を判定する（Q439）
      const protectedNow = new Set(monsters(o).filter(x => x.d.centerAttackImmune && areaOf(x) === 'center'
        && monsters(o).some(y => y !== x && y.d.attr.includes('アースガルド'))));
      let n = 0;
      const noSide = [...p.sets, ...o.sets].some(s => s.d.noSideAttack);
      // 同時に複数破壊するので、設置カードの「破壊された時」は全部の破壊が終わるまで解決を待つ（Q277）
      G.destroyBatch = (G.destroyBatch || 0) + 1;
      try {
        for (const x of [...monsters(o)]) if (areaOf(x) && !(noSide && ['left', 'right'].includes(areaOf(x))) && !protectedNow.has(x) && val(a, 'pow') >= val(x, 'def')) {
          if (await destroy(x, {by: [a]})) n++;
        }
      } finally {
        G.destroyBatch--;
        if (!G.destroyBatch && !G.effectDepth) flushSetDrops();
      }
      // アジ・ダハーカ：モンスター全てに加えて、相手（ファイター）にも攻撃する
      if (a.d.attackAllFighter) await hit(val(a, 'crit'), [a]);
      else if (n) await damage(o, n);
      log(`${a.d.name} が相手のモンスター全てに攻撃した`);
      return;
    }
    for (const c of atk) c.rest = true;
    // 闇烏・与一：このカードの前の相手モンスターがレストした時、相手にダメージ１
    const frontOf = a => a === 'left' ? 'right' : a === 'right' ? 'left' : 'center';
    for (const c of atk) if (c.d.type === 'monster' && areaOf(c)) {
      const f = o.field[frontOf(areaOf(c))];
      if (f && f.d.onFoeRest) await autoFire(o, f, 'onFoeRest', abilityText(f, /レストした時/), c);
    }
    G.attacks++; G.sel = [];
    // used: このバトルの【対抗】のタイミング（③2.5.）で【対抗】を使ったファイター（各1回まで）。window: そのタイミングの最中か
    // after: バトルの後（③3.4.）に解決する能力
    G.battle = {atk, target, declared: declaredTarget, att: p, def: o, nullified: false, used: new Set(), window: true, after: []};
    if(target==='fighter')await hReact(o,'onPlayerAttack',/攻撃された時/,atk);
    await hReact(o,'onEnemyAttack',/爆雷/,atk);
    await hReact(p,'onTeamAttack',/攻撃した時/,atk,target);
    if(atk.some(t=>hItems(p).includes(t)))for(const host of monsters(o))for(const x of [...host.soul])
      if(x.d.soulMine&&o.used['mine'+x.uid]!==G.turnNo&&!G.over)await autoFire(o,x,'onItemStrike',abilityText(x,/爆雷/));
    for(const host of atk)for(const x of [...host.soul])if(x.d.onSoulAttack&&!G.over&&host.soul.includes(x))
      await autoFire(p,x,'onSoulAttack',abilityText(x,/攻撃した時/),host,target);
    if (target !== 'fighter' && target.d.deathCurse) for (const c of atk) c.doomedAtTurnEnd = G.turnNo;
    log(`${p.name}：${atk.map(c => c.d.name).join(' + ')} で ${target === 'fighter' ? o.name + '（ファイター）' : target.d.name} を攻撃`);
    // 対決の掟：相手が君の《デュエルドラゴン》に連携攻撃する時、ゲージ２を払わなければ攻撃を無効化する
    if (atk.length >= 2 && target !== 'fighter' && target.d.attr.includes('デュエルドラゴン')) {
      const s = o.sets.find(x => x.d.linkTax);
      if (s) {
        const payTax = p.gauge.length >= 2 && await ask(p, `${s.d.name}：連携攻撃のコストとしてゲージ２を払う？`,
          [{label: '払う', value: true}, {label: '払わない', value: false}], false, s);
        if (payTax) await pay(p, {gauge: 2});
        else { G.battle.nullified = true; log(`${s.d.name}：ゲージを払わないので攻撃を無効化`); }
      }
    }
    // 『連携攻撃』も能力として、攻撃の前に「能力発動」を出す
    if (atk.length >= 2) await ability(p, atk[0], async () => {}, [`『連携攻撃』 ${atk.map(c => c.d.name).join('＋')} で攻撃`]);
    // 「攻撃した時」の能力は、このバトルの【対抗】のタイミングで解決する（③2.5.）
    for(const x of atk)if(x.tm.shatter&&target!=='fighter'&&areaOf(target)&&!G.over){
      const s=p.drop.find(t=>t.uid===x.tm.shatter);
      if(s)await ability(p,s,async()=>{if(target.soul.length)o.drop.push(target.soul.pop());await destroy(target);},abilityText(s,/攻撃した時/));
    }
    for (const c of atk) if (areaOf(c) && !G.over) await autoFire(p, c, 'onAttack', abilityText(c, /攻撃した時/), atk, target);
    // 「このカードが攻撃された時」の能力（黒騎士 ゴルドレッド・白鷺拍子・地獄騎士 ゴルドバ）
    if (target !== 'fighter' && areaOf(target) && !G.over)
      await autoFire(o, target, 'onDefend', abilityText(target, /攻撃された時/), atk);
    // 超斬撃 ドラゴスラッシャー：そのターン中、武器で攻撃した時、相手モンスターのソウルを１枚落とす
    if (!G.over && p.weaponSoulStrike === G.turnNo && atk.some(x => x.d.attr.includes('武器'))) {
      const cands = monsters(o).filter(x => x.soul.length);
      const t = cands.length && await pick(p, 'ソウルを落とす相手モンスターを選ぶ', cands, true);
      if (t) { const s = t.soul.pop(); if (s) o.drop.push(s); }
    }
    if(atk.length>=2 && atk.some(isAdv))for(const s of [...p.sets]){
      if(s.d.onAdventureLink && p.used[s.uid]!==G.turnNo && !G.over){
        p.used[s.uid]=G.turnNo;
        await setAbility(p,s,'onAdventureLink',/連携攻撃した時/,atk);
      }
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
    // 公式Q406：対抗で攻撃対象が変わったら、新しい対象の「攻撃された時」も発動する
    // （「攻撃した時」は再発動しない。Q376・Q377）
    if (!G.over && G.battle.target !== G.battle.declared && G.battle.target !== 'fighter' && areaOf(G.battle.target))
      await autoFire(o, G.battle.target, 'onDefend', abilityText(G.battle.target, /攻撃された時/), atk);
    // 撃滅の魔女 ハーティ：連携攻撃された時、手札の《魔術師》を捨てて無効化する。
    // 公式Q137：解決時に連携攻撃でなくなっていたら無効化できない（対抗で片方が場を離れた場合）
    if (!G.over && target !== 'fighter' && areaOf(target) && target.d.linkCounter
      && G.battle.atk.filter(areaOf).length >= 2 && o.hand.some(x => x.d.attr.includes('魔術師'))) {
      if (await ask(o, `${target.d.name}：手札の《魔術師》１枚を捨てて連携攻撃を無効化する？`,
        [{label: '捨てる', value: true}, {label: '捨てない', value: false}], false, target)) {
        const liveAtk = G.battle.atk.filter(areaOf);
        if (liveAtk.length >= 2) {
          const x = await pick(o, '捨てる《魔術師》を選ぶ', o.hand.filter(y => y.d.attr.includes('魔術師')));
          if (x) { await discardHand(o, x); G.battle.nullified = true; log(`${target.d.name} は連携攻撃を無効化した`); }
        }
      }
    }
    // ペイン・フィールド：君の場のカードの攻撃が相手に無効化された時、相手にダメージ１
    if (G.battle.nullified && !G.over) {
      await hReact(p,'onAttackNullified',/無効化された時/);
    }
    // 竜剣 ドラゴゼーレ：連携攻撃でないなら、この攻撃は無効化されない
    if (atk.length === 1 && (atk[0].d.notNullified || atk[0].tm.notNullified || (hNamed(atk[0],'拳')&&hItems(p).includes(atk[0])&&fieldCards(p).some(x=>x.d.fistUnblocked))) && G.battle.nullified) {
      G.battle.nullified = false;
      log(`${atk[0].d.name} の攻撃は無効化されない`);
    }
    const live = atk.filter(areaOf);
    // 【対抗】で攻撃の対象が変わることがある（走り屋 エリゴス）。変わった後も同じバトルの対象を使う
    const tgt = G.battle ? G.battle.target : target;
    const tgtArea = tgt === 'fighter' ? null : areaOf(tgt);
    // 相手にダメージを与えた時の能力（鉄拳 ドラゴナックル、ガラスの魔術師など）は、バトルの後に解決する
    const hit = async (n, cs, pierce = false) => {
      // ０に減らされたダメージは「与えた」ことにならないので、その時は「ダメージを与えた時」の能力を発動しない
      const dealt = await damage(o, n, !!(G.battle && G.battle.unreduce) && !pierce, true, pierce);
      if (!dealt) return;
      // 貫通のダメージは攻撃によるダメージではないため「与えた時」は誘発しない（Q445）
      if(!pierce)for(const c of cs){
        for(const x of [...c.soul])if(x.d.onSoulHit)await later(p,()=>autoFire(p,x,'onSoulHit',abilityText(x,/ダメージを与えた時/),c));
        if(hReactive(p,'onTeamHit').length)await later(p,()=>hReact(p,'onTeamHit',/ダメージを与えた時/,c));
        if(hAttr(c,'竜騎士'))for(const x of fieldCards(p))if(x.d.onKnightHit && p.gauge.length)await later(p,()=>autoFire(p,x,'onKnightHit',abilityText(x,/ダメージを与えた時/),c));
        if(hAttr(c,'ネオドラゴン'))for(const x of c.soul)if(x.d.breakItemOnHit && o.field.item){
          const it=o.field.item;
          await later(p,()=>trigger(p,x,async()=>{if(o.field.item===it)await destroy(it);},x.d.text));
        }
      }
      if (!pierce) for (const c of cs) if (c.d.onHit && areaOf(c)) await later(p, () => autoFire(p, c, 'onHit', abilityText(c, /ダメージを与えた時/)));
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
    else if (live.length && tgt === 'fighter') {
      // 防御力を持つアイテム（ゴルドリッター）を装備しているファイターへの攻撃は、
      // そのアイテムの防御力も超えないとダメージが入らない（公式Q327・Q323）
      const guard = o.field.item && (o.field.item.d.asMonster || o.field.item.transformed) ? o.field.item : null;
      const sp = live.reduce((s, c) => s + val(c, 'pow'), 0);
      if (guard && sp < val(guard, 'def')) {
        log(`攻撃力が足りない（${num(sp)} ＜ ${guard.d.name}の防御力 ${num(val(guard, 'def'))}）`);
      } else {
        await hit(live.reduce((s, c) => s + val(c, 'crit'), 0), live);
      }
    }
    else if (live.length && areaOf(tgt)) {
      const sp = live.reduce((s, c) => s + val(c, 'pow'), 0), df = val(tgt, 'def');
      if (sp >= df) {
        log(`ヒット（攻撃力 ${num(sp)} ≧ 防御力 ${df}）`);
        const pen = live.filter(c => has(c, '貫通'));  // 破壊で場を離れると能力を参照できないので先に見ておく
        const broke = await destroy(tgt, {by: live});
        // 連携攻撃で相手のモンスターを破壊した時の設置カード（ツインアタック・タクティクス）
        if (broke && live.length >= 2) for (const s of [...p.sets]) if (s.d.onLinkKill) await setAbility(p, s, 'onLinkKill', /破壊された時/);
        // 「このカードの攻撃で相手のモンスターを破壊した時」の能力（騎竜 ハイペリオン）
        if (broke) for (const c of live) if (areaOf(c) && c.d.onDestroyHit) await later(p, () => autoFire(p, c, 'onDestroyHit', abilityText(c, /破壊した時/)));
        if(broke&&live.some(x=>hAttr(x,'ヒーロー')))for(const s of fieldCards(p))if(s.d.onHeroKill)await later(p,()=>autoFire(p,s,'onHeroKill',abilityText(s,/破壊した時/),live));
        if(broke)for(const t of live)for(const x of [...t.soul])if(x.d.onSoulKill)
          await later(p,()=>autoFire(p,x,'onSoulKill',abilityText(x,/破壊した時/),t));
        // RD セブンレンジャー：君の場の《ヒーロー》の攻撃で相手モンスターを破壊した時
        if (broke) for (const c of [...fieldCards(p)]) if (c.d.onFellowDestroyHit && live.some(x => x !== c && x.d.attr.includes('ヒーロー')))
          await later(p, () => autoFire(p, c, 'onFellowDestroyHit', abilityText(c, /破壊した時/)));
        if (tgtArea === 'center' && broke) for (const c of pen) if (areaOf(c)) {
          await ability(p, c, async () => { log(`${c.d.name} の貫通`); await hit(val(c, 'crit'), [c], true); }, ['『貫通』']);
        }
      } else log(`攻撃力が足りない（${sp} ＜ ${df}）`);
    }
    if (!G.battle.nullified && live.length && !G.over) {
      // ファイターへの攻撃でも、防御力を持つアイテムが『反撃』を得ていれば攻撃してきたモンスターを破壊する（公式Q326）
      const counterCard = tgt === 'fighter'
        ? (o.field.item && (o.field.item.d.asMonster || o.field.item.transformed) ? o.field.item : null)
        : tgt;
      if (counterCard && areaOf(counterCard) && has(counterCard, '反撃')) {
        const cand = live.filter(c => c.d.type === 'monster' && areaOf(c) && val(c, 'def') <= val(counterCard, 'pow'));
        if (cand.length) {
          await ability(o, counterCard, async () => {
            log(`${counterCard.d.name} の反撃`);
            await destroy(cand.length > 1 ? await pick(o, '反撃で破壊するモンスターを選ぶ', cand) : cand[0]);
          }, ['『反撃』']);
        }
      }
    }
    // ③3.3. ここで「バトル中」が終わる（「このバトル中」の強化も終わる）
    const cleanup = [...atk, ...(tgt !== 'fighter' ? [tgt] : []),
      ...(tgt === 'fighter' && o.field.item && (o.field.item.d.asMonster || o.field.item.transformed) ? [o.field.item] : [])];
    // トマホーク・ドラゴン：バトル終了時に手札へ戻る
    for (const c of cleanup) if(c?.d.afterCombat && areaOf(c) && !G.over) await autoFire(G.p[c.owner],c,'afterCombat',abilityText(c,/バトル終了時/));
    for (const c of cleanup) if (c && c.d.returnAfterBattle && areaOf(c)) toZone(c, G.p[c.owner].hand);
    for (const c of cleanup) if (c) c.bm = {};
    const b = G.battle;
    // 攻撃が無効化されたなどで盾を使わなかったら、次のダメージに残さない
    if (b.shieldToken && o.damageShield === b.shieldToken) o.damageShield = null;
    // 貫通が起きなかったときは、そのバトル用に構えた軽減を消す（公式Q312）
    if (b.shieldToken && o.damageCut?.token === b.shieldToken) o.damageCut = null;
    if (b.shieldToken && o.damageZero === b.shieldToken) o.damageZero = null;
    const after = b.after;
    G.battle = null;
    if (check()) return;
    // ③3.4. プレイタイミング：バトル中に起きた能力を、ターンファイターの分から解決し、相手も【対抗】を使える
    for (const t of [...after.filter(t => t.p === p), ...after.filter(t => t.p !== p)]) { if (G.over) return; await t.fn(); }
    // 「ダメージを受けた時」に使える【対抗】も、この「バトルの後」と同じタイミングなので、まとめて1回だけ聞く
    const prevTiming = timing;
    if (b.defDamaged) timing = {kind: 'damage', phase: 'after', p: o, n: b.hitDamage || null, nValues: b.damageValues || null, dealtBy: p, master:b.atk.some(hMaster),byWeapon: b.atk.some(x => x.d.attr.includes('武器')), fromAttack: true};
    G.afterFirst=G.attacks===1;
    try {
      if(!G.over&&b.defDamaged&&((timing.master&&p.hand.some(x=>x.d.id==='H-BT03/0120'))||(timing.byWeapon&&p.hand.some(x=>x.d.id==='H-BT04/0072')))){
        const f=await askCounter(p,'ダメージを与えた時の対抗');if(f)await f();
      }
      if (!G.over) await counterTiming('バトルの後');
    } finally { timing = prevTiming; G.afterFirst=false; }
    // バトル終了時に手札に戻る／デッキの下に置く（カードに書かれた能力なので、ほかの自動能力と同じく「能力発動」を出して【対抗】のタイミングを取る）
    const ending = [...new Set([...atk, ...(tgt !== 'fighter' && areaOf(tgt) ? [tgt] : [])])];
    for (const c of ending) {
      if (!areaOf(c)) continue;
      const owner = G.p[c.owner];
      if (c.d.bounce) await trigger(owner, c, async () => { toZone(c, owner.hand); log(`${c.d.name} を手札に戻した`); }, abilityText(c, /バトル終了時/));
      else if (c.d.battleEnd) await trigger(owner, c, async () => {
        if (areaOf(c)) { toZone(c, owner.deck); log(`${c.d.name} をデッキの下に置いた`); }
        chargeTop(owner, 1);
      }, abilityText(c, /バトル終了時/));
    }
    // ③4.1. 『２回攻撃』『３回攻撃』：攻撃した後、1ターンに1回（2回）スタンドする
    let stood = false;
    for (const c of atk.filter(areaOf)) {
      const n = has(c, '3回攻撃') ? 2 : has(c, '2回攻撃') ? 1 : 0;
      if (c.rest && (c.tm.stood || 0) < n) {
        const kw = has(c, '3回攻撃') ? '『３回攻撃』' : '『２回攻撃』';
        await ability(p, c, () => {
          c.tm.stood = (c.tm.stood || 0) + 1; c.rest = false; stood = true;
          log(`${c.d.name} はスタンドした`);
        }, [kw]);
      }
    }
    // ③4.3. プレイタイミング（スタンドしたカードがなければ、すぐ前のタイミングと同じなので省く）
    if (stood && !G.over) await counterTiming('スタンドの後');
    if(G.endAttacks && G.phase==='attack' && !G.over){delete G.endAttacks;await nextPhase();}
  }
  // バトルの中身を1行で：攻撃しているカード（攻撃力・打撃力）→ 攻撃先
  function battleText() {
    const b = G.battle, live = b.atk.filter(areaOf), t = b.target;
    const pow = live.reduce((s, c) => s + val(c, 'pow'), 0), crit = live.reduce((s, c) => s + val(c, 'crit'), 0);
    const guard = t === 'fighter' && b.def.field.item && (b.def.field.item.d.asMonster || b.def.field.item.transformed) ? b.def.field.item : null;
    const to = t === 'fighter'
      ? `${b.def.name}（ファイター${guard ? `／${guard.d.name} 防御力${num(val(guard, 'def'))}` : ''}）にダメージ${crit}`
      : areaOf(t) ? `${b.def.name}の${t.d.name}（防御力${num(val(t, 'def'))}）` : '（攻撃先なし）';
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
          let n = b.target === 'fighter' ? live.reduce((s, c) => s + val(c, 'crit'), 0) : 0;
          // センターのモンスターへの攻撃でも、貫通のダメージは先に構えられる（公式Q310）
          if (b.target !== 'fighter' && b.target && areaOf(b.target) === 'center') {
            const pen = live.filter(c => has(c, '貫通'));
            if (pen.length) n = pen.reduce((s, c) => s + val(c, 'crit'), 0);
          }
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
  async function respond(p, what, {damage = false, fromAttack = false, n = null, destroy = false} = {}) {
    if (answering || G.over) return null;
    const q = foe(p), b = G.battle && G.battle.window ? G.battle : null;
    if (b && b.used.has(q.i)) return null;
    answering = true;
    const prev = timing, prevIncoming = G.damageIncomingFor;
    let token = null;
    try {
      if (damage) {
        token = ++shieldSeq;
        // 破壊とダメージの両方を含む効果（爆殺奈落送りの術など）は、damage の窓のまま destroy も印を付ける（Q299）
        timing = {kind: 'damage', phase: 'before', p: q, n, fromAttack, token, destroy};
        // ダメージを与えるカード・能力の使用時に、先に軽減カードを使える（Q308・Q309）
        G.damageIncomingFor = q.i;
      } else if (destroy) {
        timing = {kind: 'destroy', phase: 'before', p: q};
      }
      const f = await askCounter(q, `対抗を使うかを決めよう！（${p.name}の${what}${b ? `。バトル中：${battleText()}` : ''}）`);
      if (f) { if (b) b.used.add(q.i); await f(); }
    } finally { timing = prev; G.damageIncomingFor = prevIncoming; answering = false; }
    return token;
  }

  // ===== プレイヤーの操作 =====
  async function run(fn) {
    if (busy || G.over) return;
    busy = true;
    try { await fn(); if(G.drawTriggers?.length)await flushEffectDraws(); check(); } finally { busy = false; onChange(); }
  }
  // そのカードを押したときに何ができるか。画面（tapCard）とボットの候補が同じ判断を使う。
  // kind: charge / hand / field / fieldCounter / info / attackAbility / select / deselect / attack
  function tapOptions(p, c) {
    const a = me();
    if(p.drop.includes(c))return p===a&&G.phase==='main'&&c.d.dropAct?.can(p,c)
      ?{kind:'hand',options:[{label:c.d.dropAct.label,value:()=>useAbility(p,c,c.d.dropAct)}]}:null;
    if (p === a && p.hand.includes(c)) {
      if (G.phase === 'charge') return {kind: 'charge'};
      const o = handOptions(p, c);
      return o.length ? {kind: 'hand', options: o} : null;
    }
    if (p === a && c.owner === p.i) {
      const soulCounters=c.soul.filter(x=>x.d.soulCounter?.can(p,x)).map(x=>({label:x.d.soulCounter.label,soul:true,value:()=>useAbility(p,x,x.d.soulCounter)}));
      if(hNeo(c))for(const x of c.soul)if(x.d.neoCounter?.can(p,x))soulCounters.push({label:x.d.neoCounter.label,soul:true,value:()=>useAbility(p,x,x.d.neoCounter)});
      const soul = c.soul.length ? `（ソウル：${c.soul.map(x => x.d.name).join('、')}）` : '';
      if (G.phase === 'main') {
        const o = c.d.acts && !abilityOff(c) ? [...c.d.acts(p, c),...soulCounters] : [...soulCounters];
        // 場のモンスターからも『変身』『搭乗』できる（公式キーワードの注記）
        if (c.d.type === 'monster' && (c.d.transform || c.d.ride) && !c.transformed
          && canPay(p, c.d.ride ? c.d.rideCost : c.d.transformCost, c))
          o.push({ label: `『${c.d.ride ? '搭乗' : '変身'}』`, value: () => transformOnField(p, c) });
        for(const x of c.soul)if(x.d.weaponDouble&&hWeapon(p)&&c===p.field.item)
          o.push({label:'ソウルを捨てて2回攻撃を付与',soul:true,value:()=>useAbility(p,x,{pay:()=>hMove(c.soul,p.drop,x),run:async()=>hMod(c,0,0,0,'2回攻撃')})});
        if(hNeo(c)&&p.gauge.length>=2&&monsters(foe(p)).length)for(const x of c.soul)if(x.d.neoBreak)
          o.push({label:'ソウルからゲージ2でモンスター破壊',soul:true,value:()=>useAbility(p,x,{pay:hFee(2),run:async()=>hKillOne(p,monsters(foe(p)))})});
        if(hNeo(c)&&p.life<=6&&p.gauge.length)for(const x of c.soul)if(x.d.neoDouble)
          o.push({label:'ソウルから2回攻撃を付与',soul:true,value:()=>useAbility(p,x,{pay:hFee(1),run:async()=>hMod(c,0,0,0,'2回攻撃')})});
        if(c.transformed&&c.d.ride&&p.life<=6&&p.gauge.length&&c.soul.some(x=>x.d.soulDouble)){
          const x=c.soul.find(x=>x.d.soulDouble);
          o.push({label:'ソウルから2回攻撃を付与',soul:true,value:()=>useAbility(p,x,{pay:p=>pay(p,{gauge:1}),run:async()=>hMod(c,0,0,0,'2回攻撃')})});
        }
        if (c.soulActs) o.push(...c.soulActs.filter(a => !a.can || a.can(p, c)));
        const so = soulUseOptions(p, c);
        if (so.length) o.push(...so);
        if (o.length) return {kind: 'field', options: o, soul};
        if (c.d.fieldCounter && !abilityOff(c) && c.d.fieldCounter.can(p, c)) return {kind: 'fieldCounter', options: [c.d.fieldCounter]};
        if (c.soul.length) return {kind: 'info', soul};
        return null;
      }
      if (G.phase === 'final') {
        // ファイナルフェイズでも、自分のターンに使える【起動】能力（「君のターン中」）は押して使える
        const o = [];
        o.push(...soulCounters);
        if(c.d.fieldCounter?.can(p,c)&&!abilityOff(c))o.push({...c.d.fieldCounter,value:c.d.fieldCounter.run});
        if (c.d.counterAct && c.d.acts && !abilityOff(c)) o.push(...c.d.acts(p, c));
        if (c.soulActs) o.push(...c.soulActs.filter(x => !x.can || x.can(p, c)));
        const so = soulUseOptions(p, c);
        if (so.length) o.push(...so);
        if (o.length) return {kind: 'field', options: o, soul};
        if (c.soul.length) return {kind: 'info', soul};
        return null;
      }
      if(G.phase==='attack'&&areaOf(c)==='set'&&c.d.fieldCounter?.can(p,c)&&!abilityOff(c))return {kind:'fieldCounter',options:[c.d.fieldCounter]};
      if (G.phase === 'attack' && areaOf(c) === 'set') {
        // アタックフェイズでも、手札の【対抗】と同じようにソウルのカードを使える
        const so = soulUseOptions(p, c);
        if (so.length) return {kind: 'field', options: so, soul};
        return c.soul.length ? {kind: 'info', soul} : null;
      }
      if (G.phase === 'attack' && areaOf(c) && areaOf(c) !== 'set') {
        const itemLike = c.d.type === 'item' || c.transformed;
        // デイ・オブ・ザ・ドラゴンなどでモンスターは攻撃できない。武器が攻撃できる場合でも、
        // モンスターまで選べてしまわないように分けて判定する
        const noMonsterAttack = a.noAttack === G.turnNo && !fieldCards(a).some(x => x.d.ignoreNoAttack);
        const canSelect = !c.rest && canAttack() && !(itemLike && a.field.center && !ignoreOwnCenter(a,c))
          && !(c.d.type === 'monster' && noMonsterAttack);
        if(soulCounters.length&&!G.sel.length)return {kind:'attackAbility',options:soulCounters,canSelect};
        if(c.d.fieldCounter?.can(p,c)&&!abilityOff(c)&&!G.sel.length){
          const a=c.d.fieldCounter;return {kind:'attackAbility',options:[{...a,value:a.run}],canSelect};
        }
        if (c.d.actInAttack && c.d.acts && !abilityOff(c) && !G.sel.includes(c) && (c.rest || !G.sel.length)) {
          const o = c.d.acts(p, c);
          if (o.length) return {kind: 'attackAbility', options: o, canSelect};
        }
        if (!canSelect) return null;
        return {kind: G.sel.includes(c) ? 'deselect' : 'select'};
      }
      return null;
    }
    if (G.phase === 'attack' && p === a && G.sel.length && c.d.type === 'monster' && areaOf(c)) {
      if (G.sel.some(x => x.d.noSide) && (areaOf(c) === 'left' || areaOf(c) === 'right')) return null;
      return {kind: 'attack'};
    }
    return null;
  }

  async function tapCard(p, c) {
    const t = tapOptions(p, c);
    if (!t) return;
    if (t.kind === 'charge') {
      const chargeYes = await ask(p, 'このカードをチャージする？', [{label: 'はい', value: true}, {label: 'いいえ', value: false}], false, c);
      if (!chargeYes) return;
      remove(p.hand, c); p.gauge.push(c); hGaugeAdded(p); draw(p, 1);if(G.drawTriggers?.length)await flushEffectDraws();
      log(`${p.name}：チャージ＆ドロー`); fx('phase', PN.charge); await nextPhase(); return;
    }
    if (t.kind === 'hand') { const f = await ask(p, c.d.name, t.options, true, c); if (f) await f();
      G.sel = G.sel.filter(areaOf);  // 攻撃に選んでいたカードが、コールの入れ替えなどで場を離れたら外す
      return;
    }
    const title = `${c.d.name}${t.soul || ''}`;
    if (t.kind === 'field') {
      const f = await ask(p, title, t.options, true, c);
      if (f) {
        const opt = t.options.find(x => x.value === f);
        if (opt && opt.soul) await f();
        else if (opt) await useAbility(p, c, opt);
        else await useAbility(p, c, {run: f});
      }
      return;
    }
    if (t.kind === 'fieldCounter') {
      const f = await ask(p, c.d.name, [{label: c.d.fieldCounter.label, value: true}], true, c);
      if (f) await useAbility(p, c, c.d.fieldCounter);
      return;
    }
    if (t.kind === 'info') { await ask(p, title, [], true, c); return; }
    if (t.kind === 'attackAbility') {
      const opts = t.canSelect ? [{label: '攻撃に選ぶ', value: 'attack'}, ...t.options] : t.options;
      const f = await ask(p, c.d.name, opts, true, c);
      if (f === 'attack') {
        if (G.turnNo === 1) G.sel = [c]; else G.sel.push(c);
        return;
      }
      if (f) {
        const opt = t.options.find(x => x.value === f);
        if(opt?.soul)await f();else if (opt) await useAbility(p, c, opt);
        else await useAbility(p, c, {run: f});
      }
      return;
    }
    if (t.kind === 'select') {
      if (G.turnNo === 1) G.sel = [c]; else G.sel.push(c);
      return;
    }
    if (t.kind === 'deselect') { remove(G.sel, c); return; }
    if (t.kind === 'attack') { await attack([...G.sel], c); return; }
  }

  const findCard = uid => G.p.flatMap(p => [...p.hand, ...fieldCards(p),...p.drop.filter(c=>c.d.dropAct)]).find(c => c.uid === uid);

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
    if (a.t === 'customDeck') {
      const pr = pending[pi];
      if (!pr || pr.id !== a.id || pr.title !== '使うデッキを選ぶ' || !require('./custom-decks').valid(a.deck)) return;
      const {name, flag, buddy, cards} = a.deck;
      if (moves) moves.push({pi, a, ok: true, at: Date.now(), k: fingerprint(), title: pr.title, label: name});
      pending[pi] = null;
      pr.resolve(null, {name, flag, buddy, cards});
      return;
    }
    if (moves && a && a.t !== 'new') {
      const m = {pi, a: {...a}, ok: effective(pi, a), at: Date.now(), k: fingerprint()};
      // 答えた中身（質問の文面と選んだラベル）も残す。質問番号はコードを直すとずれるので、再生は文面で合わせられるようにする
      if (a.t === 'answer') {
        const pr = pending[pi];
        if (pr && pr.id === a.id && pr.labels[a.i] !== undefined) { m.title = pr.title; m.label = pr.labels[a.i]; }
      }
      moves.push(m);
    }
    if (a.t === 'undo') { undo(pi); return; }
    const idle = !busy && !pending[0] && !pending[1] && G.phase !== 'deck' && a.t !== 'new' && a.t !== 'chat';
    if (idle && keepIdle) {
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
    if (a.t === 'fighter' && G.phase === 'attack' && G.sel.length
      && (!foe(p).field.center || G.sel.every(hSneak))) run(() => attack([...G.sel], 'fighter'));
    if (a.t === 'card') { const c = findCard(a.uid); if (c) run(() => tapCard(p, c)); }
  }

  // ===== 画面に送る情報（相手の手札・山札の中身は送らない） =====
  // showSoul: 本人にだけ、ソウルの中身（「君はこのカードのソウルを見て」）を見せる
  // 思考用の盤面では、カードの変わらない情報（名前・種類・文章など）を写さず、カードの種類ごとの1つを prototype で共有する
  const statics = new Map();
  const staticOf = d => { let s = statics.get(d); if (!s) statics.set(d, s = {name: d.name, type: d.type, counter: !!d.counter, size: d.size, attr: d.attr, text: d.text, cost: d.cost, asMonster: !!d.asMonster, soulFaceDown: !!d.soulFaceDown, attackWithCenter: !!d.attackWithCenter, img: '', local: null}); return s; };
  function cardView(c, showSoul) {
    if (think) {
      const d = c.d, soulViews = showSoul ? c.soul.map(x => cardView(x)) : null, m = d.type === 'monster', it = d.type === 'item', ar = areaOf(c), au = ar && ar !== 'set' ? aura(c) : NOAURA;
      return {__proto__: staticOf(d), uid: c.uid, id: d.id, pow: m || it ? num(val(c, 'pow', au)) : null, crit: m || it ? val(c, 'crit', au) : null,
        def: m || d.asMonster ? val(c, 'def', au) : null, rest: c.rest, soul: c.soul.length, soulCards: soulViews && soulViews.map(x => x.name), soulViews, kw: kws(c, au)};
    }
    const d = c.d, soulViews = showSoul ? c.soul.map(x => cardView(x)) : null;
    return {uid: c.uid, id: d.id, name: d.name, type: d.type, counter: !!d.counter, size: d.size, attr: d.attr, text: d.text, cost: d.cost,
      pow: d.type === 'monster' || d.type === 'item' ? num(val(c, 'pow')) : null, crit: d.type === 'monster' || d.type === 'item' ? val(c, 'crit') : null,
      def: d.type === 'monster' || d.asMonster ? val(c, 'def') : null, asMonster: !!d.asMonster,
      rest: c.rest, soul: c.soul.length, soulCards: soulViews && soulViews.map(x => x.name), soulViews, kw: kws(c),
      // 「裏向きでソウルに入れる」カード（設置魔法の一部）は、盤面でもソウルを裏向きで重ねて見せる
      soulFaceDown: !!d.soulFaceDown,
      // 武器がセンターにモンスターがいても攻撃できるか（疾風剣 巻嵐など）。この能力を各所で読む
      attackWithCenter: !!d.attackWithCenter,
      img: OFFICIAL_IMG(d.id), local: d.local ? `/cardImages/${d.local}.png` : null};
  }
  // 旗は、そのワールドの標準的な旗カード（公式カードリストの画像）を出す。
  // キャラクターが描かれたデッキ用画像（p.local）は旗には使わない。
  const flagView = p => {
    if (think) return {uid: null, name: p.flag, type: 'flag', kw: [], attr: [], cost: {}, text: [], pow: null, crit: null, def: null, rest: false, soul: 0};
    const id = FLAG_CARD[p.flag] || (p.flagSet ? `${p.flagSet}/0017` : null);
    return {uid: null, id, name: p.flag, type: 'flag', counter: false, attr: [], kw: [], cost: {},
      text: [`■君は＜${p.flag}＞と＜ジェネリック＞のカードを使える。`], pow: null, crit: null, def: null, rest: false, soul: 0,
      img: id ? OFFICIAL_IMG(id) : '', local: null};
  };
  // 攻撃中は、攻撃側の攻撃力・打撃力と、受ける側の防御力を向かい合わせて見せる
  function battleView() {
    const b = G.battle;
    if (!b) return null;
    const atk = b.atk.filter(areaOf), t = b.target === 'fighter' ? null : b.target;
    const guard = b.target === 'fighter' && b.def.field.item && (b.def.field.item.d.asMonster || b.def.field.item.transformed) ? b.def.field.item : null;
    return {by: b.att.i, atk: atk.map(cardView), pow: num(atk.reduce((s, c) => s + val(c, 'pow'), 0)), crit: atk.reduce((s, c) => s + val(c, 'crit'), 0),
      target: t && areaOf(t) ? cardView(t) : null, fighter: b.target === 'fighter' ? b.def.name : null, def: t && areaOf(t) ? val(t, 'def') : null,
      guard: guard ? cardView(guard) : null, guardDef: guard ? num(val(guard, 'def')) : null,
      nullified: b.nullified};
  }
  // 選択肢が場にも手札にもないカード（ドロップ・デッキ・ソウルなど）なら、そのカードを画面に出す。無ければ null
  function promptCards(pr, pi) {
    const p = G.p[pi], seen = new Set([...G.p.flatMap(fieldCards), ...p.hand].map(c => c.uid));
    const souls = () => G.p.flatMap(q => fieldCards(q).flatMap(c => c.soul));
    const list = pr.opts.map(o => {
      if (o.card) return o.card;
      const t = o.target, v = o.value;
      if (t && t.gauge != null) return null;
      const c = v && v.d ? v : v && v.card && v.card.d ? v.card : t && t.uid != null ? souls().find(x => x.uid === t.uid) : null;
      return c && !seen.has(c.uid) ? cardView(c) : null;
    });
    return list.some(Boolean) ? list : null;
  }
  function view(pi) {
    const sideView = p => ({
      i: p.i, name: p.name, deckName: p.deckName, flag: p.flag, flagCard: flagView(p), life: p.life, deck: p.deck.length, gauge: p.gauge.length, handCount: p.hand.length,
      hand: p.i === pi ? p.hand.map(cardView) : null,
      deckRecipe: G.over && p.i === pi && p.startDeck ? p.startDeck.map(cardView) : null,
      drop: p.drop.map(c=>c.d.dropAct&&p.i===pi&&p===me()&&G.phase==='main'&&c.d.dropAct.can(p,c)?{...cardView(c),dropAction:c.d.dropAct.label}:cardView(c)), buddy: cardView(p.buddy), buddyCalled: p.buddyCalled,
      // 場のカードのソウルは表向きなので、どちらのプレイヤーからも中身を見られる。
      // 設置カードのソウルは裏向きなので、持ち主にだけ見せる（忍び巻物など）
      field: Object.fromEntries(Object.entries(p.field).map(([a, c]) => [a, c && cardView(c, true)])),
      sets: p.sets.map(c => cardView(c, p.i === pi)),
    });
    const pr = pending[pi];
    // ファイターの名前は、プレイヤーには「自分」「相手」、観戦者には「P1」「P2」と見せる
    const nameOf = i => pi === 0 || pi === 1 ? (i === pi ? '自分' : '相手') : `P${i + 1}`;
    const v = {
      me: pi, turn: G.turn, turnNo: G.turnNo, phase: G.phase, over: G.over && G.over.i, sel: G.sel.map(c => c.uid), sneak: G.sel.length > 0 && G.sel.every(hSneak),
      canAttack: canAttack(), canUndo: canUndo(pi), undoSeq, log: G.log.slice(0, 80), players: G.p.map(sideView),
      // 先読みの中の盤面だけに、勝率予測モデルの入力（相手の手札と、先攻か）を足す。画面に送る盤面には入れない
      ...(think && (pi === 0 || pi === 1) ? {foeHand: G.p[1 - pi].hand.map(c => c.d.name), isFirst: (G.turnNo % 2 === 1) === (G.turn === pi)} : {}),
      gaugePick: G.gaugePick && G.gaugePick.owner === pi ? G.gaugePick.cards.map(x => G.p[pi].gauge.indexOf(x)) : [],
      casting: G.casting.map(x => ({card: cardView(x.c), by: x.p.name, ability: !!x.ability, text: x.text || null})),
      battle: battleView(), fx: G.fx, greetings: GREETINGS,
      prompt: pr && {id: pr.id, title: pr.title, labels: pr.labels, targets: pr.targets, card: pr.card, cards: think ? null : promptCards(pr, pi), gaugeCost: pr.gaugeCost || null,
        pending: !!pr.pending, queue: pr.queue || null},
      waiting: !pr && pending[1 - pi] ? '相手が操作をしているよ。' : null,
    };
    // 思考用は使い捨てなので、JSON での丸ごとの写しを省き、名前の置き換えだけをする
    if (think) {
      const rep = s => typeof s === 'string' && s.includes('⟪') ? s.replace(/⟪P([01])⟫/g, (_, i) => nameOf(+i)) : s;
      for (const p of v.players) p.name = rep(p.name);
      for (const x of v.casting) { x.by = rep(x.by); x.text = rep(x.text); }
      if (v.battle && v.battle.fighter) v.battle.fighter = rep(v.battle.fighter);
      if (v.prompt) { v.prompt.title = rep(v.prompt.title); v.prompt.labels = v.prompt.labels.map(rep); }
      v.fx = v.fx.slice();
      return v;
    }
    return JSON.parse(JSON.stringify(v).replace(/⟪P([01])⟫/g, (_, i) => nameOf(+i)));
  }

  // 両者のデッキに入っているカードの種類と効果（bot.js が対戦相手の AI に渡す。枚数と並びは渡さない）
  const deckInfo = () => G.p.map(p => ({name: p.deckName, flag: p.flag, buddy: p.buddy.d.name, cards: [...new Set([...p.ids, p.buddy.id])].map(id => D[id])}));

  // ===== 思考用：状態の複製と読み込み（tools/search.js が「この手を打ったら盤面がどうなるか」を見るのに使う） =====
  // カード定義 d はこのエンジンの D に付け替える（効果の関数がエンジンごとの G を握っているので、共有すると元の試合を書き換えてしまう）。
  // それ以外（盤面・手札・山札・ゲージ・バトル）は全て複製する
  function cloneState(x, seen = new Map()) {
    if (x === null || typeof x !== 'object') return x;
    const hit = seen.get(x);
    if (hit !== undefined) return hit;
    if (Array.isArray(x)) {
      const n = x.length;
      if (n && typeof x[0] === 'string' && x.every(y => typeof y === 'string')) { const a = x.slice(); seen.set(x, a); return a; }
      const a = []; seen.set(x, a);
      for (let i = 0; i < n; i++) { const y = x[i]; a.push(y === null || typeof y !== 'object' ? y : cloneState(y, seen)); }
      return a;
    }
    if (x instanceof Set) {
      const s = new Set(); seen.set(x, s);
      for (const y of x) s.add(cloneState(y, seen));
      return s;
    }
    if (x.d && x.uid !== undefined && x.tm && x.bm && x.soul) {   // カード1枚（形が決まっているので速い道を通す）
      const o = {uid: x.uid, id: x.id, d: D[x.d.id] || x.d, owner: x.owner, rest: x.rest, soul: null, tm: null, bm: null};
      seen.set(x, o);
      const so = x.soul; if (so.length) o.soul = cloneState(so, seen); else o.soul = [];
      o.tm = plain(x.tm, seen); o.bm = plain(x.bm, seen);
      for (const k in x) if (!(k in CARD_KEYS)) { const y = x[k]; o[k] = y === null || typeof y !== 'object' ? y : cloneState(y, seen); }
      return o;
    }
    const o = {}; seen.set(x, o);
    for (const k of Object.keys(x)) {
      if (k === 'd') { o.d = x.copyTurn ? x.d : (x.d && D[x.d.id]) || x.d; continue; }
      const y = x[k]; o[k] = y === null || typeof y !== 'object' ? y : cloneState(y, seen);
    }
    return o;
  }
  const CARD_KEYS = {__proto__: null, uid: 1, id: 1, d: 1, owner: 1, rest: 1, soul: 1, tm: 1, bm: 1};
  function plain(x, seen) { const o = {}; for (const k in x) { const y = x[k]; o[k] = y === null || typeof y !== 'object' ? y : cloneState(y, seen); } return o; }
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

  // 「1手戻す」：このターンの中で自分が最後に操作を始めた時点の盤面に戻る（そのあいだの相手の応答も取り消す）。
  // ターンが変わると戻り先は消える（前のターンまでは戻らない）。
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
    replayLog: () => ({seed: G.seed0, saturday:G.saturday, botSeat, moves: moves ? moves.map(m => ({...m, a: {...m.a}})) : null}), get G() { return G; }, get busy() { return busy; }, pending, _: {D, mk, fingerprint, handOptions, counterOptions, canAttack, canUse, monsters, foe, fieldCards, me, destroy, leave, toZone, val, has, sizeOf, damage, attack, pay, discardHand, tapOptions, get timing() { return timing; }, set timing(v) { timing = v; }}};
}

module.exports = {createGame, DECKS, imgFile};
