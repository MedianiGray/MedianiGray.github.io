/* cloud-comments.js —— 文章页评论与点赞（腾讯云开发 CloudBase 版）
 *
 * 与 cloudbase-config.js 配套：环境 ID 留空、或匿名登录失败时，本模块**整段静默退出**，
 * 页面不出现评论区、不发请求、不抛异常。这是"可以弱但不能没有"的落地方式——
 * 能力先建好，等环境一填就活，而不是等环境齐了再开发。
 *
 * 依赖两个集合（在云开发控制台「数据库」里建，权限设「所有用户可读，仅创建者可写」）：
 *   comments  { page, author, content, createdAt }
 *   likes     { _id, page, n }
 *
 * 页面用法（放 </head> 前，顺序不能反）：
 *   <script src="/js/cloudbase-config.js" defer></script>
 *   <script src="/js/theme/cloud-comments.js" defer></script>
 */
(() => {
  const PAGE_RE = /^\/posts\/[A-Za-z0-9]+(?:\.html)?$/;
  if (!PAGE_RE.test(location.pathname)) return;

  const pageKey = location.pathname.replace(/\.html$/, ".html");
  const CSS = `
  .cloud-comments{margin:34px 0 10px}
  .cloud-comments .cc-head{display:flex;align-items:center;gap:12px;font-size:1.1em;font-weight:600;color:var(--main-color,#689F89);margin-bottom:14px}
  .cloud-comments .cc-head .cc-n{font-weight:400;font-size:.8em;color:var(--light-grey,#999)}
  .cloud-comments .cc-like{margin-left:auto;cursor:pointer;font-weight:400;font-size:.85em;color:var(--light-grey,#999);user-select:none}
  .cloud-comments .cc-like.on{color:#e2626b}
  .cloud-comments form{display:grid;gap:10px;margin-bottom:18px}
  .cloud-comments input,.cloud-comments textarea{width:100%;box-sizing:border-box;padding:10px 14px;border:1px solid var(--light-grey,#ddd);border-radius:10px;background:transparent;font:inherit;font-size:.92em;color:inherit;resize:vertical}
  .cloud-comments textarea{min-height:86px;line-height:1.7}
  .cloud-comments .cc-row{display:flex;gap:10px;align-items:center}
  .cloud-comments button{padding:9px 22px;border:0;border-radius:99px;background:var(--main-color,#689F89);color:#fff;font:inherit;font-size:.9em;cursor:pointer}
  .cloud-comments button[disabled]{opacity:.55;cursor:default}
  .cloud-comments .cc-tip{font-size:.82em;color:var(--light-grey,#999)}
  .cloud-comments ul{list-style:none;padding:0;margin:0}
  .cloud-comments li{padding:12px 0;border-top:1px solid rgba(128,128,128,.16)}
  .cloud-comments li .cc-meta{font-size:.82em;color:var(--light-grey,#999);margin-bottom:5px}
  .cloud-comments li .cc-body{font-size:.95em;line-height:1.8;white-space:pre-wrap;word-break:break-word}
  .cloud-comments .cc-empty{font-size:.88em;color:var(--light-grey,#999);padding:10px 0}
  `;

  const fmt = (v) => {
    let d = v && v.$date ? new Date(v.$date) : (v instanceof Date ? v : (v ? new Date(v) : null));
    if (!d || isNaN(d)) return "";
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  };

  async function boot() {
    if (!window.CloudBase) return;              // 配置入口没加载：静默
    let app;
    try {
      app = await window.CloudBase.getApp();    // 未配 envId 时在这里 reject
    } catch (e) { return; }                     // 静默降级，控制台不留红字
    try {
      const st = await app.auth().getLoginState();
      if (!(st && st.user)) await app.auth().signInAnonymously();
    } catch (e) { return; }                     // 未开匿名登录：同样静默
    const db = app.database();
    mount(app, db);
  }

  function mount(app, db) {
    const art = document.querySelector("#post #article-container") || document.querySelector("#article-container");
    if (!art || document.querySelector(".cloud-comments")) return;

    const style = document.createElement("style");
    style.textContent = CSS;
    document.head.appendChild(style);

    const box = document.createElement("section");
    box.className = "cloud-comments";
    box.innerHTML = `
      <div class="cc-head">评论 <span class="cc-n">加载中</span>
        <span class="cc-like" title="喜欢这篇">♥ <b>0</b></span>
      </div>
      <form>
        <input class="cc-author" maxlength="24" placeholder="称呼（可留空，记作匿名）" autocomplete="off">
        <textarea class="cc-content" maxlength="500" placeholder="说点什么。纯文本显示，不支持富文本。"></textarea>
        <div class="cc-row"><button type="submit">发表</button><span class="cc-tip"></span></div>
      </form>
      <ul class="cc-list"></ul>`;
    art.appendChild(box);

    const $ = (s) => box.querySelector(s);
    const countEl = $(".cc-n"), likeEl = $(".cc-like"), listEl = $(".cc-list"), tipEl = $(".cc-tip");
    const btn = box.querySelector("button");
    const likedKey = "cb_liked:" + pageKey;

    const render = (rows, total, likes) => {
      countEl.textContent = `${total} 条`;
      $(".cc-like b").textContent = likes;
      listEl.innerHTML = "";
      if (!rows.length) {
        const li = document.createElement("li");
        li.className = "cc-empty"; li.textContent = "还没有评论。";
        listEl.appendChild(li); return;
      }
      rows.forEach((c) => {
        const li = document.createElement("li");
        const m = document.createElement("div"); m.className = "cc-meta";
        m.textContent = `${c.author || "匿名"} · ${fmt(c.createdAt)}`;   // textContent：不解释 HTML
        const b = document.createElement("div"); b.className = "cc-body";
        b.textContent = c.content;
        li.appendChild(m); li.appendChild(b); listEl.appendChild(li);
      });
    };

    const refresh = async () => {
      try {
        const cq = await db.collection("comments").where({ page: pageKey }).orderBy("createdAt", "desc").limit(50).get();
        const cnt = await db.collection("comments").where({ page: pageKey }).count();
        let likes = 0;
        try {
          const lq = await db.collection("likes").doc(likeKey()).get();
          likes = (lq.data && lq.data[0] && lq.data[0].n) || 0;
        } catch (e) { likes = 0; }
        render(cq.data || [], (cnt && cnt.total) || 0, likes);
      } catch (e) {
        countEl.textContent = "读取失败";     // 集合未建或权限未设时走到这里
      }
    };

    const likeKey = () => encodeURIComponent(pageKey).replace(/%/g, "").slice(0, 60);

    if (localStorage.getItem(likedKey)) likeEl.classList.add("on");

    likeEl.addEventListener("click", async () => {
      if (localStorage.getItem(likedKey)) { tipEl.textContent = "已经点过了"; return; }
      const cmd = db.command;
      try {
        await db.collection("likes").add({ _id: likeKey(), page: pageKey, n: 1 });
      } catch (e) {
        try { await db.collection("likes").doc(likeKey()).update({ n: cmd.inc(1) }); }
        catch (e2) { tipEl.textContent = "点赞失败"; return; }
      }
      localStorage.setItem(likedKey, "1");
      likeEl.classList.add("on");
      try {
        const lq = await db.collection("likes").doc(likeKey()).get();
        $(".cc-like b").textContent = (lq.data && lq.data[0] && lq.data[0].n) || 1;
      } catch (e) {}
    });

    box.querySelector("form").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const author = $(".cc-author").value.trim().slice(0, 24) || "匿名";
      const content = $(".cc-content").value.trim().slice(0, 500);
      if (!content) { tipEl.textContent = "内容不能为空"; return; }
      btn.disabled = true; tipEl.textContent = "提交中…";
      try {
        // 服务端时间优先（客户端时钟可被改），拿不到时退回本地时间，避免整个提交因一个字段挂掉
        let createdAt;
        try { createdAt = (typeof db.serverDate === "function") ? db.serverDate() : new Date(); }
        catch (e) { createdAt = new Date(); }
        await db.collection("comments").add({ page: pageKey, author, content, createdAt });
        $(".cc-content").value = "";
        tipEl.textContent = "已发表";
        await refresh();
      } catch (e) {
        tipEl.textContent = "提交失败（集合或权限未配）";
      } finally {
        btn.disabled = false;
        setTimeout(() => { tipEl.textContent = ""; }, 2500);
      }
    });

    refresh();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }
})();
