/* 由页内 inline 抽出，defer 执行：等 supabase UMD 就绪再建 client */
const supabaseUrl = 'https://xyxrwstdhmauwrbrojnr.supabase.co';
const supabaseKey = 'sb_publishable_Vu7vCurGlKENUEo2i8cl9w_jHo36hjG';
const sb = CloudSB.createClient();

let currentConfig = null;
let configId = null;

const defaults = {
    basic: { site_name: '观照之境', site_description: '在思考中看见思考本身', site_logo: '', site_favicon: '/img/favicon.png' },
    theme: { primary: '#689F89', bg: '#0a0f0e', text: '#e8edf2', text_dim: '#7a8595', border: 'rgba(255,255,255,0.08)', font: '-apple-system, BlinkMacSystemFont, PingFang SC, sans-serif', radius: '12px' },
    home: { title: '观照之境', subtitle: '在思考中看见思考本身', cta_text: '进入门廊', cta_link: '/home/', bg_image: '' },
    features: { comments: true, search: true, register: true, community: true, tools: true, knowledge: true, space: true },
    social: { github: '', twitter: '', email: '', weibo: '' },
    seo: { title: '观照之境 - 在思考中看见思考本身', description: '一个关于思考、哲学与自我觉察的数字空间', keywords: '哲学,思考,自我觉察,观照' },
    advanced: { custom_css: '', custom_js: '', analytics_code: '' }
};

window.addEventListener('DOMContentLoaded', init);

async function init() {
    const { data: { user } } = await sb.auth.getUser();
    if (!user) {
        showToast('请先登录');
        setTimeout(() => window.location.href = '/admin/login.html', 1500);
        return;
    }
    await loadSettings();
}

async function loadSettings() {
    try {
        const { data, error } = await sb.from('site_config').select('*').limit(1).single();
        if (error) throw error;
        if (data) {
            configId = data.id;
            currentConfig = data.config_json || JSON.parse(JSON.stringify(defaults));
            // 确保所有分组都存在
            for (const group in defaults) {
                if (!currentConfig[group]) currentConfig[group] = {};
                for (const key in defaults[group]) {
                    if (currentConfig[group][key] === undefined) currentConfig[group][key] = defaults[group][key];
                }
            }
            fillForm();
        } else {
            // 库里还没有配置时，表单要填默认值；否则一保存就把主题色写成 #000000
            currentConfig = JSON.parse(JSON.stringify(defaults));
            fillForm();
        }
    } catch (e) {
        console.log('使用默认设置:', e.message);
        currentConfig = JSON.parse(JSON.stringify(defaults));
        fillForm();
    }
}

function fillForm() {
    // 基础设置
    document.getElementById('cfg_site_name').value = currentConfig.basic.site_name || '';
    document.getElementById('cfg_site_description').value = currentConfig.basic.site_description || '';
    document.getElementById('cfg_site_logo').value = currentConfig.basic.site_logo || '';
    document.getElementById('cfg_site_favicon').value = currentConfig.basic.site_favicon || '';
    // 外观主题
    document.getElementById('cfg_theme_primary').value = currentConfig.theme.primary || '#689F89';
    document.getElementById('cfg_theme_bg').value = currentConfig.theme.bg || '#0a0f0e';
    document.getElementById('cfg_theme_text').value = currentConfig.theme.text || '#e8edf2';
    document.getElementById('cfg_theme_text_dim').value = currentConfig.theme.text_dim || '#7a8595';
    document.getElementById('cfg_theme_radius').value = currentConfig.theme.radius || '12px';
    document.getElementById('cfg_theme_font').value = currentConfig.theme.font || '';
    // 首页配置
    document.getElementById('cfg_home_title').value = currentConfig.home.title || '';
    document.getElementById('cfg_home_subtitle').value = currentConfig.home.subtitle || '';
    document.getElementById('cfg_home_cta_text').value = currentConfig.home.cta_text || '';
    document.getElementById('cfg_home_cta_link').value = currentConfig.home.cta_link || '';
    document.getElementById('cfg_home_bg_image').value = currentConfig.home.bg_image || '';
    // 功能开关
    for (const key in currentConfig.features) {
        const el = document.getElementById('cfg_feature_' + key);
        if (el) el.classList.toggle('on', !!currentConfig.features[key]);
    }
    // 社交链接
    document.getElementById('cfg_social_github').value = currentConfig.social.github || '';
    document.getElementById('cfg_social_twitter').value = currentConfig.social.twitter || '';
    document.getElementById('cfg_social_email').value = currentConfig.social.email || '';
    document.getElementById('cfg_social_weibo').value = currentConfig.social.weibo || '';
    // SEO设置
    document.getElementById('cfg_seo_title').value = currentConfig.seo.title || '';
    document.getElementById('cfg_seo_description').value = currentConfig.seo.description || '';
    document.getElementById('cfg_seo_keywords').value = currentConfig.seo.keywords || '';
    // 高级设置
    document.getElementById('cfg_advanced_custom_css').value = currentConfig.advanced.custom_css || '';
    document.getElementById('cfg_advanced_custom_js').value = currentConfig.advanced.custom_js || '';
    document.getElementById('cfg_advanced_analytics_code').value = currentConfig.advanced.analytics_code || '';
}

