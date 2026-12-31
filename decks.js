const $ = (s) => document.querySelector(s);
const main = $('main'),
    dialog = $('dialog');
async function load(path) {
    try {
        const response = await fetch(path);
        if (!response.ok) throw Error();
        return await response.json();
    } catch (error) {
        main.textContent = '読み込めませんでした。サーバーへの接続を確認して再読み込みしてください。';
        throw error;
    }
}
const { cards, samples, packs } = await load('/catalog');
const flags = cards.filter((c) => c.type === 'flag');
const pool = cards.filter((c) => c.type !== 'flag');
const byId = new Map(pool.map((c) => [c.engineNo, c]));
const get = (id) => byId.get(id);
const esc = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
const pic = (c) => !c.img ? `<div class="noimg">${esc(c.name)}</div>` : `<img loading="lazy" src="${c.img}" alt="${esc(c.name)}">`;
// 画像が無いカードは、名前だけの札にする
document.addEventListener(
    'error',
    (e) => {
        if (e.target.tagName !== 'IMG') return;
        const card = document.createElement('div');
        card.className = 'noimg';
        card.textContent = e.target.alt;
        e.target.replaceWith(card);
    },
    true,
);
const total = (d) => Object.values(d.cards).reduce((a, b) => a + b, 0);
const ready = (d) => d.buddy && total(d) >= 50;
const allowed = (c, f) => c.flags.includes(f);
// 弾の範囲。発売日が分からない無印PRと100以降のカードは、範囲を決めたら使えない
const inPack = (c, pack) => pack == null || (c.pack != null && c.pack <= pack);
const packName = (pack) => (pack == null ? 'すべての弾' : packs[pack].name.match(/「(.+?)(?:（[^「」]*）)?」/)?.[1] || packs[pack].name);
const outside = (x) => Object.keys(x.cards).filter((id) => !inPack(get(id), x.pack));
// 種類→サイズ→発売順にそろえる
const TYPES = { monster: 'モンスター', spell: '魔法', item: 'アイテム', impact: '必殺技' };
const order = Object.keys(TYPES);
pool.sort(
    (a, b) =>
        order.indexOf(a.type) - order.indexOf(b.type) ||
        (a.size ?? 0) - (b.size ?? 0) ||
        (a.pack ?? 99) - (b.pack ?? 99) ||
        a.engineNo.localeCompare(b.engineNo),
);
const rank = new Map(pool.map((c, i) => [c.engineNo, i]));
// 絞り込みと並べ替え。レアリティは低い順
const RARITIES = ['シークレット','PRカード', 'デッキ商品', '並', '上', 'レア', 'ガチレア', '超ガチレア', 'バディレア', '究極レア'];
const used = new Set(pool.map((c) => c.world));
const worlds = [...new Set([...flags.map((f) => f.name), ...used])].filter((w) => used.has(w));
const SORTS = {
    type: ['種類順', (c) => order.indexOf(c.type)],
    flag: ['フラッグ順', (c) => worlds.indexOf(c.world)],
    size: ['サイズ順', (c) => (c.type === 'monster' ? c.size : null)],
    rarity: ['レアリティ順', (c) => { const i = RARITIES.indexOf(c.rarity); return i < 0 ? null : i; }],
};
let desc = false;
const options = (list, first) => `<option value="">${first}</option>` + list.map(([v, t]) => `<option value="${v}">${t}</option>`).join('');
const stats = (c) => {
    if (c.type === 'monster') return `サイズ${c.size}　${c.pow}/${c.crit}/${c.def}`;
    if (c.type === 'item' && c.pow != null) return `アイテム　${c.pow}/${c.crit}`;
    return c.typeJp;
};
let { decks, version } = await load('/my-decks');
// 対戦画面のデッキ選びから来たときは、同じ遊び方（mode・coach）で戻る
const args = new URLSearchParams(location.search);
const matchUrl = (i) => {
    const q = new URLSearchParams();
    for (const k of ['mode', 'coach', 'test']) if (args.has(k)) q.set(k, args.get(k));
    if (i != null) q.set('deck', i);
    return (q.get('mode') === 'self' ? '/self.html' : '/') + (q.size ? '?' + q : '');
};
let d, index, before;
// カスタム枠：選んでいるカードと、カード一覧の＋−をカスタム枠に向けているか
let picked, toCustom;
const dirty = () => d && JSON.stringify(d) !== before;
window.addEventListener('beforeunload', (e) => { if (dirty()) e.preventDefault(); });
async function save(next, play) {
    try {
        const response = await fetch('/my-decks', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ version, decks: next }),
        });
        if (response.status === 409) return alert('別の画面で一覧が更新されました。再読み込みしてください。');
        if (response.status === 400) return alert('保存できないデッキが含まれています。内容を確認してください。');
        if (!response.ok) throw Error();
        ({ decks, version } = await response.json());
        if (dialog.open) dialog.close();
        if (play != null) {
            before = JSON.stringify(d);   // 保存したので、画面を離れるときの確認は出さない
            draft(null);
            location.href = matchUrl(play);
            return;
        }
        library();
    } catch {
        alert('保存できませんでした。接続を確認してください。');
    }
}
function button(action, label, cls = '') {
    return `<button data-do="${action}" class="${cls}">${label}</button>`;
}
// 組んでいる途中のデッキは、このブラウザに控えておく。保存前に読み込み直しても続きから組める
const DRAFT = 'deck-draft';
function draft(value) {
    try {
        if (value === undefined) return JSON.parse(localStorage.getItem(DRAFT));
        if (value) localStorage.setItem(DRAFT, JSON.stringify(value));
        else localStorage.removeItem(DRAFT);
    } catch {
        return null;
    }
}
// はい・いいえの確認
let answer;
function ask(text, yes) {
    dialog.innerHTML = `<p>${text}</p><nav>${button('close', 'やめる', 'grow')}${button('yes', yes, 'primary grow')}</nav>`;
    dialog.showModal();
    return new Promise((resolve) => {
        answer = resolve;
        dialog.addEventListener('close', () => resolve(false), { once: true });
    });
}
// 表紙。選んでいないか、選んだカードをデッキから外したら、バディを使う
const coverOf = (x) => (x.cover && (x.cards[x.cover] || x.cover === x.buddy) ? x.cover : x.buddy);
const numberIndex = new Map(cards.flatMap(c => c.numbers.map(no => [no,c])));
const markKey = 'deck-interests';
function readMarks() {
    try {
        const old = JSON.parse(localStorage.getItem(markKey));
        if (Array.isArray(old)) {
            const valid = old.filter(no => numberIndex.has(no));
            return {numbers:valid, changes:Object.fromEntries(valid.map(no => [no,true]))};
        }
        if (old && Array.isArray(old.numbers) && old.changes) return old;
    } catch {}
    return {numbers:[], changes:{}};
}
const saved = readMarks();
const isStatic = Boolean(window.BF_DECKS_READY);
const unique = numbers => [...new Map(numbers.filter(n => numberIndex.has(n)).map(n => [numberIndex.get(n), n])).values()];
let marks = unique(saved.numbers), syncing = false, offline = false;
function importTimer() {
    const raw = new URLSearchParams(location.hash.slice(1)).get('timer');
    if (raw === null) return false;
    saved.numbers = raw.split(',').filter(n => numberIndex.has(n));
    saved.changes = {};
    history.replaceState(null, '', location.pathname + location.search);
    return true;
}
function refreshMarks() {
    marks = unique(saved.numbers);
    try { localStorage.setItem(markKey, JSON.stringify(saved)); } catch {}
    const entry = $('.interest-entry button');
    if (entry) entry.textContent = '★ 気になったカード一覧　'+marks.length+'種類';
    if ($('#mark-status')) interests();
}
if (importTimer()) refreshMarks();
async function synchronize() {
    if (isStatic || syncing || document.hidden || dialog.open) return;
    syncing = true;
    const sent = {...saved.changes};
    try {
        const response = await fetch('/my-marks', {
            method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(sent),
            signal:AbortSignal.timeout(5000)
        });
        if (!response.ok) throw Error();
        const data = await response.json();
        const next = data.marks.filter(no => numberIndex.has(no) && saved.changes[no] !== false);
        for (const [no,on] of Object.entries(sent)) if (saved.changes[no] === on) delete saved.changes[no];
        const changed = offline || JSON.stringify(next)!==JSON.stringify(saved.numbers) || Object.keys(sent).length;
        offline = false;
        saved.numbers = next;
        if (changed) refreshMarks();
    } catch {
        if (!offline) { offline = true; refreshMarks(); }
    } finally { syncing = false; }
}
function forget(no) {
    const card = numberIndex.get(no);
    saved.numbers = saved.numbers.filter(n => {
        if (numberIndex.get(n) !== card) return true;
        saved.changes[n] = false;
        return false;
    });
    refreshMarks();
    synchronize();
}
function interests() {
    document.body.classList.remove('editing');
    const groups = new Map();
    for (const no of marks) {
        const c = numberIndex.get(no);
        const world = c.type === 'flag' ? 'フラッグ' : c.world;
        if (!groups.has(world)) groups.set(world, []);
        groups.get(world).push(`<article><div class="row">${pic(c)}<div><small>${esc(no)}　${esc(c.typeJp)}</small><h2>${esc(c.name)}</h2></div></div>
            <nav>${isStatic?'':button('forget:'+no,'外す')}${button('seed:'+no,'これでデッキを作る','primary')}</nav></article>`);
    }
    const statusText = isStatic
        ? 'TaskTimerで★を付けたカード。星の変更は次にアプリから開いたときに反映されます。'
        : (offline ? '同期を待っています。Macの対戦アプリで開くと自動で再接続します。' : 'TaskTimerで★を付けたカードが、同じWi-Fiで自動で届きます。');
    main.innerHTML = `<header>${button('back','‹ 一覧')}<h1>気になったカード一覧</h1></header>
        <p id="mark-status" role="status">${statusText}</p>
        ${!marks.length?'<p>まだカードがありません。</p>':[...groups].map(([world,items])=>`<h2>${esc(world)}</h2><div class="cards">${items.join('')}</div>`).join('')}`;
}
function seedDeck(i) {
    const c = numberIndex.get(i);
    const choices = c.type==='flag' ? [c.name] : [...c.flags].sort((a,b)=>Number(b===c.world)-Number(a===c.world));
    dialog.innerHTML = `<header><h2>これを使ってデッキを作る？</h2></header><p>${esc(c.name)}</p>
        <label>フラッグ <select id="seedFlag">${choices.map(f=>`<option>${esc(f)}</option>`).join('')}</select></label>
        <nav>${button('close','やめる')}${button('begin:'+i,'作る','primary')}</nav>`;
    dialog.showModal();
}
function syncLabel() {
    if (!window.BF_DECK_SYNC) return '';
    const s = window.BF_DECK_SYNC.status();
    if (!s.configured) return '自動保存';
    if (s.state === 'syncing') return '自動保存：同期中…';
    if (s.state === 'error') return '自動保存：要確認';
    if (s.dirty || s.state === 'offline') return '自動保存：待機中';
    return '自動保存：ON';
}
function syncDialog() {
    const s = window.BF_DECK_SYNC.status();
    const when = s.syncedAt ? new Date(s.syncedAt).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
    const info = !s.configured
        ? 'GitHub トークンを1回設定すると、デッキを保存するたびに非公開リポジトリ（PJ_buddyfight-app / decks ブランチ）へ自動で保存・同期します。'
        : `${s.message || '設定済み'}${when ? `（最終同期 ${when}）` : ''}`;
    dialog.innerHTML = `<header><h2>デッキの自動保存</h2></header>
        <p>${esc(info)}</p>
        <label>GitHub トークン<input id="syncToken" type="password" placeholder="${s.configured ? '変更するときだけ入力' : 'github_pat_...'}"></label>
        <p><small><a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">GitHubでトークンを作る</a>（対象: PJ_buddyfight-app / Contents: Read and write）</small></p>
        <nav>${button('close', '閉じる')}${s.configured ? button('sync-now', '今すぐ同期') + button('sync-clear', '解除') : ''}${button('sync-save', '保存して同期', 'primary')}</nav>`;
    dialog.showModal();
}
function library() {
    document.body.classList.remove('editing');
    d = null;
    draft(null);
    $('#toast').hidden = true;
    window.scrollTo(0, 0);
    main.innerHTML = `<header class="hero"><div><small>DECK LIBRARY</small><h1>自分のデッキ</h1></div>${button('new', '＋ 新規作成', 'primary')}</header>
    <nav class="library-actions"><a href="${matchUrl()}">‹ ${args.has('mode') ? 'デッキ選びへ' : '対戦メニューへ'}</a>
    ${decks.length ? button('export', '書き出す') : ''}${button('import', '読み込む')}${window.BF_DECK_SYNC ? button('sync', syncLabel()) : ''}
    <input type="file" id="backup" hidden accept=".json"></nav>
    <nav class="interest-entry">${button('interests', '★ 気になったカード一覧　'+marks.length+'種類')}</nav>
    <div class="cards">${decks.map((x, i) => box(x, i)).join('') || '<p>まだデッキがありません。新しく作るか、下のデッキをコピーできます。</p>'}</div>
    <h2>既存のデッキから作る</h2><div class="cards">${samples.map((x, i) => box(x, i, true)).join('')}</div>
`;
}
function box(x, i, sample = false) {
    return `<article><div class="row">${pic(get(coverOf(x)) || flags.find((f) => f.name === x.flag))}<div><small>${x.flag}</small><h2>${esc(x.name)}</h2>${total(x)}枚　<strong>${ready(x) ? '対戦可能' : '下書き'}</strong>${x.pack != null ? `<br><small>${packName(x.pack)}まで</small>` : ''}</div></div>
    <nav>${sample ? button('copy:' + i, 'コピーして編集') : button('edit:' + i, '編集') + button('delete:' + i, '削除') + (ready(x) ? button('play:' + i, '対戦へ', 'primary') : '')}</nav></article>`;
}
function choose() {
    document.body.classList.remove('editing');
    main.innerHTML = `<header>${button('back', '‹ 一覧')}<h1>フラッグを選ぶ</h1></header>
    <nav class="interest-entry">${button('interests','★ 気になったカード一覧　'+marks.length+'種類')}</nav>
    <div class="flags">${flags.map((f, i) => button('flag:' + i, pic(f) + f.name)).join('')}</div>`;
}
function edit(x, i = -1) {
    document.body.classList.add('editing');
    window.scrollTo(0, 0);
    index = i;
    d = structuredClone(x);
    d.custom ??= {};
    picked = null;
    toCustom = false;
    before = JSON.stringify(d);
    main.innerHTML = `<header>${button('exit', '‹ 一覧')}<h1 class="grow">${esc(d.name) || '新しいデッキ'}</h1>${button('save', '保存', 'primary')}</header>
    <section><div class="browse grow"><div id="into" hidden><strong>カスタム枠に入れるカード</strong>${button('custom-done', '終わる', 'primary')}</div><nav class="searchbar"><input type="search" placeholder="カード名・属性・効果" aria-label="検索"><small id="hits"></small>${button('toggle-filters', '絞込', 'filter-toggle')}<div class="sort"><select id="sort" aria-label="並べ替え">${Object.entries(SORTS).map(([v, [t]]) => `<option value="${v}">${t}</option>`).join('')}</select>${button('desc', '↑')}</div></nav>
    <div class="filters"><select id="world" aria-label="フラッグで絞り込む">${options(worlds.map((w) => [w, w]), 'フラッグ')}</select><select id="type" aria-label="種類で絞り込む">${options([['buddy', 'バディ候補'], ...Object.entries(TYPES)], '種類')}</select><select id="attr" aria-label="種族で絞り込む"><option value="">種族</option></select><select id="size" aria-label="サイズで絞り込む">${options([0, 1, 2, 3, 4].map((n) => [n, 'サイズ' + n]), 'サイズ')}</select><select id="rarity" aria-label="レアリティで絞り込む">${options([...RARITIES].reverse().map((r) => [r, r]), 'レアリティ')}</select>${button('packs', '', 'packbtn')}</div><div class="grid"></div></div>
    <aside><header><h2>デッキ内容　<strong id="sum"></strong></h2><small id="status"></small></header><div class="deck-meta"><select id="flag" aria-label="デッキのフラッグ">${flags.map((f) => `<option ${f.name === d.flag ? 'selected' : ''}>${f.name}</option>`).join('')}</select><div id="buddy"></div></div><div class="list"></div><div id="custom"><header><h3></h3>${button('custom-add', '＋ カードを選ぶ')}</header><div class="bench"></div><nav>${button('move-in', 'そのまま入れる', 'primary grow')}${button('custom-out', '枠から外す', 'grow')}${button('unpick', 'やめる')}</nav></div></aside></section>
    <nav class="mobile">${button('browse', 'カードを探す', 'active')}${button('contents', 'デッキ・バディ')}</nav>`;
    $('input[type=search]').oninput = filter;
    desc = false;
    for (const s of ['world', 'type', 'attr', 'size', 'rarity']) $('#' + s).onchange = filter;
    // レアリティは高い方から見たいので、選んだときは高い順で始める
    $('#sort').onchange = () => {
        desc = $('#sort').value === 'rarity';
        filter();
    };
    $('#flag').onchange = async (e) => {
        const flag = e.target.value;
        const remove = Object.keys({ ...d.cards, ...d.custom }).filter((id) => !allowed(get(id), flag));
        const clearBuddy = d.buddy && !allowed(get(d.buddy), flag);
        if ((remove.length || clearBuddy) && !(await ask('変更先で使えないカードとバディを外しますか？', '外して変更'))) {
            e.target.value = d.flag;
            return;
        }
        for (const id of remove) {
            delete d.cards[id];
            delete d.custom[id];
        }
        picked = null;
        if (clearBuddy) d.buddy = '';
        d.flag = flag;
        filter();
    };
    filter();
}
function clear() {
    for (const s of ['world', 'type', 'attr', 'size', 'rarity']) $('#' + s).value = '';
    $('input[type=search]').value = '';
}
function counter(id, custom = toCustom) {
    const c = custom ? 'custom-' : '';
    return `<div class="count" data-id="${id}" data-custom="${custom ? 1 : ''}">${button(c + 'minus:' + id, '−')}<span></span>${button(c + 'plus:' + id, '＋')}</div>`;
}
function art(c, rarity) {
    return button('detail:' + c.engineNo, pic({ ...c, img: c.arts[rarity] || c.img }) + `<span>${c.name}</span>`, 'art');
}
// デッキ内容の1枚。上の端を押すと1枚増え、下の端を押すと1枚減る。真ん中を押すと詳細
function copy(c) {
    const id = c.engineNo;
    return `<div class="copy ${c.type}${inPack(c, d.pack) ? '' : ' outside'}" data-id="${id}">${button('detail:' + id, pic(c), 'art')}${
        picked
            ? `<button data-do="swap:${id}" class="swap" aria-label="${esc(c.name)}と交換"${swapped(id) ? '' : ' disabled'}><span>⇄</span></button>`
            : button('add:' + id, '<span>＋</span>', full(id) ? 'edge full' : 'edge') + button('drop:' + id, '<span>−</span>', 'edge')
    }</div>`;
}
// カスタム枠の1枚。押すと選び、続けてデッキ内容の絵を押すと交換する
function bench(c, i) {
    const id = c.engineNo;
    return `<div class="copy ${c.type}${inPack(c, d.pack) ? '' : ' outside'}" data-id="${id}">${button('pick-custom:' + id, pic(c), id === picked && !i ? 'art chosen' : 'art')}</div>`;
}
const step = (list, id, by) => {
    const next = { ...list, [id]: (list[id] || 0) + by };
    if (!next[id]) delete next[id];
    return next;
};
// 「俺のバディ！」と、バディ4枚は一緒に入れられない
const clash = (cards) => cards[d.buddy] === 4 && Object.keys(cards).some((k) => get(k).limit === 1);
// 選んだカードをデッキに入れた後の中身。out があれば代わりにカスタム枠へ移す。入れられなければ null
function swapped(out) {
    if (out === picked) return null;
    let cards = step(d.cards, picked, 1);
    let custom = step(d.custom, picked, -1);
    if (out) [cards, custom] = [step(cards, out, -1), step(custom, out, 1)];
    return clash(cards) ? null : { cards, custom };
}
function filter() {
    const q = $('input[type=search]').value.trim().normalize('NFKC').toLowerCase();
    const world = $('#world').value;
    const type = $('#type').value;
    const rarity = $('#rarity').value;
    const size = $('#size').value;
    const attr = $('#attr').value;
    let found = pool.filter(
        (c) =>
            // フラッグを選んだときは、いまのデッキで使えないカードも見られる
            (world ? c.world === world : allowed(c, d.flag)) &&
            ( !rarity || Object.hasOwn(c.arts,rarity)) &&
            inPack(c, d.pack) &&
            (size === '' || (c.type === 'monster' && c.size === Number(size))) &&
            (!type || c.type === type || (type === 'buddy' && c.buddy)) &&
            [c.name, c.kana, c.attrs, c.text, c.numbers, c.engineNo]
                .join(' ')
                .normalize('NFKC')
                .toLowerCase()
                .includes(q),
    );
    // 種族は、ほかの条件に合うカードが持つものだけを、多い順に枚数つきで並べる
    const attrs = new Map(attr ? [[attr, 0]] : []);
    for (const c of found) for (const a of c.attrs) attrs.set(a, (attrs.get(a) || 0) + 1);
    $('#attr').innerHTML = options([...attrs].sort((a, b) => b[1] - a[1]).map(([a, n]) => [a, `${a}　${n}`]), '種族');
    $('#attr').value = attr;
    if (attr) found = found.filter((c) => c.attrs.includes(attr));
    // サイズやレアリティの無いカードは、どちら向きでも最後。同じ値どうしは元の順
    const key = SORTS[$('#sort').value][1];
    found.sort((a, b) => {
        const x = key(a),
            y = key(b);
        if (x == null || y == null) return (x == null) - (y == null);
        return desc ? y - x : x - y;
    });
    $('[data-do=desc]').textContent = desc ? '↓' : '↑';
    $('[data-do=desc]').ariaLabel = desc ? '降順' : '昇順';
    for (const s of document.querySelectorAll('.filters > select')) s.classList.toggle('on', s.value !== '');
    $('.packbtn').classList.toggle('on', d.pack != null);
    const activeFilters = [...document.querySelectorAll('.filters > select')].filter((s) => s.value !== '').length + (d.pack != null ? 1 : 0);
    const ft = $('.filter-toggle');
    if (ft) {
        ft.textContent = activeFilters ? `絞込(${activeFilters})` : '絞込';
        ft.classList.toggle('on', activeFilters > 0);
    }
    $('#hits').textContent = type === 'buddy' ? '画像からバディを指定' : found.length + '種類';
    $('.packbtn').textContent = packName(d.pack);
    $('.grid').innerHTML =
        found.map((c) => `<div class="tile ${c.type}${allowed(c, d.flag) ? '' : ' outside'}">${art(c, rarity)}<small>${allowed(c, d.flag) ? stats(c) : 'フラッグ違い'}</small>${counter(c.engineNo)}</div>`).join('') || `<p>該当なし</p>${button('reset', '絞り込みを外す')}`;
    $('.grid').scrollTop = 0;
    update();
}
function update() {
    const n = total(d);
    draft(dirty() ? { d, index, version } : null);   // 元の内容に戻したら、途中の控えも消す
    $('#sum').textContent = n + '枚';
    const extra = Object.keys(d.custom).sort((a, b) => rank.get(a) - rank.get(b));
    $('#custom').classList.toggle('picking', !!picked);
    $('#custom h3').textContent = picked ? '交換するカードをデッキから選ぶ' : `カスタム枠　${total({ cards: d.custom })}枚`;
    $('.bench').innerHTML = extra.flatMap((id) => Array.from({ length: d.custom[id] }, (_, i) => bench(get(id), i))).join('');
    $('[data-do=move-in]').disabled = !picked || !swapped();
    $('#into').hidden = !toCustom;
    $('.browse').classList.toggle('to-custom', toCustom);
    // スマホではデッキ内容が別のタブなので、カードを探す間も枚数が分かるようにする
    $('.mobile [data-do=contents]').textContent = `デッキ・バディ　${n}枚`;
    const over = outside(d).length;
    $('#status').textContent = over
        ? `範囲外のカード ${over}種類`
        : n < 50 ? 'あと' + (50 - n) + '枚' : d.buddy ? '対戦可能' : 'バディ未選択';
    $('#buddy').innerHTML = d.buddy
        ? `<strong>バディ</strong><div class="entry">${art(get(d.buddy))}</div>`
        : button('pick', 'バディを選ぶ');
    $('.list').innerHTML =
        order
            .map((type) => {
                const ids = Object.keys(d.cards)
                    .filter((id) => get(id).type === type)
                    .sort((a, b) => rank.get(a) - rank.get(b));
                if (!ids.length) return '';
                const sum = ids.reduce((n, id) => n + d.cards[id], 0);
                // 枚数は数字でなく、同じ絵を枚数分並べて見せる
                const copies = ids.map((id) => copy(get(id)).repeat(d.cards[id])).join('');
                return `<h3>${TYPES[type]}　${sum}枚</h3><div class="copies">${copies}</div>`;
            })
            .join('') || '<small>＋で山札に追加できます</small>';
    for (const el of document.querySelectorAll('.count')) {
        const id = el.dataset.id,
            custom = el.dataset.custom,
            n = (custom ? d.custom : d.cards)[id] || 0;
        el.children[0].disabled = !n;
        el.children[1].textContent = n;
        el.children[2].disabled = custom ? fullBoth(id) : full(id);
    }
}
// デッキとカスタム枠を合わせて、もう上限か
const fullBoth = (id) => !allowed(get(id), d.flag) || (d.cards[id] || 0) + (d.custom[id] || 0) >= (get(id).king && get(id).world !== d.flag ? 1 : get(id).limit);
// もう1枚入れられないか
function full(id) {
    const n = d.cards[id] || 0;
    const proxy = Object.keys(d.cards).some((k) => get(k).limit === 1);
    return (
        fullBoth(id) ||
        (n === 3 && id === d.buddy && proxy) ||
        (get(id).limit === 1 && d.cards[d.buddy] === 4)
    );
}
let toastTimer, undo;
function toast(id, text, back) {
    const el = $('#toast');
    el.innerHTML = `<span>${get(id).name}　${text}</span>${back ? button(back + ':' + id, '元に戻す') : ''}${button('detail:' + id, '詳細')}`;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (el.hidden = true), 5000);
}
// 保存。デッキ名と表紙のカードを決める
let cover;
function saving() {
    const ids = Object.keys(d.cards).sort((a, b) => rank.get(a) - rank.get(b));
    if (d.buddy && !d.cards[d.buddy]) ids.unshift(d.buddy);
    cover = coverOf(d) || ids[0] || '';
    dialog.innerHTML = `<header><h2>デッキを保存</h2>${button('close', '閉じる')}</header><h3>デッキ名</h3><input id="name" maxlength="32" aria-label="デッキ名" value="${esc(d.name)}">${
        ids.length ? `<h3>表紙のカード</h3><div class="copies covers">${ids.map((id) => `<div class="copy ${get(id).type}">${button('cover:' + id, pic(get(id)), id === cover ? 'art chosen' : 'art')}</div>`).join('')}</div>` : ''
    }<nav>${button('commit', '保存', ready(d) && !outside(d).length ? 'grow' : 'primary grow')}${ready(d) && !outside(d).length ? button('commit:play', '保存して対戦へ', 'primary grow') : ''}</nav>`;
    dialog.showModal();
    $('#name').onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) commit(); };
    if (!d.name) $('#name').focus();
}
function commit(play) {
    const name = $('#name').value.trim();
    if (!name) {
        $('#name').focus();
        return alert('デッキ名を入力してください。');
    }
    const next = { ...d, name, cover };
    const at = index < 0 ? decks.length : index;
    return save(index < 0 ? [...decks, next] : decks.map((x, i) => (i === index ? next : x)), play ? at : null);
}
function choosePack() {
    dialog.innerHTML = `<header><h2>どの弾まで使う？</h2>${button('close', '閉じる')}</header>${button('pack:', 'すべての弾', d.pack == null ? 'active' : '')}<div class="packs">${packs
        .map((p, i) => button('pack:' + i, (p.cover ? `<img src="${p.cover}" alt="">` : '') + `<span>${packName(i)}</span><small>${p.date.slice(0, 7).replace('-', '年')}月</small>`, d.pack === i ? 'active' : d.pack != null && i < d.pack ? 'within' : ''))
        .join('')}</div>`;
    dialog.showModal();
}
function detail(id) {
    const c = get(id);
    dialog.innerHTML = `<header><h2>${c.name}</h2>${button('close', '閉じる')}</header>${pic(c)}<small>${stats(c)}<br>${c.attrs.join(' / ')}</small><p>${c.text.join('<br>')}</p><h3>デッキ</h3>${counter(id, false)}<h3>カスタム枠</h3>${counter(id, true)}${c.buddy && allowed(c, d.flag) ? button('buddy:' + id, 'バディにする', 'primary') : ''}`;
    dialog.showModal();
    update();
}
document.onclick = async (e) => {
    const b = e.target.closest('[data-do]');
    if (!b) return;
    const [a, id] = b.dataset.do.split(':');
    switch (a) {
        case 'interests': interests(); return synchronize();
        case 'forget': return forget(id);
        case 'seed': return seedDeck(id);
        case 'begin': {
            const c = numberIndex.get(id), flag = $('#seedFlag').value;
            dialog.close();
            edit({flag,name:'',buddy:'',cards:c.type==='flag'?{}:{[c.engineNo]:1},pack:null});
            before='';
            update();
            return;
        }
        case 'export': {
            const link = document.createElement('a');
            link.href = URL.createObjectURL(new Blob([JSON.stringify({ decks })], { type: 'application/json' }));
            link.download = 'バディファイトのデッキ.json';
            link.click();
            setTimeout(() => URL.revokeObjectURL(link.href), 1000);
            return;
        }
        case 'import': {
            const input = $('#backup');
            input.value = '';
            input.onchange = async () => {
                if (!input.files[0]) return;
                try {
                    const { decks: incoming } = JSON.parse(await input.files[0].text());
                    if (!Array.isArray(incoming) || !incoming.length) throw Error();
                    if (await ask(incoming.length + '件のデッキを一覧に追加しますか？', '追加する'))
                        await save(decks.concat(incoming));
                } catch {
                    alert('デッキを書き出したJSONファイルを選んでください。');
                }
            };
            return input.click();
        }
        case 'sync':
            return syncDialog();
        case 'sync-save': {
            const v = $('#syncToken')?.value.trim();
            dialog.close();
            if (v) await window.BF_DECK_SYNC.setToken(v);
            else await window.BF_DECK_SYNC.sync();
            return;
        }
        case 'sync-now':
            dialog.close();
            return window.BF_DECK_SYNC.sync();
        case 'sync-clear':
            dialog.close();
            return window.BF_DECK_SYNC.setToken('');
        case 'new':
            return choose();
        case 'exit':
            if (!dirty() || (await ask('保存せずに一覧に戻りますか？', '保存しないで戻る'))) library();
            return;
        case 'back':
            return library();
        case 'flag':
            return edit({ flag: flags[id].name, name: '', buddy: '', cards: {}, pack: null });
        case 'copy':
            return edit({ ...samples[id], name: samples[id].name + 'のコピー', pack: null });
        case 'edit':
            return edit(decks[id], Number(id));
        case 'delete':
            if (await ask(`「${esc(decks[id].name)}」を削除しますか？`, '削除')) {
                return save(decks.filter((_, i) => i !== Number(id)));
            }
            return;
        case 'save':
            return saving();
        case 'cover':
            cover = id;
            for (const x of dialog.querySelectorAll('.covers .art')) x.classList.toggle('chosen', x === b);
            return;
        case 'commit':
            return commit(id === 'play');
        case 'yes':
            answer(true);
            return dialog.close();
        case 'play':
            location.href = matchUrl(id);
            return;
        case 'desc':
            desc = !desc;
            return filter();
        case 'toggle-filters':
            $('.browse')?.classList.toggle('filters-open');
            return;
        case 'reset':
            clear();
            d.pack = null;
            return filter();
        case 'packs':
            return choosePack();
        case 'pack':
            d.pack = id === '' ? null : Number(id);
            dialog.close();
            return filter();
        case 'detail':
            $('#toast').hidden = true;
            return detail(id);
        case 'buddy':
            if (d.cards[id] === 4 && Object.keys(d.cards).some((k) => get(k).limit === 1))
                return alert('「俺のバディ！」を使う場合、バディは山札に3枚までです。');
            d.buddy = id;
            update();
            dialog.close();
            return;
        case 'close':
            dialog.close();
            dialog.replaceChildren();
            return;
        case 'pick':
            clear();
            $('#type').value = 'buddy';
            filter();
        // スマホでは候補を表示したカード一覧に戻す
        case 'browse':
        case 'contents':
            $('section').classList.toggle('contents', a === 'contents');
            for (const btn of $('.mobile').children)
                btn.classList.toggle('active', btn.dataset.do === (a === 'contents' ? a : 'browse'));
            return;
        case 'custom-add':
        case 'custom-done':
            $('#toast').hidden = true;
            toCustom = a === 'custom-add';
            picked = null;
            filter();
            // スマホでは、カード一覧とデッキ内容を行き来する
            return $(`.mobile [data-do=${toCustom ? 'browse' : 'contents'}]`).click();
        case 'custom-plus':
        case 'custom-minus':
            $('#toast').hidden = true;
            d.custom = step(d.custom, id, a === 'custom-plus' ? 1 : -1);
            if (!d.custom[picked]) picked = null;
            return update();
        case 'pick-custom':
            $('#toast').hidden = true;
            picked = picked === id ? null : id;
            return update();
        case 'unpick':
            picked = null;
            return update();
        case 'custom-out':
        case 'move-in':
        case 'swap': {
            const card = picked;
            undo = { cards: d.cards, custom: d.custom };
            Object.assign(d, a === 'custom-out' ? { custom: step(d.custom, card, -1) } : swapped(id));
            if (!d.custom[card]) picked = null;   // まだ残っていれば、続けて交換できる
            update();
            return toast(card, a === 'swap' ? `⇄　${get(id).name}` : a === 'move-in' ? 'デッキに入れました' : 'カスタム枠から外しました', 'undo');
        }
        case 'undo':
            Object.assign(d, undo);
            picked = null;
            $('#toast').hidden = true;
            return update();
        case 'plus':
        case 'minus':
        case 'add':
        case 'drop':
            $('#toast').hidden = true;
            if (a === 'add' && full(id)) return toast(id, 'これ以上入れられません');
            d.cards = step(d.cards, id, a === 'plus' || a === 'add' ? 1 : -1);
            update();
            if (a === 'add') toast(id, '1枚増やしました', 'minus');
            if (a === 'drop') toast(id, '1枚減らしました', 'plus');
    }
};
document.oncontextmenu = (e) => {
    const card = e.target.closest('.copy[data-id]');
    if (!card) return;
    e.preventDefault();
    $('#toast').hidden = true;
    detail(card.dataset.id);
};
const left = draft();
// 対戦画面から来たら、指定の画面をすぐ開く。edit: 自分のデッキを直す、copy: 用意されたデッキをコピーして直す、new: 新しく作る
const want = decks[args.get('edit')] ? Number(args.get('edit')) : -1;
const from = samples[args.get('copy')];
const usable = left?.d && flags.some((f) => f.name === left.d.flag) && Object.keys({ ...left.d.cards, ...left.d.custom }).every(get) && (!left.d.buddy || get(left.d.buddy));
const direct = want >= 0 || from || args.has('new') || args.has('stars');
const same = want >= 0 && left?.index === want && left.version === version;
if (usable && (!direct || same || !(await ask(`保存していないデッキ「${esc(left.d.name) || '新しいデッキ'}」が残っています。消して、選んだ方を開きますか？`, '消して開く')))) {
    // 控えの後に一覧が変わっていたら、どのデッキの続きか分からないので新しいデッキにする
    edit(left.d, left.version === version ? left.index : -1);
    before = '';
    update();
} else if (want >= 0) edit(decks[want], want);
else if (from) edit({ ...from, name: from.name + 'のコピー', pack: null });
else if (args.has('new')) choose();
else if (args.has('stars')) interests();
else library();

window.addEventListener('bf:decks-synced', async (e) => {
    const btn = $('[data-do="sync"]');
    if (btn) btn.textContent = syncLabel();
    if (!e.detail?.updated) return;
    ({ decks, version } = await load('/my-decks'));
    if (!d && !$('#mark-status')) library();
});
window.addEventListener('hashchange', () => {
    if (!importTimer()) return;
    refreshMarks();
    if (!d) interests();
});
if (!isStatic) {
    synchronize();
    document.addEventListener('visibilitychange', synchronize);
    window.addEventListener('focus', synchronize);
    setInterval(() => {
        if ($('#mark-status') || $('.interest-entry') || Object.keys(saved.changes).length) synchronize();
    }, 4000);
}
