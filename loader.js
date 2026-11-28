/* ================================================================
   Vexon Self — HTML Partial Loader (optimized)
   - از cache استفاده می‌کنه تا لگ اولیه کم بشه
   - partialها رو parallel می‌گیره و inject می‌کنه
   - بعد از inject همه‌چیز، app.js رو load می‌کنه
================================================================ */
(function () {
    async function loadPartials() {
        const nodes = document.querySelectorAll('[data-include]');
        await Promise.all(Array.from(nodes).map(async (node) => {
            const url = node.getAttribute('data-include');
            try {
                // FIX 1: cache: 'default' به جای 'no-cache' — اولین بار می‌گیره
                // و بار بعدی از cache استفاده می‌کنه (لگ کمتر)
                const res = await fetch(url, { cache: 'default' });
                if (!res.ok) throw new Error(res.status + ' ' + url);
                const html = await res.text();
                const tpl = document.createElement('template');
                tpl.innerHTML = html;
                node.replaceWith(tpl.content);
            } catch (e) {
                console.error('[loader] failed:', url, e);
                node.innerHTML = '<div style="color:#f66;padding:12px">load error: ' + url + '</div>';
            }
        }));
    }

    async function boot() {
        await loadPartials();
        const s = document.createElement('script');
        s.src = './js/app.js';
        s.defer = false;
        document.body.appendChild(s);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }
})();
