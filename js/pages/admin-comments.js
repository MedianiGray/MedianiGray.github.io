/* 由页内 inline 抽出，defer 执行：等 supabase UMD 就绪再建 client */
const SUPABASE_URL = "https://xyxrwstdhmauwrbrojnr.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_Vu7vCurGlKENUEo2i8cl9w_jHo36hjG";
const sb = CloudSB.createClient();

let currentTab = 'pending';
let allComments = [];

window.addEventListener('DOMContentLoaded', async () => {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) {
        window.location.href = '/admin/login.html';
        return;
    }
    await loadCounts();
    await loadComments();
});

async function loadCounts() {
    try {
        const { count: pending } = await sb.from('comments').select('*', { count: 'exact', head: true }).eq('status', 'pending');
        const { count: approved } = await sb.from('comments').select('*', { count: 'exact', head: true }).eq('status', 'approved');
        document.getElementById('count-pending').textContent = pending || 0;
        document.getElementById('count-approved').textContent = approved || 0;
    } catch(e) {
        console.error('加载数量失败:', e);
    }
}

async function loadComments() {
    const list = document.getElementById('comments-list');
    list.innerHTML = '<div class="loading">加载中...</div>';
    
    try {
        // 云开发没有连表：先取评论，再按 post_id 补文章标题
        let query = sb.from('comments').select('*').order('created_at', { ascending: false });
        
        if (currentTab !== 'all') {
            query = query.eq('status', currentTab);
        }
        
        const { data, error } = await query;
        if (error) throw error;
        
        allComments = data || [];
        const ids = Array.from(new Set(allComments.map(c => c.post_id).filter(Boolean)));
        if (ids.length) {
          const { data: posts } = await sb.from('posts').select('id,title');
          const map = {};
          (posts || []).forEach(p => { map[p.id] = p.title; });
          allComments.forEach(c => { c._postTitle = map[c.post_id]; });
        }
        renderComments();
    } catch(e) {
        console.error('加载评论失败:', e);
        list.innerHTML = '<div class="empty-state"><div class="icon">⚠️</div><p>加载失败，请刷新重试</p></div>';
    }
}

function renderComments() {
    const list = document.getElementById('comments-list');
    
    if (allComments.length === 0) {
        list.innerHTML = '<div class="empty-state"><div class="icon">💬</div><p>暂无评论</p></div>';
        return;
    }
    
    list.innerHTML = allComments.map(comment => {
        const username = '匿名用户';
        const postTitle = comment._postTitle || comment.posts?.title || '未知文章';
        const avatarChar = username.charAt(0);
        const timeAgo = formatTime(comment.created_at);
        const statusText = { pending: '待审核', approved: '已通过', spam: '垃圾' }[comment.status] || comment.status;
        
        let actions = '';
        if (comment.status === 'pending') {
            actions = `
                <button class="action-btn" onclick="approveComment('${comment.id}')">通过</button>
                <button class="action-btn warning" onclick="markSpam('${comment.id}')">标记垃圾</button>
                <button class="action-btn danger" onclick="deleteComment('${comment.id}')">删除</button>
            `;
        } else if (comment.status === 'approved') {
            actions = `
                <button class="action-btn warning" onclick="markSpam('${comment.id}')">标记垃圾</button>
                <button class="action-btn danger" onclick="deleteComment('${comment.id}')">删除</button>
            `;
        } else {
            actions = `
                <button class="action-btn" onclick="approveComment('${comment.id}')">恢复</button>
                <button class="action-btn danger" onclick="deleteComment('${comment.id}')">删除</button>
            `;
        }
        
        return `
            <div class="comment-item">
                <div class="comment-header">
                    <div class="comment-avatar">${avatarChar}</div>
                    <div class="comment-user">
                        <div class="comment-name">${escapeHtml(username)}</div>
                        <div class="comment-time">${timeAgo}</div>
                    </div>
                    <span class="comment-post">${escapeHtml(postTitle)}</span>
                    <span class="status-badge status-${comment.status}">${statusText}</span>
                </div>
                <div class="comment-content">${escapeHtml(comment.content)}</div>
                <div class="comment-actions">${actions}</div>
            </div>
        `;
    }).join('');
}

function switchTab(el, tabName) {
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    el.classList.add('active');
    currentTab = tabName;
    loadComments();
}

async function approveComment(id) {
    try {
        const { error } = await sb.from('comments').update({ status: 'approved', updated_at: new Date().toISOString() }).eq('id', id);
        if (error) throw error;
        showToast('评论已通过');
        await loadCounts();
        await loadComments();
    } catch(e) {
        showToast('操作失败: ' + e.message);
    }
}

async function markSpam(id) {
    try {
        const { error } = await sb.from('comments').update({ status: 'spam', updated_at: new Date().toISOString() }).eq('id', id);
        if (error) throw error;
        showToast('已标记为垃圾');
        await loadCounts();
        await loadComments();
    } catch(e) {
        showToast('操作失败: ' + e.message);
    }
}

async function deleteComment(id) {
    if (!confirm('确定删除这条评论吗？此操作不可恢复。')) return;
    try {
        const { error } = await sb.from('comments').delete().eq('id', id);
        if (error) throw error;
        showToast('评论已删除');
        await loadCounts();
        await loadComments();
    } catch(e) {
        showToast('删除失败: ' + e.message);
    }
}

function formatTime(dateStr) {
    const date = new Date(dateStr);
    const now = new Date();
    const diff = Math.floor((now - date) / 1000);
    
    if (diff < 60) return '刚刚';
    if (diff < 3600) return Math.floor(diff / 60) + '分钟前';
    if (diff < 86400) return Math.floor(diff / 3600) + '小时前';
    if (diff < 2592000) return Math.floor(diff / 86400) + '天前';
    return date.toLocaleDateString('zh-CN');
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text || '';
    return div.innerHTML;
}

function showToast(msg) {
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = msg;
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 2500);
}
