/* 由页内 inline 抽出，defer 执行：等 supabase UMD 就绪再建 client */
const supabaseUrl = 'https://xyxrwstdhmauwrbrojnr.supabase.co';
const supabaseKey = 'sb_publishable_Vu7vCurGlKENUEo2i8cl9w_jHo36hjG';
const sb = CloudSB.createClient();
let selectedMood = '平静';
const MOOD_EMOJI = { '平静': '😌', '思考': '🤔', '灵感': '✨', '感慨': '💭' };
const MOOD_NAME = { '😌': '平静', '🤔': '思考', '✨': '灵感', '💭': '感慨' };
function moodName(m) { const t = String(m || '').trim(); return MOOD_NAME[t] || t || '平静'; }
function moodEmoji(m) { return MOOD_EMOJI[moodName(m)] || (String(m || '').trim() || '😌'); }
let currentUser = null;
let posts = [];
let currentView = '最新';
let currentMood = null;
let currentQuery = '';
let myFollows = new Set();   // 我关注的人（user_id）
// 后端健康检查：域名解析失败或服务不可达时，转入维护态而不是拼命跳登录页
async function backendAlive() {
  try {
    return await CloudSB.health();
  } catch (e) { return false; }
}
function enterMaintenance() {
  document.body.classList.add('svc-down');
  const feed = document.querySelector('.feed');
  const header = document.querySelector('.feed-header');
  const composer = document.querySelector('.composer');
  if (composer) composer.style.display = 'none';
  if (feed && header) {
    const banner = document.createElement('div');
    banner.className = 'svc-banner';
    banner.setAttribute('style', 'display:flex;gap:10px;align-items:flex-start;flex-wrap:wrap;margin:14px 0;padding:14px 16px;border-radius:14px;background:#fff7ed;border:1px solid #f2dcc4;color:#8a5a33;font-size:.9rem;line-height:1.7;');
    banner.innerHTML = '<b style="font-size:.95rem">🛠 社区服务维护中</b>' +
      '<span>后端连接暂时不可用，登录与发帖已暂停。想说话可以先到页面下方「同频留言」，那里用 GitHub 账号就能发言；服务恢复后刷新本页即可继续使用。</span>';
    header.insertAdjacentElement('afterend', banner);
  }
  const list = document.getElementById('postsList');
  if (list) {
    list.innerHTML = '<div class="empty-state" style="text-align:center;padding:28px;color:var(--text-dim);">后端恢复后，这里的帖子会重新出现。现在可以先在下方「同频留言」说话。</div>';
  }
}
async function init() {
  const alive = await backendAlive();
  if (!alive) { enterMaintenance(); return; }
  let user = null;
  try {
    const { data } = await sb.auth.getUser();
    user = data && data.user;
  } catch (e) { user = null; }
  currentUser = user;
  try {
    const { data: prof } = await sb.from('profiles').select('status').eq('id', user.id).single();
    if (prof && prof.status === 'banned') {
      currentUser = null;
      showToast('该账号已被封禁，暂时不能发帖或评论');
    }
  } catch (e) { /* 拿不到资料不影响浏览 */ }
  if (!currentUser) {
    // 游客也能读：不踢去登录页，只在发帖区提示
    const composer = document.querySelector('.composer');
    if (composer) {
      composer.innerHTML = '<div style="padding:14px 16px;border-radius:14px;background:rgba(104,159,137,.1);border:1px solid rgba(104,159,137,.28);font-size:.88rem;line-height:1.8;">' +
        '<a href="/admin/login.html?redirect=' + encodeURIComponent('/community/') + '" style="color:var(--main,#689f89);text-decoration:underline;">登录</a> 后可以发帖、评论、点赞和收藏；现在可以先看大家的动态。</div>';
    }
  }
  await loadPosts();
  if (currentUser) recordVisit().catch(() => {});
}

