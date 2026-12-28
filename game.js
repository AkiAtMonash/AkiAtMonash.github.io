// 画面は描くだけ。ルールの判断はすべてサーバー（engine.js）が行い、選択肢を prompt で送ってくる。
// 左右に2つ並べる画面（self.html）では、どちらの席かを URL の seat で指定してつなぐ
const SEAT = new URLSearchParams(location.search).get('seat');
const REVIEW_URL = new URLSearchParams(location.search).get('review') || (document.documentElement.dataset.reviewMode ? '1' : null);
const IN_PANE = SEAT === '0' || SEAT === '1';   // 左右に並べた片側の画面
const socket = (REVIEW_URL || typeof io === 'undefined')
    ? {emit() {}, on() {}, disconnect() {}, io: {on() {}}}
    : (IN_PANE ? io({query: {seat: SEAT}}) : io());
const $ = id => document.getElementById(id);
let S = null;

const PHASE = {deck: 'デッキ選択', charge: 'チャージ＆ドロー', main: 'メインフェイズ', attack: 'アタックフェイズ', final: 'ファイナルフェイズ'};
const NEXT = {charge: 'チャージしない', main: 'アタックフェイズへ', attack: 'ファイナルフェイズへ', final: 'ターン終了'};
const TYPE = {monster: 'モンスター', spell: '魔法', item: 'アイテム', impact: '必殺技', flag: 'フラッグ'};

const act = a => socket.emit('act', a);
// 振り返り（?review=1 / ?review=/review/index.json / ?review=/review/state-011.json）は review.js が盤面を切り替える。サーバーにはつながない
window.BF_REVIEW_HOST = {
    setState(s) {
        S = s;
        document.body.classList.add('review-mode');
        const bar = $('prompt-bar');
        if (bar) bar.dataset.id = '';
        render();
    },
    getState: () => S,
};
if (REVIEW_URL) {
    socket.disconnect();
} else socket.on('state', s => { S = s; render(); });
// サーバーを再起動すると演出や質問の番号が0から数え直しになり、開いたままの画面では出なくなる。つなぎ直したら読み直す
socket.io.on('reconnect', () => location.reload());

// 最初の画面で「ボットと対戦」か「自分で両方打つ」を選ぶ。遊び方が違うとサーバーそのものが別なので、
// 選んだほうのサーバーへ移る（自分用のサーバーは、止まっていれば /ensure/self で立ててもらう）。
// ボット対戦を選んだときは、そのあと「コーチングで見る（相手の手札も見える）」かどうかも聞く。
// ?mode=bot / ?mode=self で来た画面は、選び終わったものとして閉じる。再読み込みするとまた選べる。
// 左右に並べた片側の画面（?seat=0/1）も、選び終わったものとして扱う（読み直すたびに質問が出ないように）
const selectedDeck = new URLSearchParams(location.search).get('deck');
const matchParams = new URLSearchParams();
if (selectedDeck !== null) matchParams.set('deck', selectedDeck);
if (new URLSearchParams(location.search).get('test') === '1') matchParams.set('test', '1');
const deckQuery = matchParams.size ? '?' + matchParams : '';
const MODE_QUERY = new URLSearchParams(location.search).get('mode');
let modePicked = REVIEW_URL || MODE_QUERY || (IN_PANE ? 'self' : '');
let autoFor = null, restarted = false;
let modeStep = modePicked ? 2 : 0;   // 0: 遊び方 1: ボット戦の見え方 2: 決まった
if (MODE_QUERY) {
    // mode だけ消す（coach=1 は残す。画面の作りがコーチング用に変わるため）
    const rest = new URLSearchParams(location.search);
    rest.delete('mode');
    const q = rest.toString();
    history.replaceState(null, '', location.pathname + (q ? '?' + q : ''));
}
const sameHost = port => `${location.protocol}//${location.hostname}:${port}/`;
async function pickMode(m) {
    if (!S) return;
    // 「自分で両方打つ」は、1つのタブに左右2つのプレイ画面を並べる（self.html）
    if (m === 'self') {
        if (S.mode !== 'self') {
            try {
                const r = await fetch('/ensure/self', {method: 'POST'});
                const j = await r.json();
                if (!j.ok) throw new Error(j.error || 'サーバーが起動しませんでした');
            } catch (e) {
                $('mode-note').textContent = `自分で両方打つサーバーを用意できませんでした：${e.message || e}`;
                return;
            }
            location.href = sameHost(S.ports.self) + 'self.html' + deckQuery;
            return;
        }
        location.href = '/self.html' + deckQuery;
        return;
    }
    if (S.mode === m) {
        if (modeStep === 0 && S.mode === 'bot' && !S.coach) { modeStep = 1; render(); return; }  // 次にコーチングかを聞く
        modePicked = m; render(); return;
    }
    location.href = sameHost(S.ports[m]) + '?mode=' + m + deckQuery.replace('?', '&');
}
function renderModeChoice() {
    const box = $('mode-choice');
    if (!box) return;
    // 決着したままの試合に、使うデッキを決めて戻ってきたら、結果画面を挟まず次の試合を始める
    if (useDeck !== null && S && S.over !== null && (S.me === 0 || S.me === 1) && !restarted) {
        restarted = true;
        act({t: 'new'});
    }
    // 使うデッキを決めて来たときは、遊び方が決まったところでそのデッキを使う
    if (useDeck !== null && modePicked && S && S.prompt && S.prompt.title === '使うデッキを選ぶ' && S.prompt.id !== autoFor) {
        autoFor = S.prompt.id;
        $('prompt-bar').dataset.id = '';
        showPrompt(S.prompt);
    }
    // 席が決まっている人（1P）だけに、試合が始まる前の盤面で聞く
    const show = !!S && S.me === 0 && S.phase === 'deck' && S.over === null && !modePicked && modeStep < 2;
    box.classList.toggle('active', show);
    if (!show) return;
    const box2 = $('mode-buttons'), note = $('mode-note');
    box2.innerHTML = '';
    const add = (t, f, cls = '') => {
        const x = document.createElement('button');
        x.textContent = t; x.className = cls; x.onclick = f;
        box2.append(x);
    };
    if (S.mode === 'bot' && modeStep === 1) {
        note.textContent = 'コーチングは、相手の手札を見ながら打てる。見ながら打った試合は真似の学習には使わない。';
        add('コーチングで見る', () => { location.href = location.pathname + '?mode=bot&coach=1' + deckQuery.replace('?', '&'); });
        add('ふつうに対戦', () => { modePicked = 'bot'; render(); }, 'primary');
        add('戻る', () => { modeStep = 0; render(); });
        return;
    }
    note.textContent = S.mode === 'bot' ? 'いまはボット対戦のサーバー' : 'いまは自分で両方打つサーバー';
    add('ボットと対戦', () => pickMode('bot'), S.mode === 'bot' ? 'primary' : '');
    add('自分で両方打つ', () => pickMode('self'), S.mode === 'self' ? 'primary' : '');
}

// いまの質問で、盤面のどのカード・置き場をタップすれば答えになるか（キー → 選択肢の番号）
let T = new Map();
// 対抗を決めるときに、演出と質問の帯をどけて盤面を見られるようにする。質問はサーバーが待ったままなので、答えは送られない
let peeking = false, handUp = false;
let autoGaugeLeft = 0, autoGaugePromptId = null;
const setPeeking = v => {
    if (peeking === v) return;
    peeking = v;
    document.body.classList.toggle('peeking', v);
    render();   // ヘッダーの「戻る」アイコンの出し入れも一緒に描き直す
};
const setHandUp = v => {
    handUp = v;
    document.body.classList.toggle('hand-up', v);
    for (const b of document.querySelectorAll('.hand-toggle')) b.textContent = v ? '手札を戻す' : '手札を広げる';
};
function handToggle() {
    const b = document.createElement('button');
    b.className = 'hand-toggle';
    b.textContent = handUp ? '手札を戻す' : '手札を広げる';
    b.onclick = () => setHandUp(!handUp);
    return b;
}
// ゲージのポップアップは、外側をタップしても閉じる（キャンセルできる質問のときだけボタンがある）
$('gauge-pop').onclick = e => { if (e.target === e.currentTarget) { const b = e.currentTarget.querySelector('button'); if (b) b.click(); } };
// 盤面を見ている間は、光っている対象をタップしても答えを送らない（見るだけにする）
const answer = i => { if (!peeking) act({t: 'answer', id: S.prompt.id, i}); };
const areaKey = (owner, area) => `a${owner}:${area}`;
const gaugeKey = (owner, k) => `g${owner}:${k}`;  // ゲージは裏向きなので、上から何枚目かで選ぶ
function buildTargets() {
    T = new Map();
    if (S.prompt && S.prompt.cards && !REVIEW_URL) S.prompt.cards.forEach((c, i) => c && T.set(`u${c.uid}`, i));
    if (S.prompt && S.prompt.targets) S.prompt.targets.forEach((t, i) => t && T.set(t.uid != null ? `u${t.uid}` : t.gauge != null ? gaugeKey(t.owner, t.gauge) : areaKey(t.owner, t.area), i));
}

// 画面に見えていて、タップして選べるカード（場のカードと自分の手札）の uid
function shownUids() {
    const mine = S.players[S.me];
    return new Set([...S.players.flatMap(p => [...Object.values(p.field), ...p.sets]), ...((mine && mine.hand) || [])].filter(Boolean).map(c => c.uid));
}
// いまの質問で、カード c を選ぶ選択肢の番号（同じカードに能力が2つあるときは2つ）
function optionsOf(c) {
    const pr = S.prompt;
    if (REVIEW_URL || peeking || !pr || !pr.targets || c.uid == null) return [];
    return pr.labels.map((l, i) => i).filter(i => (pr.targets[i] && pr.targets[i].uid === c.uid) || (pr.cards && pr.cards[i] && pr.cards[i].uid === c.uid));
}
// 選ぶボタンの文字。カードを選ぶだけなら「これを選ぶ」、能力や移動先を選ぶならその名前
function pickLabel(c, i) {
    const l = S.prompt.labels[i], rest = l.startsWith(c.name) ? l.slice(c.name.length) : '';
    if (/^(：| を)/.test(rest)) return rest.replace(/^(：| を)/, '');
    return !l.includes(c.name) || /《.*》.*(装備|使う)/.test(l) ? l : 'これを選ぶ';
}
// カードや置き場をタップして選ぶ質問か。このあいだは、真ん中の演出（使ったカード・効果文・対決）と攻撃の矢印をどけて盤面を見せる
function boardPick(pr) {
    if (REVIEW_URL || !pr || !pr.targets) return false;
    const seen = shownUids();
    return !!pr.cards || pr.targets.some(t => t && (t.area != null || seen.has(t.uid)));
}

