// トップの画面から保存を依頼。中断したら、次に開いた時も残りだけを保存する。
if (window.top === window && 'serviceWorker' in navigator && location.protocol !== 'file:') {
    const sw = navigator.serviceWorker;
    const status = document.createElement('button');
    status.style.cssText =
        'position:fixed;right:6px;bottom:6px;z-index:10000;padding:6px 10px;background:#18232b;color:#8afce9;border:1px solid #417476;border-radius:8px;font:12px sans-serif';
    status.textContent = 'オフラインの準備中…';
    document.body.append(status);
    const request = () => sw.controller?.postMessage('bf:prepare');
    const retry = () => {
        status.textContent = '保存を再開するにはタップ';
    };
    status.onclick = () => (sw.controller ? request() : location.reload());
    sw.addEventListener('message', ({ data }) => {
        if (data?.type !== 'bf:offline') return;
        const { done, count, total } = data;
        status.textContent = '画像を保存中 ' + count + ' / ' + total;
        if (!done) return;
        if (count !== total) return retry();
        status.textContent = 'オフラインで対戦できます';
        setTimeout(() => status.remove(), 3000);
    });
    sw.addEventListener('controllerchange', request);
    window.addEventListener('online', request);
    sw.register('/sw.js')
        .then(() => sw.ready)
        .then(request)
        .catch(retry);
}