async function recordVisit() {
  try {
    const key = 'visit:' + location.pathname;
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, '1');
    await sb.from('visits').insert({ path: location.pathname, user_id: currentUser ? currentUser.id : null, created_at: new Date().toISOString() });
  } catch (e) { /* 统计失败不影响页面 */ }
}
async function loadPosts() {
  const postsList = document.getElementById('postsList');
  postsList.innerHTML = '<div style="text-align:center;padding:40px;color:var(--text-dim);">加载中...</div>';
  try {
    const { data, error } = await sb
      .from('community_posts')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(20);
    if (error) throw error;
    posts = data || [];
    await loadFollows();
    await renderCurrent();
  } catch (e) {
    console.error('加载帖子失败:', e);
    postsList.innerHTML = '<div class="empty-state" style="text-align:center;padding:28px;color:var(--text-dim);">帖子没加载出来</div>';
    showToast('数据库没连上' + (window.CloudSB && CloudSB.driver === 'cloudbase'
      ? '：云开发鉴权没通（控制台要开匿名/邮箱登录，体验版套餐还不允许本站域名）'
      : '：本地仿真后端没起（python3 交付/云开发-本地仿真后端.py --port 8126 --root blog）'));
  }
}
const nameCache = {};
async function userName(id) {
  if (!id) return '匿名用户';
  if (nameCache[id]) return nameCache[id];
  try {
    const { data } = await sb.from('profiles').select('username').eq('id', id);
    const n = (data || [])[0] && (data || [])[0].username;
    if (n) { nameCache[id] = n; return n; }
  } catch (e) { /* 拿不到就退回匿名 */ }
  return '匿名用户';
}
async function renderPosts(listArg) {
  const postsList = document.getElementById('postsList');
  const list = Array.isArray(listArg) ? listArg : posts;
  if (list.length === 0) {
    if (currentQuery) {
      postsList.innerHTML = '<div class="empty-state" style="text-align:center;padding:28px;color:var(--text-dim);">没有找到包含「' + escapeHtml(currentQuery) + '」的帖子</div>';
      return;
    }
    const tips = {
      '最新': '还没有人发帖，写下第一条吧',
      '热门': '还没有帖子，热门榜先空着',
      '我的回复': currentUser ? '你还没回复过帖子' : '登录后能看到你回复过的帖子',
      '我收藏的': currentUser ? '你还没收藏帖子' : '登录后能看到你收藏的帖子'
    };
    postsList.innerHTML = '<div class="empty-state" style="text-align:center;padding:28px;color:var(--text-dim);">' + (tips[currentView] || '这里还没有内容') + '</div>';
    return;
  }
  
  // 先拿用户名（缓存过的不再查）
  const names = await Promise.all(list.map(p => userName(p.user_id)));
  let html = list.map((post, idx) => {
    const username = names[idx];
    const avatarChar = username.charAt(0).toUpperCase();
    const timeAgo = formatTime(post.created_at);
    const likes = post.likes || 0;
    const comments = post.comments || 0;
    
    return `
      <div class="post-card" data-id="${post.id}">
        <div class="post-header">
          <div class="avatar">${avatarChar}</div>
          <div class="post-user">
            <div class="post-username">${escapeHtml(username)}${
              (currentUser && post.user_id && post.user_id !== currentUser.id)
                ? `<span class="follow-chip${myFollows.has(post.user_id) ? ' on' : ''}" onclick="toggleFollow('${post.user_id}', this)">${myFollows.has(post.user_id) ? '已关注' : '关注'}</span>`
                : ''
            }</div>
            <div class="post-time">${timeAgo}</div>
          </div>
          <div class="post-mood">${moodEmoji(post.mood)}</div>
        </div>
        <div class="post-content">${escapeHtml(post.content || '')}</div>
        <div class="post-actions">
          <div class="action-btn" onclick="toggleLike(this, '${post.id}')">❤️ <span>${likes}</span></div>
          <div class="action-btn" onclick="toggleComments(this, '${post.id}')">💬 <span>${comments}</span></div>
          <div class="action-btn" onclick="toggleFav(this, '${post.id}')">⭐ 收藏</div>
        </div>
        <div class="comments-section" id="comments-${post.id}">
          <div class="comment-list" id="commentList-${post.id}">
            <div style="text-align:center;padding:10px;color:var(--text-dim);font-size:0.85rem;">暂无评论</div>
          </div>
          <div class="comment-input-area">
            <input type="text" class="comment-input" id="commentInput-${post.id}" placeholder="写下你的评论..." />
            <button class="comment-submit" onclick="submitComment('${post.id}')">发送</button>
          </div>
        </div>
      </div>
    `;
  }).join('');
  
  
  postsList.innerHTML = html;
}

