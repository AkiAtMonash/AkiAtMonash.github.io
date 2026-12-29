// トップの画面から保存を依頼。中断したら、次に開いた時も残りだけを保存する。
if (window.top === window && 'serviceWorker' in navigator && location.protocol !== 'file:') {
    const sw = navigator.serviceWorker;
    let status = null;
    const show = (text) => {
        if (!status) {
            status = document.createElement('button');
            status.style.cssText =
                'position:fixed;right:6px;bottom:6px;z-index:10000;padding:6px 10px;background:#18232b;color:#8afce9;border:1px solid #417476;border-radius:8px;font:12px sans-serif';
            status.onclick = () => {
                if (status?.dataset.retry) request();
                else status?.remove();
            };
            document.body.append(status);
        }
        status.textContent = text;
    };
    const request = () => sw.ready.then((reg) => (sw.controller || reg.active)?.postMessage('bf:prepare')).catch(() => {});
    sw.addEventListener('message', ({ data }) => {
        if (data?.type !== 'bf:offline') return;
        const { done, count, total } = data;
        if (count < total) {
            show(done ? '保存を再開するにはタップ' : '画像を保存中 ' + count + ' / ' + total);
            if (status) status.dataset.retry = done ? '1' : '';
            return;
        }
        if (done && status) {
            status.dataset.retry = '';
            show('オフラインで対戦できます');
            setTimeout(() => { status?.remove(); status = null; }, 2500);
        }
    });
    sw.addEventListener('controllerchange', request);
    window.addEventListener('online', request);
    sw.register('/sw.js').then(request).catch(() => {});
}
