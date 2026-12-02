/**
 * community.js —— 同频相聚，免登录社区
 *
 * 走站点自己的云函数 siteApi（HTTP 端点自己返回 CORS，绕开体验版
 * 不允许把本站域名加进安全白名单的限制），不依赖任何账号体系。
 *
 * 身份：
 *   uid  本地随机 id（cb_uid，与访问统计共用），只在本浏览器稳定
 *   昵称 cb_nick（与文章轻留言共用），可留空，默认「过客」
 * 「我的」类数据（收藏、关注、我的回复）里，收藏已上云（favorites 集合），
 * 关掉页面再回来还在；但身份 cb_uid 是本浏览器随机生成的，清缓存即换身份，
 * 所以「跨设备」要等有了账号体系才谈得上，现在只说「不会被清掉」；
 * 点赞每帖一次、发帖 45 秒限流，用户内容一律 textContent 渲染防 XSS。
 */
(() => {
  const SITE_API =
    "https://class-cloud-d0gpmd6vg58eab7aa-1533844902.ap-shanghai.app.tcloudbase.com/site";
  const API = SITE_API + "?action=";
  const MOODS = ["平静", "思考", "灵感", "感慨"];
  const MOOD_EMOJI = { 平静: "😌", 思考: "🤔", 灵感: "✨", 感慨: "💭" };

  let posts = [];
  let cursor = 0;      // 下一段从哪条时间之前开始
  let hasMore = false;
  let currentView = "最新";
  let currentMood = null;
  let currentQuery = "";
  let selectedMood = "平静";
  let globalsBound = false;

  // ---------- 基础工具 ----------
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function uid() {
    let u = lsGet("cb_uid");
    if (!u) {
      u = "u" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
      lsSet("cb_uid", u);
    }
    return u;
  }
  function readArr(k) {
    try { const a = JSON.parse(localStorage.getItem(k) || "[]"); return Array.isArray(a) ? a : []; }
    catch (e) { return []; }
  }
  function writeArr(k, a) { lsSet(k, JSON.stringify(Array.from(new Set(a)))); }

  function showToast(msg) {
    const t = document.getElementById("toast");
    if (!t) return;
    t.textContent = msg;
    t.classList.add("show");
    setTimeout(() => t.classList.remove("show"), 2000);
  }
  function timeAgo(ts) {
    const diff = Date.now() - Number(ts || 0);
    const min = Math.floor(diff / 60000);
    if (min < 1) return "刚刚";
    if (min < 60) return min + " 分钟前";
    const h = Math.floor(min / 60);
    if (h < 24) return h + " 小时前";
    return Math.floor(h / 24) + " 天前";
  }

  // ---------- 网络 ----------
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

  // ---------- 收藏（云端为准） ----------
  // 以前只写 localStorage，换浏览器/清缓存就没了。现在一条收藏双写：
  // 本地当缓存即时出状态，云端 favorites 集合当真相，进页面时以云端列表覆盖本地。
  async function syncFavs() {
    try {
      const d = await get("favList", "&uid=" + encodeURIComponent(uid()));
      if (d && d.ok && Array.isArray(d.list)) writeArr("cb_fav", d.list.map((x) => x.pid));
    } catch (e) {}
  }

  // 返回 true 表示云端也写成功；false 时调用方要把界面状态退回去，别骗用户
  async function pushFav(pid, on) {
    try {
      const d = await post("fav", { uid: uid(), id: pid, dir: on ? 1 : -1 });
      return !!(d && d.ok);
    } catch (e) {
      return false;
    }
  }

  // ---------- 数据加载 ----------
  async function loadPosts(more) {
    const listEl = document.getElementById("postsList");
    const btn = document.getElementById("loadMore");
    if (btn) btn.textContent = "加载中…";
    const q = more && cursor ? "&before=" + cursor : "";
    const d = await get("cPosts", q);
    const list = (d && d.ok && d.list) || [];
    posts = more ? posts.concat(list) : list;
    cursor = (d && d.before) || cursor;
    hasMore = !!(d && d.more) && list.length > 0;
    if (listEl) render();
    if (btn) btn.textContent = "加载更早的";
    updateSidebar();
    syncMoreBtn();
  }

  // 「加载更早的」只在按时间浏览时出现：筛选、搜索、收藏视图里翻页没有意义
  function syncMoreBtn() {
    const btn = document.getElementById("loadMore");
    if (!btn) return;
    const show = hasMore && currentView === "最新" && !currentQuery && !currentMood;
    btn.style.display = show ? "" : "none";
  }

  let searchFillTimer = null;
  let fillBusy = false;

  // 搜索时把帖子补到 120 条上限：每次 20 条，最多 6 次请求，到无更多即停
  async function fillForSearch() {
    if (fillBusy) return;
    fillBusy = true;
    try {
      let guard = 0;
      while (hasMore && posts.length < 120 && guard++ < 8) {
        await loadPosts(true);
      }
    } catch (e) {
    } finally {
      fillBusy = false;
    }
  }

  // ---------- 视图过滤 ----------
  function viewPosts() {
    let list = posts.slice();
    if (currentQuery) {
      const q = currentQuery.toLowerCase();
      list = list.filter((p) => (p.content || "").toLowerCase().indexOf(q) >= 0);
    }
    if (currentMood) list = list.filter((p) => p.mood === currentMood);
    if (currentView === "热门") {
      list.sort((a, b) => (b.likes || 0) - (a.likes || 0));
    } else if (currentView === "关注") {
      const f = readArr("cb_follows");
      list = list.filter((p) => p.uid && f.indexOf(p.uid) >= 0);
    } else if (currentView === "我的回复") {
      const mine = readArr("cb_myreplies");
      list = list.filter((p) => mine.indexOf(p.id) >= 0);
    } else if (currentView === "我收藏的") {
      const fav = readArr("cb_fav");
      list = list.filter((p) => fav.indexOf(p.id) >= 0);
    }
    return list;
  }

  // ---------- 渲染 ----------
  function render() {
    const listEl = document.getElementById("postsList");
    if (!listEl) return;
    listEl.innerHTML = "";
    const list = viewPosts();
    if (list.length === 0) {
      const tips = {
        最新: "还没有人发帖，写下第一条吧。",
        热门: "还没有帖子，热门榜先空着。",
        关注: "还没有在本浏览器关注任何人。",
        我的回复: "你还没有回复过帖子。",
        我收藏的: "你还没有收藏帖子。",
      };
      const box = el("div", "empty-state", currentQuery
        ? "没有找到包含「" + currentQuery + "」的帖子。"
        : (tips[currentView] || "这里还没有内容。"));
      // 收藏已经在云端存着，给它一个固定入口，别只藏在 localStorage 里
      if (currentView === "我收藏的" && !currentQuery) {
        const a = el("a", "empty-link", "打开「我的收藏」页 →");
        a.href = "/profile/";
        box.appendChild(document.createElement("br"));
        box.appendChild(a);
      }
      listEl.appendChild(box);
      return;
    }
    list.forEach((p) => listEl.appendChild(postCard(p)));
    // 收藏不只这一屏：有收藏时把「收藏页」摆到列表底下，别让人以为就这些
    if (currentView === "我收藏的" && !currentQuery) {
      const a = el("a", "empty-link", "在收藏页看全部 " + list.length + " 条 →");
      a.href = "/profile/";
      const wrap = el("div", "empty-state");
      wrap.style.borderStyle = "none";
      wrap.style.paddingTop = "6px";
      wrap.appendChild(a);
      listEl.appendChild(wrap);
    }
    syncMoreBtn();
  }

  function postCard(post) {
    const card = el("div", "post-card");
    const myUid = uid();

    // 头部
    const header = el("div", "post-header");
    header.appendChild(el("div", "avatar", (post.name || "过").charAt(0).toUpperCase()));
    const userBox = el("div", "post-user");
    const nameLine = el("div", "post-username", post.name);
    if (post.uid && post.uid !== myUid) {
      const follows = readArr("cb_follows");
      const chip = el("span", "follow-chip" + (follows.indexOf(post.uid) >= 0 ? " on" : ""),
        follows.indexOf(post.uid) >= 0 ? "已关注" : "关注");
      chip.addEventListener("click", () => {
        const cur = readArr("cb_follows");
        const i = cur.indexOf(post.uid);
        if (i >= 0) cur.splice(i, 1); else cur.push(post.uid);
        writeArr("cb_follows", cur);
        chip.textContent = cur.indexOf(post.uid) >= 0 ? "已关注" : "关注";
        chip.classList.toggle("on", cur.indexOf(post.uid) >= 0);
      });
      nameLine.appendChild(chip);
    }
    userBox.appendChild(nameLine);
    userBox.appendChild(el("div", "post-time", timeAgo(post.ts)));
    header.appendChild(userBox);
    header.appendChild(el("div", "post-mood", MOOD_EMOJI[post.mood] || "😌"));
    card.appendChild(header);

    // 正文
    card.appendChild(el("div", "post-content", post.content));

    // 操作条
    const actions = el("div", "post-actions");

    const likeBtn = el("div", "action-btn");
    likeBtn.appendChild(el("span", null, "❤️ "));
    const likeN = el("span", null, String(post.likes));
    likeBtn.appendChild(likeN);
    if (lsGet("cb_pliked:" + post.id)) likeBtn.classList.add("liked");
    likeBtn.addEventListener("click", () => {
      if (lsGet("cb_pliked:" + post.id)) { showToast("这帖已经点过赞了。"); return; }
      post("cLike", { id: post.id, dir: 1, uid: uid() }).then((d) => {
        if (d && d.ok) {
          lsSet("cb_pliked:" + post.id, "1");
          likeBtn.classList.add("liked");
          likeN.textContent = d.likes;
          post.likes = d.likes;
        } else showToast("点赞没保存上，稍后再试。");
      }).catch(() => showToast("网络没通，稍后再试。"));
    });
    actions.appendChild(likeBtn);

    const cmtBtn = el("div", "action-btn");
    cmtBtn.appendChild(el("span", null, "💬 "));
    const cmtN = el("span", null, String(post.comments));
    cmtBtn.appendChild(cmtN);
    const replySection = el("div", "comments-section");
    cmtBtn.addEventListener("click", () => {
      const show = replySection.classList.toggle("show");
      if (show) loadReplies(replySection, post, cmtN);
    });
    actions.appendChild(cmtBtn);

    const favBtn = el("div", "action-btn", readArr("cb_fav").indexOf(post.id) >= 0 ? "⭐ 已收藏" : "⭐ 收藏");
    favBtn.addEventListener("click", async () => {
      if (favBtn.dataset.busy === "1") return;
      favBtn.dataset.busy = "1";
      const cur = readArr("cb_fav");
      const i = cur.indexOf(post.id);
      const on = i < 0;
      if (on) cur.push(post.id); else cur.splice(i, 1);
      writeArr("cb_fav", cur);
      favBtn.textContent = on ? "⭐ 已收藏" : "⭐ 收藏";
      const okCloud = await pushFav(post.id, on);
      favBtn.dataset.busy = "0";
      if (!okCloud) {
        // 云端没写进去就把本地退回去，避免下次进页面被云端覆盖时「收藏凭空消失」
        const back = readArr("cb_fav");
        const bi = back.indexOf(post.id);
        if (on && bi >= 0) back.splice(bi, 1);
        if (!on && bi < 0) back.push(post.id);
        writeArr("cb_fav", back);
        favBtn.textContent = on ? "⭐ 收藏（没存上，稍后再试）" : "⭐ 已收藏（没存上，稍后再试）";
        setTimeout(() => { favBtn.textContent = on ? "⭐ 收藏" : "⭐ 已收藏"; }, 1600);
      }
    });
    actions.appendChild(favBtn);
    card.appendChild(actions);

    card.appendChild(replySection);
    return card;
  }

  // ---------- 回复 ----------
  async function loadReplies(section, post, cmtN) {
    const listBox = el("div", "comment-list");
    listBox.appendChild(el("div", null, "加载中…"));
    section.innerHTML = "";
    section.appendChild(listBox);

    const d = await get("cReplies", "&postId=" + encodeURIComponent(post.id));
    const replies = (d && d.ok && d.list) || [];
    listBox.innerHTML = "";
    if (replies.length === 0) {
      listBox.appendChild(el("div", "reply-empty", "还没有回复，来做第一个。"));
    } else {
      replies.forEach((r) => listBox.appendChild(replyItem(r)));
    }

    // 输入区
    const inputArea = el("div", "comment-input-area");
    const input = document.createElement("input");
    input.type = "text";
    input.className = "comment-input";
    input.maxLength = 600;
    input.placeholder = "写下你的回复…";
    const sendBtn = el("button", "comment-submit", "发送");
    function send() {
      const text = input.value.trim();
      if (!text) { showToast("回复不能为空。"); return; }
      sendBtn.disabled = true;
      post("cReply", { postId: post.id, name: lsGet("cb_nick") || "", uid: uid(), content: text })
        .then((res) => {
          if (res && res.ok) {
            const mine = readArr("cb_myreplies");
            mine.push(post.id);
            writeArr("cb_myreplies", mine);
            input.value = "";
            post.comments += 1;
            cmtN.textContent = post.comments;
            loadReplies(section, post, cmtN);
          } else {
            showToast((res && res.err) || "回复没发出去。");
            sendBtn.disabled = false;
          }
        })
        .catch(() => { showToast("网络没通。"); sendBtn.disabled = false; });
    }
    sendBtn.addEventListener("click", send);
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") send(); });
    inputArea.appendChild(input);
    inputArea.appendChild(sendBtn);
    section.appendChild(inputArea);
  }

  function replyItem(r) {
    const wrap = el("div", "comment-item");
    wrap.appendChild(el("div", "comment-avatar", (r.name || "过").charAt(0).toUpperCase()));
    const box = el("div", "comment-content");
    const head = el("div", "comment-header");
    head.appendChild(el("span", "comment-username", r.name));
    head.appendChild(el("span", "comment-time", timeAgo(r.ts)));
    box.appendChild(head);
    box.appendChild(el("div", "comment-text", r.content));
    const foot = el("div", "comment-foot");
    const like = el("span", "comment-like" + (lsGet("cb_rliked:" + r.id) ? " liked" : ""));
    like.appendChild(el("span", null, "❤️ "));
    const n = el("span", null, String(r.likes));
    like.appendChild(n);
    like.addEventListener("click", () => {
      if (lsGet("cb_rliked:" + r.id)) { showToast("已经点过了。"); return; }
      post("cReplyLike", { id: r.id, uid: uid() }).then((d) => {
        if (d && d.ok) {
          lsSet("cb_rliked:" + r.id, "1");
          like.classList.add("liked");
          n.textContent = d.likes;
        }
      }).catch(() => {});
    });
    foot.appendChild(like);
    box.appendChild(foot);
    wrap.appendChild(box);
    return wrap;
  }

  // ---------- 发帖 ----------
  function publishPost() {
    const input = document.getElementById("postInput");
    const nickInput = document.getElementById("nickInput");
    const content = input.value.trim();
    if (!content) { showToast("内容不能为空。"); return; }
    if (content.length > 600) { showToast("内容不超过 600 字。"); return; }
    const last = Number(lsGet("cb_lastpost") || 0);
    if (Date.now() - last < 45000) {
      showToast("歇口气，" + Math.ceil((45000 - (Date.now() - last)) / 1000) + " 秒后再发。");
      return;
    }
    const nick = (nickInput && nickInput.value.trim()) || "";
    if (nick) lsSet("cb_nick", nick);
    post("cPost", { name: nick, uid: uid(), content: content, mood: selectedMood })
      .then((d) => {
        if (d && d.ok) {
          lsSet("cb_lastpost", String(Date.now()));
          input.value = "";
          showToast("发布成功。");
          loadPosts();
        } else {
          showToast((d && d.err) || "发布没成功，稍后再试。");
        }
      })
      .catch(() => showToast("网络没通，稍后再试。"));
  }

  // ---------- 右侧真实统计 ----------
  function updateSidebar() {
    const totalLikes = posts.reduce((s, p) => s + (p.likes || 0), 0);
    const totalCmt = posts.reduce((s, p) => s + (p.comments || 0), 0);
    const set = (id, val) => { const e = document.getElementById(id); if (e) e.textContent = val; };
    set("stat_posts", String(posts.length));
    set("stat_likes", String(totalLikes));
    set("stat_replies", String(totalCmt));
    MOODS.forEach((m) => {
      set("stat_mood_" + m, String(posts.filter((p) => p.mood === m).length));
    });
  }

  // ---------- 页面适配 ----------
  function ensureNickInput() {
    const composer = document.querySelector(".composer");
    if (!composer || composer.querySelector(".nick-row")) return;
    const row = el("div", "nick-row");
    const input = document.createElement("input");
    input.type = "text";
    input.id = "nickInput";
    input.maxLength = 24;
    input.placeholder = "昵称（可留空，默认「过客」）";
    input.value = lsGet("cb_nick") || "";
    row.appendChild(input);
    composer.insertBefore(row, composer.firstChild);
  }

  function hideLogin() {
    document.querySelectorAll('button[onclick*="admin/login"], a[href*="admin/login"]')
      .forEach((b) => { b.style.display = "none"; });
  }

  function bindGlobals() {
    if (globalsBound) return;
    globalsBound = true;
    window.publishPost = publishPost;
    window.switchTab = function (node, name) {
      document.querySelectorAll(".tab").forEach((t) => t.classList.remove("active"));
      node.classList.add("active");
      currentView = name;
      render();
    };
    window.switchNav = function (node, name) {
      node.parentElement.querySelectorAll(".nav-item").forEach((n) => n.classList.remove("active"));
      node.classList.add("active");
      if (MOODS.indexOf(name) >= 0) {
        currentMood = currentMood === name ? null : name;
        showToast(currentMood ? "只看「" + name + "」。" : "取消心情筛选。");
      } else {
        currentView = name;
      }
      render();
      // 「热门 / 关注 / 我的回复 / 我收藏的」同样不能只看首屏 20 条
      if (currentView !== "最新") {
        clearTimeout(searchFillTimer);
        searchFillTimer = setTimeout(fillForSearch, 200);
      }
    };
    window.switchMoodFilter = function (node, mood) {
      window.switchNav(node, mood);
    };
    window.applySearch = function (v) {
      currentQuery = (v || "").trim();
      render();
      if (!currentQuery) return;
      // 搜索不能只搜已加载的那 20 条：边搜边把后面的补齐，补到 120 条或到底为止
      clearTimeout(searchFillTimer);
      searchFillTimer = setTimeout(fillForSearch, 320);
    };
    window.selectMood = function (node) {
      document.querySelectorAll(".composer .mood").forEach((m) => m.classList.remove("active"));
      node.classList.add("active");
      selectedMood = node.getAttribute("data-mood") || "平静";
    };
  }

  async function mount() {
    if (!document.getElementById("postsList")) return;
    bindGlobals();
    hideLogin();
    ensureNickInput();
    // 心情按钮补上 data-mood，避免依赖 emoji 反查
    document.querySelectorAll(".composer .mood").forEach((m, i) => {
      m.setAttribute("data-mood", MOODS[i]);
      if (MOODS[i] === selectedMood) m.classList.add("active");
    });
    const btn = document.getElementById("loadMore");
    if (btn) btn.addEventListener("click", () => { if (hasMore) loadPosts(true); });
    await syncFavs();
    await loadPosts();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mount, { once: true });
  } else {
    mount();
  }

  // pjax 切页后重挂
  function hookPjax() {
    if (window.btf && typeof window.btf.addGlobalFn === "function") {
      window.btf.addGlobalFn("pjaxComplete", mount, "community-main");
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
