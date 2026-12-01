/* 由页内 inline 抽出，defer 执行：等 supabase UMD 就绪再建 client */
// 初始化Supabase
const supabaseUrl = 'https://xyxrwstdhmauwrbrojnr.supabase.co';
const supabaseKey = 'sb_publishable_Vu7vCurGlKENUEo2i8cl9w_jHo36hjG';
const sb = CloudSB.createClient();

let currentUser = null;

// 页面加载时初始化
async function init() {
    const { data: { user } } = await sb.auth.getUser();
    
    if (!user) {
        showToast('请先登录');
        setTimeout(() => window.location.href = '/admin/login.html', 1500);
        return;
    }
    
    // 检查是否是管理员或超级管理员
    const role = user.role || 'user';
    if (role === 'user') {
        showToast('权限不足：只有管理员才能访问后台');
        setTimeout(() => window.location.href = '/profile/', 2000);
        return;
    }
    
    // 根据角色显示不同的侧边栏
    if (role === 'admin') {
        // 管理员隐藏用户管理和系统设置
        document.querySelector('a[href="/admin/users.html"]').style.display = 'none';
        document.querySelector('a[href="/admin/settings.html"]').style.display = 'none';
        document.querySelector('.nav-section:nth-of-type(4)').style.display = 'none';
    }
    
    // 显示当前用户角色
    const roleBadge = document.createElement('div');
    roleBadge.style.cssText = 'position:fixed;bottom:20px;left:80px;background:rgba(104,159,137,0.2);border:1px solid var(--accent);border-radius:20px;padding:8px 16px;font-size:0.85rem;color:var(--accent);z-index:1000;';
    roleBadge.innerHTML = role === 'super_admin' ? '👑 超级管理员' : '⚡ 管理员';
    document.body.appendChild(roleBadge);
    
    currentUser = user;
    await loadStats();
    await loadRecentActivity();
}

// 加载统计数据
async function loadStats() {
    try {
        // 总访问量
        const { count: visitCount } = await sb
            .from('visits')
            .select('*', { count: 'exact', head: true });
        
        // 文章数
        const { count: postCount } = await sb
            .from('posts')
            .select('*', { count: 'exact', head: true });
        
        // 用户数（从profiles表）
        const { count: userCount } = await sb
            .from('profiles')
            .select('*', { count: 'exact', head: true });
        
        // 评论数
        const { count: commentCount } = await sb
            .from('comments')
            .select('*', { count: 'exact', head: true });
        
        // 社区侧数量
        const { count: cpostCount } = await sb.from('community_posts').select('*', { count: 'exact', head: true });
        const { count: replyCount } = await sb.from('community_replies').select('*', { count: 'exact', head: true });

        // 更新统计卡片（顺序与页面一致：访问/文章/用户/社区帖/社区回复/评论）
        const stats = document.querySelectorAll('.stat-value');
        if (stats[0]) stats[0].textContent = formatNumber(visitCount || 0);
        if (stats[1]) stats[1].textContent = postCount || 0;
        if (stats[2]) stats[2].textContent = userCount || 0;
        if (stats[3]) stats[3].textContent = cpostCount || 0;
        if (stats[4]) stats[4].textContent = replyCount || 0;
        if (stats[5]) stats[5].textContent = commentCount || 0;
    } catch (e) {
        console.error('加载统计失败:', e);
        // 保持默认值
    }
}

// 加载最近活动
async function loadRecentActivity() {
    try {
        // 从多个表获取最近活动，合并后按时间排序
        const activities = [];
        
        // 最新评论
        const { data: comments } = await sb
            .from('comments')
            .select('*, profiles(username)')
            .order('created_at', { ascending: false })
            .limit(3);
        
        if (comments) {
            comments.forEach(c => {
                activities.push({
                    type: 'comment',
                    text: `${c.profiles?.username || '用户'} 发布了新评论`,
                    time: c.created_at,
                    color: '#689F89'
                });
            });
        }
        
        // 最新文章
        const { data: posts } = await sb
            .from('posts')
            .select('*, profiles(username)')
            .order('created_at', { ascending: false })
            .limit(3);
        
        if (posts) {
            posts.forEach(p => {
                activities.push({
                    type: 'post',
                    text: `发布新文章：${p.title || '无标题'}`,
                    time: p.created_at,
                    color: '#9a8f68'
                });
            });
        }
        
        // 最新用户
        const { data: users } = await sb
            .from('profiles')
            .select('username, created_at')
            .order('created_at', { ascending: false })
            .limit(3);
        
        if (users) {
            users.forEach(u => {
                activities.push({
                    type: 'user',
                    text: `新用户注册：${u.username || '匿名'}`,
                    time: u.created_at,
                    color: '#9a689f'
                });
            });
        }
        
        // 按时间排序，取最新的5条
        activities.sort((a, b) => new Date(b.time) - new Date(a.time));
        const recent = activities.slice(0, 5);
        
        // 渲染活动列表
        const activityContainer = document.querySelector('.card .activity-item')?.parentElement;
        if (activityContainer && recent.length > 0) {
            activityContainer.innerHTML = recent.map(a => `
                <div class="activity-item">
                    <div class="activity-dot" style="background:${a.color}"></div>
                    <div class="activity-content">
                        <div class="activity-text">${escapeHtml(a.text)}</div>
                        <div class="activity-time">${formatTime(a.time)}</div>
                    </div>
                </div>
            `).join('');
        }
    } catch (e) {
        console.error('加载活动失败:', e);
        // 保持默认活动
    }
}

// 工具函数
function formatNumber(num) {
    if (num >= 1000) {
        return (num / 1000).toFixed(1) + 'k';
    }
    return num.toString();
}

function formatTime(dateStr) {
    if (!dateStr) return '';
    const date = new Date(dateStr);
    const now = new Date();
    const diff = Math.floor((now - date) / 1000);
    
    if (diff < 60) return '刚刚';
    if (diff < 3600) return Math.floor(diff / 60) + '分钟前';
    if (diff < 86400) return Math.floor(diff / 3600) + '小时前';
    if (diff < 604800) return Math.floor(diff / 86400) + '天前';
    return date.toLocaleDateString('zh-CN');
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text || '';
    return div.innerHTML;
}

function showToast(msg) {
    const toast = document.createElement('div');
    toast.style.cssText = `
        position: fixed; top: 80px; right: 32px;
        background: var(--main); color: white;
        padding: 12px 24px; border-radius: 10px;
        font-size: 0.9rem; z-index: 1000;
    `;
    toast.textContent = msg;
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 2000);
}

// 启动
init();