async function publishPost() {
  const input = document.getElementById('postInput');
  const content = input.value.trim();
  if (!content) { showToast('请输入内容'); return; }
  if (!currentUser) {
    showToast('请先登录，3秒后跳转登录页...');
    setTimeout(() => window.location.href = '/admin/login.html?redirect=' + encodeURIComponent(window.location.pathname), 3000);
    return;
  }
  try {
    const { data, error } = await sb
      .from('community_posts')
      .insert({ user_id: currentUser.id, content: content, mood: selectedMood, likes: 0, comments: 0 })
      .select();
    if (error) throw error;
    input.value = '';
    showToast('发布成功');
    await loadPosts();
  } catch (e) {
    console.error('发布失败:', e);
    showToast('发布失败：' + e.message);
  }
}
async function toggleLike(btn, postId) {
  // 点赞要落库，否则刷新即回零、别人也看不见
  if (!currentUser) { showToast('请先登录'); return; }
  const span = btn.querySelector('span');
  const wasLiked = btn.classList.contains('liked');
  const cur = parseInt(span.textContent) || 0;
  const next = Math.max(0, cur + (wasLiked ? -1 : 1));
  btn.classList.toggle('liked', !wasLiked);
  span.textContent = next;
  try {
    const { error } = await sb.from('community_posts').update({ likes: next }).eq('id', postId);
    if (error) throw error;
  } catch (e) {
    btn.classList.toggle('liked', wasLiked);
    span.textContent = cur;
    console.error('点赞失败:', e);
    showToast('点赞没保存上，稍后再试');
  }
}
async function toggleFav(btn, postId) {
  // 收藏落在 favorites 集合，刷新后仍能回读
  if (!currentUser) { showToast('请先登录'); return; }
  const wasFav = btn.classList.contains('liked');
  btn.classList.toggle('liked', !wasFav);
  btn.innerHTML = wasFav ? '⭐ 收藏' : '⭐ 已收藏';
  try {
    const { data: rows } = await sb.from('favorites').select('*').eq('user_id', currentUser.id).eq('post_id', postId);
    const hit = (rows || [])[0];
    if (wasFav) {
      if (hit) await sb.from('favorites').delete().eq('id', hit.id);
    } else if (!hit) {
      await sb.from('favorites').insert({ user_id: currentUser.id, post_id: postId, created_at: new Date().toISOString() });
    }
  } catch (e) {
    btn.classList.toggle('liked', wasFav);
    btn.innerHTML = wasFav ? '⭐ 已收藏' : '⭐ 收藏';
    console.error('收藏失败:', e); showToast('收藏没保存上，稍后再试');
  }
}
function toggleComments(btn, postId) {
  const section = document.getElementById('comments-' + postId);
  if (section.classList.contains('show')) {
    section.classList.remove('show');
  } else {
    section.classList.add('show');
    loadComments(postId);
  }
}
async function loadComments(postId) {
  const listEl = document.getElementById('commentList-' + postId);
  listEl.innerHTML = '<div style="text-align:center;padding:10px;color:var(--text-dim);font-size:0.85rem;">加载中...</div>';
  
  try {
    const { data, error } = await sb
      .from('community_replies')
      .select('*')
      .eq('post_id', postId)
      .order('created_at', { ascending: true });
    if (error) throw error;
    if (!data || data.length === 0) {
      listEl.innerHTML = '<div style="text-align:center;padding:14px;color:var(--text-dim);font-size:0.85rem;">还没有评论，来做第一个</div>';
      return;
    }
    const cNames = await Promise.all(data.map(c => userName(c.user_id)));
    listEl.innerHTML = data.map((comment, idx) => {
      const username = cNames[idx];
      const avatarChar = username.charAt(0).toUpperCase();
      const timeAgo = formatTime(comment.created_at);
      return `
        <div class="comment-item">
          <div class="comment-avatar">${avatarChar}</div>
          <div class="comment-content">
            <div class="comment-header">
              <span class="comment-username">${escapeHtml(username)}</span>
              <span class="comment-time">${timeAgo}</span>
            </div>
            <div class="comment-text">${escapeHtml(comment.content || '')}</div>
            <div class="comment-foot" style="margin-top:6px;font-size:.78rem;color:var(--text-dim);">
              <span class="comment-like" onclick="likeComment('${comment.id}', this)" style="cursor:pointer;user-select:none;">❤️ <span>${comment.likes || 0}</span></span>
            </div>
          </div>
        </div>
      `;
    }).join('');
  } catch (e) {
    console.error('加载评论失败:', e);
    listEl.innerHTML = '<div style="text-align:center;padding:14px;color:var(--text-dim);font-size:0.85rem;">评论加载失败，稍后重试</div>';
  }
}
async function likeComment(replyId, btn) {
  if (!currentUser) { showToast('登录后才能点赞'); return; }
  const span = btn.querySelector('span');
  const wasLiked = btn.classList.contains('liked');
  const cur = parseInt(span.textContent) || 0;
  const next = Math.max(0, cur + (wasLiked ? -1 : 1));
  btn.classList.toggle('liked', !wasLiked);
  span.textContent = next;
  try {
    const { error } = await sb.from('community_replies').update({ likes: next }).eq('id', replyId);
    if (error) throw error;
  } catch (e) {
    btn.classList.toggle('liked', wasLiked);
    span.textContent = cur;
    console.error('评论点赞失败:', e);
    showToast('点赞没保存上，稍后再试');
  }
}