// ===== カード =====
// showKw: 場に置いたカードは、『貫通』などのキーワード能力を数値の上に出す
function cardEl(c, {onTap, noZoom, showKw, noPick} = {}) {
    const e = document.createElement('div');
    // 選んでいるカード（攻撃に選んだカード、いま選択肢を出しているカード）は3DS版と同じく黄色い枠で光らせる
    const picked = c.uid != null && (S.sel.includes(c.uid) || (S.prompt && S.prompt.card && S.prompt.card.uid === c.uid));
    const targetable = !noPick && c.uid != null && T.has(`u${c.uid}`) && !peeking;
    e.className = `card ${c.type}${c.rest ? ' rested' : ''}${picked ? ' selected' : ''}${targetable ? ' targetable' : ''}`;
    if (c.uid != null) e.dataset.uid = c.uid;  // カードの動き（moves）で、描き直す前と後の同じカードを見つけるため
    const img = document.createElement('img');
    img.alt = c.name;
    const src = c.img || c.local;  // 日本語版の画像がなければ英語版、どちらもなければ文字で出す
    if (src) img.src = src; else e.classList.add('text-only');
    // 日本語版の画像が読めないときは、元のシミュレーターの英語版画像、それもなければ文字で出す
    img.onerror = () => { if (c.local && img.src.indexOf(c.local) === -1) img.src = c.local; else { img.remove(); e.classList.add('text-only'); } };
    // 日本語版の必殺技は横長の画像（英語版は縦長）。横長なら縦の枠に合わせて回す
    img.onload = () => e.classList.toggle('landscape', img.naturalWidth > img.naturalHeight);
    if (src) e.append(img);
    const name = document.createElement('span');
    name.className = 'card-name';
    name.textContent = c.name;
    e.append(name);
    // 数字の出し方。場のカードは3DS版と同じく、形の違うバッジで出す
    // （攻撃力＝赤い炎、打撃力＝黄色い丸、防御力＝青い盾）。手札と山札は今までどおり細い文字の行で出す
    const foot = document.createElement('div');
    foot.className = 'card-foot';
    const badge = (cls, v) => { const s = document.createElement('span'); s.className = `badge ${cls}`; s.textContent = v; return s; };
    if (showKw) {
        e.classList.add('on-field');
        if (c.kw && c.kw.length) {
            const kw = document.createElement('span');
            kw.className = 'card-kw card-kw-top';
            kw.textContent = c.kw.join(' ');
            e.append(kw);
        }
        if (c.pow !== null) {
            // 3DS版と同じく、数字はカードの枠の外の下に並べる（攻撃力・打撃力・防御力の順）
            const badges = document.createElement('div');
            badges.className = 'stat-badges';
            badges.append(badge('pow', c.pow), badge('crit', c.crit));
            if (c.def !== null) badges.append(badge('def', c.def));
            e.append(badges);
        }
    } else {
        if (c.kw && c.kw.length) {
            const kw = document.createElement('span');
            kw.className = 'card-kw';
            kw.textContent = c.kw.join(' ');
            foot.append(kw);
        }
        if (c.pow !== null) {
            const st = document.createElement('span');
            st.className = 'card-stat';
            const part = (cls, v) => { const s = document.createElement('span'); s.className = cls; s.textContent = v; return s; };
            // 細いカードでは「/」のところでだけ折り返す（数字の途中では切らない）
            const sep = () => [document.createTextNode('/'), document.createElement('wbr')];
            st.append(part('stat-pow', c.pow), ...sep(), part('stat-crit', c.crit));
            if (c.def !== null) st.append(...sep(), part('stat-def', c.def));
            foot.append(st);
        }
        if (foot.childNodes.length) e.append(foot);
    }
    if (c.soul) {
        const so = document.createElement('span');
        so.className = 'card-soul';
        so.textContent = `ソウル${c.soul}`;
        // 中身を見るのはカードのアップ（ポップアップ）の「ソウルを見る」から。
        // 帯そのものは押せるようにしない（モンスターを選ぶタップとぶつかるため）
        e.append(so);
    }
    e.onmouseenter = () => hoverPreview(c, e);
    e.onmouseleave = hidePreview;
    // タップするとカードをアップで見せる。自分の使えるカードなら、サーバーから選択肢が届いてアップの下に並ぶ。
    // 攻撃するカードや攻撃先を選ぶタップ、光っている対象を選ぶタップでは、アップにしない
    e.onclick = () => {
        showPreview(c);
        if (REVIEW_URL) { if (!noZoom) openZoom(c); return; }
        // カードを選ぶ質問では、アップで効果やソウルを確かめてから「これを選ぶ」で決める
        if (targetable) openZoom(c);
        else if (noZoom) { if (onTap) onTap(c); }
        else { openZoom(c); if (onTap) switchTo(c, onTap); }
    };
    return e;
}
const backEl = () => { const e = document.createElement('div'); e.className = 'card face-down'; return e; };
// 装備したアイテムはフラッグの上に少しずらして重ねる
function flagStack(flagEl, itemEl) {
    const st = document.createElement('div');
    st.className = 'flag-stack';
    st.append(flagEl);
    if (itemEl) { itemEl.classList.add('on-flag'); st.append(itemEl); }
    return st;
}
// 【設置】した魔法（ミッションカード）は、レフトの手前の「設置」の置き場に並べる
function setRow(cards, opts) {
    const r = document.createElement('div');
    r.className = 'set-row';
    r.style.setProperty('--n', cards.length);  // 横向きのスマホで、枚数に合わせて重ねる幅を決める
    for (const c of cards) r.append(placed(c, opts));
    return r;
}
// ゲージを払うときは、選べるゲージを光らせてタップで選ぶ。選んだゲージは黄色い枠
function gaugeStack(n, owner) {
    const g = document.createElement('div');
    g.className = 'gauge-stack';
    g.style.setProperty('--n', n);
    for (let k = 0; k < n; k++) {
        const b = backEl(), key = gaugeKey(owner, k);
        b.style.setProperty('--i', k);
        if (T.has(key) && !peeking) { b.classList.add('targetable'); b.onclick = e => { e.stopPropagation(); answer(T.get(key)); }; }
        if (owner === S.me && S.gaugePick.includes(k)) b.classList.add('gauge-picked');
        g.append(b);
    }
    return g;
}

// ゲージを払うときは、盤面のゲージゾーンをそのまま大きくしたものを画面の中央に出す。
// 盤面と同じ gaugeStack を拡大して描くので、並び・重なり・上からの順番は変わらない（押す場所の感覚も同じ）。
// 払う枚数とゲージの枚数が同じときは選ぶものが無いので、この画面は出さない（今と同じく帯で決める）。
const gaugePickPrompt = pr => pr && pr.targets && pr.targets.some(t => t && t.gauge != null) ? pr : null;
function hideGaugePop() {
    const el = $('gauge-pop');
    if (!el) return;
    el.classList.remove('active');
    if (el.dataset.key) { el.dataset.key = ''; el.innerHTML = ''; }
}
function showGaugePop(pr) {
    const el = $('gauge-pop');
    if (!el) return;
    const target = pr.targets.find(t => t && t.gauge != null);
    const owner = target.owner, n = S.players[owner].gauge;
    const chosen = owner === S.me ? S.gaugePick.length : 0;
    // 払う枚数はサーバーから来る（古いサーバーでも動くよう、タイトルの「2枚払う」からも読めるようにする）
    const cost = pr.gaugeCost ?? +((/(\d+)枚払う/.exec(pr.title || '') || [])[1] || n);
    const left = Math.max(0, cost - chosen);
    const key = `${pr.id}:${chosen}:${n}`;
    el.classList.add('active');
    if (el.dataset.key === key) return;
    el.dataset.key = key;
    el.innerHTML = '';
    zoomCard = null;  // アップで開いていたカードが上に重ならないようにする

    const box = document.createElement('div');
    box.className = 'gauge-pop-box';
    const head = document.createElement('div');
    head.className = 'gauge-pop-head';
    const title = document.createElement('span');
    title.className = 'gauge-pop-title';
    // 払うとき以外（相手のゲージを落とす、手札に加えるなど）は、何を選ぶのかをそのまま出す
    title.textContent = /^使うゲージ/.test(pr.title || '') ? '使うゲージを決めよう！' : pr.title;
    const leftEl = document.createElement('span');
    leftEl.className = 'gauge-pop-left';
    leftEl.innerHTML = `あと <b>${left}</b> 枚`;
    head.append(title, leftEl);

    // 盤面のゲージゾーンの大きさを測り、その3倍（広い画面では画面に収まる倍率）で同じ並びを描く
    const tile = document.querySelector(`${sideOf(owner)} .gauge`);
    const w = (tile && tile.clientWidth) || 40, h = (tile && tile.clientHeight) || 86;
    let cw = 45;
    if (tile) {
        const probe = document.createElement('div');
        probe.style.cssText = 'position:absolute;left:0;top:0;width:var(--cw);height:0;visibility:hidden;pointer-events:none';
        tile.append(probe);
        cw = probe.getBoundingClientRect().width || cw;
        probe.remove();
    }
    const k = Math.max(1, Math.min(3, (innerWidth * 0.62) / w, (innerHeight * 0.62) / h));
    const cwz = cw * k, zh = h * k;
    // 横は盤面のゾーンと同じ比率を基本に、カードより極端に広くならないところで止める
    const zw = Math.min(w * k, cwz * 1.3);
    const zone = document.createElement('div');
    zone.className = 'gauge-zoom';
    zone.style.width = `${Math.round(zw)}px`;
    zone.style.height = `${Math.round(zh)}px`;
    zone.style.setProperty('--cw', `${cwz}px`);
    const stack = gaugeStack(n, owner);
    // 選んだ札は、重なりの下に隠れても分かるよう、見えている帯の右端に印を付ける
    if (owner === S.me) for (const k of S.gaugePick) {
        if (k < 0 || k >= n) continue;
        const mark = document.createElement('span');
        mark.className = 'gauge-check';
        mark.style.setProperty('--i', k);
        mark.textContent = '✓';
        stack.append(mark);
    }
    // 盤面と同じ重なり方にして、枠からはみ出さないようさらに詰める（枚数が多いとき）
    const step = Math.min(cwz * 0.4, cwz * 1.3 / n, (zh - 4 - 14 - cwz * 0.8) / Math.max(1, n - 1));
    stack.style.setProperty('--gstep', `${step}px`);
    const label = document.createElement('span');
    label.className = 'zone-label';
    label.textContent = 'ゲージ';
    const num = document.createElement('span');
    num.className = 'zone-count';
    num.textContent = n;
    zone.append(label, stack, num);
    box.append(head, zone);

    const topIdx = pr.targets.findIndex(t => t && t.gauge != null);
    if (autoGaugeLeft > 0 && topIdx >= 0 && autoGaugePromptId !== pr.id) {
        autoGaugeLeft--;
        autoGaugePromptId = pr.id;
        setTimeout(() => { if (S && S.prompt && S.prompt.id === pr.id) answer(topIdx); }, 40);
    }
    if (left >= 2 && topIdx >= 0) {
        const bulk = document.createElement('button');
        bulk.className = 'primary';
        bulk.textContent = `上から残り${left}枚をまとめて払う`;
        bulk.onclick = () => { autoGaugeLeft = left - 1; autoGaugePromptId = pr.id; answer(topIdx); };
        box.append(bulk);
    }
    const ci = pr.labels.findIndex(l => /キャンセル/.test(l));
    if (ci >= 0) {
        const b = document.createElement('button');
        b.textContent = 'キャンセル';
        b.onclick = () => { autoGaugeLeft = 0; answer(ci); };
        box.append(b);
    }
    el.append(box);
}

function detailHTML(c) {
    const stat = c.type === 'monster' ? `サイズ${c.size}　攻撃力${c.pow}　打撃力${c.crit}　防御力${c.def}`
        : c.type === 'item' ? `攻撃力${c.pow}　打撃力${c.crit}${c.asMonster ? `　サイズ${c.size}　防御力${c.def}` : ''}` : '';
    const fallback = c.local ? `if(this.src.indexOf('${c.local}')<0)this.src='${c.local}';else ` : '';
    return `${c.img || c.local ? `<img src="${c.img || c.local}" alt="" onerror="${fallback}this.remove()">` : ''}
        <p><b>${c.name}</b></p>
        <p class="muted">${TYPE[c.type]}${c.counter ? '【対抗】' : ''}　${c.attr.join(' / ')}</p>
        ${stat ? `<p>${stat}</p>` : ''}
        ${c.soulCards && c.soulCards.length ? `<p>ソウル：${c.soulCards.join('、')}</p>` : ''}
        ${c.kw.length ? `<p>${c.kw.map(k => `『${k}』`).join(' ')}</p>` : ''}
        ${c.text.map(t => `<p>${t}</p>`).join('')}`;
}
const showPreview = c => { $('preview').innerHTML = detailHTML(c); };
// マウスのある画面（PC）では、カードにマウスを乗せているあいだ、詳細をカードと反対側の端に浮かせて出す（MTG Arena と同じ）
const canHover = matchMedia('(hover: hover)');
function hoverPreview(c, e) {
    showPreview(c);
    if (!canHover.matches) return;
    const r = e.getBoundingClientRect();
    $('preview').classList.toggle('on-left', r.left + r.width / 2 > innerWidth / 2);
    $('preview').classList.add('show');
}
const hidePreview = () => $('preview').classList.remove('show');

