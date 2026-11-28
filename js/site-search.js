/* site-search.js — 把导航里那个从没接线的放大镜接到 /search/
   主题模板只在导航里画了一个 <span class="social-icon search">，没有任何脚本绑它，
   点上去什么都不会发生。这里用文档级委托，pjax 换页后依然有效。 */
(function () {
  function go() { window.location.href = '/search/'; }

  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) { return; }
    var hit = t.closest('#search-button') || t.closest('.social-icon.search');
    if (hit) { e.preventDefault(); e.stopPropagation(); go(); }
  }, true);

  document.addEventListener('keydown', function (e) {
    var tag = (document.activeElement && document.activeElement.tagName) || '';
    if (/INPUT|TEXTAREA|SELECT/.test(tag)) { return; }
    if (e.key === '/' || ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K'))) {
      e.preventDefault();
      go();
    }
  });
})();
