/* 由页内 inline 抽出，defer 执行：等 supabase UMD 就绪再建 client */
const supabaseUrl = 'https://xyxrwstdhmauwrbrojnr.supabase.co';
const supabaseKey = 'sb_publishable_Vu7vCurGlKENUEo2i8cl9w_jHo36hjG';
const sb = supabase.createClient(supabaseUrl, supabaseKey);
let selectedMood = '😌';
let currentUser = null;
let posts = [];
// 后端健康检查：域名解析失败或服务不可达时，转入维护态而不是拼命跳登录页
async function backendAlive() {
  try {
    const r = await fetch(supabaseUrl + '/auth/v1/health', { method: 'GET', cache: 'no-store' });
    return r.ok;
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
    postsList.innerHTML = getSamplePosts();
    showToast('使用示例数据（数据库未连接）');
  }
}
function renderPosts() {
  const postsList = document.getElementById('postsList');
  if (posts.length === 0) {
    postsList.innerHTML = getSamplePosts();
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
          <div class="action-btn" onclick="toggleFav(this)">⭐ 收藏</div>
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
  
  // 然后追加示例帖子
  html += getSamplePosts();
  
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
  btn.classList.toggle('liked');
  const span = btn.querySelector('span');
  span.textContent = parseInt(span.textContent) + (btn.classList.contains('liked') ? 1 : -1);
}
function toggleFav(btn) {
  btn.classList.toggle('liked');
  if (btn.classList.contains('liked')) { btn.innerHTML = '⭐ 已收藏'; } else { btn.innerHTML = '⭐ 收藏'; }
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
  
  // 示例评论数据
  const sampleComments = [
    { username: '林晓风', avatar: '林', time: '1小时前', content: '说得真好！"不需要用力的状态"，这就是我一直想表达但说不出来的感觉。' },
    { username: '沈清言', avatar: '沈', time: '2小时前', content: '留白比填满更重要。这个观点很深刻。我们总是在追求更多，却忘了空才是关键。' },
    { username: '观照者', avatar: '观', time: '3小时前', content: '镜子只是如实映照，不评判，不修饰。这就是观照的本质。' },
    { username: '自然', avatar: '自', time: '5小时前', content: '好文章！读完内心平静了很多。' },
    { username: '平衡', avatar: '平', time: '昨天', content: '谢谢分享，很有启发。' }
  ];
  
  try {
    const { data, error } = await sb
      .from('community_replies')
      .select('*')
      .eq('post_id', postId)
      .order('created_at', { ascending: true });
    if (error) throw error;
    if (!data || data.length === 0) {
      // 显示示例评论
      listEl.innerHTML = sampleComments.map(comment => `
        <div class="comment-item">
          <div class="comment-avatar">${comment.avatar}</div>
          <div class="comment-content">
            <div class="comment-header">
              <span class="comment-username">${comment.username}</span>
              <span class="comment-time">${comment.time}</span>
            </div>
            <div class="comment-text">${comment.content}</div>
          </div>
        </div>
      `).join('');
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
    // 显示示例评论
    listEl.innerHTML = sampleComments.map(comment => `
      <div class="comment-item">
        <div class="comment-avatar">${comment.avatar}</div>
        <div class="comment-content">
          <div class="comment-header">
            <span class="comment-username">${comment.username}</span>
            <span class="comment-time">${comment.time}</span>
          </div>
          <div class="comment-text">${comment.content}</div>
        </div>
      </div>
    `).join('');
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
function getSamplePosts() {
  return `
    <div class="post-card">
      <div class="post-header">
        <div class="avatar">林</div>
        <div class="post-user">
          <div class="post-username">林晓风</div>
          <div class="post-time">2小时前</div>
        </div>
        <div class="post-mood">✨</div>
      </div>
      <div class="post-content">今天傍晚的风很温柔，坐在窗边看了很久的云。突然觉得，所谓的"道"，也许就是这种不需要用力的状态。不是刻意追求什么，只是允许一切自然发生。</div>
      <div class="post-actions">
        <div class="action-btn">❤️ <span>48</span></div>
        <div class="action-btn">💬 <span>18</span></div>
        <div class="action-btn">⭐ 收藏</div>
      </div>
    </div>
    <div class="post-card">
      <div class="post-header">
        <div class="avatar">沈</div>
        <div class="post-user">
          <div class="post-username">沈清言</div>
          <div class="post-time">5小时前</div>
        </div>
        <div class="post-mood">🤔</div>
      </div>
      <div class="post-content">读了《道德经》里"三十辐共一毂，当其无，有车之用"这一句，突然懂了为什么留白比填满更重要。我们总是在追求拥有更多，却忘了"空"才是让一切运转起来的关键。</div>
      <div class="post-actions">
        <div class="action-btn">❤️ <span>86</span></div>
        <div class="action-btn">💬 <span>24</span></div>
        <div class="action-btn">⭐ 收藏</div>
      </div>
    </div>
    <div class="post-card">
      <div class="post-header">
        <div class="avatar">Med</div>
        <div class="post-user">
          <div class="post-username">MedianiGray</div>
          <div class="post-time">昨天</div>
        </div>
        <div class="post-mood">💭</div>
      </div>
      <div class="post-content">做这个站的初衷，是想找一个安静的地方，把那些说不清道不明的感受写下来。不是为了给谁看，只是想给自己一个"观照"的空间。就像镜子一样，只是如实映照，不评判，不修饰。</div>
      <div class="post-actions">
        <div class="action-btn">❤️ <span>128</span></div>
        <div class="action-btn">💬 <span>32</span></div>
        <div class="action-btn">⭐ 收藏</div>
      </div>
    </div>
    <div class="post-card">
      <div class="post-header">
        <div class="avatar">苏</div>
        <div class="post-user">
          <div class="post-username">苏映雪</div>
          <div class="post-time">昨天</div>
        </div>
        <div class="post-mood">🌸</div>
      </div>
      <div class="post-content">今天在图书馆翻到一本旧书，扉页上有前主人写的字："愿你在纷繁世界里，守住自己的节奏。"突然被这句话击中了。我们总是被外界推着走，却忘了自己本来的节奏是什么。</div>
      <div class="post-actions">
        <div class="action-btn">❤️ <span>64</span></div>
        <div class="action-btn">💬 <span>15</span></div>
        <div class="action-btn">⭐ 收藏</div>
      </div>
    </div>
    <div class="post-card">
      <div class="post-header">
        <div class="avatar">陆</div>
        <div class="post-user">
          <div class="post-username">陆远山</div>
          <div class="post-time">2天前</div>
        </div>
        <div class="post-mood">🌄</div>
      </div>
      <div class="post-content">周末去爬山，在山顶坐了很久。看着远处的城市，突然觉得那些让自己焦虑的事情，在更高的视角下都变得很小。所谓的"问题"，也许只是我们站得太低了。</div>
      <div class="post-actions">
        <div class="action-btn">❤️ <span>92</span></div>
        <div class="action-btn">💬 <span>21</span></div>
        <div class="action-btn">⭐ 收藏</div>
      </div>
    </div>
    <div class="post-card">
      <div class="post-header">
        <div class="avatar">江</div>
        <div class="post-user">
          <div class="post-username">江晚吟</div>
          <div class="post-time">3天前</div>
        </div>
        <div class="post-mood">🌙</div>
      </div>
      <div class="post-content">深夜睡不着，起来泡了杯茶。看着窗外的月亮，突然想起小时候在乡下外婆家的夜晚。那时候没有手机，没有网络，但是时间好像过得很慢，很安静。原来"慢"本身就是一种礼物。</div>
      <div class="post-actions">
        <div class="action-btn">❤️ <span>76</span></div>
        <div class="action-btn">💬 <span>19</span></div>
        <div class="action-btn">⭐ 收藏</div>
      </div>
    </div>
  `;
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