// ===== 場 =====
function tile(cls, label, content) {
    const t = document.createElement('div');
    t.className = `zone mat-tile ${cls}`;
    if (label) {
        const l = document.createElement('span');
        l.className = 'zone-label';
        l.textContent = label;
        t.append(l);
    }
    for (const x of [].concat(content || [])) t.append(x);
    return t;
}
function counter(n) { const s = document.createElement('span'); s.className = 'zone-count'; s.textContent = n; return s; }

// 場に新しく置かれたカードには、3DS版と同じく光が弾ける演出を付ける（開いた直後は付けない）
let fieldSeen = null;
const fieldNow = new Set();
function placed(c, opts) {
    const e = cardEl(c, {...opts, showKw: true});
    fieldNow.add(c.uid);
    if (fieldSeen && !fieldSeen.has(c.uid)) e.classList.add('just-placed');
    return soulStack(c, e);
}
// ソウルは、カードの下に少しずつずらして重ねる（「ソウルを見る」を押さなくても、何が入っているかなんとなく分かるように）。
// 「裏向きでソウルに入れる」カードのソウルと、相手に中身を見せない設置カードのソウルは裏向きで重ねる。
// 下のカードは飾りなので、押せない・名前を持たない（振り返りの枠付けや、選ぶタップとぶつからないように）
const SOUL_SHOWN = 4;  // 重ねて見せるのは上から4枚まで（多すぎると置き場からはみ出す）
function soulStack(c, top) {
    if (!c.soul) return top;
    const st = document.createElement('div');
    st.className = `soul-stack${c.rest ? ' rested' : ''}`;
    const faceDown = c.soulFaceDown || !c.soulViews;
    const list = faceDown ? Array.from({length: c.soul}, () => null) : c.soulViews;
    const shown = list.slice(-SOUL_SHOWN);  // 後から入れたカードほど上（メインのカードの近く）
    shown.forEach((sc, k) => {
        const u = document.createElement('div');
        u.className = `card soul-under${sc ? '' : ' face-down'}`;
        u.style.setProperty('--k', shown.length - k);  // メインのカードからいくつ下か（1が一番近い）
        const src = sc && (sc.img || sc.local);
        if (src) {
            const img = document.createElement('img');
            img.alt = '';
            img.src = src;
            img.onerror = () => { if (sc.local && img.src.indexOf(sc.local) === -1) img.src = sc.local; else img.remove(); };
            img.onload = () => u.classList.toggle('landscape', img.naturalWidth > img.naturalHeight);
            u.append(img);
        }
        st.append(u);
    });
    st.append(top);
    return st;
}

// ===== 処理待ちのカード（画面の手前の空きに、左から処理する順で置く） =====
// 手札を選んだだけの段階では出さない。コール先・対象を選ぶ段階（プロンプトの pending）と、
// すでに宣言して公開されている魔法・対抗（casting）のときだけ出す。
// 相手の手札から選んでいる途中のカードは、相手の画面のプロンプトにだけ入る（こちらの state には来ない）。
function pendingCards(p) {
    const pr = S.prompt;
    if (p.i === S.me && pr && pr.pending && pr.card) {
        const out = [pr.card];
        for (const c of pr.queue || []) if (c && c.uid !== pr.card.uid) out.push(c);
        return out;
    }
    const casts = (S.casting || []).filter(x => x.by === p.name);
    if (casts.length) {
        const c = casts[casts.length - 1].card;
        const out = [c];
        if (p.i === S.me && pr && pr.pending) for (const x of pr.queue || []) if (x && x.uid !== c.uid) out.push(x);
        return out;
    }
    return [];
}
function pendingRow(p) {
    const cards = pendingCards(p);
    if (!cards.length) return null;
    const row = document.createElement('div');
    row.className = 'pending-row';
    for (const c of cards) {
        const wrap = document.createElement('div');
        wrap.className = 'pending-card';
        wrap.append(cardEl(c));
        row.append(wrap);
    }
    return row;
}

function side(p, el, mine) {
    el.innerHTML = '';
    const tap = c => act({t: 'card', uid: c.uid});
    const f = p.field;
    const lifeBox = document.createElement('div');
    lifeBox.className = 'life-display';
    lifeBox.textContent = p.life;
    // フラッグとアイテムは同じ置き場に重なっている。攻撃するカードを選んでいて相手のセンターが空いていれば、
    // フラッグでもアイテムでも、この置き場を押したらファイターを攻撃する（フラッグの細いところを狙わなくてよい）
    const fighterTarget = !REVIEW_URL && !mine && S.turn === S.me && S.phase === 'attack' && S.sel.length > 0 && (!f.center || S.sneak);
    const flagEl = cardEl(p.flagCard);
    const attacking = !REVIEW_URL && S.turn === S.me && S.phase === 'attack' && S.over === null;  // 攻撃の選択中は、場のカードのタップは選択に使う
    // 相手のモンスターをタップして攻撃するときは、押し間違えないよう「〇〇にアタックする？」を確かめる
    const attackTarget = attacking && !mine && S.sel.length > 0;
    const fieldOpts = {onTap: attackTarget ? c => confirmAttack(c.name, () => tap(c)) : tap, noZoom: attacking};
    // アイテムは攻撃先に選べないので、アイテムを押して「アタックする？」は出さない
    const itemOpts = {...fieldOpts, onTap: tap};
    const tiles = {
        left: tile('left monster-zone', 'レフト', f.left && placed(f.left, fieldOpts)),
        center: tile('center monster-zone', 'センター', f.center && placed(f.center, fieldOpts)),
        right: tile('right monster-zone', 'ライト', f.right && placed(f.right, fieldOpts)),
        flag: tile(`flag${fighterTarget ? ' target' : ''}`, 'フラッグ／アイテム', flagStack(flagEl, f.item && placed(f.item, itemOpts))),
        set: tile('set', '設置', setRow(p.sets, {onTap: tap, noZoom: attacking})),
        buddy: tile('buddy', 'バディ', cardEl({...p.buddy, rest: p.buddyCalled})),  // バディコールしたら横向きにする
        gauge: tile('gauge', 'ゲージ', [gaugeStack(p.gauge, p.i), counter(p.gauge)]),
        deck: tile('deck deck-style', 'デッキ', [p.deck ? backEl() : '', counter(p.deck)].filter(Boolean)),
        // 一番上のカードはタイルの飾り。タップはドロップ一覧を開くだけにして、カードのアップは出さない
        drop: tile('drop', 'ドロップ', [p.drop.length ? cardEl(p.drop[p.drop.length - 1], {noZoom: true, noPick: true}) : '', counter(p.drop.length)].filter(Boolean)),
        life: tile(`life ${p.i === 0 ? 'P1-theme' : 'P2-theme'}`, `${p.name} ライフ`, lifeBox),
        pending: tile('pending-tile', '', pendingRow(p)),
    };
    tiles.drop.classList.toggle('has-cards', p.drop.length > 0);
    tiles.drop.onclick = () => p.drop.length && showList(`${p.name} のドロップ（${p.drop.length}枚）`, p.drop);
    tiles.life.dataset.p = p.i;
    // ファイターを攻撃できるときは、置き場のどこを押しても（フラッグ・アイテム・空いているところ）ファイターを攻撃する
    if (fighterTarget) tiles.flag.addEventListener('click', e => {
        e.stopPropagation();
        confirmAttack(`${p.name}（ファイター）`, () => act({t: 'fighter'}));
    }, true);
    // コールするエリアを選ぶときは、出せる置き場を光らせ、置き場をタップで決める
    for (const a of ['left', 'center', 'right']) {
        const k = areaKey(p.i, a);
        if (!T.has(k) || peeking) continue;
        tiles[a].classList.add('targetable');
        if (!REVIEW_URL) tiles[a].addEventListener('click', e => { e.stopPropagation(); answer(T.get(k)); }, true);
    }
    // 置き場の位置は styles.css の grid-template-areas で決める（公式プレイマットの配置。相手側は180度回した点対称の形）
    for (const k in tiles) { tiles[k].style.gridArea = k; tiles[k].dataset.area = k; tiles[k].dataset.side = mine ? 'me' : 'opp'; el.append(tiles[k]); }
    el.classList.toggle('active-turn', S.turn === p.i);
}

function hand(el, p, mine) {
    el.innerHTML = '';
    // 使用宣言・コール先を選んでいるカードは、盤面の置き場所に出しているあいだ手札から隠す
    // （サーバーの手札には、コール/使用が決まるまで残っている）
    const hideUid = mine && S.prompt && S.prompt.pending && S.prompt.card ? S.prompt.card.uid : null;
    const shown = p.hand ? p.hand.filter(c => c.uid !== hideUid) : null;
    const head = document.createElement('span');
    head.className = 'hand-label';
    head.textContent = `${p.name}の手札（${p.hand ? p.hand.length - (hideUid ? 1 : 0) : p.handCount}）`;
    el.append(head);
    const row = document.createElement('div');
    row.className = 'hand-row';
    if (shown) for (const c of shown) row.append(cardEl(c, {onTap: mine ? (c => act({t: 'card', uid: c.uid})) : null}));
    else {
        // 見えない手札は、裏向きのカード1枚と枚数で出す（カード×数）
        const n = document.createElement('span');
        n.className = 'hand-count';
        n.textContent = `×${p.handCount}`;
        row.append(backEl(), n);
    }
    // 自分の手札は扇形に開く。--k は真ん中から何枚目か（左が負）、--n は枚数
    const n = row.children.length;
    row.style.setProperty('--n', n);
    [...row.children].forEach((x, k) => { x.style.setProperty('--k', k - (n - 1) / 2); x.style.setProperty('--k2', (k - (n - 1) / 2) ** 2); });
    el.append(row);
}

// 「AI強化・3日前」の日付部分。今日・昨日・N日前で出す
function strengthDays(iso) {
    const d = new Date(`${iso}T00:00:00`);
    if (isNaN(d)) return '';
    const start = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const n = Math.round((start(new Date()) - start(d)) / 86400000);
    return n <= 0 ? '今日' : n === 1 ? '昨日' : `${n}日前`;
}
// デッキ選択の質問で、そのデッキを最後に強化した日を返す（それ以外の質問では空）
const SHOW_STRENGTH = false;   // 学習がうまく進むまで「AI強化・〇日前」は出さない（2026-12-27 本人の指示）。true で元に戻る
function deckStrengthOf(pr, label) {
    if (!SHOW_STRENGTH) return '';
    if (!/デッキを選ぶ/.test(pr.title || '') || !S || !S.deckStrength) return '';
    for (const name in S.deckStrength) if (label.startsWith(`${name}（`)) return strengthDays(S.deckStrength[name]);
    return '';
}

