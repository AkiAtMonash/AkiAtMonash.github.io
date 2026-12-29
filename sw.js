// アプリ本体だけ先に切り替え、画像は保存済みの分を再利用して続きから取得する。
importScripts('/image-list.js');
const VERSION = 'buddyfight-v17';
const ART = 'buddyfight-art-v1';
// 中身を差し替えた絵。絵は端末に保存した分を優先して出すので、版が上がるたびにこの分だけ取り直す（全部だと約81MB）
const REPLACED = ['pr_0026', 'pr_0031', 'pr_0053', 'pr_0054'].map((n) => `/cardImages/jp/${n}.webp`);
const CORE = [
    '/',
    '/index.html',
    '/bot.html',
    '/self.html',
    '/decks.html',
    '/game.js',
    '/styles.css',
    '/coach.css',
    '/coach.js',
    '/loader.js',
    '/image-list.js',
    '/engine.js',
    '/host.js',
    '/resume.js',
    '/socket-shim.js',
    '/bot-host.js',
    '/bot-worker.js',
    '/static-api.js',
    '/deck-rules.js',
    '/catalog.json',
    '/decks.js',
    '/decks.css',
    '/fx.js',
    '/fx.css',
    '/review.js',
    '/review.css',
    '/deep-worker.js',
    '/manifest-bot.json',
    '/icon-192.png',
    '/icon-512.png',
    '/offline.js',
];
const pages = new Set(CORE);
self.addEventListener('install', (e) =>
    e.waitUntil(
        (async () => {
            const cache = await caches.open(VERSION);
            await cache.addAll(CORE.map((url) => new Request(url, { cache: 'reload' })));
            // オフライン起動時は外部フォントを取りに行かない。
            const css = await (await cache.match('/styles.css')).text();
            await cache.put(
                '/styles.css',
                new Response(css.replace(/^@import .*$/m, ''), { headers: { 'Content-Type': 'text/css' } }),
            );
            await self.skipWaiting();
        })(),
    ),
);
self.addEventListener('activate', (e) =>
    e.waitUntil(
        (async () => {
            for (const k of await caches.keys()) {
                if (/^buddyfight-v\d+$/.test(k) && k !== VERSION) await caches.delete(k);
            }
            const art = await caches.open(ART);
            // 取れなかったら古い絵を残す。消すだけだと、同時に走る prepare が「保存済み」と見て取り直さないことがある
            await Promise.allSettled(
                REPLACED.map(async (url) => {
                    const r = await fetch(url, { cache: 'reload' });
                    if (r.ok) await art.put(url, r);
                }),
            );
            await self.clients.claim();
        })(),
    ),
);

let saving;
async function prepare() {
    const cache = await caches.open(ART);
    const urls = [...self.BF_IMAGES].map((n) => '/cardImages/jp/' + n).concat(self.BF_EXTRAS);
    const saved = new Set((await cache.keys()).map((r) => new URL(r.url).pathname));
    const pending = urls.filter((u) => !saved.has(u));
    let count = urls.length - pending.length;
    async function notify(done) {
        const clients = await self.clients.matchAll({ type: 'window' });
        for (const c of clients) c.postMessage({ type: 'bf:offline', count, total: urls.length, done });
    }
    async function download() {
        while (pending.length) {
            const url = pending.pop();
            const r = await fetch(url);
            if (!r.ok || !r.headers.get('content-type')?.startsWith('image/')) continue;
            await cache.put(url, r);
            if (++count % 40 === 0) await notify(false);
        }
    }
    try {
        await notify(false);
        await Promise.allSettled(Array.from({ length: 6 }, download));
    } finally {
        await notify(true);
    }
}
self.addEventListener('message', (e) => {
    if (e.data === 'bf:prepare') {
        saving ||= prepare().finally(() => {
            saving = null;
        });
        e.waitUntil(saving);
    }
});
self.addEventListener('fetch', (e) => {
    const url = new URL(e.request.url);
    if (url.origin !== location.origin || e.request.method !== 'GET') return;
    const path = url.pathname;
    const image = /^\/(cardImages|packCovers)\//.test(path);
    if (!image && !pages.has(path)) return;
    // seat、mode、deckなどの指定は画面側が読む。同じHTMLをオフラインでも返す。
    e.respondWith(
        caches
            .open(image ? ART : VERSION)
            .then(async (cache) => (await cache.match(path)) || fetch(e.request)),
    );
});
