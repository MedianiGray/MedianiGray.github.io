/* cloud-comments.js —— 文章页评论（双驱动）
 *
 * 默认走 giscus：评论存在本仓库的 GitHub Discussions 里，不需要服务器、不需要备案、
 * 永久免费，也不受云开发套餐的域名白名单限制。访客用 GitHub 账号登录即可发言。
 *
 * 备用走 cloudbase（腾讯云开发）：需要套餐支持「自定义安全域名」，
 * 体验版会以 OperationDenied.FreePackageDenied 拒绝 medianigray.github.io。
 * 切换方式：URL 加 ?comments=cloudbase / ?comments=giscus，或 localStorage 的 cb_comments。
 *
 * 页面用法（放 </head> 前）：
 *   <script src="/js/cloudbase-config.js" defer></script>   // 仅 cloudbase 驱动需要
 *   <script src="/js/theme/cloud-comments.js" defer></script>
 */
(() => {
  const PAGE_RE = /^\/posts\/[A-Za-z0-9]+(?:\.html)?$/;
  if (!PAGE_RE.test(location.pathname)) return;

  // GitHub Discussions 映射（仓库页 Settings → Features 已开启 Discussions；
  // giscus App 已安装到本仓库，权限：读取元数据 + 读写 discussions）
  const GISCUS = {
    repo: "MedianiGray/MedianiGray.github.io",
    repoId: "R_kgDOTAWwfQ",
    category: "Announcements",
    categoryId: "53572197",
  };
  const DRIVER = (() => {
    try {
      const q = new URLSearchParams(location.search).get("comments");
      if (q === "cloudbase" || q === "giscus") { localStorage.setItem("cb_comments", q); return q; }
      return localStorage.getItem("cb_comments") || "giscus";
    } catch (e) { return "giscus"; }
  })();

  // 站点自己的后端：云函数 + HTTP 访问服务，绕开套餐的域名白名单（详见 云开发/functions/siteApi）
  const SITE_API =
    "https://class-cloud-d0gpmd6vg58eab7aa-1533844902.ap-shanghai.app.tcloudbase.com/site";

  const pageKey = location.pathname.replace(/\.html$/, ".html");

  // 访客身份：与 site-pv.js 共用 localStorage 的 cb_uid，没有就按同一格式补一个
  function getUid() {
    try {
      let u = localStorage.getItem("cb_uid");
      if (!u) {
        u = "u" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
        localStorage.setItem("cb_uid", u);
      }
      return u;
    } catch (e) { return ""; }
  }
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

  /* ---------- 驱动一：giscus（默认，免服务器） ---------- */
  const curTheme = () => (document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light");

  function bootGiscus() {
    const art = document.querySelector("#post #article-container") || document.querySelector("#article-container");
    if (!art || art.querySelector(".cloud-comments")) return;

    const style = document.createElement("style");
    style.textContent = `
  .cloud-comments{margin:38px 0 8px}
  .cloud-comments .cc-head{display:flex;align-items:baseline;gap:12px;font-size:1.1em;font-weight:600;color:var(--main-color,#689F89);margin-bottom:16px}
  .cloud-comments .cc-head .cc-n{font-weight:400;font-size:.78em;color:var(--light-grey,#999)}
  .cloud-comments .cc-like{margin-left:auto;cursor:pointer;font-weight:400;font-size:.85em;color:var(--light-grey,#999);user-select:none;transition:color .2s}
  .cloud-comments .cc-like:hover{color:#e2626b}
  .cloud-comments .cc-like.on{color:#e2626b;cursor:default}
  .cloud-comments .cc-like b{font-weight:600}
  .cloud-comments .cc-quick{margin:0 0 22px;padding:14px 16px;border:1px solid var(--border,#e7e7e7);border-radius:10px;background:var(--card-bg,#fbfbfb)}
  .cloud-comments .cc-quick .cc-q-form{display:flex;flex-wrap:wrap;gap:8px;align-items:flex-start}
  .cloud-comments .cc-quick .cc-q-name{width:132px;padding:7px 9px;border:1px solid var(--border,#e0e0e0);border-radius:6px;background:transparent;font-size:.9em;color:inherit}
  .cloud-comments .cc-quick .cc-q-text{flex:1;min-width:180px;padding:7px 9px;border:1px solid var(--border,#e0e0e0);border-radius:6px;background:transparent;font-size:.9em;line-height:1.6;resize:vertical;color:inherit;font-family:inherit}
  .cloud-comments .cc-quick .cc-q-send{padding:7px 14px;border:0;border-radius:6px;background:var(--main-color,#689F89);color:#fff;font-size:.9em;cursor:pointer}
  .cloud-comments .cc-quick .cc-q-send:disabled{opacity:.6;cursor:default}
  .cloud-comments .cc-q-list{margin-top:12px;font-size:.88em;line-height:1.75}
  .cloud-comments .cc-q-item{padding:7px 0;border-top:1px dashed var(--border,#eaeaea)}
  .cloud-comments .cc-q-nick{color:var(--main-color,#689F89);margin-right:8px}
  .cloud-comments .cc-q-body{color:var(--text,#333)}
  .cloud-comments .cc-q-empty{color:var(--light-grey,#999);margin:6px 0 0}
  .cloud-comments .cc-q-note{color:var(--light-grey,#999);font-size:.8em;margin:0 0 8px}
  .giscus-frame{width:100%;border:0}
  @media (max-width:600px){
    .cloud-comments{margin:28px 0 6px}
    .cloud-comments .cc-head{flex-wrap:wrap;gap:6px 10px;margin-bottom:14px}
    .cloud-comments .cc-head .cc-n{flex-basis:100%;font-size:.76em;line-height:1.6}
    .cloud-comments .cc-like{margin-left:0;font-size:.92em;min-height:36px}
    .cloud-comments .cc-quick{padding:12px}
    .cloud-comments .cc-quick .cc-q-name{width:100%;flex:1 1 100%;min-height:40px}
    .cloud-comments .cc-quick .cc-q-text{min-width:0;flex:1 100%;min-height:72px}
    .cloud-comments .cc-quick .cc-q-send{padding:8px 18px;min-height:40px}
  }
    `;
    document.head.appendChild(style);

    const box = document.createElement("section");
    box.className = "cloud-comments";
    const head = document.createElement("div");
    head.className = "cc-head";
    head.appendChild(document.createTextNode("评论"));
    const sub = document.createElement("span");
    sub.className = "cc-n";
    sub.textContent = "♥ 点赞不必登录 · 发言需 GitHub 账号（未登录可读）";
    head.appendChild(sub);
    box.appendChild(head);

    // 免登录点赞：走云函数端点，读者不需要 GitHub 账号
    const likeEl = document.createElement("span");
    likeEl.className = "cc-like";
    likeEl.title = "喜欢这篇（不必登录）";
    likeEl.innerHTML = "♥ <b>—</b>";
    head.appendChild(likeEl);
    (function mountLike() {
      const API = SITE_API + "?action=";
      const key = "cb_liked:" + pageKey;
      const nEl = likeEl.querySelector("b");
      let busy = false;
      if (localStorage.getItem(key)) likeEl.classList.add("on");
      fetch(API + "likes&page=" + encodeURIComponent(pageKey))
        .then((r) => r.json())
        .then((d) => { if (d && typeof d.n === "number") nEl.textContent = d.n; })
        .catch(() => {});
      likeEl.addEventListener("click", () => {
        if (busy || localStorage.getItem(key)) return;
        busy = true;
        fetch(API + "like", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ page: pageKey, uid: getUid() }),
        })
          .then((r) => r.json())
          .then((d) => {
            if (d && typeof d.n === "number") {
              nEl.textContent = d.n;
              if (d.ok) { localStorage.setItem(key, "1"); likeEl.classList.add("on"); }
            }
          })
          .catch(() => {})
          .finally(() => { busy = false; });
      });
    })();

    const holder = document.createElement("div");
    holder.className = "giscus";
    box.appendChild(holder);
    art.appendChild(box);

    // 轻留言：不必登录，排在 giscus 讨论区之上
    (function mountQuick() {
      const API = SITE_API + "?action=";
      const wrap = document.createElement("div");
      wrap.className = "cc-quick";
      const note = document.createElement("p");
      note.className = "cc-q-note";
      note.textContent = "轻留言 · 不必登录，写在下面就行";
      const form = document.createElement("div");
      form.className = "cc-q-form";
      const qn = document.createElement("input");
      qn.className = "cc-q-name";
      qn.maxLength = 24;
      qn.placeholder = "昵称（可留空）";
      const qt = document.createElement("textarea");
      qt.className = "cc-q-text";
      qt.maxLength = 600;
      qt.rows = 2;
      qt.placeholder = "想说的话";
      const qs = document.createElement("button");
      qs.className = "cc-q-send";
      qs.type = "button";
      qs.textContent = "发表";
      const ql = document.createElement("div");
      ql.className = "cc-q-list";
      form.appendChild(qn); form.appendChild(qt); form.appendChild(qs);
      wrap.appendChild(note); wrap.appendChild(form); wrap.appendChild(ql);
      box.insertBefore(wrap, holder);

      try { qn.value = localStorage.getItem("cb_nick") || ""; } catch (e) {}

      function render(list) {
        ql.textContent = "";
        if (!list || !list.length) {
          const p = document.createElement("p");
          p.className = "cc-q-empty";
          p.textContent = "还没有留言，第一句可以是你的。";
          ql.appendChild(p);
          return;
        }
        list.forEach(function (item) {
          const row = document.createElement("div");
          row.className = "cc-q-item";
          const nick = document.createElement("span");
          nick.className = "cc-q-nick";
          nick.textContent = item.name;
          const body = document.createElement("span");
          body.className = "cc-q-body";
          body.textContent = item.text;
          row.appendChild(nick); row.appendChild(body);
          ql.appendChild(row);
        });
      }

      function load() {
        fetch(API + "comments&page=" + encodeURIComponent(pageKey))
          .then(function (r) { return r.json(); })
          .then(function (d) { if (d && d.list) render(d.list); })
          .catch(function () {
            ql.textContent = "";
            const p = document.createElement("p");
            p.className = "cc-q-empty";
            p.textContent = "留言板暂时连不上，稍后自动重试。";
            ql.appendChild(p);
          });
      }

      qs.addEventListener("click", function () {
        const text = qt.value.trim();
        if (!text) { qt.focus(); return; }
        let last = 0;
        try { last = Number(localStorage.getItem("cb_lastc") || 0); } catch (e) {}
        if (Date.now() - last < 45000) {
          qs.textContent = "稍等一会";
          setTimeout(function () { qs.textContent = "发表"; }, 1600);
          return;
        }
        qs.disabled = true;
        qs.textContent = "发送中…";
        fetch(API + "comment", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ page: pageKey, name: qn.value, text: text, uid: getUid() }),
        })
          .then(function (r) { return r.json(); })
          .then(function (d) {
            if (d && d.ok) {
              try {
                localStorage.setItem("cb_lastc", String(Date.now()));
                if (qn.value.trim()) localStorage.setItem("cb_nick", qn.value.trim());
              } catch (e) {}
              qt.value = "";
              qs.textContent = "已发表";
              load();
            } else {
              qs.textContent = "没发出去";
            }
          })
          .catch(function () { qs.textContent = "连不上"; })
          .finally(function () {
            setTimeout(function () { qs.disabled = false; qs.textContent = "发表"; }, 1600);
          });
      });

      load();
    })();

    const s = document.createElement("script");
    s.src = "https://giscus.app/client.js";
    s.async = true;
    s.crossOrigin = "anonymous";
    const attrs = {
      repo: GISCUS.repo,
      "repo-id": GISCUS.repoId,
      category: GISCUS.category,
      "category-id": GISCUS.categoryId,
      mapping: "pathname",
      strict: "0",
      "reactions-enabled": "1",
      "emit-metadata": "1",
      "input-position": "top",
      theme: curTheme(),
      lang: "zh-CN",
    };
    Object.keys(attrs).forEach((k) => s.setAttribute("data-" + k, attrs[k]));
    holder.appendChild(s);

    // 云端数据回流：giscus 把 discussion 的条数 postMessage 回来，
    // 标题就从静态说明变成真实的「N 条评论」，读者一眼看到这里有没有人说过话。
    const onMeta = (ev) => {
      if (ev.origin !== "https://giscus.app") return;
      const g = ev.data && ev.data.giscus;
      if (!g || !("discussion" in g)) return;
      const d = g.discussion;
      if (!d) { sub.textContent = "还没有评论，说第一句 · 点表情即点赞"; return; }
      const n = Number(d.totalCommentCount || 0);
      sub.textContent = (n > 0 ? n + " 条评论" : "还没有评论，说第一句") + " · 点表情即点赞";
    };
    window.addEventListener("message", onMeta);

    // 站点明暗切换时把主题同步进 iframe，避免评论区与页面割裂
    const pushTheme = () => {
      const f = document.querySelector("iframe.giscus-frame");
      if (!f || !f.contentWindow) return;
      try { f.contentWindow.postMessage({ giscus: { setConfig: { theme: curTheme() } } }, "https://giscus.app"); } catch (e) {}
    };
    try {
      new MutationObserver(pushTheme).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    } catch (e) {}
  }

  /* ---------- 驱动二：腾讯云开发 ---------- */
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

  const start = () => { if (DRIVER === "cloudbase") boot(); else bootGiscus(); };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  } else {
    start();
  }

  // 站点用 pjax 局部切页：切到另一篇文章时脚本不重跑，评论区会丢。
  // 监听 pjaxComplete 重新启动；bootGiscus 自带守卫，新页面节点干净，能正确重建。
  function hookPjax() {
    if (window.btf && typeof window.btf.addGlobalFn === "function") {
      window.btf.addGlobalFn("pjaxComplete", start, "cloud-comments");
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