// ===== デッキ選び =====
// 自分のデッキと用意されたデッキを、表紙の絵で並べる。自分のデッキは、ここからデッキ構築画面に移って直せる
let useDeck = selectedDeck;   // デッキ構築画面の「対戦へ」で決めてきたデッキ。最初のデッキ選びで1回だけ使う
let lastDeck = null;          // 前の試合で使った自分のデッキ。続けて遊ぶとき印を付ける
function openDecks(query) {
    const q = new URLSearchParams(query);
    // 直し終わったら、同じ遊び方で戻ってこられるようにする
    if (IN_PANE) q.set('mode', 'self');
    else {
        q.set('mode', S.mode);
        if (S.coach) q.set('coach', '1');
    }
    if (matchParams.has('test')) q.set('test', '1');
    (IN_PANE ? window.top : window).location.href = '/decks.html?' + q;
}
let deckDraw = 0;
async function showDeckChoice(pr) {
    const draw = ++deckDraw;
    const bar = $('prompt-bar');
    const own = pr.title === '使うデッキを選ぶ';
    const auto = own ? useDeck : null;
    const make = (tag, cls, text) => {
        const e = document.createElement(tag);
        e.className = cls;
        if (text) e.textContent = text;
        return e;
    };
    const title = make('div', 'prompt-title', pr.title);
    bar.append(title);
    bar.classList.add('active');
    let list = {decks: [], samples: []};
    try {
        const r = await fetch('/deck-list');
        if (!r.ok) throw new Error();
        list = await r.json();
    } catch (e) { title.textContent += '（自分のデッキと絵を読み込めませんでした）'; }
    if (draw !== deckDraw || bar.dataset.id !== String(pr.id)) return;   // 読み込むあいだに次の質問へ進んだか、描き直された
    const choose = (tile, send) => {
        send();
        for (const x of bar.querySelectorAll('button')) x.disabled = true;
        if (tile) tile.classList.add('chosen');
        title.textContent = `${pr.title}　…相手を待っています`;
    };
    const useOwn = (i, tile) => {
        lastDeck = String(i);
        choose(tile, () => act({t: 'customDeck', id: pr.id, deck: list.decks[i].deck}));
    };
    if (auto !== null && modePicked) {
        useDeck = null;
        // 読み込み直したときに、もう一度同じデッキを使ったり試合を始めたりしないように、URL から外す
        const rest = new URLSearchParams(location.search);
        rest.delete('deck');
        history.replaceState(null, '', location.pathname + (rest.size ? '?' + rest : ''));
        if (list.decks[auto] && list.decks[auto].ready) return useOwn(+auto, null);
    }
    const grid = (text, extra) => {
        const g = make('div', 'deck-grid');
        if (text) {
            const head = make('div', 'deck-head');
            head.append(make('span', '', text), ...(extra ? [extra] : []));
            bar.append(head);
        }
        bar.append(g);
        return g;
    };
    const tile = (d, tag) => {
        const b = make('button', 'deck-tile');
        const face = make('span', 'deck-face', d.img ? '' : '？');
        if (d.img) {
            const img = make('img', '');
            img.src = d.img; img.alt = '';
            img.onerror = () => img.remove();
            face.append(img);
        }
        b.append(face);
        if (tag) b.append(make('span', 'deck-tag', tag));
        b.append(make('span', 'deck-name', d.name), make('span', 'deck-flag', d.flag));
        return b;
    };
    if (own) {
        const add = make('button', 'deck-new', '＋ 新しく作る');
        add.onclick = () => openDecks('new=1');
        const g = grid('自分のデッキ', add);
        list.decks.forEach((d, i) => {
            const cell = make('div', 'deck-cell');
            const b = tile(d, d.ready ? '' : d.short ? `あと${d.short}枚` : 'バディ未選択');
            b.classList.toggle('draft', !d.ready);
            b.classList.toggle('last', String(i) === (lastDeck ?? selectedDeck));
            b.onclick = d.ready ? () => useOwn(i, b) : () => openDecks('edit=' + i);
            const fix = make('button', 'deck-edit', '編集');
            fix.setAttribute('aria-label', d.name + 'を編集');
            fix.onclick = () => openDecks('edit=' + i);
            cell.append(b, fix);
            g.append(cell);
        });
    }
    const g = grid(own && '用意されたデッキ');
    const offset = pr.labels.length - list.samples.length;   // 相手のデッキ選びは、先頭に「ランダム」が入る
    pr.labels.forEach((l, i) => {
        const d = (list.samples.length && list.samples[i - offset]) || {name: l, flag: ''};
        const strength = deckStrengthOf(pr, l);
        const b = tile(d, strength && `AI強化・${strength}`);
        b.dataset.promptIdx = String(i);
        b.onclick = () => choose(b, () => answer(i));
        g.append(b);
    });
}

// ===== 質問 =====
// 3DS版と同じく盤面を隠さないよう、質問は画面の上に帯で出す。カードの詳細は詳細欄に出し、そのカードは黄色く光らせる
function showPrompt(pr) {
    const bar = $('prompt-bar');
    if (bar.dataset.id === String(pr.id)) return;
    soulListOpen = false;   // 新しい質問が来たら、ソウル一覧は閉じている
    if (peeking) setPeeking(false);  // 新しい質問が来たら、まず帯を出して選択肢を見せる
    bar.dataset.id = pr.id;
    bar.innerHTML = '';
    const pickingDeck = /デッキを選ぶ/.test(pr.title || '') && !REVIEW_URL;
    bar.classList.toggle('deck-pick', pickingDeck);
    if (pickingDeck) return showDeckChoice(pr);
    const title = document.createElement('div');
    title.className = 'prompt-title';
    title.textContent = pr.title;
    const box = document.createElement('div');
    box.className = `prompt-buttons${pr.title === 'ジャンケン' ? ' janken' : ''}`;
    // ゲージを選ぶ質問は、場のゲージをタップして選ぶ。ボタンは「キャンセル」だけにする
    // 場・手札のカードを選ぶ質問も同じで、カードをタップして選ぶ。場にないカード（ドロップ・デッキ・ソウルなど）は帯の中に並べる
    const shown = REVIEW_URL ? new Set() : shownUids(), cards = (!REVIEW_URL && pr.cards) || [];
    const tapBoard = pr.targets.some(t => t && shown.has(t.uid)), inBar = cards.filter(Boolean);
    bar.classList.toggle('slim', tapBoard && !inBar.length);
    if (tapBoard || inBar.length) {
        const hint = document.createElement('span');
        hint.className = 'prompt-hint';
        hint.textContent = tapBoard ? '光っているカードをタップ' : 'カードをタップ';
        title.append(hint);
    }
    const strip = document.createElement('div');
    strip.className = 'prompt-cards';
    const drawn = new Set();   // 同じカードに選択肢が2つあっても、並べるのは1枚
    for (const c of inBar) if (!drawn.has(c.uid)) {
        drawn.add(c.uid);
        // 絵だけだと小さい画面で探しにくいので、下にカード名も出す（名前を押しても開く）
        const box = document.createElement('div'), pic = cardEl(c), name = document.createElement('span');
        box.className = 'prompt-pick';
        name.textContent = c.name;
        name.onclick = () => pic.click();
        box.append(pic, name);
        strip.append(box);
    }
    const onField = i => cards[i] || (pr.targets[i] && (pr.targets[i].gauge != null || shown.has(pr.targets[i].uid)));
    pr.labels.forEach((l, i) => {
        if (onField(i)) return;
        const b = document.createElement('button');
        if (pr.title === 'ジャンケン') b.textContent = `${HAND[i]}\n${l}`;
        if (/デッキを選ぶ/.test(pr.title || '')) b.classList.add('deck-choice');
        const strength = deckStrengthOf(pr, l);
        if (strength) {
            // デッキ選択だけ、右端に「AI強化・〇日前」を出す（名前は左、タグは右）
            b.classList.add('deck-tag-btn');
            const name = document.createElement('span');
            name.className = 'deck-name';
            name.textContent = l;
            const tag = document.createElement('span');
            tag.className = 'deck-tag';
            tag.textContent = `AI強化・${strength}`;
            b.append(name, tag);
        } else if (!b.textContent) b.textContent = l;
        b.dataset.promptIdx = String(i);
        if (!/キャンセル|パス|もどる/.test(l)) b.classList.add('primary');
        // 押したら選んだボタンを光らせ、ほかは押せなくする（相手の選択を待つあいだも、選べたことが分かるように）
        b.onclick = () => {
            if (REVIEW_URL) return;
            answer(i);
            for (const x of box.querySelectorAll('button')) x.disabled = true;
            b.classList.add('chosen');
            title.textContent = `${pr.title}　…相手を待っています`;
        };
        box.append(b);
    });
    // 帯が盤面にかかる質問には、演出と帯をどけて盤面を見るボタンを添える。対抗を決める質問には、手札を広げるボタンも添える
    if (!bar.classList.contains('slim') && !REVIEW_URL && S.phase !== 'deck' && pr.title !== 'ジャンケン') {
        const tools = document.createElement('div');
        tools.className = 'prompt-tools';
        const look = document.createElement('button');
        look.textContent = '盤面を見る';
        look.onclick = () => setPeeking(true);
        tools.append(look, ...(/対抗/.test(pr.title) ? [handToggle()] : []));
        const head = document.createElement('div');
        head.className = 'prompt-head';
        head.append(title, tools);
        bar.append(head, ...(inBar.length ? [strip] : []), box);
    } else bar.append(title, box);
    bar.classList.add('active');
    if (pr.card) showPreview(pr.card);
}
// ===== カードのアップ =====
// カードの選択肢（コール・キャスト・チャージなど）は、アップにしたカードの下に並べる。取り消しは「戻る」と表示する
let zoomCard = null;
let soulListOpen = false;   // ソウル一覧を出している間は、質問のカードのアップを閉じておく
const zoomPrompt = () => !REVIEW_URL && S.prompt && S.prompt.card && !S.prompt.cards && !S.prompt.targets.some(Boolean) ? S.prompt : null;
function openZoom(c) { zoomCard = c; $('zoom').dataset.key = ''; renderZoom(); }
function closeZoom() { zoomCard = null; renderZoom(); }
// 質問で送られてくるカードにはソウルの中身が付いていない。盤面の同じカード（uid）から中身を借りる
function withSoul(c) {    if (!c || c.soulViews || !c.soul) return c;
    for (const p of S.players) {
        for (const k of ['left', 'center', 'right', 'item']) {
            const f = p.field[k];
            if (f && f.uid === c.uid && f.soulViews) return {...c, soulViews: f.soulViews};
        }
        for (const s of p.sets) if (s && s.uid === c.uid && s.soulViews) return {...c, soulViews: s.soulViews};
    }
    return c;
}
function renderZoom() {
    const box = $('zoom'), pr = soulListOpen ? null : zoomPrompt(), c = withSoul(pr ? pr.card : zoomCard);
    if (!c) { box.classList.remove('active'); box.dataset.key = ''; document.body.classList.remove('zooming'); return; }
    const picks = pr ? [] : optionsOf(c);   // カードを選ぶ質問で、選べるカードを開いている
    const key = pr ? `p${pr.id}` : `c${c.uid}:${c.id}${picks.length ? `:${S.prompt.id}` : ''}`;
    if (box.dataset.key === key) return;
    box.dataset.key = key;
    $('zoom-card').innerHTML = detailHTML(c);
    $('zoom-title').textContent = pr ? pr.title : picks.length ? S.prompt.title : '';
    const btns = $('zoom-buttons');
    btns.innerHTML = '';
    const add = (text, cls, fn) => { const b = document.createElement('button'); b.textContent = text; b.className = cls; b.onclick = fn; btns.append(b); };
    // ソウルの中身を見るのは「戻る」の上。一覧でカードを選んだら、そのカードのアップに「使う」を出す
    const addSoul = () => {
        if (!c.soulViews || !c.soulViews.length) return;
        add('ソウルを見る', '', () => {
            soulListOpen = true;
            closeZoom();
            showList(`${c.name}のソウル`, c.soulViews, () => { soulListOpen = false; openZoom(c); });
        });
    };
    // ソウルのカードを使う選択肢は、サーバーが「いま使える」と判断したときだけ届く。
    // その選択肢はカードのアップには並べず、ソウル一覧でカードを選んだときに「使う」として出す
    const fromSoulList = !pr && soulListOpen && S.prompt && S.prompt.card && S.prompt.labels.some(l => /^ソウルの《.*》を使う$/.test(l));
    if (pr) pr.labels.forEach((l, i) => {
        if (/^ソウルの《.*》を使う$/.test(l)) return;
        const back = /キャンセル|もどる/.test(l);
        if (back) addSoul();
        add(back ? '戻る' : l, back ? '' : 'primary', () => { zoomCard = null; answer(i); });
    });
    else if (fromSoulList) {
        const lbl = S.prompt.labels.findIndex(l => l === `ソウルの《${c.name}》を使う`);
        if (lbl >= 0) add('使う', 'primary', () => {
            soulListOpen = false;
            $('prompt').classList.remove('active');
            zoomCard = null;
            answer(lbl);
        });
        add('戻る', '', closeZoom);
    }
    else {
        for (const i of picks) add(pickLabel(c, i), 'primary', () => { closeZoom(); answer(i); });
        add('戻る', '', closeZoom);
        addSoul();
    }
    box.classList.add('active');
    document.body.classList.add('zooming');
}

