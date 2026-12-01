/* sb-guard.js —— 后端不可达时的统一兜底
 * 现状：Supabase 项目 xyxrwstdhmauwrbrojnr.supabase.co 已停用（域名 NXDOMAIN）。
 * 目的：不拆代码结构，只在服务不可用时把原因显式说出来，避免页面静默空白。
 * 恢复后端：无需改本文件，探测通了横幅自然不出现。
 */
(function () {
  var SUPABASE_URL = 'https://xyxrwstdhmauwrbrojnr.supabase.co';
  var BAR_ID = 'sb-guard-bar';
  window.SB_DOWN = false;

  function banner(msg) {
    if (document.getElementById(BAR_ID)) {
      document.getElementById(BAR_ID).innerHTML = msg;
      return;
    }
    var d = document.createElement('div');
    d.id = BAR_ID;
    d.style.cssText = [
      'position:fixed', 'left:0', 'right:0', 'bottom:0', 'z-index:9999',
      'padding:10px 16px', 'text-align:center',
      'font:14px/1.6 -apple-system,"PingFang SC","Microsoft YaHei",sans-serif',
      'background:rgba(224,108,108,0.16)',
      'border-top:1px solid rgba(224,108,108,0.45)',
      'color:#e8edf2', '-webkit-backdrop-filter:blur(10px)', 'backdrop-filter:blur(10px)'
    ].join(';');
    d.innerHTML = msg;
    (document.body || document.documentElement).appendChild(d);
  }

  window.sbGuardBanner = banner;

  // 统一探测：优先问兼容层当前驱动的后端（云开发 / 本地仿真），回落到旧的 Supabase 健康检查
  function probeBackend() {
    if (window.CloudSB && CloudSB.health) return CloudSB.health();
    return fetch(SUPABASE_URL + '/auth/v1/health', { cache: 'no-store' })
      .then(function (r) { return r.ok; })
      .catch(function () { return false; });
  }

  function check() {
    var done = false;
    var timer = setTimeout(function () {
      if (done) return;
      done = true;
      down();
    }, 4000);
    function down() {
      window.SB_DOWN = true;
      banner('🛠 <b>后台服务维护中</b>：数据服务暂不可达，登录与读写已暂停。恢复后刷新本页即可。');
    }
    try {
      probeBackend()
        .then(function (ok) {
          clearTimeout(timer);
          if (done) return;
          done = true;
          if (!ok) down();
        })
        .catch(function () {
          clearTimeout(timer);
          if (done) return;
          done = true;
          down();
        });
    } catch (e) {
      clearTimeout(timer);
      if (!done) { done = true; down(); }
    }
  }

  window.addEventListener('unhandledrejection', function (e) {
    var s = '';
    try { s = (e.reason && (e.reason.message || e.reason.toString())) || String(e.reason); } catch (x) { s = ''; }
    if (/supabase|Failed to fetch|NetworkError|Load failed|auth\/v1|timeout/i.test(s)) {
      e.preventDefault();
      window.SB_DOWN = true;
      banner('🛠 <b>后台服务维护中</b>：数据请求失败是后端停用所致，不是页面坏了。');
    }
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', check);
  } else {
    check();
  }
})();
