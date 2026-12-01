/* admin-guard.js — 后端不可用时接管后台页面
   后台页面（/admin/*.html）都依赖 Supabase。项目下线后这些页面不会报错，
   只会静静地加载失败。这里探测 /auth/v1/health：失败就盖一层「维护中」，
   之后每 20 秒重试，恢复时自动撤掉。恢复后端只改这一行 SUPABASE_URL。 */
(function () {
  var SUPABASE_URL = 'https://xyxrwstdhmauwrbrojnr.supabase.co';
  var OVERLAY_ID = 'mz-admin-down';
  var RETRY_MS = 20000;
  var retryTimer = null;

  var FONT = '"Microsoft YaHei","PingFang SC",system-ui,sans-serif';

  function buildOverlay() {
    var d = document.createElement('div');
    d.id = OVERLAY_ID;
    d.setAttribute('role', 'alertdialog');
    d.setAttribute('style', [
      'position:fixed', 'inset:0', 'z-index:2147483000',
      'background:rgba(13,16,20,.94)', 'display:flex',
      'align-items:center', 'justify-content:center',
      'padding:24px', 'font-family:' + FONT
    ].join(';'));
    d.innerHTML = [
      '<div style="max-width:520px;width:100%;background:#141821;border:1px solid #2a3140;',
      'border-radius:16px;padding:30px 28px 26px;color:#e8eaed;box-shadow:0 24px 60px rgba(0,0,0,.45)">',
      '<div style="font:600 11px/1 system-ui;letter-spacing:.3em;color:#c9a227;margin-bottom:16px">MAINTENANCE</div>',
      '<h1 style="margin:0 0 12px;font-size:22px;font-weight:700;letter-spacing:.02em">这一页还没接上，但有一扇门是活的</h1>',
      '<p style="margin:0 0 10px;font-size:14px;line-height:1.8;color:#b6bcc7">',
      '这里的邮箱登录走腾讯云开发认证，体验版不允许把站点域名加进安全域名白名单，所以走不通。<br>',
      '但云函数那条路已经通了：<b style="color:#c9a227">直接台账</b>用一把口令就能看真实数据、删留言，不必登录。</p>',
      '<p style="margin:0 0 16px;font-size:13px;line-height:1.8;color:#9aa2b0">',
      '改文章正文、改页面排版仍然在 GitHub 仓库里直接改——这部分本来就不该经过后台。下面是入口。</p>',
      '<p style="margin:0 0 22px;font-size:12.5px;line-height:1.7;color:#7c8493">',
      '本页每 ' + (RETRY_MS / 1000) + ' 秒自动重试一次，恢复后会自己消失，不必反复刷新。</p>',
      '<div style="display:flex;flex-wrap:wrap;gap:12px;align-items:center">',
      '<a href="/admin/live.html" style="display:inline-block;padding:10px 20px;border-radius:999px;background:#c9a227;',
      'color:#141821;font-size:13.5px;font-weight:600;text-decoration:none">进直接台账</a>',
      '<a href="/" style="display:inline-block;padding:10px 18px;border-radius:999px;',
      'border:1px solid #39414f;color:#c9ced8;font-size:13px;text-decoration:none">返回门廊</a>',
      '<a href="/posts/f921d911" style="display:inline-block;padding:10px 18px;border-radius:999px;',
      'border:1px solid #39414f;color:#c9ced8;font-size:13px;text-decoration:none">读最新一篇</a>',
      '<button type="button" id="mz-admin-retry" style="padding:10px 18px;border-radius:999px;',
      'border:1px solid #39414f;background:transparent;color:#7c8493;font-size:13px;cursor:pointer">',
      '立即重试</button>',
      '</div>',
      '<div style="display:flex;flex-wrap:wrap;gap:10px;margin-top:18px;font-size:12.5px">',
      '<a href="https://github.com/MedianiGray/MedianiGray.github.io/blob/main/content/posts.json" target="_blank" rel="noopener" style="color:#9aa2b0;text-decoration:underline">改文章索引</a>',
      '<a href="https://github.com/MedianiGray/MedianiGray.github.io/blob/main/home/index.html" target="_blank" rel="noopener" style="color:#9aa2b0;text-decoration:underline">改首页</a>',
      '<a href="https://github.com/MedianiGray/MedianiGray.github.io/discussions" target="_blank" rel="noopener" style="color:#9aa2b0;text-decoration:underline">管评论</a>',
      '</div>',
      '<div id="mz-admin-retry-state" style="margin-top:14px;font-size:12px;color:#7c8493"></div>',
      '</div>'
    ].join('');

    var btn = d.querySelector('#mz-admin-retry');
    btn.onclick = function () { probe(true); };
    return d;
  }

  function setDown(isDown, note) {
    var existing = document.getElementById(OVERLAY_ID);
    if (isDown) {
      document.documentElement.setAttribute('data-mz-admin-state', 'down');
      if (!existing) { document.body.appendChild(buildOverlay()); }
      var st = document.getElementById('mz-admin-retry-state');
      if (st && note) { st.textContent = note; }
    } else {
      document.documentElement.setAttribute('data-mz-admin-state', 'up');
      if (existing && existing.parentNode) { existing.parentNode.removeChild(existing); }
    }
  }

  function probeBackend(opt) {
    if (window.CloudSB && CloudSB.health) return CloudSB.health();
    return fetch(SUPABASE_URL + '/auth/v1/health', opt)
      .then(function (r) { return r.ok; })
      .catch(function () { return false; });
  }

  function probe(manual) {
    var ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var tid = setTimeout(function () { if (ctl) { try { ctl.abort(); } catch (e) {} } }, 6000);
    var opt = { cache: 'no-store' };
    if (ctl) { opt.signal = ctl.signal; }
    if (manual) {
      var st0 = document.getElementById('mz-admin-retry-state');
      if (st0) { st0.textContent = '正在重试…'; }
    }

    probeBackend(opt)
      .then(function (ok) {
        clearTimeout(tid);
        if (!ok) { throw new Error('backend down'); }
        setDown(false);
        if (retryTimer) { clearInterval(retryTimer); retryTimer = null; }
      })
      .catch(function () {
        clearTimeout(tid);
        setDown(true, manual ? ('仍然不可用（' + (new Date()).toTimeString().slice(0, 8) + '）') : '');
        if (!retryTimer) { retryTimer = setInterval(function () { probe(false); }, RETRY_MS); }
      });
  }

  if (document.body) { probe(false); }
  else { document.addEventListener('DOMContentLoaded', function () { probe(false); }); }
})();