// 別のカードの選択肢を出しているときに違うカードをタップしたら、今の選択を取り消してからそのカードを選ぶ
// （取り消しのない質問、たとえば【対抗】の「パス／えらぶ」のときはそのまま）
function switchTo(c, onTap) {
    if (peeking) return onTap(c);  // 盤面を見ている間は、質問を取り消さずにカードを開く
    const pr = S.prompt, ci = pr ? pr.labels.findIndex(l => /キャンセル/.test(l)) : -1;
    if (ci < 0 || (pr.card && pr.card.uid === c.uid)) return onTap(c);
    answer(ci);
    setTimeout(() => onTap(c), 120);  // 取り消しの処理が終わってから次のカードを送る
}

// 画面だけで出す確認（サーバーには送らない）。アタックの押し間違いを防ぐ
let localConfirm = null;
function confirmAttack(name, go) {
    localConfirm = {kind: 'attack', title: 'これでアタックする？', ok: 'はい', cancel: 'いいえ', go};
    render();
}
// 3DS版と同じく、フェイズを進める前に「進む？」を確かめる
function confirmNext() {
    const title = S.phase === 'main' ? 'メインフェイズを終わらせてアタックフェイズへ進む？'
        : S.phase === 'attack' ? 'アタックフェイズを終わらせてファイナルフェイズへ進む？'
        : S.phase === 'final' ? 'ターンを終了する？'
        : 'チャージを終わらせてメインフェイズへ進む？';
    localConfirm = {kind: 'next', title, ok: 'はい', cancel: 'いいえ', go: () => act({t: 'next'})};
    render();
}
function showLocalConfirm() {
    const bar = $('prompt-bar'), lc = localConfirm;
    if (bar.dataset.id === 'local:' + lc.title) return;
    bar.dataset.id = 'local:' + lc.title;
    bar.classList.remove('slim');
    bar.innerHTML = '';
    const title = document.createElement('div');
    title.className = 'prompt-title';
    title.textContent = lc.title;
    const box = document.createElement('div');
    box.className = 'prompt-buttons';
    const add = (text, cls, fn) => { const b = document.createElement('button'); b.textContent = text; b.className = cls; b.onclick = fn; box.append(b); };
    add(lc.ok || 'アタック', 'primary', () => { localConfirm = null; lc.go(); render(); });
    add(lc.cancel || 'キャンセル', '', () => { localConfirm = null; render(); });
    // 対抗の確認と同じく、演出と帯をどけて盤面を見られるようにする
    const tools = document.createElement('div');
    tools.className = 'prompt-tools';
    const look = document.createElement('button');
    look.textContent = '盤面を見る';
    look.onclick = () => setPeeking(true);
    tools.append(look, handToggle());
    const head = document.createElement('div');
    head.className = 'prompt-head';
    head.append(title, tools);
    bar.append(head, box);
    bar.classList.add('active');
}

function hidePrompt() { const bar = $('prompt-bar'); bar.classList.remove('active'); bar.dataset.id = ''; }
function showList(title, cards, back) {
    const promptEl = $('prompt');
    const titleEl = $('prompt-title');
    const cardElBox = $('prompt-card');
    const box = $('prompt-buttons');
    if (!promptEl || !titleEl || !cardElBox || !box) return;
    titleEl.textContent = title;
    cardElBox.innerHTML = '';
    const attrCounts = new Map();
    for (const c of cards) {
        for (const a of (c && c.attr) || []) attrCounts.set(a, (attrCounts.get(a) || 0) + 1);
    }
    if (attrCounts.size) {
        const summary = document.createElement('div');
        summary.className = 'list-attr-summary';
        for (const [a, n] of [...attrCounts.entries()].sort((x, y) => y[1] - x[1])) {
            const chip = document.createElement('span');
            chip.className = 'list-attr-chip';
            chip.textContent = `《${a}》${n}枚`;
            summary.append(chip);
        }
        cardElBox.append(summary);
    }
    box.innerHTML = '';
    const grid = document.createElement('div');
    grid.className = 'list-grid';
    for (const c of cards) grid.append(cardEl(c));
    const closeList = () => { promptEl.classList.remove('active'); if (back) back(); };
    const close = document.createElement('button');
    close.textContent = back ? '戻る' : '閉じる';
    close.onclick = closeList;
    promptEl.onclick = e => { if (e.target === promptEl) closeList(); };
    box.append(grid, close);
    promptEl.classList.add('active');
}

// ===== 場の真ん中：魔法・必殺技を使っているとき、攻撃しているとき =====
// 魔法・必殺技は3DS版と同じく「キャスト」の帯を出し、カードを場の真ん中に置く。必殺技は横向き
function renderCenter() {
    const layer = $('cast-layer');
    const top = S.casting[S.casting.length - 1], b = S.battle;
    const key = top ? `c${top.card.uid}:${top.ability}:${S.casting.length}`
        : b ? `b${b.atk.map(c => c.uid)}:${b.target && b.target.uid}:${b.pow}:${b.crit}:${b.def}:${b.nullified}` : '';
    if (layer.dataset.key === key) return;  // 変わっていなければ作り直さない（動きが最初からにならないように）
    layer.dataset.key = key;
    layer.innerHTML = '';
    if (!top) { if (b) layer.append(faceoff(b)); return; }
    // 能力の発動は「能力発動」の帯とそのカード（場のカードはレストしていても縦に見せる）
    const impact = !top.ability && top.card.type === 'impact';
    const band = document.createElement('div');
    band.className = `cast-band${impact ? ' impact' : ''}${top.ability ? ' ability' : ''}`;
    band.textContent = `${top.by}：${top.ability ? '能力発動' : impact ? '必殺技' : 'キャスト'}　${top.card.name}`;
    const card = cardEl({...top.card, rest: false});
    card.classList.add('cast-card');
    if (impact) card.classList.add('sideways');
    layer.append(band, card);
    // 能力の発動はその能力の文章、魔法・必殺技はカードの効果文を、カードの下に出す
    const lines = top.ability ? top.text : top.card.text;
    if (lines && lines.length) {
        const t = document.createElement('div');
        t.className = `cast-text${impact ? ' impact' : top.ability ? '' : ' spell'}`;
        for (const line of lines) { const l = document.createElement('div'); l.textContent = line; t.append(l); }
        layer.append(t);
    }
}
// 攻撃の対決：左に攻撃側（攻撃力・打撃力）、右に受ける側（防御力。ファイターなら「ファイター」）
function faceoff(b) {
    const el = document.createElement('div');
    el.className = 'faceoff';
    const sideEl = (cards, badge, cls) => {
        const w = document.createElement('div');
        w.className = `faceoff-side ${cls}`;
        const row = document.createElement('div');
        row.className = 'faceoff-cards';
        for (const c of cards) row.append(cardEl({...c, rest: false}));  // 攻撃でレストしていても、対決では縦に見せる
        const bd = document.createElement('div');
        bd.className = 'faceoff-badge';
        bd.innerHTML = badge;
        w.append(row, bd);
        return w;
    };
    const left = sideEl(b.atk, `攻撃力 <b>${b.pow}</b><br>打撃力 <b>${b.crit}</b>`, 'atk');
    const right = b.fighter
        ? (b.guard ? sideEl([b.guard], `防御力 <b>${b.guardDef === null ? '-' : b.guardDef}</b><br>${b.fighter}`, 'def')
                   : sideEl([], `<b>ファイター</b><br>${b.fighter}`, 'def'))
        : sideEl(b.target ? [b.target] : [], `防御力 <b>${b.def === null ? '-' : b.def}</b>`, 'def');
    const vs = document.createElement('div');
    vs.className = 'faceoff-vs';
    vs.textContent = b.nullified ? '無効化' : 'VS';
    el.append(left, vs, right);
    return el;
}

// ===== 帯・カットイン・ダメージの演出（engine の fx を順に流す） =====
let fxSeen = null, fxBusy = false;
let undoSeen = 0;
const HAND = ['✊', '✌️', '✋'];  // ジャンケンの手（グー・チョキ・パー）
const fxQueue = [];
const wait = ms => new Promise(r => setTimeout(r, ms));
function queueFx() {
    // 1手戻したら、戻す前に流れ始めた演出（攻撃・ダメージ・コール）は捨てる。
    // 演出の番号はサーバー側で戻さないので、このあと進めた分は普通に流れる。
    // 「ゲージをまとめて払う」の自動選択も取り消す
    if (S.undoSeq && S.undoSeq !== undoSeen) {
        undoSeen = S.undoSeq;
        fxQueue.length = 0;
        autoGaugeLeft = 0; autoGaugePromptId = null;
    }
    if (fxSeen === null) { fxSeen = S.fx.length ? S.fx[S.fx.length - 1].seq : 0; return; }  // 開いたときに過去の演出は流さない
    for (const f of S.fx) if (f.seq > fxSeen) { fxQueue.push(f); fxSeen = f.seq; }
    // たまりすぎたら古いものから飛ばす。フェイズの帯はルールの切れ目なので飛ばさない（相手が速く進めても全部見える）
    const isBand = f => f.kind === 'phase' || f.kind === 'turnend';
    while (fxQueue.length > 5) { const k = fxQueue.findIndex(f => !isBand(f)); if (k === -1) break; fxQueue.splice(k, 1); }
    if (!fxBusy) playFx();
}
async function playFx() {
    fxBusy = true;
    while (fxQueue.length) await showFx(fxQueue.shift());
    fxBusy = false;
}
async function showFx(f) {
    const layer = $('fx-layer');
    const el = document.createElement('div');
    if (f.kind === 'phase' || f.kind === 'turnend') {
        el.className = `fx-band ${f.kind}`;
        el.innerHTML = `${f.sub ? `<small>${f.sub}</small>` : ''}${f.text}`;
    } else if (f.kind === 'call' || f.kind === 'equip') {
        el.className = `fx-cutin ${f.kind}`;
        const t = document.createElement('div');
        t.className = 'fx-cutin-text';
        t.innerHTML = `<small>${f.by}</small>${f.text}`;
        const c = cardEl(f.card);
        c.classList.add('fx-cutin-card');
        el.append(t, c);
    } else if (f.kind === 'damage' || f.kind === 'heal') {
        const tileEl = document.querySelector(`.life[data-p="${f.to}"]`);
        if (!tileEl) return;
        const r = tileEl.getBoundingClientRect();
        el.className = `fx-number ${f.kind}`;
        el.textContent = f.kind === 'damage' ? `${f.text}↓` : f.text;
        // 数字が画面の端で切れないよう、内側に収める（ライフの置き場は画面の左端・右端にある）
        el.style.left = `${Math.min(Math.max(r.left + r.width / 2, 70), innerWidth - 70)}px`;
        el.style.top = `${Math.min(Math.max(r.top + r.height / 2, 70), innerHeight - 70)}px`;
        layer.append(el);
        setTimeout(() => el.remove(), 1400);
        return wait(500);
    } else if (f.kind === 'janken') {
        // 自分の手を左、相手の手を右に並べ、自分から見た勝ち負けを大きく出す（観戦者には P1・P2 の手）
        const me = S.me === 1 ? 1 : 0, mine = f.hands[me], theirs = f.hands[1 - me];
        const result = mine === theirs ? 'あいこ' : S.me === -1 ? `P${(theirs - mine + 3) % 3 === 1 ? 1 : 2}の勝ち` : (theirs - mine + 3) % 3 === 1 ? '勝ち！' : '負け…';
        el.className = 'fx-janken';
        el.innerHTML = `<div class="janken-hands"><div><small>${S.me === -1 ? 'P1' : '自分'}</small><span>${HAND[mine]}</span></div>`
            + `<b>VS</b><div><small>${S.me === -1 ? 'P2' : '相手'}</small><span>${HAND[theirs]}</span></div></div><div class="janken-result">${result}</div>`;
        layer.append(el);
        await wait(1900);
        el.remove();
        return;
    } else if (f.kind === 'chat') {
        el.className = 'fx-chat';
        el.textContent = `${f.by}「${f.text}」`;
        layer.append(el);
        setTimeout(() => el.remove(), 2500);
        return;
    } else return;
    layer.append(el);
    await wait(f.kind === 'phase' || f.kind === 'turnend' ? 900 : 1100);
    el.remove();
}

