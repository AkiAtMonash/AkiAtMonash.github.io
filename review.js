// 振り返り画面（?review= / review.html）— Pixel 9a 縦1画面完結ワークベンチ
// 「大きい違い」のみを表示し、盤面の枠・矢印・具体的理由・判定保存・GitHub指示送信（「これで強くして」）まで1画面で完結させる。
(() => {
    const params = new URLSearchParams(location.search);
    const MATCH_PARAM = params.get('match');
    const REVIEW_PARAM = params.get('review') || (document.documentElement.dataset.reviewMode ? (MATCH_PARAM ? `./matches/${MATCH_PARAM}/index.json` : './latest/index.json') : null);
    if (!REVIEW_PARAM) return;
    // 横並び表示の中の1枚（?embed=1）：盤面だけを出す。上の帯・下のパネル・スワイプ移動は使わない
    const EMBED = params.get('embed') === '1';
    if (EMBED) document.documentElement.classList.add('rv-embed');
    if (EMBED && params.get('who') === '1') document.documentElement.classList.add('rv-embed-who');

    const GITHUB_REPO = 'AkiAtMonash/PJ_buddyfight-app';
    const ISSUE_LABEL = '振り返り指示';

    const VERDICTS = [
        {id: 'ok', label: '✓ AI採用', longLabel: 'AIの手を採用'},
        {id: 'bot_right', label: '★ ボット', longLabel: 'ボットの方が正しい'},
        {id: 'change_fix', label: '✎ 指示', longLabel: 'コメントの指示どおり直す'},
        {id: 'hold', label: '⏸ 保留', longLabel: '保留'},
    ];
    const VERDICT_LONG = Object.fromEntries(VERDICTS.map(v => [v.id, v.longLabel]));

    let indexData = null;
    let baseDir = '/review';
    let majorList = [];          // 大きい違いのみ
    let currentK = null;
    let currentState = null;
    const stateCache = new Map();
    const feedbackMap = new Map(); // k -> {verdict, comment, updatedAt}
    let saveTimer = null;
    let topbarEl = null;
    let panelEl = null;
    let arrowSvg = null;
    let isLocalServer = /^(127\.0\.0\.1|localhost)$/.test(location.hostname);

    const $id = id => document.getElementById(id);

    function esc(s) {
        return String(s ?? '').replace(/[&<>"']/g, m => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[m]));
    }

    function reviewIdOf() {
        return (indexData && indexData.reviewId)
            || (currentState && currentState.review && currentState.review.reviewId)
            || 'default';
    }

    function localKey() {
        return `bf_review_fb_${reviewIdOf()}`;
    }

    function saveLocalBackup() {
        try {
            const obj = {};
            for (const [k, v] of feedbackMap) obj[k] = v;
            localStorage.setItem(localKey(), JSON.stringify(obj));
        } catch (e) { /* ignore */ }
    }

    async function loadAllFeedback() {
        feedbackMap.clear();
        try {
            const raw = localStorage.getItem(localKey());
            if (raw) {
                const parsed = JSON.parse(raw);
                for (const [k, v] of Object.entries(parsed || {})) {
                    feedbackMap.set(Number(k), {verdict: v.verdict || '', comment: v.comment || '', updatedAt: v.updatedAt || ''});
                }
            }
        } catch (e) { /* ignore */ }

        if (!isLocalServer) return;
        try {
            const res = await fetch(`/review/feedback?id=${encodeURIComponent(reviewIdOf())}`);
            if (res.ok) {
                const j = await res.json();
                if (j && j.items) {
                    for (const [k, v] of Object.entries(j.items)) {
                        feedbackMap.set(Number(k), {verdict: v.verdict || '', comment: v.comment || '', updatedAt: v.updatedAt || ''});
                    }
                    saveLocalBackup();
                }
            }
        } catch (e) { isLocalServer = false; }
    }

    async function persistFeedback(k, dotEl) {
        const entry = feedbackMap.get(k) || {verdict: '', comment: ''};
        entry.updatedAt = new Date().toISOString();
        feedbackMap.set(k, entry);
        saveLocalBackup();
        updateProgress();

        if (!isLocalServer) {
            if (dotEl) { dotEl.textContent = '保存済'; dotEl.className = 'rv-save-dot saved'; }
            return;
        }
        const rv = currentState && currentState.review;
        if (dotEl) { dotEl.textContent = '保存中'; dotEl.className = 'rv-save-dot'; }
        try {
            const res = await fetch('/review/feedback', {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({
                    reviewId: reviewIdOf(),
                    file: indexData && indexData.file,
                    decks: indexData && indexData.decks,
                    seat: indexData && indexData.seat,
                    item: {
                        k,
                        turn: rv && rv.turn,
                        phase: rv && rv.phase,
                        phaseLabel: rv && rv.phaseLabel,
                        promptTitle: rv && rv.promptTitle,
                        want: rv && rv.want,
                        got: rv && rv.got,
                        verdict: entry.verdict || '',
                        comment: entry.comment || '',
                    },
                }),
            });
            if (!res.ok) throw new Error('save failed');
            if (dotEl) { dotEl.textContent = '保存済'; dotEl.className = 'rv-save-dot saved'; }
        } catch (e) {
            if (dotEl) { dotEl.textContent = '端末保存'; dotEl.className = 'rv-save-dot saved'; }
        }
    }

    function ensureContainers() {
        if (!topbarEl) {
            topbarEl = document.createElement('header');
            topbarEl.id = 'rv-topbar';
            document.body.prepend(topbarEl);
        }
        if (!panelEl) {
            panelEl = document.createElement('aside');
            panelEl.id = 'review-panel';
            document.body.append(panelEl);
        }
        if (!arrowSvg) {
            arrowSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            arrowSvg.id = 'review-arrow-layer';
            document.body.append(arrowSvg);
        }
    }

    function countDone() {
        return majorList.filter(s => {
            const f = feedbackMap.get(s.k);
            return f && (f.verdict || (f.comment && f.comment.trim()));
        }).length;
    }

    function updateProgress() {
        if (!panelEl) return;
        const el = panelEl.querySelector('.rv-progress-text');
        if (el) el.textContent = `判定 ${countDone()} / ${majorList.length}`;
    }

    function openDetailModal(title, bodyText) {
        const old = document.querySelector('.rv-modal-backdrop');
        if (old) old.remove();
        const back = document.createElement('div');
        back.className = 'rv-modal-backdrop';
        back.innerHTML = `
            <div class="rv-modal-sheet" role="dialog" aria-modal="true">
                <h3 class="rv-modal-title">${esc(title)}</h3>
                <p class="rv-modal-body">${esc(bodyText)}</p>
                <div class="rv-modal-actions">
                    <button type="button" class="rv-btn-ghost" id="rv-modal-close">閉じる</button>
                </div>
            </div>
        `;
        back.onclick = e => { if (e.target === back || e.target.id === 'rv-modal-close') back.remove(); };
        document.body.append(back);
    }

    function buildIssuePayload(fillUnjudgedAsOk) {
        const items = [];
        for (const s of majorList) {
            const f = feedbackMap.get(s.k) || {verdict: '', comment: ''};
            const verdict = f.verdict || (fillUnjudgedAsOk ? 'ok' : '');
            const comment = (f.comment || '').trim();
            if (!verdict && !comment) continue;
            items.push({
                k: s.k,
                phase: s.phaseLabel || s.phase,
                prompt: s.promptTitle || '',
                want: s.want,
                got: s.got,
                verdict: verdict || 'change_fix',
                comment,
            });
        }
        const payload = {
            reviewId: reviewIdOf(),
            file: (indexData && indexData.file) || '',
            decks: (indexData && indexData.decks) || [],
            seat: indexData ? indexData.seat : 0,
            submittedAt: new Date().toISOString(),
            items,
        };
        const title = `[振り返り指示] ${payload.decks.join(' vs ') || payload.reviewId}（${items.length}件）`;
        const lines = [
            `対象試合: ${payload.decks.join(' vs ')}（${payload.file || payload.reviewId}）`,
            `件数: ${items.length}件`,
            '',
            ...items.map((it, idx) => `${idx + 1}. [${it.phase}${it.prompt ? '・' + it.prompt : ''}] AI=${it.want} / ボット=${it.got} → **${VERDICT_LONG[it.verdict] || it.verdict}**${it.comment ? `（${it.comment}）` : ''}`),
            '',
            '```json',
            JSON.stringify(payload),
            '```',
        ];
        const body = lines.join('\n');
        const url = `https://github.com/${GITHUB_REPO}/issues/new?labels=${encodeURIComponent(ISSUE_LABEL)}&title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
        return {title, body, url, items};
    }

    function openSubmitSheet() {
        const old = document.querySelector('.rv-modal-backdrop');
        if (old) old.remove();

        const doneCount = countDone();
        const unjudged = majorList.length - doneCount;
        const preview = buildIssuePayload(unjudged > 0 && doneCount === 0);

        const listHtml = majorList.map((s, idx) => {
            const f = feedbackMap.get(s.k) || {verdict: '', comment: ''};
            const vLabel = f.verdict ? VERDICT_LONG[f.verdict] : (unjudged > 0 ? '未判定（AI採用として送ることも可）' : '未判定');
            const cText = f.comment && f.comment.trim() ? ` / ${f.comment.trim()}` : '';
            return `<li><b>${idx + 1}. ${esc(s.phaseLabel || s.phase)}</b>：${esc(s.want)} vs ${esc(s.got)}<br>→ ${esc(vLabel)}${esc(cText)}</li>`;
        }).join('');

        const back = document.createElement('div');
        back.className = 'rv-modal-backdrop';
        back.innerHTML = `
            <div class="rv-modal-sheet" role="dialog" aria-modal="true">
                <h3 class="rv-modal-title">この内容でボットを強くします</h3>
                <ul class="rv-summary-list">${listHtml}</ul>
                ${unjudged > 0 ? `<label style="display:flex;align-items:center;gap:6px;font-size:12px;color:var(--rv-ink-soft);"><input type="checkbox" id="rv-fill-ok" checked> 未判定の ${unjudged} 件は「AI採用」でまとめて送る</label>` : ''}
                <div class="rv-modal-actions">
                    <button type="button" class="rv-btn-ghost" id="rv-sheet-cancel">戻る</button>
                    <button type="button" class="rv-submit-btn" id="rv-sheet-send">GitHubで送信して学習開始</button>
                </div>
            </div>
        `;
        back.onclick = e => {
            if (e.target === back || e.target.id === 'rv-sheet-cancel') back.remove();
        };
        document.body.append(back);

        const sendBtn = $id('rv-sheet-send');
        if (sendBtn) {
            sendBtn.onclick = () => {
                const fillBox = $id('rv-fill-ok');
                const fillOk = fillBox ? fillBox.checked : false;
                const {url, items} = buildIssuePayload(fillOk);
                if (!items.length) {
                    openDetailModal('判定がまだありません', '少なくとも1件は判定かコメントを選んでから送ってください。');
                    return;
                }
                window.open(url, '_blank', 'noopener');
                back.remove();
            };
        }
    }

    function renderChrome() {
        ensureContainers();
        const rv = currentState && currentState.review;
        if (!rv) {
            topbarEl.innerHTML = '<span class="rv-top-title">振り返りデータを読み込めませんでした</span>';
            panelEl.innerHTML = '';
            return;
        }
        const pos = majorList.findIndex(s => s.k === rv.k);
        const turnNo = (currentState && currentState.turnNo) || rv.turn || null;
        const rawPhaseLabel = rv.phaseLabel || rv.phase || '';
        const phaseLabel = (turnNo && !/(^|\s)T\d+|\d+ターン/.test(rawPhaseLabel))
            ? `T${turnNo} ${rawPhaseLabel}`.trim()
            : rawPhaseLabel;
        const turnOwner = (currentState && typeof currentState.turn === 'number' && typeof currentState.me === 'number')
            ? (currentState.turn === currentState.me ? '自分ターン' : '相手ターン')
            : '';
        const topTitle = rv.promptTitle
            ? rv.promptTitle
            : (indexData && indexData.decks && indexData.decks.length ? indexData.decks.join(' vs ') : '');
        const actor = rv.actorLabel || 'AI';
        const fb = feedbackMap.get(rv.k) || {verdict: '', comment: ''};
        const botReason = rv.reason || (rv.botExplain && rv.botExplain.summary) || '';
        const aiReason = rv.aiReason || '';
        // 確認だけの画面（checkOnly）：判定ボタン・コメント・「これで強くして」を出さない（押すと学習が走るため）
        const checkOnly = !!((indexData && indexData.checkOnly) || rv.checkOnly);

        const group = groupOf(rv.k);
        topbarEl.innerHTML = `
            <span class="rv-phase-chip">${esc(phaseLabel)}</span>
            <span class="rv-top-title" title="${esc(topTitle)}">${esc(topTitle)}</span>
            ${group.length >= 2 ? `<button type="button" class="rv-step-btn rv-compare-btn" id="rv-compare-open" aria-label="同じ場面の候補を横に並べる">⇔ 並べる ${group.length}</button>` : ''}
            ${turnOwner ? `<span class="rv-turn-owner ${currentState.turn === currentState.me ? 'mine' : 'opp'}">${esc(turnOwner)}</span>` : ''}
        `;

        const verdictHtml = VERDICTS.map(v => `
            <button type="button" class="rv-vbtn ${fb.verdict === v.id ? 'active' : ''}" data-verdict="${v.id}">
                ${esc(v.label)}
            </button>
        `).join('');

        panelEl.classList.toggle('rv-check', checkOnly);
        document.body.classList.toggle('rv-check-mode', checkOnly);
        // 誰の手のあとかの帯は renderWhoOnBoard が盤面の上に出す（boardBy / boardTag / boardRole）
        panelEl.innerHTML = `
            ${checkOnly && rv.promptTitle ? `<p class="rv-frame-title">${esc(rv.promptTitle)}</p>` : ''}
            <div class="rv-compare">
                <button type="button" class="rv-move-card ai" id="rv-card-ai">
                    <div class="rv-move-head">
                        <span class="rv-badge ai">${esc(actor)}</span>
                        <span class="rv-move-name">${esc(rv.want)}</span>
                    </div>
                    <p class="rv-reason">${esc(aiReason)}</p>
                </button>
                <button type="button" class="rv-move-card bot" id="rv-card-bot">
                    <div class="rv-move-head">
                        <span class="rv-badge bot">ボット</span>
                        <span class="rv-move-name">${esc(rv.got)}</span>
                    </div>
                    <p class="rv-reason">${esc(botReason)}</p>
                </button>
            </div>
            ${checkOnly ? `<p class="rv-check-note">${esc((indexData && indexData.checkNote) || '確認用です。返事は気になる場面だけ番号でチャットに')}</p>` : `
            <div class="rv-verdicts">${verdictHtml}</div>
            <div class="rv-input-row">
                <input type="text" id="rv-comment" class="rv-comment-input" placeholder="コメント・指示（任意）" value="${esc(fb.comment || '')}">
                <span class="rv-save-dot ${fb.updatedAt ? 'saved' : ''}" id="rv-save-dot">${fb.updatedAt ? '保存済' : ''}</span>
            </div>
            <div class="rv-cta-row">
                <span class="rv-progress-text">判定 ${countDone()} / ${majorList.length}</span>
                <button type="button" class="rv-submit-btn" id="rv-submit-all">これで強くして</button>
            </div>`}
            <div class="rv-bottom-nav" id="rv-bottom-nav">
                <button type="button" class="rv-nav-btn" id="rv-prev" aria-label="前の場面" ${pos <= 0 ? 'disabled' : ''}>← 前の場面</button>
                <span class="rv-step-count">${pos >= 0 ? `${pos + 1} / ${majorList.length}` : '1 / 1'}</span>
                <button type="button" class="rv-nav-btn" id="rv-next" aria-label="次の場面" ${pos < 0 || pos >= majorList.length - 1 ? 'disabled' : ''}>次の場面 →</button>
            </div>
        `;

        const prevBtn = $id('rv-prev');
        const nextBtn = $id('rv-next');
        if (prevBtn) prevBtn.onclick = () => stepScene(-1);
        if (nextBtn) nextBtn.onclick = () => stepScene(1);
        const cmpBtn = $id('rv-compare-open');
        if (cmpBtn) cmpBtn.onclick = () => openCompare(rv.k);

        const aiCard = $id('rv-card-ai');
        const botCard = $id('rv-card-bot');
        if (checkOnly && rv.boardRole === 'ai' && botCard) botCard.classList.add('rv-dim');
        if (checkOnly && rv.boardRole === 'bot' && aiCard) aiCard.classList.add('rv-dim');
        if (aiCard) aiCard.onclick = () => openDetailModal(`${actor}の手：${rv.want}`, aiReason);
        if (botCard) botCard.onclick = () => openDetailModal(`ボットの手：${rv.got}`, botReason);

        const dotEl = $id('rv-save-dot');
        const commentEl = $id('rv-comment');
        panelEl.querySelectorAll('.rv-vbtn').forEach(btn => {
            btn.onclick = () => {
                const v = btn.dataset.verdict;
                const cur = feedbackMap.get(rv.k) || {verdict: '', comment: ''};
                cur.verdict = cur.verdict === v ? '' : v;
                feedbackMap.set(rv.k, cur);
                panelEl.querySelectorAll('.rv-vbtn').forEach(b => b.classList.toggle('active', b.dataset.verdict === cur.verdict));
                persistFeedback(rv.k, dotEl);
            };
        });
        if (commentEl) {
            commentEl.oninput = () => {
                const cur = feedbackMap.get(rv.k) || {verdict: '', comment: ''};
                cur.comment = commentEl.value;
                cur.updatedAt = new Date().toISOString();
                feedbackMap.set(rv.k, cur);
                saveLocalBackup();
                updateProgress();
                if (dotEl) { dotEl.textContent = isLocalServer ? '保存中' : '保存済'; dotEl.className = isLocalServer ? 'rv-save-dot' : 'rv-save-dot saved'; }
                clearTimeout(saveTimer);
                saveTimer = setTimeout(() => persistFeedback(rv.k, dotEl), 350);
            };
            commentEl.onblur = () => {
                clearTimeout(saveTimer);
                persistFeedback(rv.k, dotEl);
            };
        }
        const submitBtn = $id('rv-submit-all');
        if (submitBtn) submitBtn.onclick = openSubmitSheet;
    }

    // ===== 盤面のハイライト（カード・ボタン・マス）とSVG矢印 =====
    function clearMarks() {
        document.querySelectorAll('.review-want, .review-got, .review-both, .review-tile-want, .review-tile-got, .review-tile-both, .review-btn-want, .review-btn-got, .review-btn-both').forEach(el => {
            el.classList.remove('review-want', 'review-got', 'review-both', 'review-tile-want', 'review-tile-got', 'review-tile-both', 'review-btn-want', 'review-btn-got', 'review-btn-both');
        });
        document.querySelectorAll('.rv-tag').forEach(el => el.remove());
        if (arrowSvg) arrowSvg.innerHTML = '';
    }

    function addTag(el, cls, text) {
        if (!el) return;
        if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
        const existing = el.querySelector(':scope > .rv-tag');
        if (existing) existing.remove();
        const tag = document.createElement('span');
        tag.className = `rv-tag ${cls}`;
        tag.textContent = text;
        el.append(tag);
    }

    function findCardEls(name, sideHint) {
        if (!name) return [];
        const scope = sideHint === 'me-hand' ? '#my-hand .card'
            : sideHint === 'me-field' ? '#bottom .card'
            : sideHint === 'opp-field' ? '#top .card'
            : '.card';
        const matchIn = sel => [...document.querySelectorAll(sel)].filter(e => {
            const n = e.querySelector('.card-name');
            return n && n.textContent === name;
        });
        const hits = matchIn(scope);
        return hits.length ? hits : matchIn('.card');
    }

    function findTileEl(side, area) {
        if (!side || !area) return null;
        const root = side === 'opp' ? '#top' : '#bottom';
        return document.querySelector(`${root} .mat-tile[data-area="${area}"]`)
            || document.querySelector(`${root} .mat-tile.${area}`);
    }

    function findPromptButtonEl(idx) {
        if (idx === null || idx === undefined) return null;
        return document.querySelector(`#prompt-bar .prompt-buttons button[data-prompt-idx="${idx}"]`)
            || document.querySelector(`#zoom-buttons button[data-prompt-idx="${idx}"]`)
            || document.querySelector(`#prompt-buttons button[data-prompt-idx="${idx}"]`);
    }

    function findNextButtonEl() {
        return document.querySelector('#buttons button[data-action="next"]');
    }

    function resolveAnchorEl(ref) {
        if (!ref) return null;
        if (ref.side === 'me-hand') return findCardEls(ref.cardName, 'me-hand')[0] || null;
        if (ref.area) {
            const tile = findTileEl(ref.side, ref.area);
            if (tile) return tile;
        }
        if (ref.cardName) return findCardEls(ref.cardName, ref.side === 'opp' ? 'opp-field' : 'me-field')[0] || null;
        return null;
    }

    function positionPromptBar() {
        const bar = $id('prompt-bar');
        const divider = $id('center-divider');
        if (!bar || !bar.classList.contains('active') || !divider) return;
        const r = divider.getBoundingClientRect();
        if (r.top > 40) {
            bar.style.top = `${Math.max(44, Math.round(r.top - bar.offsetHeight / 2))}px`;
        }
    }

    function applyVisualMarks(S) {
        ensureContainers();
        clearMarks();
        const rv = S && S.review;
        if (!rv) return;
        const actor = rv.actorLabel || 'AI';
        const wm = rv.wantMark || null;
        const gm = rv.gotMark || null;
        const needsNext = (wm && wm.kind === 'next') || (gm && gm.kind === 'next');
        document.body.classList.toggle('has-next-mark', !!needsNext);

        const targets = new Map();
        const reg = (el, type, role) => {
            if (!el) return;
            const cur = targets.get(el) || {type, want: false, got: false};
            cur[role] = true;
            targets.set(el, cur);
        };

        const registerMark = (m, fallbackCardName, role) => {
            if (!m) {
                if (fallbackCardName) for (const el of findCardEls(fallbackCardName)) reg(el, 'card', role);
                return;
            }
            if (m.buttonIndex !== null && m.buttonIndex !== undefined) reg(findPromptButtonEl(m.buttonIndex), 'btn', role);
            if (m.kind === 'next') reg(findNextButtonEl(), 'btn', role);
            if (m.tileSide && m.tileArea) reg(findTileEl(m.tileSide, m.tileArea), 'tile', role);
            if (m.cardName) for (const el of findCardEls(m.cardName, m.cardSide)) reg(el, 'card', role);
        };

        registerMark(wm, rv.wantName, 'want');
        registerMark(gm, rv.gotName, 'got');

        for (const [el, info] of targets) {
            const both = info.want && info.got;
            if (info.type === 'card') el.classList.add(both ? 'review-both' : info.want ? 'review-want' : 'review-got');
            else if (info.type === 'tile') el.classList.add(both ? 'review-tile-both' : info.want ? 'review-tile-want' : 'review-tile-got');
            else if (info.type === 'btn') el.classList.add(both ? 'review-btn-both' : info.want ? 'review-btn-want' : 'review-btn-got');
            addTag(el, both ? 'both' : info.want ? 'want' : 'got', both ? '一致' : info.want ? actor : 'ボット');
        }

        requestAnimationFrame(() => {
            positionPromptBar();
            drawArrows(rv, actor);
        });
    }

    function drawArrows(rv, actor) {
        if (!arrowSvg || !rv) return;
        arrowSvg.innerHTML = '';
        const list = [];
        if (rv.wantMark && rv.wantMark.arrow) list.push({role: 'want', color: '#4c9aff', label: actor, arrow: rv.wantMark.arrow});
        if (rv.gotMark && rv.gotMark.arrow) list.push({role: 'got', color: '#f0b849', label: 'ボット', arrow: rv.gotMark.arrow});
        if (!list.length) return;

        const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
        for (const [id, color] of [['rv-arr-want', '#4c9aff'], ['rv-arr-got', '#f0b849']]) {
            const marker = document.createElementNS('http://www.w3.org/2000/svg', 'marker');
            marker.setAttribute('id', id);
            marker.setAttribute('viewBox', '0 0 10 10');
            marker.setAttribute('refX', '8');
            marker.setAttribute('refY', '5');
            marker.setAttribute('markerWidth', '6');
            marker.setAttribute('markerHeight', '6');
            marker.setAttribute('orient', 'auto-start-reverse');
            const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
            p.setAttribute('d', 'M 0 1 L 10 5 L 0 9 z');
            p.setAttribute('fill', color);
            marker.append(p);
            defs.append(marker);
        }
        arrowSvg.append(defs);

        const samePair = list.length === 2
            && JSON.stringify(list[0].arrow.from) === JSON.stringify(list[1].arrow.from)
            && JSON.stringify(list[0].arrow.to) === JSON.stringify(list[1].arrow.to);

        list.forEach((item, idx) => {
            const fromEl = resolveAnchorEl(item.arrow.from);
            const toEl = resolveAnchorEl(item.arrow.to);
            if (!fromEl || !toEl) return;
            const r1 = fromEl.getBoundingClientRect();
            const r2 = toEl.getBoundingClientRect();
            if (!r1.width || !r2.width) return;
            const x1 = r1.left + r1.width / 2, y1 = r1.top + r1.height / 2;
            const x2 = r2.left + r2.width / 2, y2 = r2.top + r2.height / 2;
            const dx = x2 - x1, dy = y2 - y1;
            const dist = Math.hypot(dx, dy) || 1;
            const shrink = Math.min(18, dist * 0.16);
            const sx = x1 + (dx / dist) * shrink, sy = y1 + (dy / dist) * shrink;
            const ex = x2 - (dx / dist) * shrink, ey = y2 - (dy / dist) * shrink;
            const nx = -dy / dist, ny = dx / dist;
            const bend = samePair ? (idx === 0 ? -24 : 24) : (item.role === 'want' ? -18 : 18);
            const cx = (sx + ex) / 2 + nx * bend;
            const cy = (sy + ey) / 2 + ny * bend;

            const bg = document.createElementNS('http://www.w3.org/2000/svg', 'path');
            bg.setAttribute('d', `M ${sx} ${sy} Q ${cx} ${cy} ${ex} ${ey}`);
            bg.setAttribute('fill', 'none');
            bg.setAttribute('stroke', 'rgba(8, 10, 16, 0.85)');
            bg.setAttribute('stroke-width', '6');
            bg.setAttribute('stroke-linecap', 'round');
            arrowSvg.append(bg);

            const line = document.createElementNS('http://www.w3.org/2000/svg', 'path');
            line.setAttribute('d', `M ${sx} ${sy} Q ${cx} ${cy} ${ex} ${ey}`);
            line.setAttribute('fill', 'none');
            line.setAttribute('stroke', item.color);
            line.setAttribute('stroke-width', '3');
            line.setAttribute('stroke-linecap', 'round');
            line.setAttribute('marker-end', `url(#rv-arr-${item.role})`);
            arrowSvg.append(line);
        });
    }

    // ===== 同じ場面の候補を横に並べる =====
    // まとめ方（データ形式は変えず、足すだけ）：
    //  - index.json の場面に group（文字列か数）があれば、同じ group の場面を1組にする
    //  - group が無ければ、場面名（phaseLabel）の ①②③… より前が同じで、続いて並んでいる場面を1組にする
    // 各列の見出しは candLabel → promptTitle → ①以降の文字 → want の順に使う
    const CIRCLED = /\s*[\u2460-\u2473].*$/;
    let groupCache = null;

    function buildGroups() {
        const byKey = new Map();
        const groups = [];
        let prevKey = null;
        let cur = null;
        for (const s of majorList) {
            if (s.group !== undefined && s.group !== null && s.group !== '') {
                const key = 'g:' + s.group;
                let g = byKey.get(key);
                if (!g) { g = []; byKey.set(key, g); groups.push(g); }
                g.push(s);
                prevKey = null; cur = null;
                continue;
            }
            const label = String(s.phaseLabel || '');
            const key = CIRCLED.test(label) ? 'p:' + label.replace(CIRCLED, '').trim() : null;
            if (key && key === prevKey && cur) cur.push(s);
            else { cur = [s]; groups.push(cur); }
            prevKey = key;
        }
        const map = new Map();
        for (const g of groups) for (const s of g) map.set(s.k, g);
        return map;
    }

    function groupOf(k) {
        if (!groupCache) groupCache = buildGroups();
        return groupCache.get(k) || [];
    }

    function columnLabel(s) {
        if (s.candLabel) return s.candLabel;
        if (s.promptTitle) return s.promptTitle;
        const m = String(s.phaseLabel || '').match(/[\u2460-\u2473].*$/);
        if (m) return m[0];
        // 見出しが無いときは空にする（誰の手かは下の色の帯で出る。want は同じ文が並ぶだけになりやすい）
        return '';
    }

    // ===== この盤面が誰の手のあとか（盤面の上に大きく色分けして出す） =====
    // データに boardBy があればそれを使う："start"（始めの盤面）/"aki"（Akiさんの手）/"bot"（ボットの手）/"claude"/それ以外は文字をそのまま
    // 無ければ candLabel・promptTitle・phaseLabel の文字から推し量る
    const WHO = {
        start: {cls: 'start', text: '始めの盤面（まだ打っていない）'},
        aki: {cls: 'aki', text: 'Akiさんの手のあと'},
        bot: {cls: 'bot', text: 'ボットの手のあと'},
        claude: {cls: 'claude', text: 'Claudeの手のあと'},
    };
    function whoOf(s, rv) {
        const by = (rv && rv.boardBy) || (s && s.boardBy);
        const tag = (rv && rv.boardTag) || (s && s.boardTag);
        const role = (rv && rv.boardRole) || (s && s.boardRole);
        if (by || tag) {
            const base = WHO[by] || (role === 'bot' ? WHO.bot : role === 'ai' ? {cls: 'aki', text: ''} : {cls: 'start', text: String(by || '')});
            return tag ? {cls: base.cls, text: String(tag)} : base;
        }
        const texts = [s && s.candLabel, rv && rv.candLabel, rv && rv.promptTitle, s && s.promptTitle, (rv && rv.phaseLabel) || (s && s.phaseLabel)]
            .filter(Boolean).map(String);
        for (const t of texts) {
            const head = t.replace(/^[\s\u2460-\u2473\d.．・:：-]+/, '');
            const pick = (re) => re.test(head) ? re.exec(head).index : Infinity;
            const hits = [
                ['start', pick(/始め|開始|元の盤面|打つ前/)],
                ['aki', pick(/Aki|あなた|人の手|記録の手/)],
                ['bot', pick(/ボット|先読み|深い読み/)],
                ['claude', pick(/Claude/)],
            ].filter(h => h[1] !== Infinity).sort((a, b) => a[1] - b[1]);
            if (hits.length) return WHO[hits[0][0]];
        }
        return null;
    }
    function whoBanner(who, extra) {
        if (!who) return '';
        return `<div class="rv-who rv-who-${who.cls}${extra ? ' ' + extra : ''}">${esc(who.text)}</div>`;
    }
    function renderWhoOnBoard(S) {
        const old = document.getElementById('rv-who-board');
        if (old) old.remove();
        const rv = S && S.review;
        const entry = rv && majorList.find(x => x.k === rv.k);
        const who = whoOf(entry, rv);
        const app = document.getElementById('app');
        if (!who || !app) return;
        const wrap = document.createElement('div');
        wrap.id = 'rv-who-board';
        wrap.innerHTML = whoBanner(who);
        app.prepend(wrap);
    }

    let compareMode = null;   // 'fit'（全部を1画面に）/ 'big'（大きく、横にめくる）
    const EMBED_W = 400;      // 1枚の盤面を描く仮の画面の大きさ（スマホ縦の大きさ）。列の幅に合わせて縮める
    const EMBED_H = 640;

    function closeCompare() {
        const v = document.getElementById('rv-compare-view');
        if (v) v.remove();
        window.removeEventListener('resize', layoutCompare);
    }

    function embedUrl(k, whoShownAbove) {
        const u = new URL(location.href);
        u.searchParams.set('k', String(k));
        u.searchParams.set('embed', '1');
        // 列の上に誰の手かを出せないとき（index.json に書いていない）は、盤面の中に出す
        if (!whoShownAbove) u.searchParams.set('who', '1');
        else u.searchParams.delete('who');
        return u.pathname + u.search;
    }

    function openCompare(k) {
        const group = groupOf(k);
        if (group.length < 2) return;
        closeCompare();
        const head = String(group[0].phaseLabel || '').replace(CIRCLED, '').trim();
        const view = document.createElement('div');
        view.id = 'rv-compare-view';
        view.innerHTML = `
            <div class="rv-cmp-bar">
                <span class="rv-cmp-title">${esc(head)}</span>
                <button type="button" class="rv-step-btn" id="rv-cmp-mode"></button>
                <button type="button" class="rv-step-btn" id="rv-cmp-close" aria-label="横並びを閉じる">✕ 閉じる</button>
            </div>
            <div class="rv-cmp-row">
                ${group.map((s, i) => `
                    <section class="rv-cmp-col${s.k === k ? ' current' : ''}" data-k="${s.k}">
                        <button type="button" class="rv-cmp-head" data-k="${s.k}" title="押すとこの盤面を1枚で見る">
                            <span class="rv-cmp-no">${i + 1}</span>
                            <span class="rv-cmp-label">${esc(columnLabel(s))}</span>
                            <span class="rv-cmp-go">1枚で ›</span>
                        </button>
                        ${whoBanner(whoOf(s, null), 'rv-who-col')}
                        <div class="rv-cmp-frame"><iframe src="${esc(embedUrl(s.k, !!whoOf(s, null)))}" title="${esc(columnLabel(s))}"></iframe></div>
                    </section>
                `).join('')}
            </div>
        `;
        document.body.append(view);
        $id('rv-cmp-close').onclick = closeCompare;
        $id('rv-cmp-mode').onclick = () => {
            compareMode = compareMode === 'fit' ? 'big' : 'fit';
            layoutCompare();
        };
        view.querySelectorAll('.rv-cmp-head').forEach(b => {
            b.onclick = () => { closeCompare(); openScene(Number(b.dataset.k)); };
        });
        if (!compareMode) compareMode = 'fit';
        window.addEventListener('resize', layoutCompare);
        layoutCompare();
        const cur = view.querySelector('.rv-cmp-col.current');
        if (cur && compareMode === 'big') cur.scrollIntoView({inline: 'start', block: 'nearest'});
    }

    function layoutCompare() {
        // 見出しの高さは列の幅で変わるので、2回測って決める
        layoutCompareOnce();
        layoutCompareOnce();
    }

    function layoutCompareOnce() {
        const view = document.getElementById('rv-compare-view');
        if (!view) return;
        const row = view.querySelector('.rv-cmp-row');
        const cols = [...view.querySelectorAll('.rv-cmp-col')];
        const n = cols.length;
        const gap = 8;
        const heads = cols.map(c => c.querySelector('.rv-cmp-head'));
        heads.forEach(h => { h.style.minHeight = ''; });
        const whoH = Math.max(...cols.map(c => { const w = c.querySelector('.rv-who-col'); return w ? w.offsetHeight + 4 : 0; }), 0);
        const headH = Math.max(...heads.map(h => h.offsetHeight), 0) + 4 + whoH;
        const W = row.clientWidth - gap * 2;
        const H = row.clientHeight - gap * 2;
        let perRow = n;
        let scale;
        if (compareMode === 'big') {
            // 1枚ずつ大きく。横にめくって比べる
            scale = Math.min((W * 0.9) / EMBED_W, (H - headH) / EMBED_H);
        } else {
            // 全部を1画面に。何列にすると1枚がいちばん大きくなるかを選ぶ（スマホ縦なら2列×2段など）
            scale = 0;
            for (let c = 1; c <= n; c++) {
                const rows = Math.ceil(n / c);
                const cellW = (W - gap * (c - 1)) / c;
                const cellH = (H - gap * (rows - 1)) / rows - headH;
                const sc = Math.min(cellW / EMBED_W, cellH / EMBED_H);
                if (sc > scale + 0.001) { scale = sc; perRow = c; }
            }
        }
        scale = Math.max(0.15, scale);
        row.classList.toggle('big', compareMode === 'big');
        row.style.maxWidth = compareMode === 'big' ? '' : `${Math.ceil(perRow * EMBED_W * scale + gap * (perRow - 1) + gap * 2 + 2)}px`;
        for (const c of cols) {
            c.style.width = `${Math.floor(EMBED_W * scale)}px`;
            c.classList.toggle('narrow', EMBED_W * scale < 200);
            c.querySelector('.rv-cmp-head').style.minHeight = `${headH - 4 - whoH}px`;
            const frame = c.querySelector('.rv-cmp-frame');
            frame.style.width = `${Math.floor(EMBED_W * scale)}px`;
            frame.style.height = `${Math.floor(EMBED_H * scale)}px`;
            const ifr = frame.querySelector('iframe');
            ifr.style.width = `${EMBED_W}px`;
            ifr.style.height = `${EMBED_H}px`;
            ifr.style.transform = `scale(${scale})`;
        }
        const modeBtn = $id('rv-cmp-mode');
        if (modeBtn) modeBtn.textContent = compareMode === 'fit' ? '1枚ずつ大きく' : '全部並べる';
    }

    // ===== 場面読み込み・切替 =====
    async function fetchJson(url) {
        const res = await fetch(url, {cache: 'no-store'});
        if (!res.ok) throw new Error(`${url} の読み込みに失敗（HTTP ${res.status}）`);
        return res.json();
    }

    async function openScene(k) {
        if (!indexData) return;
        const entry = indexData.scenes.find(s => s.k === k) || majorList[0];
        if (!entry) return;
        currentK = entry.k;
        const url = `${baseDir}/${entry.file}`;
        let state = stateCache.get(url);
        if (!state) {
            state = await fetchJson(url);
            stateCache.set(url, state);
        }
        currentState = state;
        const u = new URL(location.href);
        u.searchParams.set('k', String(currentK));
        history.replaceState(null, '', u.pathname + u.search);
        if (window.BF_REVIEW_HOST) window.BF_REVIEW_HOST.setState(state);
    }

    function stepScene(delta) {
        if (!majorList.length) return;
        const pos = majorList.findIndex(s => s.k === currentK);
        const nextIdx = pos < 0 ? 0 : Math.max(0, Math.min(majorList.length - 1, pos + delta));
        openScene(majorList[nextIdx].k);
    }

    // タッチスワイプで前後の場面へ移動（盤面上。モーダル表示中は誤操作を防ぐため止める）
    let touchX = null;
    document.addEventListener('touchstart', e => {
        if (EMBED || e.target.closest('#review-panel, .rv-modal-backdrop, #rv-compare-view, #zoom, #prompt, #gauge-pop')) return;
        if (document.querySelector('#zoom.active, #prompt.active, #gauge-pop.active')) return;
        touchX = e.touches[0].clientX;
    }, {passive: true});
    document.addEventListener('touchend', e => {
        if (touchX === null) return;
        const dx = e.changedTouches[0].clientX - touchX;
        touchX = null;
        if (Math.abs(dx) > 55) stepScene(dx < 0 ? 1 : -1);
    }, {passive: true});

    window.addEventListener('keydown', e => {
        if (EMBED) return;
        if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
        if (document.getElementById('rv-compare-view')) {
            if (e.key === 'Escape') closeCompare();
            return;
        }
        if (e.key === 'ArrowLeft') { e.preventDefault(); stepScene(-1); }
        else if (e.key === 'ArrowRight') { e.preventDefault(); stepScene(1); }
    });

    window.addEventListener('resize', () => {
        if (currentState && currentState.review) {
            positionPromptBar();
            drawArrows(currentState.review, currentState.review.actorLabel || 'AI');
        }
    });

    window.BF_REVIEW = {
        afterRender(S) {
            if (!S || !S.review) return;
            currentState = S;
            currentK = S.review.k;
            document.documentElement.classList.add('review-mode');
            document.body.classList.add('review-mode');
            if (!EMBED) renderChrome();
            renderWhoOnBoard(S);
            applyVisualMarks(S);
        },
        openScene,
        stepScene,
    };

    async function init() {
        document.documentElement.classList.add('review-mode');
        document.body.classList.add('review-mode');
        ensureContainers();

        const target = REVIEW_PARAM === '1' || REVIEW_PARAM === 'true'
            ? '/review/index.json'
            : REVIEW_PARAM;

        try {
            const data = await fetchJson(target);
            if (data && Array.isArray(data.scenes)) {
                indexData = data;
                baseDir = target.replace(/\/[^/]+$/, '') || '/review';
                majorList = indexData.scenes.filter(s => s.importance === 'major');
                if (!majorList.length) majorList = indexData.scenes.filter(s => !s.same);
                if (!majorList.length) majorList = indexData.scenes;
                groupCache = null;
                if (!EMBED) await loadAllFeedback();
                const reqK = params.get('k');
                const initial = (reqK !== null && majorList.find(s => s.k === Number(reqK))) || majorList[0];
                if (initial) await openScene(initial.k);
            } else {
                currentState = data;
                majorList = data && data.review ? [{k: data.review.k, phaseLabel: data.review.phaseLabel, want: data.review.want, got: data.review.got}] : [];
                await loadAllFeedback();
                if (window.BF_REVIEW_HOST) window.BF_REVIEW_HOST.setState(data);
            }
        } catch (e) {
            topbarEl.innerHTML = `<span class="rv-top-title">読み込みエラー: ${esc(e.message)}</span>`;
        }
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
