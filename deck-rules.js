// 自分のデッキの決まりと一覧。サーバー（custom-decks.js）と、サーバーの無い配信版（web/static-api.js・ボットの作業役）の両方で使う。
// data は {cards, samples, packs}（custom-decks.js が作るカード一覧。配信版では catalog.json）
globalThis.deckRules = ({ cards, samples, packs }) => {
    const flags = cards.filter((c) => c.type === 'flag');
    const byId = new Map(cards.filter((c) => c.type !== 'flag').map((c) => [c.engineNo, c]));
    const limit = (c, flag) => c.king && c.world !== flag ? 1 : c.limit;
    function valid(d, draft = false) {
        if (
            !d ||
            typeof d.name !== 'string' ||
            !d.name.trim() ||
            d.name.length > 32 ||
            !flags.some((f) => f.name === d.flag) ||
            !d.cards ||
            typeof d.cards !== 'object' ||
            Array.isArray(d.cards)
        )
            return false;
        const b = byId.get(d.buddy);
        if (d.pack != null && !packs[d.pack]) return false;
        if (d.cover && !byId.has(d.cover)) return false; // 表紙のカード
        if (!(draft && d.buddy === '') && !(b?.buddy && b.flags.includes(d.flag))) return false;
        let count = 0;
        for (const [id, n] of Object.entries(d.cards)) {
            const c = byId.get(id);
            if (!c?.flags.includes(d.flag) || !Number.isInteger(n) || n < 1 || n > limit(c, d.flag)) return false;
            if (c.limit === 1 && d.cards[d.buddy] === 4) return false;
            count += n;
        }
        // カスタム枠（相手に合わせて入れ替える候補）。山札には数えないが、合わせた枚数は山札と同じ上限にする
        if (d.custom != null) {
            if (typeof d.custom !== 'object' || Array.isArray(d.custom)) return false;
            for (const [id, n] of Object.entries(d.custom)) {
                const c = byId.get(id);
                if (!c?.flags.includes(d.flag) || !Number.isInteger(n) || n < 1 || n + (d.cards[id] || 0) > limit(c, d.flag)) return false;
            }
        }
        return draft || count >= 50;
    }
    // 対戦画面のデッキ選び用。名前と表紙の絵だけの軽い一覧
    const face = (d) => ({
        name: d.name,
        flag: d.flag,
        img: (byId.get(d.cover) || byId.get(d.buddy) || flags.find((f) => f.name === d.flag)).img,
    });
    const list = (decks) => ({
        decks: decks.map((d) => ({
            ...face(d),
            ready: valid(d),
            short: Math.max(0, 50 - Object.values(d.cards).reduce((a, b) => a + b, 0)),
            deck: d,
        })),
        samples: samples.map(face),
    });
    // 保存の頼みを確かめて、次の一覧を返す。409: 別の画面で先に更新されていた、400: 決まりに合わないデッキがある
    const update = (current, body) => {
        const { version, decks } = body || {};
        if (version !== current.version) return { status: 409 };
        if (!Array.isArray(decks) || !decks.every((d) => valid(d, true))) return { status: 400 };
        return {
            status: 200,
            next: {
                version: version + 1,
                decks: decks.map(({ name, flag, buddy, cards, custom, pack, cover }) => ({ name, flag, buddy, cards, custom: custom || {}, pack: pack ?? null, cover: cover || '' })),
            },
        };
    };
    return { valid, list, update };
};
if (typeof module !== 'undefined') module.exports = globalThis.deckRules;
