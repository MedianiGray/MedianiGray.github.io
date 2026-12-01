/* 由页内 inline 抽出，defer 执行：等 supabase UMD 就绪再建 client */
const supabaseUrl = 'https://xyxrwstdhmauwrbrojnr.supabase.co';
const supabaseKey = 'sb_publishable_Vu7vCurGlKENUEo2i8cl9w_jHo36hjG';
const sb = CloudSB.createClient();

let currentUser = null;
let allUsers = [];

window.addEventListener('DOMContentLoaded', init);

async function init() {
    const { data: { user } } = await sb.auth.getUser();
    if (!user) {
        showToast('请先登录');
        setTimeout(() => window.location.href = '/admin/login.html', 1500);
        return;
    }
    currentUser = user;
    await loadUsers();
}

async function loadUsers() {
    const grid = document.getElementById('usersGrid');
    grid.innerHTML = '<div class="loading">加载中...</div>';
    
    try {
        const { data, error } = await sb
            .from('profiles')
            .select('*')
            .order('created_at', { ascending: false });
        
        if (error) throw error;
        allUsers = data || [];
        renderUsers(allUsers);
    } catch (e) {
        console.error('加载用户失败:', e);
        grid.innerHTML = '<div class="empty-state"><div class="icon">⚠️</div><p>加载失败：' + escapeHtml(e.message) + '</p></div>';
    }
}

function searchUsers(keyword) {
    if (!keyword.trim()) {
        renderUsers(allUsers);
        return;
    }
    const lower = keyword.toLowerCase();
    const filtered = allUsers.filter(u => 
        (u.username && u.username.toLowerCase().includes(lower)) ||
        (u.email && u.email.toLowerCase().includes(lower))
    );
    renderUsers(filtered);
}

function renderUsers(users) {
    const grid = document.getElementById('usersGrid');
    if (users.length === 0) {
        grid.innerHTML = '<div class="empty-state"><div class="icon">👥</div><p>暂无用户</p></div>';
        return;
    }
    
    const roleColors = {
        'super_admin': 'linear-gradient(135deg, #9a689f, #7a487f)',
        'admin': 'linear-gradient(135deg, #6496c8, #4476a8)',
        'user': 'linear-gradient(135deg, #689F89, #487f69)',
        'banned': 'linear-gradient(135deg, #e06c6c, #c04c4c)'
    };
    const roleTexts = {
        'super_admin': '超级管理员',
        'admin': '管理员',
        'user': '普通用户',
        'banned': '已封禁'
    };
    const roleClasses = {
        'super_admin': 'role-super',
        'admin': 'role-admin',
        'user': 'role-user',
        'banned': 'role-banned'
    };
    
    grid.innerHTML = users.map(user => {
        const username = user.username || '匿名用户';
        const role = user.role || 'user';
        const avatarChar = username.charAt(0).toUpperCase();
        const email = user.email || '';
        // 封禁走 status 字段，不动 role；老数据里 role='banned' 仍按封禁显示
        const isBanned = (user.status || '') === 'banned' || role === 'banned';
        const shownRole = isBanned ? 'banned' : role;
        
        return `
        <div class="user-card">
            <div class="user-header">
                <div class="user-avatar" style="background: ${roleColors[shownRole] || roleColors['user']};">${avatarChar}</div>
                <div class="user-info">
                    <div class="user-name">${escapeHtml(username)}</div>
                    <div class="user-email">${escapeHtml(email)}</div>
                </div>
                <span class="role-badge ${roleClasses[shownRole] || 'role-user'}">${roleTexts[shownRole] || '普通用户'}</span>
            </div>
            <div class="user-stats">
                <div class="user-stat">
                    <div class="user-stat-num">${user.points || 0}</div>
                    <div class="user-stat-label">积分</div>
                </div>
                <div class="user-stat">
                    <div class="user-stat-num">${user.level || 1}</div>
                    <div class="user-stat-label">等级</div>
                </div>
                <div class="user-stat">
                    <div class="user-stat-num">${formatDate(user.created_at)}</div>
                    <div class="user-stat-label">注册</div>
                </div>
            </div>
            <div class="user-actions">
                <button class="action-btn" onclick="viewUser('${user.id}')">详情</button>
                <button class="action-btn" onclick="editUserRole('${user.id}', '${role}')">编辑</button>
                ${isBanned 
                    ? `<button class="action-btn" onclick="unbanUser('${user.id}')">解封</button>`
                    : `<button class="action-btn danger" onclick="banUser('${user.id}', '${role}')">封禁</button>`
                }
            </div>
        </div>
        `;
    }).join('');
}

