/**
 * site-pv —— 站点自有的浏览量统计
 *
 * 换掉了原来的 busuanzi（第三方，国内经常转圈不返回）。
 * 口径：
 *   pv     本页被打开的次数
 *   sitePv 全站累计打开次数
 *   siteUv 全站独立访客数（按浏览器一个随机 id 去重，不是精确人数）
 *
 * 同一浏览器 20 分钟内重复刷新不重复计数，避免刷页把数刷高。
 * 后端：云函数 siteApi（云开发/functions/siteApi）。
 */
(() => {
  const API =
    "https://class-cloud-d0gpmd6vg58eab7aa-1533844902.ap-shanghai.app.tcloudbase.com/site?action=";
  const TTL = 20 * 60 * 1000;

  function run() {
    const pvEl = document.getElementById("busuanzi_value_page_pv");
    const sitePvEl = document.getElementById("busuanzi_value_site_pv");
    const siteUvEl = document.getElementById("busuanzi_value_site_uv");
    if (!pvEl && !sitePvEl && !siteUvEl) return;

    const page = location.pathname;

    function uid() {
      try {
        let u = localStorage.getItem("cb_uid");
        if (!u) {
          u = "u" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
          localStorage.setItem("cb_uid", u);
        }
        return u;
      } catch (e) {
        return "";
      }
    }

    function fill(d) {
      if (!d || !d.ok) return;
      if (pvEl && typeof d.pv === "number") pvEl.textContent = d.pv;
      if (sitePvEl && typeof d.sitePv === "number") sitePvEl.textContent = d.sitePv;
      if (siteUvEl && typeof d.siteUv === "number") siteUvEl.textContent = d.siteUv;
    }

    function readOnly() {
      fetch(API + "stat&page=" + encodeURIComponent(page))
        .then((r) => r.json())
        .then(fill)
        .catch(() => {});
    }

    let last = 0;
    try {
      last = Number(localStorage.getItem("cb_pvt:" + page) || 0);
    } catch (e) {}

    if (Date.now() - last < TTL) {
      readOnly();
      return;
    }

    fetch(API + "visit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ page: page, uid: uid() }),
    })
      .then((r) => r.json())
      .then((d) => {
        fill(d);
        if (d && d.ok) {
          try {
            localStorage.setItem("cb_pvt:" + page, String(Date.now()));
          } catch (e) {}
        }
      })
      .catch(readOnly);

  }

  run();

  // 站点切页用 pjax：切完要重新取值。btf 由 utils.js 赋值，加载顺序不定，轮询等一下。
  function hook() {
    if (window.btf && typeof window.btf.addGlobalFn === "function") {
      window.btf.addGlobalFn("pjaxComplete", run, "site-pv");
      return true;
    }
    return false;
  }
  if (!hook()) {
    let tries = 0;
    const timer = setInterval(function () {
      if (hook() || ++tries > 20) clearInterval(timer);
    }, 150);
  }
})();
