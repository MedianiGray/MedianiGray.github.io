/* 由页内 inline 抽出，defer 执行：等 supabase UMD 就绪再建 client */
const SUPABASE_URL = "https://xyxrwstdhmauwrbrojnr.supabase.co";
        const SUPABASE_ANON_KEY = "sb_publishable_Vu7vCurGlKENUEo2i8cl9w_jHo36hjG";
        const sb = CloudSB.createClient();

        // 先探测后端是否可达；不可达时直接进入维护提示，避免按钮点了只报网络错误
        function markServiceDown() {
            var card = document.querySelector('.login-card');
            if (!card || document.getElementById('svc-down-tip')) return;
            var tip = document.createElement('div');
            tip.id = 'svc-down-tip';
            tip.setAttribute('style', 'margin:0 0 18px;padding:12px 14px;border-radius:12px;background:#fff7ed;border:1px solid #f2dcc4;color:#8a5a33;font-size:.85rem;line-height:1.7;');
            tip.innerHTML = '<b>🛠 登录服务维护中</b><br>后端暂时不可用，登录与注册已暂停。恢复后刷新本页即可继续。';
            card.insertBefore(tip, card.firstChild);
            Array.prototype.forEach.call(card.querySelectorAll('button.btn'), function (b) {
                b.disabled = true;
                b.style.opacity = '.55';
                b.style.cursor = 'not-allowed';
            });
        }
        Promise.resolve(CloudSB.health())
            .then(function (ok) {
                if (!ok) { markServiceDown(); return; }
                return sb.auth.getSession().then(function (res) {
                    if (res && res.data && res.data.session) window.location.href = 'index.html';
                }).catch(function () { markServiceDown(); });
            })
            .catch(function () { markServiceDown(); });

        function showRegister() {
            document.getElementById('login-form').style.display = 'none';
            document.getElementById('register-form').style.display = 'block';
            document.getElementById('reset-form').style.display = 'none';
        }
        function showLogin() {
            document.getElementById('register-form').style.display = 'none';
            document.getElementById('login-form').style.display = 'block';
            document.getElementById('reset-form').style.display = 'none';
        }
        function showResetPassword() {
            document.getElementById('register-form').style.display = 'none';
            document.getElementById('login-form').style.display = 'none';
            document.getElementById('reset-form').style.display = 'block';
        }

        async function login() {
            const email = document.getElementById('login-email').value;
            const password = document.getElementById('login-password').value;
            try {
                const { data: { user }, error } = await sb.auth.signInWithPassword({ email, password });
                if (error) throw error;
                
                // 检查用户角色
                const { data: profile } = await sb.from('profiles').select('role,status').eq('id', user.id).single();
                const role = profile?.role || 'user';
                if (profile && profile.status === 'banned') {
                    await sb.auth.signOut();
                    alert('该账号已被封禁，请联系管理员。');
                    return;
                }
                
                if (role === 'user') {
                    // 普通用户跳转到用户中心
                    window.location.href = '/profile/';
                } else {
                    // 管理员跳转到管理后台
                    window.location.href = 'index.html';
                }
            } catch(e) {
                alert('登录失败: ' + e.message);
            }
        }

        async function register() {
            const email = document.getElementById('reg-email').value;
            const username = document.getElementById('reg-username').value;
            const password = document.getElementById('reg-password').value;
            try {
                const { data: { user }, error } = await sb.auth.signUp({ email, password });
                if (error) throw error;
                
                // 自动创建profiles记录
                await sb.from('profiles').upsert({
                    id: user.id,
                    username: username || email.split('@')[0],
                    role: 'user'
                });
                
                alert('注册成功！请用刚才的账号登录。');
                showLogin();
            } catch(e) {
                alert('注册失败: ' + e.message);
            }
        }

        async function resetPassword() {
            const email = document.getElementById('reset-email').value;
            try {
                const { error } = await sb.auth.resetPasswordForEmail(email, {
                    redirectTo: window.location.origin + '/profile/'
                });
                if (error) throw error;
                alert('重置邮件已发送！请检查你的邮箱。');
                showLogin();
            } catch(e) {
                alert('发送失败: ' + e.message);
            }
        }