function viewUser(userId) {
    const user = allUsers.find(u => u.id === userId);
    if (!user) return;
    
    const roleTexts = {
        'super_admin': '超级管理员',
        'admin': '管理员',
        'user': '普通用户',
        'banned': '已封禁'
    };
    
    showModal(`
        <h3>用户详情</h3>
        <div class="modal-field">
            <label>用户名</label>
            <input type="text" value="${escapeHtml(user.username || '')}" readonly>
        </div>
        <div class="modal-field">
            <label>邮箱</label>
            <input type="text" value="${escapeHtml(user.email || '')}" readonly>
        </div>
        <div class="modal-field">
            <label>角色</label>
            <input type="text" value="${roleTexts[user.role] || user.role}" readonly>
        </div>
        <div class="modal-field">
            <label>积分</label>
            <input type="text" value="${user.points || 0}" readonly>
        </div>
        <div class="modal-field">
            <label>等级</label>
            <input type="text" value="${user.level || 1}" readonly>
        </div>
        <div class="modal-field">
            <label>注册时间</label>
            <input type="text" value="${formatDate(user.created_at)}" readonly>
        </div>
        <div class="modal-actions">
            <button class="btn" onclick="closeModal()">关闭</button>
        </div>
    `);
}

function editUserRole(userId, currentRole) {
    showModal(`
        <h3>编辑用户角色</h3>
        <div class="modal-field">
            <label>选择角色</label>
            <select id="newRole">
                <option value="user" ${currentRole === 'user' ? 'selected' : ''}>普通用户</option>
                <option value="admin" ${currentRole === 'admin' ? 'selected' : ''}>管理员</option>
                <option value="super_admin" ${currentRole === 'super_admin' ? 'selected' : ''}>超级管理员</option>
            </select>
        </div>
        <div class="modal-actions">
            <button class="btn" onclick="closeModal()">取消</button>
            <button class="btn btn-primary" onclick="saveUserRole('${userId}')">保存</button>
        </div>
    `);
}

async function saveUserRole(userId) {
    const newRole = document.getElementById('newRole').value;
    try {
        const { error } = await sb.from('profiles').update({ role: newRole, updated_at: new Date().toISOString() }).eq('id', userId);
        if (error) throw error;
        showToast('角色已更新');
        closeModal();
        await loadUsers();
    } catch(e) {
        showToast('更新失败: ' + e.message);
    }
}

async function banUser(userId, role) {
    // 封掉管理员会把自己锁在后台外面，直接拦住
    if (role === 'super_admin') { showToast('超级管理员不能封禁'); return; }
    if (role === 'admin' && !confirm('这是管理员账号，封禁后 TA 将无法进入后台，确定继续？')) return;
    if (!confirm('确定封禁该用户吗？封禁后用户将无法登录。')) return;
    try {
        const { error } = await sb.from('profiles').update({ status: 'banned', updated_at: new Date().toISOString() }).eq('id', userId);
        if (error) throw error;
        showToast('用户已封禁');
        await loadUsers();
    } catch(e) {
        showToast('封禁失败: ' + e.message);
    }
}

async function unbanUser(userId) {
    try {
        // 老数据把封禁塞进了 role，解封时顺手归位成普通用户
        const { data: prof } = await sb.from('profiles').select('role').eq('id', userId).single();
        const patch = { status: 'active', updated_at: new Date().toISOString() };
        if (!prof || prof.role === 'banned') patch.role = 'user';
        const { error } = await sb.from('profiles').update(patch).eq('id', userId);
        if (error) throw error;
        showToast('用户已解封');
        await loadUsers();
    } catch(e) {
        showToast('解封失败: ' + e.message);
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
    if (!dateStr) return '-';
    const date = new Date(dateStr);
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
