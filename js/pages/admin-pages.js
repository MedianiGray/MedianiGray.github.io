/* 由页内 inline 抽出，defer 执行：等 supabase UMD 就绪再建 client */
const SUPABASE_URL = "https://xyxrwstdhmauwrbrojnr.supabase.co";
        const SUPABASE_ANON_KEY = "sb_publishable_Vu7vCurGlKENUEo2i8cl9w_jHo36hjG";
        const sb = CloudSB.createClient();

        sb.auth.getSession().then(async ({ data: { session } }) => {
            if (!session) { window.location.href = 'login.html'; return; }
            
            const { data: profile } = await sb.from('profiles')
                .select('role')
                .eq('id', session.user.id)
                .single();
            
            if (profile) {
                const role = profile.role;
                if (role !== 'admin' && role !== 'super_admin') {
                    alert('您没有权限访问管理后台');
                    window.location.href = '/profile/';
                    return;
                }
                if (role === 'super_admin') {
                    document.querySelectorAll('.super-only').forEach(el => el.style.display = 'flex');
                }
            }
        });

        async function logout() {
            await sb.auth.signOut();
            window.location.href = 'login.html';
        }


/* 页面与数据体检：逐页探活 + 集合计数 */
const HEALTH_PAGES = [
  { name: '博客首页', path: '/' },
  { name: '门廊', path: '/home/' },
  { name: '同频相聚（社区）', path: '/community/' },
  { name: '个人中心', path: '/profile/' },
  { name: '管理后台', path: '/admin/' },
  { name: '连通自检', path: '/cloud-check.html' },
  { name: '文章示例', path: '/posts/f921d911.html' }
];
const HEALTH_SETS = ['community_posts', 'community_replies', 'posts', 'comments', 'profiles', 'favorites', 'site_config'];

async function runHealthCheck() {
  const box = document.getElementById('health-pages');
  if (!box) return;
  const rows = [];
  for (const p of HEALTH_PAGES) {
    let code = 0;
    try {
      const r = await fetch(p.path + (p.path.includes('?') ? '&' : '?') + 'hc=' + Date.now(), { method: 'HEAD', cache: 'no-store' });
      code = r.status;
    } catch (e) { code = 0; }
    rows.push(`<div class="hc-row"><span class="hc-name">${p.name}</span><span class="hc-path">${p.path}</span><span class="hc-code ${code === 200 ? 'ok' : 'bad'}">${code === 200 ? '✅ 200' : (code ? '⚠️ ' + code : '✖ 不可达')}</span></div>`);
  }
  const setRows = [];
  for (const t of HEALTH_SETS) {
    let n = null;
    try {
      const { data, error } = await sb.from(t).select('*').limit(200);
      if (error) throw error;
      n = (data || []).length;
    } catch (e) { n = null; }
    setRows.push(`<div class="hc-row"><span class="hc-name">${t}</span><span class="hc-code ${n === null ? 'bad' : 'ok'}">${n === null ? '✖ 读取失败' : n + ' 条'}</span></div>`);
  }
  box.innerHTML = `
    <div class="hc-block">
      <div class="hc-title">页面探活</div>
      ${rows.join('')}
    </div>
    <div class="hc-block">
      <div class="hc-title">数据集合（最多读 200 条）</div>
      ${setRows.join('')}
    </div>`;
}

window.addEventListener('DOMContentLoaded', () => {
  setTimeout(runHealthCheck, 300);
});
