/* 由页内 inline 抽出，defer 执行：等 supabase UMD 就绪再建 client */
// 初始化Supabase
const supabaseUrl = 'https://xyxrwstdhmauwrbrojnr.supabase.co';
const supabaseKey = 'sb_publishable_Vu7vCurGlKENUEo2i8cl9w_jHo36hjG';
const sb = CloudSB.createClient();

let currentUser = null;
let userProfile = null;

// 页面加载时初始化
async function init() {
  const { data: { user } } = await sb.auth.getUser();
  
  if (!user) {
    // 后端挂了就别把人往登录页踢：停在原页给出维护提示，恢复后刷新即可
    const online = await CloudSB.health();
    if (!online) {
      const box = document.querySelector('main, #main, .container') || document.body;
      box.insertAdjacentHTML('afterbegin', '<div class="notice-card" style="margin:18px auto;max-width:640px;padding:16px 18px;border:1px solid rgba(255,255,255,0.12);border-radius:12px;line-height:1.8;">登录服务维护中，登录与注册暂停。恢复后刷新本页即可继续；想留言可以先去 <a href="/community/" style="text-decoration:underline">同频相聚</a>，那边用 GitHub 账号就能说话。</div>');
      return;
    }
    showToast('请先登录，3秒后跳转登录页...');
    setTimeout(() => window.location.href = '/admin/login.html?redirect=' + encodeURIComponent(window.location.pathname), 3000);
    return;
  }
  
  currentUser = user;
  await loadUserProfile();
  await loadUserStats();
  await loadUserPosts();
  await loadUserComments();
  await loadUserFavorites();
}

// 加载用户资料
async function loadUserProfile() {
  try {
    const { data, error } = await sb
      .from('profiles')
      .select('*')
      .eq('id', currentUser.id)
      .single();
    
    if (error) throw error;
    userProfile = data;
    
    // 更新页面显示
    const username = data.username || currentUser.email.split('@')[0];
    const avatarChar = username.charAt(0).toUpperCase();
    const role = data.role || 'user';
    const roleText = { 'super_admin': '超级管理员', 'admin': '管理员', 'user': '普通用户' }[role] || '普通用户';
    
    document.querySelector('.avatar').textContent = avatarChar;
    document.querySelector('.username').textContent = username;
    document.querySelector('.role-badge').textContent = roleText;
    
    if (data.bio) {
      document.querySelector('.bio').textContent = data.bio;
    }
  } catch (e) {
    console.error('加载用户资料失败:', e);
    // 使用默认值
    const email = currentUser.email;
    const username = email.split('@')[0];
    document.querySelector('.avatar').textContent = username.charAt(0).toUpperCase();
    document.querySelector('.username').textContent = username;
  }
}

// 加载用户统计
async function loadUserStats() {
  try {
    // 文章数
    const { count: postCount } = await sb
      .from('posts')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', currentUser.id);
    
    // 点赞数（从community_posts）
    const { data: likedPosts } = await sb
      .from('community_posts')
      .select('likes')
      .eq('user_id', currentUser.id);
    
    const totalLikes = likedPosts ? likedPosts.reduce((sum, p) => sum + (p.likes || 0), 0) : 0;
    
    // 收藏数
    const { count: favCount } = await sb
      .from('favorites')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', currentUser.id);
    
    // 更新统计
    const stats = document.querySelectorAll('.stat-number');
    if (stats[0]) stats[0].textContent = postCount || 0;
    if (stats[1]) stats[1].textContent = totalLikes || 0;
    if (stats[2]) stats[2].textContent = favCount || 0;
  } catch (e) {
    console.error('加载统计失败:', e);
  }
}

// 加载用户文章
async function loadUserPosts() {
  try {
    const { data, error } = await sb
      .from('posts')
      .select('*')
      .eq('user_id', currentUser.id)
      .order('created_at', { ascending: false })
      .limit(10);
    
    if (error) throw error;
    
    const postsTab = document.getElementById('postsTab');
    if (!data || data.length === 0) {
      postsTab.innerHTML = '<div style="text-align:center;padding:40px;color:var(--text-dim);">还没有发布文章</div>';
      return;
    }
    
    postsTab.innerHTML = data.map(post => `
      <div class="content-item" onclick="showToast('打开文章')">
        <h4>${escapeHtml(post.title || '无标题')}</h4>
        <p>${escapeHtml((post.content || '').substring(0, 100))}...</p>
        <div class="content-meta">
          <span>📅 ${formatDate(post.created_at)}</span>
          <span>👁️ 浏览 ${post.views || 0}</span>
          <span>❤️ 点赞 ${post.likes || 0}</span>
        </div>
      </div>
    `).join('');
  } catch (e) {
    console.error('加载文章失败:', e);
  }
}

