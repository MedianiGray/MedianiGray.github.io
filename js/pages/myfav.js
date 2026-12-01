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

  function card(post) {
    const c = el("div", "item");
    const head = el("div", "item-head");
    head.appendChild(el("span", "mood", post.mood || "平静"));
    head.appendChild(el("span", "meta", post.name + " · " + ago(post.ts)));
    c.appendChild(head);
    const body = el("p", "text", post.content.length > 220 ? post.content.slice(0, 220) + "…" : post.content);
    c.appendChild(body);
    const foot = el("div", "item-foot");
    foot.appendChild(el("span", "meta", "♥ " + post.likes + " · 💬 " + post.comments));
    const a = el("a", "go", "去社区看 →");
    a.href = "/community/";
    foot.appendChild(a);
    c.appendChild(foot);
    return c;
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

    if (stat) stat.textContent = favs.length ? "云端记着 " + favs.length + " 条收藏" : "";

    list.innerHTML = "";
    const byId = {};
    posts.forEach((x) => { byId[x.id] = x; });
    const shown = favs.map((x) => byId[x.pid]).filter(Boolean);
    const gone = favs.length - shown.length;

    if (!shown.length) {
      const tip = el("div", "empty");
      if (favs.length) {
        tip.appendChild(el("div", "empty-t", "收藏的帖子已经被作者删掉了"));
        tip.appendChild(el("div", "empty-d", "云端还记着 " + favs.length + " 条，但社区里已经找不到它们。"));
      } else {
        tip.appendChild(el("div", "empty-t", "还没有收藏"));
        tip.appendChild(el("div", "empty-d", "在社区里看到值得留下的想法，点一下帖子下面的「⭐ 收藏」，它就会出现在这里。"));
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
