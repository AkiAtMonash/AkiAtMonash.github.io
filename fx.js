// 演出の試作（?fx=1 のときだけ動く）。
// 本物の画面（index.html / game.js）にそのまま重ねて、実際の対戦で確かめるためのもの。
// 決まったら game.js と styles.css に取り込む。
//
// 入っているもの
//   ダメージ：中央に「1P」と残りライフ。赤い縁、画面の縁が赤く光る、少し揺れる、数字が小刻みに減る
//   回復　　：同じ形で緑。揺れなし、数字は増える
//   召喚陣　：置き場と同じ大きさの六芒星の陣。出て、カードが上から落ちて、白く光って消える
//   演出カタログ：右下のボタンから、8つの場面を1つずつ確かめられる
//   盤面を見る／元に戻す：ポップアップをどけて盤面だけ見る
(() => {
    if (typeof showFx !== 'function' || typeof S === 'undefined') return;
    // ?fx=1 を付けたときだけ、演出カタログ（場面を1つずつ試す一覧）を出す。
    // ダメージ・回復・コールの演出と「盤面を見る」は、ふだんの対戦でも動く
    const demo = /[?&]fx=1/.test(location.search);

    const $ = s => document.querySelector(s);
    const $$ = s => [...document.querySelectorAll(s)];
    const wait = ms => new Promise(r => setTimeout(r, ms));
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

    const layer = document.createElement('div');
    layer.id = 'fx2';
    document.body.append(layer);

    const rectOf = el => el && el.getBoundingClientRect();
    const boardRect = () => (rectOf($('.board')) || rectOf($('#game-container')) || {left: 0, top: 0, width: innerWidth, height: innerHeight});
    const mySeat = () => (S.me === -1 ? 0 : S.me);

    // ワールドごとの色（召喚陣に混ぜる）
    const WORLD_COLORS = {
        'ドラゴンワールド': '#ff6a4a',
        'デンジャーワールド': '#ff8a3d',
        'マジックワールド': '#b479ff',
        'カタナワールド': '#5aa8ff',
        'エンシェントワールド': '#63d68b',
        'ダンジョンワールド': '#c98a5e',
        'ダークネスドラゴンワールド': '#a86bff',
        'レジェンドワールド': '#ffd24a',
        'ヒーローワールド': '#ff6fa8',
        'スタードラゴンワールド': '#8fe0ff',
    };
    const worldColor = seat => {
        const p = S.players && S.players[seat];
        const name = (p && p.flagCard && p.flagCard.name) || '';
        for (const k of Object.keys(WORLD_COLORS)) if (name.indexOf(k) === 0) return WORLD_COLORS[k];
        return '#8fd3ff';
    };
    const seatLabel = seat => `${seat + 1}P`;

    // ===== 進行5：どちらの手かを左右の端に出す =====
    const actLabel = (seat, text) => {
        if (seat == null || seat < 0) return;
        const el = document.createElement('div');
        el.className = `fx2-act ${seat === mySeat() ? 'left' : 'right'}`;
        el.textContent = text;
        layer.append(el);
        requestAnimationFrame(() => el.classList.add('show'));
        setTimeout(() => el.remove(), 1200);
    };
    const seatOfName = name => {
        const i = (S.players || []).findIndex(p => p.name === name);
        return i === -1 ? null : i;
    };

    // ===== 画面の縁の光・揺れ・光の粒 =====
    const vignette = (color, ms = 400) => {
        const el = document.createElement('div');
        el.className = 'fx2-vignette';
        el.style.setProperty('--vc', color);
        layer.append(el);
        el.animate([{opacity: 0}, {opacity: 0.85, offset: 0.3}, {opacity: 0}], {duration: ms, easing: 'ease-out'});
        setTimeout(() => el.remove(), ms + 60);
    };
    const shake = (px = 2.5, ms = 160) => {
        if (reduce) return;
        const app = $('#app') || document.body;
        app.animate([
            {transform: 'translate(0,0)'},
            {transform: `translate(${px}px, ${-px}px)`, offset: 0.2},
            {transform: `translate(${-px}px, ${px}px)`, offset: 0.4},
            {transform: `translate(${px * 0.6}px, ${px * 0.4}px)`, offset: 0.6},
            {transform: `translate(${-px * 0.4}px, ${-px * 0.3}px)`, offset: 0.8},
            {transform: 'translate(0,0)'},
        ], {duration: ms, easing: 'ease-out'});
    };
    const sparks = (r, color) => {
        const n = reduce ? 0 : 10;
        for (let i = 0; i < n; i++) {
            const s = document.createElement('i');
            s.className = 'fx2-spark';
            s.style.left = `${r.left + r.width / 2}px`;
            s.style.top = `${r.top + r.height / 2}px`;
            s.style.background = i % 2 ? '#fff' : color;
            layer.append(s);
            const a = (Math.PI * 2 * i) / n + Math.random() * 0.4;
            const d = 26 + Math.random() * 26;
            s.animate([
                {transform: 'translate(-50%,-50%) scale(1)', opacity: 1},
                {transform: `translate(calc(-50% + ${Math.cos(a) * d}px), calc(-50% + ${Math.sin(a) * d}px)) scale(.2)`, opacity: 0},
            ], {duration: 420 + Math.random() * 160, easing: 'cubic-bezier(.1,.7,.3,1)'});
            setTimeout(() => s.remove(), 620);
        }
    };

    // ===== 召喚陣（置き場と同じ大きさ・六芒星・白く光って溶ける） =====
    const hexPoints = (cx, cy, rad, rot = 0) =>
        [...Array(6)].map((_, i) => {
            const a = (Math.PI / 3) * i - Math.PI / 2 + rot;
            return `${(cx + Math.cos(a) * rad).toFixed(2)},${(cy + Math.sin(a) * rad).toFixed(2)}`;
        }).join(' ');
    const summonSvg = color => `
        <svg viewBox="0 0 100 100" aria-hidden="true">
            <circle class="glow" cx="50" cy="50" r="48" fill="${color}" opacity=".16"/>
            <circle class="line" cx="50" cy="50" r="46" stroke="#fff" stroke-width="1.1" fill="none" opacity=".95"/>
            <circle class="line" cx="50" cy="50" r="40" stroke="#fff" stroke-width=".6" fill="none" opacity=".55"/>
            <circle class="line" cx="50" cy="50" r="30" stroke="${color}" stroke-width=".9" fill="none" opacity=".9"/>
            <polygon points="${hexPoints(50, 50, 42)}" stroke="#fff" stroke-width="1" fill="none" opacity=".9"/>
            <polygon points="${hexPoints(50, 50, 42, Math.PI / 6)}" stroke="#fff" stroke-width="1" fill="none" opacity=".9"/>
            ${[...Array(12)].map((_, i) => `<rect x="49" y="2.5" width="2" height="4.5" fill="${color}" transform="rotate(${i * 30} 50 50)" opacity=".85"/>`).join('')}
        </svg>`;

    // カードを上から落とす（見えている本物のカードは、落ちる間だけ隠す）
    const dropCard = (rect, card, hideEl, holdMs = 0) => {
        const src = card && (card.img || card.local);
        if (!src) return wait(0);
        const img = document.createElement('img');
        img.className = 'fx2-drop';
        img.src = src;
        img.alt = '';
        Object.assign(img.style, {
            left: `${rect.left}px`, top: `${rect.top}px`,
            width: `${rect.width}px`, height: `${rect.height}px`,
        });
        layer.append(img);
        const a = img.animate([
            {transform: 'translateY(-42px) scale(1.18)', opacity: 0.35},
            {transform: 'translateY(0) scale(1)', opacity: 1},
        ], {duration: 230, easing: 'cubic-bezier(.4,0,.7,1)', fill: 'forwards'});
        setTimeout(() => {
            if (hideEl) hideEl.style.visibility = '';
        }, 220);
        return a.finished.then(async () => {
            // 見本では、置いたカードを少しの間そのまま見せる（本物の対戦では消さない）
            if (holdMs) {
                await wait(holdMs);
                img.animate([{opacity: 1}, {opacity: 0}], {duration: 220, fill: 'forwards'});
                await wait(230);
            }
            img.remove();
        });
    };

    const summonAt = async (el, {color = '#8fd3ff', card = null, hideEl = null, holdMs = 0} = {}) => {
        const r = rectOf(el) || (() => { const b = boardRect(); return {left: b.left + b.width / 2, top: b.top + b.height / 2, width: 90, height: 90}; })();
        const size = Math.max(76, Math.min(r.width, r.height) * 1.12);
        const box = document.createElement('div');
        box.className = 'fx2-summon';
        Object.assign(box.style, {
            left: `${r.left + r.width / 2 - size / 2}px`,
            top: `${r.top + r.height / 2 - size / 2}px`,
            width: `${size}px`, height: `${size}px`,
        });
        box.innerHTML = summonSvg(color);
        layer.append(box);

        // 0.15秒で出る
        await box.animate([{opacity: 0, transform: 'scale(.55) rotate(-18deg)'}, {opacity: 1, transform: 'scale(1) rotate(0deg)'}],
            {duration: 150, easing: 'cubic-bezier(.2,.9,.2,1)', fill: 'forwards'}).finished;

        // 0.25秒ほど、ゆっくり12度だけ回る
        box.animate([{transform: 'rotate(0deg)'}, {transform: 'rotate(12deg)'}], {duration: 250, fill: 'forwards'});
        await wait(250);

        // カードが落ちて、白く光って散る
        if (hideEl) hideEl.style.visibility = 'hidden';
        dropCard(r, card, hideEl, holdMs);
        const flash = document.createElement('div');
        flash.className = 'fx2-summon-flash';
        Object.assign(flash.style, {left: `${r.left + r.width / 2 - size / 2}px`, top: `${r.top + r.height / 2 - size / 2}px`, width: `${size}px`, height: `${size}px`});
        layer.append(flash);
        flash.animate([{opacity: 0, transform: 'scale(.6)'}, {opacity: 1, offset: 0.25}, {opacity: 0, transform: 'scale(1.15)'}],
            {duration: 380, easing: 'ease-out'});
        sparks(r, color);
        box.animate([{opacity: 1}, {opacity: 0}], {duration: 200, fill: 'forwards'});
        await wait(210);
        box.remove();
        setTimeout(() => flash.remove(), 400);
    };

    // ===== ライフ（ダメージ・回復） =====
    const countTile = (seat, from, to, ms = 100) => {
        const el = document.querySelector(`.life[data-p="${seat}"] .life-display`);
        if (!el) return;
        const dir = to > from ? 1 : -1;
        let n = from;
        el.textContent = n;
        const timer = setInterval(() => {
            if (n === to) { clearInterval(timer); return; }
            n += dir;
            el.textContent = n;
            el.animate([{transform: 'scale(1.12)'}, {transform: 'scale(1)'}], {duration: 90, easing: 'ease-out'});
        }, ms);
    };

    // kind: 'damage'（殴られた）／'cost'（ライフを払った）／'heal'（回復）
    const showLifeFx = async (seat, from, to, kind) => {
        const dmg = kind === 'damage';
        const pay = kind === 'cost';
        const minus = kind !== 'heal';
        const color = dmg || pay ? '#ff4d4d' : '#4ade80';
        const label = seatLabel(seat);
        const el = document.createElement('div');
        el.className = `fx2-life ${minus ? 'damage' : 'heal'}`;
        el.innerHTML = `<small>${label}</small><b></b>`;
        const b = el.querySelector('b');
        b.textContent = from;
        layer.append(el);

        // 中央のポップアップは最初から出す（数字はこの中で減る／増える）
        el.animate([{opacity: 0, transform: 'translate(-50%,-50%) scale(.78)'},
            {opacity: 1, transform: 'translate(-50%,-50%) scale(1)'}],
            {duration: 170, easing: 'cubic-bezier(.2,1.3,.4,1)', fill: 'forwards'});

        if (dmg) {
            vignette('#ff2b2b', 420);
            shake(2.5, 160);
        } else if (!pay) {
            vignette('#2ee06a', 360);
        }

        // 数字は0.1秒ずつ減る／増える。1つ進むたびに小さく跳ねる
        const dir = to > from ? 1 : -1;
        countTile(seat, from, to, 100);
        await wait(120);
        let n = from;
        const step = async () => {
            if (n === to) return;
            n += dir;
            b.textContent = n;
            b.animate([{transform: 'scale(1.28)'}, {transform: 'scale(1)'}], {duration: 110, easing: 'ease-out'});
            await wait(100);
            return step();
        };
        await step();
        // 最後の数字で少し大きく止まる
        b.animate([{transform: 'scale(1.3)'}, {transform: 'scale(1)'}], {duration: 260, easing: 'cubic-bezier(.2,1.4,.4,1)'});
        await wait(600);

        // ダメージ／回復の数字を上に飛ばす（ライフを払ったときも − で出す）
        const delta = document.createElement('div');
        delta.className = `fx2-delta ${minus ? 'damage' : 'heal'}`;
        delta.textContent = minus ? `−${Math.abs(from - to)}` : `＋${Math.abs(to - from)}`;
        const r = rectOf(document.querySelector(`.life[data-p="${seat}"]`));
        if (r) { delta.style.left = `${r.left + r.width / 2}px`; delta.style.top = `${r.top + r.height / 2}px`; }
        layer.append(delta);
        delta.animate([{opacity: 0, transform: 'translate(-50%,-50%) scale(.6)'},
            {opacity: 1, transform: 'translate(-50%,-50%) scale(1)', offset: 0.25},
            {opacity: 1, offset: 0.7},
            {opacity: 0, transform: 'translate(-50%,-150%) scale(1.05)'}],
            {duration: 900, easing: 'ease-out', fill: 'forwards'});
        setTimeout(() => delta.remove(), 950);

        el.animate([{opacity: 1}, {opacity: 0, transform: 'translate(-50%,-56%) scale(.98)'}],
            {duration: 260, easing: 'ease-out', fill: 'forwards'});
        await wait(270);
        el.remove();
        // 見本で動かした数字は、本物のライフに戻す（対戦の状態を壊さない）
        const tile = document.querySelector(`.life[data-p="${seat}"] .life-display`);
        const real = S.players[seat] && S.players[seat].life;
        if (tile && real != null) tile.textContent = real;
    };

    // ===== 本物の演出を包む =====
    const orig = window.showFx;
    const callEffect = async (f, original) => {
        const seat = seatOfName(f.by);
        const uid = f.card && f.card.uid;
        let el = null;
        for (let i = 0; i < 12 && uid != null; i++) {
            el = document.querySelector(`.player-field .card[data-uid="${uid}"]`);
            if (el) break;
            await wait(40);
        }
        // 普通のコール・装備でも、元の「コール」のカットイン（画面中央の帯＋カード）を出し、
        // 召喚陣と同時に流す。小さな「コール」ラベルは出さない（2026-12-14 本人の指定）
        await Promise.all([
            original(f),
            summonAt(el || $(`.player-field .card`), {
                color: worldColor(seat == null ? mySeat() : seat),
                card: f.card,
                hideEl: el,
            }),
        ]);
    };

    // 実際の対戦で演出が呼ばれたかを確かめるための記録（確認用）
    window.__fx2 = {calls: 0, kinds: {}};
    window.showFx = async function (f) {
        window.__fx2.calls++;
        window.__fx2.kinds[f.kind] = (window.__fx2.kinds[f.kind] || 0) + 1;
        if (f.kind === 'lifeCost') {
            const p = S.players[f.to];
            if (!p) return orig(f);
            const n = parseInt(f.text, 10) || 0;
            const after = p.life;
            const before = Math.min(99, after + n);
            actLabel(f.to, 'ライフを払った');
            return showLifeFx(f.to, before, after, 'cost');
        }
        if (f.kind === 'damage' || f.kind === 'heal') {
            const p = S.players[f.to];
            if (!p) return orig(f);
            const n = parseInt(f.text, 10) || 0;
            const after = p.life;
            const before = f.kind === 'damage' ? Math.min(99, after + n) : Math.max(0, after - n);
            actLabel(f.to, f.kind === 'damage' ? 'ダメージ' : '回復');
            return showLifeFx(f.to, before, after, f.kind);
        }
        if (f.kind === 'call' || f.kind === 'equip') return callEffect(f, orig);
        return orig(f);
    };

    // ===== 盤面を見る／元に戻す（メニューの左） =====
    const peekOn = on => {
        document.body.classList.toggle('fx-peek', on);
        syncPeekButton();
    };
    const syncPeekButton = () => {
        const btns = $('#buttons');
        if (!btns) return;
        const existing = btns.querySelector('.peek-restore');
        if (!document.body.classList.contains('fx-peek')) { if (existing) existing.remove(); return; }
        if (existing) return;
        const b = document.createElement('button');
        b.className = 'peek-restore';
        b.textContent = '元に戻す';
        b.onclick = () => peekOn(false);
        const menu = [...btns.querySelectorAll('button')].find(x => x.textContent === 'メニュー');
        if (menu) btns.insertBefore(b, menu); else btns.append(b);
    };
    const addPeek = el => {
        if (!el) return;
        const box = el.querySelector('.modal-content, .zoom-box, .gauge-pop-box, .result-box') || el;
        if (box.querySelector(':scope > .peek-btn')) return;
        const b = document.createElement('button');
        b.className = 'peek-btn';
        b.type = 'button';
        b.title = '盤面を見る';
        b.setAttribute('aria-label', '盤面を見る');
        b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.6 12s3.4-6 9.4-6 9.4 6 9.4 6-3.4 6-9.4 6S2.6 12 2.6 12Z"/><circle cx="12" cy="12" r="2.7"/></svg><span>盤面を見る</span>';
        b.onclick = e => { e.stopPropagation(); peekOn(true); };
        box.append(b);
    };
    for (const id of ['prompt', 'zoom', 'gauge-pop', 'result']) addPeek(document.getElementById(id));

    // 画面を描き直しても「元に戻す」が消えないようにする
    const origRender = window.render;
    if (typeof origRender === 'function') {
        window.render = function () {
            const r = origRender.apply(this, arguments);
            syncPeekButton();
            return r;
        };
    }

    // ===== 演出カタログ =====
    const meField = () => (S.players && S.players[mySeat()] && S.players[mySeat()].field) || {};
    const foeSeat = () => 1 - mySeat();
    const firstHandCard = () => {
        const p = S.players && S.players[mySeat()];
        return p && p.hand && p.hand[0];
    };
    // 自分の置き場（下側）を使う。最初の .player-field は相手側なので、必ず #bottom から探す
    const zoneOf = which => $(`#bottom .${which}`) || $(`#bottom .card`) || $('.player-field .${which}');
    const caption = text => { const c = $('#fx-caption'); if (c) { c.textContent = text; c.classList.remove('show'); void c.offsetWidth; c.classList.add('show'); } };

    const scenes = {
        call: async () => {
            caption('コール：召喚陣＋カードが落ちる');
            const seat = mySeat();
            // 空いている置き場を選ぶ（どこも埋まっていればセンターに重ねて見せる）
            const empty = ['center', 'left', 'right'].map(k => $(`#bottom .${k}`)).find(el => el && !el.querySelector('.card'));
            const el = empty || zoneOf('center');
            const zoneCard = el && el.querySelector('.card');
            const img = zoneCard && zoneCard.querySelector('img');
            const card = img ? {img: img.src} : firstHandCard();
            if (!card) { caption('コール：手札にカードがありません'); return; }
            // 置いたカードは1.2秒そのまま見せる（本物の対戦では本当に場に残る）
            await summonAt(el, {color: worldColor(seat), card, hideEl: zoneCard, holdMs: 1200});
        },
        buddy: async () => {
            caption('バディコール：召喚陣＋カットイン');
            const seat = mySeat();
            const card = firstHandCard();
            await orig({kind: 'call', text: 'バディコール', by: S.players[seat].name, card});
            await summonAt(zoneOf('center'), {color: worldColor(seat), card});
        },
        damage: async () => {
            const seat = mySeat();
            const life = S.players[seat].life;
            const after = Math.max(1, life - 3);
            caption(`ダメージ（−3）：${seatLabel(seat)} のライフ ${life} → ${after}`);
            await showLifeFx(seat, life, after, 'damage');
        },
        heal: async () => {
            const seat = mySeat();
            const life = S.players[seat].life;
            const after = Math.min(99, life + 2);
            caption(`回復（＋2）：${seatLabel(seat)} のライフ ${life} → ${after}`);
            await showLifeFx(seat, life, after, 'heal');
        },
        battle: async () => {
            caption('攻撃の対決：対決表示 → ダメージ');
            const fieldOf = seat => (S.players[seat] && S.players[seat].field) || {};
            const monsters = seat => ['center', 'left', 'right'].map(k => fieldOf(seat)[k]).filter(Boolean);
            // どちらの場でも、いるモンスターを攻撃側にする（いなければ手札の1枚で代用）
            let atkSeat = mySeat();
            let attacker = monsters(atkSeat)[0];
            if (!attacker) { atkSeat = foeSeat(); attacker = monsters(atkSeat)[0]; }
            if (!attacker) attacker = firstHandCard();
            if (!attacker) { caption('対決：場にも手札にもカードがありません'); return; }
            const defSeat = 1 - atkSeat;
            const defender = monsters(defSeat)[0] || null;
            const defenderVisual = defender || (S.players[defSeat] && S.players[defSeat].flagCard) || null;

            const box = document.createElement('div');
            box.className = 'fx2-faceoff';
            const side = (c, cls) => `<div class="faceoff-side ${cls}">
                <div class="faceoff-cards"></div>
                <div class="faceoff-badge">${cls === 'atk'
                    ? `攻撃力 <b>${c.pow ?? '-'}</b> / 打撃力 <b>${c.crit ?? '-'}</b>`
                    : (c ? `防御力 <b>${c.def ?? '-'}</b>` : `<b>ファイター</b>`)}</div>
            </div>`;
            box.innerHTML = side(attacker, 'atk') + '<div class="faceoff-vs">VS</div>'
                + side(defenderVisual || {pow: '-', crit: '-', def: '-'}, 'def');
            layer.append(box);
            const slots = box.querySelectorAll('.faceoff-cards');
            if (attacker.type) slots[0].append(cardEl(attacker));
            if (defenderVisual) slots[1].append(cardEl(defenderVisual));
            await wait(1300);
            box.animate([{opacity: 1}, {opacity: 0}], {duration: 200, fill: 'forwards'});
            await wait(220);
            box.remove();

            const life = S.players[defSeat].life;
            const dmg = defender ? Math.max(1, (attacker.crit || 1)) : Math.max(1, (attacker.crit || 1));
            const after = Math.max(1, life - dmg);
            caption(`攻撃の対決：${seatLabel(defSeat)} のライフ ${life} → ${after}`);
            actLabel(atkSeat, 'アタック');
            await showLifeFx(defSeat, life, after, 'damage');
        },
        win: async () => {
            caption('勝利：盤面を暗くして勝者を出す');
            const seat = mySeat();
            const el = document.createElement('div');
            el.className = 'fx2-win';
            el.innerHTML = `<div class="w">勝利！</div><div class="n">${S.players[seat].name} の勝ち</div>`;
            layer.append(el);
            el.animate([{opacity: 0}, {opacity: 1}], {duration: 350, fill: 'forwards'});
            await wait(1900);
            el.animate([{opacity: 1}, {opacity: 0}], {duration: 250, fill: 'forwards'});
            await wait(260);
            el.remove();
        },
        turn: async () => {
            caption('ターン開始の帯');
            await orig({kind: 'phase', text: `${S.players[mySeat()].name}のターン`});
        },
        charge: async () => {
            caption('チャージ＆ドロー：カードが飛ぶ');
            const hand = document.querySelector('#my-hand .card');
            const gauge = document.querySelector('#bottom .gauge') || document.querySelector('.player-field .gauge');
            if (!hand || !gauge) { caption('チャージ＆ドロー：手札かゲージがありません'); return; }
            const from = rectOf(hand), to = rectOf(gauge);
            // チャージでゲージに行くカードは裏向き（本物のゲージと同じ）
            const ghost = document.createElement('div');
            ghost.className = 'fx2-fly face-down';
            Object.assign(ghost.style, {left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, height: `${from.height}px`});
            layer.append(ghost);
            ghost.animate([
                {transform: 'translate(0,0) scale(1)', opacity: 1},
                {transform: `translate(${to.left + to.width / 2 - from.left - from.width / 2}px, ${to.top + to.height / 2 - from.top - from.height / 2}px) scale(.55) rotate(90deg)`, opacity: 0.15},
            ], {duration: 520, easing: 'cubic-bezier(.3,.7,.3,1)', fill: 'forwards'});
            await wait(540);
            ghost.remove();

            // ゲージの枚数を1枚増やして見せる（本物の対戦の状態は変えず、1.2秒後に戻す）
            const stack = document.querySelector('#bottom .gauge-stack');
            const counter = document.querySelector('#bottom .gauge .zone-count');
            if (stack) {
                const n = stack.querySelectorAll('.card').length;
                const temp = document.createElement('div');
                temp.className = 'card face-down fx2-temp-gauge';
                temp.style.setProperty('--i', n);
                temp.style.setProperty('--n', n + 1);
                stack.append(temp);
                const before = counter ? counter.textContent : null;
                if (counter) counter.textContent = n + 1;
                await wait(1200);
                temp.animate([{opacity: 1}, {opacity: 0}], {duration: 200, fill: 'forwards'});
                await wait(220);
                temp.remove();
                if (counter && before != null) counter.textContent = before;
            }
        },
    };

    if (!demo) return;
    const catalog = document.createElement('div');
    catalog.id = 'fx-catalog';
    catalog.innerHTML = `
        <div class="head"><span>演出カタログ</span><button type="button" class="fold" title="たたむ">−</button></div>
        <div class="list">
            <button data-scene="call">コール</button>
            <button data-scene="buddy">バディコール</button>
            <button data-scene="damage">ダメージ −3</button>
            <button data-scene="heal">回復 ＋2</button>
            <button data-scene="battle">攻撃の対決</button>
            <button data-scene="win">勝利</button>
            <button data-scene="turn">ターン開始</button>
            <button data-scene="charge">チャージ＆ドロー</button>
        </div>`;
    document.body.append(catalog);
    const cap = document.createElement('div');
    cap.id = 'fx-caption';
    document.body.append(cap);
    // 場面が重ならないように、1つ終わるまで次は始めない
    let busy = false;
    catalog.querySelectorAll('[data-scene]').forEach(b => {
        b.onclick = async () => {
            const s = scenes[b.dataset.scene];
            if (!s || busy) return;
            busy = true;
            catalog.classList.add('busy');
            try { await s(); } finally { busy = false; catalog.classList.remove('busy'); }
        };
    });
    catalog.querySelector('.fold').onclick = e => {
        catalog.classList.toggle('folded');
        e.currentTarget.textContent = catalog.classList.contains('folded') ? '＋' : '−';
    };
    cap.addEventListener('animationend', () => cap.classList.remove('show'));
})();
