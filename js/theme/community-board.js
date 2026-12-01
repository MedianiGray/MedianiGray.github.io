/* community-board.js —— 同频相聚 · 临时留言通道
 *
 * 社区主功能（发帖、心情、收藏、关注）依赖云开发后端，套餐开通前一直处于维护态。
 * 维护态里读者没有任何可以说话的地方，所以这里挂一条 giscus 讨论对应帖：
 * 所有 community 页共用同一个 discussion（mapping=specific + term 固定），
 * 不需要服务器，不受域名白名单限制。
 *
 * 后端恢复后，把本文件从 community/index.html 摘掉即可，不留耦合。
 */
(() => {
  const GISCUS = {
    repo: "MedianiGray/MedianiGray.github.io",
    repoId: "R_kgDOTAWwfQ",
    category: "Announcements",
    categoryId: "53572197",
    term: "community-board",
  };

  const curTheme = () => (document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light");

  function mount() {
    const feed = document.querySelector(".feed");
    if (!feed || document.querySelector(".cb-board")) return;

    const style = document.createElement("style");
    style.textContent = `
  .cb-board{margin:22px 0 10px;padding-top:18px;border-top:1px solid rgba(128,128,128,.18)}
  .cb-board .cb-head{font-size:1rem;font-weight:600;color:var(--main-color,#689F89);margin-bottom:6px}
  .cb-board .cb-sub{font-size:.82rem;color:var(--text-dim,#7a8595);line-height:1.75;margin-bottom:14px}
  .cb-board .giscus-frame{width:100%;border:0}
    `;
    document.head.appendChild(style);

    const sec = document.createElement("section");
    sec.className = "cb-board";
    const h = document.createElement("div");
    h.className = "cb-head";
    h.textContent = "同频留言";
    const sub = document.createElement("div");
    sub.className = "cb-sub";
    const subBase = "社区主功能在等后端恢复，这里先用一条公共讨论收话。用 GitHub 账号登录后可发言，未登录也能读。";
    sub.textContent = subBase;
    const holder = document.createElement("div");
    holder.className = "giscus";
    const all = document.createElement("p");
    all.style.cssText = "margin:10px 0 0;font-size:.8rem;color:var(--text-dim,#7a8595)";
    all.innerHTML = '想看全部讨论（含各篇文章下的留言）：<a href="https://github.com/MedianiGray/MedianiGray.github.io/discussions" target="_blank" rel="noopener" style="text-decoration:underline">仓库 Discussions</a>';
    sec.appendChild(h);
    sec.appendChild(sub);
    sec.appendChild(holder);
    sec.appendChild(all);
    feed.appendChild(sec);

    const s = document.createElement("script");
    s.src = "https://giscus.app/client.js";
    s.async = true;
    s.crossOrigin = "anonymous";
    const attrs = {
      repo: GISCUS.repo,
      "repo-id": GISCUS.repoId,
      category: GISCUS.category,
      "category-id": GISCUS.categoryId,
      mapping: "specific",
      term: GISCUS.term,
      strict: "0",
      "reactions-enabled": "1",
      "emit-metadata": "1",
      "input-position": "top",
      theme: curTheme(),
      lang: "zh-CN",
    };
    Object.keys(attrs).forEach((k) => s.setAttribute("data-" + k, attrs[k]));
    holder.appendChild(s);

    const onMeta = (ev) => {
      if (ev.origin !== "https://giscus.app") return;
      const g = ev.data && ev.data.giscus;
      if (!g || !("discussion" in g)) return;
      const d = g.discussion;
      if (!d) { sub.textContent = "还没有留言，说第一句。" + subBase; return; }
      const n = Number(d.totalCommentCount || 0);
      sub.textContent = (n > 0 ? "这条公共讨论里已有 " + n + " 条留言。" : "还没有留言，说第一句。") + subBase;
    };
    window.addEventListener("message", onMeta);

    const pushTheme = () => {
      const f = document.querySelector(".cb-board iframe.giscus-frame");
      if (!f || !f.contentWindow) return;
      try { f.contentWindow.postMessage({ giscus: { setConfig: { theme: curTheme() } } }, "https://giscus.app"); } catch (e) {}
    };
    try {
      new MutationObserver(pushTheme).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    } catch (e) {}
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mount, { once: true });
  } else {
    mount();
  }

  // pjax 切到社区页时重挂；mount 自带守卫，新页面节点干净，不会重复。
  function hookPjax() {
    if (window.btf && typeof window.btf.addGlobalFn === "function") {
      window.btf.addGlobalFn("pjaxComplete", mount, "community-board");
      return true;
    }
    return false;
  }
  if (!hookPjax()) {
    let tries = 0;
    const timer = setInterval(() => {
      if (hookPjax() || ++tries > 20) clearInterval(timer);
    }, 150);
  }
})();