function collectForm() {
    const config = JSON.parse(JSON.stringify(defaults));
    // 基础设置
    config.basic.site_name = document.getElementById('cfg_site_name').value;
    config.basic.site_description = document.getElementById('cfg_site_description').value;
    config.basic.site_logo = document.getElementById('cfg_site_logo').value;
    config.basic.site_favicon = document.getElementById('cfg_site_favicon').value;
    // 外观主题
    config.theme.primary = document.getElementById('cfg_theme_primary').value;
    config.theme.bg = document.getElementById('cfg_theme_bg').value;
    config.theme.text = document.getElementById('cfg_theme_text').value;
    config.theme.text_dim = document.getElementById('cfg_theme_text_dim').value;
    config.theme.radius = document.getElementById('cfg_theme_radius').value;
    config.theme.font = document.getElementById('cfg_theme_font').value;
    // 首页配置
    config.home.title = document.getElementById('cfg_home_title').value;
    config.home.subtitle = document.getElementById('cfg_home_subtitle').value;
    config.home.cta_text = document.getElementById('cfg_home_cta_text').value;
    config.home.cta_link = document.getElementById('cfg_home_cta_link').value;
    config.home.bg_image = document.getElementById('cfg_home_bg_image').value;
    // 功能开关
    for (const key in config.features) {
        const el = document.getElementById('cfg_feature_' + key);
        if (el) config.features[key] = el.classList.contains('on');
    }
    // 社交链接
    config.social.github = document.getElementById('cfg_social_github').value;
    config.social.twitter = document.getElementById('cfg_social_twitter').value;
    config.social.email = document.getElementById('cfg_social_email').value;
    config.social.weibo = document.getElementById('cfg_social_weibo').value;
    // SEO设置
    config.seo.title = document.getElementById('cfg_seo_title').value;
    config.seo.description = document.getElementById('cfg_seo_description').value;
    config.seo.keywords = document.getElementById('cfg_seo_keywords').value;
    // 高级设置
    config.advanced.custom_css = document.getElementById('cfg_advanced_custom_css').value;
    config.advanced.custom_js = document.getElementById('cfg_advanced_custom_js').value;
    config.advanced.analytics_code = document.getElementById('cfg_advanced_analytics_code').value;
    return config;
}

async function saveSettings() {
    const config = collectForm();
    try {
        if (configId) {
            const { error } = await sb.from('site_config').update({
                config_json: config,
                site_name: config.basic.site_name,
                site_description: config.basic.site_description,
                theme_color: config.theme.primary,
                updated_at: new Date().toISOString()
            }).eq('id', configId);
            if (error) throw error;
        } else {
            const { error } = await sb.from('site_config').insert({
                config_json: config,
                site_name: config.basic.site_name,
                site_description: config.basic.site_description,
                site_url: 'https://medianigray.github.io',
                theme_color: config.theme.primary,
                particle_enabled: true,
                auto_rotate: true,
                sound_enabled: false
            });
            if (error) throw error;
        }
        currentConfig = config;
        showToast('✅ 设置已保存，刷新前台即可生效');
    } catch (e) {
        showToast('⚠️ 保存失败: ' + e.message);
    }
}

function resetDefaults() {
    if (!confirm('确认恢复所有默认设置？此操作不可撤销。')) return;
    currentConfig = JSON.parse(JSON.stringify(defaults));
    fillForm();
    showToast('已恢复默认设置，点击保存生效');
}

function toggleSwitch(el) {
    el.classList.toggle('on');
}

function showToast(msg) {
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = msg;
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 2500);
}
