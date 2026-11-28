/* P9 阅读层：进度条 / 目录 / 章节高亮 / 回顶。只跑在文章页，找不到正文容器就什么都不做。 */
(function () {
  'use strict';
  var art = document.getElementById('article-container');
  if (!art) return;

  var hud = document.querySelector('.post-meta-date-created');
  var isPost = !!hud || /^\/posts\//.test(location.pathname);
  if (!isPost) return;

  document.body.classList.add('mz-read');

  /* ---------- 1. 顶部进度条 ---------- */
  var wrap = document.createElement('div');
  wrap.id = 'mz-progress';
  var bar = document.createElement('div');
  bar.id = 'mz-progress-bar';
  wrap.appendChild(bar);
  document.body.appendChild(wrap);

  /* ---------- 2. 目录：从正文 h2 现抽 ---------- */
  var hs = art.querySelectorAll('h2');
  var items = [];
  Array.prototype.forEach.call(hs, function (h, i) {
    var txt = (h.textContent || '').replace(/\s+/g, ' ').trim();
    if (!txt || /^目录$/.test(txt)) return;
    if (!h.id) h.id = 'mz-h-' + (i + 1);
    items.push({ id: h.id, text: txt, el: h });
  });

  if (items.length >= 2) {
    /* 主题自带目录卡（Bespoke/Butterfly 的 #toc）能看见，就别再做一个重复的 */
    var themeToc = document.querySelector('#toc, .toc');
    var hasThemeToc = !!(themeToc && themeToc.offsetParent !== null &&
      themeToc.querySelectorAll('.toc-link').length);

    var nav = '<ol>' + items.map(function (it) {
      return '<li><a href="#' + it.id + '">' + it.text.replace(/</g, '&lt;') + '</a></li>';
    }).join('') + '</ol>';

    // 窄屏：正文开头一张折叠卡（无论有没有主题目录都给，因为窄屏主题目录通常被收起）
    var inline = document.createElement('details');
    inline.className = 'mz-toc mz-toc-inline';
    inline.open = false;
    inline.innerHTML = '<summary>本文目录 · ' + items.length + ' 节</summary>' + nav;
    art.parentNode.insertBefore(inline, art);

    // 宽屏只在主题没给目录时才自建右侧固定栏
    if (!hasThemeToc) {
      var sideBox = document.createElement('div');
      sideBox.className = 'mz-toc-side';
      var side = document.createElement('div');
      side.className = 'mz-toc';
      side.innerHTML = '<summary>目录</summary>' + nav;
      sideBox.appendChild(side);
      document.body.appendChild(sideBox);
    }

    /* 章节高亮：优先点亮主题目录的链接，没有就点亮自己那份 */
    var mine = Array.prototype.slice.call(document.querySelectorAll('.mz-toc ol li a'));
    var theirs = Array.prototype.slice.call(
      document.querySelectorAll('#toc .toc-link, .toc .toc-link'));
    function norm(h) {
      if (!h) return '';
      try { return '#' + decodeURIComponent(h.split('#').pop()); } catch (e) { return ''; }
    }
    var linkFor = {};
    mine.forEach(function (a) { linkFor[norm(a.getAttribute('href'))] = a; });
    theirs.forEach(function (a) {
      var k = norm(a.getAttribute('href'));
      if (linkFor[k]) { linkFor[k].mz2 = a; }
    });
    var current = -1;
    function syncToc() {
      var yTop = (window.pageYOffset || document.documentElement.scrollTop) + 140;
      var idx = 0;
      for (var i = 0; i < items.length; i++) {
        var top = items[i].el.getBoundingClientRect().top + (window.pageYOffset || document.documentElement.scrollTop);
        if (top <= yTop) idx = i;
      }
      /* 读到底：强制点亮最后一节，免得最后一段永远不亮 */
      var doc = document.documentElement;
      if ((window.pageYOffset || doc.scrollTop) + window.innerHeight >= doc.scrollHeight - 24) {
        idx = items.length - 1;
      }
      if (idx !== current) {
        current = idx;
        mine.forEach(function (a, k) {
          a.classList.toggle('on', k === idx);
          if (a.mz2) a.mz2.classList.toggle('mz-on', k === idx);
        });
      }
    }
    syncToc();
    window.addEventListener('scroll', syncToc, { passive: true });
    window.addEventListener('load', syncToc);
    window.mzSyncToc = syncToc;
  }

  /* ---------- 3. 回顶 ---------- */
  var top = document.createElement('a');
  top.className = 'mz-top';
  top.href = '#';
  top.title = '回到顶部';
  top.setAttribute('aria-label', '回到顶部');
  top.innerHTML = '↑';
  top.addEventListener('click', function (e) {
    e.preventDefault();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
  document.body.appendChild(top);

  /* ---------- 4. 进度与回顶一起更新 ---------- */
  var ticking = false;
  function paint() {
    ticking = false;
    var doc = document.documentElement;
    var total = (doc.scrollHeight - window.innerHeight) || 1;
    var y = window.pageYOffset || doc.scrollTop;
    var p = Math.max(0, Math.min(1, y / total));
    bar.style.transform = 'scaleX(' + p + ')';
    top.classList.toggle('show', y > 600);
  }
  window.addEventListener('scroll', function () {
    if (!ticking) { ticking = true; window.requestAnimationFrame(paint); }
  }, { passive: true });
  window.addEventListener('resize', paint);
  paint();

  /* ---------- 5. 锚点跳转后补一次位置（固定栏会把 h2 挡住），同时补一次高亮 ---------- */
  if (location.hash) {
    var t = document.getElementById(decodeURIComponent(location.hash.slice(1)));
    if (t) setTimeout(function () {
      t.scrollIntoView();
      if (window.mzSyncToc) window.mzSyncToc();
    }, 60);
  }

  /* ---------- 6. 时序上一篇 / 下一篇 + 7. 本线定位（共用一次 posts.json 请求） ---------- */
  var here = location.pathname.replace(/\/index\.html$/, '').replace(/\.html$/, '').replace(/\/$/, '');

  /* 三脉的归属规则与 /map/ 保持同一套：先看分类，再退回标签 */
  var LINES = [
    { key: '衡', cat: '哲学随笔', tags: ['衡', '平衡', '中道'] },
    { key: '观照', cat: '思想文章', tags: ['观照', '自反', '超越'] },
    { key: '宇宙观想', cat: '宇宙观想', tags: ['宇宙', '合一', '观照'] }
  ];
  function lineOf(p) {
    for (var i = 0; i < LINES.length; i++) {
      if (p.category === LINES[i].cat) return LINES[i].key;
    }
    var tags = p.tags || [];
    for (var j = 0; j < LINES.length; j++) {
      for (var k = 0; k < tags.length; k++) {
        if (LINES[j].tags.indexOf(tags[k]) >= 0) return LINES[j].key;
      }
    }
    return '';
  }

  fetch('/content/posts.json', { cache: 'no-store' })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (d) {
      var all = ((d && d.posts) || []).filter(function (p) { return p.listed !== false; });
      all.sort(function (a, b) { return String(a.pub || a.date).localeCompare(String(b.pub || b.date)); });

      var i = -1;
      for (var n = 0; n < all.length; n++) { if (all[n].path === here) { i = n; break; } }
      if (i < 0) return;

      /* 6. 上一篇 / 下一篇（全站时序） */
      var prev = all[i - 1], next = all[i + 1];
      if (prev || next) {
        function cell(p, dir) {
          if (!p) return '<span class="mz-pn-item is-empty"></span>';
          return '<a class="mz-pn-item ' + dir + '" href="' + p.path + '.html">' +
            '<span class="mz-pn-dir">' + (dir === 'prev' ? '← 上一篇' : '下一篇 →') + '</span>' +
            '<span class="mz-pn-title">' + p.title + '</span>' +
            '<span class="mz-pn-date">' + (p.date || '') + '</span></a>';
        }
        var pn = document.createElement('div');
        pn.className = 'mz-pn';
        pn.innerHTML = cell(prev, 'prev') + cell(next, 'next');
        var anchorEl = document.querySelector('.mz-next') || art;
        anchorEl.parentNode.insertBefore(pn, anchorEl.nextSibling);
      }

      /* 7. 读法定位：三脉是一条路（衡讲怎么站 → 观照讲怎么看 → 宇宙观想在哪儿看），
         每脉算一站；某脉有多篇时，再标出「本脉第 M / N 篇」。 */
      var cur = all[i], line = lineOf(cur);
      if (!line) return;

      var stations = [];
      LINES.forEach(function (L) {
        var ps = all.filter(function (p) { return lineOf(p) === L.key; });
        if (ps.length) stations.push({ key: L.key, posts: ps });
      });
      if (stations.length < 2) return;

      var si = -1;
      for (var s = 0; s < stations.length; s++) { if (stations[s].key === line) { si = s; break; } }
      if (si < 0) return;
      var curPosts = stations[si].posts, j = -1;
      for (var m = 0; m < curPosts.length; m++) { if (curPosts[m].path === here) { j = m; break; } }
      if (j < 0) return;

      var rows = stations.map(function (st, k) {
        var no = (k + 1 < 10 ? '0' : '') + (k + 1);
        var first = st.posts[0];
        var on = st.key === line;
        return '<li' + (on ? ' class="on"' : '') + '><a href="' + first.path + '.html">' +
          '<i>站 ' + no + '</i><span>' + st.key +
          (st.posts.length > 1 ? ' · ' + st.posts.length + ' 篇' : '') + '</span>' +
          '<em>' + first.title + '</em></a></li>';
      }).join('');

      var role = { '衡': '怎么站', '观照': '怎么看', '宇宙观想': '站在哪里看' }[line] || '';
      var box = document.createElement('div');
      box.className = 'mz-route';
      box.innerHTML =
        '<div class="mz-route-head">你正在读第 <b>' + (si + 1) + '</b> 站 · <b>' + line + '</b>' +
        (role ? ' · 这一站讲「' + role + '」' : '') +
        (curPosts.length > 1 ? '（本脉第 ' + (j + 1) + ' / ' + curPosts.length + ' 篇）' : '') + '</div>' +
        '<ol class="mz-route-list">' + rows + '</ol>' +
        '<div class="mz-route-foot">三脉是一条路，不是三个并列的栏目。全景与交汇词见 <a href="/map/">脉络地图</a>。</div>';
      art.parentNode.insertBefore(box, art);
    })
    .catch(function () { /* 清单取不到就静默不显示，别在正文里留半个框 */ });
})();
