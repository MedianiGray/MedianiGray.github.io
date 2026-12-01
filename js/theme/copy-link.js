/* copy-link.js —— 分享区「复制链接」按钮
   为什么自己写：butterfly-extsrc 的 social-share 平台表里没有 copy_link，
   配置里写了它只会让插件抛异常并反复重复渲染（详见改站-分享修复.py）。
   这里用一个独立的小按钮补上，不依赖插件，失败有兜底。 */
(() => {
  const toast = (msg) => {
    const el = document.createElement('div');
    el.textContent = msg;
    Object.assign(el.style, {
      position: 'fixed', left: '50%', bottom: '48px', transform: 'translateX(-50%)',
      background: 'rgba(0,0,0,.78)', color: '#fff', padding: '8px 16px',
      borderRadius: '6px', fontSize: '14px', zIndex: '9999',
      opacity: '0', transition: 'opacity .3s ease'
    });
    document.body.appendChild(el);
    requestAnimationFrame(() => { el.style.opacity = '1'; });
    setTimeout(() => {
      el.style.opacity = '0';
      setTimeout(() => el.remove(), 400);
    }, 1800);
  };

  const fallback = (text) => {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    Object.assign(ta.style, { position: 'fixed', top: '-1000px', opacity: '0' });
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (_) { ok = false; }
    document.body.removeChild(ta);
    return ok;
  };

  document.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-copy-link]');
    if (!btn) return;
    e.preventDefault();
    const text = location.href;
    let ok = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        ok = true;
      } else {
        ok = fallback(text);
      }
    } catch (_) {
      ok = fallback(text);
    }
    toast(ok ? '链接已复制' : '复制失败，请手动复制地址栏');
  }, false);
})();