// ===== カードの動き =====
// 3DS版のように、カードを引く・ゲージに置く・使う／コール／装備・ドロップへ行くときに、カードが移動して見えるようにする。
// 描き直す前に盤面のカードと置き場の位置を覚えておき、描き直した後に同じカード（uid）が別の場所にあれば、前の場所から飛ばす。
// 見えないカード（ゲージ・相手の手札）は枚数の増減から、裏向きのカードを飛ばす。
const MOVE_SEL = '.player-field .card[data-uid], .hand-bar .card[data-uid], #cast-layer > .card[data-uid]';
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
let lastCounts = null, lastPhase = null;
const sideOf = i => (i === (S.me === -1 ? 0 : S.me) ? '#bottom' : '#top');
const handOf = i => (i === (S.me === -1 ? 0 : S.me) ? '#my-hand' : '#opponent-hand');
const rectOf = sel => { const e = document.querySelector(sel); return e && e.getBoundingClientRect(); };
function snapshot() {
    if (!S || !lastCounts) return null;
    const rects = new Map(), inHand = new Set(), rests = new Set();
    for (const e of document.querySelectorAll(MOVE_SEL)) if (!rects.has(e.dataset.uid)) {
        rects.set(e.dataset.uid, e.getBoundingClientRect());
        if (e.closest('.hand-bar')) inHand.add(e.dataset.uid);
        if (e.classList.contains('rest')) rests.add(e.dataset.uid);
    }
    // 置き場は、カード1枚ぶんの大きさの位置（デッキ・手札・ゲージ・ドロップ）
    const zones = [0, 1].map(i => ({
        deck: rectOf(`${sideOf(i)} .deck .card`) || rectOf(`${sideOf(i)} .deck`),
        hand: rectOf(`${handOf(i)} .hand-row .card:last-child`) || rectOf(`${handOf(i)}`),
        gauge: rectOf(`${sideOf(i)} .gauge-stack .card:last-child`) || rectOf(`${sideOf(i)} .gauge-stack`),
        drop: rectOf(`${sideOf(i)} .drop .card`) || rectOf(`${sideOf(i)} .drop`),
    }));
    return {rects, inHand, rests, zones, counts: lastCounts, phase: lastPhase};
}
// el を from の位置から今の位置へ飛ばす。ghost を渡したときは、それを飛ばして el は最後に見せる
const FLY_EASE = 'cubic-bezier(0.23, 1, 0.32, 1)';
function fly(el, from, ghost) {
    const to = el.getBoundingClientRect();
    if (!from || !to.width || Math.hypot(from.left - to.left, from.top - to.top) < 8) return;
    const g = ghost || el.cloneNode(true);
    g.classList.add('flying');
    Object.assign(g.style, {left: `${to.left}px`, top: `${to.top}px`, width: `${to.width}px`, height: `${to.height}px`});
    $('fx-layer').append(g);
    el.style.visibility = 'hidden';
    const sx = from.width / to.width || 1, sy = from.height / to.height || 1;
    g.animate([{transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${sx}, ${sy})`}, {transform: 'none'}],
        {duration: 420, easing: FLY_EASE}).onfinish = () => { g.remove(); el.style.visibility = ''; };
}
// 画面から消えるカード（戻す操作で手札からデッキへ戻る札など）を from → to へ飛ばす
function flyGhost(from, to, ghost) {
    if (!from || !to || !to.width || Math.hypot(from.left - to.left, from.top - to.top) < 8) return;
    const g = ghost || backEl();
    g.classList.add('flying');
    Object.assign(g.style, {left: `${to.left}px`, top: `${to.top}px`, width: `${to.width}px`, height: `${to.height}px`});
    $('fx-layer').append(g);
    const sx = from.width / to.width || 1, sy = from.height / to.height || 1;
    g.animate([{transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${sx}, ${sy})`}, {transform: 'none'}],
        {duration: 420, easing: FLY_EASE}).onfinish = () => g.remove();
}
function animateMoves(before, didUndo = false) {
    const counts = S.players.map(p => ({hand: p.handCount, gauge: p.gauge, drop: p.drop.length, deck: p.deck}));
    const prev = before && before.counts;
    lastCounts = counts;
    lastPhase = S.phase;
    if (!before) return;
    if (reduceMotion.matches) {
        if (didUndo && before.phase !== S.phase) $('phase-indicator')?.animate([{opacity: 0.4}, {opacity: 1}], {duration: 200});
        return;
    }
    const ownerOf = el => { const s = el.closest('#top, #bottom, #my-hand, #opponent-hand'); if (!s) return null;
        const mine = S.me === -1 ? 0 : S.me; return s.id === 'bottom' || s.id === 'my-hand' ? mine : 1 - mine; };
    const seen = new Set();
    for (const el of document.querySelectorAll(MOVE_SEL)) {
        const uid = el.dataset.uid;
        if (seen.has(uid)) continue;
        seen.add(uid);
        let from = before.rects.get(uid);
        if (!from) {
            // 新しく見えたカードは、どこから来たかを置き場と枚数の増減から決める（1手戻すときは逆向きに辿る）
            const i = ownerOf(el), z = i === null ? before.zones[1 - (S.me === -1 ? 0 : S.me)] : before.zones[i];
            if (el.closest('.hand-bar')) {
                from = didUndo && prev[i].drop > counts[i].drop ? z.drop
                    : didUndo && prev[i].gauge > counts[i].gauge ? z.gauge : z.deck;
            } else if (el.closest('.drop')) {
                from = prev[i].gauge > counts[i].gauge ? z.gauge : prev[i].hand > counts[i].hand ? z.hand : null;
            } else {
                from = didUndo && i !== null && prev[i].drop > counts[i].drop ? z.drop : z.hand;
            }
        }
        fly(el, from);
        // 1手戻すでレストからスタンドへ戻った場のカードを逆回転で起こす
        if (didUndo && before.rests.has(uid) && !el.classList.contains('rest') && el.closest('.player-field')) {
            el.animate([{transform: 'rotate(90deg)'}, {transform: 'none'}], {duration: 260, easing: FLY_EASE});
        }
    }
    // 見えない移動：ゲージ・デッキ・相手手札の増減を逆向きも含めて飛ばす
    const gone = [...before.inHand].filter(uid => !seen.has(uid)).map(uid => before.rects.get(uid));
    for (const i of [0, 1]) {
        const z = before.zones[i];
        const g = counts[i].gauge - prev[i].gauge;
        if (g > 0) {
            const fromG = didUndo && prev[i].drop > counts[i].drop ? () => z.drop
                : () => prev[i].hand > counts[i].hand ? (handOf(i) === '#my-hand' && gone.shift()) || z.hand : z.deck;
            [...document.querySelectorAll(`${sideOf(i)} .gauge-stack .card`)].slice(-g).forEach(el => fly(el, fromG(), backEl()));
        }
        const d = counts[i].deck - prev[i].deck;
        if (didUndo && d > 0) {
            const deckTo = rectOf(`${sideOf(i)} .deck .card`) || rectOf(`${sideOf(i)} .deck`);
            for (let k = 0; k < d; k++) {
                const fromD = (handOf(i) === '#my-hand' && gone.shift())
                    || (prev[i].drop > counts[i].drop ? z.drop : prev[i].gauge > counts[i].gauge ? z.gauge : z.hand);
                flyGhost(fromD, deckTo, backEl());
            }
        }
        const h = counts[i].hand - prev[i].hand;
        if (h > 0 && handOf(i) === '#opponent-hand') {
            const fromH = didUndo && prev[i].drop > counts[i].drop ? z.drop : didUndo && prev[i].gauge > counts[i].gauge ? z.gauge : z.deck;
            [...document.querySelectorAll('#opponent-hand .hand-row .card')].slice(-h).forEach(el => fly(el, fromH, backEl()));
        }
    }
    // カードが動かない戻し（チャージしない→戻す等）でも、フェイズ表示を左から滑り込ませて戻ったことを伝える
    if (didUndo && before.phase !== S.phase) {
        $('phase-indicator')?.animate([{transform: 'translateX(-16px)', opacity: 0.45}, {transform: 'none', opacity: 1}], {duration: 280, easing: FLY_EASE});
    }
}

