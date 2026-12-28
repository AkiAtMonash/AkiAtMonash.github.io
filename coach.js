// 「指摘」ボタンは、ふだんの対戦でも出る。押すと、その瞬間の盤面つきで GitHub の issue になる。
// コーチモード（?coach=1）のときだけ、相手の手札も表で見せる。
// 対戦中は止めない（直すのは次の試合から）。ただし、書いている間だけはボットの手を止める。
//
// パソコンのサーバー（server.js）で遊ぶときは、送るとその場で issue ができる。
// 配信版（GitHub Pages）にはサーバーが無いので、代わりに GitHub の issue 作成画面を開く
// （トークンを配信ページに置かないため、最後の「Create」だけ本人が押す）。

// 画面の外（テスト）からも確かめられるよう、文面づくりだけをここにまとめる
const coachLink = (() => {
    const REPO = 'AkiAtMonash/PJ_buddyfight-app';
    const KIND_LABEL = {rule: 'ルール修正', play: '打ち方'};
    const short = (s, n) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);

    // 盤面の要点だけを、あとから読める行にする（サーバーの tools/coach.js と同じ形）
    const boardLines = s => {
        if (!s || !s.players) return '（盤面の情報なし）';
        const me = s.players[s.turn], foe = s.players[1 - s.turn];
        const cards = p => ['left', 'center', 'right'].map(a => p.field && p.field[a]).filter(Boolean).map(c => c.name).join(' / ') || 'なし';
        return [
            `${s.turnNo}ターン目 ${s.phase}（手番: ${me.name}）`,
            `${me.name}: ライフ${me.life} ゲージ${me.gauge} 手札${me.handCount} 場 ${cards(me)}`,
            `${foe.name}: ライフ${foe.life} ゲージ${foe.gauge} 手札${foe.handCount} 場 ${cards(foe)}`,
        ].join('\n');
    };

    // GitHub の「新しい issue」の画面の URL。タイトル・本文・ラベルを入れた状態で開く
    const issueUrl = ({text, expect, kind, seat, state}) => {
        const k = KIND_LABEL[kind] ? kind : 'rule';
        const title = `[${KIND_LABEL[k]}] ${short(text, 40) || '(一言なし)'}`;
        const body = [
            `## 気づいたこと`,
            text || '(なし)',
            ``,
            `## どう動くと思ったか`,
            expect || '(なし)',
            ``,
            `## 場面`,
            '```',
            boardLines(state),
            '```',
            ``,
            `- 種類: ${KIND_LABEL[k]}`,
            `- 席: ${seat === 1 ? '2P' : '1P'}`,
            `- 遊び方: スマホの配信版（GitHub Pages）`,
            ``,
            `_スマホの「指摘」ボタンから作成。_`,
        ].join('\n');
        return `https://github.com/${REPO}/issues/new?labels=${encodeURIComponent(KIND_LABEL[k])}`
            + `&title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
    };

    return {boardLines, issueUrl};
})();
if (typeof module !== 'undefined') module.exports = coachLink;

if (typeof document !== 'undefined') (() => {
    const isCoach = /[?&]coach=1/.test(location.search);
    // html にも付ける（盤面のカードの大きさは html の変数から決まるので、そこを上書きするため）
    if (isCoach) {
        document.body.classList.add('coach');
        document.documentElement.classList.add('coach');
    }

    // サーバーが無い配信版かどうか。配信版の socket-shim.js が付ける印とホスト名で先に決める。
    // 印が無い置き方でも、届くかどうかを読み込み時に確かめる
    // （押した瞬間に待つと、新しいタブを開く合図が切れて画面が開かなくなるため、先に決める）
    let staticSite = !!(window.BF_STATIC || /\.github\.io$/.test(location.hostname));
    if (!staticSite) fetch('/coach/reports?limit=1').then(r => { staticSite = !r.ok; }).catch(() => { staticSite = true; });

    const fab = document.createElement('button');
    fab.id = 'coach-fab';
    fab.type = 'button';
    fab.textContent = '指摘';
    fab.dataset.n = '0';

    const panel = document.createElement('div');
    panel.id = 'coach-panel';
    panel.hidden = true;
    panel.innerHTML = `
        <label for="coach-text">気づいたこと（一言）</label>
        <textarea id="coach-text" rows="2" placeholder="例: ここはセンターを空けずに攻撃してほしい"></textarea>
        <label for="coach-expect">どう動くと思ったか（任意）</label>
        <textarea id="coach-expect" rows="2" placeholder="例: ファイターに直接攻撃できるはず"></textarea>
        <label for="coach-kind">種類</label>
        <select id="coach-kind">
            <option value="rule">ルール（動きがおかしい）</option>
            <option value="play">打ち方（戦い方の指摘）</option>
        </select>
        <div id="coach-dest" hidden>
            <label>送り先</label>
            <div class="dest"><label><input type="checkbox" id="coach-issue" checked> GitHub の issue</label></div>
            <div class="dest" id="coach-ai"></div>
        </div>
        <div class="row">
            <button type="button" class="primary" id="coach-send">送る</button>
            <button type="button" id="coach-close">閉じる</button>
        </div>
        <div class="note" id="coach-note"></div>
        <div id="coach-answers"></div>`;
    document.body.append(fab, panel);

    // 広い画面では、頭・手札・質問・指摘を右の列にまとめる。
    // 盤面を左70%に詰めて縦を広く使えるようにするため（狭い画面は今まで通りの帯のまま）
    if (isCoach && matchMedia('(min-width: 1001px)').matches) {
        document.body.classList.add('coach-rail');
        document.documentElement.classList.add('coach-rail');
        const rail = document.createElement('aside');
        rail.id = 'coach-rail';
        // 並びは 頭 → 相手の手札 → 質問 → 指摘の入力欄 → 自分の手札。自分は列の一番下に付く
        for (const id of ['header-bar', 'opponent-hand', 'prompt-bar']) {
            const el = document.getElementById(id);
            if (el) rail.append(el);
        }
        rail.append(panel);
        const mine = document.getElementById('my-hand');
        if (mine) rail.append(mine);
        document.body.append(rail);
    }

    // ヘッダーの「メニュー」の隣に置く。ヘッダーは描き直すたびに中身が消えるので、消えたら入れ直す
    const mount = () => {
        const host = document.getElementById('buttons');
        if (host && !host.contains(fab)) host.append(fab);
    };
    const host = document.getElementById('buttons');
    if (host) new MutationObserver(mount).observe(host, {childList: true});
    mount();

    const $ = id => document.getElementById(id);
    const note = msg => { $('coach-note').textContent = msg; };
    let sent = 0;

    // 「AI に理由を聞く」送り先（Claude Code・Antigravity・OpenCode）。この PC に CLI があるものだけ出す。
    // 選んだ送り先は次の試合でも覚えておく
    const ASK_KEY = 'bf-coach-ask';
    const savedAsk = (() => { try { return JSON.parse(localStorage.getItem(ASK_KEY)) || {}; } catch (e) { return {}; } })();
    const askBoxes = () => [...document.querySelectorAll('#coach-ai input[type=checkbox]')];
    const saveAsk = () => {
        const o = {issue: $('coach-issue').checked};
        for (const b of askBoxes()) o[b.value] = b.checked;
        try { localStorage.setItem(ASK_KEY, JSON.stringify(o)); } catch (e) { /* 覚えられなくても送れる */ }
    };
    if (savedAsk.issue === false) $('coach-issue').checked = false;
    $('coach-issue').onchange = saveAsk;
    const loadTargets = () => fetch('/coach/ask-targets').then(r => r.ok ? r.json() : null).then(d => {
        const list = (d && d.targets || []).filter(t => t.ok);
        if (!list.length) return;
        $('coach-ai').innerHTML = list.map(t => `<label><input type="checkbox" value="${t.id}"${savedAsk[t.id] ? ' checked' : ''}> ${t.name}に理由を聞く</label>`).join('');
        for (const b of askBoxes()) b.onchange = saveAsk;
        $('coach-dest').hidden = false;
    }).catch(() => {});
    if (!staticSite) loadTargets();

    // AI の答え。送った指摘ごとに、送り先ごとの状態（考え中・答え・失敗）を並べる
    const answers = [];   // {id, text, tools: {tool: {name, status, answer, error}}}
    const esc = t => String(t ?? '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
    const drawAnswers = () => {
        $('coach-answers').innerHTML = answers.slice().reverse().map(a => `
            <div class="ans">
                <div class="q">「${esc(a.text)}」</div>
                ${Object.values(a.tools).map(t => `<details${t.status === 'answered' ? ' open' : ''}>
                    <summary>${esc(t.name)}：${t.status === 'asking' ? '考え中…' : t.status === 'answered' ? '答え' : '失敗'}</summary>
                    <div class="body">${esc(t.status === 'answered' ? t.answer : t.error || '')}</div>
                </details>`).join('')}
            </div>`).join('');
    };

    // 書いている間はボットの手を止める（止めないと盤面が変わり、パスや対抗の画面が入力欄の上に出る）。
    // 止めたまま試合が進まなくならないよう、サーバー側は期限つき。開いている間だけ延ばす。
    // 配信版はサーバーの代わりに、同じ端末で動くボットの作業役へ伝える
    const hold = sec => staticSite ? Promise.resolve(window.BF_COACH_PAUSE && window.BF_COACH_PAUSE(sec)) : fetch('/coach/pause', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({sec}),
        keepalive: true,
    }).catch(() => {});
    let holdTimer = null;
    const setHold = on => {
        clearInterval(holdTimer);
        holdTimer = null;
        hold(on ? 300 : 0);
        if (on) holdTimer = setInterval(() => hold(300), 60 * 1000);
    };
    window.addEventListener('pagehide', () => hold(0));   // 画面を閉じたら動かし直す

    fab.onclick = () => {
        fab.classList.remove('has-answer');
        panel.hidden = !panel.hidden;
        if (!panel.hidden) {
            setHold(true);
            note(staticSite ? '送ると GitHub の画面が開くのだ' : 'ボットの動きを止めています（閉じると再開）');
            $('coach-text').focus();
        } else {
            setHold(false);
        }
    };
    $('coach-close').onclick = () => { panel.hidden = true; setHold(false); };

    $('coach-send').onclick = async () => {
        const text = $('coach-text').value.trim();
        const expect = $('coach-expect').value.trim();
        if (!text && !expect) return note('一言を書いてください');
        const seat = (typeof S !== 'undefined' && S && (S.me === 0 || S.me === 1)) ? S.me : 0;
        // 配信版はサーバーが無いので、その場の盤面つきで GitHub の issue 作成画面を開く
        if (staticSite) {
            const url = coachLink.issueUrl({text, expect, kind: $('coach-kind').value, seat, state: typeof S === 'undefined' ? null : S});
            if (!window.open(url, '_blank', 'noopener')) return note('GitHub の画面を開けませんでした');
            $('coach-text').value = '';
            $('coach-expect').value = '';
            note('GitHub の画面を開いたのだ。「Create」を押すと記録されるのだ');
            return;
        }
        note('送信中…');
        try {
            const ask = askBoxes().filter(b => b.checked).map(b => b.value);
            const issue = $('coach-issue').checked;
            if (!issue && !ask.length) return note('送り先を1つ以上選んでください');
            const res = await fetch('/coach/comment', {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({seat, text, expect, kind: $('coach-kind').value, ask, issue}),
            });
            const out = await res.json();
            if (!res.ok) return note(out.error || '送れませんでした');
            if (out.ask && out.ask.length) {
                const names = Object.fromEntries(askBoxes().map(b => [b.value, b.parentElement.textContent.replace('に理由を聞く', '').trim()]));
                answers.push({id: out.id, text: text || expect, tools: Object.fromEntries(out.ask.map(t => [t, {name: names[t] || t, status: 'asking'}]))});
                drawAnswers();
            }
            $('coach-text').value = '';
            $('coach-expect').value = '';
            sent++;
            fab.dataset.n = String(sent);
            // 送れたら画面はすぐ閉じる。送った件数はボタンのバッジに出る
            panel.hidden = true;
            setHold(false);
        } catch (e) {
            note('送れませんでした: ' + e.message);
        }
    };

    // issue ができたら知らせる（作成はサーバーの裏で進む）
    if (typeof socket !== 'undefined' && socket && socket.on) {
        socket.on('coach-report', m => {
            if (m && m.issueUrl && !panel.hidden) note('issue を作りました: ' + m.issueUrl);
        });
        // AI の答えが返ってきたら、その指摘の欄に入れる。閉じていればボタンに印を付ける
        socket.on('coach-answer', m => {
            const a = m && answers.find(x => x.id === m.id);
            if (!a) return;   // ほかの人（別の画面）が送った指摘
            a.tools[m.tool] = {...a.tools[m.tool], name: m.name, status: m.status, answer: m.answer, error: m.error};
            drawAnswers();
            if (m.status !== 'asking' && panel.hidden) fab.classList.add('has-answer');
        });
    }

    // 送れたらパネルは自動で閉じる（送った件数はボタンのバッジに出る）
})();
