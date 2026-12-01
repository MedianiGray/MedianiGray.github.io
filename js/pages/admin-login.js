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
            tip.innerHTML = '<b>🛠 登录服务维护中</b><br>后台走腾讯云开发，体验版不允许把本站域名加进安全域名白名单，登录与写入暂时不通。恢复后刷新本页即可继续。' +
                '<br><span style="display:inline-block;margin-top:8px">现在要改内容：' +
                '<a href="https://github.com/MedianiGray/MedianiGray.github.io/blob/main/content/posts.json" target="_blank" rel="noopener" style="color:#8a5a33;text-decoration:underline">改文章索引</a> · ' +
                '<a href="https://github.com/MedianiGray/MedianiGray.github.io/discussions" target="_blank" rel="noopener" style="color:#8a5a33;text-decoration:underline">管评论</a> · ' +
                '<a href="/home/" style="color:#8a5a33;text-decoration:underline">返回门廊</a></span>';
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
                alert('登录失败：' + loginErrorText(e));
            }
        }
        function loginErrorText(e) {
            var raw = (e && (e.message || e.code || e.error_description)) || String(e || '');
            var all = raw + ' ' + ((e && e.code) || '');
            if (/unreachable|SERVICE_ERROR|AuthError/i.test(all)) {
                return '云开发登录服务没通。控制台要先开「匿名登录」和「邮箱密码登录」，并把 medianigray.github.io 加进 WEB 安全域名。';
            }
            if (/credentials not found|unauthenticated/i.test(all)) {
                return '没有登录态，请重新登录。';
            }
            if (/邮箱或密码不对|invalid|401/i.test(all)) {
                return '邮箱或密码不对，或这个邮箱还没注册。';
            }
            return raw || '未知错误';
        }

        async function register() {
            const email = document.getElementById('reg-email').value;
            const username = document.getElementById('reg-username').value;
            const password = document.getElementById('reg-password').value;
            try {
                const { data: { user }, error } = await sb.auth.signUp({
                    email, password, options: { data: { username: username || email.split('@')[0] } }
                });
                if (error) throw error;

                // 真环境的 meta 不一定落库，这里兜底写一条 profiles（按 id 主键，不另起一行）
                await sb.from('profiles').upsert({
                    id: user.id,
                    username: username || email.split('@')[0],
                    role: 'user'
                });

                // 注册完直接登录，省掉「再填一遍账号密码」这一步
                const s = await sb.auth.signInWithPassword({ email, password });
                if (s.error) {
                    alert('注册成功，但自动登录没成，请手动登录一次。');
                    showLogin();
                    return;
                }
                window.location.href = '/profile/';
            } catch(e) {
                alert('注册失败: ' + e.message);
            }
        }

        function resetPassword() {
            alert('云开发不提供自助邮件重置密码。\n两条路：找管理员核对账号，或在云开发控制台 → 身份认证 → 用户管理里重置该用户密码。');
            showLogin();
        }
