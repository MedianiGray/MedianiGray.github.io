/* 由页内 inline 抽出，defer 执行：等 supabase UMD 就绪再建 client */
const supabaseUrl = 'https://xyxrwstdhmauwrbrojnr.supabase.co';
const supabaseKey = 'sb_publishable_Vu7vCurGlKENUEo2i8cl9w_jHo36hjG';
const sb = supabase.createClient(supabaseUrl, supabaseKey);

let currentUser = null;
let allPosts = [];

window.addEventListener('DOMContentLoaded', init);

async function init() {
    const { data: { user } } = await sb.auth.getUser();
    if (!user) {
        showToast('请先登录');
        setTimeout(() => window.location.href = '/admin/login.html', 1500);
        return;
    }
    currentUser = user;
    await loadPosts();
}

async function loadPosts() {
    const list = document.getElementById('postsList');
    list.innerHTML = '<div class="loading">加载中...</div>';
    try {
        const { data, error } = await sb
            .from('posts')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(50);
        if (error) throw error;
        allPosts = data || [];
        renderPosts(allPosts);
    } catch (e) {
        console.error('加载文章失败:', e);
        list.innerHTML = '<div class="empty-state"><div class="icon">⚠️</div><p>加载失败：' + escapeHtml(e.message) + '</p></div>';
    }
}

function searchPosts(keyword) {
    if (!keyword.trim()) { renderPosts(allPosts); return; }
    const lower = keyword.toLowerCase();
    const filtered = allPosts.filter(p => 
        (p.title && p.title.toLowerCase().includes(lower)) ||
        (p.category && p.category.toLowerCase().includes(lower))
    );
    renderPosts(filtered);
}

function renderPosts(posts) {
    const list = document.getElementById('postsList');
    if (posts.length === 0) {
        list.innerHTML = '<div class="empty-state"><div class="icon">📝</div><p>暂无文章，点击右上角写新文章</p></div>';
        return;
    }
    list.innerHTML = posts.map(post => {
        const title = post.title || '无标题';
        const status = post.status || 'published';
        const statusText = status === 'published' ? '已发布' : '草稿';
        const statusClass = status === 'published' ? 'status-published' : 'status-draft';
        const category = post.category || '未分类';
        const views = post.views || 0;
        const likes = post.likes_count || 0;
        const date = formatDate(post.created_at);
        const publishBtn = status === 'draft' 
            ? '<button class="action-btn" onclick="publishPost(\'' + post.id + '\')">发布</button>' : '';
        return `
        <div class="post-item">
            <div class="post-info">
                <div class="post-title">${escapeHtml(title)}</div>
                <div class="post-meta">
                    <span>📅 ${date}</span>
                    <span>🏷️ ${escapeHtml(category)}</span>
                    <span>👁️ 浏览 ${views}</span>
                    <span>❤️ 点赞 ${likes}</span>
                </div>
            </div>
            <span class="status-badge ${statusClass}">${statusText}</span>
            <div class="post-actions">
                <button class="action-btn" onclick="editPost('${post.id}')">编辑</button>
                ${publishBtn}
                <button class="action-btn danger" onclick="deletePost('${post.id}')">删除</button>
            </div>
        </div>`;
    }).join('');
}

function newPost() {
    showPostEditor(null);
}

function editPost(postId) {
    const post = allPosts.find(p => p.id === postId);
    if (!post) return;
    showPostEditor(post);
}

function showPostEditor(post) {
    const isEdit = !!post;
    const title = post?.title || '';
    const category = post?.category || '';
    const content = post?.content || '';
    const excerpt = post?.excerpt || '';
    const status = post?.status || 'draft';
    
    showModal(`
        <h3>${isEdit ? '编辑文章' : '写新文章'}</h3>
        <div class="modal-field">
            <label>标题</label>
            <input type="text" id="postTitle" value="${escapeHtml(title)}" placeholder="输入文章标题">
        </div>
        <div class="modal-field">
            <label>分类</label>
            <input type="text" id="postCategory" value="${escapeHtml(category)}" placeholder="如：观照、衡">
        </div>
        <div class="modal-field">
            <label>摘要</label>
            <input type="text" id="postExcerpt" value="${escapeHtml(excerpt)}" placeholder="一句话摘要">
        </div>
        <div class="modal-field">
            <label>内容（支持Markdown）</label>
            <textarea id="postContent" placeholder="在这里写文章内容...">${escapeHtml(content)}</textarea>
        </div>
        <div class="modal-field">
            <label>状态</label>
            <select id="postStatus">
                <option value="draft" ${status === 'draft' ? 'selected' : ''}>草稿</option>
                <option value="published" ${status === 'published' ? 'selected' : ''}>已发布</option>
            </select>
        </div>
        <div class="modal-actions">
            <button class="btn" onclick="closeModal()">取消</button>
            <button class="btn btn-primary" onclick="savePost('${post?.id || ''}')">保存</button>
        </div>
    `);
}

async function savePost(postId) {
    const title = document.getElementById('postTitle').value.trim();
    const category = document.getElementById('postCategory').value.trim();
    const excerpt = document.getElementById('postExcerpt').value.trim();
    const content = document.getElementById('postContent').value;
    const status = document.getElementById('postStatus').value;
    
    if (!title) { showToast('请输入标题'); return; }
    
    const slug = title.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '-').replace(/^-|-$/g, '');
    const now = new Date().toISOString();
    
    try {
        if (postId) {
            const { error } = await sb.from('posts').update({
                title, slug, category, excerpt, content, status, updated_at: now
            }).eq('id', postId);
            if (error) throw error;
            showToast('文章已更新');
        } else {
            const { error } = await sb.from('posts').insert({
                title, slug, category, excerpt, content, status,
                author_id: currentUser.id,
                views: 0, likes_count: 0, comments_count: 0,
                created_at: now, updated_at: now
            });
            if (error) throw error;
            showToast('文章已创建');
        }
        closeModal();
        await loadPosts();
    } catch(e) {
        showToast('保存失败: ' + e.message);
    }
}

async function publishPost(id) {
    try {
        await sb.from('posts').update({ status: 'published', updated_at: new Date().toISOString() }).eq('id', id);
        showToast('发布成功！');
        await loadPosts();
    } catch (e) {
        showToast('发布失败: ' + e.message);
    }
}

async function deletePost(id) {
    if (!confirm('确认删除这篇文章？此操作不可恢复。')) return;
    try {
        await sb.from('posts').delete().eq('id', id);
        showToast('删除成功！');
        await loadPosts();
    } catch (e) {
        showToast('删除失败: ' + e.message);
    }
}

function showModal(html) {
    const container = document.getElementById('modalContainer');
    container.innerHTML = `<div class="modal-overlay" onclick="if(event.target===this)closeModal()"><div class="modal">${html}</div></div>`;
}

function closeModal() {
    document.getElementById('modalContainer').innerHTML = '';
}

function formatDate(dateStr) {
    if (!dateStr) return '';
    return new Date(dateStr).toLocaleDateString('zh-CN');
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
