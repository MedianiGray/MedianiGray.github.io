/* 由页内 inline 抽出，defer 执行：等 supabase UMD 就绪再建 client */
const SUPABASE_URL = "https://xyxrwstdhmauwrbrojnr.supabase.co";
        const SUPABASE_ANON_KEY = "sb_publishable_Vu7vCurGlKENUEo2i8cl9w_jHo36hjG";
        const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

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
