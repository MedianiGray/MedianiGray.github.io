/* cloudbase-config.js —— 全站唯一的云开发环境配置与初始化入口
 * 一个文件管三件事：envId 从哪来、SDK 怎么装、初始化失败怎么说话。
 * 换环境只改 CLOUD_ENV_ID；留空时所有依赖云的页面自动降级为「未配置」提示，不抛错。
 */
(function (w) {
  var CLOUD_ENV_ID = 'class-cloud-d0gpmd6vg58eab7aa';   // 腾讯云开发环境（上海，体验版）
  var SDK_PATH = '/libs/cloudbase/3.11.2/cloudbase.full.js';

  function envId() {
    // 优先级：URL ?env= → localStorage 覆盖 → 代码常量（方便调试，不用改文件）
    try {
      var q = new URLSearchParams(location.search).get('env');
      if (q) { localStorage.setItem('cb_env_id', q); return q; }
      var ls = localStorage.getItem('cb_env_id');
      if (ls) return ls;
    } catch (e) {}
    return CLOUD_ENV_ID;
  }

  function loadSDK() {
    if (w.cloudbase) return Promise.resolve(w.cloudbase);
    return new Promise(function (res, rej) {
      var s = document.createElement('script');
      s.src = SDK_PATH; s.async = true;
      s.onload = function () { w.cloudbase ? res(w.cloudbase) : rej(new Error('SDK 载入后仍无 cloudbase 全局')); };
      s.onerror = function () { rej(new Error('SDK 载入失败：' + SDK_PATH)); };
      document.head.appendChild(s);
    });
  }

  var _app = null;
  // getApp(): 拿到已初始化的 app 实例；没配环境或初始化失败时抛带人话的错误
  function getApp() {
    if (_app) return Promise.resolve(_app);
    var id = envId();
    if (!id) return Promise.reject(new Error('未配置云开发环境 ID（cloudbase-config.js 里的 CLOUD_ENV_ID，或网址加 ?env=xxx）'));
    return loadSDK().then(function (cb) {
      _app = cb.init({ env: id });
      return _app;
    });
  }

  w.CloudBase = { getApp: getApp, loadSDK: loadSDK, envId: envId, setEnv: function (v) { localStorage.setItem('cb_env_id', v); } };
})(window);
