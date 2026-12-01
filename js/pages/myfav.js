/**
 * myfav.js —— 我的收藏
 *
 * 收藏原来只写 localStorage，换浏览器、清缓存、换台机器就没了。
 * 现在已经双写进云端的 favorites 集合，这个页面就是把云端那份读出来。
 *
 * 身份：沿用 cb_uid（本浏览器的随机 id）。没有账号体系，所以这里如实说清楚：
 * 收藏跟着这台机器的身份走，清掉浏览器数据就等于换了个人，收藏读不回来。
 * 不做「跨设备同步」的承诺，也不假装有登录。
 */
(() => {
  const SITE_API =
    "https://class-cloud-d0gpmd6vg58eab7aa-1533844902.ap-shanghai.app.tcloudbase.com/site";
  const API = SITE_API + "?action=";

  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

  function uid() {
    let u = lsGet("cb_uid");
    if (!u) {
      u = "u" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
      lsSet("cb_uid", u);
    }
    return u;
  }

  function get(action, query) {
    return fetch(API + action + (query || "")).then((r) => r.json());
  }
  function post(action, body) {
    return fetch(API + action, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).then((r) => r.json());
  }

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function ago(ts) {
    const min = Math.floor((Date.now() - ts) / 60000);
    if (min < 1) return "刚刚";
    if (min < 60) return min + " 分钟前";
    const h = Math.floor(min / 60);
    if (h < 24) return h + " 小时前";
    return Math.floor(h / 24) + " 天前";
  }

  // 一条收藏 = 一行。整行可点（去社区看），右下角一个「取消收藏」。
  // 不放大卡片、不重复标题，列表密度优先：三条能在一屏里看完。
  function card(post) {
    const row = el("div", "item");
    const body = el("div", "item-body");

    const top = el("div", "item-top");
    top.appendChild(el("span", "mood", post.mood || "平静"));
    top.appendChild(el("span", null, post.name + " · " + ago(post.ts)));
    body.appendChild(top);

    body.appendChild(el("div", "text", post.content));

    const foot = el("div", "item-foot");
    foot.appendChild(el("span", null, "♥ " + post.likes + " · 💬 " + post.comments));
    const del = el("button", "del", "取消收藏");
    del.addEventListener("click", async (ev) => {
      ev.stopPropagation();
      if (del.dataset.busy === "1") return;
      del.dataset.busy = "1";
      del.textContent = "取消中…";
      let ok = false;
      try {
        const d = await post("fav", { uid: uid(), id: post.id, dir: -1 });
        ok = !!(d && d.ok);
      } catch (e) { ok = false; }
      del.dataset.busy = "0";
      if (!ok) { del.textContent = "没取消掉，再试"; setTimeout(() => { del.textContent = "取消收藏"; }, 1200); return; }
      row.remove();
      const left = document.querySelectorAll(".item").length;
      const stat = document.getElementById("favStat");
      if (stat) stat.textContent = left ? "共 " + left + " 条" : "";
      if (!left) run();
    });
    foot.appendChild(del);
    body.appendChild(foot);

    row.appendChild(body);
    row.addEventListener("click", () => { window.location.href = "/community/"; });
    return row;
  }

  async function run() {
    const list = document.getElementById("favList");
    const stat = document.getElementById("favStat");
    if (!list) return;
    list.innerHTML = "";
    list.appendChild(el("div", "loading", "读取收藏…"));

    let favs = [];
    let posts = [];
    let partial = false; // 旧后端只回最近 20 条时置真，页脚要如实说
    try {
      const f = await get("favList", "&uid=" + encodeURIComponent(uid()));
      if (f && f.ok && Array.isArray(f.list)) favs = f.list;
      if (favs.length) {
        // 优先按 id 取：收藏的帖子可能早就不在「最近 20 条」里了
        const ids = favs.map((x) => x.pid).join(",");
        const byIds = await get("cPosts", "&ids=" + encodeURIComponent(ids));
        if (byIds && byIds.ok && byIds.byIds) {
          posts = byIds.list || [];
        } else {
          partial = true;
          const p2 = await get("cPosts");
          posts = (p2 && p2.ok && p2.list) || [];
        }
      }
    } catch (e) {
      list.innerHTML = "";
      list.appendChild(el("div", "loading", "网络没通，收藏暂时读不出来。稍后刷新再试。"));
      return;
    }

    if (stat) stat.textContent = favs.length ? "共 " + favs.length + " 条" : "";

    list.innerHTML = "";
    const byId = {};
    posts.forEach((x) => { byId[x.id] = x; });
    const shown = favs.map((x) => byId[x.pid]).filter(Boolean);
    const gone = favs.length - shown.length;

    if (!shown.length) {
      const tip = el("div", "empty");
      if (favs.length) {
        tip.appendChild(el("b", null, "帖子已经不在社区"));
        tip.appendChild(el("span", null, "云端还记着 " + favs.length + " 条，但社区里找不到它们了。"));
      } else {
        tip.appendChild(el("b", null, "还没有收藏"));
        tip.appendChild(el("span", null, "社区里看到想留下的，点帖子下面的「⭐ 收藏」。"));
        const go = el("a", null, "去社区看看");
        go.href = "/community/";
        tip.appendChild(go);
      }
      list.appendChild(tip);
      return;
    }
    shown.forEach((p) => list.appendChild(card(p)));
    if (gone > 0) {
      list.appendChild(el("div", "tail",
        (partial ? "另有 " + gone + " 条收藏暂时读不出来（收藏已记着，但帖子不在当前可见范围内）。"
                 : "另有 " + gone + " 条收藏的帖子已不在社区（可能被作者删除）。")));
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", run, { once: true });
  } else {
    run();
  }
})();