// 加载用户评论
async function loadUserComments() {
  try {
    const { data, error } = await sb
      .from('comments')
      .select('*')
      .eq('user_id', currentUser.id)
      .order('created_at', { ascending: false })
      .limit(10);
    
    if (error) throw error;
    
    const commentsTab = document.getElementById('commentsTab');
    if (!data || data.length === 0) {
      commentsTab.innerHTML = '<div style="text-align:center;padding:40px;color:var(--text-dim);">还没有评论</div>';
      return;
    }
    
    commentsTab.innerHTML = data.map(comment => `
      <div class="content-item" onclick="showToast('打开评论')">
        <h4>评论</h4>
        <p>${escapeHtml(comment.content || '')}</p>
        <div class="content-meta">
          <span>📅 ${formatDate(comment.created_at)}</span>
        </div>
      </div>
    `).join('');
  } catch (e) {
    console.error('加载评论失败:', e);
  }
}

// 加载用户收藏
async function loadUserFavorites() {
  try {
    const { data, error } = await sb
      .from('favorites')
      .select('*, posts(title, content)')
      .eq('user_id', currentUser.id)
      .order('created_at', { ascending: false })
      .limit(10);
    
    if (error) throw error;
    
    const favoritesTab = document.getElementById('favoritesTab');
    if (!data || data.length === 0) {
      favoritesTab.innerHTML = '<div style="text-align:center;padding:40px;color:var(--text-dim);">还没有收藏</div>';
      return;
    }
    
    favoritesTab.innerHTML = data.map(fav => {
      const post = fav.posts || {};
      return `
        <div class="content-item" onclick="showToast('打开收藏')">
          <h4>${escapeHtml(post.title || '收藏内容')}</h4>
          <p>${escapeHtml((post.content || '').substring(0, 100))}...</p>
          <div class="content-meta">
            <span>📅 收藏于 ${formatDate(fav.created_at)}</span>
          </div>
        </div>
      `;
    }).join('');
  } catch (e) {
    console.error('加载收藏失败:', e);
  }
}

// 工具函数
function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text || '';
  return div.innerHTML;
}

function formatDate(dateStr) {
  if (!dateStr) return '';
  const date = new Date(dateStr);
  return date.toLocaleDateString('zh-CN');
}

function showToast(msg) {
  const toast = document.getElementById('toast');
  toast.textContent = msg;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 2000);
}

function switchTab(el, tabName) {
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  el.classList.add('active');
  
  document.getElementById('postsTab').style.display = tabName === 'posts' ? 'flex' : 'none';
  document.getElementById('commentsTab').style.display = tabName === 'comments' ? 'flex' : 'none';
  document.getElementById('favoritesTab').style.display = tabName === 'favorites' ? 'flex' : 'none';
  document.getElementById('settingsTab').style.display = tabName === 'settings' ? 'block' : 'none';
}

function toggleSwitch(el) {
  el.classList.toggle('on');
  showToast(el.classList.contains('on') ? '已开启' : '已关闭');
}

function openEditModal() {
  document.getElementById('editModal').style.display = 'flex';
  document.getElementById('editName').value = document.querySelector('.username').textContent;
  document.getElementById('editBio').value = document.querySelector('.bio').textContent;
}

function closeEditModal() {
  document.getElementById('editModal').style.display = 'none';
}

async function saveProfile() {
  const name = document.getElementById('editName').value;
  const bio = document.getElementById('editBio').value;
  
  const { error } = await sb
    .from('profiles')
    .update({ username: name, bio: bio })
    .eq('id', currentUser.id);
  
  if (error) {
    showToast('保存失败：' + error.message);
    return;
  }
  
  document.querySelector('.username').textContent = name;
  document.querySelector('.bio').textContent = bio;
  closeEditModal();
  showToast('保存成功');
}

// 点击遮罩关闭弹窗
document.getElementById('editModal').addEventListener('click', function(e) {
  if (e.target === this) closeEditModal();
});

async function logout() {
  await sb.auth.signOut();
  showToast('退出登录成功');
  setTimeout(() => window.location.href = '/', 1000);
}

// 启动
init();