// ===== 決着 =====
let resultClosed = false;
// いま使ったデッキの編集画面を開く。用意したデッキは、コピーして編集する形で開く
async function fixDeck({deckName, deckRecipe}) {
    let query = '';
    try {
        const [{decks}, {samples, cards}] = await Promise.all(['/my-decks', '/catalog'].map(u => fetch(u).then(r => r.json())));
        const nameOf = new Map(cards.map(c => [c.engineNo, c.name]));
        const key = names => names.sort().join();
        const used = key((deckRecipe || []).map(c => c.name));
        // 同じ名前のデッキが2つあるときは、中身も同じ方を選ぶ
        const exact = d => d.name === deckName && key(Object.entries(d.cards).flatMap(([id, n]) => Array(n).fill(nameOf.get(id)))) === used;
        const named = d => d.name === deckName;
        for (const same of [exact, named]) for (const [to, list] of [['edit', decks], ['copy', samples]]) {
            const i = list.findIndex(same);
            if (!query && i >= 0) query = `${to}=${i}`;
        }
    } catch { /* 読めなければ一覧を開く */ }
    openDecks(query);
}
let matchReports = null, matchReportsFor = null;
const REPORT_STATE = {
    received: '受付', fixing: '調べている', done: '完了', stopped: '要確認', skipped: '記録のみ',
    bug: '修正済み', 'as-specified': '仕様どおり', ambiguous: '要確認', unreproducible: '要確認',
    puzzle: '問題を追加', already: 'すでにできている', unclear: '要確認', disagree: '見送り',
};
function renderResult() {
    const box = $('result');
    if (S.over === null) {
        resultClosed = false; matchReports = null; matchReportsFor = null;
        box.classList.remove('active'); return;
    }
    if (resultClosed) { box.classList.remove('active'); return; }
    const won = S.over === S.me, drawn = S.over === -1;
    box.innerHTML = '';
    const big = document.createElement('div');
    big.className = `result-big ${drawn || S.me === -1 ? '' : won ? 'win' : 'lose'}`;
    big.textContent = drawn ? '引き分け' : S.me === -1 ? `${S.players[S.over].name} の勝利` : won ? '勝利！' : '敗北…';

    // その試合に出した指摘と、いまの状態。中身は issue に書いてあるので、ここは入口だけ
    const list = document.createElement('div');
    list.className = 'result-reports';
    if (matchReports && matchReports.length) {
        const title = document.createElement('div');
        title.className = 'result-reports-title';
        title.textContent = `この試合の修正依頼（${matchReports.length}件）`;
        list.append(title);
        for (const r of matchReports) {
            const a = document.createElement('a');
            a.className = 'result-report';
            a.href = r.issueUrl || '#';
            a.target = '_blank';
            a.rel = 'noopener';
            const st = document.createElement('span');
            st.className = `result-report-status ${r.verdict || r.status || ''}`;
            st.textContent = REPORT_STATE[r.verdict] || REPORT_STATE[r.status] || '受付';
            const tx = document.createElement('span');
            tx.className = 'result-report-text';
            tx.textContent = r.text || '(一言なし)';
            a.append(st, tx);
            list.append(a);
        }
    }

    const row = document.createElement('div');
    row.className = 'result-buttons';
    if (S.me !== -1) { const again = document.createElement('button'); again.className = 'primary'; again.textContent = '新しいゲーム'; again.onclick = () => act({t: 'new'}); row.append(again); }
    if (S.me !== -1 && !REVIEW_URL) {
        const fix = document.createElement('button');
        fix.textContent = 'デッキを修正する？';
        fix.onclick = () => { fix.disabled = true; fixDeck(S.players[S.me]); };
        row.append(fix);
    }
    box.append(big, list, row);

    // 勝利後は、デッキレシピをその場で開ける（あいさつはユーザーの指示で出さない）
    if (S.me !== -1) {
        const recipe = S.players[S.me] && S.players[S.me].deckRecipe;
        if (recipe && recipe.length) {
            const det = document.createElement('details');
            det.className = 'result-deck';
            det.style.cssText = 'max-width:560px;margin:8px auto;text-align:left;background:#1d1d24;border:1px solid #3a3a44;border-radius:8px;padding:8px 12px;color:#ddd';
            const sum = document.createElement('summary');
            sum.textContent = `デッキレシピ（${recipe.length}枚）`;
            sum.style.cursor = 'pointer';
            const listEl = document.createElement('div');
            const count = new Map();
            for (const c of recipe) count.set(c.name, (count.get(c.name) || 0) + 1);
            listEl.innerHTML = [...count.entries()].map(([n, k]) => `${k}枚　${n}`).join('<br>');
            listEl.style.cssText = 'margin-top:6px;line-height:1.6;font-size:13px';
            det.append(sum, listEl);
            box.append(det);
        }
    }
    box.classList.add('active');

    // 取れていなければ、取ってから描き直す
    if (matchReports === null && matchReportsFor !== S.over) {
        matchReportsFor = S.over;
        // 古いサーバー（この入口がまだ無い）でも、直近の指摘だけは出す
        const load = async () => {
            let res = await fetch('/coach/match-reports');
            if (!res.ok) res = await fetch('/coach/reports?limit=5');
            const d = await res.json();
            return d.reports || [];
        };
        load().then(list => {
            matchReports = list;
            if (S.over !== null && !resultClosed) renderResult();
        }).catch(() => { matchReports = []; });
    }
}
// 外側をタップしたら閉じる（盤面を見たいとき用）
document.getElementById('result').addEventListener('click', e => {
    if (e.target.id !== 'result') return;
    resultClosed = true;
    renderResult();
});

