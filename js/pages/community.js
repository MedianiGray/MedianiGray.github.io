/* 由页内 inline 抽出，defer 执行：等 supabase UMD 就绪再建 client */
const supabaseUrl = 'https://xyxrwstdhmauwrbrojnr.supabase.co';
const supabaseKey = 'sb_publishable_Vu7vCurGlKENUEo2i8cl9w_jHo36hjG';
const sb = CloudSB.createClient();
let selectedMood = '😌';
let currentUser = null;
let posts = [];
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
      '<span>后端连接暂时不可用，登录与发帖已暂停；下方为示例动态。服务恢复后刷新本页即可继续使用。</span>';
    header.insertAdjacentElement('afterend', banner);
  }
  loadPosts();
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
    showToast('请先登录，3秒后跳转登录页...');
    setTimeout(() => window.location.href = '/admin/login.html?redirect=' + encodeURIComponent(window.location.pathname), 3000);
    return;
  }
  await loadPosts();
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
    renderPosts();
  } catch (e) {
    console.error('加载帖子失败:', e);
    postsList.innerHTML = '<div class="empty-state" style="text-align:center;padding:28px;color:var(--text-dim);">还没有人发帖，写下第一条吧</div>';
    showToast('数据库没连上，暂时只能显示空列表');
  }
}
function renderPosts() {
  const postsList = document.getElementById('postsList');
  if (posts.length === 0) {
    postsList.innerHTML = '<div class="empty-state" style="text-align:center;padding:28px;color:var(--text-dim);">还没有人发帖，写下第一条吧</div>';
    return;
  }
  
  // 先渲染真实帖子
  let html = posts.map(post => {
    const username = '匿名用户';
    const avatarChar = username.charAt(0).toUpperCase();
    const timeAgo = formatTime(post.created_at);
    const likes = post.likes || 0;
    const comments = post.comments || 0;
    
    return `
      <div class="post-card" data-id="${post.id}">
        <div class="post-header">
          <div class="avatar">${avatarChar}</div>
          <div class="post-user">
            <div class="post-username">${escapeHtml(username)}</div>
            <div class="post-time">${timeAgo}</div>
          </div>
          <div class="post-mood">${post.mood || '😌'}</div>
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
    listEl.innerHTML = data.map(comment => {
      const username = '匿名用户';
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
          </div>
        </div>
      `;
    }).join('');
  } catch (e) {
    console.error('加载评论失败:', e);
    listEl.innerHTML = '<div style="text-align:center;padding:14px;color:var(--text-dim);font-size:0.85rem;">评论加载失败，稍后重试</div>';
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
  showToast('切换到：' + name);
}
function switchNav(el, name) {
  el.parentElement.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  el.classList.add('active');
  showToast('切换到：' + name);
}
function selectMood(el) {
  document.querySelectorAll('.mood').forEach(m => m.classList.remove('active'));
  el.classList.add('active');
  selectedMood = el.textContent;
}
function switchMoodFilter(el, mood) {
  showToast('筛选心情：' + mood);
}
window.addEventListener('load', init);