async function submitComment(postId) {
  const input = document.getElementById('commentInput-' + postId);
  const content = input.value.trim();
  if (!content) { showToast('请输入评论内容'); return; }
  if (!currentUser) { showToast('请先登录'); return; }
  try {
    const { data, error } = await sb
      .from('community_replies')
      .insert({ post_id: postId, user_id: currentUser.id, content: content, likes: 0 })
      .select();
    if (error) throw error;
    input.value = '';
    showToast('评论发布成功');
    try {
      const { data: rows } = await sb.from('community_posts').select('comments').eq('id', postId);
      const cur = parseInt(((rows || [])[0] || {}).comments) || 0;
      await sb.from('community_posts').update({ comments: cur + 1 }).eq('id', postId);
      const badge = document.querySelector('.post-card[data-id="' + postId + '"] .action-btn[onclick*="toggleComments"] span');
      if (badge) badge.textContent = cur + 1;
    } catch (e) { console.error('评论计数更新失败:', e); }
    await loadComments(postId);
  } catch (e) {
    console.error('评论失败:', e);
    showToast('评论失败：' + e.message);
  }
}
async function toggleFollow(targetId, el) {
  if (!currentUser) { showToast('登录后才能关注别人'); return; }
  if (targetId === currentUser.id) { showToast('不能关注自己'); return; }
  const on = myFollows.has(targetId);
  try {
    if (on) {
      const { data } = await sb.from('follows').select('id').eq('user_id', currentUser.id).eq('target_id', targetId);
      const row = (data || [])[0];
      if (row) await sb.from('follows').delete().eq('id', row.id);
      myFollows.delete(targetId);
      showToast('已取消关注');
    } else {
      await sb.from('follows').insert({ user_id: currentUser.id, target_id: targetId, created_at: new Date().toISOString() });
      myFollows.add(targetId);
      showToast('已关注，可在「关注」里只看 TA 的帖子');
    }
    document.querySelectorAll('.follow-chip[onclick*="' + targetId + '"]').forEach(c => {
      c.classList.toggle('on', myFollows.has(targetId));
      c.textContent = myFollows.has(targetId) ? '已关注' : '关注';
    });
    if (currentView === '关注') renderCurrent();
  } catch (e) {
    console.error('关注失败:', e);
    showToast('关注失败：' + (e.message || e));
  }
}
async function loadFollows() {
  myFollows = new Set();
  if (!currentUser) return;
  try {
    const { data } = await sb.from('follows').select('target_id').eq('user_id', currentUser.id);
    (data || []).forEach(r => myFollows.add(r.target_id));
  } catch (e) { console.error('读取关注失败:', e); }
}
function formatTime(dateStr) {
  const date = new Date(dateStr);
  const now = new Date();
  const diff = now - date;
  const minutes = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days = Math.floor(diff / 86400000);
  if (minutes < 1) return '刚刚';
  if (minutes < 60) return minutes + '分钟前';
  if (hours < 24) return hours + '小时前';
  return days + '天前';
}
function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}
function showToast(msg) {
  const toast = document.getElementById('toast');
  toast.textContent = msg;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 2000);
}
function switchTab(el, name) {
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  el.classList.add('active');
  applyView(name);
}
function switchNav(el, name) {
  el.parentElement.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  el.classList.add('active');
  // 「我的回复」「我收藏的」在左栏是导航，不在心情频道里
  if (['最新', '热门', '我的回复', '我收藏的'].indexOf(name) >= 0) applyView(name);
  else applyMood(name);
}
async function applyView(name) {
  currentView = name;
  await renderCurrent();
}
async function applyMood(mood) {
  currentMood = (currentMood === mood) ? null : mood;
  showToast(currentMood ? '只看「' + mood + '」' : '取消心情筛选');
  await renderCurrent();
}
async function renderCurrent() {
  const list = await computeViewPosts();
  await renderPosts(list);
}
async function computeViewPosts() {
  let list = posts.slice();
  if (currentQuery) {
    const q = currentQuery.toLowerCase();
    list = list.filter(p => (p.content || '').toLowerCase().indexOf(q) >= 0);
  }
  if (currentMood) {
    list = list.filter(p => ((p.mood || '') + '').indexOf(currentMood) >= 0);
  }
  if (currentView === '热门') {
    list.sort((a, b) => (b.likes || 0) - (a.likes || 0));
  } else if (currentView === '我的回复') {
    if (!currentUser) return [];
    const { data } = await sb.from('community_replies').select('post_id').eq('user_id', currentUser.id);
    const ids = new Set((data || []).map(r => r.post_id));
    list = list.filter(p => ids.has(p.id));
  } else if (currentView === '关注') {
    if (!currentUser) return [];
    list = list.filter(p => myFollows.has(p.user_id));
  } else if (currentView === '我收藏的') {
    if (!currentUser) return [];
    const { data } = await sb.from('favorites').select('post_id').eq('user_id', currentUser.id);
    const ids = new Set((data || []).map(r => r.post_id));
    list = list.filter(p => ids.has(p.id));
  }
  return list;
}
function switchMoodFilter(el, mood) { applyMood(mood); }
function applySearch(v) {
  currentQuery = (v || '').trim();
  renderCurrent();
}
function selectMood(el) {
  document.querySelectorAll('.mood').forEach(m => m.classList.remove('active'));
  el.classList.add('active');
  selectedMood = moodName(el.textContent);
}
window.addEventListener('load', init);