// ===== 攻撃先の光の矢印 =====
// アタックフェイズで攻撃するカードを選んでいる間、光っている相手を水色の輪で囲み、
// 選んだカードから短い光の矢印を出す。盤面の上に重ねるだけで、タップは下のカードへそのまま通す。
const SVGNS = 'http://www.w3.org/2000/svg';
let attackArrowLayer = null;
const svgNode = (tag, attrs) => {
    const e = document.createElementNS(SVGNS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    return e;
};
function renderAttackArrows() {
    if (!attackArrowLayer) {
        attackArrowLayer = svgNode('svg', {id: 'attack-arrows', 'aria-hidden': 'true'});
        $('game-container').append(attackArrowLayer);
    }
    attackArrowLayer.innerHTML = '';
    if (!S || REVIEW_URL || S.over !== null) return;
    const b = S.battle && S.battle.atk && S.battle.atk.length ? S.battle : null;
    // バトル前（攻撃先を選ぶ途中）の候補矢印は、自分のターンのときだけ出す。相手のターンは攻撃先が決まったあと（S.battle）だけ出す
    if (!b && (S.phase !== 'attack' || !S.sel.length || S.me !== S.turn)) return;
    const box = $('game-container').getBoundingClientRect();
    if (!box.width) return;
    attackArrowLayer.setAttribute('viewBox', `0 0 ${box.width} ${box.height}`);
    // 攻撃している側と、攻撃される側。バトル中は選んだ攻撃先1つだけ、バトル前は自分の選べる対象すべてへ矢印を出す
    const bottomSeat = S.me === -1 ? 0 : S.me;
    const atkSeat = b ? b.by : S.turn;
    const atkSide = atkSeat === bottomSeat ? '#bottom' : '#top';
    const defSide = atkSide === '#bottom' ? '#top' : '#bottom';
    const atkUids = b ? b.atk.map(c => c.uid) : S.sel;
    const atk = [...document.querySelectorAll(`${atkSide} .card[data-uid]`)].filter(x => atkUids.includes(+x.dataset.uid));
    if (!atk.length) return;
    const flagTile = document.querySelector(`${defSide} .flag`);
    const flagCard = flagTile && (flagTile.querySelector('.card') || flagTile);
    let targets = [];
    if (b) {
        if (b.target) targets = [...document.querySelectorAll(`${defSide} .monster-zone .card[data-uid]`)].filter(x => +x.dataset.uid === b.target.uid);
        else if (b.fighter && flagCard) targets = [flagCard];
    } else {
        const defender = S.players[1 - atkSeat];
        targets = [...document.querySelectorAll(`${defSide} .monster-zone .card`)];
        // 攻撃される側のセンターが空いているか、しのびなら、フラッグ（ファイター）も攻撃先になる
        if (flagCard && (!defender.field.center || S.sneak)) targets.push(flagCard);
    }
    if (!targets.length) return;
    const defs = svgNode('defs', {});
    const filter = svgNode('filter', {id: 'attack-glow', filterUnits: 'userSpaceOnUse', x: 0, y: 0, width: box.width, height: box.height});
    filter.append(svgNode('feGaussianBlur', {stdDeviation: '3', result: 'b'}));
    const merge = svgNode('feMerge', {});
    merge.append(svgNode('feMergeNode', {in: 'b'}), svgNode('feMergeNode', {in: 'SourceGraphic'}));
    filter.append(merge);
    defs.append(filter);
    attackArrowLayer.append(defs);
    const layer = svgNode('g', {});
    const boxCenter = el => {
        const r = el.getBoundingClientRect();
        return {x: r.left - box.left + r.width / 2, y: r.top - box.top + r.height / 2, w: r.width, h: r.height};
    };
    // 対象を輪で囲む（角丸にして、カードの形に沿わせる）
    const pad = 5;
    for (const t of targets) {
        const c = boxCenter(t);
        const rw = c.w + pad * 2, rh = c.h + pad * 2, rx = Math.min(9, c.w * .08);
        const r = {x: c.x - rw / 2, y: c.y - rh / 2, width: rw, height: rh, rx, fill: 'none'};
        layer.append(svgNode('rect', {...r, stroke: '#bafffb', 'stroke-width': 1.4, opacity: .5}));
        layer.append(svgNode('rect', {...r, stroke: '#00fff0', 'stroke-width': 2.5, 'filter': 'url(#attack-glow)', class: 'attack-ring'}));
    }
    let seq = 0;
    const drawArrow = (start, tc, bold = false) => {
        const dx = tc.x - start.x, dy = tc.y - start.y, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
        const tip = {x: tc.x - ux * (Math.max(tc.w, tc.h) / 2 + 8), y: tc.y - uy * (Math.max(tc.w, tc.h) / 2 + 8)};
        if (Math.hypot(tip.x - start.x, tip.y - start.y) < 12) return;
        const id = `attack-line-${++seq}`;
        const grad = svgNode('linearGradient', {id, gradientUnits: 'userSpaceOnUse', x1: start.x, y1: start.y, x2: tip.x, y2: tip.y});
        grad.append(svgNode('stop', {offset: '0', 'stop-color': '#00fff0', 'stop-opacity': '.5'}));
        grad.append(svgNode('stop', {offset: '.6', 'stop-color': '#7dfff7'}));
        grad.append(svgNode('stop', {offset: '1', 'stop-color': '#ffffff'}));
        defs.append(grad);
        const line = {x1: start.x, y1: start.y, x2: tip.x, y2: tip.y, 'stroke-linecap': 'round'};
        layer.append(svgNode('line', {...line, stroke: '#00fff0', 'stroke-width': bold ? 11 : 9, opacity: .45, filter: 'url(#attack-glow)'}));
        layer.append(svgNode('line', {...line, stroke: `url(#${id})`, 'stroke-width': bold ? 4.2 : 3.4, opacity: .95, filter: 'url(#attack-glow)'}));
        layer.append(svgNode('line', {...line, stroke: '#ffffff', 'stroke-width': bold ? 1.5 : 1.2, opacity: .85}));
        const ang = Math.atan2(tip.y - start.y, tip.x - start.x), size = bold ? 13 : 12;
        const head = [tip, {x: tip.x - size * Math.cos(ang - .45), y: tip.y - size * Math.sin(ang - .45)},
            {x: tip.x - size * Math.cos(ang + .45), y: tip.y - size * Math.sin(ang + .45)}];
        layer.append(svgNode('polygon', {points: head.map(p => `${p.x},${p.y}`).join(' '), fill: '#eaffff', filter: 'url(#attack-glow)'}));
    };
    const attackerField = (S.players[atkSeat] && S.players[atkSeat].field) || {};
    const areaOfUid = uid => ['left', 'center', 'right', 'item'].find(k => attackerField[k] && attackerField[k].uid === uid) || '';
    const atkCenters = atk.map(a => ({...boxCenter(a), area: areaOfUid(+a.dataset.uid)}));
    if (atkCenters.length === 1) {
        // 単体攻撃：選んだカードから各対象へ矢印を出す
        const ac = atkCenters[0];
        for (const t of targets) {
            const tc = boxCenter(t);
            const dx = tc.x - ac.x, dy = tc.y - ac.y, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
            const start = {x: ac.x + ux * (Math.max(ac.w, ac.h) / 2 + 2), y: ac.y + uy * (Math.max(ac.w, ac.h) / 2 + 2)};
            drawArrow(start, tc, false);
        }
    } else {
        // 連携攻撃（案A：合流点つき）：選んだカードから合流点へ細い光の線を集め、そこから各対象へ1本ずつ矢印を出す
        const dir = atkSide === '#bottom' ? -1 : 1; // 自分側は上(-1)、相手側は下(+1)が敵方向
        const hubX = atkCenters.reduce((s, c) => s + c.x, 0) / atkCenters.length;
        const avgY = atkCenters.reduce((s, c) => s + c.y, 0) / atkCenters.length;
        const centerEl = document.querySelector(`${atkSide} .center .card[data-uid]`);
        const centerBox = centerEl ? boxCenter(centerEl) : null;
        const areas = new Set(atkCenters.map(c => c.area));
        const isCenterItem = areas.size === 2 && areas.has('center') && areas.has('item');
        const isLeftRight = areas.size === 2 && areas.has('left') && areas.has('right');
        const clearCenterY = cb => cb.y + dir * (cb.h / 2 + 34);
        let hubY;
        if (isCenterItem) {
            const cBox = atkCenters.find(c => c.area === 'center') || centerBox;
            hubY = clearCenterY(cBox);
        } else if (isLeftRight && centerBox) {
            hubY = clearCenterY(centerBox);
        } else if (centerBox && Math.abs(hubX - centerBox.x) < centerBox.w * 0.65 && Math.abs(avgY - centerBox.y) < centerBox.h / 2 + 12) {
            hubY = clearCenterY(centerBox);
        } else {
            hubY = avgY + dir * 12;
        }
        const hub = {x: hubX, y: hubY};
        for (const ac of atkCenters) {
            let sx = ac.x, sy = ac.y, qx, qy;
            if (isCenterItem && ac.area === 'center') {
                sx = ac.x; sy = ac.y + dir * (ac.h / 2 + 2);
                qx = (sx + hub.x) / 2; qy = (sy + hub.y) / 2;
            } else if (isCenterItem && ac.area === 'item') {
                const cBox = atkCenters.find(c => c.area === 'center') || centerBox;
                sx = ac.x + ac.w * 0.45; sy = ac.y + dir * (ac.h * 0.25);
                qx = cBox.x + cBox.w * 0.95; qy = cBox.y;
            } else {
                const dx = hub.x - ac.x, dy = hub.y - ac.y, d = Math.hypot(dx, dy) || 1;
                sx = ac.x + (dx / d) * (ac.w * 0.45);
                sy = ac.y + (dy / d) * (ac.h * 0.45);
                qx = (sx + hub.x) / 2;
                qy = (sy + hub.y) / 2 + dir * 10;
            }
            const dPath = `M ${sx} ${sy} Q ${qx} ${qy} ${hub.x} ${hub.y}`;
            layer.append(svgNode('path', {d: dPath, fill: 'none', stroke: '#ffd84d', 'stroke-width': 5, opacity: .35, filter: 'url(#attack-glow)'}));
            layer.append(svgNode('path', {d: dPath, fill: 'none', stroke: '#ffe88a', 'stroke-width': 2.2, 'stroke-linecap': 'round', opacity: .95}));
        }
        layer.append(svgNode('circle', {cx: hub.x, cy: hub.y, r: 6, fill: '#fff8d1', stroke: '#00fff0', 'stroke-width': 2.5, filter: 'url(#attack-glow)'}));
        for (const t of targets) {
            const tc = boxCenter(t);
            const dx = tc.x - hub.x, dy = tc.y - hub.y, d = Math.hypot(dx, dy) || 1;
            const start = {x: hub.x + (dx / d) * 7, y: hub.y + (dy / d) * 7};
            drawArrow(start, tc, true);
        }
    }
    attackArrowLayer.append(layer);
}

// ===== 全体 =====
function render() {
    const before = snapshot();
    const mine = S.me === -1 ? 0 : S.me;
    const me = S.players[mine], op = S.players[1 - mine];
    const myTurn = S.turn === S.me;
    // スマホでは「〇ターン目」と「だれの何フェイズか」を2行に分ける（見出しを1行に収めるため）
    const ph = $('phase-indicator');
    ph.innerHTML = '';
    const part = t => { const s = document.createElement('span'); s.textContent = t; ph.append(s); };
    if (S.over === -1) part('引き分け！');
    else if (S.over !== null) part(`${S.players[S.over].name} の勝ち！`);
    else { part(`${S.turnNo}ターン目　`); part(`${S.players[S.turn].name}：${PHASE[S.phase]}`); }

    const btns = $('buttons');
    btns.innerHTML = '';
    const btn = (t, f, cls = '') => { const b = document.createElement('button'); b.textContent = t; b.className = cls; b.onclick = f; btns.append(b); };
    // 押し間違えたときに1手だけ戻せる（盤面が止まっているときだけ出る）。自分で両方打つ画面では、
    // ターンでない側にも出す（相手の手に【対抗】を合わせ損ねたとき用）。
    // 「アタックフェイズへ」「ファイナルフェイズへ」の文字の長さで位置が動かないよう、フェイズのボタンとは別に画面の左端へ置く
    const undo = $('undo-slot');
    undo.innerHTML = '';
    if (S.canUndo) { const b = document.createElement('button'); b.textContent = '1手戻す'; b.onclick = () => act({t: 'undo'}); undo.append(b); }
    if (myTurn && S.over === null && NEXT[S.phase]) {
        const b = document.createElement('button');
        b.textContent = NEXT[S.phase];
        b.className = S.phase === 'attack' && S.sel.length ? '' : 'primary';
        b.dataset.action = 'next';
        // 3DS版と同じく、メイン・アタック・ファイナルの終わりは「進む？」を確かめる。
        // チャージだけは「チャージしない」でそのまま進む。
        b.onclick = () => {
            if (REVIEW_URL) return;
            if (S.phase === 'charge') act({t: 'next'});
            else confirmNext();
        };
        btns.append(b);
    }
    // 「新しいゲーム」はめったに使わず押し間違えると困るので、ログと一緒に「メニュー」の引き出しに入れる
    btn('メニュー', e => { document.body.classList.toggle('log-open'); e.currentTarget.classList.toggle('on'); }, document.body.classList.contains('log-open') ? 'on' : '');
    // 盤面を見ている間は、ヘッダーの右端に「選ぶ画面に戻る」アイコンを出す（盤面に重ねない）
    if (peeking) {
        const b = document.createElement('button');
        b.className = 'peek-back';
        b.title = '選ぶ画面に戻る';
        b.setAttribute('aria-label', '選ぶ画面に戻る');
        b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.6 12s3.4-6 9.4-6 9.4 6 9.4 6-3.4 6-9.4 6S2.6 12 2.6 12Z"/><circle cx="12" cy="12" r="2.7"/><path d="M4.3 4.5l15.4 15"/></svg>';
        b.onclick = () => setPeeking(false);
        btns.append(b);
    }
    const menu = $('menu-buttons');
    menu.innerHTML = '';
    if (S.me !== -1) {
        const b = document.createElement('button');
        b.textContent = '新しいゲーム';
        b.onclick = () => confirm('最初からやり直しますか？') && act({t: 'new'});
        menu.append(b);
    }


    buildTargets();
    document.body.classList.toggle('board-pick', !peeking && boardPick(S.prompt));
    hidePreview();  // 描き直すとマウスを乗せていたカードが消え、離れたことが伝わらないため
    fieldNow.clear();
    side(op, $('top'), false);
    side(me, $('bottom'), true);
    fieldSeen = new Set(fieldNow);
    hand($('opponent-hand'), op, false);
    hand($('my-hand'), me, true);
    $('log').replaceChildren(...S.log.map(s => {
        const line = document.createElement('div');
        line.textContent = s;
        return line;
    }));
    const didUndo = !!(S.undoSeq && S.undoSeq !== undoSeen);
    renderCenter();
    queueFx();
    renderResult();
    animateMoves(before, didUndo);

    if (localConfirm && localConfirm.kind === 'attack' && (S.prompt || S.turn !== S.me || S.phase !== 'attack' || !S.sel.length)) localConfirm = null;  // 場面が変わったら確認は取り下げる
if (localConfirm && localConfirm.kind === 'next' && (S.prompt || S.turn !== S.me || !NEXT[S.phase])) localConfirm = null;
    // 質問が終わったら、盤面を見るモードと広げた手札を元に戻す
    if (!S.prompt && !localConfirm) { if (peeking) setPeeking(false); if (handUp) setHandUp(false); autoGaugeLeft = 0; }
    // ゲージを選ぶ質問は、盤面のゲージゾーンを大きくしたポップアップで選ばせる（帯は出さない）
    const gp = gaugePickPrompt(S.prompt);
    if (gp && !peeking) { hidePrompt(); showGaugePop(gp); }
    else {
        autoGaugeLeft = 0;
        hideGaugePop();
        if (S.prompt && !zoomPrompt()) showPrompt(S.prompt);
        else if (localConfirm) showLocalConfirm();
        else hidePrompt();
    }
    renderZoom();
    renderModeChoice();
    if (window.BF_REVIEW && window.BF_REVIEW.afterRender) window.BF_REVIEW.afterRender(S);
    else markReview();
    renderAttackArrows();
    if (!REVIEW_URL) autoPass();
}

window.addEventListener('resize', () => { if (S) renderAttackArrows(); });

// PC操作を速くするキーボード操作（Space: 対抗パス／アタック確定、Enter: 主ボタン／次フェイズ、Esc: キャンセル・戻る、1〜9: 選択肢）
document.addEventListener('keydown', e => {
    if (!S || REVIEW_URL || e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = (document.activeElement && document.activeElement.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    const zoomActive = $('zoom') && $('zoom').classList.contains('active');
    const barActive = $('prompt-bar') && $('prompt-bar').classList.contains('active');
    const gpActive = $('gauge-pop') && $('gauge-pop').classList.contains('active');
    const clickMatch = (sel, re) => {
        const b = [...document.querySelectorAll(sel)].find(x => !x.disabled && (!re || re.test(x.textContent)));
        if (b) { e.preventDefault(); b.click(); return true; }
        return false;
    };
    if (e.key === 'Escape') {
        if (zoomActive) return clickMatch('#zoom-buttons button', /戻る|キャンセル/);
        if (gpActive) return clickMatch('#gauge-pop button', /キャンセル/);
        if (barActive) return clickMatch('#prompt-bar .prompt-buttons button', /キャンセル|パス|もどる|移動しない|いいえ/);
        return;
    }
    if (e.key === ' ' || e.code === 'Space') {
        if (barActive && clickMatch('#prompt-bar .prompt-buttons button', /^パス$|^アタック$|^はい$/)) return;
        return;
    }
    if (e.key === 'Enter') {
        if (zoomActive) return clickMatch('#zoom-buttons button.primary');
        if (gpActive) return clickMatch('#gauge-pop button.primary');
        if (barActive) return clickMatch('#prompt-bar .prompt-buttons button.primary');
        if (!zoomActive && !barActive && !gpActive) return clickMatch('#buttons button.primary');
        return;
    }
    if (/^[1-9]$/.test(e.key)) {
        const idx = +e.key - 1;
        // カードを選ぶ質問では、選択肢の順番のカードを開く（Enter で決まる）
        const pr = !zoomActive && barActive && S.prompt, card = pr && !peeking && ((pr.cards && pr.cards[idx]) || (pr.targets && pr.targets[idx]));
        const target = card && card.uid != null && document.querySelector(`:is(.player-field, #my-hand, #prompt-bar) .card.targetable[data-uid="${card.uid}"]`);
        if (target) { e.preventDefault(); target.click(); return; }
        const list = zoomActive ? document.querySelectorAll('#zoom-buttons button')
            : barActive ? document.querySelectorAll('#prompt-bar .prompt-buttons button') : [];
        if (list[idx] && !list[idx].disabled) { e.preventDefault(); list[idx].click(); }
    }
});

// 振り返りの画面で、あなたとAIが選んだカードに色の枠を付ける（同じ名前が複数あれば、そのすべて）
function markReview() {
    if (!S || !S.review) return;
    const mark = (name, cls) => {
        if (!name) return;
        document.querySelectorAll('.card').forEach(e => {
            const n = e.querySelector('.card-name');
            if (n && n.textContent === name) e.classList.add(cls);
        });
    };
    mark(S.review.wantName, 'review-want');
    mark(S.review.gotName, 'review-got');
}

function showReviewBar() {
    if (!S || !S.review) return;
    const bar = document.createElement('div');
    bar.className = 'review-bar';
    const you = document.createElement('span');
    you.className = 'you';
    you.textContent = `あなた: ${S.review.want}`;
    const ai = document.createElement('span');
    ai.className = 'ai';
    ai.textContent = `AI: ${S.review.got}`;
    const idx = document.createElement('span');
    idx.className = 'idx';
    idx.textContent = `${S.review.k + 1} / ${S.review.total}`;
    bar.append(you, ai, idx);
    document.body.append(bar);
}

// 選択肢が1つだけの確認（「パス」だけ等）は、押さなくても自動で答える。
// 【対抗】の質問は、使える対抗がないときエンジン側が出さない。
let autoPassId = null;
function autoPass() {
    if (!S || !S.prompt || !S.prompt.labels || S.prompt.labels.length !== 1) return;
    if (autoPassId === S.prompt.id) return;
    autoPassId = S.prompt.id;
    setTimeout(() => {
        if (S && S.prompt && S.prompt.id === autoPassId) act({t: 'answer', id: S.prompt.id, i: 0});
    }, 150);
}
